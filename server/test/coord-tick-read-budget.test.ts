// The watcher's tick reads coord.db for every fleet row, every run on the runs frame and every done ticket on a programme's
// work map. Those reads are batched (D-TBD-coord-tick-batched-reads): one statement set per tick, not one per run. Measured on
// a live fleet before the batch (94 sessions, 42 children, 33 open runs, 1,956 work runs over 62 programmes): the fleet rows'
// runs took 598 statements a tick, the runs frame 622, and every programme's work runs 6,366. Each case here builds the same
// world at two sizes and counts the statements (`db.prepare`) a read costs; a read that scales with the number of runs again
// is red. Fixture HOMEs and fresh databases only; neutral names.
import { describe, it, expect, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { assembleFleet } from '../src/fleet.js';
import { liveStateReaderOver } from '../src/livestate.js';
import { Tmux } from '../src/exec.js';
import { localIO } from '../src/io.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore, toRunSummary } from '../src/coord/store.js';
import { incarnationsOfSessions, withChildIds, withLastMoves } from '../src/coord/runWire.js';
import { mkTmp } from './tmpHelpers.js';
import { seedRoster } from './helpers.js';
import { okRuns } from './coordReadHelpers.js';

const dead = new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' }));
const NOW_S = 1784600000;

/** `n` children of one coordinator, each with a run bound to it, two work items and one unread mail; the registry lists the
 *  coordinator and every child, each child's mark naming its run. */
function world(n: number): { home: string; coord: CoordStore; sessions: { id: string; child: { kind: 'child'; runId: number } | { kind: 'none' } }[] } {
  const home = mkTmp('ccrc-tick-budget-');
  seedRoster(home);
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const seed = (id: string, extra: Record<string, string> = {}): void => {
    const fields = { wrapper: 'claude', project: 'project-a', workdir: `/data/projects/${id}`, uuid: '1'.repeat(36), started: '1', ...extra };
    for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
  };
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-tick-budget-db-'), '.ccrc', 'coord.db')));
  seed('project-a-coord');
  const sessions: { id: string; child: { kind: 'child'; runId: number } | { kind: 'none' } }[] = [{ id: 'project-a-coord', child: { kind: 'none' } }];
  for (let i = 0; i < n; i++) {
    const r = coord.openRun({ program: 'programme-a', title: `wave ${i + 1}`, programmeTitle: 'Programme A', project: 'project-a', wave: i + 1, waveOf: null, claimedBy: 'project-a-coord' });
    if (!('id' in r)) throw new Error('openRun refused');
    const id = `project-a-ws${i}`;
    coord.setSession(r.id, id, 1_000 + i);
    coord.addWorkItem(r.id, 'one', []);
    coord.addWorkItem(r.id, 'two', []);
    const m = coord.insertMail({ fromId: 'project-a-coord', fromUuid: 'u', toId: id, runId: r.id, kind: 'status', subject: 'brief', body: 'b', artifacts: [] });
    coord.queueDelivery(m.id, id, 'envelope');
    seed(id, { workspace: `ws${i}`, child: String(r.id) });
    sessions.push({ id, child: { kind: 'child', runId: r.id } });
  }
  return { home, coord, sessions };
}

/** How many statements `read` prepares on `coord`'s handle. */
async function statements(coord: CoordStore, read: () => unknown): Promise<number> {
  const spy = vi.spyOn(coord.db, 'prepare');
  try {
    await read();
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

describe('the tick reads coord.db once per tick, not once per run (D-TBD-coord-tick-batched-reads)', () => {
  it('the fleet assembly: every row\'s run and open run, and every child\'s minting run', async () => {
    const cost = async (n: number): Promise<number> => {
      const w = world(n);
      const assemble = (): Promise<unknown> => assembleFleet(localIO, loadConfig({ CCRC_HOME: w.home }), dead, liveStateReaderOver(localIO), NOW_S, { coord: w.coord });
      const rows = (await assembleFleet(localIO, loadConfig({ CCRC_HOME: w.home }), dead, liveStateReaderOver(localIO), NOW_S, { coord: w.coord }));
      // The premise: every child's row carries its run, so the reads below are the ones a live fleet makes.
      expect(rows.filter((r) => r.id !== 'project-a-coord' && r.run?.id !== undefined).length, `n=${n}`).toBe(n);
      return statements(w.coord, assemble);
    };
    const [small, large] = [await cost(2), await cost(12)];
    expect(large, 'the fleet assembly reads coord.db once per row again').toBe(small);
  });

  it('the runs frame: the board, each run\'s children and last move', async () => {
    const cost = async (n: number): Promise<number> => {
      const w = world(n);
      return statements(w.coord, () => {
        const runs = okRuns(w.coord.runs()).map(toRunSummary);
        const out = withLastMoves(w.coord, withChildIds(w.coord, runs, incarnationsOfSessions(w.coord, w.sessions), () => undefined), () => undefined);
        expect(out.length).toBe(n);
        expect(out.every((r) => r.childIds?.length === n)).toBe(true);
      });
    };
    const [small, large] = [await cost(2), await cost(12)];
    expect(large, 'the runs frame reads coord.db once per run again').toBe(small);
  });

  it('a run list hydrates its rows in a fixed number of statements', async () => {
    const cost = async (n: number): Promise<number> => {
      const w = world(n);
      return statements(w.coord, () => { const r = w.coord.programmeWorkRuns('programme-a'); expect(r.ok && r.runs.length).toBe(n); });
    };
    const [small, large] = [await cost(2), await cost(12)];
    expect(large, 'programmeWorkRuns hydrates each row with its own statements again').toBe(small);
  });

  it('runsById answers many ids in one read, and each as run(id) does: a row, no row, or a row it cannot represent', async () => {
    const cost = async (n: number): Promise<number> => {
      const w = world(n);
      const ids = w.sessions.flatMap((s) => (s.child.kind === 'child' ? [s.child.runId] : []));
      return statements(w.coord, () => { expect([...w.coord.runsById(ids).values()].every((r) => r.ok && r.run !== null)).toBe(true); });
    };
    const [small, large] = [await cost(2), await cost(12)];
    expect(large, 'runsById reads each run with its own statements again').toBe(small);
    const w = world(3);
    const [a, b] = w.sessions.flatMap((s) => (s.child.kind === 'child' ? [s.child.runId] : []));
    w.coord.db.exec('PRAGMA foreign_keys = OFF');
    w.coord.db.prepare('INSERT INTO runs (id, program, wave, waveOf, project, sessionId, state, claimedBy, openedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(BigInt(Number.MAX_SAFE_INTEGER) + 1n, 'programme-a', 9, null, 'project-a', 'project-a-torn', 'planned', 'project-a-coord', 1);
    w.coord.db.exec('PRAGMA foreign_keys = ON');
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    const asked = [b!, 424_242, unsafe, a!, b!];
    const batch = w.coord.runsById(asked);
    expect([...batch.keys()]).toEqual([b, 424_242, unsafe, a]);
    for (const id of asked) expect(batch.get(id), `id ${id}`).toEqual(w.coord.run(id));
    expect(batch.get(424_242)).toEqual({ ok: true, run: null });
    expect(batch.get(unsafe)).toEqual({ ok: false, kind: 'run-unreadable', detail: 'run id is not a positive safe integer' });
    expect(batch.get(a!)).toMatchObject({ ok: true, run: { id: a, items: { done: 0, total: 2 }, unreadMail: 1 } });
  });

  it('bindingRunsFor answers each session as bindingRunsOf does, in either mode, an unknown session included', () => {
    const w = world(3);
    const ids = [...w.sessions.map((s) => s.id), 'project-a-nobody'];
    for (const mode of ['proven', 'ordinal'] as const) {
      const batch = w.coord.bindingRunsFor(ids, mode);
      expect([...batch.keys()]).toEqual(ids);
      for (const id of ids) expect(batch.get(id), `${mode} ${id}`).toEqual(w.coord.bindingRunsOf(id, mode));
    }
    const coordSeries = w.coord.bindingRunsFor(['project-a-coord']).get('project-a-coord');
    expect(coordSeries?.ok && coordSeries.runs.length).toBe(3);
  });
});
