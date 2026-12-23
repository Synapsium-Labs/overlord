import { describe, it, expect, afterEach, vi } from 'vitest';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { RunningAgent } from '../src/server.js';
import { adoptPairing, pairingFromText, type PairingRead } from '../src/pairing.js';
import { readPairingFile } from '../src/pairingFile.js';
import { makeFixture, boot, TestClient, type Fixture } from './helpers.js';

// The unpaired agent's pick-up of a committed pairing (host pairing, pair-step; call 7215). Each case goes red when the
// behaviour it names is removed: the per-connection read while unpaired, the adopt-once hold, and the read that keeps
// unreadable apart from absent.

const COMMITTED = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const envFile = (f: Fixture): string => path.join(f.home, '.ccrc', 'agent.env');
const commit = (f: Fixture, token: string): void => {
  mkdirSync(path.dirname(envFile(f)), { recursive: true });
  writeFileSync(envFile(f), 'CCRC_SERVER_URL=https://server-a.example.invalid\nCCRC_AGENT_TOKEN=' + token + '\nCCRC_PAIR_ID=0011223344556677\n', { mode: 0o600 });
};

/** One connection's outcome: `ready` when the hello was accepted, else the close code. */
async function attempt(port: number, token: string): Promise<string> {
  const c = new TestClient(port);
  await c.opened();
  const closed = c.closed();
  c.send({ t: 'hello', token });
  const r = await Promise.race([
    c.waitFor((m) => (m as { t?: unknown }).t === 'ready', 3000).then(() => 'ready'),
    closed.then(({ code }) => 'closed ' + code),
  ]);
  c.ws.close();
  return r;
}

describe('pairing pick-up: what one read of the env file decides', () => {
  it('the committed line is a token; no token line is no-token; every other shape of the token line is malformed', () => {
    expect(pairingFromText('CCRC_SERVER_URL=https://a.example.invalid\nCCRC_AGENT_TOKEN=' + COMMITTED + '\n'))
      .toEqual({ kind: 'token', token: COMMITTED });
    expect(pairingFromText('CCRC_SERVER_URL=https://a.example.invalid\n')).toEqual({ kind: 'no-token' });
    expect(pairingFromText('')).toEqual({ kind: 'no-token' });
    for (const bad of [
      'CCRC_AGENT_TOKEN=\n',
      'CCRC_AGENT_TOKEN=short\n',
      'CCRC_AGENT_TOKEN="' + COMMITTED + '"\n',
      'CCRC_AGENT_TOKEN=' + COMMITTED.toUpperCase() + '\n',
      'CCRC_AGENT_TOKEN=' + COMMITTED + ' \n',
      'export CCRC_AGENT_TOKEN=' + COMMITTED + '\n',
      ' CCRC_AGENT_TOKEN=' + COMMITTED + '\n',
      'CCRC_AGENT_TOKEN =' + COMMITTED + '\n',
      'CCRC_AGENT_TOKEN=' + COMMITTED + '\r\n',
      'CCRC_AGENT_TOKEN=' + COMMITTED + '\nCCRC_AGENT_TOKEN=' + OTHER + '\n',
      'NOTE=x\\\nCCRC_AGENT_TOKEN=' + COMMITTED + '\n',
    ]) expect(pairingFromText(bad), JSON.stringify(bad)).toEqual({ kind: 'malformed' });
  });

  it('a held token is kept and nothing is read; an unpaired agent adopts a token only', () => {
    const read = vi.fn((): PairingRead => ({ kind: 'token', token: OTHER }));
    expect(adoptPairing(COMMITTED, read)).toBe(COMMITTED);
    expect(read).not.toHaveBeenCalled();
    expect(adoptPairing(null, read)).toBe(OTHER);
    for (const r of [{ kind: 'no-token' }, { kind: 'absent' }, { kind: 'unreadable' }, { kind: 'malformed' }] as PairingRead[]) {
      expect(adoptPairing(null, () => r), r.kind).toBeNull();
    }
  });

  it('the measured read tells absent from unreadable: a missing file, a directory and a file it may not open', () => {
    const f = makeFixture();
    expect(readPairingFile(envFile(f))).toEqual({ kind: 'absent' });
    mkdirSync(envFile(f), { recursive: true });
    expect(readPairingFile(envFile(f))).toEqual({ kind: 'unreadable' });
    const locked = path.join(f.outside, 'agent.env');
    writeFileSync(locked, 'CCRC_AGENT_TOKEN=' + COMMITTED + '\n', { mode: 0o600 });
    chmodSync(locked, 0o000);
    if (process.getuid?.() !== 0) expect(readPairingFile(locked)).toEqual({ kind: 'unreadable' });
    chmodSync(locked, 0o600);
    expect(readPairingFile(locked)).toEqual({ kind: 'token', token: COMMITTED });
    writeFileSync(locked, 'CCRC_AGENT_TOKEN=' + COMMITTED + '\nNOTE=caf\u00e9\n');
    expect(readPairingFile(locked)).toEqual({ kind: 'malformed' });
  });
});

describe('pairing pick-up: a real agent started unpaired', () => {
  let agent: RunningAgent | undefined;
  afterEach(async () => {
    if (agent) await agent.close();
    agent = undefined;
  });

  it('refuses every hello, then adopts the token the step commits at the next connection, with no restart', async () => {
    const f = makeFixture();
    agent = await boot(f, { token: null });
    expect(await attempt(agent.port, COMMITTED)).toBe('closed 4401');
    commit(f, COMMITTED);
    expect(await attempt(agent.port, OTHER)).toBe('closed 4401');
    expect(await attempt(agent.port, COMMITTED)).toBe('ready');
  });

  it('never reads the file again once paired: a token written later is refused and the adopted one still answers', async () => {
    const f = makeFixture();
    commit(f, COMMITTED);
    const reads: string[] = [];
    agent = await boot(f, { token: null, readPairing: () => { reads.push('read'); return readPairingFile(envFile(f)); } });
    expect(await attempt(agent.port, COMMITTED)).toBe('ready');
    expect(reads).toHaveLength(1);
    commit(f, OTHER);
    expect(await attempt(agent.port, OTHER)).toBe('closed 4401');
    expect(await attempt(agent.port, COMMITTED)).toBe('ready');
    expect(reads, 'no read after the token was adopted').toHaveLength(1);
  });

  it('an agent started with a token reads nothing at all', async () => {
    const f = makeFixture();
    const reads: string[] = [];
    agent = await boot(f, { readPairing: () => { reads.push('read'); return { kind: 'token', token: OTHER }; } });
    expect(await attempt(agent.port, OTHER)).toBe('closed 4401');
    expect(reads).toEqual([]);
  });

  it('an unreadable file keeps it unpaired, and it is read again at each connection', async () => {
    const f = makeFixture();
    mkdirSync(envFile(f), { recursive: true });
    const seen: string[] = [];
    agent = await boot(f, { token: null, readPairing: () => { const r = readPairingFile(envFile(f)); seen.push(r.kind); return r; } });
    expect(await attempt(agent.port, COMMITTED)).toBe('closed 4401');
    expect(await attempt(agent.port, COMMITTED)).toBe('closed 4401');
    expect(seen).toEqual(['unreadable', 'unreadable']);
  });

  it('the token reaches no log line when it is adopted', async () => {
    const f = makeFixture();
    commit(f, COMMITTED);
    const lines: string[] = [];
    const spies = (['log', 'error', 'warn', 'info'] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); }));
    try {
      agent = await boot(f, { token: null });
      expect(await attempt(agent.port, COMMITTED)).toBe('ready');
    } finally {
      for (const s of spies) s.mockRestore();
    }
    expect(lines.some((l) => l.includes('paired'))).toBe(true);
    expect(lines.filter((l) => l.includes(COMMITTED))).toEqual([]);
  });
});
