// Characterization: what the stall pass does today with a bound coordinator that has no open run (plan
// 2026-12-12-coordinator-unattended-work, Task U1-1; spec 2026-12-12-coordinator-unattended-work-design.md §6.1).
//
// Such a coordinator is judged by the REGISTRY-ROW loop only, as an orphan candidate, because no run names it and no run
// worker's claimant list reaches it. The unattended lane's FILL (U1-4, U1-7) gives that same coordinator a `sessions` entry in
// the judged input, so the lane can read it. This file pins, GREEN ON `main` before the fill exists, what the orphan arm does
// for such a row, so the fill is proved to change nothing it did:
//   (a) no orphan candidate: no feed line, no mail, no push and no run event, however many passes run;
//   (b) an orphan-D candidate (a restart that lost background tasks): the orphan arm's one self-mail at ORPHAN_D_IDLE_MS, its one
//       push at ORPHAN_PUSH_MS, no row on any run, and the feed as it stands today.
// It drives the real path through `FleetWatcher.sweepStalls` over `helpers/unattendedGateFixture.ts`'s world: a programme made
// active and its coordinator bound by `startOwnedInTx`, no plan and no run, so the unattended lane has nothing ready to say.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { STALL_SWEEP_MS } from '../src/watch.js';
import { ORPHAN_D_IDLE_MS, ORPHAN_PUSH_MS, STALL_ORPHANED_PREFIX } from '../src/coord/stall.js';
import { COORD, H, MIN, T0, World } from './helpers/unattendedGateFixture.js';

/** The arming the orphan arm sends under (`stall-sweep.test.ts`'s W2): live, escalate and the wave-2 marker rules. */
const W2: readonly string[] = ['stall-watch-live', 'stall-watch-escalate', 'stall-watch-w2-live'];
const RESTART_AT = T0 - H;
const D_AT = RESTART_AT + MIN + ORPHAN_D_IDLE_MS;
/** The feed titles the orphan arm leaves today for case (b): its one push's line, pinned from a green run on `main` before the fill. */
const FEED_TODAY: string[] = ['⚠ orphaned › coord-a'];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A bound coordinator of an active programme, no plan, no run: only a registry row, idle since a minute after its restart. */
const coordinatorOnly = async (marker: Record<string, unknown>): Promise<World> => {
  const world = await World.standard({ plan: null, run: null, names: W2 });
  world.setIdle(COORD, RESTART_AT + MIN, { event: 'SessionStart', at: RESTART_AT, turnAt: RESTART_AT - 900_000, stopAt: RESTART_AT - 600_000, ...marker });
  return world;
};
const operatorMail = (world: World): { toId: string; runId: number | null; kind: string; subject: string; at: number }[] =>
  world.coord.db.prepare("SELECT toId, runId, kind, subject, at FROM mail WHERE fromId = 'operator' ORDER BY id").all() as never;
const runEvents = (world: World): number => (world.coord.db.prepare('SELECT count(*) AS n FROM run_events').get() as { n: number }).n;
/** A pass at an absolute instant (the fixture's `pass` counts minutes from +0, and may be negative). */
const passAt = (world: World, ms: number): Promise<void> => world.pass((ms - T0) / MIN);

describe('a bound coordinator with no open run, judged as a registry row', () => {
  it('(a) no orphan candidate: no feed line, no mail, no push and no run event across a day of passes', async () => {
    // A restart that lost nothing (`lostBg` 0) is no candidate: the arm has nothing to say.
    const world = await coordinatorOnly({ lostBg: 0, lostKinds: '', lostIds: '' });
    for (let ms = D_AT - 5 * MIN; ms <= D_AT + 2 * ORPHAN_PUSH_MS; ms += 10 * MIN) await passAt(world, ms);
    expect(world.coord.feedEvents(2000)).toEqual([]);
    expect(operatorMail(world)).toEqual([]);
    expect(world.sent).toEqual([]);
    expect(runEvents(world)).toBe(0);
  });

  it('(b) an orphan-D candidate: one orphaned self-mail at ORPHAN_D_IDLE_MS, one push at ORPHAN_PUSH_MS, no run row, the feed as it stands', async () => {
    const world = await coordinatorOnly({ lostBg: 2, lostKinds: 'shell,subagent', lostIds: 'bsh1,bag2', restartAt: RESTART_AT });
    await passAt(world, D_AT - STALL_SWEEP_MS);
    expect(operatorMail(world)).toEqual([]);                       // a minute short of 15 minutes idle since the restart
    await passAt(world, D_AT);
    const mail = operatorMail(world);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ toId: COORD, runId: null, kind: 'status', at: D_AT });
    expect(mail[0]!.subject.startsWith(STALL_ORPHANED_PREFIX)).toBe(true);
    await passAt(world, D_AT + STALL_SWEEP_MS);
    await passAt(world, D_AT + 2 * STALL_SWEEP_MS);
    expect(operatorMail(world)).toHaveLength(1);                   // deduped by its subject
    expect(world.sent).toEqual([]);                                // the self-mail is delivered or not, the push waits ORPHAN_PUSH_MS
    await passAt(world, D_AT + ORPHAN_PUSH_MS - STALL_SWEEP_MS);
    expect(world.sent).toEqual([]);
    await passAt(world, D_AT + ORPHAN_PUSH_MS);
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]!.title.startsWith('⚠ orphaned')).toBe(true);
    expect(world.sent[0]).toMatchObject({ sessionId: COORD, tag: `orphaned-${COORD}-${RESTART_AT}` });
    expect(runEvents(world)).toBe(0);                              // a registry row's notice is run-less
    // The feed as it stands today: nothing from the unattended lane, and whatever the orphan arm writes, counted here.
    expect(world.unattendedFeedText()).toEqual([]);
    expect(world.coord.feedEvents(2000).map((e) => e.title)).toEqual(FEED_TODAY);
  });
});
