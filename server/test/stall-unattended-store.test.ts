// The unattended lane's three tables and their one writer (coordinator unattended work design 2026-12-12 §6.4, §6.5, §6.6; plan
// `2026-12-12-coordinator-unattended-work.md` Task U1-5): `coord_unattended_episodes` (Table 9), `coord_unattended_programmes`
// (Table 9b) and `coord_unattended_step_words` (Table 9c), written by `unattendedStore.ts` alone and reached through the
// `CoordStore` delegates. One case per bullet of the task's Step 1. The step-side words and the history are driven through the
// decider's own `episodeSteps`, so the store is held to what the lane will hand it. Neutral names only (prog-a, lane-a).
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { SUSPENSION_WORDS, SUSPENSIONS, type StepSuspension, type Suspension } from '../../shared/unattended.js';
import {
  episodeSteps, type DueRung, type EpisodeKey, type EpisodeStep, type ReadyStep, type Readiness,
} from '../src/coord/unattended.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const P = 'prog-a';
const COORD = 'coord-a';
const DAY = 86_400_000;
const MIN = 60_000;
const T = Date.UTC(2026, 11, 14, 10, 0, 0);

const file = (): string => path.join(mkTmp('ccrc-unattended-store-'), '.ccrc', 'coord.db');
const openAt = (f: string): CoordStore => new CoordStore(openCoordDb(f));
const store = (): CoordStore => openAt(file());

type Read = Extract<Readiness, { kind: 'read' }>;
const COUNTS = { skippedEmpty: 0, unsequenced: 0, unsequencedActiveEpic: 0, failedRetry: 0 };
const read = (o: Partial<Read> = {}): Read => ({
  kind: 'read', program: P, moving: false, ready: [], notReady: new Map(), progress: new Map(), counts: COUNTS, hasCurrentPhase: true,
  longTurn: false, parkedRuns: 0, suspensions: [], capFreedSlot: false, ...o,
});
const ready = (id: number): ReadyStep => ({
  ticketId: id, ticketKey: `tk-${id}`, title: `Ticket ${id}`, source: 'plan', epic: { key: 'e1', title: 'Epic' }, phase: { key: 'p1', number: 1 },
});
type Open = Extract<EpisodeStep, { kind: 'open' }>;
const openStep = (id: number, o: Partial<Open> = {}): Open => ({
  kind: 'open', program: P, ticketId: id, ticketKey: `tk-${id}`, source: 'plan', coordinator: COORD, startedAt: T, parkedRuns: 0, stepWord: null, ...o,
});
const keyOf = (id: number, startedAt = T, program = P): EpisodeKey => ({ program, ticketId: id, startedAt });
type Keep = Extract<EpisodeStep, { kind: 'keep' }>;
const keepStep = (id: number, o: Partial<Keep> = {}): Keep => ({
  kind: 'keep', key: keyOf(id), stepWord: null, suspensions: { step: null, coord: null }, suspendedAddMs: 0, blockSuspendedAddMs: 0, lastBlockedAt: null, ...o,
});
const due = (id: number, rung: 1 | 2 | 3, o: Partial<DueRung> = {}, program = P): DueRung => ({
  key: keyOf(id, T, program), coordinator: COORD, rung, viaCeiling: false, longTurn: false, contextAtR1: rung === 1 ? { runsInReviewOrMerging: 0, openItems: 0, asks: 0 } : null, ...o,
});
const judge = (s: CoordStore, now: number, readiness: Readiness, steps: readonly EpisodeStep[] = [], capFullFreedSlot = false): void =>
  s.judgeUnattendedProgramme(P, { now, readiness, steps, capFullFreedSlot });

type EpisodeSql = {
  program: string; ticketId: number; startedAt: number; endedAt: number | null; endedBy: string | null; r1At: number | null; r2At: number | null;
  r3At: number | null; viaCeiling: number; r1Mail: string | null; delivery: string | null; contextAtR1: string | null; rungsInLongTurn: number;
  stepWord: string | null; lastBlockedAt: number | null; suspendedMs: number; blockSuspendedMs: number; parkedRuns: number; coordinator: string; source: string;
};
const episodes = (s: CoordStore, program = P): EpisodeSql[] =>
  s.db.prepare('SELECT * FROM coord_unattended_episodes WHERE program = ? ORDER BY startedAt, ticketId').all(program) as unknown as EpisodeSql[];
const episode = (s: CoordStore, id: number, startedAt = T, program = P): EpisodeSql =>
  episodes(s, program).find((e) => e.ticketId === id && e.startedAt === startedAt)!;
const history = (s: CoordStore, id: number, startedAt = T): { at: number; word: string | null }[] =>
  s.db.prepare('SELECT at, word FROM coord_unattended_step_words WHERE program = ? AND ticketId = ? AND startedAt = ? ORDER BY at').all(P, id, startedAt) as never;
const programme = (s: CoordStore, program = P): Record<string, unknown> | null => s.unattendedProgrammeOf(program) as never;

describe('the episode: open, end, and a store reopen', () => {
  it('open is idempotent on the key and writes its first history row once', () => {
    const s = store();
    expect(s.openUnattended(openStep(1, { parkedRuns: 2, stepWord: 'moving' }))).toBe(true);
    expect(s.openUnattended(openStep(1, { parkedRuns: 9 }))).toBe(false);
    const rows = episodes(s);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ticketId: 1, startedAt: T, coordinator: COORD, source: 'plan', parkedRuns: 2, stepWord: 'moving', endedAt: null, endedBy: null });
    expect(history(s, 1)).toEqual([{ at: T, word: 'moving' }]);
    // A new episode of the same ticket is a new key.
    expect(s.openUnattended(openStep(1, { startedAt: T + DAY }))).toBe(true);
    expect(episodes(s)).toHaveLength(2);
  });

  it('end only ends an open row, once, and keeps the first end word', () => {
    const s = store();
    s.openUnattended(openStep(1));
    expect(s.endUnattended(keyOf(2), 'gap', T + MIN)).toBe(false);
    expect(s.endUnattended(keyOf(1), 'held:paused', T + MIN)).toBe(true);
    expect(s.endUnattended(keyOf(1), 'gap', T + 2 * MIN)).toBe(false);
    expect(episode(s, 1)).toMatchObject({ endedAt: T + MIN, endedBy: 'held:paused' });
    expect(s.openUnattendedOf(P)).toEqual([]);
  });

  it('a row survives a store reopen with its startedAt, and a read answers the whole row', () => {
    const f = file();
    const first = openAt(f);
    first.openUnattended(openStep(1, { stepWord: 'cap-full', parkedRuns: 1 }));
    first.db.close();
    const second = openAt(f);
    expect(second.openUnattendedOf(P)).toEqual([{
      program: P, ticketId: 1, ticketKey: 'tk-1', source: 'plan', coordinator: COORD, startedAt: T, endedAt: null, endedBy: null,
      r1At: null, r2At: null, r3At: null, viaCeiling: false, r1Mail: null, delivery: null, parkedRuns: 1, contextAtR1: null,
      suspendedMs: 0, blockSuspendedMs: 0, stepWord: 'cap-full', lastBlockedAt: null, rungsInLongTurn: 0,
    }]);
  });

  it('openUnattendedPrograms lists a programme with an open episode, and not one whose episodes all ended', () => {
    const s = store();
    s.openUnattended(openStep(1));
    s.openUnattended(openStep(2, { program: 'prog-b' }));
    s.openUnattended(openStep(3, { program: 'prog-c' }));
    expect(s.openUnattendedPrograms()).toEqual([P, 'prog-b', 'prog-c']);
    s.endUnattended(keyOf(2, T, 'prog-b'), 'gap', T + MIN);
    s.endUnattended(keyOf(3, T, 'prog-c'), 'coordinator-changed', T + MIN);
    expect(s.openUnattendedPrograms()).toEqual([P]);
  });
});

describe('a rung mark: compare-and-set, and each episode by its own readings', () => {
  it('is once-only: a second mark of the same rung changes nothing', () => {
    const s = store();
    s.openUnattended(openStep(1));
    const first = s.markUnattendedRungs([due(1, 1)], T + 30 * MIN, 'shadow', 'unattended:prog-a:1:k:r1');
    expect(first).toEqual({ changed: true, marks: [{ key: keyOf(1), rung: 1, changed: true }] });
    const again = s.markUnattendedRungs([due(1, 1)], T + 40 * MIN, 'shadow', 'unattended:prog-a:1:other:r1');
    expect(again).toEqual({ changed: false, marks: [{ key: keyOf(1), rung: 1, changed: false }] });
    expect(episode(s, 1)).toMatchObject({ r1At: T + 30 * MIN, r1Mail: 'unattended:prog-a:1:k:r1', delivery: 'shadow', rungsInLongTurn: 0 });
    // r2 and r3 are their own marks.
    expect(s.markUnattendedRungs([due(1, 2)], T + 90 * MIN, 'shadow', 'x').changed).toBe(true);
    expect(episode(s, 1)).toMatchObject({ r1At: T + 30 * MIN, r2At: T + 90 * MIN, r3At: null, r1Mail: 'unattended:prog-a:1:k:r1' });
  });

  it('marks nothing on an ended episode or one that was never opened', () => {
    const s = store();
    s.openUnattended(openStep(1));
    s.endUnattended(keyOf(1), 'gap', T + MIN);
    expect(s.markUnattendedRungs([due(1, 1), due(9, 1)], T + 30 * MIN, 'shadow', 'k').changed).toBe(false);
    expect(episode(s, 1).r1At).toBeNull();
  });

  it('one r1 mark of two DueRungs of two programmes: each episode by its own longTurn, viaCeiling and context', () => {
    const s = store();
    s.openUnattended(openStep(1));
    s.openUnattended(openStep(2, { program: 'prog-b' }));
    const withTurn = due(1, 1, { longTurn: true, viaCeiling: true, contextAtR1: { runsInReviewOrMerging: 2, openItems: 1, asks: 3 } });
    const plain = due(2, 1, { contextAtR1: { runsInReviewOrMerging: 0, openItems: 4, asks: 0 } }, 'prog-b');
    const r = s.markUnattendedRungs([withTurn, plain], T + 30 * MIN, 'shadow', 'one-digest');
    expect(r.changed).toBe(true);
    const a = s.openUnattendedOf(P)[0]!;
    const b = s.openUnattendedOf('prog-b')[0]!;
    expect(a).toMatchObject({ rungsInLongTurn: 1, viaCeiling: true, r1Mail: 'one-digest', contextAtR1: { runsInReviewOrMerging: 2, openItems: 1, asks: 3, carryAfter: null } });
    expect(b).toMatchObject({ rungsInLongTurn: 0, viaCeiling: false, r1Mail: 'one-digest', contextAtR1: { runsInReviewOrMerging: 0, openItems: 4, asks: 0, carryAfter: null } });
    // A second rung of the first episode adds to its own count again, and a later rung without the flag adds nothing.
    s.markUnattendedRungs([due(1, 2, { longTurn: true })], T + 90 * MIN, 'shadow', 'ignored');
    s.markUnattendedRungs([due(1, 3)], T + 330 * MIN, 'shadow', 'ignored');
    expect(s.openUnattendedOf(P)[0]).toMatchObject({ rungsInLongTurn: 2, viaCeiling: true, r1Mail: 'one-digest', contextAtR1: { openItems: 1 } });
  });

  it('the after-r1 write sets carryAfter once, and only where a context stands', () => {
    const s = store();
    s.openUnattended(openStep(1));
    expect(s.noteCarryAfter(keyOf(1), true)).toBe(false);          // no r1 context yet
    s.markUnattendedRungs([due(1, 1)], T + 30 * MIN, 'shadow', 'k');
    expect(s.noteCarryAfter(keyOf(1), true)).toBe(true);
    expect(s.noteCarryAfter(keyOf(1), false)).toBe(false);
    expect(s.openUnattendedOf(P)[0]!.contextAtR1).toEqual({ runsInReviewOrMerging: 0, openItems: 0, asks: 0, carryAfter: true });
  });
});

describe('the floor reader: distinct digests, with their span as separate facts', () => {
  const mark = (s: CoordStore, program: string, id: number, at: number, key: string, delivery: 'shadow' | 'live' = 'shadow'): void => {
    s.openUnattended(openStep(id, { program, startedAt: at - 30 * MIN }));
    s.markUnattendedRungs([{ ...due(id, 1, {}, program), key: keyOf(id, at - 30 * MIN, program) }], at, delivery, key);
  };

  it('answers zero of everything on an empty table, and never a bare number', () => {
    expect(store().unattendedFloorRecord()).toEqual({ digests: 0, programmes: 0, days: 0 });
  });

  it('one digest covering seven episodes counts one, never seven', () => {
    const s = store();
    for (let id = 1; id <= 7; id += 1) mark(s, P, id, T + 30 * MIN, 'digest-1');
    expect(s.unattendedFloorRecord()).toEqual({ digests: 1, programmes: 1, days: 1 });
  });

  it('answers the real digest count with a span below 3 programmes or 3 days (never 0 for a short span)', () => {
    const s = store();
    for (let i = 0; i < 25; i += 1) mark(s, i % 2 === 0 ? P : 'prog-b', 100 + i, T + 30 * MIN + i * MIN, `digest-${i}`);
    expect(s.unattendedFloorRecord()).toEqual({ digests: 25, programmes: 2, days: 1 });
  });

  it('answers the same shape once both are met, and counts shadow r1 rungs only', () => {
    const s = store();
    for (let i = 0; i < 20; i += 1) mark(s, ['prog-a', 'prog-b', 'prog-c'][i % 3]!, 100 + i, T + (i % 3) * DAY + 30 * MIN, `digest-${i}`);
    mark(s, 'prog-d', 500, T + 30 * MIN, 'digest-live', 'live');                     // a live r1 is no shadow record
    s.openUnattended(openStep(600, { startedAt: T }));                               // an episode with no r1
    s.markUnattendedRungs([due(600, 2)], T + 90 * MIN, 'shadow', 'not-an-r1-key');   // an r2 writes no digest key
    expect(s.unattendedFloorRecord()).toEqual({ digests: 20, programmes: 3, days: 3 });
  });
});

describe('the programme pass: counts, reading and stamps', () => {
  it('writes its counts and stamp, and the count-only pass adds one to unmeasured and stamps nothing', () => {
    const s = store();
    expect(s.unattendedProgrammeOf(P)).toBeNull();
    judge(s, T, read({ counts: { skippedEmpty: 1, unsequenced: 3, unsequencedActiveEpic: 2, failedRetry: 4 } }));
    expect(programme(s)).toMatchObject({
      program: P, lastJudgedAt: T, skippedEmpty: 1, unsequenced: 3, unsequencedActiveEpic: 2, failedRetry: 4, unmeasured: 0,
      lastUnmeasuredWhy: null, capFullFreedSlot: 0, lastReading: 'read',
    });
    s.countUnmeasured(P, 'in-place-run');
    expect(programme(s)).toMatchObject({ lastJudgedAt: T, unmeasured: 1, lastUnmeasuredWhy: 'in-place-run', lastReading: 'unmeasured', skippedEmpty: 1, failedRetry: 4 });
    // The first sight of a programme by the count-only pass makes its row with no stamp.
    s.countUnmeasured('prog-b', 'no-plan-store');
    expect(programme(s, 'prog-b')).toMatchObject({ lastJudgedAt: null, unmeasured: 1, lastUnmeasuredWhy: 'no-plan-store', lastReading: 'unmeasured', failedRetry: 0 });
  });

  it('an unmeasured judged pass adds one with the reason, stamps, and touches no episode', () => {
    const s = store();
    s.openUnattended(openStep(1));
    judge(s, T + MIN, { kind: 'unmeasured', why: 'no-judged-input' });
    judge(s, T + 2 * MIN, { kind: 'unmeasured', why: 'run-fact-unread' });
    expect(programme(s)).toMatchObject({ lastJudgedAt: T + 2 * MIN, unmeasured: 2, lastUnmeasuredWhy: 'run-fact-unread', lastReading: 'unmeasured' });
    expect(episode(s, 1)).toMatchObject({ endedAt: null, suspendedMs: 0 });
  });

  it('lastReading: read, held, unmeasured, and no-current-phase only while a candidate is left', () => {
    const s = store();
    judge(s, T, read());
    expect(programme(s)).toMatchObject({ lastReading: 'read' });
    judge(s, T + MIN, { kind: 'held', hold: 'paused' });
    expect(programme(s)).toMatchObject({ lastReading: 'held', lastJudgedAt: T + MIN });
    judge(s, T + 2 * MIN, { kind: 'unmeasured', why: 'pause-unread' });
    expect(programme(s)).toMatchObject({ lastReading: 'unmeasured' });
    s.countUnmeasured(P, 'no-plan-store');
    expect(programme(s)).toMatchObject({ lastReading: 'unmeasured', lastUnmeasuredWhy: 'no-plan-store' });
    // A plan with no current phase and a candidate left.
    judge(s, T + 3 * MIN, read({ hasCurrentPhase: false, counts: { ...COUNTS, unsequenced: 2, unsequencedActiveEpic: 1 } }));
    expect(programme(s)).toMatchObject({ lastReading: 'no-current-phase', unsequenced: 2, unsequencedActiveEpic: 1 });
    // A plan whose phases are all finished with no candidate left: it has no work, so `read` with counts of 0.
    judge(s, T + 4 * MIN, read({ hasCurrentPhase: false, counts: COUNTS }));
    expect(programme(s)).toMatchObject({ lastReading: 'read', unsequenced: 0, unsequencedActiveEpic: 0, skippedEmpty: 0 });
    // A plan with a current phase reads `read` whatever its counts.
    judge(s, T + 5 * MIN, read({ hasCurrentPhase: true, counts: { ...COUNTS, unsequenced: 5 } }));
    expect(programme(s)).toMatchObject({ lastReading: 'read', unsequenced: 5 });
  });

  it('a pass over a plan with no current phase writes unsequencedActiveEpic and opens no episode', () => {
    const s = store();
    const r = read({ hasCurrentPhase: false, ready: [], counts: { ...COUNTS, unsequenced: 3, unsequencedActiveEpic: 3 } });
    judge(s, T, r, episodeSteps([], r, COORD, null, T));
    expect(programme(s)).toMatchObject({ unsequencedActiveEpic: 3, lastReading: 'no-current-phase' });
    expect(episodes(s)).toEqual([]);
  });

  it('a full cap fact with a freed slot adds one to capFullFreedSlot, and one without it adds nothing', () => {
    const s = store();
    judge(s, T, read({ capFreedSlot: true }), [], true);
    judge(s, T + MIN, read({ capFreedSlot: true }), [], true);
    expect(programme(s)).toMatchObject({ capFullFreedSlot: 2 });
    judge(s, T + 2 * MIN, read(), [], false);
    expect(programme(s)).toMatchObject({ capFullFreedSlot: 2 });
  });

  it('a pass applies the decider\'s ends and opens in one transaction, and a failed step rolls the whole pass back', () => {
    const s = store();
    s.openUnattended(openStep(1));
    const r = read({ ready: [ready(2)] });
    judge(s, T + MIN, r, [{ kind: 'end', key: keyOf(1), endedBy: 'not-ready:sequenced' }, openStep(2, { startedAt: T + MIN, stepWord: 'cap-full' })]);
    expect(episode(s, 1)).toMatchObject({ endedAt: T + MIN, endedBy: 'not-ready:sequenced' });
    expect(episode(s, 2, T + MIN)).toMatchObject({ stepWord: 'cap-full', endedAt: null });
    expect(history(s, 2, T + MIN)).toEqual([{ at: T + MIN, word: 'cap-full' }]);
    expect(programme(s)).toMatchObject({ lastJudgedAt: T + MIN });
    // A step the store cannot write (a null ticket id) aborts the pass: the stamp does not move.
    expect(() => judge(s, T + 2 * MIN, r, [{ ...openStep(3), ticketId: null as never }])).toThrow();
    expect(programme(s)).toMatchObject({ lastJudgedAt: T + MIN });
  });
});

describe('suspension time, lastBlockedAt and the step-side word', () => {
  it('suspended time and block time add as the decider computed them, and lastBlockedAt is null until a blocking read', () => {
    const f = file();
    const s = openAt(f);
    s.openUnattended(openStep(1));
    expect(episode(s, 1).lastBlockedAt).toBeNull();
    judge(s, T + MIN, read(), [keepStep(1, { suspendedAddMs: 60_000, lastBlockedAt: null })]);
    expect(episode(s, 1)).toMatchObject({ suspendedMs: 60_000, blockSuspendedMs: 0, lastBlockedAt: null });
    judge(s, T + 2 * MIN, read(), [keepStep(1, { stepWord: 'block', suspendedAddMs: 60_000, blockSuspendedAddMs: 60_000, lastBlockedAt: T + 2 * MIN })]);
    expect(episode(s, 1)).toMatchObject({ suspendedMs: 120_000, blockSuspendedMs: 60_000, lastBlockedAt: T + 2 * MIN });
    // A pass that reads no blocking suspension leaves the stamp where it was (the grace counts from it).
    judge(s, T + 3 * MIN, read(), [keepStep(1, { stepWord: null, lastBlockedAt: null })]);
    expect(episode(s, 1)).toMatchObject({ lastBlockedAt: T + 2 * MIN, stepWord: null });
    s.db.close();
    expect(openAt(f).openUnattendedOf(P)[0]).toMatchObject({ lastBlockedAt: T + 2 * MIN, blockSuspendedMs: 60_000 });
  });

  it('a keep of an ended or unknown episode writes nothing', () => {
    const s = store();
    s.openUnattended(openStep(1));
    s.endUnattended(keyOf(1), 'gap', T + MIN);
    judge(s, T + 2 * MIN, read(), [keepStep(1, { stepWord: 'moving', suspendedAddMs: 5, lastBlockedAt: T }), keepStep(7, { stepWord: 'moving' })]);
    expect(episode(s, 1)).toMatchObject({ suspendedMs: 0, stepWord: null, lastBlockedAt: null });
    expect(history(s, 1)).toEqual([{ at: T, word: null }]);
  });

  /** One pass of the decider over the stored open episodes, handed to the writer. */
  const pass = (s: CoordStore, now: number, suspensions: readonly Suspension[]): void => {
    const r = read({ ready: [ready(1)], suspensions });
    const last = (programme(s)?.lastJudgedAt ?? null) as number | null;
    judge(s, now, r, episodeSteps(s.openUnattendedOf(P), r, COORD, last, now));
  };
  const opened = (s: CoordStore): void => { s.openUnattended(openStep(1)); judge(s, T, read({ ready: [ready(1)] })); };

  it.each(SUSPENSION_WORDS.map((w) => [w, SUSPENSIONS[w].side] as const))('Table 5a: %s lands on the %s side', (word, side) => {
    const f = file();
    const s = openAt(f);
    opened(s);
    pass(s, T + MIN, [word]);
    const stored = episode(s, 1).stepWord;
    if (side === 'step') {
      expect(stored).toBe(word);
      expect(history(s, 1)).toEqual([{ at: T, word: null }, { at: T + MIN, word }]);
      s.db.close();
      expect(openAt(f).openUnattendedOf(P)[0]!.stepWord).toBe(word);                    // survives a reopen
      const t = openAt(f);
      pass(t, T + 2 * MIN, []);
      expect(episode(t, 1).stepWord).toBeNull();                                         // cleared on the first pass none holds
      expect(history(t, 1)).toEqual([{ at: T, word: null }, { at: T + MIN, word }, { at: T + 2 * MIN, word: null }]);
    } else {
      expect(stored).toBeNull();                                                         // a coordinator-side word is in no column
      expect(history(s, 1)).toEqual([{ at: T, word: null }]);                            // and in no history row
      expect(Object.values(episode(s, 1)).filter((v) => v === word)).toEqual([]);
    }
  });

  it('a pass that reads busy and cap-full together stores cap-full; one that reads limit alone stores null and adds no row', () => {
    const s = store();
    opened(s);
    pass(s, T + MIN, ['busy', 'cap-full']);
    expect(episode(s, 1).stepWord).toBe('cap-full');
    pass(s, T + 2 * MIN, ['limit']);
    expect(episode(s, 1).stepWord).toBeNull();
    pass(s, T + 3 * MIN, ['limit']);
    expect(history(s, 1)).toEqual([{ at: T, word: null }, { at: T + MIN, word: 'cap-full' }, { at: T + 2 * MIN, word: null }]);
  });

  it('the history: an open writes one row; null, moving, moving, null write two more, at the changes; stepWord follows the newest row', () => {
    const s = store();
    opened(s);
    expect(history(s, 1)).toEqual([{ at: T, word: null }]);
    pass(s, T + MIN, []);
    expect(history(s, 1)).toHaveLength(1);
    pass(s, T + 2 * MIN, ['moving']);
    pass(s, T + 3 * MIN, ['moving']);
    expect(history(s, 1)).toEqual([{ at: T, word: null }, { at: T + 2 * MIN, word: 'moving' }]);
    expect(episode(s, 1).stepWord).toBe('moving');
    pass(s, T + 4 * MIN, []);
    expect(history(s, 1)).toEqual([{ at: T, word: null }, { at: T + 2 * MIN, word: 'moving' }, { at: T + 4 * MIN, word: null }]);
    expect(episode(s, 1).stepWord).toBeNull();
  });

  it('the change check reads the stored stepWord, not the history: a stored word that differs from the pass writes a row even where the history agrees', () => {
    const s = store();
    opened(s);
    pass(s, T + MIN, ['moving']);
    s.db.prepare('UPDATE coord_unattended_episodes SET stepWord = NULL WHERE ticketId = 1').run();
    pass(s, T + 2 * MIN, ['moving']);
    expect(history(s, 1).map((h) => h.at)).toEqual([T, T + MIN, T + 2 * MIN]);
  });
});

describe('stepWordsAt: the word in force at a time, for the episodes open then', () => {
  const seed = (s: CoordStore): void => {
    s.openUnattended(openStep(1));
    s.openUnattended(openStep(2, { program: 'prog-b' }));
    const step = (word: StepSuspension | null): EpisodeStep => keepStep(1, { stepWord: word });
    judge(s, T + MIN, read(), [step(null)]);
    judge(s, T + 2 * MIN, read(), [step('moving')]);
    judge(s, T + 3 * MIN, read(), [step('moving')]);
    judge(s, T + 4 * MIN, read(), [step(null)]);
  };

  it('answers the word in force at the asked time, decides nothing, and names the programmes asked for only', () => {
    const s = store();
    seed(s);
    const at = (t: number, programs: readonly string[] = [P]): unknown => s.stepWordsAt(programs, t);
    expect(at(T + 3 * MIN)).toEqual([{ program: P, ticketId: 1, stepWord: 'moving' }]);       // between the second and fourth passes
    expect(at(T + 2 * MIN)).toEqual([{ program: P, ticketId: 1, stepWord: 'moving' }]);       // at the change: at or before
    expect(at(T + MIN)).toEqual([{ program: P, ticketId: 1, stepWord: null }]);               // before the second
    expect(at(T + 4 * MIN)).toEqual([{ program: P, ticketId: 1, stepWord: null }]);
    expect(at(T + 3 * MIN, [P, 'prog-b'])).toEqual([{ program: P, ticketId: 1, stepWord: 'moving' }, { program: 'prog-b', ticketId: 2, stepWord: null }]);
    expect(at(T + 3 * MIN, ['prog-b'])).toEqual([{ program: 'prog-b', ticketId: 2, stepWord: null }]);
    expect(at(T + 3 * MIN, [])).toEqual([]);
    expect(at(T + 3 * MIN, ['prog-absent'])).toEqual([]);
  });

  it('answers nothing for an episode that had ended, or had not yet opened, at the asked time', () => {
    const s = store();
    seed(s);
    s.endUnattended(keyOf(1), 'progress:run-opened', T + 5 * MIN);
    s.openUnattended(openStep(3, { startedAt: T + 10 * MIN }));
    const ids = (t: number): number[] => s.stepWordsAt([P], t).map((r) => r.ticketId);
    expect(ids(T + 4 * MIN)).toEqual([1]);
    expect(ids(T + 5 * MIN)).toEqual([]);             // ended at the asked time: not open then
    expect(ids(T + 9 * MIN)).toEqual([]);
    expect(ids(T + 10 * MIN)).toEqual([3]);           // an episode opened at the asked time is answered
    expect(ids(T - MIN)).toEqual([]);                 // before any episode opened
    // A past time reads the history, never the stored current word.
    s.openUnattended(openStep(4, { startedAt: T + 20 * MIN }));
    judge(s, T + 21 * MIN, read(), [keepStep(4, { key: keyOf(4, T + 20 * MIN), stepWord: 'cap-full' })]);
    expect(s.stepWordsAt([P], T + 20 * MIN).find((r) => r.ticketId === 4)!.stepWord).toBeNull();
    expect(s.stepWordsAt([P], T + 21 * MIN).find((r) => r.ticketId === 4)!.stepWord).toBe('cap-full');
  });
});
