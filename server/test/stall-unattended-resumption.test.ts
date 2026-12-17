// The resumption record's store half and its L1 rules (coordinator unattended work design 2026-12-12 §13; plan A1-1's first part, task
// T4): `coord_unattended_resumption` and its writers in `unattendedStore.ts`, and the three pure rules in `unattended.ts`
// (`resumptionUnmeasured`, `turnEndCounts`, `resumptionVerdictOf`). Every case is SEEDED: rows are written through the store's
// writers on a fresh `coord.db`, plan acts through `notePlanActInTx`, episodes and their step words through `openUnattended`.
// The wiring of the generations pass and of the unattended lane is a later task. Neutral names only (prog-a, coord-a).
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { notePlanActInTx, type PlanActKind } from '../src/coord/planActStore.js';
import { startKeyOf } from '../src/coord/moveScope.js';
import {
  RESUMPTION_CENSOR_MS, resumptionUnmeasured, resumptionVerdictOf, turnEndCounts, turnEndRowOf,
  type ResumptionVerdict, type TurnEndReaders,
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
  readyCount: number | null; firstMoveAt: number | null; unmeasuredWhy: string | null; counted: number | null;
};
const rows = (s: CoordStore, session = COORD): RowSql[] =>
  s.db.prepare('SELECT * FROM coord_unattended_resumption WHERE session = ? ORDER BY id').all(session) as unknown as RowSql[];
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
      firstMoveAt: null, unmeasuredWhy: null, counted: null,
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

/** The real store's four readers, handed to the L1 rule as it will be by the lane. */
const readersOf = (s: CoordStore): TurnEndReaders => ({
  stepWordsAt: (programs, at) => s.stepWordsAt(programs, at),
  firstMoveSince: (q) => s.firstMoveSince(q),
  startScopeOf: (session, program, startKind, at) => s.startScopeOf(session, program, startKind, at),
  turnScopeFallbackOf: (session, program, at) => s.turnScopeFallbackOf(session, program, at),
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
    for (const w of ['no-scope', 'scope-unread', 'provider-failure', UNMEASURED_REASONS[0], 'a-failed-read']) expect(turnEndRowOf(w)).toEqual({ counted: false, unmeasuredWhy: w });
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
    expect(TURN_END_VERDICTS).toEqual(['counted', 'moved', 'not-ready', 'no-turn-at', 'turn-inverted', 'provider-failure', 'no-scope', 'scope-unread']);
    expect(SCOPE_MISSING_REASONS).toEqual(['no-scope']);
    expect(TURN_END_VERDICTS).toContain(UNMEASURED_START_REASONS[5]);
    expect(RESUMPTION_VERDICTS).toEqual(['unmeasured', 'zero-count', 'resumed', 'no-move-before-next-start', 'censored', 'open']);
    expect(RESUMPTION_KINDS).toEqual(['start', 'turn-end']);
    expect(new Set(TURN_END_VERDICTS).size).toBe(TURN_END_VERDICTS.length);
  });
});
