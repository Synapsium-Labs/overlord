// The resumption record's store half and its L1 rules (coordinator unattended work design 2026-12-12 §13; plan A1-1's first part, task
// T4): `coord_unattended_resumption` and its writers in `unattendedStore.ts`, and the three pure rules in `unattended.ts`
// (`resumptionUnmeasured`, `turnEndCounts`, `resumptionVerdictOf`). The first half of the file is SEEDED: rows are written through
// the store's writers on a fresh `coord.db`, plan acts through `notePlanActInTx`, episodes and their step words through
// `openUnattended`. The second half (task T5, "the generations pass writes the start rows") drives the real `generationsPass` (and,
// for the gate's binding, the watcher's own `sweepGenerations`) over `helpers/unattendedGateFixture.ts`'s World; each case title
// says `pass-driven` or `seeded`, and which words arise live and which are seeded. The unattended lane's wiring is a later task.
// Neutral names only (prog-a, coord-a).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { NO_PLAN_CHANGES, applyPlanChanges } from '../src/coord/planStore.js';
import { callBodyOf } from '../src/coord/coordCalls.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { compactionJournalUnread } from '../src/coord/unattended.js';
import { generationsPass, type EmptyTries, type GenerationsDeps, type GenerationsInput, type GenerationsResult, type GenReadings, type RegistryFacts } from '../src/continuity/generationsLane.js';
import { runRenewalActs } from '../src/continuity/renewalActs.js';
import { wakeNoticeOf } from '../src/continuity/renewalWiring.js';
import { genExpectOf, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import type { CompactionLine, CompactionsRead } from '../src/continuity/compactions.js';
import type { DeliverResult, ReceiptRead, RenewalPrompt, RenewResult, SessionHost } from '../src/continuity/sessionHost.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { UsageRead } from '../src/usage.js';
import { STALL_SWEEP_MS } from '../src/laneSchedule.js';
import { readyListFor } from '../src/unattendedWiring.js';
import { verdictsReadOf } from '../src/coord/workMap.js';
import { RENEWAL_LANE_PERIOD_MS, STATE_DEADLINE_S } from '../../shared/continuity.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { fakeTime } from './fakeTime.js';
import {
  COORD_PID, COORD_UUID, MIN, PROG, PROJECT, T0, WORKER, WORKER_PID, WORKER_UUID, World, at, min, type PlanSpec,
} from './helpers/unattendedGateFixture.js';
import { notePlanActInTx, type PlanActKind } from '../src/coord/planActStore.js';
import { startKeyOf } from '../src/coord/moveScope.js';
import {
  RESUMPTION_CENSOR_MS, gapRowOf, isGapPass, resumptionUnmeasured, resumptionVerdictOf, settlesRow, takesLaterWord, turnEndCounts, turnEndRowOf, turnLineOf,
  type ResumptionVerdict, type TurnEndReaders, type TurnLine,
} from '../src/coord/unattended.js';
import {
  RESUMPTION_KINDS, RESUMPTION_VERDICTS, SCOPE_MISSING_REASONS, TURN_END_VERDICTS, UNMEASURED_REASONS, UNMEASURED_START_REASONS,
} from '../../shared/unattended.js';
import { STALL_WATCH_DISABLED_MARKER } from '../../shared/switches.js';
import type { GenerationOutcome } from '../../shared/continuity.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const P = 'prog-a';
const PB = 'prog-b';
const COORD = 'coord-a';
const OTHER = 'coord-b';
const HOUR = 3_600_000;

const file = (): string => path.join(mkTmp('ccrc-unattended-resumption-'), '.ccrc', 'coord.db');
const store = (): CoordStore => new CoordStore(openCoordDb(file()));

// A start's key is always the one builder's answer; the test never spells the pair itself.
const mint = (at: number, outcome: GenerationOutcome = 'renewed') => startKeyOf({ by: 'mint', outcome, startReportedAt: at });
const compaction = (at: number) => startKeyOf({ by: 'compaction', lineAt: at });
const turn = (at: number) => startKeyOf({ by: 'turn', turnAt: at });

type RowSql = {
  id: number; session: string; program: string; kind: string; startKind: string; at: number; untilAt: number | null;
  readyCount: number | null; firstMoveAt: number | null; unmeasuredWhy: string | null; counted: number | null; settledAt: number | null;
};
const allRows = (s: CoordStore, session = COORD): RowSql[] =>
  s.db.prepare('SELECT * FROM coord_unattended_resumption WHERE session = ? ORDER BY id').all(session) as unknown as RowSql[];
const rows = allRows;
const startRow = (s: CoordStore, startKind: string, at: number, program = P, session = COORD): RowSql =>
  rows(s, session).find((r) => r.kind === 'start' && r.startKind === startKind && r.at === at && r.program === program)!;

type StartKey = ReturnType<typeof startKeyOf>;
const open = (s: CoordStore, key: StartKey, o: { readyCount?: number | null; unmeasuredWhy?: string | null; program?: string; session?: string } = {}): boolean =>
  s.openResumption({ session: o.session ?? COORD, program: o.program ?? P, key, readyCount: o.readyCount === undefined ? 1 : o.readyCount, unmeasuredWhy: o.unmeasuredWhy ?? null });

// ── the table, its keys and the bounds ──────────────────────────────────────────────────────────────────────────────────

describe('openResumption: one start row, idempotent on its key', () => {
  it('writes the same start once, and one row per programme of one coordinator (program is in the key)', () => {
    const s = store();
    expect(open(s, mint(10))).toBe(true);
    expect(open(s, mint(10), { readyCount: 5 })).toBe(false);
    expect(rows(s)).toHaveLength(1);
    expect(rows(s)[0]).toMatchObject({ kind: 'start', startKind: 'renewal', at: 10, readyCount: 1, untilAt: null, firstMoveAt: null, unmeasuredWhy: null, counted: null });
    expect(open(s, mint(10), { program: PB })).toBe(true);
    expect(rows(s).map((r) => r.program)).toEqual([P, PB]);
    // A different kind at the same time is another start; another session is another row.
    expect(open(s, compaction(10))).toBe(true);
    expect(open(s, mint(10), { session: OTHER })).toBe(true);
    expect(rows(s)).toHaveLength(3);
    expect(rows(s, OTHER)).toHaveLength(1);
  });

  it('refuses a row with no count and no word, before any write (the one writer holds the invariant the reading relies on)', () => {
    const s = store();
    open(s, mint(10));
    const before = rows(s).length;
    expect(() => open(s, mint(50, 'swapped'), { readyCount: null, unmeasuredWhy: null })).toThrow(/coord-a.*prog-a.*swap.*50|50.*swap/);
    expect(rows(s)).toHaveLength(before);
    expect(startRow(s, 'renewal', 10).untilAt).toBeNull();
    // A count of 0 with no word is a row (it has no work); a word with no count is a bound-only row.
    expect(open(s, mint(60, 'crashed'), { readyCount: 0 })).toBe(true);
  });

  it('keeps a bound-only row (no count) and a row that carries a word', () => {
    const s = store();
    expect(open(s, mint(10), { readyCount: null, unmeasuredWhy: STALL_WATCH_DISABLED_MARKER })).toBe(true);
    expect(rows(s)[0]).toMatchObject({ readyCount: null, unmeasuredWhy: STALL_WATCH_DISABLED_MARKER });
  });
});

describe('the bound: a start ends at the session\'s next start, whatever the order of recording', () => {
  it('a second start sets the first row\'s untilAt, and a gated (bound-only) second start does too', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(50, 'swapped'));
    expect(startRow(s, 'renewal', 10).untilAt).toBe(50);
    expect(startRow(s, 'swap', 50).untilAt).toBeNull();
    const g = store();
    open(g, mint(10));
    open(g, compaction(50), { readyCount: null, unmeasuredWhy: STALL_WATCH_DISABLED_MARKER });
    expect(startRow(g, 'renewal', 10).untilAt).toBe(50);
  });

  it('S1 at 10, S2 at 50, then C at 20 recorded last: untilAt 20, 50 and null, and a fill S1 held at 30 is cleared', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(50, 'swapped'));
    const s1 = startRow(s, 'renewal', 10);
    expect(s.noteFirstMove(s1.id, 30)).toBe(true);
    expect(startRow(s, 'renewal', 10).firstMoveAt).toBe(30);
    expect(open(s, compaction(20))).toBe(true);
    expect(startRow(s, 'renewal', 10)).toMatchObject({ untilAt: 20, firstMoveAt: null });
    expect(startRow(s, 'compaction', 20).untilAt).toBe(50);
    expect(startRow(s, 'swap', 50).untilAt).toBeNull();
    // Filled again only inside the new span.
    expect(s.noteFirstMove(s1.id, 30)).toBe(false);
    expect(s.noteFirstMove(s1.id, 20)).toBe(false);
    expect(s.noteFirstMove(s1.id, 15)).toBe(true);
    // A fill held inside its new span is kept: a fill below the new bound stays.
    const c = startRow(s, 'compaction', 20);
    expect(s.noteFirstMove(c.id, 40)).toBe(true);
    expect(startRow(s, 'compaction', 20).firstMoveAt).toBe(40);
  });

  it('the order S1 at 10, S3 at 70, S2 at 50 ends with untilAt 50, null and 70 (by at, never by insertion)', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(70, 'crashed'));
    open(s, mint(50, 'swapped'));
    expect(startRow(s, 'renewal', 10).untilAt).toBe(50);
    expect(startRow(s, 'restart', 70).untilAt).toBeNull();
    expect(startRow(s, 'swap', 50).untilAt).toBe(70);
  });

  it('a start at the very same time as another row (another programme) bounds the earlier row, a start never bounds itself', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(50, 'swapped'));
    open(s, mint(50, 'swapped'), { program: PB });
    expect(startRow(s, 'renewal', 10).untilAt).toBe(50);
    expect(startRow(s, 'swap', 50, P).untilAt).toBeNull();
    expect(startRow(s, 'swap', 50, PB).untilAt).toBeNull();
  });

  it('a later start of ANOTHER programme of the session is the bound (per session, not per programme), in either order of recording', () => {
    const forward = store();
    open(forward, mint(10), { program: P });
    open(forward, mint(50, 'swapped'), { program: PB });
    expect(startRow(forward, 'renewal', 10, P).untilAt).toBe(50);
    expect(startRow(forward, 'swap', 50, PB).untilAt).toBeNull();
    const reverse = store();
    open(reverse, mint(50, 'swapped'), { program: PB });
    open(reverse, mint(10), { program: P });
    expect(startRow(reverse, 'renewal', 10, P).untilAt).toBe(50);
    expect(startRow(reverse, 'swap', 50, PB).untilAt).toBeNull();
  });

  it('another session\'s starts never bound this one, and a turn-end row bounds nothing and is bounded by nothing', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(50, 'swapped'), { session: OTHER });
    expect(startRow(s, 'renewal', 10).untilAt).toBeNull();
    expect(s.noteTurnEnd({ session: COORD, program: P, key: turn(20), stopAt: 30, counted: true, unmeasuredWhy: null })).toBe(true);
    expect(startRow(s, 'renewal', 10).untilAt).toBeNull();
    open(s, mint(60, 'woken'));
    expect(rows(s).find((r) => r.kind === 'turn-end')!.untilAt).toBe(30);
  });

  it('noteFirstMove: compare-and-set from null, refused at or past untilAt, never on a row with a word; null untilAt reads no bound', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(50, 'swapped'));
    const r = startRow(s, 'renewal', 10);
    expect(s.noteFirstMove(r.id, 50)).toBe(false);
    expect(s.noteFirstMove(r.id, 51)).toBe(false);
    expect(s.noteFirstMove(r.id, 49)).toBe(true);
    expect(s.noteFirstMove(r.id, 20)).toBe(false);
    expect(startRow(s, 'renewal', 10).firstMoveAt).toBe(49);
    const last = startRow(s, 'swap', 50);
    expect(s.noteFirstMove(last.id, 9_999_999)).toBe(true);
    // A row that carries a word is never filled.
    open(s, mint(5, 'crashed'), { unmeasuredWhy: STALL_WATCH_DISABLED_MARKER, readyCount: null });
    expect(s.noteFirstMove(startRow(s, 'restart', 5).id, 7)).toBe(false);
    expect(s.noteFirstMove(99_999, 7)).toBe(false);
  });

  it('noteResumptionUnmeasured: a compare-and-set of the word from null, after which no fill is made', () => {
    const s = store();
    open(s, mint(10));
    const r = startRow(s, 'renewal', 10);
    expect(s.noteResumptionUnmeasured(r.id, UNMEASURED_START_REASONS[2])).toBe(true);
    expect(s.noteResumptionUnmeasured(r.id, UNMEASURED_REASONS[0])).toBe(false);
    expect(startRow(s, 'renewal', 10).unmeasuredWhy).toBe(UNMEASURED_START_REASONS[2]);
    expect(s.noteFirstMove(r.id, 20)).toBe(false);
    expect(s.noteResumptionUnmeasured(99_999, UNMEASURED_REASONS[0])).toBe(false);
  });
});

describe('noteTurnEnd: one row per coordinator, programme and turn start (P1)', () => {
  it('a second Stop on the same turnAt writes none, and two programmes write two', () => {
    const s = store();
    expect(s.noteTurnEnd({ session: COORD, program: P, key: turn(100), stopAt: 200, counted: true, unmeasuredWhy: null })).toBe(true);
    expect(s.noteTurnEnd({ session: COORD, program: P, key: turn(100), stopAt: 260, counted: false, unmeasuredWhy: null })).toBe(false);
    expect(rows(s)).toHaveLength(1);
    expect(rows(s)[0]).toMatchObject({ kind: 'turn-end', startKind: 'turn', at: 100, untilAt: 200, counted: 1, readyCount: null, firstMoveAt: null, unmeasuredWhy: null });
    expect(s.noteTurnEnd({ session: COORD, program: PB, key: turn(100), stopAt: 200, counted: false, unmeasuredWhy: UNMEASURED_REASONS[1] })).toBe(true);
    expect(rows(s)).toHaveLength(2);
    expect(rows(s)[1]).toMatchObject({ program: PB, counted: 0, unmeasuredWhy: UNMEASURED_REASONS[1] });
    // A later turn is its own row.
    expect(s.noteTurnEnd({ session: COORD, program: P, key: turn(300), stopAt: 400, counted: false, unmeasuredWhy: null })).toBe(true);
  });
});

describe('turnScopeFallbackOf: the newest turn or mint scope row STRICTLY before the time, never a compaction', () => {
  const scope = (s: CoordStore, key: StartKey, tickets: number[], o: { session?: string; program?: string } = {}): void => {
    s.noteStartScope({ session: o.session ?? COORD, program: o.program ?? P, startKind: key.startKind, at: key.at, scope: { tickets, noCurrentPhase: false }, readyRead: null, scopeReadAt: key.at });
  };

  it('strictly before: a turn row AT the time is not returned', () => {
    const s = store();
    scope(s, turn(100), [1]);
    scope(s, turn(520), [2]);
    expect(s.turnScopeFallbackOf(COORD, P, 520)).toEqual(turn(100));
    expect(s.turnScopeFallbackOf(COORD, P, 100)).toBeNull();
    expect(s.turnScopeFallbackOf(COORD, P, 101)).toEqual(turn(100));
  });

  it('a mint at 500 wins over a turn at 100 for a turn at 520, and a compaction row is never returned', () => {
    const s = store();
    scope(s, turn(100), [1]);
    scope(s, mint(500), [2]);
    scope(s, compaction(510), [3]);
    expect(s.turnScopeFallbackOf(COORD, P, 520)).toEqual(mint(500));
    expect(s.turnScopeFallbackOf(COORD, P, 505)).toEqual(mint(500));
    expect(s.turnScopeFallbackOf(COORD, P, 500)).toEqual(turn(100));
  });

  it('every mint kind is a mint\'s (derived from the one map), and the session and the programme are part of the question', () => {
    const s = store();
    for (const [i, outcome] of (['renewed', 'swapped', 'crashed', 'woken', 'cleared', 'unmeasured'] as const).entries()) {
      const at = 100 * (i + 1);
      scope(s, mint(at, outcome), [i]);
      expect(s.turnScopeFallbackOf(COORD, P, at + 1)).toEqual(mint(at, outcome));
    }
    scope(s, turn(50), [9], { program: PB });
    scope(s, turn(60), [9], { session: OTHER });
    expect(s.turnScopeFallbackOf(COORD, PB, 1_000)).toEqual(turn(50));
    expect(s.turnScopeFallbackOf(OTHER, P, 1_000)).toEqual(turn(60));
    expect(s.turnScopeFallbackOf('coord-none', P, 1_000)).toBeNull();
  });
});

describe('the readers T5 and T6 build on', () => {
  it('resumptionOf: the session\'s rows at or after since, oldest first, typed; start and turn-end alike', () => {
    const s = store();
    open(s, mint(70, 'crashed'));
    open(s, mint(10));
    open(s, mint(40, 'swapped'), { readyCount: 0 });
    s.noteTurnEnd({ session: COORD, program: P, key: turn(55), stopAt: 60, counted: false, unmeasuredWhy: null });
    open(s, mint(5), { session: OTHER });
    expect(s.resumptionOf(COORD, 0).map((r) => [r.kind, r.startKind, r.at])).toEqual([
      ['start', 'renewal', 10], ['start', 'swap', 40], ['turn-end', 'turn', 55], ['start', 'restart', 70],
    ]);
    expect(s.resumptionOf(COORD, 40).map((r) => r.at)).toEqual([40, 55, 70]);
    expect(s.resumptionOf(COORD, 41).map((r) => r.at)).toEqual([55, 70]);
    expect(s.resumptionOf(COORD, 71)).toEqual([]);
    const first = s.resumptionOf(COORD, 0)[0]!;
    expect(first).toEqual({
      id: expect.any(Number), session: COORD, program: P, kind: 'start', startKind: 'renewal', at: 10, untilAt: 40, readyCount: 1,
      firstMoveAt: null, unmeasuredWhy: null, counted: null, settledAt: null,
    });
    expect(s.resumptionOf(COORD, 0).find((r) => r.kind === 'turn-end')!.counted).toBe(false);
  });

  it('openResumptionsOf: the session\'s start rows with no untilAt; resumptionsToFill: no fill, no word, a count of 1 or more', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(20, 'swapped'), { readyCount: 0 });
    open(s, mint(30, 'crashed'), { unmeasuredWhy: UNMEASURED_START_REASONS[2] });
    open(s, mint(40, 'woken'), { readyCount: 2 });
    open(s, mint(40, 'woken'), { program: PB, readyCount: 3 });
    s.noteTurnEnd({ session: COORD, program: P, key: turn(45), stopAt: 46, counted: true, unmeasuredWhy: null });
    expect(s.openResumptionsOf(COORD).map((r) => [r.program, r.startKind, r.at])).toEqual([[P, 'wake', 40], [PB, 'wake', 40]]);
    expect(s.resumptionsToFill(COORD, P).map((r) => [r.startKind, r.at])).toEqual([['renewal', 10], ['wake', 40]]);
    expect(s.resumptionsToFill(COORD, PB).map((r) => [r.startKind, r.at])).toEqual([['wake', 40]]);
    s.noteFirstMove(startRow(s, 'renewal', 10).id, 15);
    expect(s.resumptionsToFill(COORD, P).map((r) => r.at)).toEqual([40]);
    expect(s.resumptionsToFill(OTHER, P)).toEqual([]);
  });

  it('newestCompactionResumptionAt: the session\'s newest compaction start row, null with none', () => {
    const s = store();
    expect(s.newestCompactionResumptionAt(COORD)).toBeNull();
    open(s, mint(900));
    expect(s.newestCompactionResumptionAt(COORD)).toBeNull();
    open(s, compaction(20));
    open(s, compaction(40), { readyCount: null, unmeasuredWhy: STALL_WATCH_DISABLED_MARKER });
    open(s, compaction(30), { program: PB });
    open(s, compaction(70), { session: OTHER });
    expect(s.newestCompactionResumptionAt(COORD)).toBe(40);
    expect(s.newestCompactionResumptionAt(OTHER)).toBe(70);
  });
});

// ── R2: turnEndCounts ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The real store's six readers (`TurnEndReaders`), handed to the L1 rule as it will be by the lane. */
const readersOf = (s: CoordStore): TurnEndReaders => ({
  gapWordOver: (program, from, to) => s.gapWordOver(program, from, to),
  stepWordsAt: (programs, at) => s.stepWordsAt(programs, at),
  firstMoveSince: (q) => s.firstMoveSince(q),
  startScopeOf: (session, program, startKind, at) => s.startScopeOf(session, program, startKind, at),
  turnScopeFallbackOf: (session, program, at) => s.turnScopeFallbackOf(session, program, at),
  stepHistoryBeganAt: (program) => s.stepHistoryBeganAt(program),
});
const scopeRow = (s: CoordStore, key: StartKey, tickets: number[], o: { readyRead?: string | null; noCurrentPhase?: boolean; program?: string } = {}): void => {
  s.noteStartScope({
    session: COORD, program: o.program ?? P, startKind: key.startKind, at: key.at, scope: { tickets, noCurrentPhase: o.noCurrentPhase ?? false },
    readyRead: o.readyRead ?? null, scopeReadAt: key.at,
  });
};
/** An episode of the ticket that opened at `startedAt` with the step-side word in force from then. */
const episodeOf = (s: CoordStore, ticketId: number, startedAt: number, stepWord: 'moving' | 'cap-full' | 'block' | null = null, program = P): void => {
  s.openUnattended({ kind: 'open', program, ticketId, ticketKey: `tk-${ticketId}`, source: 'plan', coordinator: COORD, startedAt, parkedRuns: 0, stepWord });
};
const act = (s: CoordStore, at: number, kind: PlanActKind, ticketId: number | null, o: { session?: string; program?: string } = {}): void => {
  notePlanActInTx(s.db, { at, session: o.session ?? COORD, program: o.program ?? P, kind, ticketId, epicId: null });
};
const B = 2;
const C = 3;
type TurnIn = Parameters<typeof turnEndCounts>[0];
const turnIn = (turnAt: number | null, stopAt: number, o: Partial<TurnIn> = {}): TurnIn => ({
  session: COORD, program: P, key: turnAt === null ? null : turn(turnAt), stopAt, providerFailure: false, programmeWord: null, ...o,
});

describe('turnEndCounts: one word per turn end (R2, ruling P2)', () => {
  it('R2-B-while-C: the scope at turnAt holds B and C, B closes between turnAt and stopAt: moved', () => {
    const s = store();
    episodeOf(s, B, 10); episodeOf(s, C, 10);
    scopeRow(s, turn(100), [B, C]);
    act(s, 150, 'ticket-done', B);
    expect(turnEndCounts(turnIn(100, 200), readersOf(s))).toBe('moved');
  });

  it('R2-meet: the same turn, B ready and no move: counted (the scope is found by startKeyOf\'s pair)', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(s))).toBe('counted');
  });

  it('R2-later: T1 (turnAt 100, stopAt 200) with B ready and no move, B dispatched at 300 already recorded: T1 counted, T2 not', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(100), [B]);
    scopeRow(s, turn(250), [B]);
    act(s, 300, 'carry', B);
    const readers = readersOf(s);
    expect(turnEndCounts(turnIn(100, 200), readers)).toBe('counted');
    expect(turnEndCounts(turnIn(250, 400), readers)).toBe('moved');
  });

  it('R2-renewal: the turn row holds B, a mint at 500 stores C, no turn row at 520, C moved at 530: moved on the mint\'s scope; without the move: counted', () => {
    const s = store();
    episodeOf(s, B, 10); episodeOf(s, C, 400);
    scopeRow(s, turn(100), [B]);
    scopeRow(s, mint(500), [C]);
    expect(turnEndCounts(turnIn(520, 540), readersOf(s))).toBe('counted');
    act(s, 530, 'ticket-done', C);
    expect(turnEndCounts(turnIn(520, 540), readersOf(s))).toBe('moved');
    // A move of B alone (the older turn's scope) is not this turn's move.
    const t = store();
    episodeOf(t, B, 10); episodeOf(t, C, 400);
    scopeRow(t, turn(100), [B]);
    scopeRow(t, mint(500), [C]);
    act(t, 530, 'ticket-done', B);
    expect(turnEndCounts(turnIn(520, 540), readersOf(t))).toBe('counted');
  });

  it('R2-between: the turn row (not the fallback) is the scope when it exists', () => {
    const s = store();
    episodeOf(s, B, 10); episodeOf(s, C, 1_000);
    scopeRow(s, turn(100), [B]);             // the previous turn
    scopeRow(s, turn(1010), [B, C]);         // the turn a pass read at its start
    act(s, 1020, 'carry', C);
    expect(turnEndCounts(turnIn(1010, 1100), readersOf(s))).toBe('moved');
  });

  it('R2-ready: a step word `moving` at the turn\'s start counts nothing; an episode with no stored word counts (busy is never stored)', () => {
    const s = store();
    episodeOf(s, B, 10, 'moving');
    scopeRow(s, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(s))).toBe('not-ready');
    const t = store();
    episodeOf(t, B, 10);
    scopeRow(t, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(t))).toBe('counted');
    // An episode of a ticket outside the scope does not make the turn ready; one of another programme neither.
    const u = store();
    episodeOf(u, C, 10);
    episodeOf(u, B, 10, null, PB);
    scopeRow(u, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(u))).toBe('not-ready');
    // An episode ended before the turn's start is not ready at it.
    const v = store();
    episodeOf(v, B, 10);
    v.endUnattended({ program: P, ticketId: B, startedAt: 10 }, 'progress:ticket-done', 90);
    scopeRow(v, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(v))).toBe('not-ready');
  });

  it('R2-none: no turnAt reads no-turn-at; no turn row and no fallback reads no-scope', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(100), [B]);
    expect(turnEndCounts(turnIn(null, 200), readersOf(s))).toBe('no-turn-at');
    expect(turnEndCounts(turnIn(300, 400), readersOf(s))).toBe('counted');       // the fallback is the turn row at 100
    expect(turnEndCounts(turnIn(100, 200, { session: OTHER }), readersOf(s))).toBe('no-scope');
    expect(turnEndCounts(turnIn(50, 200), readersOf(s))).toBe('no-scope');       // nothing strictly before 50
    expect(turnEndCounts(turnIn(100, 200, { program: PB }), readersOf(s))).toBe('no-scope');
  });

  it('R2-unread: a scope whose ready half read unmeasured is scope-unread, never counted', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(100), [B], { readyRead: UNMEASURED_REASONS[2] });
    expect(turnEndCounts(turnIn(100, 200), readersOf(s))).toBe(UNMEASURED_START_REASONS[5]);
  });

  it('turn-inverted: a restart line carrying an older stopAt (turnAt after stopAt) is never counted', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(300), [B]);
    expect(turnEndCounts(turnIn(300, 200), readersOf(s))).toBe('turn-inverted');
    expect(turnEndCounts(turnIn(300, 300), readersOf(s))).toBe('counted');
  });

  it('provider-failure: a failed line whose error is a provider token is reported apart, never counted', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200, { providerFailure: true }), readersOf(s))).toBe('provider-failure');
    // With no turnAt there is no turn to report.
    expect(turnEndCounts(turnIn(null, 200, { providerFailure: true }), readersOf(s))).toBe('no-turn-at');
  });

  // I2 (T6 fix round 1): a turn that ended before the lane's step-side history began cannot be judged ready or not; it is unmeasured.
  it('stepHistoryBeganAt: the oldest time the programme\'s step-side history holds (an episode\'s start or a stored word), null with none, never another programme\'s', () => {
    const s = store();
    expect(s.stepHistoryBeganAt(P)).toBeNull();
    episodeOf(s, C, 70);
    episodeOf(s, B, 30);
    episodeOf(s, B, 5, null, PB);
    expect(s.stepHistoryBeganAt(P)).toBe(30);
    expect(s.stepHistoryBeganAt(PB)).toBe(5);
    // A stored word older than every episode's start is history too (the one table `stepWordsAt` reads for words).
    s.db.prepare('INSERT INTO coord_unattended_step_words (program, ticketId, startedAt, at, word) VALUES (?, ?, ?, ?, ?)').run(P, B, 30, 20, 'moving');
    expect(s.stepHistoryBeganAt(P)).toBe(20);
  });

  it('no-history: the scope is found but the turn began before the programme\'s step-side history did (a first pass over an old line): unmeasured, never not-ready', () => {
    const s = store();
    scopeRow(s, mint(50), [B]);              // the fallback scope, recorded by a mint before the turn
    episodeOf(s, B, 200);                    // the history begins after the turn's start
    expect(turnEndCounts(turnIn(100, 300), readersOf(s))).toBe('no-history');
    // No history at all reads the same.
    const t = store();
    scopeRow(t, mint(50), [B]);
    expect(turnEndCounts(turnIn(100, 300), readersOf(t))).toBe('no-history');
    // It comes after the scope (no scope: no-scope; an unread scope: scope-unread) and before the programme's word.
    expect(turnEndCounts(turnIn(100, 300, { programmeWord: UNMEASURED_REASONS[2] }), readersOf(t))).toBe('no-history');
    expect(turnEndCounts(turnIn(40, 300), readersOf(t))).toBe('no-scope');
    const u = store();
    scopeRow(u, turn(100), [B], { readyRead: UNMEASURED_REASONS[2] });
    expect(turnEndCounts(turnIn(100, 300), readersOf(u))).toBe(UNMEASURED_START_REASONS[5]);
  });

  it('no-history, the edge: history that begins exactly at the turn\'s start is judged as before', () => {
    const s = store();
    episodeOf(s, B, 100);
    scopeRow(s, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(s))).toBe('counted');
    // One tick later is the first no-history.
    const t = store();
    episodeOf(t, B, 101);
    scopeRow(t, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(t))).toBe('no-history');
  });

  it('no-history: a ticket whose episode ended before the turn, with older history, is still not-ready (a missing ticket alone keeps its meaning)', () => {
    const s = store();
    episodeOf(s, B, 10);
    s.endUnattended({ program: P, ticketId: B, startedAt: 10 }, 'progress:ticket-done', 90);
    scopeRow(s, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200), readersOf(s))).toBe('not-ready');
  });

  it('the programme\'s unmeasured word, when the caller hands one, is the answer (never counted)', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(100), [B]);
    expect(turnEndCounts(turnIn(100, 200, { programmeWord: UNMEASURED_REASONS[2] }), readersOf(s))).toBe(UNMEASURED_REASONS[2]);
  });

  it('a malformed stored scope row throws, as every reader here does (the caller counts it)', () => {
    const s = store();
    s.db.prepare("INSERT INTO coord_start_scopes (session, program, startKind, at, tickets, noCurrentPhase, readyRead, scopeReadAt) VALUES (?, ?, 'turn', 100, 'nope', 0, NULL, 100)").run(COORD, P);
    expect(() => turnEndCounts(turnIn(100, 200), readersOf(s))).toThrow();
  });

  it('turnEndRowOf: what a verdict writes (a measurement gap carries its word; moved and not-ready carry none; two verdicts write no row)', () => {
    expect(turnEndRowOf('counted')).toEqual({ counted: true, unmeasuredWhy: null });
    expect(turnEndRowOf('moved')).toEqual({ counted: false, unmeasuredWhy: null });
    expect(turnEndRowOf('not-ready')).toEqual({ counted: false, unmeasuredWhy: null });
    expect(turnEndRowOf('no-turn-at')).toBeNull();
    expect(turnEndRowOf('turn-inverted')).toBeNull();
    for (const w of ['no-scope', 'scope-unread', 'provider-failure', 'no-history', UNMEASURED_REASONS[0], 'a-failed-read']) expect(turnEndRowOf(w)).toEqual({ counted: false, unmeasuredWhy: w });
  });

  // I1 (T6 fix round 1): which line of the coordinator's raw marker starts a turn and which ends one is L1's decision, asked of one function.
  it('turnLineOf: a working line with a turnAt starts a turn; a done or failed line with a stopAt ends one; every other line is none', () => {
    const line = (o: Partial<Parameters<typeof turnLineOf>[0]>): TurnLine => turnLineOf({ state: 'done', turnAt: 100, stopAt: 200, err: null, ...o });
    expect(line({ state: 'working', turnAt: 100, stopAt: null })).toEqual({ kind: 'start', turnAt: 100 });
    expect(line({ state: 'working', turnAt: null, stopAt: null })).toEqual({ kind: 'none' });
    // A working line that carries a stopAt (a restart over a turn, or a skewed clock) is still only a start, never an end.
    expect(line({ state: 'working', turnAt: 100, stopAt: 300 })).toEqual({ kind: 'start', turnAt: 100 });
    expect(line({ state: 'working', turnAt: null, stopAt: 300 })).toEqual({ kind: 'none' });
    expect(line({ state: 'done', turnAt: 100, stopAt: 200 })).toEqual({ kind: 'end', turnAt: 100, stopAt: 200, providerFailure: false });
    expect(line({ state: 'done', turnAt: null, stopAt: 200 })).toEqual({ kind: 'end', turnAt: null, stopAt: 200, providerFailure: false });
    expect(line({ state: 'done', turnAt: 100, stopAt: null })).toEqual({ kind: 'none' });
    expect(line({ state: 'failed', turnAt: 100, stopAt: 200, err: 'server_error' })).toEqual({ kind: 'end', turnAt: 100, stopAt: 200, providerFailure: true });
    expect(line({ state: 'failed', turnAt: 100, stopAt: 200, err: 'unknown' })).toEqual({ kind: 'end', turnAt: 100, stopAt: 200, providerFailure: false });
    expect(line({ state: 'failed', turnAt: 100, stopAt: 200, err: null })).toEqual({ kind: 'end', turnAt: 100, stopAt: 200, providerFailure: false });
    // A done line's error is never a provider failure (only a failed line's is).
    expect(line({ state: 'done', turnAt: 100, stopAt: 200, err: 'server_error' })).toEqual({ kind: 'end', turnAt: 100, stopAt: 200, providerFailure: false });
    expect(line({ state: 'failed', turnAt: 100, stopAt: null, err: 'server_error' })).toEqual({ kind: 'none' });
  });

  // I1 and I3: which open start rows take a later word is L1's decision too.
  it('takesLaterWord: only this programme\'s row with a count of 1 or more, no first move and no word takes the programme\'s later word', () => {
    const row = (o: Partial<Parameters<typeof takesLaterWord>[0]> = {}): Parameters<typeof takesLaterWord>[0] =>
      ({ program: P, readyCount: 1, firstMoveAt: null, unmeasuredWhy: null, ...o });
    expect(takesLaterWord(row(), P)).toBe(true);
    expect(takesLaterWord(row({ readyCount: 3 }), P)).toBe(true);
    expect(takesLaterWord(row({ readyCount: 0 }), P)).toBe(false);          // measured at the start as nothing ready: a zero count keeps its sample
    expect(takesLaterWord(row({ readyCount: null }), P)).toBe(false);       // a bound-only row has its word already
    expect(takesLaterWord(row({ program: PB }), P)).toBe(false);
    expect(takesLaterWord(row({ firstMoveAt: 5 }), P)).toBe(false);
    expect(takesLaterWord(row({ unmeasuredWhy: 'no-scope' }), P)).toBe(false);
  });
});

// ── resumptionUnmeasured ──────────────────────────────────────────────────────────────────────────────────────────────────

describe('resumptionUnmeasured: the word a start carries, from the programme\'s stored row', () => {
  const NOW = 10 * HOUR;
  const row = (o: Partial<{ lastReading: string | null; lastUnmeasuredWhy: string | null; lastJudgedAt: number | null }> = {}) =>
    ({ lastReading: 'read', lastUnmeasuredWhy: null, lastJudgedAt: NOW - 1_000, ...o });

  it('an unmeasured reading carries its own word: each cause of the spec\'s list, and a failed read\'s name', () => {
    for (const why of [...UNMEASURED_REASONS, 'plan-read-failed']) {
      expect(resumptionUnmeasured(row({ lastReading: 'unmeasured', lastUnmeasuredWhy: why }), 60_000, NOW)).toBe(why);
    }
    expect(UNMEASURED_REASONS).toContain('in-place-run');
    expect(UNMEASURED_REASONS).toContain('no-judged-input');
    expect(UNMEASURED_REASONS).toContain('no-plan-store');
  });

  it('no-current-phase for that reading, and a measured programme reads null (held and read alike)', () => {
    expect(resumptionUnmeasured(row({ lastReading: UNMEASURED_START_REASONS[0] }), 60_000, NOW)).toBe(UNMEASURED_START_REASONS[0]);
    expect(resumptionUnmeasured(row(), 60_000, NOW)).toBeNull();
    expect(resumptionUnmeasured(row({ lastReading: 'held' }), 60_000, NOW)).toBeNull();
  });

  it('no-recent-pass for no row, no judged time, or a judged time older than the gap PASSED IN (two gaps, so a constant fails)', () => {
    const word = UNMEASURED_START_REASONS[1];
    expect(resumptionUnmeasured(null, 60_000, NOW)).toBe(word);
    expect(resumptionUnmeasured(row({ lastJudgedAt: null }), 60_000, NOW)).toBe(word);
    const judged = row({ lastJudgedAt: NOW - 90_000 });
    expect(resumptionUnmeasured(judged, 60_000, NOW)).toBe(word);
    expect(resumptionUnmeasured(judged, 120_000, NOW)).toBeNull();
    expect(resumptionUnmeasured(judged, 5 * HOUR, NOW)).toBeNull();
    expect(resumptionUnmeasured(row({ lastJudgedAt: NOW - 60_000 }), 60_000, NOW)).toBeNull();
    expect(resumptionUnmeasured(row({ lastJudgedAt: NOW - 60_001 }), 60_000, NOW)).toBe(word);
    expect(resumptionUnmeasured(row({ lastJudgedAt: NOW - 3 * HOUR }), 4 * HOUR, NOW)).toBeNull();
    expect(resumptionUnmeasured(row({ lastJudgedAt: NOW - 3 * HOUR }), 2 * HOUR, NOW)).toBe(word);
  });
});

// ── resumptionVerdictOf ───────────────────────────────────────────────────────────────────────────────────────────────────

describe('resumptionVerdictOf: the reading of a start row (ruling P6)', () => {
  const base = { at: 1_000, untilAt: null as number | null, readyCount: 2 as number | null, firstMoveAt: null as number | null, unmeasuredWhy: null as string | null };
  const verdict = (o: Partial<typeof base>, now = 1_000 + 60_000): ResumptionVerdict => resumptionVerdictOf({ ...base, ...o }, now);

  it('unmeasured with the row\'s word, before anything else (a bound-only row always carries one)', () => {
    expect(verdict({ unmeasuredWhy: STALL_WATCH_DISABLED_MARKER, readyCount: null })).toEqual({ kind: 'unmeasured', why: STALL_WATCH_DISABLED_MARKER });
    expect(verdict({ unmeasuredWhy: UNMEASURED_START_REASONS[2], readyCount: 0, firstMoveAt: 2_000 })).toEqual({ kind: 'unmeasured', why: UNMEASURED_START_REASONS[2] });
    expect(() => verdict({ readyCount: null })).toThrow();
  });

  it('zero-count, resumed (with the time to the first move), and no-move-before-next-start (a failure, never dropped)', () => {
    expect(verdict({ readyCount: 0 })).toEqual({ kind: 'zero-count' });
    expect(verdict({ firstMoveAt: 1_450 })).toEqual({ kind: 'resumed', afterMs: 450 });
    expect(verdict({ firstMoveAt: 1_450, untilAt: 2_000 })).toEqual({ kind: 'resumed', afterMs: 450 });
    expect(verdict({ untilAt: 2_000 })).toEqual({ kind: 'no-move-before-next-start' });
    expect(verdict({ untilAt: 2_000 }, 1_000 + 100 * HOUR)).toEqual({ kind: 'no-move-before-next-start' });
  });

  it('censored with its age at 24 hours with no next start and no move, and open before that', () => {
    expect(verdict({}, 1_000 + RESUMPTION_CENSOR_MS - 1)).toEqual({ kind: 'open' });
    expect(verdict({}, 1_000 + RESUMPTION_CENSOR_MS)).toEqual({ kind: 'censored', ageMs: RESUMPTION_CENSOR_MS });
    expect(verdict({}, 1_000 + 30 * HOUR)).toEqual({ kind: 'censored', ageMs: 30 * HOUR });
    expect(RESUMPTION_CENSOR_MS).toBe(24 * HOUR);
    // A row that resumed is never censored.
    expect(verdict({ firstMoveAt: 1_100 }, 1_000 + 30 * HOUR)).toEqual({ kind: 'resumed', afterMs: 100 });
  });
});

// ── the vocabulary ────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the words, each spelled once in L0', () => {
  it('holds the turn-end verdicts, the start verdicts and the row kinds as lists, deriving the shared words from the lists that own them', () => {
    expect(TURN_END_VERDICTS).toEqual(['counted', 'moved', 'not-ready', 'no-turn-at', 'turn-inverted', 'provider-failure', 'no-scope', 'scope-unread', 'no-history']);
    expect(SCOPE_MISSING_REASONS).toEqual(['no-scope']);
    expect(TURN_END_VERDICTS).toContain(UNMEASURED_START_REASONS[5]);
    expect(RESUMPTION_VERDICTS).toEqual(['unmeasured', 'zero-count', 'resumed', 'no-move-before-next-start', 'censored', 'open']);
    expect(RESUMPTION_KINDS).toEqual(['start', 'turn-end', 'gap']);
    expect(new Set(TURN_END_VERDICTS).size).toBe(TURN_END_VERDICTS.length);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Task T5: the generations pass writes the start rows (R1 at a coordinator's mint, and at each compaction end), behind the stall
// watch's gate. The rig is `continuity-renewal-wake.test.ts`'s, trimmed and copied (that file exports none): the lane's public
// pass over `helpers/unattendedGateFixture.ts`'s World, on a real `coord.db`. Raw SQL is said where it is used.
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

const PERIOD = RENEWAL_LANE_PERIOD_MS;
const FREE: DrainRead = { held: false };
const UUIDS = ['22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
const [COMPACTION_UNREAD, NO_SCOPE_WORD] = [UNMEASURED_START_REASONS[2], SCOPE_MISSING_REASONS[0]];
const [NO_CURRENT_PHASE_WORD, NO_RECENT_PASS_WORD, , GATE_DISABLED_WORD, GATE_UNREAD_WORD, SCOPE_UNREAD_WORD] = UNMEASURED_START_REASONS;

const usageOf = (ctxTokens: number, ctxWindow: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow, cost: null, cacheExpiresAt: null, stale: false,
} });
const readingsOf = (compactions: CompactionsRead = { kind: 'absent' }, ctx = 10_000): GenReadings => ({
  usage: usageOf(ctx, 1_000_000), compactions, turn: { ok: false, reason: 'absent' } as never, behind: { kind: 'measured', value: false }, drain: FREE,
});
const hardCap = (): GenReadings => readingsOf({ kind: 'absent' }, 260_000);
const linesOf = (lines: CompactionLine[], skipped = 0): CompactionsRead => ({ kind: 'lines', lines, skipped, eventsAbsent: false });
const postLine = (atMs: number, trigger: 'auto' | 'manual' = 'auto'): CompactionLine => ({ at: atMs, trigger, phase: 'post', transcript: 't', scope: 'main' });

class FakeHost implements SessionHost {
  readonly renews: string[] = [];
  constructor(private readonly f: { land: () => void }) {}
  async renew(id: string, n: number): Promise<RenewResult> { this.renews.push(`${id} n=${n}`); this.f.land(); return { kind: 'started' }; }
  async deliver(): Promise<DeliverResult> { return { kind: 'sent' }; }
  async contextUsage(): Promise<never> { throw new Error('not read here'); }
  async receipt(): Promise<ReceiptRead> { return { kind: 'none' }; }
}

type OpenedCall = { session: string; program: string; key: { startKind: string; at: number }; readyCount: number | null; unmeasuredWhy: string | null };
type Gate = 'enabled' | 'disabled' | 'unread' | 'absent';
interface RigOpts {
  plan?: PlanSpec | null;
  setup?: (world: World) => void;
  /** `readyListOf` is not bound (an older wiring). */
  noReadyList?: boolean;
  /** Stop after the first start has landed: no generation is minted yet. */
  bare?: boolean;
  /** The continuity row is live (the soft walk's acts run); the watcher-driven cases leave it in shadow. */
  live?: boolean;
  /** Store members that throw while this is set. */
  fail?: Set<string>;
  gate?: Gate;
  gapMs?: number;
  /** The watcher's skipped-line memo (`GenerationsDeps.compactionSkips`) is not handed (an older wiring): no skipped-line blinding. */
  noSkipMemo?: boolean;
}
interface Rig {
  readonly world: World;
  readonly s: CoordStore;
  readonly host: FakeHost;
  readonly names: string[];
  readonly logs: string[];
  /** Every `openResumption` call the lane made, as made. */
  readonly opened: OpenedCall[];
  /** What the next pass is handed: the gate's word (`absent`: the field is not handed at all), `gapMs`, and whether a mint answers `superseded`. */
  readonly state: { supersede: boolean; gate: Gate; gapMs: number; failOnce: string | null };
  wall(): number;
  advance(ms: number): void;
  /** A start of the coordinator lands now (its report time is returned); `lane` moves the registry's account. */
  land(source: string, o?: { lane?: string }): number;
  pass(readings?: (g: GenRow) => GenReadings | undefined): GenerationsResult;
  cycle(readings?: (g: GenRow) => GenReadings | undefined): Promise<GenerationsResult>;
  /** One judged stall pass of the unattended lane (it opens episodes and writes the programme's row). */
  stall(): Promise<void>;
  /** The watcher's own `sweepGenerations` over the world's records, with this listing (`undefined`: no listing). */
  sweep(names: readonly string[] | undefined): Promise<void>;
  gen(): GenRow;
}

const readyListBound = (world: World, names: readonly string[]) => (_session: string, program: string, now: number) =>
  readyListFor(world.coord as never, { plan: world.plan, verdicts: verdictsReadOf(undefined), pause: names.includes('coordinator-paused') ? 'set' : 'clear' }, program, now);

async function rig(o: RigOpts = {}): Promise<Rig> {
  const world = await World.create();
  const s = world.coord;
  world.addSession({ id: COORD, uuid: COORD_UUID, pid: COORD_PID });
  world.startProgramme(PROG, COORD, COORD_UUID, T0 - 5 * HOUR);
  if (o.plan !== null) world.putPlan(PROG, o.plan ?? { tickets: ['ta', 'tb'], phases: [{ key: 'p1', refs: ['ta', 'tb'] }] }, T0 - 5 * HOUR + MIN);
  // RAW SQL: `prog-b` and its one `planned` run claimed by the coordinator, so the lane reads the role from the open claim. `prog-b` is
  // never bound, and `prog-a` has NO open run: the mint's rows are `activeBoundProgrammesOf`'s, not the claims'.
  s.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES (?, 'P', 1, 'active')").run(PB);
  s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES (?, 1, 2, ?, 'planned', ?, 1, 'work')")
    .run(PB, PROJECT, COORD);
  o.setup?.(world);
  at(T0 - 2 * HOUR);
  world.setIdle(COORD, T0 - 2 * HOUR - 5 * MIN);
  if (o.live !== false) s.setLaneArm(CONTINUITY_LANE, 'live', 1);

  const wall = (): number => Date.now();
  const clock = { wall, mono: wall };
  const entropy = fakeTime().ports.entropy;
  const logs: string[] = [];
  const names: string[] = [];
  world.names = names;
  const registry: RegistryFacts[] = [{ id: COORD, uuid: COORD_UUID, lane: 'lane-a', child: { kind: 'none' } }];
  let starts = 0;
  const land: Rig['land'] = (source, opt = {}) => {
    starts += 1;
    const uuid = starts === 1 ? COORD_UUID : UUIDS[starts - 2]!;
    const reportedAt = wall();
    const w = s.insertStart({ sessionId: COORD, reportId: `r-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt, receivedAt: reportedAt });
    if (!w.ok) throw new Error('fixture: start not recorded');
    registry[0] = { ...registry[0]!, uuid, ...(opt.lane === undefined ? {} : { lane: opt.lane }) };
    return reportedAt;
  };
  const host = new FakeHost({ land: () => { land('startup'); } });
  const opened: OpenedCall[] = [];
  const state = { supersede: false, gate: o.gate ?? 'enabled' as Gate, gapMs: o.gapMs ?? HOUR, failOnce: null as string | null };
  // The store, spied: the lane's resumption writes are recorded, a named member can throw, and a mint can be answered `superseded`.
  const coord = new Proxy(s, {
    get(t, k) {
      const v = Reflect.get(t, k, t) as unknown;
      if (typeof v !== 'function') return v;
      if (typeof k === 'string' && o.fail?.has(k) === true) return () => { throw new Error(`fixture: ${k} failed`); };
      if (k === 'openResumption') return (row: OpenedCall) => {
        // `state.failOnce` names a programme whose next write throws once (a store failure for that one row), then writes again.
        if (state.failOnce !== null && row.program === state.failOnce) { state.failOnce = null; throw new Error('fixture: openResumption failed once'); }
        opened.push({ session: row.session, program: row.program, key: row.key, readyCount: row.readyCount, unmeasuredWhy: row.unmeasuredWhy }); return (v as (r: unknown) => unknown).call(t, row); };
      if (k === 'mintGeneration') return (...a: unknown[]) => (state.supersede ? { ok: false, kind: 'superseded' } : (v as (...x: unknown[]) => unknown).apply(t, a));
      return (v as (...x: unknown[]) => unknown).bind(t);
    },
  }) as unknown as CoordStore;
  const retried = new Set<number>(); const empties: EmptyTries = new Map(); const skips = new Map<string, number>();
  const deps = (): GenerationsDeps => ({
    coord, clock, entropy, proc: 'p1', log: (l: string) => logs.push(l), retried, emptyTries: empties,
    ...(o.noSkipMemo === true ? {} : { compactionSkips: skips }),
    ...(o.noReadyList === true ? {} : { readyListOf: readyListBound(world, names) }),
    ...(state.gate === 'absent' ? {} : { stallDisabled: state.gate }), gapMs: state.gapMs,
  }) as GenerationsDeps;
  const liveRows = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows; };
  const pass: Rig['pass'] = (readings = () => undefined) => {
    const m = new Map<number, GenReadings>();
    for (const g of liveRows()) { const x = readings(g); if (x !== undefined) m.set(g.id, x); }
    return generationsPass(deps(), { registry, readings: m, listedAt: wall() + 1, canRenew: true, names: [...names] } as GenerationsInput);
  };
  const acts = (planned: GenerationsResult['planned']): ReturnType<typeof runRenewalActs> => runRenewalActs({
    coord: s, host, now: wall, log: (l) => logs.push(l), memo: new Set<string>(), notice: wakeNoticeOf({ notifyLog: world.notifyLog }, s), mail: () => true,
  }, planned);
  const r: Rig = {
    world, s, host, names, logs, opened, state, wall, land, pass, gen: () => liveRows()[0]!,
    advance: (ms) => { at(wall() + ms); },
    cycle: async (readings) => { const res = pass(readings); if (res.live) await acts(res.planned); return res; },
    stall: async () => {
      const now = wall();
      await world.pass((now - T0) / MIN);
      at(Math.max(now, wall()));
    },
    sweep: async (nm) => { await world.w.sweepGenerations(world.tick().records, wall() + 1, nm); },
  };
  land('startup');
  if (o.bare === true) return r;
  pass();
  const g = r.gen();
  if (!s.stepGeneration(g.id, genExpectOf(g), GEN_ACTIVE, true, wall()).changed) throw new Error('fixture: the generation did not step');
  r.advance(PERIOD);
  return r;
}

/** The soft renewal's walk to the renew call (the wake file's `softWalkToRenew`): the new conversation's start lands inside it.
 *  `mid` runs while the generation stands at `checkpointed`, a coordinator the stall pass reads `renewing`. */
async function walkToRenew(r: Rig, mid?: () => Promise<void>): Promise<void> {
  const g = r.gen();
  r.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft', proven: g.proven }, true, r.wall());
  await r.cycle(() => hardCap());
  expect(r.gen().state).toBe('checkpointed');
  await mid?.();
  r.advance(STATE_DEADLINE_S.checkpointed * 1000);
  await r.cycle();
  expect(r.host.renews).toEqual([`${COORD} n=1`]);
}
/** A renewal's mint: a stall pass first (episodes open on the ready steps), the walk, then the pass that mints. */
async function renewalMint(r: Rig, o: { stall?: boolean; mid?: () => Promise<void> } = {}): Promise<void> {
  if (o.stall !== false) await r.stall();
  await walkToRenew(r, o.mid);
  r.advance(PERIOD);
  await r.cycle();
  expect(r.gen()).toMatchObject({ n: 2, state: 'carded' });
}
/** A whole sweep on, one more judged stall pass (the stalls lane runs one only a sweep after the last). */
async function stallAgain(r: Rig): Promise<void> {
  r.advance(STALL_SWEEP_MS);
  const judgedAt = r.wall();
  await r.stall();
  expect(r.world.programmeRow()?.lastJudgedAt).toBe(judgedAt);
}
const startKeyAtGen = (r: Rig): number => r.gen().startReportedAt;
/** RAW SQL: the ticket's episode start and the history row writers, for a step word seeded at a chosen time. */
const episodeStart = (r: Rig, ticket: string): number =>
  (r.s.db.prepare('SELECT startedAt FROM coord_unattended_episodes WHERE program = ? AND ticketKey = ?').get(PROG, ticket) as { startedAt: number }).startedAt;
const seedWord = (r: Rig, ticket: string, atMs: number, word: string | null): void => {
  r.s.db.prepare('INSERT OR REPLACE INTO coord_unattended_step_words (program, ticketId, startedAt, at, word) VALUES (?, ?, ?, ?, ?)')
    .run(PROG, r.world.tid(ticket), episodeStart(r, ticket), atMs, word);
  r.s.db.prepare('UPDATE coord_unattended_episodes SET stepWord = ? WHERE program = ? AND ticketKey = ?').run(word, PROG, ticket);
};
const compactionRows = (r: Rig): RowSql[] => rows(r.s).filter((x) => x.kind === 'start' && x.startKind === 'compaction');

describe('the generations pass writes the resumption start rows (A1-1, task T5)', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  // These cases read START rows. Where one runs the real stall pass, the unattended lane (task T6) also records the coordinator's old
  // `done` line as a turn-end row, which is not what they count; so the reader here answers start rows only.
  const rows = (s: CoordStore, session = COORD): RowSql[] => allRows(s, session).filter((r) => r.kind === 'start');

  // ── R1 at the mint ─────────────────────────────────────────────────────────────────────────────────────────────────────

  describe('R1 at the mint: one start row per bound programme, keyed by the predecessor\'s stored outcome', () => {
    it('pass-driven: a FIRST mint writes a start row of startKind unmeasured, at the live row\'s startReportedAt, for a programme with NO open run', async () => {
      const r = await rig();
      const g = r.gen();
      expect(r.s.programOpenRunCount(PROG)).toBe(0);
      expect(rows(r.s)).toHaveLength(1);
      // No stall pass has judged the programme yet: the word is `no-recent-pass` (the row stores no scope of its own), the count 0.
      expect(rows(r.s)[0]).toMatchObject({ kind: 'start', program: PROG, startKind: 'unmeasured', at: g.startReportedAt, readyCount: 0, untilAt: null, unmeasuredWhy: NO_RECENT_PASS_WORD });
    });

    it('pass-driven: a renewal mint writes startKind renewal with readyCount the ready steps\' number, and bounds the first start\'s row', async () => {
      const r = await rig();
      const first = rows(r.s)[0]!;
      await renewalMint(r);
      expect(r.world.episodes().map((e) => e.ticket)).toEqual(['ta', 'tb']);
      const row = startRow(r.s, 'renewal', startKeyAtGen(r));
      expect(row).toMatchObject({ readyCount: 2, unmeasuredWhy: null, untilAt: null, firstMoveAt: null });
      expect(rows(r.s).find((x) => x.id === first.id)!.untilAt).toBe(row.at);
    });

    it.each([
      ['renewing', async (r: Rig) => { await renewalMint(r, { mid: async () => { await stallAgain(r); } }); }],
      ['busy', async (r: Rig) => { await r.stall(); r.world.setBusy(COORD, r.wall()); await stallAgain(r); await renewalMint(r, { stall: false }); }],
      ['coordinator-unmeasured', async (r: Rig) => { await r.stall(); r.world.setLiveWordOnly(COORD, 'idle', null); await stallAgain(r); await renewalMint(r, { stall: false }); }],
    ])('pass-driven: the coordinator reads %s on a judged stall pass: the count is not lowered (a coordinator-side word is never stored)', async (_word, drive) => {
      const r = await rig();
      await drive(r);
      const stored = r.world.episodes();
      expect(stored.map((e) => e.stepWord)).toEqual(stored.map(() => null));
      expect(stored.length).toBe(2);
      expect(startRow(r.s, 'renewal', startKeyAtGen(r))).toMatchObject({ readyCount: 2, unmeasuredWhy: null });
    });

    it('pass-driven: a swap landing whose coordinator reads limit (stranded) with ready steps counts at least 1', async () => {
      const r = await rig();
      await r.stall();
      r.world.strand(COORD, r.wall());
      await stallAgain(r);
      expect(r.names).toContain(`${COORD}.stranded`);
      const startAt = r.land('resume', { lane: 'lane-b' });
      r.pass();
      const row = startRow(r.s, 'swap', startAt);
      expect(row.readyCount).toBeGreaterThanOrEqual(1);
      expect(row.readyCount).toBe(2);
    });

    it('pass-driven: a mint the store answers superseded writes no start row; the pass that mints it writes one', async () => {
      const r = await rig({ bare: true });
      r.state.supersede = true;
      r.pass();
      expect(r.opened).toEqual([]);
      expect(rows(r.s)).toEqual([]);
      r.state.supersede = false;
      r.pass();
      expect(r.opened).toHaveLength(1);
      expect(rows(r.s)).toHaveLength(1);
    });

    it('pass-driven: two programmes bound to one coordinator write two rows, neither colliding with the other on its key', async () => {
      // RAW SQL: `prog-b` (its planned run claimed by the coordinator already) is bound to the same session name under an earlier
      // incarnation's uuid, which the one-per-coordinator index allows (`startOwnedInTx` refuses a second programme for one uuid):
      // `activeBoundProgrammesOf` filtered by the session name reads both.
      const r = await rig({ setup: (w) => {
        w.coord.db.prepare('UPDATE programs SET coordinator = ?, coordinatorUuid = ? WHERE slug = ?').run(COORD, 'b'.repeat(36), PB);
      } });
      const g = r.gen();
      expect(rows(r.s).map((x) => [x.program, x.startKind, x.at])).toEqual([[PROG, 'unmeasured', g.startReportedAt], [PB, 'unmeasured', g.startReportedAt]]);
    });

    it('pass-driven: a programme the coordinator holds only a planned run of, with no binding, writes no row', async () => {
      const r = await rig();
      expect(rows(r.s).some((x) => x.program === PB)).toBe(false);
      expect(r.s.activeBoundProgrammesOf().map((b) => b.program)).toEqual([PROG]);
    });

    it('pass-driven: a dispatch made right after the mint, before any unattended-lane pass, leaves the count the mint took, and the first move it made', async () => {
      const r = await rig();
      await r.stall();
      await walkToRenew(r);   // the new conversation's start has landed; the pass that mints has not run
      r.world.addSession({ id: WORKER, uuid: WORKER_UUID, pid: WORKER_PID });
      const dispatchedAt = r.wall() + 2 * MIN;
      r.world.openRun({ ticket: 'ta', wave: 1, worker: WORKER, dispatchedAt, state: 'working' });
      r.advance(10 * MIN);
      await r.cycle();
      expect(r.gen()).toMatchObject({ n: 2 });
      expect(startRow(r.s, 'renewal', startKeyAtGen(r)).readyCount).toBeGreaterThanOrEqual(1);
      // A later judged pass ends the dispatched step's episode; the row keeps what the mint counted, and the pass fills the move.
      await stallAgain(r);
      expect(startRow(r.s, 'renewal', startKeyAtGen(r)).readyCount).toBe(2);
      expect(startRow(r.s, 'renewal', startKeyAtGen(r)).firstMoveAt).toBe(dispatchedAt - MIN);
    });

    it('pass-driven (F3, review m-b): a lane pass that ends the dispatched step\'s episode BETWEEN the start and the mint leaves the step in the start\'s scope: the move still fills', async () => {
      const r = await rig();
      await r.stall();
      await walkToRenew(r);   // the start has landed; the pass that mints has not run
      r.world.addSession({ id: WORKER, uuid: WORKER_UUID, pid: WORKER_PID });
      const dispatchedAt = r.wall() + 2 * MIN;
      r.world.openRun({ ticket: 'ta', wave: 1, worker: WORKER, dispatchedAt, state: 'working' });
      await stallAgain(r);    // a judged pass ends ta's episode (it moved) before the mint reads anything
      expect(r.world.episodes().filter((e) => e.ticket === 'ta' && e.endedOff !== null)).toHaveLength(1);
      r.advance(10 * MIN);
      await r.cycle();
      expect(r.gen()).toMatchObject({ n: 2 });
      const start = startKeyAtGen(r);
      // The count and the scope are both the history at the start's own time: both steps stood open then.
      expect(startRow(r.s, 'renewal', start)).toMatchObject({ readyCount: 2, unmeasuredWhy: null });
      expect(r.s.startScopeOf(COORD, PROG, 'renewal', start)!.scope.tickets).toEqual(expect.arrayContaining([r.world.tid('ta'), r.world.tid('tb')]));
      await stallAgain(r);
      expect(startRow(r.s, 'renewal', start).firstMoveAt).toBe(dispatchedAt - MIN);
    });

    it('pass-driven: the count is the step-side history at the START\'s own time, never the pass\'s: episodes that opened after the start are not in it', async () => {
      const r = await rig({ bare: true });
      const startAt = r.wall();
      r.advance(PERIOD);
      await r.stall();
      expect(r.world.episodes()).toHaveLength(2);   // open at the pass, not at the start
      r.pass();
      expect(rows(r.s)).toHaveLength(1);
      expect(rows(r.s)[0]).toMatchObject({ startKind: 'unmeasured', at: startAt, readyCount: 0, unmeasuredWhy: null });
    });
  });

  // ── the stored scope ───────────────────────────────────────────────────────────────────────────────────────────────────

  describe('the stored scope: the row reads the scope M2 stored for this start, by its key', () => {
    it('pass-driven: a mint whose stored scope\'s ready half read unmeasured writes scope-unread', async () => {
      const r = await rig({ bare: true, noReadyList: true });
      r.advance(PERIOD);
      await r.stall();
      r.pass();
      expect(r.s.startScopeOf(COORD, PROG, 'unmeasured', startKeyAtGen(r))).toMatchObject({ readyRead: 'no-ready-list' });
      expect(rows(r.s)[0]).toMatchObject({ readyCount: 0, unmeasuredWhy: SCOPE_UNREAD_WORD });
    });

    it('pass-driven: a start with no stored scope row (its write failed) writes no-scope', async () => {
      const r = await rig({ bare: true, fail: new Set(['noteStartScope']) });
      r.advance(PERIOD);
      await r.stall();
      r.pass();
      expect(r.s.db.prepare('SELECT COUNT(*) AS n FROM coord_start_scopes').get()).toEqual({ n: 0 });
      expect(rows(r.s)[0]).toMatchObject({ startKind: 'unmeasured', unmeasuredWhy: NO_SCOPE_WORD });
    });

    it('pass-driven: the word order is the programme\'s first, then no-scope, then scope-unread', async () => {
      // No stall pass has judged the programme: its word wins over the missing scope.
      const r = await rig({ bare: true, fail: new Set(['noteStartScope']) });
      r.pass();
      expect(rows(r.s)[0]).toMatchObject({ unmeasuredWhy: NO_RECENT_PASS_WORD });
    });
  });

  // ── compaction ends ────────────────────────────────────────────────────────────────────────────────────────────────────

  describe('compaction ends: the rows keep their OWN cursor, and are written in the pass that writes the scope row', () => {
    it('pass-driven over seeded history: the count is the step-side history at the line\'s time (a step that read moving then and null since counts 0)', async () => {
      const r = await rig();
      await r.stall();
      const x = r.wall();
      r.advance(MIN);
      const lineAt = r.wall();
      r.advance(MIN);
      // RAW SQL (`seedWord`): ta read `moving` from the pass on and has read null since, after the line.
      seedWord(r, 'ta', x, 'moving');
      seedWord(r, 'ta', lineAt + 30_000, null);
      expect(r.s.stepWordsAt([PROG], lineAt).map((w) => w.stepWord)).toEqual(['moving', null]);
      expect(r.s.stepWordsAt([PROG], r.wall()).map((w) => w.stepWord)).toEqual([null, null]);
      r.pass(() => readingsOf(linesOf([postLine(lineAt)])));
      const row = startRow(r.s, 'compaction', lineAt);
      expect(row).toMatchObject({ readyCount: 1, unmeasuredWhy: null, untilAt: null });
      // The same pass wrote the scope row of the same key.
      expect(r.s.startScopeOf(COORD, PROG, 'compaction', lineAt)).not.toBeNull();
      // The row before it is bounded by it (the session's next start).
      expect(rows(r.s)[0]!.untilAt).toBe(lineAt);
    });

    it('pass-driven: a line already recorded writes nothing on the next pass, and a later line writes its own row', async () => {
      const r = await rig();
      await r.stall();
      r.advance(MIN);
      const lineAt = r.wall();
      r.advance(MIN);
      const lines = [postLine(lineAt)];
      r.pass(() => readingsOf(linesOf(lines)));
      expect(compactionRows(r)).toHaveLength(1);
      const before = rows(r.s);
      r.advance(PERIOD);
      r.pass(() => readingsOf(linesOf(lines)));
      // The newest line is read again each pass (a programme whose write threw is tried next pass); the key makes the replay a no-op.
      expect(rows(r.s)).toEqual(before);
      expect(compactionRows(r)).toHaveLength(1);
      const later = r.wall() - 5_000;
      lines.push(postLine(later, 'manual'));
      r.pass(() => readingsOf(linesOf(lines)));
      expect(compactionRows(r).map((x) => x.at)).toEqual([lineAt, later]);
      expect(r.s.newestCompactionResumptionAt(COORD)).toBe(later);
    });

    it('pass-driven: a line before the generation\'s start is no new line (the cursor falls back to the start)', async () => {
      const r = await rig();
      const g = r.gen();
      r.pass(() => readingsOf(linesOf([postLine(g.startReportedAt - 1_000)])));
      expect(compactionRows(r)).toEqual([]);
    });

    it('pass-driven: a line AT the generation\'s start is no new line either (the start itself stays excluded)', async () => {
      const r = await rig();
      const g = r.gen();
      r.pass(() => readingsOf(linesOf([postLine(g.startReportedAt)])));
      expect(compactionRows(r)).toEqual([]);
    });

    it('pass-driven: a programme whose write threw on the newest line is written next pass, and one already written is not written twice', async () => {
      // RAW SQL as the two-programme case: `prog-b` is bound to the coordinator's name under an earlier incarnation's uuid.
      const r = await rig({ setup: (w) => {
        w.coord.db.prepare('UPDATE programs SET coordinator = ?, coordinatorUuid = ? WHERE slug = ?').run(COORD, 'b'.repeat(36), PB);
      } });
      await r.stall();
      r.advance(MIN);
      const lineAt = r.wall();
      r.advance(MIN);
      r.state.failOnce = PB;
      r.pass(() => readingsOf(linesOf([postLine(lineAt)])));
      expect(compactionRows(r).map((x) => [x.program, x.at])).toEqual([[PROG, lineAt]]);
      expect(r.logs.some((l) => l.includes(`resumption row for ${PB}`))).toBe(true);
      const aRow = compactionRows(r)[0]!;
      r.advance(MIN);
      r.pass(() => readingsOf(linesOf([postLine(lineAt)])));
      expect(compactionRows(r).map((x) => [x.program, x.at])).toEqual([[PROG, lineAt], [PB, lineAt]]);
      expect(compactionRows(r).find((x) => x.program === PROG)).toEqual(aRow);
      // A third pass replays the same newest line and writes nothing new.
      r.advance(MIN);
      r.pass(() => readingsOf(linesOf([postLine(lineAt)])));
      expect(compactionRows(r)).toHaveLength(2);
    });

    it('pass-driven: the journal read unreadable marks the session\'s open start rows compaction-unread, and a fill is then refused', async () => {
      const r = await rig();
      await renewalMint(r);
      const row = startRow(r.s, 'renewal', startKeyAtGen(r));
      expect(row.unmeasuredWhy).toBeNull();
      r.pass(() => readingsOf({ kind: 'unreadable' }));
      const marked = startRow(r.s, 'renewal', row.at);
      expect(marked.unmeasuredWhy).toBe(COMPACTION_UNREAD);
      expect(r.s.noteFirstMove(marked.id, row.at + 1)).toBe(false);
    });

    it('pass-driven: a journal whose skipped count RISES marks the open start rows compaction-unread; a clean or absent journal marks nothing', async () => {
      const clean = await rig();
      await renewalMint(clean);
      clean.pass(() => readingsOf({ kind: 'absent' }));
      clean.pass(() => readingsOf(linesOf([])));
      expect(startRow(clean.s, 'renewal', startKeyAtGen(clean)).unmeasuredWhy).toBeNull();
      const r = await rig();
      await renewalMint(r);
      // The first sight of the session seeds the memo (one skipped line) and marks nothing: a line skipped while the server was down
      // is not seen, a known limit. The count rising to two is a new skipped line.
      r.pass(() => readingsOf(linesOf([], 1)));
      expect(startRow(r.s, 'renewal', startKeyAtGen(r)).unmeasuredWhy).toBeNull();
      r.pass(() => readingsOf(linesOf([], 2)));
      expect(startRow(r.s, 'renewal', startKeyAtGen(r)).unmeasuredWhy).toBe(COMPACTION_UNREAD);
      // The memo follows the count: a start written after the rise, at the same count of two, is not marked.
      r.advance(MIN);
      const lineAt = r.wall();
      r.advance(MIN);
      r.pass(() => readingsOf(linesOf([postLine(lineAt)], 2)));
      expect(startRow(r.s, 'compaction', lineAt).unmeasuredWhy).not.toBe(COMPACTION_UNREAD);
    });

    it('pass-driven: one malformed line standing in the journal does not mark a start row written after it, on any pass (the count did not rise)', async () => {
      const r = await rig();
      await r.stall();
      r.advance(MIN);
      r.pass(() => readingsOf(linesOf([], 1)));   // seeds the memo at one; the open first-start row is not marked
      expect(rows(r.s).every((x) => x.unmeasuredWhy !== COMPACTION_UNREAD)).toBe(true);
      r.advance(MIN);
      const lineAt = r.wall();
      r.advance(MIN);
      r.pass(() => readingsOf(linesOf([postLine(lineAt)], 1)));   // the same count: the new compaction row stays unmarked
      expect(startRow(r.s, 'compaction', lineAt).unmeasuredWhy).not.toBe(COMPACTION_UNREAD);
      r.advance(PERIOD);
      r.pass(() => readingsOf(linesOf([postLine(lineAt)], 1)));
      expect(rows(r.s).every((x) => x.unmeasuredWhy !== COMPACTION_UNREAD)).toBe(true);
    });

    it('pass-driven: a pass handed no skipped-line memo never blinds on a skipped line, and an unreadable journal still does', async () => {
      const r = await rig({ noSkipMemo: true });
      await renewalMint(r);
      r.pass(() => readingsOf(linesOf([], 1)));
      r.pass(() => readingsOf(linesOf([], 5)));
      expect(startRow(r.s, 'renewal', startKeyAtGen(r)).unmeasuredWhy).toBeNull();
      r.pass(() => readingsOf({ kind: 'unreadable' }));
      expect(startRow(r.s, 'renewal', startKeyAtGen(r)).unmeasuredWhy).toBe(COMPACTION_UNREAD);
    });

    it('seeded: compactionJournalUnread answers on the rise only (no previous count: not blind; unreadable: always blind)', () => {
      const lines = (skipped: number): { kind: string; skipped: number } => ({ kind: 'lines', skipped });
      expect(compactionJournalUnread(lines(1), undefined)).toBe(false);
      expect(compactionJournalUnread(lines(1), 1)).toBe(false);
      expect(compactionJournalUnread(lines(2), 1)).toBe(true);
      expect(compactionJournalUnread(lines(0), 3)).toBe(false);
      expect(compactionJournalUnread({ kind: 'unreadable' }, undefined)).toBe(true);
      expect(compactionJournalUnread({ kind: 'absent' }, 0)).toBe(false);
    });

    it('pass-driven: a row that already carries a word keeps it when the journal reads unreadable', async () => {
      const r = await rig();
      const first = rows(r.s)[0]!;   // the first start's row carries no-recent-pass and is still open (no later start)
      expect(first).toMatchObject({ unmeasuredWhy: NO_RECENT_PASS_WORD, untilAt: null });
      r.pass(() => readingsOf({ kind: 'unreadable' }));
      expect(rows(r.s).find((x) => x.id === first.id)!.unmeasuredWhy).toBe(NO_RECENT_PASS_WORD);
    });
  });

  // ── the gate ───────────────────────────────────────────────────────────────────────────────────────────────────────────

  describe('the gate: a disabled or unread stall watch writes bound-only rows, never a counted one', () => {
    it('pass-driven: a disabled gate at the mint writes a bound-only row (readyCount null, stall-watch-disabled) that still bounds the row before it', async () => {
      const r = await rig();
      await r.stall();
      r.state.gate = 'disabled';
      const startAt = r.land('startup');   // the generation is active: a crash
      r.pass();
      const row = startRow(r.s, 'restart', startAt);
      expect(row).toMatchObject({ readyCount: null, unmeasuredWhy: GATE_DISABLED_WORD, untilAt: null });
      expect(rows(r.s).filter((x) => x.id !== row.id).map((x) => x.untilAt)).toEqual([startAt]);
    });

    it.each([['unread', 'unread' as Gate], ['absent', 'absent' as Gate]])('pass-driven: a pass handed a gate that is %s writes a bound-only row with stall-watch-unread', async (_n, gate) => {
      const r = await rig({ bare: true, gate });
      r.advance(PERIOD);
      await r.stall();
      r.pass();
      expect(rows(r.s)).toHaveLength(1);
      expect(rows(r.s)[0]).toMatchObject({ readyCount: null, unmeasuredWhy: GATE_UNREAD_WORD });
    });

    it('pass-driven: a compaction line first read while disabled writes a bound-only row that bounds the row before it', async () => {
      const r = await rig();
      await renewalMint(r);
      const before = startRow(r.s, 'renewal', startKeyAtGen(r));
      r.advance(MIN);
      const lineAt = r.wall();
      r.advance(MIN);
      r.state.gate = 'disabled';
      r.pass(() => readingsOf(linesOf([postLine(lineAt)])));
      const row = startRow(r.s, 'compaction', lineAt);
      expect(row).toMatchObject({ readyCount: null, unmeasuredWhy: GATE_DISABLED_WORD });
      expect(rows(r.s).find((x) => x.id === before.id)!.untilAt).toBe(lineAt);
      expect(rows(r.s).filter((x) => x.readyCount !== null && x.at === lineAt)).toEqual([]);
    });

    describe('the watcher binds the gate (watch.ts, sweepGenerations): its own pass over the world\'s records', () => {
      const FIRST = (r: Rig): RowSql => rows(r.s)[0]!;
      it('pass-driven: a listing with no marker and no chosen level is enabled: a counted row', async () => {
        const r = await rig({ bare: true, live: false });
        await r.sweep([]);
        expect(rows(r.s)).toHaveLength(1);
        expect(FIRST(r).readyCount).not.toBeNull();
        expect(FIRST(r).unmeasuredWhy).not.toBe(GATE_DISABLED_WORD);
        expect(FIRST(r).unmeasuredWhy).not.toBe(GATE_UNREAD_WORD);
      });
      it('pass-driven: the stall-watch-disabled marker in the listing writes a bound-only row', async () => {
        const r = await rig({ bare: true, live: false });
        await r.sweep([STALL_WATCH_DISABLED_MARKER]);
        expect(rows(r.s)).toHaveLength(1);
        expect(FIRST(r)).toMatchObject({ readyCount: null, unmeasuredWhy: GATE_DISABLED_WORD });
      });
      it('pass-driven: a level of Off chosen in Settings (no marker) writes the same bound-only row', async () => {
        const r = await rig({ bare: true, live: false });
        expect(r.s.setStallSettings({ level: 'off' }, Date.now(), r.s.stallSettings())).toMatchObject({ kind: 'written' });
        await r.sweep([]);
        expect(FIRST(r)).toMatchObject({ readyCount: null, unmeasuredWhy: GATE_DISABLED_WORD });
      });
      it('pass-driven: no listing at all (names undefined) writes a bound-only row with stall-watch-unread', async () => {
        const r = await rig({ bare: true, live: false });
        await r.sweep(undefined);
        expect(rows(r.s)).toHaveLength(1);
        expect(FIRST(r)).toMatchObject({ readyCount: null, unmeasuredWhy: GATE_UNREAD_WORD });
      });
    });
  });

  // ── the unmeasured words, through the programme's row ──────────────────────────────────────────────────────────────────

  describe('the unmeasured words: the programme\'s row hands the start its word, by resumptionUnmeasured', () => {
    it.each([
      ['in-place-run', UNMEASURED_REASONS[0]],
      ['no-judged-input', UNMEASURED_REASONS[1]],
      ['no-plan-store', UNMEASURED_REASONS[2]],
      ['a failed read\'s own name', 'plan-read-failed'],
    ])('seeded programme row, pass-driven mint: %s is written on the start as it stands', async (_n, why) => {
      const r = await rig({ bare: true });
      r.advance(PERIOD);
      r.s.countUnmeasured(PROG, why);   // the count-only pass's unmeasured reading, through the store's own writer
      r.pass();
      expect(rows(r.s)[0]).toMatchObject({ unmeasuredWhy: why });
    });

    it('pass-driven: a programme with no current phase and a candidate left writes no-current-phase (R4)', async () => {
      const r = await rig({ bare: true, plan: { tickets: ['ta'], phases: [] } });
      r.advance(PERIOD);
      await r.stall();
      expect(r.world.programmeRow()).toMatchObject({ lastReading: NO_CURRENT_PHASE_WORD });
      r.pass();
      expect(rows(r.s)[0]).toMatchObject({ readyCount: 0, unmeasuredWhy: NO_CURRENT_PHASE_WORD });
    });

    it('pass-driven: a plan whose phases are finished with no candidate left writes no word and a count of 0: it has no work (R4)', async () => {
      const r = await rig({ bare: true, plan: { tickets: ['ta'], phases: [{ key: 'p1', refs: ['ta'] }] } });
      r.world.dropTicket('ta', r.wall());
      r.advance(PERIOD);
      await r.stall();
      expect(r.world.programmeRow()).toMatchObject({ lastReading: 'read' });
      r.pass();
      expect(rows(r.s)[0]).toMatchObject({ readyCount: 0, unmeasuredWhy: null });
    });

    it('pass-driven: no row writes no-recent-pass, and a lastJudgedAt older than the gapMs handed in writes it; a fresh pass inside the gap writes none', async () => {
      const none = await rig({ bare: true });
      none.pass();
      expect(rows(none.s)[0]).toMatchObject({ unmeasuredWhy: NO_RECENT_PASS_WORD });
      const stale = await rig({ bare: true, gapMs: 5 * MIN });
      stale.advance(PERIOD);
      await stale.stall();
      stale.advance(10 * MIN);
      stale.pass();
      expect(rows(stale.s)[0]).toMatchObject({ unmeasuredWhy: NO_RECENT_PASS_WORD });
      const fresh = await rig({ bare: true, gapMs: 5 * MIN });
      fresh.advance(PERIOD);
      await fresh.stall();
      fresh.advance(MIN);
      fresh.pass();
      expect(rows(fresh.s)[0]).toMatchObject({ unmeasuredWhy: null });
    });
  });
});

// ── task T6: the unattended lane fills first moves, records turn starts (scope rows) and turn ends (turn-end rows) ─────────────
// Every case here is PASS-DRIVEN over `helpers/unattendedGateFixture.ts`'s World: the real stall pass (`FleetWatcher.sweepStalls`) reads
// the coordinator's marker and hands it to the unattended lane's pass, which then acts. The rows the lane READS (a start row and its
// scope, a plan act) are SEEDED through the store's own writers where a case says so; every word the lane writes (a fill, a turn's
// scope, a turn end, a programme's later word) arises live from the pass. Times are minutes from T0 (`min(n)`); the standard world's
// coordinator holds an old `done` line (before T0), which the first pass records as a turn end of its own, so a case that counts turn
// ends passes once first and compares against that.

const WORKER_B = 'worker-b';
const WORKER_B_UUID = 'b'.repeat(36);
const NEW_WORD = 'plan';   // the word a broken plan read leaves on the programme's row (`ticketFactsOf`'s `none('plan')`)

const addWorkerB = (w: World): void => { w.addSession({ id: WORKER_B, uuid: WORKER_B_UUID, pid: 4444 }); };
const runIdOf = (w: World): number => Number((w.coord.db.prepare('SELECT id FROM runs ORDER BY id').get() as { id: number }).id);

/** A start row of the coordinator with its stored scope (both through the store's writers), keyed by `startKeyOf`. */
const startAt = (w: World, atMs: number, o: {
  outcome?: GenerationOutcome; tickets?: number[]; noCurrentPhase?: boolean; readyCount?: number | null; unmeasuredWhy?: string | null;
} = {}): StartKey => {
  const key = startKeyOf({ by: 'mint', outcome: o.outcome ?? 'renewed', startReportedAt: atMs });
  w.coord.openResumption({ session: COORD, program: P, key, readyCount: o.readyCount === undefined ? 1 : o.readyCount, unmeasuredWhy: o.unmeasuredWhy ?? null });
  w.coord.noteStartScope({ session: COORD, program: P, startKind: key.startKind, at: key.at,
    scope: { tickets: o.tickets ?? [w.tid('tb')], noCurrentPhase: o.noCurrentPhase ?? false }, readyRead: null, scopeReadAt: atMs });
  return key;
};
const startRowOfKey = (w: World, key: StartKey): RowSql =>
  rows(w.coord).find((r) => r.kind === 'start' && r.startKind === key.startKind && r.at === key.at && r.program === P)!;
const firstMoveOf = (w: World, key: StartKey): number | null => startRowOfKey(w, key).firstMoveAt;
const turnEndRows = (w: World): RowSql[] => rows(w.coord).filter((r) => r.kind === 'turn-end');
const turnScopeCount = (w: World): number =>
  Number((w.coord.db.prepare("SELECT COUNT(*) AS n FROM coord_start_scopes WHERE session = ? AND startKind = 'turn'").get(COORD) as { n: number }).n);
/** Minute passes from `from` to `to`, with `events[n]` run half a minute before pass `n` (the world's `before` hook). */
const runWith = (w: World, from: number, to: number, events: Record<number, () => void> = {}): Promise<void> =>
  w.run(to, { from, before: (n) => { events[n]?.(); } });
const callOf = (raw: Record<string, unknown>, now: number) => {
  const r = callBodyOf(raw, now);
  if (!r.ok) throw new Error(`fixture: call refused: ${r.detail}`);
  return r.call;
};
const TWO_PHASES: PlanSpec = { tickets: ['ta', 'tb'], phases: [{ key: 'p1', refs: ['ta', 'tb'] }, { key: 'p2', refs: [] }] };
const addTicket = (w: World, key: string, atMs: number): void => {
  at(atMs);
  applyPlanChanges(w.coord.db, P, {
    ...NO_PLAN_CHANGES(),
    tickets: { insert: [{ program: P, epicKey: 'e1', checkpointKey: null, key, kind: 'work' as const, title: key, body: 'b', project: PROJECT, source: 'plan' as const }], update: [], drop: [] },
    phases: { phases: { insert: [], update: [], drop: [] }, refs: [{ phaseKey: 'p1', kind: 'ticket' as const, key }] },
  }, COORD, atMs, null);
  w.ticketIds.set(key, Number((w.coord.db.prepare('SELECT t.id AS id FROM plan_tickets t JOIN plan_epics e ON e.id = t.epicId WHERE e.program = ? AND t.key = ?').get(P, key) as { id: number }).id));
};

describe('the lane fills the first move (A1-1, task T6): pass-driven fill over a seeded start row and its stored scope', () => {
  const NON_MOVES: ReadonlyArray<[string, (w: World, t: number) => void]> = [
    ['a wait: mail', (w, t) => { at(t); w.coord.insertMail({ fromId: COORD, fromUuid: COORD_UUID, toId: WORKER, runId: runIdOf(w), kind: 'answer', subject: 'wait: parked on review', body: 'b', artifacts: [] }); }],
    ['a probe mail', (w, t) => { at(t); w.mailWorker(runIdOf(w), WORKER); }],
    ['an ack', (w, t) => { at(t - 1); const id = w.mailCoordinator(runIdOf(w), WORKER); w.ack(id, t); }],
    ['a note', (w, t) => { w.threadNote(t); }],
    ['an item', (w, t) => { at(t); w.coord.raiseItem({ program: P, runId: null, raisedBy: COORD, kind: 'value', title: 't', why: 'w', how: [], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, t); }],
    ['a routine call record', (w, t) => { at(t); w.coord.insertCall(P, COORD, callOf({ class: 'routine', question: 'which?', options: ['a', 'b'], chosen: 'a', why: 'w', reversible: true }, t), null, t); }],
    ['a card read', (w, t) => { at(t); readyListFor(w.coord as never, { plan: w.plan, verdicts: verdictsReadOf(undefined), pause: 'clear' }, P, t); }],
    // A follow-up filed for the parked run touches the parked run's ticket, which the scope does not hold: ready step B is untouched.
    ['an act on the parked run\'s ticket, outside the scope (a follow-up filed for it)', (w, t) => { act(w.coord, t, 'ref-added', w.tid('ta')); }],
  ];
  it.each(NON_MOVES)('pass-driven fill: %s never fills firstMoveAt', async (_name, doIt) => {
    const w = await World.standard({ plan: TWO_PHASES });
    const key = startAt(w, min(-5));
    doIt(w, min(3));
    await w.pass(5);
    expect(firstMoveOf(w, key)).toBeNull();
  });

  const epicOfTb = (w: World): number => w.epicIds.get(P)!;
  const MOVES: ReadonlyArray<[string, (w: World, t: number) => void, (t: number) => number]> = [
    ['a dispatch of a scoped ticket (its run opened a minute before)', (w, t) => { addWorkerB(w); w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: t, state: 'working' }); }, (t) => t - MIN],
    ['a carry out of the phase', (w, t) => { w.carry('tb', 'p1', 'p2', COORD, t); }, (t) => t],
    ['a reference removed', (w, t) => { w.removeRef('p1', 'tb', COORD, t); }, (t) => t],
    ['a reference added (act row seeded)', (w, t) => { act(w.coord, t, 'ref-added', w.tid('tb')); }, (t) => t],
    ['a ticket closed (act row seeded)', (w, t) => { act(w.coord, t, 'ticket-done', w.tid('tb')); }, (t) => t],
    ['a ticket dropped', (w, t) => { w.dropTicket('tb', t); }, (t) => t],
    ['an epic dropped over a scoped ticket (act row seeded)', (w, t) => { notePlanActInTx(w.coord.db, { at: t, session: COORD, program: P, kind: 'epic-dropped', ticketId: null, epicId: epicOfTb(w) }); }, (t) => t],
    ['a block naming a scoped ticket', (w, t) => { at(t); w.coord.insertCall(P, COORD, callOf({ class: 'block', chosen: 'waiting', why: 'w', reversible: true, wakeOn: 'disk', ticket: 'tb' }, t), null, t); }, (t) => t],
  ];
  it.each(MOVES)('pass-driven fill: %s fills firstMoveAt', async (_name, doIt, expectedAt) => {
    const w = await World.standard({ plan: TWO_PHASES });
    const key = startAt(w, min(-5));
    doIt(w, min(3));
    await w.pass(5);
    expect(firstMoveOf(w, key)).toBe(expectedAt(min(3)));
  });

  it('pass-driven fill: a move by ANOTHER session never fills (the row is this coordinator\'s)', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const key = startAt(w, min(-5));
    act(w.coord, min(3), 'ticket-done', w.tid('tb'), { session: 'coord-b' });
    await w.pass(5);
    expect(firstMoveOf(w, key)).toBeNull();
  });

  describe('the stored scope (review round 4\'s F1): the row is judged on the scope stored for it, not on the programme as it stands', () => {
    it('(a) a start with no current phase and a candidate left: a phase declared later fills firstMoveAt, though the programme has a current phase by then', async () => {
      const w = await World.standard({ plan: { tickets: ['ta', 'tb'], phases: [] } });
      const key = startAt(w, min(-5), { tickets: [], noCurrentPhase: true });
      at(min(3));
      applyPlanChanges(w.coord.db, P, { ...NO_PLAN_CHANGES(), phases: { phases: { insert: [{ key: 'p1', ordinal: 0, title: 'p1', summary: 's' }], update: [], drop: [] }, refs: [{ phaseKey: 'p1', kind: 'ticket' as const, key: 'ta' }, { phaseKey: 'p1', kind: 'ticket' as const, key: 'tb' }] } }, COORD, min(3), null);
      await w.pass(5);
      expect(firstMoveOf(w, key)).toBe(min(3));
    });
    it('(a, control) a start that HAD a current phase is not filled by a phase declared later', async () => {
      const w = await World.standard({ plan: { tickets: ['ta', 'tb'], phases: [] } });
      const key = startAt(w, min(-5), { tickets: [], noCurrentPhase: false });
      at(min(3));
      applyPlanChanges(w.coord.db, P, { ...NO_PLAN_CHANGES(), phases: { phases: { insert: [{ key: 'p1', ordinal: 0, title: 'p1', summary: 's' }], update: [], drop: [] }, refs: [] } }, COORD, min(3), null);
      await w.pass(5);
      expect(firstMoveOf(w, key)).toBeNull();
    });
    it('(b) a step in the ready list at the start with no episode, dispatched afterwards, fills firstMoveAt though it has left the ready list', async () => {
      const w = await World.standard({ plan: TWO_PHASES });
      const key = startAt(w, min(-5));
      addWorkerB(w);
      w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(3), state: 'working' });
      const list = readyListFor(w.coord as never, { plan: w.plan, verdicts: verdictsReadOf(undefined), pause: 'clear' }, P, min(4));
      expect(list.kind === 'read' && list.ready.map((s) => s.ticketKey)).not.toContain('tb');   // it has left the ready list
      await w.pass(5);
      expect(firstMoveOf(w, key)).toBe(min(3) - MIN);
    });
  });

  describe('the bound: a row is filled only inside its own span', () => {
    it('a move after the row\'s untilAt never fills the earlier row\'s firstMoveAt, and fills the later row\'s', async () => {
      const w = await World.standard({ plan: TWO_PHASES });
      const first = startAt(w, min(-5));
      const second = startAt(w, min(10), { outcome: 'swapped' });
      expect(startRowOfKey(w, first).untilAt).toBe(min(10));
      addWorkerB(w);
      w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(20), state: 'working' });
      await w.pass(22);
      expect(firstMoveOf(w, first)).toBeNull();
      expect(firstMoveOf(w, second)).toBe(min(20) - MIN);
    });
    it('a row with compaction-unread gets no fill on a later pass', async () => {
      const w = await World.standard({ plan: TWO_PHASES });
      const key = startAt(w, min(-5));
      await w.pass(1);
      expect(w.coord.noteResumptionUnmeasured(startRowOfKey(w, key).id, UNMEASURED_START_REASONS[2])).toBe(true);
      addWorkerB(w);
      w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(3), state: 'working' });
      await w.pass(5);
      await w.pass(6);
      expect(startRowOfKey(w, key)).toMatchObject({ firstMoveAt: null, unmeasuredWhy: UNMEASURED_START_REASONS[2] });
    });
    it('a count-0 row and a row carrying a word at the start are never filled, and a row of another coordinator is not this lane\'s fill', async () => {
      const w = await World.standard({ plan: TWO_PHASES });
      const zero = startAt(w, min(-5), { readyCount: 0 });
      const worded = startAt(w, min(-4), { outcome: 'swapped', unmeasuredWhy: UNMEASURED_START_REASONS[1] });
      addWorkerB(w);
      w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(3), state: 'working' });
      await w.pass(5);
      expect(firstMoveOf(w, zero)).toBeNull();
      expect(firstMoveOf(w, worded)).toBeNull();
    });
  });

  it('a coordinator whose marker does not read still has its first move filled (and writes no turn row)', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const key = startAt(w, min(-5));
    addWorkerB(w);
    w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(3), state: 'working' });
    writeFileSync(path.join(w.home, '.cc-sessions', `${COORD}.turn.json`), 'not a marker');
    await w.pass(5);
    expect(firstMoveOf(w, key)).toBe(min(3) - MIN);
    expect(turnEndRows(w)).toEqual([]);
    expect(turnScopeCount(w)).toBe(0);
  });
});

describe('later unmeasured: a programme that turns unmeasured inside an open row\'s span gives the row its word, once (pass-driven)', () => {
  it('a programme that turns unmeasured after the mint gets its word on the open row once; a second pass changes nothing', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const key = startAt(w, min(-5));
    await w.pass(1);
    expect(startRowOfKey(w, key).unmeasuredWhy).toBeNull();
    w.breakPlan();
    await w.pass(2);
    expect(w.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: NEW_WORD });
    expect(startRowOfKey(w, key).unmeasuredWhy).toBe(NEW_WORD);
    // The compare-and-set keeps the first word: a later, different reading changes nothing.
    w.mendPlan();
    w.coord.countUnmeasured(P, 'another-word');
    await w.pass(3);
    expect(startRowOfKey(w, key).unmeasuredWhy).toBe(NEW_WORD);
  });
  it('a count-0 row (measured at its start as nothing ready) keeps no word when the programme turns unmeasured, so it still reads zero-count (a count-1 row takes the word: the case above)', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const zero = startAt(w, min(-5), { readyCount: 0 });
    await w.pass(1);
    w.breakPlan();
    await w.pass(2);
    expect(w.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: NEW_WORD });
    expect(startRowOfKey(w, zero)).toMatchObject({ unmeasuredWhy: null, readyCount: 0 });
  });
  it('a row already resolved (firstMoveAt set) keeps no word', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const key = startAt(w, min(-5));
    addWorkerB(w);
    w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(3), state: 'working' });
    await w.pass(4);
    expect(firstMoveOf(w, key)).toBe(min(3) - MIN);
    w.breakPlan();
    await w.pass(5);
    expect(w.programmeRow()).toMatchObject({ lastReading: 'unmeasured' });
    expect(startRowOfKey(w, key)).toMatchObject({ firstMoveAt: min(3) - MIN, unmeasuredWhy: null });
  });
  it('a row that has an untilAt is not the open row: its span is over, so it takes no later word', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const first = startAt(w, min(-5));
    startAt(w, min(-2), { outcome: 'swapped' });
    await w.pass(1);
    w.breakPlan();
    await w.pass(2);
    expect(startRowOfKey(w, first)).toMatchObject({ untilAt: min(-2), unmeasuredWhy: null });
  });
});

describe('R2: the lane records turn starts (scope rows) and turn ends (turn-end rows) from the coordinator\'s RAW marker (pass-driven)', () => {
  it('R2-kinds: a working line writes the turn scope row once and no turn end; restart, clear and loop lines write no turn end; a done and a failed line each write one; a second Stop on one turnAt writes none', async () => {
    const w = await World.standard();
    await w.pass(0);
    const base = turnEndRows(w).length;          // the fixture's own old done line, recorded by the first pass
    expect(turnScopeCount(w)).toBe(0);
    // a working line
    w.setBusy(COORD, min(5));
    await w.pass(5);
    await w.pass(6);
    expect(turnEndRows(w)).toHaveLength(base);
    expect(turnScopeCount(w)).toBe(1);
    expect(w.coord.startScopeOf(COORD, P, 'turn', min(5))).not.toBeNull();
    // its done line: one row, keyed on the turnAt (the turn's start), bounded by the stopAt
    w.setIdle(COORD, min(20), { turnAt: min(5) });
    await w.pass(20);
    await w.pass(21);
    expect(turnEndRows(w)).toHaveLength(base + 1);
    expect(turnEndRows(w).at(-1)).toMatchObject({ program: P, startKind: 'turn', at: min(5), untilAt: min(20) });
    // a second Stop on the same turnAt with a new stopAt writes none
    w.setIdle(COORD, min(25), { turnAt: min(5) });
    await w.pass(25);
    expect(turnEndRows(w)).toHaveLength(base + 1);
    // a restart line over the recorded done (same turnAt and stopAt, a new `at`), a clear line and a loop line write none
    w.marker(COORD, { state: 'done', event: 'restart', at: min(30), turnAt: min(5), stopAt: min(25), restartAt: min(30) });
    await w.pass(30);
    w.marker(COORD, { state: 'done', event: 'clear', at: min(31), turnAt: null, stopAt: null });
    await w.pass(31);
    w.marker(COORD, { state: 'done', event: 'loop', at: min(32), turnAt: min(5), stopAt: min(25) });
    await w.pass(32);
    expect(turnEndRows(w)).toHaveLength(base + 1);
    // a failed line and a done line of NEW turns each write one
    w.marker(COORD, { state: 'failed', event: 'StopFailure', at: min(40), turnAt: min(36), stopAt: min(40), err: 'unknown' });
    await w.pass(40);
    expect(turnEndRows(w)).toHaveLength(base + 2);
    w.setIdle(COORD, min(50), { turnAt: min(45) });
    await w.pass(50);
    expect(turnEndRows(w)).toHaveLength(base + 3);
    expect(turnEndRows(w).map((r) => r.at)).toEqual(expect.arrayContaining([min(5), min(36), min(45)]));
    // a restart line over a working line, carrying a stopAt that has no row, is turn-inverted: no row
    w.marker(COORD, { state: 'done', event: 'restart', at: min(60), turnAt: min(55), stopAt: min(48), restartAt: min(60) });
    await w.pass(60);
    expect(turnEndRows(w)).toHaveLength(base + 3);
  });

  it('R2-kinds: an interrupted working line (live word idle after it) is read raw: a turn scope row, never a turn end (stallMarkView would call it done)', async () => {
    const w = await World.standard();
    await w.pass(0);
    const base = turnEndRows(w).length;
    w.setBusy(COORD, min(70), { stopAt: min(65) });
    w.setLiveWordOnly(COORD, 'idle', min(75));
    await w.pass(76);
    expect(turnEndRows(w)).toHaveLength(base);
    expect(w.coord.startScopeOf(COORD, P, 'turn', min(70))).not.toBeNull();
    // The line's state alone is the test: a `working` line whose carried stopAt is NOT before its turnAt (a skewed clock; the
    // turn-inverted rule would not catch it) is still no turn end.
    w.setBusy(COORD, min(80), { stopAt: min(85) });
    await w.pass(86);
    expect(turnEndRows(w)).toHaveLength(base);
  });

  it('R2-meet: a pass reads the working line and a later pass the done line with the same turnAt, B ready and no move: the turn end is counted', async () => {
    const w = await World.standard();
    await runWith(w, 0, 62, { 61: () => w.setBusy(COORD, min(60)) });
    expect(w.coord.startScopeOf(COORD, P, 'turn', min(60))).not.toBeNull();
    await runWith(w, 63, 67, { 66: () => w.setIdle(COORD, min(66), { turnAt: min(60) }) });
    expect(turnEndRows(w).find((r) => r.at === min(60))).toMatchObject({ kind: 'turn-end', startKind: 'turn', untilAt: min(66), counted: 1, unmeasuredWhy: null });
  });

  it('R2-between: the previous turn ends at 10 with B ready; C becomes ready at 100; a working line at 110 is read before C is dispatched at 120; the done line at 130: the scope holds B and C, the turn moved, not counted', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    addWorkerB(w);
    await runWith(w, 0, 131, {
      5: () => w.setBusy(COORD, min(4)),                       // the previous turn: its working line is read at 5 (scope B)
      10: () => w.setIdle(COORD, min(9), { turnAt: min(4) }),
      100: () => addTicket(w, 'tc', min(99)),                  // C becomes ready
      111: () => w.setBusy(COORD, min(110)),                   // read at 111, before C is dispatched
      121: () => w.openRun({ ticket: 'tc', wave: 3, worker: WORKER_B, dispatchedAt: min(120), state: 'working' }),
      131: () => w.setIdle(COORD, min(130), { turnAt: min(110) }),
    });
    const scope = w.coord.startScopeOf(COORD, P, 'turn', min(110))!;
    expect(scope.scope.tickets).toEqual(expect.arrayContaining([w.tid('tb'), w.tid('tc')]));
    // The earlier turn's scope holds B alone, so a fallback to it (the mutant) would miss C's dispatch.
    expect(w.coord.startScopeOf(COORD, P, 'turn', min(4))!.scope.tickets).not.toContain(w.tid('tc'));
    expect(turnEndRows(w).find((r) => r.at === min(110))).toMatchObject({ counted: 0, unmeasuredWhy: null, untilAt: min(130) });
  });

  it('R2-ready: the coordinator reads busy through its turn (a coordinator-side word is never stored), and the ready step still counts', async () => {
    const w = await World.standard();
    await runWith(w, 0, 62, { 61: () => w.setBusy(COORD, min(60)) });
    expect(w.sessions.get(COORD)!.status).toBe('busy');
    expect(w.coord.stepWordsAt([P], min(60)).map((r) => r.stepWord)).toEqual([null]);   // B's episode stands, with no word
    await runWith(w, 63, 67, { 66: () => w.setIdle(COORD, min(66), { turnAt: min(60) }) });
    expect(turnEndRows(w).find((r) => r.at === min(60))).toMatchObject({ counted: 1 });
  });

  it('R2-provider: a failed line whose error is a provider token writes a row with counted false and the word provider-failure', async () => {
    const w = await World.standard();
    await runWith(w, 0, 12, { 11: () => w.setBusy(COORD, min(10)) });
    w.marker(COORD, { state: 'failed', event: 'StopFailure', at: min(14), turnAt: min(10), stopAt: min(14), err: 'server_error' });
    await w.pass(14);
    expect(turnEndRows(w).find((r) => r.at === min(10))).toMatchObject({ counted: 0, unmeasuredWhy: 'provider-failure' });
  });

  it('R2-programme-word: a turn end of a programme that reads unmeasured carries the programme\'s own word, never counted', async () => {
    const w = await World.standard();
    await runWith(w, 0, 12, { 11: () => w.setBusy(COORD, min(10)) });
    w.breakPlan();
    w.setIdle(COORD, min(14), { turnAt: min(10) });
    await w.pass(14);
    expect(w.programmeRow()).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: NEW_WORD });
    expect(turnEndRows(w).find((r) => r.at === min(10))).toMatchObject({ counted: 0, unmeasuredWhy: NEW_WORD });
  });

  it('R2-no-history: the old done line on the lane\'s first pass, read on a fallback scope from before the step history began, writes no-history with counted false, never not-ready', async () => {
    const w = await World.standard();
    startAt(w, min(-200));                    // a mint's scope (B) from before the fixture's old line (turnAt about 130 minutes before T0)
    await w.pass(0);
    expect(turnEndRows(w)).toHaveLength(1);
    expect(turnEndRows(w)[0]).toMatchObject({ counted: 0, unmeasuredWhy: 'no-history' });
    expect(turnEndRows(w)[0]!.at).toBeLessThan(T0);
    // A turn read after the history began is judged as before: B's episode (opened by pass 0) is ready at 15 and nothing moved. The
    // passes run a minute apart: a longer silence is a gap, and a turn across it reads no-recent-pass (the F1 cases).
    await runWith(w, 1, 20, { 20: () => w.setIdle(COORD, min(20), { turnAt: min(15) }) });
    expect(turnEndRows(w).find((r) => r.at === min(15))).toMatchObject({ counted: 1, unmeasuredWhy: null });
  });

  it('R2-no-scope-at-end: a done line whose working line no pass read writes its turn-end row and adds no row to the start scope record', async () => {
    const w = await World.standard();
    await w.pass(0);
    const base = turnEndRows(w).length;
    const scopesBefore = Number((w.coord.db.prepare('SELECT COUNT(*) AS n FROM coord_start_scopes').get() as { n: number }).n);
    w.setIdle(COORD, min(20), { turnAt: min(15) });
    await w.pass(20);
    expect(turnEndRows(w)).toHaveLength(base + 1);
    expect(turnEndRows(w).at(-1)).toMatchObject({ at: min(15), untilAt: min(20), counted: 0, unmeasuredWhy: 'no-scope' });
    expect(Number((w.coord.db.prepare('SELECT COUNT(*) AS n FROM coord_start_scopes').get() as { n: number }).n)).toBe(scopesBefore);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The final whole-branch review's fix round: F1 (a gap row records the span the lane did not observe, and no turn is judged across
// it), F2 (a closed row settles; a recorded turn end is not judged again), F4 (a shadow read never stops the live pass).
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

const NO_RECENT_PASS_GAP = NO_RECENT_PASS_WORD;
const gapRowsOf = (w: World): RowSql[] => allRows(w.coord).filter((r) => r.kind === 'gap');

describe('F1: a gap row is the span the lane did not observe (seeded store half)', () => {
  const gapOf = (s: CoordStore, at: number, untilAt: number, o: { program?: string; session?: string } = {}): boolean =>
    s.noteGap({ session: o.session ?? COORD, program: o.program ?? P, at, untilAt, unmeasuredWhy: NO_RECENT_PASS_GAP });

  it('noteGap writes one row per programme and previous judgement (kind gap, the turn kind, no count); a second write of the same (program, at) writes nothing', () => {
    const s = store();
    expect(gapOf(s, 10, 30)).toBe(true);
    expect(gapOf(s, 10, 99)).toBe(false);
    expect(gapOf(s, 10, 50, { program: PB })).toBe(true);
    expect(gapOf(s, 40, 60)).toBe(true);
    const gaps = allRows(s).filter((r) => r.kind === 'gap');
    expect(gaps.map((r) => [r.program, r.at, r.untilAt])).toEqual([[P, 10, 30], [PB, 10, 50], [P, 40, 60]]);
    expect(gaps[0]).toMatchObject({ kind: 'gap', session: COORD, startKind: 'turn', unmeasuredWhy: NO_RECENT_PASS_GAP, readyCount: null, firstMoveAt: null, counted: null, settledAt: null });
  });

  it('a gap row is no start row\'s bound, and no start row bounds it; no start reader lists it', () => {
    const s = store();
    open(s, mint(10));
    gapOf(s, 20, 30);
    // a later gap does not end the open start...
    expect(startRow(s, 'renewal', 10).untilAt).toBeNull();
    expect(s.openResumptionsOf(COORD).map((r) => r.kind)).toEqual(['start']);
    expect(s.resumptionsToFill(COORD, P).map((r) => r.kind)).toEqual(['start']);
    // ...and a start recorded in the middle of an earlier gap does not shorten it.
    gapOf(s, 40, 70);
    open(s, mint(50, 'swapped'));
    expect(allRows(s).find((r) => r.kind === 'gap' && r.at === 40)!.untilAt).toBe(70);
    expect(startRow(s, 'renewal', 10).untilAt).toBe(50);
    expect(startRow(s, 'swap', 50).untilAt).toBeNull();
    // the compaction cursor is a start row's too
    gapOf(s, 90, 95);
    expect(s.newestCompactionResumptionAt(COORD)).toBeNull();
    // a gap recorded BEFORE an earlier start is not that start's bound either (the new row's bound reads start rows only)
    const t = store();
    gapOf(t, 20, 30);
    open(t, mint(10));
    expect(startRow(t, 'renewal', 10).untilAt).toBeNull();
  });

  it('gapWordOver(program, from, to): a gap overlaps a turn [from, to] strictly: a turn that ends at the gap\'s start, or begins at its end, was observed', () => {
    const s = store();
    gapOf(s, 100, 300);
    const o = (from: number, to: number, program = P): boolean => s.gapWordOver(program, from, to) !== null;
    expect(o(50, 100)).toBe(false);       // stopAt == the gap's start
    expect(o(50, 101)).toBe(true);
    expect(o(300, 400)).toBe(false);      // turnAt == the gap's end
    expect(o(299, 400)).toBe(true);
    expect(o(150, 200)).toBe(true);       // inside
    expect(o(0, 1000)).toBe(true);        // around
    expect(o(150, 150)).toBe(true);       // a zero-length turn inside
    expect(o(100, 100)).toBe(false);
    expect(o(150, 200, PB)).toBe(false);  // another programme's turn
  });

  it('gapWordOver answers the overlapping gap\'s own word, the earliest gap\'s where two overlap (review 6326 F1)', () => {
    const s = store();
    s.noteGap({ session: COORD, program: P, at: 100, untilAt: 300, unmeasuredWhy: STALL_WATCH_DISABLED_MARKER });
    gapOf(s, 400, 500);
    expect(s.gapWordOver(P, 150, 200)).toBe(STALL_WATCH_DISABLED_MARKER);
    expect(s.gapWordOver(P, 450, 460)).toBe(NO_RECENT_PASS_GAP);
    expect(s.gapWordOver(P, 250, 450)).toBe(STALL_WATCH_DISABLED_MARKER);   // across both: the earlier gap's
    expect(s.gapWordOver(P, 300, 400)).toBeNull();                         // between them: observed
  });

  it('noteWatchDisabled stamps a judged programme\'s row and creates none for a programme never judged (review 6326 F1)', () => {
    const s = store();
    expect(s.noteWatchDisabled(P, 50)).toBe(false);
    expect(s.unattendedProgrammeOf(P)).toBeNull();
    s.judgeUnattendedProgramme(P, { now: 10, readiness: { kind: 'unmeasured', why: 'no-plan-store' }, steps: [], capFullFreedSlot: false });
    expect(s.unattendedProgrammeOf(P)!.watchDisabledAt).toBeNull();
    expect(s.noteWatchDisabled(P, 50)).toBe(true);
    expect(s.noteWatchDisabled(P, 70)).toBe(true);
    expect(s.unattendedProgrammeOf(P)).toMatchObject({ lastJudgedAt: 10, watchDisabledAt: 70 });
  });
});

describe('F1: turnEndCounts answers no-recent-pass across a gap (L1)', () => {
  const seeded = (): CoordStore => {
    const s = store();
    episodeOf(s, B, 10);
    for (const t of [100, 300, 50, 299, 150]) scopeRow(s, turn(t), [B]);
    s.noteGap({ session: COORD, program: P, at: 100, untilAt: 300, unmeasuredWhy: NO_RECENT_PASS_GAP });
    return s;
  };
  it('a turn overlapping the gap reads no-recent-pass; both edges are judged (stopAt == the gap\'s start, turnAt == its end)', () => {
    const s = seeded();
    expect(turnEndCounts(turnIn(150, 200), readersOf(s))).toBe('no-recent-pass');
    expect(turnEndCounts(turnIn(50, 101), readersOf(s))).toBe('no-recent-pass');
    expect(turnEndCounts(turnIn(299, 400), readersOf(s))).toBe('no-recent-pass');
    expect(turnEndCounts(turnIn(50, 100), readersOf(s))).toBe('counted');
    expect(turnEndCounts(turnIn(300, 400), readersOf(s))).toBe('counted');
    expect(turnEndCounts(turnIn(150, 200, { program: PB }), readersOf(s))).toBe('no-scope');
  });
  it('the check sits after the scope checks and before no-history and the programme\'s own word', () => {
    const s = seeded();
    expect(turnEndCounts(turnIn(150, 200, { programmeWord: 'plan' }), readersOf(s))).toBe('no-recent-pass');
    expect(turnEndCounts(turnIn(150, 200, { providerFailure: true }), readersOf(s))).toBe('provider-failure');
    expect(turnEndCounts(turnIn(150, 200, { session: OTHER }), readersOf(s))).toBe('no-scope');
    const t = store();                        // history that began after the turn's start and a gap over it: the gap word comes first
    episodeOf(t, B, 500);
    scopeRow(t, turn(150), [B]);
    t.noteGap({ session: COORD, program: P, at: 100, untilAt: 300, unmeasuredWhy: NO_RECENT_PASS_GAP });
    expect(turnEndCounts(turnIn(150, 200), readersOf(t))).toBe('no-recent-pass');
  });
  it('isGapPass and gapRowOf: one predicate for the pass that follows a gap, the row only where there is a previous judgement', () => {
    expect(isGapPass(null, 1000, 150)).toBe(true);
    expect(isGapPass(850, 1000, 150)).toBe(false);
    expect(isGapPass(849, 1000, 150)).toBe(true);
    expect(gapRowOf(null, 1000, 150, null)).toBeNull();                 // first sight is not a gap
    expect(gapRowOf(850, 1000, 150, null)).toBeNull();
    expect(gapRowOf(800, 1000, 150, null)).toEqual({ at: 800, untilAt: 1000, unmeasuredWhy: NO_RECENT_PASS_GAP });
  });
  it('gapRowOf\'s word (review 6326 F1): stall-watch-disabled when the watch was seen disabled after the previous judgement, else no-recent-pass', () => {
    expect(gapRowOf(800, 1000, 150, 900)).toEqual({ at: 800, untilAt: 1000, unmeasuredWhy: STALL_WATCH_DISABLED_MARKER });
    expect(gapRowOf(800, 1000, 150, 801)).toMatchObject({ unmeasuredWhy: STALL_WATCH_DISABLED_MARKER });
    expect(gapRowOf(800, 1000, 150, 800)).toMatchObject({ unmeasuredWhy: NO_RECENT_PASS_GAP });   // seen at the judgement itself: before the span
    expect(gapRowOf(800, 1000, 150, 500)).toMatchObject({ unmeasuredWhy: NO_RECENT_PASS_GAP });   // an older disabled span
    expect(gapRowOf(850, 1000, 150, 900)).toBeNull();                                            // no gap, whatever the stamp
  });
  it('a turn across a disabled gap carries the gap\'s word, stall-watch-disabled (L1)', () => {
    const s = store();
    episodeOf(s, B, 10);
    scopeRow(s, turn(150), [B]);
    s.noteGap({ session: COORD, program: P, at: 100, untilAt: 300, unmeasuredWhy: STALL_WATCH_DISABLED_MARKER });
    expect(turnEndCounts(turnIn(150, 200), readersOf(s))).toBe(STALL_WATCH_DISABLED_MARKER);
  });
});

describe('F1: the lane writes the gap row on the pass that finds the gap and judges no turn across it (pass-driven)', () => {
  /** B ready from pass 0 (its episode opens); a mint's scope row from before, so a turn whose working line no pass read has a fallback scope. */
  const world = async (): Promise<World> => {
    const w = await World.standard();
    startAt(w, min(-5));
    await runWith(w, 0, 2);
    return w;
  };
  const dispatchB = (w: World, atMin: number): void => { addWorkerB(w); w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(atMin), state: 'working' }); };

  /** One poll of the live server while the stall watch is off: the stall pass judges nothing, and the generations pass (which runs
   *  whatever the watch reads) sees the gate. The fixture fakes `Date` alone, so the watcher's wall clock is pointed at it, as the
   *  server's one wall clock is both passes'. */
  const poll = async (w: World, n: number): Promise<void> => {
    await w.pass(n);
    vi.spyOn((w.w as unknown as { deps: { time: { clock: { wall: () => number } } } }).deps.time.clock, 'wall').mockImplementation(() => Date.now());
    await w.w.sweepGenerations(w.tick().records, Date.now() + 1, [...w.names]);
  };

  it.each([
    ['the stall watch disabled by its marker', 'marker', STALL_WATCH_DISABLED_MARKER],
    ['the stall watch disabled by a level of Off chosen in Settings', 'settings', STALL_WATCH_DISABLED_MARKER],
    ['the server down (no pass at all)', 'down', NO_RECENT_PASS_GAP],
  ] as const)('%s for a span: B dispatched inside it, a turn inside it, its done line read on the first enabled pass: never counted, the span\'s cause its word; the gap row is [previous lastJudgedAt, gap pass]', async (_name, cause, word) => {
    const w = await world();
    const previous = (w.programmeRow()!.lastJudgedAt) as number;
    if (cause === 'marker') w.names.push(STALL_WATCH_DISABLED_MARKER);
    if (cause === 'settings') expect(w.coord.setStallSettings({ level: 'off' }, Date.now(), w.coord.stallSettings())).toMatchObject({ kind: 'written' });
    if (cause !== 'down') {
      await poll(w, 30);
      await poll(w, 60);
      expect(w.programmeRow()!.lastJudgedAt).toBe(previous);          // the disabled passes judged nothing
      expect(w.programmeRow()!.watchDisabledAt).toBe(min(60));       // the generations pass saw why
    }
    dispatchB(w, 60);                                                 // the lane never saw this dispatch
    w.setIdle(COORD, min(130), { turnAt: min(100) });                 // a turn inside the span: its working line was never read
    if (cause === 'marker') w.names.splice(w.names.indexOf(STALL_WATCH_DISABLED_MARKER), 1);
    if (cause === 'settings') expect(w.coord.setStallSettings({ level: 'follow' }, Date.now(), w.coord.stallSettings())).toMatchObject({ kind: 'written' });
    await w.pass(131);
    expect(turnEndRows(w).find((r) => r.at === min(100))).toMatchObject({ counted: 0, unmeasuredWhy: word, untilAt: min(130) });
    expect(gapRowsOf(w)).toHaveLength(1);
    expect(gapRowsOf(w)[0]).toMatchObject({ session: COORD, program: P, kind: 'gap', startKind: 'turn', at: previous, untilAt: min(131), unmeasuredWhy: word });
    // a second pass writes no second gap row, and the turn end is not rewritten
    await w.pass(132);
    expect(gapRowsOf(w)).toHaveLength(1);
    expect(turnEndRows(w).filter((r) => r.at === min(100))).toHaveLength(1);
  });

  it('resumptionOf reports the span from the lastJudgedAt gap as stall-watch-disabled (plan A1-1 Step 1; review 6326 F1), and a later span with the server down as no-recent-pass', async () => {
    const w = await world();
    const previous = (w.programmeRow()!.lastJudgedAt) as number;
    w.names.push(STALL_WATCH_DISABLED_MARKER);
    await poll(w, 30);
    w.names.splice(w.names.indexOf(STALL_WATCH_DISABLED_MARKER), 1);
    await w.pass(60);                                                 // the first enabled pass finds the disabled span
    await w.pass(120);                                                // then the server is down for an hour: the stamp is older than 60
    const gaps = w.coord.resumptionOf(COORD, 0).filter((r) => r.kind === 'gap');
    expect(gaps.map((r) => [r.at, r.untilAt, r.unmeasuredWhy])).toEqual([[previous, min(60), STALL_WATCH_DISABLED_MARKER], [min(60), min(120), NO_RECENT_PASS_GAP]]);
    expect(gaps.every((r) => r.readyCount === null)).toBe(true);     // never a count of 0
  });

  it('a turn begun inside the gap whose done line arrives after the gap pass is no-recent-pass too (the end\'s overlap test covers the turn\'s start)', async () => {
    const w = await world();
    await w.pass(100);                                                // the gap pass, with no line to read
    expect(gapRowsOf(w)).toHaveLength(1);
    await runWith(w, 101, 111, { 111: () => w.setIdle(COORD, min(110), { turnAt: min(50) }) });
    expect(turnEndRows(w).find((r) => r.at === min(50))).toMatchObject({ counted: 0, unmeasuredWhy: NO_RECENT_PASS_GAP });
  });

  it('a turn wholly after the gap pass is judged as before (B still ready, nothing moved: counted)', async () => {
    const w = await world();
    await w.pass(100);
    await runWith(w, 101, 112, { 106: () => w.setBusy(COORD, min(105)), 111: () => w.setIdle(COORD, min(110), { turnAt: min(105) }) });
    expect(gapRowsOf(w)).toHaveLength(1);
    expect(turnEndRows(w).find((r) => r.at === min(105))).toMatchObject({ counted: 1, unmeasuredWhy: null });
  });

  it('first sight is not a gap, and passes a minute apart write none; a start row open across the gap keeps its bound (a gap row bounds no start)', async () => {
    const w = await World.standard();
    const key = startAt(w, min(-5));
    await runWith(w, 0, 3);
    expect(gapRowsOf(w)).toEqual([]);
    await w.pass(60);
    expect(gapRowsOf(w)).toHaveLength(1);
    expect(startRowOfKey(w, key).untilAt).toBeNull();
  });
});

// ── F2 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('F2: a closed row settles once, and a recorded turn end is not judged again', () => {
  it('settlesRow: only a closed row (an untilAt at or before the pass) whose move was not found settles', () => {
    expect(settlesRow(100, false, 100)).toBe(true);
    expect(settlesRow(100, false, 101)).toBe(true);
    expect(settlesRow(100, false, 99)).toBe(false);       // the span is not over at this pass
    expect(settlesRow(null, false, 1_000_000)).toBe(false);   // an open row can still move
    expect(settlesRow(100, true, 200)).toBe(false);       // a move was found: the row is filled, not settled
  });

  it('noteSettled: a compare-and-set from null on a start row; a settled row is not listed to fill again', () => {
    const s = store();
    open(s, mint(10));
    open(s, mint(50, 'swapped'));
    const first = startRow(s, 'renewal', 10);
    expect(s.resumptionsToFill(COORD, P).map((r) => r.at)).toEqual([10, 50]);
    expect(s.noteSettled(first.id, 60)).toBe(true);
    expect(s.noteSettled(first.id, 70)).toBe(false);
    expect(startRow(s, 'renewal', 10).settledAt).toBe(60);
    expect(s.resumptionsToFill(COORD, P).map((r) => r.at)).toEqual([50]);
    expect(s.resumptionOf(COORD, 0).find((r) => r.at === 10)).toMatchObject({ settledAt: 60 });
    // a turn-end row is no start row: it never settles
    s.noteTurnEnd({ session: COORD, program: P, key: turn(55), stopAt: 60, counted: false, unmeasuredWhy: null });
    const end = allRows(s).find((r) => r.kind === 'turn-end')!;
    expect(s.noteSettled(end.id, 80)).toBe(false);
  });

  it('turnEndRecordedAt: true only for the turn-end row of this session, programme and turn start', () => {
    const s = store();
    expect(s.turnEndRecordedAt(COORD, P, 55)).toBe(false);
    s.noteTurnEnd({ session: COORD, program: P, key: turn(55), stopAt: 60, counted: false, unmeasuredWhy: null });
    expect(s.turnEndRecordedAt(COORD, P, 55)).toBe(true);
    expect(s.turnEndRecordedAt(OTHER, P, 55)).toBe(false);
    expect(s.turnEndRecordedAt(COORD, PB, 55)).toBe(false);
    expect(s.turnEndRecordedAt(COORD, P, 56)).toBe(false);
    open(s, mint(70));
    expect(s.turnEndRecordedAt(COORD, P, 70)).toBe(false);          // a start row at that time is not a turn end
  });

  it('pass-driven: a closed row with no move settles on the first pass past its untilAt and is not asked of the move reader again', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const first = startAt(w, min(-5));
    const second = startAt(w, min(2), { outcome: 'swapped' });          // bounds the first row at min(2)
    const spy = vi.spyOn(w.coord, 'firstMoveSince');
    const asked = (key: StartKey): number => spy.mock.calls.filter((c) => c[0].from === key.at).length;
    await w.pass(5);
    expect(startRowOfKey(w, first)).toMatchObject({ untilAt: min(2), firstMoveAt: null, settledAt: min(5) });
    expect(asked(first)).toBe(1);
    expect(asked(second)).toBe(1);
    await w.pass(6);
    await w.pass(7);
    expect(asked(first)).toBe(1);                                       // settled: never asked again
    expect(asked(second)).toBe(3);                                      // the open row can still move
    expect(startRowOfKey(w, second).settledAt).toBeNull();
    expect(w.coord.resumptionsToFill(COORD, P).map((r) => r.at)).toEqual([second.at]);
  });

  it('pass-driven: a closed row whose move came before its untilAt is filled, not settled; a row whose span is not over yet settles at the first pass past it', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const moved = startAt(w, min(-5));
    startAt(w, min(2), { outcome: 'swapped' });
    addWorkerB(w);
    w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(1), state: 'working' });
    await w.pass(5);
    expect(startRowOfKey(w, moved)).toMatchObject({ firstMoveAt: min(0), settledAt: null });
    // a row bounded by a start at min(10): at the pass of min(8) its span is still running; the pass of min(11) settles it
    const w2 = await World.standard({ plan: TWO_PHASES });
    const later = startAt(w2, min(-5));
    startAt(w2, min(10), { outcome: 'swapped' });
    await w2.pass(8);
    expect(startRowOfKey(w2, later).settledAt).toBeNull();
    await w2.pass(11);
    expect(startRowOfKey(w2, later).settledAt).toBe(min(11));
  });

  it('pass-driven: a move after the bound still settles the row (the fill asks only up to its untilAt; review 6326 F2)', async () => {
    const w = await World.standard({ plan: TWO_PHASES });
    const row = startAt(w, min(-5));
    const next = startAt(w, min(2), { outcome: 'swapped' });           // bounds the row at min(2)
    at(min(3));
    addWorkerB(w);
    w.openRun({ ticket: 'tb', wave: 2, worker: WORKER_B, dispatchedAt: min(3), state: 'working' });   // the scope's only move, after the bound
    await w.pass(5);
    expect(startRowOfKey(w, next).firstMoveAt).toBe(min(3));           // the move stands, in the scope: the next row's
    expect(startRowOfKey(w, row)).toMatchObject({ untilAt: min(2), firstMoveAt: null, settledAt: min(5) });
    expect(w.coord.resumptionsToFill(COORD, P).map((r) => r.at)).toEqual([]);
  });

  it('pass-driven: a standing done line is judged once across three passes (its turn-end row exists; turnEndCounts is not asked again)', async () => {
    const w = await World.standard();
    const spy = vi.spyOn(w.coord, 'turnScopeFallbackOf');
    await w.pass(0);
    expect(turnEndRows(w)).toHaveLength(1);
    const first = spy.mock.calls.length;
    expect(first).toBeGreaterThanOrEqual(1);
    await w.pass(1);
    await w.pass(2);
    expect(spy.mock.calls.length).toBe(first);
    expect(turnEndRows(w)).toHaveLength(1);
  });

  it('the hot reads are served by partial indexes (the SQL each store call really runs, planned by SQLite)', () => {
    const s = store();
    const planOf = (call: () => void, params: (string | number)[]): string => {
      const seen: string[] = [];
      const spy = vi.spyOn(s.db, 'prepare');
      try { call(); for (const c of spy.mock.calls) seen.push(String(c[0])); } finally { spy.mockRestore(); }
      const sql = seen.filter((q) => q.includes('coord_unattended_resumption')).at(-1)!;
      return (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as { detail: string }[]).map((r) => r.detail).join(' | ');
    };
    expect(planOf(() => s.resumptionsToFill(COORD, P), [COORD, P])).toContain('coord_unattended_resumption_fill');
    expect(planOf(() => s.openResumptionsOf(COORD), [COORD])).toContain('coord_unattended_resumption_open');
    expect(planOf(() => s.turnEndRecordedAt(COORD, P, 5), [COORD, P, 5])).toContain('coord_unattended_resumption_turn');
    expect(planOf(() => s.newestCompactionResumptionAt(COORD), [COORD, 'compaction'])).toContain('coord_unattended_resumption_cursor');
  });
});

// ── F4 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('F4: a throw in the shadow resumption read never stops the live generations pass', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T0); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  it('pass-driven: a compaction cursor read that throws is logged and the pass returns (the scope rows written before it stand)', async () => {
    const fail = new Set<string>();
    const r = await rig({ fail });
    fail.add('newestCompactionResumptionAt');                          // the store goes sick after the rig's own first passes
    await r.stall();
    r.advance(MIN);
    const lineAt = r.wall();
    r.advance(MIN);
    let res: GenerationsResult | undefined;
    expect(() => { res = r.pass(() => readingsOf(linesOf([postLine(lineAt)]))); }).not.toThrow();
    expect(res).toBeDefined();
    expect(r.logs.some((l) => /compaction resumption cursor was not read/.test(l))).toBe(true);
    expect(r.s.startScopeOf(COORD, PROG, 'compaction', lineAt)).not.toBeNull();     // M2's own half, which ran first
    expect(r.s.db.prepare("SELECT COUNT(*) AS n FROM coord_unattended_resumption WHERE kind = 'start' AND startKind = 'compaction'").get()).toEqual({ n: 0 });
  });
});
