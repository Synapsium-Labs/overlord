// D-9702: the `pressure` op's session scopes. The box-wide PSI counts every stalled task, so one pane scope at its
// `memory.high` holding most of the runnable tasks reads as a fleet-wide stall; the op also answers the session slice's
// most stalled scopes, worst first, each with the session that owns it. Every read is a planted tree (the seams), never
// the real /sys or /proc, and the registry is a fixture HOME's.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { RunningAgent } from '../src/server.js';
import { HEADROOM_FILES, PRESSURE_FILES, SESSION_SLICE_DIR, measureScopes, type PressureSeams } from '../src/pressure.js';
import { readScopeStalls, SCOPE_STALLS_MAX } from '../../shared/pressure.js';
import { makeFixture, boot, TestClient } from './helpers.js';

const OWN = '0::/user.slice/user-1000.slice/user@1000.service/app.slice/ccrc-agent.service\n';
const SLICE = `${HEADROOM_FILES.cgroupRoot}/user.slice/user-1000.slice/user@1000.service/app.slice/${SESSION_SLICE_DIR}`;
const GiB = 2 ** 30;
const psi = (full: number): string => `some avg10=${full.toFixed(2)} avg60=1.00 avg300=1.00 total=1\nfull avg10=${full.toFixed(2)} avg60=1.00 avg300=1.00 total=1\n`;
const PANE_A = 'tmux-spawn-0a1b2c3d-0000-4000-8000-00000000000a.scope';
const PANE_B = 'tmux-spawn-0a1b2c3d-0000-4000-8000-00000000000b.scope';
const PANE_C = 'tmux-spawn-0a1b2c3d-0000-4000-8000-00000000000c.scope';
const SVC = 'claude-session@project-a-one.service';

interface Scope { full: number; current: number; high: string | null }
/** A planted tree: the agent's own cgroup, the slice (with `memory.max`), each child's three files, and a registry. */
function tree(children: Record<string, Scope | 'empty'>, o: { reg?: Record<string, string>; sliceList?: Error; noSlice?: boolean } = {}):
  Partial<PressureSeams> & { home: string } {
  const home = '/fixture-home';
  const text: Record<string, string> = { [HEADROOM_FILES.selfCgroup]: OWN, [PRESSURE_FILES.memory]: psi(60), [PRESSURE_FILES.io]: psi(1) };
  if (!o.noSlice) text[`${SLICE}/memory.max`] = `${24 * GiB}\n`;
  const dirs: Record<string, string[] | Error> = {};
  dirs[SLICE] = o.sliceList ?? ['cgroup.procs', 'memory.max', 'memory.pressure', ...Object.keys(children)];
  for (const [u, c] of Object.entries(children)) {
    if (c === 'empty') continue;
    text[`${SLICE}/${u}/memory.pressure`] = psi(c.full);
    text[`${SLICE}/${u}/memory.current`] = `${c.current}\n`;
    if (c.high !== null) text[`${SLICE}/${u}/memory.high`] = `${c.high}\n`;
  }
  dirs[`${home}/.cc-sessions`] = Object.keys(o.reg ?? {});
  for (const [name, body] of Object.entries(o.reg ?? {})) text[`${home}/.cc-sessions/${name}`] = body;
  const fail = (): never => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); };
  return {
    home,
    readFile: (p) => text[p] ?? fail(),
    readdir: (p) => { const d = dirs[p]; if (d === undefined) return fail(); if (d instanceof Error) throw d; return d; },
  };
}

describe('measureScopes (D-9702)', () => {
  it('answers the slice\'s most stalled scopes, worst first, each with its session', () => {
    const t = tree({
      [PANE_A]: { full: 83.1, current: 9 * GiB, high: String(8 * GiB) },
      [SVC]: { full: 2.5, current: 40 * 2 ** 20, high: 'max' },
      [PANE_B]: { full: 0.4, current: GiB, high: String(8 * GiB) },
    }, { reg: { 'project-a-two.panescope': `${PANE_A}\n`, 'project-a-two.prhistory': 'x' } });
    expect(measureScopes(t.home, t)).toEqual([
      { unit: PANE_A, session: 'project-a-two', fullAvg10: 83.1, currentBytes: 9 * GiB, highBytes: 8 * GiB },
      { unit: SVC, session: 'project-a-one', fullAvg10: 2.5, currentBytes: 40 * 2 ** 20, highBytes: null },
      { unit: PANE_B, session: null, fullAvg10: 0.4, currentBytes: GiB, highBytes: 8 * GiB },
    ]);
  });

  it(`answers at most ${SCOPE_STALLS_MAX}, and the reply passes the server's one reader`, () => {
    const t = tree({
      [PANE_A]: { full: 5, current: 1, high: 'max' }, [PANE_B]: { full: 50, current: 1, high: 'max' },
      [PANE_C]: { full: 20, current: 1, high: 'max' }, [SVC]: { full: 1, current: 1, high: 'max' },
    });
    const got = measureScopes(t.home, t)!;
    expect(got.map((s) => s.unit)).toEqual([PANE_B, PANE_C, PANE_A]);
    expect(readScopeStalls({ scopes: got })).toEqual({ kind: 'measured', scopes: got });
  });

  it('a child that is no session scope, or has no memory files (gone between the listing and the read), is skipped', () => {
    const t = tree({ [PANE_A]: 'empty', 'ccrc-tmux-server.scope': { full: 90, current: 1, high: 'max' }, [SVC]: { full: 3, current: 7, high: 'max' } });
    expect(measureScopes(t.home, t)).toEqual([{ unit: SVC, session: 'project-a-one', fullAvg10: 3, currentBytes: 7, highBytes: null }]);
  });

  it('an empty slice is measured and empty: no session scope stalls', () => {
    const t = tree({});
    expect(measureScopes(t.home, t)).toEqual([]);
  });

  it('no slice on this box, or a slice that cannot be listed, is null: unmeasured, never "no session stalls"', () => {
    const none = tree({ [PANE_A]: { full: 9, current: 1, high: 'max' } }, { noSlice: true });
    expect(measureScopes(none.home, none)).toBeNull();
    const shut = tree({ [PANE_A]: { full: 9, current: 1, high: 'max' } }, { sliceList: Object.assign(new Error('EACCES'), { code: 'EACCES' }) });
    expect(measureScopes(shut.home, shut)).toBeNull();
  });

  it('a registry that cannot be listed, or a marker naming no pane scope, leaves the session null', () => {
    const t = tree({ [PANE_A]: { full: 9, current: 1, high: 'max' } }, { reg: { 'project-a-two.panescope': 'not-a-unit\n' } });
    expect(measureScopes(t.home, t)?.[0]?.session).toBeNull();
  });
});

describe('the pressure op carries the scopes (D-9702)', () => {
  let agent: RunningAgent | undefined;
  const clients: TestClient[] = [];
  afterEach(async () => {
    for (const c of clients.splice(0)) c.ws.close();
    await agent?.close();
    agent = undefined;
  });
  async function ask(seams: Partial<PressureSeams>, plant?: (home: string) => void): Promise<Record<string, unknown>> {
    const fixture = makeFixture();
    plant?.(fixture.home);
    agent = await boot(fixture, { pressureSeams: seams });
    const c = new TestClient(agent.port);
    clients.push(c);
    await c.hello();
    c.send({ t: 'req', id: 31, op: 'pressure' });
    return await c.waitFor((m) => (m as { t?: string; id?: number }).t === 'res' && (m as { id?: number }).id === 31) as Record<string, unknown>;
  }

  it('the reply with PSI carries the scopes, the pane\'s session read from the fixture HOME\'s registry', async () => {
    const t = tree({ [PANE_A]: { full: 41, current: 8 * GiB, high: String(8 * GiB) } });
    let home = '';
    const seams: Partial<PressureSeams> = {
      readFile: (p) => (home !== '' && p === `${home}/.cc-sessions/project-a-two.panescope` ? `${PANE_A}\n` : t.readFile!(p)),
      readdir: (p) => (home !== '' && p === `${home}/.cc-sessions` ? ['project-a-two.panescope'] : t.readdir!(p)),
    };
    const r = await ask(seams, (h) => { home = h; mkdirSync(path.join(h, '.cc-sessions'), { recursive: true }); writeFileSync(path.join(h, '.cc-sessions', 'x'), ''); });
    const body = (r['body'] ?? r) as Record<string, unknown>;
    expect(readScopeStalls(body)).toEqual({
      kind: 'measured', scopes: [{ unit: PANE_A, session: 'project-a-two', fullAvg10: 41, currentBytes: 8 * GiB, highBytes: 8 * GiB }],
    });
  });

  it('a slice that cannot be read is null on the wire, and the PSI still answers', async () => {
    const t = tree({}, { noSlice: true });
    const r = await ask(t);
    const body = (r['body'] ?? r) as Record<string, unknown>;
    expect(body['scopes']).toBeNull();
    expect(body['memory']).toBeDefined();
  });
});
