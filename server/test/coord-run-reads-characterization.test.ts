// Characterization (D-TBD-coord-tick-batched-reads): what the per-run reads the watcher's tick makes answer today, pinned
// before they are batched. The tick reads every child's minting run (`incarnationsOfSessions`), every session's binding
// series (`bindingRunsOf`, the fleet row's run and open run) and every programme's work runs (`programmeWorkRuns`, the
// unattended lane), each hydrated with its work-item tally, its unread mail and its health. These cases pin those answers
// on a fixture with every fact set, so a batched read is held to the per-run read's answer, value for value.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { incarnationOfMark, incarnationsOfSessions, withChildIds } from '../src/coord/runWire.js';
import { toRunSummary } from '../src/coord/store.js';
import { PROGRAM_KICKOFF_SUBJECT } from '../../shared/api.js';
import { mkTmp } from './tmpHelpers.js';
import { okRun, okRuns } from './coordReadHelpers.js';

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-run-reads-'), '.ccrc', 'coord.db')));

interface Fixture {
  readonly s: CoordStore;
  readonly work: readonly number[];      // programme-a's work runs, wave order; worker-i works on work[i]
  readonly review: number;               // a review run of work[0]
  readonly other: number;                // programme-b's one run, claimed by coord-b, no worker
  readonly closed: number;               // programme-a, closed (done)
}

/** Programme A (coordinator coord-a): `n` work runs, each bound to its worker with two work items (one done) and one unread
 *  mail to the worker; a review run of the first; a closed run; a pending kickoff to coord-a; two refused done-claims on the
 *  second. Programme B (coord-b): one run with no worker. */
function fixture(n = 3): Fixture {
  const s = store();
  const open = (program: string, claimedBy: string, wave: number, extra: Record<string, unknown> = {}): number => {
    const r = s.openRun({ program, title: `${program} wave ${wave}`, programmeTitle: program, project: 'project-a', wave, waveOf: null, claimedBy, ...extra });
    if (!('id' in r)) throw new Error('openRun refused');
    return r.id;
  };
  const work: number[] = [];
  for (let i = 0; i < n; i++) {
    const id = open('programme-a', 'coord-a', i + 1);
    s.setSession(id, `worker-${i}`, 1_000 + i);
    const a = s.addWorkItem(id, 'first', []).id;
    s.addWorkItem(id, 'second', []);
    s.setWorkItemState(id, a, 'done', null);
    const m = s.insertMail({ fromId: 'coord-a', fromUuid: 'u-coord-a', toId: `worker-${i}`, runId: id, kind: 'status', subject: 'brief', body: 'b', artifacts: [] });
    s.queueDelivery(m.id, `worker-${i}`, 'envelope');
    work.push(id);
  }
  const review = open('programme-a', 'coord-a', n + 1, { kind: 'review', reviews: work[0] });
  s.setSession(review, 'reviewer-0', 2_000);
  const closed = open('programme-a', 'coord-a', n + 2);
  s.db.prepare("UPDATE runs SET state = 'done', closedAt = 5000 WHERE id = ?").run(closed);
  const other = open('programme-b', 'coord-b', 1);
  const kick = s.insertMail({ fromId: 'operator', fromUuid: 'u-op', toId: 'coord-a', runId: null, kind: 'status', subject: PROGRAM_KICKOFF_SUBJECT, body: 'k', artifacts: [] });
  s.queueDelivery(kick.id, 'coord-a', 'envelope');
  if (n > 1) {
    s.recordRejection({ code: 'stale-tip', runId: work[1]!, toId: 'worker-1', detail: 'first' });
    s.recordRejection({ code: 'pr-regressed', runId: work[1]!, toId: 'worker-1', detail: 'second' });
  }
  return { s, work, review, other, closed };
}

describe('the per-run reads the tick makes (characterization before batching)', () => {
  it('run(id) carries each run\'s work-item tally, unread mail, health and review cap', () => {
    const f = fixture();
    const kickAt = (f.s.db.prepare("SELECT at FROM mail WHERE subject = ?").get(PROGRAM_KICKOFF_SUBJECT) as { at: number }).at;
    for (const [i, id] of f.work.entries()) {
      const r = okRun(f.s.run(id))!;
      expect(r, `work ${i}`).toMatchObject({ id, sessionId: `worker-${i}`, claimedBy: 'coord-a', items: { done: 1, total: 2 }, unreadMail: 1 });
      expect(r.health, `work ${i}`).toMatchObject({ mailOutstanding: 1, coordKickoffPendingSince: kickAt,
        doneRejects: i === 1 ? 2 : 0, lastRejectCode: i === 1 ? 'pr-regressed' : null });
    }
    expect(okRun(f.s.run(f.work[0]!))!.reviewCap).toMatchObject({ rounds: 1, askedAt: null, liftedAt: null });
    expect(okRun(f.s.run(f.work[1]!))!.reviewCap).toMatchObject({ rounds: 0 });
    expect(okRun(f.s.run(f.review))).toMatchObject({ kind: 'review', sessionId: 'reviewer-0', items: { done: 0, total: 0 }, unreadMail: 0, reviewCap: null });
    expect(okRun(f.s.run(f.other))).toMatchObject({ claimedBy: 'coord-b', sessionId: null, items: { done: 0, total: 0 }, unreadMail: 0 });
    expect(okRun(f.s.run(f.other))!.health).toMatchObject({ mailOutstanding: 0, coordKickoffPendingSince: null });
    expect(f.s.run(999_999)).toEqual({ ok: true, run: null });
  });

  it('the batched lists answer each run exactly as run(id) does', () => {
    const f = fixture();
    const board = okRuns(f.s.runs({ includeClosed: true }));
    expect(board.map((r) => r.id).sort((a, b) => a - b)).toEqual([...f.work, f.review, f.closed, f.other].sort((a, b) => a - b));
    for (const r of board) expect(r, `run ${r.id}`).toEqual(okRun(f.s.run(r.id)));
    const a = f.s.programmeWorkRuns('programme-a');
    if (!a.ok) throw new Error(a.detail);
    expect(a.runs.map((r) => r.id)).toEqual([...f.work, f.closed]);
    for (const r of a.runs) {
      const { ticketKey, ...run } = r;
      expect(ticketKey).toBeNull();
      expect(run, `run ${r.id}`).toEqual(okRun(f.s.run(r.id)));
    }
  });

  it('a row whose integers cannot be represented fails its own reads only', () => {
    const f = fixture();
    const UNSAFE = String(BigInt(Number.MAX_SAFE_INTEGER) + 1n);
    f.s.db.exec('PRAGMA foreign_keys = OFF');
    try {
      const plant = f.s.db.prepare('INSERT INTO runs (id, program, wave, waveOf, project, sessionId, state, claimedBy, openedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      plant.run(BigInt(UNSAFE), 'programme-b', 1, null, 'project-a', 'torn-worker', 'planned', 'coord-b', 1);
      plant.run(77, 'programme-b', BigInt(UNSAFE), null, 'project-a', 'wide-worker', 'planned', 'coord-b', 1);
    } finally {
      f.s.db.exec('PRAGMA foreign_keys = ON');
    }
    expect(f.s.run(Number(UNSAFE))).toEqual({ ok: false, kind: 'run-unreadable', detail: 'run id is not a positive safe integer' });
    expect(f.s.run(77)).toEqual({ ok: false, kind: 'run-unreadable', detail: 'run wave is not a positive safe integer' });
    expect(okRun(f.s.run(f.other))?.id).toBe(f.other);
    expect(f.s.bindingRunsOf('torn-worker')).toEqual({ ok: false, kind: 'run-unreadable', detail: 'run id is not a positive safe integer' });
    expect(f.s.bindingRunsOf('coord-b')).toEqual({ ok: false, kind: 'run-unreadable', detail: 'run id is not a positive safe integer' });
    const ord = f.s.bindingRunsOf('coord-b', 'ordinal');
    expect(ord.ok && ord.runs.map((r) => r.id)).toEqual([1, 2, 3]);
    const wide = f.s.bindingRunsOf('wide-worker');
    expect(wide.ok && wide.runs.map((r) => r.id)).toEqual([77]);
    expect(f.s.bindingRunsOf('worker-0').ok).toBe(true);
    expect(f.s.runs()).toMatchObject({ ok: false, kind: 'run-unreadable' });
  });

  it('each session\'s binding series, proven and by ordinal', () => {
    const f = fixture();
    const ids = (sid: string): number[] => { const r = f.s.bindingRunsOf(sid); if (!r.ok) throw new Error(r.detail); return r.runs.map((x) => x.id); };
    expect(ids('worker-0')).toEqual([f.work[0]]);
    expect(ids('reviewer-0')).toEqual([f.review]);
    expect(ids('coord-a')).toEqual([...f.work, f.review, f.closed]);
    expect(ids('coord-b')).toEqual([f.other]);
    expect(ids('nobody')).toEqual([]);
    const ord = f.s.bindingRunsOf('coord-a', 'ordinal');
    expect(ord.ok && ord.runs.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
    const w = f.s.bindingRunsOf('worker-1');
    expect(w.ok && w.runs[0]).toMatchObject({ id: f.work[1], sessionId: 'worker-1', claimedBy: 'coord-a', state: 'planned', sessionBornAt: 1_001, sessionBornFor: 'worker-1', closedAt: null });
  });

  it('a child\'s incarnation reads its minting run, and the frame\'s children follow from it', () => {
    const f = fixture();
    const sessions = [
      { id: 'worker-0', child: { kind: 'child' as const, runId: f.work[0]! } },
      { id: 'worker-1', child: { kind: 'child' as const, runId: f.work[1]! } },
      { id: 'coord-a', child: { kind: 'none' as const } },
      { id: 'ghost', child: { kind: 'child' as const, runId: 999_999 } },
      { id: 'torn', child: { kind: 'unreadable' as const } },
    ];
    const inc = incarnationsOfSessions(f.s, sessions);
    expect([...inc.keys()]).toEqual(sessions.map((x) => x.id));
    for (const x of sessions) expect(inc.get(x.id), x.id).toEqual(incarnationOfMark(f.s, x.id, x.child));
    expect(inc.get('worker-0')).toMatchObject({ sessionId: 'worker-0' });
    const runs = okRuns(f.s.runs()).map(toRunSummary);
    const warned: string[] = [];
    const withIds = withChildIds(f.s, runs, inc, (c) => warned.push(c));
    expect(warned).toEqual([]);
    const childIds = new Map(withIds.map((r) => [r.id, r.childIds]));
    expect(childIds.get(f.work[0]!)).toEqual([...f.work, f.review]);
    expect(childIds.get(f.other)).toEqual([]);
  });
});
