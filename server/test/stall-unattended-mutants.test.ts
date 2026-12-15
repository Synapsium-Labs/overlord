// Cases U1-8's mutant run found missing from the release gate (plan 2026-12-12-coordinator-unattended-work, Task U1-8, Step 3: "a
// survivor gets a test"). Each is a few lines over `helpers/unattendedGateFixture.ts`, in the gate's idiom, and each names the mutant
// it kills. Neutral names only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { T0, PROG, World, min } from './helpers/unattendedGateFixture.js';
import { unattendedDigest, type DueRung } from '../src/coord/unattended.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const runIdOfA = (world: World): number => (world.coord.db.prepare('SELECT id FROM runs WHERE program = ? ORDER BY id LIMIT 1').get(PROG) as { id: number }).id;

describe('the digest\'s order on a tie', () => {
  // Two episodes that began in the same instant: the lower ticket id is older, and of two programmes tied on that the lower name leads
  // (spec §6.2: "oldest first, ties by ticket id then programme name"). Kills: the ticket-id tiebreak reversed in `unattendedDigest`,
  // and the programme-name tiebreak reversed.
  const at = 1_000_000;
  const rung = (program: string, ticketId: number): DueRung =>
    ({ coordinator: 'coord-a', rung: 1, key: { program, ticketId, startedAt: at }, viaCeiling: false, longTurn: false, contextAtR1: null });
  it('ties on startedAt are broken by the lower ticket id within a programme, then by programme name', () => {
    const d = unattendedDigest([rung('prog-a', 5), rung('prog-a', 3)])[0]!;
    expect(d.due.map((x) => x.key.ticketId)).toEqual([3, 5]);
    expect(d.programmes[0]!.named.key.ticketId).toBe(3);
    const two = unattendedDigest([rung('prog-b', 1), rung('prog-a', 1)])[0]!;
    expect(two.programmes.map((p) => p.program)).toEqual(['prog-a', 'prog-b']);
  });
});

describe('the row\'s read, in doubt, is not Live', () => {
  // `mail-disabled` holds a rung to the coordinator only while the row reads Live (spec §6.3). A row whose read throws is doubt, and
  // doubt never reads Live: the shadow rung is recorded as on a Shadow row. Kills: `passReadsOf`'s `catch` answering `rowLive = true`.
  it('C31b: the row\'s read throws while `mail-disabled` stands: B\'s r1 is still marked at +30, shadow, and no mail is queued', async () => {
    const world = await World.standard({ names: ['mail-disabled'] });
    const real = world.coord.laneArmSetting.bind(world.coord);
    world.coord.laneArmSetting = ((lane: string) => {
      if (lane === 'stall-unattended') throw new Error('fixture: the row cannot be read');
      return real(lane as never);
    }) as typeof world.coord.laneArmSetting;
    await world.run(40);
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    expect(world.unattendedMail()).toEqual([]);
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ r1Off: 30, delivery: 'shadow' });
  });
});

describe('the count-only pass, on the candidate read THROWING', () => {
  // C4's third arm makes the candidate read answer not-ok; the stall pass has a second early return, for a read that throws.
  // Kills: the count-only call removed from the `catch` of `store.stallCandidates()` in `stallPass`.
  it('C4 (throw): the candidate read throws for two passes; the programme counts unmeasured twice, no episode opens or ends, and r1 comes one pass after the gap', async () => {
    const world = await World.standard();
    const real = world.coord.stallCandidates.bind(world.coord);
    const throws = (n: number): void => {
      if (n === 28) world.coord.stallCandidates = () => { throw new Error('fixture: the candidate read throws'); };
      if (n === 30) world.coord.stallCandidates = real;
    };
    await world.run(60, { before: throws, skip: (n) => n === 30 || n === 31 });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 33 }]);
    expect(Number(world.programmeRow()?.unmeasured ?? 0)).toBe(2);
    expect(world.programmeRow()).toMatchObject({ lastReading: 'read' });
    expect(world.episodes().map((e) => ({ ticket: e.ticket, startedOff: e.startedOff, endedBy: e.endedBy }))).toEqual([{ ticket: 'tb', startedOff: 0, endedBy: null }]);
  });
});

describe('the count-only pass names the programmes holding an open episode too', () => {
  // The lister answers only active, bound programmes, so a programme that was paused after its episode opened is a subject only
  // through its open episode (spec §3.6). Kills: `unattendedCountOnly`'s subject list dropping `openUnattendedPrograms()`.
  it('C4c: the programme is paused between passes and the candidate list is unreadable for two passes: its open episode is still a subject, so its unmeasured count rises, and no episode ends', async () => {
    const world = await World.standard();
    const real = world.coord.stallCandidates.bind(world.coord);
    const moves = (n: number): void => {
      if (n === 3) {
        world.moveProgramme(PROG, 'paused', 'pause', min(3) - 30_000);
        world.coord.stallCandidates = () => ({ ok: false, kind: 'run-unreadable', detail: 'fixture: the run list is unreadable' });
      }
      if (n === 5) world.coord.stallCandidates = real;
    };
    await world.run(4, { before: moves });
    expect(world.episodes().map((e) => ({ ticket: e.ticket, endedBy: e.endedBy }))).toEqual([{ ticket: 'tb', endedBy: null }]);   // nothing ended in a count-only pass
    expect(Number(world.programmeRow()?.unmeasured ?? 0)).toBe(2);                                                              // +3 and +4 counted
  });
});

describe('the count-only pass counts only a programme with a dispatched or working run', () => {
  // A programme with no active run has no worker the stall pass failed to judge, so an unreadable candidate list costs it nothing
  // (spec §6.1). Kills: `unattendedCountOnly` counting every subject, the active-run filter dropped.
  it('C4d: the candidate list is unreadable: a programme whose only run is in review gets no row, and one whose only run reads `unknown` (in `ACTIVE_RUN_STATES`) is counted each pass', async () => {
    const world = await World.standard();
    const runA = (world.coord.db.prepare('SELECT id FROM runs WHERE program = ? ORDER BY id LIMIT 1').get(PROG) as { id: number }).id;
    expect(world.coord.advance(runA, 'awaiting-review', 'coordinator').ok).toBe(true);
    world.coord.stallCandidates = () => ({ ok: false, kind: 'run-unreadable', detail: 'fixture: the run list is unreadable' });
    await world.run(2);
    expect(world.programmeRow()).toBeNull();
    // The `unknown` arm (review F6a): a run whose state is in doubt counts, the safe direction. The fixture writes the state
    // directly, since no transition of the store leads there from `awaiting-review`.
    world.coord.db.prepare("UPDATE runs SET state = 'unknown' WHERE id = ?").run(runA);
    await world.run(4, { from: 3 });
    expect(world.programmeRow()).toMatchObject({ unmeasured: 2, lastUnmeasuredWhy: 'no-judged-input' });
  });
});

describe('what does not move a run: a REAL re-advance', () => {
  // C16 advances a run that is already `working`, so the store refuses it and no transition happens. This case leaves the run
  // and comes back: `awaiting-review` at +5, `working` again at +18, which the stall reader reads as a reactivation at +18.
  // Kills: the lane reading `StallInput.activation` as the run's dispatch time (a re-advance read as moving).
  it('C16b: A leaves for review at +5 and the coordinator re-advances it to working at +18 (a reactivation): A does not read moving, B keeps its startedAt, r1 is done at +30', async () => {
    const world = await World.standard();
    const runA = runIdOfA(world);
    const moves = (n: number): void => {
      if (n === 5) expect(world.coord.advance(runA, 'awaiting-review', 'coordinator').ok).toBe(true);
      if (n === 18) expect(world.coord.advance(runA, 'working', 'coordinator').ok).toBe(true);
    };
    await world.run(40, { before: moves });
    expect(world.lineAt(1)).toEqual([{ startedOff: 0, atOff: 30 }]);
    expect(world.episodes({ ticket: 'tb' }).map((e) => e.startedOff)).toEqual([0]);
  });
});
