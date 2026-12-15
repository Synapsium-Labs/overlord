// Leftovers of the older-chat paging work (desktop polish completion). Each describe block is one leftover, measured over
// the real in-process agent and a real client, so the numbers are the link's own.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import type { RunningAgent } from '../../agent/src/server.js';
import type { ConnectedFleet } from '../src/remote/client.js';
import { readBacklog } from '../src/transcript/tail.js';
import { localIO, type FleetIO } from '../src/io.js';
import { READ_FROM_MAX_BYTES } from '../../shared/agent-protocol.js';
import { bootAgent, connectToAgent, makeFixture, type RemoteFixture } from './remoteHelpers.js';
import { mkTmp } from './tmpHelpers.js';

/** One synthetic transcript of about `target` bytes: assistant records whose text carries quotes, code, backslashes and
 *  non-ASCII (the JSON-in-JSON escaping of a quote is what makes a decoded `data` field expensive), and user records. */
function syntheticTranscript(target: number): string {
  const code = 'const re = /\\d+"\\s*/g;\nconsole.log("a \\"quoted\\" word", \'it\\\'s\', `tpl ${x}`);\nif (a["k"] === "v") { return "done"; }';
  const out: string[] = [];
  let size = 0;
  for (let i = 0; size < target; i += 1) {
    const ts = '2026-11-24T10:00:00.000Z';
    const rec = i % 3 === 2
      ? { uuid: `u${i}`, parentUuid: null, isSidechain: false, timestamp: ts, type: 'user', message: { role: 'user', content: `Please check "case ${i}": the path is C:\\temp\\x and the word is naïve, café, 日本語.` } }
      : {
        uuid: `a${i}`, parentUuid: null, isSidechain: false, timestamp: ts, type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'text', text: `Record ${i}: here is "the answer" with a snippet:\n\n${code}\n\n${code}\n\nIt works, naïve façade — “smart quotes” and \\backslashes\\ too.` }] },
      };
    const line = `${JSON.stringify(rec)}\n`;
    out.push(line);
    size += Buffer.byteLength(line);
  }
  return out.join('');
}

describe('the bytes a session open moves over the agent link', () => {
  let agent: RunningAgent | undefined;
  let fixture: RemoteFixture | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    vi.restoreAllMocks();
    await fleet?.close();
    fleet = undefined;
    if (agent) await agent.close();
    agent = undefined;
    if (fixture) {
      rmSync(fixture.home, { recursive: true, force: true });
      rmSync(fixture.projectsRoot, { recursive: true, force: true });
    }
    fixture = undefined;
  });

  it('opening a transcript larger than the window moves at most 1.4 times the window', async () => {
    fixture = makeFixture();
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port);
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    const dir = path.join(fixture.home, '.claude', 'projects', 'p');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 's.jsonl');
    writeFileSync(file, syntheticTranscript(3 * 1024 * 1024));
    const window = 4 * READ_FROM_MAX_BYTES;
    expect(statSync(file).size).toBeGreaterThan(window);

    // Every `res` frame the client receives: filtering on the parsed `t` keeps the agent's own sockets out, whichever `ws`
    // copy either package resolves.
    let moved = 0;
    const realEmit = WebSocket.prototype.emit;
    vi.spyOn(WebSocket.prototype, 'emit').mockImplementation(function (this: WebSocket, event: string | symbol, ...args: unknown[]) {
      if (event === 'message') {
        const raw = args[0] as Buffer | ArrayBuffer | Buffer[] | string;
        const text = Array.isArray(raw) ? Buffer.concat(raw).toString('utf8') : typeof raw === 'string' ? raw : Buffer.from(raw as ArrayBuffer).toString('utf8');
        try {
          if ((JSON.parse(text) as { t?: unknown }).t === 'res') moved += Buffer.byteLength(text);
        } catch { /* not a JSON frame */ }
      }
      return (realEmit as (...a: unknown[]) => boolean).call(this, event, ...args);
    } as never);

    const backlog = await readBacklog(fleet.io, file, 50);
    expect(backlog.measured).toBe(true);
    expect(backlog.events.length).toBeGreaterThan(0);
    const ratio = moved / window;
    expect(moved, `moved ${moved} bytes of res frames for a window of ${window} bytes: ratio ${ratio.toFixed(3)}`).toBeLessThanOrEqual(1.4 * window);
  }, 30_000);
});

describe('a file that shrank after the server\'s stat (B1)', () => {
  let agent: RunningAgent | undefined;
  let fixture: RemoteFixture | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (agent) await agent.close();
    agent = undefined;
    if (fixture) {
      rmSync(fixture.home, { recursive: true, force: true });
      rmSync(fixture.projectsRoot, { recursive: true, force: true });
    }
    fixture = undefined;
  });

  it('over the real remote adapter, the short last read falls back to main\'s read: the last events, measured', async () => {
    fixture = makeFixture();
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port);
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    const dir = path.join(fixture.home, '.claude', 'projects', 'p');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 's.jsonl');
    const text = syntheticTranscript(600 * 1024);
    writeFileSync(file, text);
    const size = statSync(file).size;
    expect(size).toBeGreaterThan(READ_FROM_MAX_BYTES);
    const lastUuid = JSON.parse(text.trimEnd().split('\n').at(-1)!).uuid as string;

    // The server's stat names a file 100 bytes longer than the one the agent opens: the agent answers the bytes that are
    // there and its own smaller size, which the adapter accepts.
    const remote = fleet.io;
    const io: FleetIO = { ...remote, statMeasured: async (p) => {
      const st = await remote.statMeasured(p);
      return st.ok ? { ...st, size: st.size + 100 } : st;
    } };
    const b = await readBacklog(io, file, 50);
    expect(b.measured).toBe(true);
    expect(b.missing).toBe(false);
    expect(b.events.length).toBeGreaterThan(0);
    expect(b.events.at(-1)).toMatchObject({ uuid: lastUuid });
    // The decoded read's own size, never the inflated stat's; no window was framed, so no scan seam and no older binding.
    expect(b.offset).toBe(size);
    expect(b.scanEnd).toBe(0);
    expect(b.older).toBeUndefined();
  }, 30_000);
});

/** A `localIO` whose byte reads carry the identity token `identOf(call, at)` decides (`undefined` strips it), and the
 *  number of byte reads issued so far. A window of a file over one read's cap is more than one read per attempt. */
function tokenedIO(identOf: (call: number, at: number) => string | undefined): { io: FleetIO; calls: () => number } {
  let calls = 0;
  const io: FleetIO = { ...localIO, readFileFromBytesMeasured: async (p, at, n) => {
    const call = calls;
    calls += 1;
    const r = await localIO.readFileFromBytesMeasured(p, at, n);
    if (!r.ok) return r;
    const { ident: _ident, ...rest } = r;
    const ident = identOf(call, at);
    return ident === undefined ? rest : { ...rest, ident };
  } };
  return { io, calls: () => calls };
}

describe('a tokenless read beside a tokened one is a split (B2)', () => {
  const TOKEN = 'a'.repeat(64);
  /** A 400 KiB transcript: the whole file is one window of two reads. */
  const fixtureFile = (): { file: string; size: number } => {
    const file = path.join(mkTmp('ccrc-b2-'), 'transcript.jsonl');
    writeFileSync(file, syntheticTranscript(400 * 1024));
    return { file, size: statSync(file).size };
  };
  const READS = 2;

  it('one read tokened and one tokenless on every attempt: unmeasured after the window was read twice', async () => {
    const { file, size } = fixtureFile();
    expect(size).toBeGreaterThan(READ_FROM_MAX_BYTES);
    expect(size).toBeLessThanOrEqual(READS * READ_FROM_MAX_BYTES);
    const t = tokenedIO((_call, at) => (at === 0 ? TOKEN : undefined));
    expect(await readBacklog(t.io, file, 50)).toEqual({ events: [], offset: size, missing: false, measured: false, scanEnd: size });
    expect(t.calls()).toBe(2 * READS);
  });

  it('a tokenless read on the first attempt only: the second attempt is all tokened, so the answer is measured and bound', async () => {
    const { file } = fixtureFile();
    const t = tokenedIO((call, at) => (call === 0 && at === 0 ? undefined : TOKEN));
    const b = await readBacklog(t.io, file, 50);
    expect(t.calls()).toBe(2 * READS);
    expect(b.measured).toBe(true);
    expect(b.events.length).toBeGreaterThan(0);
    expect(b.older?.ident).toBe(TOKEN);
  });

  it('every read tokenless: joined as before, measured with no older binding', async () => {
    const { file } = fixtureFile();
    const t = tokenedIO(() => undefined);
    const b = await readBacklog(t.io, file, 50);
    expect(t.calls()).toBe(READS);
    expect(b.measured).toBe(true);
    expect(b.events.length).toBeGreaterThan(0);
    expect(b.older).toBeUndefined();
  });
});
