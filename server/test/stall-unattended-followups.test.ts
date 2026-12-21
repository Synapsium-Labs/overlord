// The follow-ups of U1's review round 2 (coordinator unattended work, plan 2026-12-12, wave M2's step 0): a failed marker read
// is named by its own word, the active review runs are read in all three active states, and the count-only pass counts a
// review-only programme. Each is a few lines over `helpers/unattendedGateFixture.ts`, in the gate's idiom. Neutral names only.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ACTIVE_RUN_STATES } from '../../shared/api.js';
import { unattendedCountOnly } from '../src/coord/unattendedLane.js';
import { H, T0, PROG, WORKER, World } from './helpers/unattendedGateFixture.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const runIdOfA = (world: World): number => (world.coord.db.prepare('SELECT id FROM runs WHERE program = ? ORDER BY id LIMIT 1').get(PROG) as { id: number }).id;
/** A run's stored state, written as the store holds it (a state no fixture edge reaches). */
const setState = (world: World, id: number, state: string): void => { world.coord.db.prepare('UPDATE runs SET state = ? WHERE id = ?').run(state, id); };

describe('F1: a marker read that fails is named by the marker, not by the produced time', () => {
  // `workerRunFacts` folded a failed marker read and a marker with no `producedAt` into one `producedUnread`, and `producedAt` comes
  // first in `movingOf`'s order, so `markerUnread` never reached `lastUnmeasuredWhy`. The marker's failure wins.
  it('A\'s marker cannot be parsed: the programme reads unmeasured by `markerUnread`, and no episode opens', async () => {
    const world = await World.standard();
    writeFileSync(path.join(world.home, '.cc-sessions', `${WORKER}.turn.json`), '{ not a marker');
    await world.run(3);
    expect(world.episodes()).toEqual([]);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: 'markerUnread' });
  });

  it('a marker that reads but carries no `producedAt` (an older hook\'s line) still reads `producedUnread`', async () => {
    const world = await World.standard();
    world.setIdle(WORKER, T0 - 2 * H, { producedAt: undefined });
    await world.run(3);
    expect(world.episodes()).toEqual([]);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: 'producedUnread' });
  });
});

describe('F2: a programme\'s active review runs, in each of the three active states', () => {
  // `CoordStore#programmeReviewRuns` must answer a review run in every `ACTIVE_RUN_STATES` state, so a skipped judge in any of them
  // leaves the programme unmeasured (U1 review F1). Kills the mutant `AND r.state NOT IN ('working','unknown')`.
  it.each([...ACTIVE_RUN_STATES])('a review run in state %s is read', async (state) => {
    const world = await World.standard();
    const runA = runIdOfA(world);
    world.addSession({ id: 'reviewer-r', uuid: 'e'.repeat(36), pid: 5555 });
    const id = world.openRun({ ticket: 'ta', wave: 1, worker: 'reviewer-r', dispatchedAt: T0 - 2 * H, state: state === 'dispatched' ? 'dispatched' : 'working', kind: 'review', reviews: runA });
    // The fixture advances to `dispatched` or `working`; `unknown` has no edge a test drives, so the row's state is set as stored.
    if (state === 'unknown') setState(world, id, 'unknown');
    const read = world.coord.programmeReviewRuns(PROG);
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.runs.map((r) => ({ id: r.id, state: r.state }))).toEqual([{ id, state }]);
  });
});

describe('F3: the count-only pass counts a programme whose only active run is a review', () => {
  // `unattendedCountOnly` read the work runs only, so a review-only programme was never counted on a pass that judged nothing.
  it('the programme\'s only work run is in review and its review run is dispatched: it is counted once a call', async () => {
    const world = await World.standard();
    const runA = runIdOfA(world);
    setState(world, runA, 'awaiting-review');
    world.addSession({ id: 'reviewer-r', uuid: 'e'.repeat(36), pid: 5555 });
    world.openRun({ ticket: 'ta', wave: 1, worker: 'reviewer-r', dispatchedAt: T0 - 2 * H, state: 'dispatched', kind: 'review', reviews: runA });
    unattendedCountOnly(world.coord, 'fixture: the candidate read failed');
    unattendedCountOnly(world.coord, 'fixture: the candidate read failed');
    expect(world.programmeRow()).toMatchObject({ unmeasured: 2, lastUnmeasuredWhy: 'no-judged-input' });
  });

  it('control: with no active review run and the work run in review, nothing is counted', async () => {
    const world = await World.standard();
    setState(world, runIdOfA(world), 'awaiting-review');
    unattendedCountOnly(world.coord, 'fixture: the candidate read failed');
    expect(world.programmeRow()).toBeNull();
  });
});
