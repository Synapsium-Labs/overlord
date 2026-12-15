// The release gate for the coordinator's unattended-work lane, red by behaviour (plan 2026-12-12-coordinator-unattended-work,
// Task U1-1; spec 2026-12-12-coordinator-unattended-work-design.md §8, Table 12). Case F is the operator's fixture; C1 to C31
// are its controls. Every case is a few lines over `helpers/unattendedGateFixture.ts`, which builds the real world: a
// real `coord.db`, the programme made active and its coordinator bound by `startOwnedInTx`, the plan put through the plan
// store, runs and mail through their writers, then `FleetWatcher.sweepStalls`.
//
// WHAT IT READS. Only surfaces that exist on `main` today: the feed archive (the lane's dedupe key,
// `unattended:<program>:<ticketId>:<startedAt>:r<n>`, which the archive stores as SHA-256 hex) and the mail store. So on
// `main` the sweep runs and records nothing, and each case that expects a record fails on its ASSERTION, never on a
// missing module. A case that expects no line passes on `main` today: it is the control the lane must keep green.
// The episode, programme and step-word tables joined the gate in U1-5, as plain SELECTs through the fixture (`episodes`,
// `programmeRow`, `stepWords`): those assertions fail today too, on the assertion and never on a setup error, because the
// tables exist and the lane that fills them does not (U1-7 makes them green).
//
// TIME. `min(n)` is the instant of pass +n (minutes from the first pass). Passes run one minute apart, under
// `STALL_CLOCK_GAP_MS` (150 s), except the cases that need a gap (C4's third way, C9's restarts, C13, C26). An event "between
// two passes" runs half a minute before the pass that follows it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { COORDINATOR_PAUSE_MARKER } from '../src/coord/rundefs.js';
import { queueStallNotice } from '../src/coord/rundefsTx.js';
import { STALL_CHECK_PREFIX, stallDetail } from '../src/coord/stall.js';
import { H, MIN, T0, WORKER, COORD, COORD_UUID, PROG, World, min, at } from './helpers/unattendedGateFixture.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Before = (n: number) => void | Promise<void>;
const compose = (...fns: (Before | undefined)[]): Before => async (n: number) => { for (const f of fns) if (f !== undefined) await f(n); };
const runIdOfA = (world: World): number => (world.coord.db.prepare('SELECT id FROM runs WHERE program = ? ORDER BY id LIMIT 1').get(PROG) as { id: number }).id;

/** F's housekeeping, between two passes (Table 12, case F): around +10 a renewal handover ask and its handover note, around
 *  +15 a second system mail to the coordinator, around +20 the two mail acks and a thread note, around +40 a coordinator mail to
 *  A's worker with no `wait:`. Table 12 names no mail FROM A's worker in F, and a status mail from it would hand A the ball (the
 *  produced lane would consult), so there is none here. Mail lands at once (no mail sweep runs here, and a queued delivery would
 *  hold the coordinator on `queued-mail`). */
const housekeeping = (world: World, runA: number): Before => {
  let ask = 0;
  let second = 0;
  return (n: number): void => {
    if (n === 10) { ask = world.renewalAsk(); world.handoverNote(min(10) - 20_000); }
    if (n === 15) second = world.renewalAsk('notice: the shared build finished', 'for your information');
    if (n === 20) { world.ack(ask, min(20) - 30_000); world.ack(second, min(20) - 25_000); world.threadNote(min(20) - 20_000); }
    if (n === 40) world.mailWorker(runA, WORKER);
  };
};
/** The standard world and F's housekeeping over it. */
const fWorld = async (o: Parameters<typeof World.standard>[0] = {}): Promise<{ world: World; runA: number; hk: Before }> => {
  const world = await World.standard(o);
  const runA = o.run === null ? 0 : runIdOfA(world);
  return { world, runA, hk: housekeeping(world, runA) };
};
/** Nothing the lane could have said: no line of any round or episode, no feed word, no `unattended:` mail. */
const saysNothing = (world: World, o: { maxOff?: number } = {}): void => {
  expect(world.anything(o)).toEqual({ lines: [], text: [], mail: [] });
};
/** Table assertions run through the fixture. `count` reads one of the programme row's counters (0 before its row exists). */
const count = (world: World, field: string, program = PROG): number => Number(world.programmeRow(program)?.[field] ?? 0);
/** Before pass `n` (the state after pass `n - 1`), at every pass from `from` on: `check(n)` holds. */
const eachPass = (from: number, check: (n: number) => void): Before => (n) => { if (n >= from) check(n); };
/** B's episode keeps its first `startedAt` (+0) at every pass: it never moves. */
const startsAtZero = (world: World): Before => eachPass(1, () => expect(world.episodes({ ticket: 'tb' }).map((e) => e.startedOff)).toEqual([0]));
/** No episode row of any ticket exists at any pass. */
const noEpisodeEver = (world: World): Before => eachPass(0, () => expect(world.episodes()).toEqual([]));
/** A case of several hundred passes: measured at about 1.5 s on `main` (no lane yet); the lane adds its own reads each pass. */
const LONG = 60_000;
/** C18's 1500 one-minute passes: measured at about 4.8 s wall under `ccrc test --` on `main`, with no lane yet. The lane reads the
 *  plan, the runs and the block each pass, so the bound leaves 25 times that, never the 5 s default. */
const C18_TIMEOUT = 120_000;

describe('F: the operator\'s fixture', () => {
  it('F: B\'s episode opens at the first pass and r1 is one shadow "would nudge" line at +30, with no mail', async () => {
    const { world, hk } = await fWorld();
    await world.run(60, { before: compose(hk, startsAtZero(world)) });
    // r1 of B's episode, which opened at the first pass (`startedAt` +0, in the key), filed at +30 and never again.
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    expect(world.unattendedMail()).toEqual([]);
    expect(world.sent).toEqual([]);
    // B's episode row holds startedAt +0 at every pass to +60 (it never moves), r1At +30, and no r2 row before +90.
    expect(world.episodes().map((e) => e.ticket)).toEqual(['tb']);
    expect(world.episodes()[0]).toMatchObject({ startedOff: 0, endedBy: null, r1Off: 30, r2Off: null, r3Off: null });
  });
});

describe('C1 to C6: the named controls', () => {
  it('C1: a working owner holds B, so no episode opens for it', async () => {
    const { world, hk } = await fWorld();
    world.addSession({ id: 'worker-b', uuid: 'b'.repeat(36), pid: 4444 });
    world.openRun({ ticket: 'tb', wave: 2, worker: 'worker-b', dispatchedAt: T0 - 3 * H, state: 'working', workerMailAt: null, waitAt: null });
    const produces: Before = (n) => { world.setIdle('worker-b', min(n) - 40_000, { producedAt: min(n) - 45_000 }); };
    await world.run(60, { before: compose(hk, produces) });
    saysNothing(world);
  });

  it('C2: B was carried to phase 2, a real dependency on phase 1, so no episode opens (the carried row in phase 1 counts for nothing)', async () => {
    const { world, hk } = await fWorld({ plan: { tickets: ['ta', 'tb'], phases: [{ key: 'p1', refs: ['ta', 'tb'] }, { key: 'p2', refs: [] }] } });
    world.carry('tb', 'p1', 'p2', COORD, T0 - 3 * H);
    await world.run(60, { before: hk });
    saysNothing(world);
  });

  it('C3: with `coordinator-paused` standing there is no episode and no rung', async () => {
    const { world, hk } = await fWorld({ names: [COORDINATOR_PAUSE_MARKER] });
    await world.run(60, { before: compose(hk, noEpisodeEver(world)) });
    saysNothing(world);
    expect(world.episodes()).toEqual([]);                  // no episode row for B at any pass
  });

  it('C3: an open episode ends when the pause begins, so the r1 that would have come at +30 never does', async () => {
    const { world, hk } = await fWorld();
    const pauses: Before = (n) => { if (n === 10) world.names = [COORDINATOR_PAUSE_MARKER]; };
    await world.run(60, { before: compose(hk, pauses) });
    saysNothing(world);
    // B's episode (started +0) holds endedBy `held:paused`, ended at the +10 pass.
    expect(world.episodes()).toHaveLength(1);
    expect(world.episodes()[0]).toMatchObject({ ticket: 'tb', startedOff: 0, endedBy: 'held:paused', endedOff: 10, r1Off: null });
  });

  // C3a to C3c: the programme's stored state. An end also releases the binding (`decideInTx`), so the state hold is read before the
  // coordinator. The episode ends at the next pass, and a later resume opens a NEW episode at the first pass after it.
  const stateCase = (state: 'paused' | 'done' | 'abandoned'): (() => Promise<void>) => async () => {
    const { world, hk } = await fWorld();
    const moves: Before = (n) => {
      if (n === 10) world.moveProgramme(PROG, state, state === 'paused' ? 'pause' : 'ended', min(10) - 30_000);
      if (n === 40) {
        if (state === 'paused') world.moveProgramme(PROG, 'active', 'resume', min(40) - 30_000);
        else { world.moveProgramme(PROG, 'active', 'reopened', min(40) - 30_000); world.bindProgramme(PROG, { session: COORD, uuid: COORD_UUID }, min(40) - 29_000); }
      }
    };
    await world.run(75, { before: compose(hk, moves) });
    // The old episode's r1 (+30) falls inside the hold and is never filed; the resumed programme opens a fresh episode at +40.
    expect(world.lineAt(1)).toEqual([{ startedOff: 40, atOff: 70 }]);
    // The first episode (started +0) holds endedBy `held:programme-<state>`, ended at the +10 pass; the second starts +40.
    const rows = world.episodes({ ticket: 'tb' });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ startedOff: 0, endedBy: `held:programme-${state}`, endedOff: 10, r1Off: null });
    expect(rows[1]).toMatchObject({ startedOff: 40, endedBy: null, endedOff: null, r1Off: 70 });
  };
  it('C3a: the programme stored `paused` ends the episode at the next pass; a resume opens a new one', stateCase('paused'));
  it('C3b: the programme stored `done` ends the episode at the next pass; a reopen and a rebind open a new one', stateCase('done'));
  it('C3c: the programme stored `abandoned` ends the episode at the next pass; a reopen and a rebind open a new one', stateCase('abandoned'));

  it('C3d: a programme state that reads `unknown` is unmeasured and ends nothing: the same episode goes on with its first startedAt', async () => {
    const { world, hk } = await fWorld();
    const moves: Before = (n) => {
      if (n === 10) world.moveProgramme(PROG, 'unknown', 'repaired', min(10) - 30_000);
      if (n === 20) world.moveProgramme(PROG, 'active', 'repaired', min(20) - 30_000);
    };
    // The programme's `unmeasured` count rose on each pass from +10 to +19 (before pass n it holds the passes since +10), and no
    // episode row ended or opened in them: the one episode goes on.
    const rising = eachPass(11, (n) => {
      if (n <= 20) expect(count(world, 'unmeasured')).toBe(n - 10);
      expect(world.episodes({ ticket: 'tb' }).map((e) => ({ startedOff: e.startedOff, endedBy: e.endedBy }))).toEqual([{ startedOff: 0, endedBy: null }]);
    });
    await world.run(75, { before: compose(hk, moves, rising) });
    const r1 = world.lineAt(1);
    expect(r1).toHaveLength(1);
    expect(r1[0]!.startedOff).toBe(0);
    expect(count(world, 'unmeasured')).toBe(10);
    expect(world.programmeRow()).toMatchObject({ lastUnmeasuredWhy: 'programme-state-unknown' });
    expect(world.episodes()).toHaveLength(1);
  });

  it('C3e: the coordinator unbound in a hand-over gap ends the episode `coordinator-changed`; a later rebind opens a new one', async () => {
    const { world, hk } = await fWorld();
    const moves: Before = (n) => {
      if (n === 10) world.bindProgramme(PROG, null, min(10) - 30_000);
      if (n === 40) world.bindProgramme(PROG, { session: COORD, uuid: COORD_UUID }, min(40) - 30_000);
    };
    await world.run(75, { before: compose(hk, moves) });
    expect(world.lineAt(1)).toEqual([{ startedOff: 40, atOff: 70 }]);
    // The first episode holds endedBy `coordinator-changed`, ended at the +10 pass; the rebind opens a new one at +40.
    const rows = world.episodes({ ticket: 'tb' });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ startedOff: 0, endedBy: 'coordinator-changed', endedOff: 10, r1Off: null });
    expect(rows[1]).toMatchObject({ startedOff: 40, endedBy: null });
  });

  it('C4: the plan read fails: no episode and no rung', async () => {
    const { world, hk } = await fWorld();
    world.breakPlan();
    // The programme's `unmeasured` count rose on every pass (before pass n it holds the n passes before it).
    await world.run(35, { before: compose(hk, eachPass(1, (n) => expect(count(world, 'unmeasured')).toBe(n)), noEpisodeEver(world)) });
    saysNothing(world);
    expect(count(world, 'unmeasured')).toBe(36);
    expect(world.episodes()).toEqual([]);
  });

  it('C4: the programme state reads `unknown`: no episode and no rung', async () => {
    const { world, hk } = await fWorld();
    world.moveProgramme(PROG, 'unknown', 'repaired', T0 - 30 * MIN);
    await world.run(35, { before: compose(hk, eachPass(1, (n) => expect(count(world, 'unmeasured')).toBe(n)), noEpisodeEver(world)) });
    saysNothing(world);
    expect(count(world, 'unmeasured')).toBe(36);
    expect(world.programmeRow()).toMatchObject({ lastUnmeasuredWhy: 'programme-state-unknown' });
    expect(world.episodes()).toEqual([]);
  });

  it('C4: the candidate list unreadable for two passes; the next judged pass is past STALL_CLOCK_GAP_MS, so the gap rule holds that pass and r1 comes one pass later', async () => {
    const { world, hk } = await fWorld();
    const real = world.coord.stallCandidates.bind(world.coord);
    const unreadable: Before = (n) => {
      if (n === 28) world.coord.stallCandidates = () => ({ ok: false, kind: 'run-unreadable', detail: 'fixture: the run list is unreadable' });
      if (n === 30) world.coord.stallCandidates = real;
    };
    // Passes 28 and 29 read it unreadable; there is no pass at +30 or +31; +32 is three minutes after the last stamp.
    await world.run(60, { before: compose(hk, unreadable), skip: (n) => n === 30 || n === 31 });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 33 }]);
    // The programme's `unmeasured` count rose on passes +28 and +29 (the count-only pass, for the programme's working run A),
    // and no episode opened or ended in them: B's one episode goes on from +0.
    expect(count(world, 'unmeasured')).toBe(2);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'read' });   // the judged pass after the gap reads the programme again
    expect(world.episodes().map((e) => ({ ticket: e.ticket, startedOff: e.startedOff, endedBy: e.endedBy }))).toEqual([{ ticket: 'tb', startedOff: 0, endedBy: null }]);
  });

  it('C5: the parked run\'s `wait:` is the only wait, so B\'s episode opens and r1 is done at +30', async () => {
    const { world } = await fWorld();
    await world.run(40);
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });

  it('C6: a blocking operator item on run A does not stop B\'s r1; r3 holds, so no "would tell the operator" line follows its time', async () => {
    const { world, runA, hk } = await fWorld();
    world.coord.raiseItem({ program: PROG, runId: runA, raisedBy: COORD, kind: 'do', title: 'Decide the release', why: 'A waits on it',
      how: [], options: null, neededBy: 'blocking', soonLabel: null, secretSlot: null }, T0 - 2 * H);
    await world.run(340, { before: hk });                 // r3's time is about +330: 30 + 60 + 240
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    expect(world.lineAt(3)).toEqual([]);
    expect(world.unattendedFeedText().filter((t) => /would tell the operator/i.test(t))).toEqual([]);
    expect(world.sent).toEqual([]);
    // B's episode holds r1At, and its r3At stays null (the operator rung holds while the operator owes anything, §3.8).
    expect(world.episodes({ ticket: 'tb' })).toHaveLength(1);
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, r1Off: 30, r3Off: null });
  }, LONG);

  it('C6\'s control: with nothing owed, r3 is marked at +330, stored `delivery = shadow`, one "would tell the operator" line, no push (review F5, O7)', async () => {
    const { world, hk } = await fWorld();
    await world.run(340, { before: hk });
    expect(world.unattendedFeedText().filter((t) => /would tell the operator/i.test(t))).toHaveLength(1);
    expect(world.sent).toEqual([]);
    expect(world.unattendedMail()).toEqual([]);
    const b = world.episodes({ ticket: 'tb' });
    expect(b).toHaveLength(1);
    expect(b[0]!.r3Off).toBe(330);
    // The r3 mark writes the row's `delivery`; shadow only, so it reads `shadow`, never `live`.
    expect(b[0]!.delivery).toBe('shadow');
  }, LONG);
});

describe('Review F1 and F2: a reader the pass could not take is counted, never folded into absent', () => {
  it('F1: an active review run the judges skipped leaves the programme unmeasured: no episode opens and no rung is marked (§3.5, §3.9)', async () => {
    const { world, runA, hk } = await fWorld();
    world.addSession({ id: 'reviewer-r', uuid: 'e'.repeat(36), pid: 5555 });
    world.openRun({ ticket: 'ta', wave: 1, worker: 'reviewer-r', dispatchedAt: T0 - 2 * H, state: 'dispatched', kind: 'review', reviews: runA });
    // The judges skip the reviewer: its mail read answers not-ok, so the stall pass holds that subject and fills nothing for it.
    const real = world.coord.stallMailFor.bind(world.coord);
    vi.spyOn(world.coord, 'stallMailFor').mockImplementation((id, runIds, since) => (id === 'reviewer-r'
      ? { ok: false, kind: 'mail-unreadable', detail: 'fixture: the reviewer\'s mail is unreadable' } : real(id, runIds, since)));
    await world.run(60, { before: compose(hk, noEpisodeEver(world)) });
    saysNothing(world);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: 'no-judged-input' });
    expect(count(world, 'unmeasured')).toBe(61);
  }, LONG);

  it('F2: a programme-level read that throws is warned and counted unmeasured by its own name', async () => {
    const { world, hk } = await fWorld();
    vi.spyOn(world.coord, 'unattendedProgrammeOf').mockImplementation(() => { throw new Error('fixture: the programme row is unreadable'); });
    await world.run(5, { before: hk });
    expect(world.episodes()).toEqual([]);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: 'unattendedProgrammeOf' });
    expect(count(world, 'unmeasured')).toBe(6);
    expect(world.warns.filter((w) => w.includes('at unattendedProgrammeOf'))).toHaveLength(6);   // once a pass
  });
});

describe('C7 to C13: the moving-run rule, suspensions, progress, rebind, phases and the gap', () => {
  it('C7: a third ticket whose worker produced 10 minutes ago moves, so no episode; 30 minutes after it stops, one opens', async () => {
    const { world, hk } = await fWorld({ plan: { tickets: ['ta', 'tb', 'tc'], phases: [{ key: 'p1', refs: ['ta', 'tb', 'tc'] }] } });
    world.addSession({ id: 'worker-c', uuid: 'd'.repeat(36), pid: 4444 });
    world.openRun({ ticket: 'tc', wave: 3, worker: 'worker-c', dispatchedAt: T0 - 3 * H, state: 'working', workerMailAt: null, waitAt: null });
    world.setIdle('worker-c', min(-10) + 10_000, { producedAt: min(-10) });
    await world.run(60, { before: hk });
    const r1 = world.lineAt(1);
    expect(r1).toHaveLength(1);
    // No episode while tc moves (its production 10 minutes old at +0 lasts until +20); the episode opens at the first pass
    // after, and r1 comes 30 minutes later.
    expect(r1[0]!.startedOff).toBeGreaterThanOrEqual(20);
    expect(r1[0]!.startedOff).toBeLessThanOrEqual(21);
    expect(r1[0]!.atOff - r1[0]!.startedOff).toBe(30);
  });

  it('C8: the coordinator reads `working` from +25 to +50: r1 waits until idle, then is done at once with the first startedAt', async () => {
    const { world, hk } = await fWorld();
    const busy: Before = (n) => {
      if (n === 25) world.setBusy(COORD, min(25) - 30_000);
      if (n === 50) world.setIdle(COORD, min(50) - 30_000);
    };
    await world.run(60, { before: compose(hk, busy) });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 50 }]);
  });

  describe('C9: a blocking suspension', () => {
    /** A programme condition block recorded at +5 with `expiresAt` +120 (a time wake), woken after the +42 pass and before +43. */
    const blockWorld = async (skip: (n: number) => boolean): Promise<World> => {
      const { world, hk } = await fWorld();
      let blockId = 0;
      const block: Before = (n) => {
        if (n === 5) {
          blockId = world.coord.insertCall(PROG, COORD, { class: 'block', runId: null, question: null, options: null, chosen: 'wait for the shared build',
            why: 'the build is running', reversible: true, wakeOn: `time:${min(120)}` }, null, min(5) - 30_000);
        }
        if (n === 43) world.coord.markBlockWoken(blockId, min(43) - 30_000);
      };
      await world.run(70, { before: compose(hk, block), skip });
      return world;
    };
    it('C9: the episode keeps its startedAt, no rung comes before +52, and r1 is done at +52, 10 minutes after the last read of the block', async () => {
      const world = await blockWorld(() => false);
      // Not +53 (a grace counted from the wake) and not +130 (one counted from `expiresAt`).
      expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 52 }]);
      // The episode's `lastBlockedAt` is +42, the last pass that read the block, and its startedAt is +0.
      expect(world.episodes({ ticket: 'tb' })).toHaveLength(1);
      expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, lastBlockedOff: 42, r1Off: 52, endedBy: null });
    });
    it('C9: with no pass from +44 to +47 the +48 pass is a gap pass and r1 still comes at +52 (the grace reads the stored +42, never a memory)', async () => {
      const world = await blockWorld((n) => n >= 44 && n <= 47);
      expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 52 }]);
      expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, lastBlockedOff: 42, r1Off: 52 });
    });
    it('C9: with no pass from +49 to +51 the +52 pass is the first after a restart and a gap pass, so r1 comes at +53', async () => {
      const world = await blockWorld((n) => n >= 49 && n <= 51);
      expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 53 }]);
      expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, lastBlockedOff: 42, r1Off: 53 });
    });
  });

  describe('C9b: a block that names a ticket (U4-1)', () => {
    /** A block naming `tb` recorded between +4 and +5 with the given wake, and optionally woken between +19 and +20. */
    const ticketBlockWorld = async (wake: string, wokenAt: number | null): Promise<World> => {
      const { world, hk } = await fWorld();
      let blockId = 0;
      const block: Before = (n) => {
        if (n === 5) {
          blockId = world.coord.insertCall(PROG, COORD, { class: 'block', runId: null, question: null, options: null, chosen: 'wait for the shared build',
            why: 'tb waits on it', reversible: true, wakeOn: wake as never, ticketKey: 'tb' }, null, min(5) - 30_000);
        }
        if (wokenAt !== null && n === wokenAt) world.coord.markBlockWoken(blockId, min(wokenAt) - 30_000);
      };
      await world.run(40, { before: compose(hk, block) });
      return world;
    };
    it('C9b: B\'s open episode ends exactly `not-ready:deferred` at the +5 pass with no rung, no line and no mail; woken at +20, B reads ready again and a NEW episode opens', async () => {
      const world = await ticketBlockWorld(`time:${min(120)}`, 20);
      saysNothing(world);
      const rows = world.episodes({ ticket: 'tb' });
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ startedOff: 0, endedBy: 'not-ready:deferred', endedOff: 5, r1Off: null });
      expect(rows[1]).toMatchObject({ startedOff: 20, endedBy: null, r1Off: null });
    });
    it('C9b: the block lapsing at its own time (+15) frees B the same way, with a new episode and a later startedAt', async () => {
      const world = await ticketBlockWorld(`time:${min(15)}`, null);
      saysNothing(world);
      const rows = world.episodes({ ticket: 'tb' });
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ startedOff: 0, endedBy: 'not-ready:deferred', endedOff: 5 });
      expect(rows[1]).toMatchObject({ endedBy: null });
      expect(rows[1]!.startedOff).toBeGreaterThanOrEqual(15);
    });
    it('C9b: a live block naming `ta` does not suspend the programme: B (`tb`) keeps its open episode and its r1 comes at +30 as with no block', async () => {
      const { world, hk } = await fWorld();
      const block: Before = (n) => {
        if (n === 5) {
          world.coord.insertCall(PROG, COORD, { class: 'block', runId: null, question: null, options: null, chosen: 'wait for the shared build',
            why: 'ta waits on it', reversible: true, wakeOn: `time:${min(120)}` as never, ticketKey: 'ta' }, null, min(5) - 30_000);
        }
      };
      await world.run(40, { before: compose(hk, block) });
      expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
      expect(world.episodes({ ticket: 'tb' })).toHaveLength(1);
      expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, r1Off: 30, endedBy: null });
    });
  });

  it('C10: the coordinator opens B\'s run at +35: the episode ends `progress:run-opened`, with a "moved anyway" line', async () => {
    const { world, hk } = await fWorld();
    const opens: Before = (n) => {
      if (n === 35) world.openRun({ ticket: 'tb', wave: 2, worker: 'worker-b', dispatchedAt: min(35) - 30_000, state: 'planned' });
    };
    await world.run(60, { before: compose(hk, opens) });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    expect(world.coord.feedEvents(2000).map((e) => `${e.title} ${e.body}`).filter((t) => /moved anyway/i.test(t))).toHaveLength(1);
    // The episode holds endedBy `progress:run-opened`, ended at the +35 pass, five minutes after its shadow r1.
    expect(world.episodes({ ticket: 'tb' })).toHaveLength(1);
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, r1Off: 30, endedBy: 'progress:run-opened', endedOff: 35 });
  });

  it('C11: the binding moves to a new conversation of the same session at +15: the episode keeps its startedAt', async () => {
    const { world, hk } = await fWorld();
    const rebinds: Before = (n) => { if (n === 15) world.rebindCoordinator('e'.repeat(36), min(15) - 30_000); };
    await world.run(60, { before: compose(hk, rebinds) });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    // The episode row's startedAt is +0 and endedBy is null at +60 (no `coordinator-changed`).
    expect(world.episodes({ ticket: 'tb' })).toHaveLength(1);
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, endedBy: null, endedOff: null });
  });

  it('C12: phase 1 empty (a dropped ticket), phase 2 all carried out, A and B in phase 3: phase 3 is current and the episode opens', async () => {
    const { world, hk } = await fWorld({ plan: { tickets: ['td', 'ta', 'tb'],
      phases: [{ key: 'p1', refs: ['td'] }, { key: 'p2', refs: ['ta', 'tb'] }, { key: 'p3', refs: [] }] } });
    world.dropTicket('td', T0 - 4 * H);
    world.carry('ta', 'p2', 'p3', COORD, T0 - 3 * H);
    world.carry('tb', 'p2', 'p3', COORD, T0 - 3 * H);
    await world.run(40, { before: hk });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    // The programme's `skippedEmpty` is 1 (phase 1, empty), and the carried-out phase 2 counts nothing: it is passed, not skipped.
    expect(world.programmeRow()).toMatchObject({ skippedEmpty: 1, lastReading: 'read' });
  });

  it('C13: no judged pass between +10 and +50: no rung at +50 (a gap pass), and r1 at the next judged pass with the first startedAt', async () => {
    const { world, hk } = await fWorld();
    await world.run(60, { before: hk, skip: (n) => n > 10 && n < 50 });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 51 }]);
  });
});

describe('C14 and C31: delivery behind the row\'s gate', () => {
  // C14: the row is seeded Live through the store (the floor guards the door only, so the fixture writes the stored choice
  // directly). U1 held this case as an expected failure until the live wave lifted the row's gate and added delivery (spec §15);
  // U5-1 removed the marker.
  it('C14: Live delivery: r1 is one system mail with the exact `unattended:` subject, never pushed, and a second pass sends nothing', async () => {
    const { world, hk } = await fWorld();
    world.coord.setLaneArm('stall-unattended' as never, 'live', T0 - 30 * MIN);
    await world.run(30, { before: hk });
    const mail = world.unattendedMail();
    expect(mail).toHaveLength(1);
    // The subject is the oldest named episode's key; its ticket is named by its id (the key of Table 9), and r1 goes to the coordinator.
    expect(mail[0]!.subject).toBe(World.keyOf(PROG, world.tid('tb'), min(0), 1));
    expect(mail[0]!.toId).toBe(COORD);
    expect(world.sent).toEqual([]);
    await world.pass(30.5);
    await world.pass(31);
    expect(world.unattendedMail()).toHaveLength(1);
  });

  it('C31: the row stored Live while its gate stands: B\'s r1 is marked, every rung is shadow, and no mail is queued', async () => {
    const { world, hk } = await fWorld();
    world.coord.setLaneArm('stall-unattended' as never, 'live', T0 - 30 * MIN);
    await world.run(60, { before: hk });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    expect(world.unattendedMail()).toEqual([]);
    expect(world.sent).toEqual([]);
    // Every rung row marked reads `delivery = 'shadow'`, B's r1 among them.
    const marked = world.episodes().filter((e) => e.r1Off !== null || e.r2Off !== null || e.r3Off !== null);
    expect(marked.map((e) => e.ticket)).toEqual(['tb']);
    expect(marked.every((e) => e.delivery === 'shadow')).toBe(true);
    expect(marked[0]).toMatchObject({ r1Off: 30 });
  });
});

describe('C15 to C21: what moves a run, and what does not', () => {
  it('C15: A\'s worker answers the coordinator\'s probe every 10 minutes: A is not moving, B keeps its startedAt, r1 is done at +30', async () => {
    const { world, runA, hk } = await fWorld();
    const probes: Before = (n) => {
      if (n > 0 && n % 10 === 0 && n !== 40) {
        const probe = world.mailWorker(runA, WORKER);
        const reply = world.mailCoordinator(runA, WORKER, 'status');
        world.ack(probe, min(n) - 20_000);
        world.ack(reply, min(n) - 10_000);
      }
    };
    await world.run(40, { before: compose(hk, probes) });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });

  it('C16: the watch\'s own quiet r1 on A at +12 and the coordinator\'s re-advance of A at +18 do not move A: startedAt unchanged, r1 at +30', async () => {
    const { world, runA, hk } = await fWorld();
    const watch: Before = (n) => {
      if (n === 12) {
        const run = world.coord.run(runA);
        if (!run.ok || run.run === null) throw new Error('fixture: run A unreadable');
        const q = queueStallNotice(world.coord as never, run.run, { detail: stallDetail('live', 'quiet', 1, T0 - 3 * H - 50 * MIN), at: min(12) - 30_000,
          toId: WORKER, kind: 'status', subject: `${STALL_CHECK_PREFIX} A has been quiet`, body: 'Are you still on it?' });
        if (!q.queued) throw new Error(`fixture: the quiet r1 was not queued: ${q.why}`);
        world.deliver(q.mailId, min(12) - 20_000);
      }
      if (n === 18) { const adv = world.coord.advance(runA, 'working', 'coordinator'); void adv; }
    };
    await world.run(40, { before: compose(hk, watch) });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });

  it('C17: B\'s last run failed: B is not ready, so no rung', async () => {
    const { world, hk } = await fWorld();
    const failedRun = world.openRun({ ticket: 'tb', wave: 2, worker: 'worker-b', dispatchedAt: T0 - 3 * H, state: 'working', workerMailAt: null, waitAt: null });
    at(T0 - 2 * H);
    const closed = world.coord.closeRun({ runId: failedRun, finalState: 'failed', causedBy: 'coordinator', handoffCommit: null, program: PROG, viaClosing: true });
    if (closed.ok === false) throw new Error(`fixture: the failed close was refused: ${JSON.stringify(closed)}`);
    // The programme's `failedRetry` count is 1 at every pass, and no episode row opens for B.
    await world.run(60, { before: compose(hk, eachPass(1, () => expect(count(world, 'failedRetry')).toBe(1)), noEpisodeEver(world)) });
    saysNothing(world);
    expect(count(world, 'failedRetry')).toBe(1);
    expect(world.episodes()).toEqual([]);
  });

  it('C18: a programme block re-recorded every 20 hours, with passes every minute for 25 hours: past 24 hours of block time the episode reaches r1 via the ceiling', async () => {
    const { world, hk } = await fWorld();
    const rerecord: Before = (n) => {
      if (n === 5 || n === 5 + 20 * 60) {
        world.coord.insertCall(PROG, COORD, { class: 'block', runId: null, question: null, options: null, chosen: 'wait for the shared build',
          why: 'the build is running', reversible: true, wakeOn: `time:${min(n) + 24 * 60 * MIN}` }, null, min(n) - 30_000);
      }
    };
    await world.run(25 * 60, { before: compose(hk, rerecord) });
    const r1 = world.lineAt(1, 'tb', { maxOff: 10 });
    expect(r1).toHaveLength(1);
    expect(r1[0]!.startedOff).toBe(0);
    // Past 24 hours of block time (the block was first read at +5): 10 minutes after the last stamp, not before the ceiling.
    expect(r1[0]!.atOff).toBeGreaterThanOrEqual(24 * 60);
    expect(r1[0]!.atOff).toBeLessThanOrEqual(24 * 60 + 40);
    // The episode row holds `viaCeiling` set and a `lastBlockedAt` that no pass after the ceiling re-stamped: its block time stopped
    // at 24 hours, so the last stamp is the pass that reached it, and r1 comes exactly the 10-minute grace after that stamp.
    const row = world.episodes({ ticket: 'tb' });
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({ startedOff: 0, viaCeiling: true, endedBy: null });
    expect(row[0]!.blockSuspendedMs).toBeGreaterThanOrEqual(24 * H);
    expect(row[0]!.blockSuspendedMs).toBeLessThan(24 * H + 5 * MIN);
    expect(row[0]!.lastBlockedOff).toBeLessThanOrEqual(24 * 60 + 5);
    expect(row[0]!.r1Off! - row[0]!.lastBlockedOff!).toBe(10);
  }, C18_TIMEOUT);

  /** C19's world: two programmes of one coordinator, built under two uuids of one session id. `prog-a` holds ticket A (a working
   *  run) and B and C ready; `prog-b` holds Q-A (a working run) and Q-B ready, so three episodes open at +0. */
  const twoProgrammes = async (): Promise<World> => {
    const world = await World.standard({ plan: { tickets: ['ta', 'tb', 'tc'], phases: [{ key: 'p1', refs: ['ta', 'tb', 'tc'] }] } });
    const UUID_2 = 'f'.repeat(36);
    world.setUuid(COORD, UUID_2);
    world.startProgramme('prog-b', COORD, UUID_2, T0 - 4 * H);
    world.putPlan('prog-b', { tickets: ['qa', 'qb'], phases: [{ key: 'q1', refs: ['qa', 'qb'] }] }, T0 - 4 * H + MIN, 'eq');
    world.addSession({ id: 'worker-q', uuid: '9'.repeat(36), pid: 4545 });
    world.openRun({ ticket: 'qa', wave: 1, worker: 'worker-q', dispatchedAt: T0 - 4 * H, state: 'working', workerMailAt: T0 - 3 * H - 50 * MIN,
      waitAt: T0 - 3 * H - 40 * MIN, program: 'prog-b', claimedBy: COORD, claimedByUuid: UUID_2 });
    world.setIdle('worker-q', T0 - 2 * H);
    return world;
  };
  it('C19: two programmes of one coordinator, built under two uuids of one session id, three due episodes: one digest line, the oldest programme first', async () => {
    const world = await twoProgrammes();
    await world.run(40);
    const first = world.lines({ program: PROG }).filter((l) => l.round === 1);
    const second = world.lines({ program: 'prog-b' }).filter((l) => l.round === 1);
    // One shadow digest line for the coordinator, naming the oldest programme's episode; not one line per episode.
    expect(first).toHaveLength(1);
    expect(second).toEqual([]);
    expect(first[0]!.at).toBe(min(30));
    // All three episodes' r1At are marked; their rows hold exactly one distinct `r1Mail` key (the digest's subject, which names the
    // oldest programme's oldest episode), and never a floor count, which reads a short span here.
    const rows = [...world.episodes({ program: PROG }), ...world.episodes({ program: 'prog-b' })];
    expect(rows.map((e) => e.ticket).sort()).toEqual(['qb', 'tb', 'tc']);
    expect(rows.map((e) => e.r1Off)).toEqual([30, 30, 30]);
    expect([...new Set(rows.map((e) => e.r1Mail))]).toEqual([World.keyOf(PROG, world.tid('tb'), min(0), 1)]);
    // The floor reader's digest count is 1 with a span of 2 programmes and 1 day (short).
    expect(world.coord.unattendedFloorRecord()).toEqual({ digests: 1, programmes: 2, days: 1 });
  });

  it('C19 variant: one digest over two programmes marks each episode by its own programme\'s readings: a turn past the ceiling on one, a run in review on the other', async () => {
    const world = await twoProgrammes();
    // prog-a's worker is inside a turn that began 2 hours 10 minutes before +0 with a busy live word (C28's counted false positive);
    // prog-b's run Q-A is in review, which counts in its own context at r1 and in nobody else's.
    world.setBusy(WORKER, T0 - 130 * MIN);
    world.setLiveWordOnly(WORKER, 'busy', min(-1));
    const qRun = (world.coord.db.prepare("SELECT id FROM runs WHERE program = 'prog-b' ORDER BY id LIMIT 1").get() as { id: number }).id;
    at(T0 - 90 * MIN);
    const adv = world.coord.advance(qRun, 'awaiting-review', 'coordinator');
    if (!adv.ok) throw new Error(`fixture: the review state was refused: ${JSON.stringify(adv)}`);
    await world.run(40);
    const own = world.episodes({ program: PROG });
    const other = world.episodes({ program: 'prog-b' });
    expect(own.map((e) => e.ticket)).toEqual(['tb', 'tc']);
    expect(other.map((e) => e.ticket)).toEqual(['qb']);
    // Each programme's episodes hold their own `rungsInLongTurn` (1 against 0) and their own `contextAtR1`, though one mail covered them.
    expect(own.map((e) => e.rungsInLongTurn)).toEqual([1, 1]);
    expect(other.map((e) => e.rungsInLongTurn)).toEqual([0]);
    expect(own.map((e) => e.contextAtR1)).toEqual([expect.objectContaining({ runsInReviewOrMerging: 0 }), expect.objectContaining({ runsInReviewOrMerging: 0 })]);
    expect(other[0]!.contextAtR1).toMatchObject({ runsInReviewOrMerging: 1 });
    expect(new Set([...own, ...other].map((e) => e.r1Mail)).size).toBe(1);
  });

  // U5-1: C19's digest with the row Live (spec §6.2's Live column). One system mail covers all three due episodes; it is the mail
  // the shadow line stood for, under the same key, and every covered episode is marked `live` under that key.
  it('C19 Live: two programmes of one coordinator, three due episodes: ONE system mail from `operator`, subject the oldest episode\'s key, every episode marked live under it', async () => {
    const world = await twoProgrammes();
    world.coord.setLaneArm('stall-unattended' as never, 'live', T0 - 30 * MIN);
    await world.run(40);
    const key = World.keyOf(PROG, world.tid('tb'), min(0), 1);
    const mail = world.coord.db.prepare("SELECT fromId, toId, subject, body, runId FROM mail WHERE subject LIKE 'unattended:%' ORDER BY id").all() as
      { fromId: string; toId: string; subject: string; body: string; runId: number | null }[];
    expect(mail.map((m) => [m.fromId, m.toId, m.subject, m.runId])).toEqual([['operator', COORD, key, null]]);
    // The oldest programme first, each named by its oldest due ticket, with the count of its others.
    const body = mail[0]!.body;
    expect(body.indexOf(PROG)).toBeGreaterThan(-1);
    expect(body.indexOf(PROG)).toBeLessThan(body.indexOf('prog-b'));
    const rows = [...world.episodes({ program: PROG }), ...world.episodes({ program: 'prog-b' })];
    expect(rows.map((e) => [e.ticket, e.r1Off, e.delivery, e.r1Mail])).toEqual([
      ['tb', 30, 'live', key], ['tc', 30, 'live', key], ['qb', 30, 'live', key],
    ]);
    expect(world.sent).toEqual([]);
    // A Live digest is not a shadow would-be mail: the floor reader counts none of it.
    expect(world.coord.unattendedFloorRecord().digests).toBe(0);
  });

  // C20 and C21: A is moving for 30 minutes from a first sign of work, so B's episode is SUSPENDED `moving`, keeps its startedAt,
  // and r1 is done when the window ends (at most 30 minutes late). Red against the old rule, where it ended `held:moving`
  // and a new episode opened.
  const suspendedUntilWindowEnds = (world: World): void => {
    const r1 = world.lineAt(1, 'tb', { maxOff: 90 });
    expect(r1).toHaveLength(1);
    expect(r1[0]!.startedOff).toBe(0);
    expect(r1[0]!.atOff).toBeGreaterThanOrEqual(50);
    expect(r1[0]!.atOff).toBeLessThanOrEqual(80);
    // The episode (started +0) is suspended `moving` from +20 to the window's end, never ended or reset: its row keeps its startedAt
    // and grows `suspendedMs` by about the 30 minutes of the window, never `blockSuspendedMs`; the step-side history holds the word
    // from its first sighting (+20 or the pass after) to the window's end, and the word is cleared by the end of the case.
    const row = world.episodes({ ticket: 'tb' });
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({ startedOff: 0, endedBy: null, blockSuspendedMs: 0, stepWord: null });
    expect(row[0]!.suspendedMs).toBeGreaterThanOrEqual(25 * MIN);
    expect(row[0]!.suspendedMs).toBeLessThanOrEqual(40 * MIN);
    const words = world.stepWords('tb');
    expect(words.map((w) => w.word)).toEqual([null, 'moving', null]);
    expect(words[1]!.atOff).toBeGreaterThanOrEqual(20);
    expect(words[1]!.atOff).toBeLessThanOrEqual(21);
    expect(words[2]!.atOff).toBeGreaterThanOrEqual(50);
    expect(words[2]!.atOff).toBeLessThanOrEqual(55);
  };
  it('C20: A\'s tip row is first seen at the sweep after the coordinator\'s mail at +20 (written at sweep time): A reads moving for 30 minutes', async () => {
    // The produced lane consults the tip only where the marker ladder decides r1 (`stall-watch-w2-live`), and the worker holds the ball.
    const { world, runA, hk } = await fWorld({ run: { tipRow: false }, names: ['stall-watch-w2-live'] });
    expect(world.tipSeenAt(runA)).toBeNull();
    const probe: Before = (n) => { if (n === 20) world.mailWorker(runA, WORKER); };
    await world.run(85, { before: compose(hk, probe) });
    // The fixture reaches the path: the consulted pass stamped the tip row at the sweep's own time.
    expect(world.tipSeenAt(runA)).toBe(min(20));
    suspendedUntilWindowEnds(world);
  }, LONG);

  describe('C21: a producing reply moves A the same way, three ways', () => {
    const producing = (shape: (world: World, n: number) => void): (() => Promise<void>) => async () => {
      const { world, runA, hk } = await fWorld();
      const probe: Before = (n) => { if (n === 20) world.mailWorker(runA, WORKER); shape(world, n); };
      await world.run(85, { before: compose(hk, probe) });
      suspendedUntilWindowEnds(world);
    };
    it('C21: A\'s worker answers the probe with one non-plumbing tool call (its marker\'s producedAt is +20)',
      producing((world, n) => { if (n === 20) world.setIdle(WORKER, min(20) - 10_000, { producedAt: min(20) - 15_000 }); }), LONG);
    it('C21: A\'s worker gets its first prompt after an interrupted turn (a working marker at +20, producedAt +20, done at +25)',
      producing((world, n) => {
        if (n === 20) { world.setBusy(WORKER, min(20) - 20_000, { producedAt: min(20) - 15_000 }); }
        if (n === 25) world.setIdle(WORKER, min(25) - 30_000, { producedAt: min(20) - 15_000 });
      }), LONG);
    it('C21: A\'s worker\'s probe-answering turn ends `failed` (a provider error, producedAt +20)',
      producing((world, n) => {
        if (n === 20) world.setIdle(WORKER, min(20) - 10_000, { state: 'failed', event: 'StopFailure', err: 'server_error', producedAt: min(20) - 15_000 });
      }), LONG);
  });
});

describe('C22 to C31: the fill, the readings and the ceiling', () => {
  it('C22: the programme has no open run and the coordinator is an idle registry row: the fill gives it a sessions entry, B\'s episode opens and r1 is done at +30', async () => {
    const { world } = await fWorld({ run: null });
    await world.run(40);
    // With no run, A is ready too (both open at +0), and the one digest line names the oldest episode, ties by ticket id (§6.5,
    // `unattendedDigest`): A's key. B's episode is marked in the same digest.
    expect(world.lineAt(1, 'ta')).toEqual([{ startedOff: 0, atOff: 30 }]);
    // With the fill removed r1 never comes (the mutant of §6.1); B's episode row holds startedAt +0.
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, r1Off: 30 });
  });

  it('C23: one worker holds run X of programme P (dispatched 2 hours ago) and run Y of programme Q (dispatched 10 minutes ago, its primary): P reads X by its own dispatch time, so P\'s ready step opens an episode', async () => {
    const { world, hk } = await fWorld({ run: { dispatchedAt: T0 - 2 * H, workerMailAt: T0 - 2 * H + 10 * MIN, waitAt: T0 - 2 * H + 20 * MIN } });
    const COORD_B = 'coord-b';
    const UUID_B = '8'.repeat(36);
    world.addSession({ id: COORD_B, uuid: UUID_B, pid: 4545 });
    world.startProgramme('prog-q', COORD_B, UUID_B, T0 - 3 * H);
    world.putPlan('prog-q', { tickets: ['qa'], phases: [{ key: 'q1', refs: ['qa'] }] }, T0 - 3 * H + MIN, 'eq');
    world.setIdle(COORD_B, T0 - H);
    const yRun = world.openRun({ ticket: 'qa', wave: 1, worker: WORKER, dispatchedAt: min(-10), state: 'working', workerMailAt: null, waitAt: null,
      program: 'prog-q', claimedBy: COORD_B, claimedByUuid: UUID_B });
    // The tip fact reads the primary's row (Table 2): Y's row is dated with Y's dispatch by the fixture, so it is set back with X's, to
    // leave the dispatch time the one fact that differs between the two runs (the spec's "no production since").
    world.coord.db.prepare('UPDATE run_tip_seen SET seenAt = ? WHERE runId = ?').run(T0 - 2 * H, yRun);
    await world.run(40, { before: hk });
    // Reading the primary's dispatch time (Y, 10 minutes old) would hold P until +20 and put r1 at +51.
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });

  it('C24: A an in-place run of the coordinator: the programme reads unmeasured while it is open, so no episode opens or ends', async () => {
    const { world } = await fWorld({ run: null });
    const inPlace = world.openRun({ ticket: 'ta', wave: 1, worker: COORD, dispatchedAt: T0 - 4 * H, state: 'planned' });
    const bound = world.coord.bindInPlace(inPlace, COORD, 'ws/coord-a-sibling', [], T0 - 4 * H);
    if (!bound.ok) throw new Error(`fixture: bindInPlace refused: ${JSON.stringify(bound)}`);
    // The programme's `unmeasured` count rose on every pass, with reason `in-place-run`; no episode row opened or ended.
    await world.run(40, { before: compose(eachPass(1, (n) => expect(count(world, 'unmeasured')).toBe(n)), noEpisodeEver(world)) });
    saysNothing(world);
    expect(count(world, 'unmeasured')).toBe(41);
    expect(world.programmeRow()).toMatchObject({ lastUnmeasuredWhy: 'in-place-run' });
    expect(world.episodes()).toEqual([]);
  });

  it('C25: B is removed from phase 1\'s references at +20: the episode ends `not-ready:unsequenced` at the next pass, with no rung', async () => {
    const { world, hk } = await fWorld();
    const drop: Before = (n) => { if (n === 20) world.removeRef('p1', 'tb', COORD, min(20) - 30_000); };
    await world.run(60, { before: compose(hk, drop) });
    saysNothing(world);
    // The episode holds endedBy `not-ready:unsequenced`, ended at the +20 pass. An unmeasured pass in between ends nothing.
    expect(world.episodes({ ticket: 'tb' })).toHaveLength(1);
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, endedBy: 'not-ready:unsequenced', endedOff: 20, r1Off: null });
  });

  it('C26: no judged pass for 30 hours: the first pass after the gap ends the episode `gap`; B, still ready, opens a new one with a fresh startedAt and no rung on that pass', async () => {
    const { world, hk } = await fWorld();
    const back = 10 + 30 * 60;                              // the first pass after the 30-hour gap
    await world.run(back + 35, { before: hk, skip: (n) => n > 10 && n < back });
    // The first episode never reached r1 (it was 10 minutes old); the second starts at the first pass back and rings 30 minutes on.
    expect(world.lines({ maxOff: back + 40 }).filter((l) => l.round === 1).map((l) => ({ startedOff: l.startedOff, atOff: (l.at - T0) / MIN })))
      .toEqual([{ startedOff: back, atOff: back + 30 }]);
    // The first episode holds endedBy `gap`, ended at pass +${back}; the second holds startedAt +${back} and no rung on that pass
    // (its r1 is the +30 line above).
    const rows = world.episodes({ ticket: 'tb' });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ startedOff: 0, endedBy: 'gap', endedOff: back, r1Off: null });
    expect(rows[1]).toMatchObject({ startedOff: back, endedBy: null, r1Off: back + 30 });
  }, LONG);

  it('C27: A\'s worker is inside one turn from +5 (marker `working`, live word busy, no production since): A reads moving while the turn holds, so B gets no r1', async () => {
    const { world, hk } = await fWorld();
    const turn: Before = (n) => { if (n === 6) world.setBusy(WORKER, min(5)); };
    await world.run(60, { before: compose(hk, turn) });
    saysNothing(world);
    // B's episode is suspended `moving` from +6, never ended or reset, with no r1 row: it keeps its startedAt, its suspended time
    // grows by the minutes of the turn (about 55 by +60) and never its block time, and the history holds `moving` from +6.
    const row = world.episodes({ ticket: 'tb' });
    expect(row).toHaveLength(1);
    expect(row[0]).toMatchObject({ startedOff: 0, endedBy: null, r1Off: null, blockSuspendedMs: 0, stepWord: 'moving' });
    expect(row[0]!.suspendedMs).toBeGreaterThanOrEqual(50 * MIN);
    expect(row[0]!.suspendedMs).toBeLessThanOrEqual(60 * MIN);
    expect(world.stepWords('tb').map((w) => [w.word, w.atOff])).toEqual([[null, 0], ['moving', 6]]);
  });

  it('C28: A\'s turn began 2 hours 10 minutes before the first pass, past the turn ceiling at every pass, with a busy live word still firing hook events: the turn fact lapses, A reads still, r1 at +30', async () => {
    const { world, hk } = await fWorld();
    world.setBusy(WORKER, T0 - 130 * MIN);
    world.setLiveWordOnly(WORKER, 'busy', min(-1));
    await world.run(60, { before: hk });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    // B's episode row holds `rungsInLongTurn` 1 (the counted false positive), for its one rung.
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ startedOff: 0, r1Off: 30, rungsInLongTurn: 1 });
  });

  it('C29: A\'s marker reads `working` (turnAt +5) but its live word reads idle with no stamp: the marker\'s `working` alone counts for nothing, A reads still, r1 at +30', async () => {
    const { world, hk } = await fWorld();
    const turn: Before = (n) => {
      if (n === 6) { world.setBusy(WORKER, min(5)); world.setLiveWordOnly(WORKER, 'idle', null); }   // `since` pinned null: an idle word stamped after the marker would turn the view `done` by itself
    };
    await world.run(60, { before: compose(hk, turn) });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });

  it('C29a: A\'s worker is gone (registry row stays, lifecycle `orphan`, no pane pid) under a `done` marker: the marker decides first, A reads still, never unmeasured, r1 at +30', async () => {
    const { world, hk } = await fWorld();
    world.killPane(WORKER);
    await world.run(60, { before: hk });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });

  it('C29b: A\'s worker crashed with its marker still `working` and turnAt 2 hours 10 minutes before +0: the ceiling decides before the live word, A reads still, r1 at +30', async () => {
    const { world, hk } = await fWorld();
    world.setBusy(WORKER, T0 - 130 * MIN);
    world.killPane(WORKER);
    await world.run(60, { before: hk });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
  });
});
