// Settings plan 2026-12-13, wave S6, step 2: the `settings-write` op on the wire, answered by a REAL agent over a real
// loopback WS against a fixture HOME, with a recording `spawnSettingsWrite` (the models op's test, `models-op.test.ts`, is the
// model). No case touches the live `$HOME` or a real `ccrc`.
//
// What is pinned:
//  - `show` spawns [launcher, [settings, --json], bounds] and answers `exited` with the node's fleetIdentity.
//  - `set` spawns `settings set KEY VALUE --expect OLD --from console`; `unset: true` takes `--unset` in the value's place.
//  - A frame with a key beyond the envelope is `bad-request`; a frame the builder refuses answers `refused` with its word and
//    spawns nothing.
//  - One gate of its own per agent process answers a second op `busy`, whatever the connection.
//  - The log line never carries the value or the expect.
//  - The op reaches no exec path (a SOURCE scan of its case).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunningAgent } from '../src/server.js';
import { SETTINGS_WRITE_SPAWN_BOUNDS, type SettingsWriteOpSpawn, type SettingsWriteSpawnOutcome } from '../src/settingsOp.js';
import { updateLauncherPath, type AgentReady } from '../../shared/agent-protocol.js';
import { SETTINGS_WRITE_OP } from '../../shared/settings-write.js';
import { boot, makeFixture, TestClient, type Fixture } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER_TS = path.resolve(here, '..', 'src', 'server.ts');
const NODE_ID = '0123abcd-4567-89ab-cdef-0123456789ab';

interface Res { t: 'res'; id: number; ok: boolean; err?: string; kind?: string; why?: string; code?: number; stdout?: string; fleetIdentity?: string | null }

function recorder(answer: SettingsWriteSpawnOutcome = { kind: 'exited', code: 0, stdout: 'written: done\n' }) {
  const calls: Array<[string, readonly string[], unknown]> = [];
  let parked: Array<() => void> | null = null;
  const spawn: SettingsWriteOpSpawn = async (file, argv, bounds) => {
    calls.push([file, argv, bounds]);
    if (parked) await new Promise<void>((r) => parked!.push(r));
    return answer;
  };
  return {
    calls, spawn,
    park: () => { parked = []; },
    release: () => { const p = parked ?? []; parked = null; for (const r of p) r(); },
  };
}

describe('the settings-write op over a real agent, with a recording port', () => {
  let agent: RunningAgent | undefined;
  let fixture: Fixture | undefined;
  const clients: TestClient[] = [];
  afterEach(async () => {
    vi.restoreAllMocks();
    for (const c of clients.splice(0)) c.ws.close();
    if (agent) await agent.close();
    agent = undefined;
    if (fixture) for (const d of [fixture.home, fixture.projectsRoot, fixture.outside]) rmSync(d, { recursive: true, force: true });
    fixture = undefined;
  });
  async function up(rec: ReturnType<typeof recorder>): Promise<TestClient> {
    fixture = makeFixture();
    mkdirSync(path.join(fixture.home, '.ccrc'), { recursive: true });
    writeFileSync(path.join(fixture.home, '.ccrc', 'node-id'), `${NODE_ID}\n`);
    agent = await boot(fixture, { spawnSettingsWrite: rec.spawn });
    return client();
  }
  async function client(): Promise<TestClient> {
    const c = new TestClient(agent!.port);
    clients.push(c);
    await c.hello();
    return c;
  }

  it('is named in the ready frame', async () => {
    fixture = makeFixture();
    agent = await boot(fixture, { spawnSettingsWrite: recorder().spawn });
    const c = new TestClient(agent.port);
    clients.push(c);
    expect(((await c.hello()) as AgentReady).ops).toContain(SETTINGS_WRITE_OP);
  });

  it('show spawns [launcher, [settings, --json], bounds] and answers exited with the fleetIdentity', async () => {
    const rec = recorder({ kind: 'exited', code: 0, stdout: '{"boxes":{}}\n' });
    const c = await up(rec);
    expect(await c.req<Res>(1, { op: SETTINGS_WRITE_OP, sub: 'show' }))
      .toEqual({ t: 'res', id: 1, ok: true, kind: 'exited', code: 0, stdout: '{"boxes":{}}\n', fleetIdentity: NODE_ID });
    expect(rec.calls).toEqual([[updateLauncherPath(fixture!.home), ['settings', '--json'], SETTINGS_WRITE_SPAWN_BOUNDS]]);
  });

  it('set spawns settings set KEY VALUE --expect OLD --from console; unset takes --unset', async () => {
    const rec = recorder();
    const c = await up(rec);
    await c.req<Res>(1, { op: SETTINGS_WRITE_OP, sub: 'set', key: 'CCRC_EXAMPLE', value: 'new', expect: 'old' });
    await c.req<Res>(2, { op: SETTINGS_WRITE_OP, sub: 'set', key: 'CCRC_EXAMPLE', unset: true, expect: '' });
    expect(rec.calls.map((x) => x[1])).toEqual([
      ['settings', 'set', 'CCRC_EXAMPLE', 'new', '--expect', 'old', '--from', 'console'],
      ['settings', 'set', 'CCRC_EXAMPLE', '--unset', '--expect', '', '--from', 'console'],
    ]);
  });

  it('a frame with an extra key is bad-request, and nothing spawns', async () => {
    const rec = recorder();
    const c = await up(rec);
    expect(await c.req<Res>(1, { op: SETTINGS_WRITE_OP, sub: 'show', args: ['--force'] })).toEqual({ t: 'res', id: 1, ok: false, err: 'bad-request' });
    expect(rec.calls).toEqual([]);
  });

  it.each([
    ['a value starting with a dash', { sub: 'set', key: 'CCRC_EXAMPLE', value: '-x', expect: '' }, 'bad-value'],
    ['a bad key', { sub: 'set', key: 'path', value: 'v', expect: '' }, 'bad-key'],
    ['a bad sub', { sub: 'rm' }, 'bad-sub'],
    ['a show with a field', { sub: 'show', key: 'CCRC_EXAMPLE' }, 'bad-shape'],
    ['no expect', { sub: 'set', key: 'CCRC_EXAMPLE', value: 'v' }, 'bad-expect'],
  ])('%s answers refused with the builder\'s word, spawning nothing', async (_n, frame, why) => {
    const rec = recorder();
    const c = await up(rec);
    expect(await c.req<Res>(1, { op: SETTINGS_WRITE_OP, ...frame })).toEqual({ t: 'res', id: 1, ok: true, kind: 'refused', why, fleetIdentity: NODE_ID });
    expect(rec.calls).toEqual([]);
  });

  it('a second frame while one is held answers busy, on any connection; then the next spawns', async () => {
    const rec = recorder();
    const c = await up(rec);
    rec.park();
    c.send({ t: 'req', id: 1, op: SETTINGS_WRITE_OP, sub: 'show' });
    await expect.poll(() => rec.calls.length).toBe(1);
    expect(await c.req<Res>(2, { op: SETTINGS_WRITE_OP, sub: 'show' })).toEqual({ t: 'res', id: 2, ok: true, kind: 'busy', fleetIdentity: NODE_ID });
    const c2 = await client();
    expect(await c2.req<Res>(3, { op: SETTINGS_WRITE_OP, sub: 'show' })).toMatchObject({ kind: 'busy' });
    rec.release();
    expect(await c.waitFor<Res>((m) => (m as Res).t === 'res' && (m as Res).id === 1)).toMatchObject({ kind: 'exited' });
    expect(await c2.req<Res>(4, { op: SETTINGS_WRITE_OP, sub: 'show' })).toMatchObject({ kind: 'exited' });
    expect(rec.calls).toHaveLength(2);
  });

  it('the log line names the op, the sub and the key, never the value or the expect', async () => {
    const lines: string[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    const rec = recorder();
    const c = await up(rec);
    await c.req<Res>(1, { op: SETTINGS_WRITE_OP, sub: 'set', key: 'CCRC_EXAMPLE', value: 'secret-value-1', expect: 'secret-expect-2' });
    await c.req<Res>(2, { op: SETTINGS_WRITE_OP, sub: 'set', key: 'CCRC_EXAMPLE', value: '-secret-value-3', expect: 'secret-expect-4' });
    const mine = lines.filter((l) => l.includes('settings-write'));
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(mine.join('\n')).toContain('settings-write set CCRC_EXAMPLE -> exited');
    expect(lines.join('\n')).not.toMatch(/secret-(value|expect)/);
    warn.mockRestore();
  });
});

describe('the op reaches no exec path (a SOURCE scan)', () => {
  const src = readFileSync(SERVER_TS, 'utf8');
  const EXEC_PATH = /\b(?:isExecAllowed|runExec|resolveSpawnCmd|checkPath)\s*\(|\bEXEC_WHITELIST\b/;
  const CASE_END = /\n    (?:case '|default:)/;
  const slice = (s: string, open: string, close: RegExp): string => {
    const at = s.indexOf(open);
    expect(at, `${open} not found`).toBeGreaterThanOrEqual(0);
    const rest = s.slice(at + open.length);
    const end = close.exec(rest);
    expect(end, `no end after ${open}`).not.toBeNull();
    return rest.slice(0, end!.index);
  };

  it("handleReq's settings-write case names no exec-surface call; the exec case does (the control)", () => {
    const handle = slice(src, 'async function handleReq(', /\n\}\n/);
    const body = slice(handle, "case 'settings-write': {", CASE_END);
    expect(body).not.toMatch(EXEC_PATH);
    expect(slice(handle, "case 'exec': {", CASE_END)).toMatch(/isExecAllowed\(/);
  });

  it('the case logs no value and no expect', () => {
    const handle = slice(src, 'async function handleReq(', /\n\}\n/);
    const body = slice(handle, "case 'settings-write': {", CASE_END);
    const warns = body.split('\n').filter((l) => l.includes('console.warn'));
    expect(warns).toHaveLength(1);
    expect(warns[0]).not.toMatch(/value|expect/);
  });
});
