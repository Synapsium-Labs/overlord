// The unattended-step lane's record (coordinator unattended work design 2026-12-12 §6.4 to §6.6; plan
// `2026-12-12-coordinator-unattended-work.md` Task U1-5): `coord_unattended_episodes` (Table 9, one row an episode),
// `coord_unattended_programmes` (Table 9b, one row a subject programme) and `coord_unattended_step_words` (Table 9c, the history of
// an episode's step-side word), since M2-3 `coord_start_scopes` (spec §13, the start scope record) and since A1-1
// `coord_unattended_resumption` (spec §13, one row a start, a turn end or a gap). This file is the ONE writer of all five and the reader
// of the facts the lane, the floor, the count-readers and the wake ask of them; nothing else names the tables
// (`single-definition/writers-map.test.ts`).
//
// Ring L3, context C5 (Coordination). Declared here, as `planStore.ts` does (D-9148): its only `node:sqlite` import is a type,
// so `rings/ring.ts` would read its facts alone as L1 and an L1 file that loaded a value from it would pass the outward-edge
// guard unseen. In `runTipStore.ts`'s idiom: every function takes the store's `DatabaseSync` and is synchronous. It decides
// nothing: the words and the numbers it writes are the decider's (`unattended.ts`: `episodeSteps`, `Readiness`, `DueRung`), and
// each writer here applies one of its answers. A function that opens its own transaction says so; `markUnattendedRungs` opens its
// own, one per digest (U1-7: the lane marks the rungs of one digest together and holds no database handle, `single-definition/
// core-vocab.test.ts`), and `DatabaseSync` transactions do not nest, so no caller opens one around it. A Live digest
// (U5-2) goes through `mailUnattendedDigest`, which queues the digest's mail inside that same transaction.
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './tx.js';
import { queueRunlessNoticeTx } from './rundefsTx.js';
import type { WatcherCoordPort } from './ports.js';
import { RESUMPTION_KINDS, UNMEASURED_START_REASONS, type ResumptionKind, type StepSuspension, type UnattendedEnd } from '../../../shared/unattended.js';
import type { DueRung, EpisodeKey, EpisodeRow, EpisodeStep, Readiness, StartKey, UnattendedContext } from './unattended.js';
import { START_KINDS, isStartKind, startKeyOf, type MoveScope, type StartKind } from './moveScope.js';

/** The word a pass over a plan with no current phase and a candidate left writes as the programme's `lastReading`, which is the
 *  start's unmeasured reason of the same name (one spelling, `shared/unattended.ts`). */
const NO_CURRENT_PHASE = UNMEASURED_START_REASONS[0];
/** Table 9b's `lastReading`: the last judged pass's reading of the programme (the count-only pass writes `unmeasured`). */
export type UnattendedReading = 'read' | 'held' | 'unmeasured' | typeof NO_CURRENT_PHASE;

/** What the lane hands the writer for one judged pass of one programme (spec §6.4's "each judged pass"): the pass's time, the
 *  programme's reading, what `episodeSteps` decided for the programme's episodes, and whether the pass suspended an episode
 *  `cap-full` under a `full` cap fact with `freedSlot` set (spec §3.6's counted known limit; the lane decides it). */
export type UnattendedPass = {
  readonly now: number; readonly readiness: Readiness; readonly steps: readonly EpisodeStep[]; readonly capFullFreedSlot: boolean;
};
/** One row of `coord_unattended_programmes` (Table 9b). `lastJudgedAt` is null until a judged pass (the count-only pass never stamps).
 *  `watchDisabledAt` (A1, review 6326 F1): the newest time the generations pass saw the stall watch disabled while the programme was
 *  bound (`noteWatchDisabled`), null when it never did; the gap row reads it for its word (`unattended.ts#gapRowOf`). */
export type UnattendedProgrammeRow = {
  program: string; lastJudgedAt: number | null; unmeasured: number; lastUnmeasuredWhy: string | null; skippedEmpty: number;
  unsequenced: number; unsequencedActiveEpic: number; failedRetry: number; lastReading: UnattendedReading | null; capFullFreedSlot: number;
  watchDisabledAt: number | null;
};
/** One answer of `stepWordsAt`: an episode open at the asked time and the step-side word in force then. */
export type StepWordAt = { program: string; ticketId: number; stepWord: StepSuspension | null };
/** What `markUnattendedRungs` did, per due rung: `changed` is false for a rung already marked (or an episode not open). */
export type RungMarks = { changed: boolean; marks: { key: EpisodeKey; rung: 1 | 2 | 3; changed: boolean }[] };
/** The decider's open step, which `openUnattended` takes as it stands. */
export type OpenStep = Extract<EpisodeStep, { kind: 'open' }>;
export type { DueRung, EpisodeKey, EpisodeRow, StartKey } from './unattended.js';
export type { UnattendedEnd } from '../../../shared/unattended.js';
type KeepStep = Extract<EpisodeStep, { kind: 'keep' }>;

interface EpisodeSql {
  program: string; ticketId: number; ticketKey: string; source: string; coordinator: string; startedAt: number; endedAt: number | null;
  endedBy: string | null; r1At: number | null; r2At: number | null; r3At: number | null; viaCeiling: number; r1Mail: string | null;
  delivery: string | null; parkedRuns: number; contextAtR1: string | null; suspendedMs: number; blockSuspendedMs: number;
  stepWord: string | null; lastBlockedAt: number | null; rungsInLongTurn: number;
}
const rowOf = (r: EpisodeSql): EpisodeRow => ({
  program: r.program, ticketId: r.ticketId, ticketKey: r.ticketKey, source: r.source, coordinator: r.coordinator, startedAt: r.startedAt,
  endedAt: r.endedAt, endedBy: r.endedBy as UnattendedEnd | null, r1At: r.r1At, r2At: r.r2At, r3At: r.r3At, viaCeiling: r.viaCeiling === 1,
  r1Mail: r.r1Mail, delivery: r.delivery as EpisodeRow['delivery'], parkedRuns: r.parkedRuns,
  contextAtR1: r.contextAtR1 === null ? null : (JSON.parse(r.contextAtR1) as EpisodeRow['contextAtR1']),
  suspendedMs: r.suspendedMs, blockSuspendedMs: r.blockSuspendedMs, stepWord: r.stepWord as StepSuspension | null,
  lastBlockedAt: r.lastBlockedAt, rungsInLongTurn: r.rungsInLongTurn,
});

// ── the episode ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The episode's first row and its first history row, in the caller's transaction. Idempotent on the key: `ON CONFLICT DO
 *  NOTHING` skips only the unique key (an `OR IGNORE` would skip a NOT NULL refusal too, and hide a bad step). */
function openInTx(db: DatabaseSync, s: OpenStep): boolean {
  const made = db.prepare(
    `INSERT INTO coord_unattended_episodes (program, ticketId, startedAt, ticketKey, source, coordinator, parkedRuns, stepWord)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (program, ticketId, startedAt) DO NOTHING`,
  ).run(s.program, s.ticketId, s.startedAt, s.ticketKey, s.source, s.coordinator, s.parkedRuns, s.stepWord);
  if (made.changes === 0) return false;
  noteStepWord(db, { program: s.program, ticketId: s.ticketId, startedAt: s.startedAt }, s.startedAt, s.stepWord);
  return true;
}
/** One history row: the word in force from `at` on. Replace, so a second write at one instant keeps the later word. */
function noteStepWord(db: DatabaseSync, k: EpisodeKey, at: number, word: StepSuspension | null): void {
  db.prepare('INSERT OR REPLACE INTO coord_unattended_step_words (program, ticketId, startedAt, at, word) VALUES (?, ?, ?, ?, ?)')
    .run(k.program, k.ticketId, k.startedAt, at, word);
}
function endInTx(db: DatabaseSync, k: EpisodeKey, endedBy: UnattendedEnd, now: number): boolean {
  return db.prepare('UPDATE coord_unattended_episodes SET endedAt = ?, endedBy = ? WHERE program = ? AND ticketId = ? AND startedAt = ? AND endedAt IS NULL')
    .run(now, endedBy, k.program, k.ticketId, k.startedAt).changes > 0;
}
/** A kept episode's pass: its suspended time as the decider computed it, `lastBlockedAt` when a blocking suspension still suspends
 *  it (a null leaves the stamp where it was), and the step-side word with its history row only when the STORED word differs. */
function keepInTx(db: DatabaseSync, s: KeepStep, now: number): void {
  const k = s.key;
  const cur = db.prepare('SELECT stepWord, endedAt FROM coord_unattended_episodes WHERE program = ? AND ticketId = ? AND startedAt = ?')
    .get(k.program, k.ticketId, k.startedAt) as { stepWord: string | null; endedAt: number | null } | undefined;
  if (cur === undefined || cur.endedAt !== null) return;
  db.prepare(
    `UPDATE coord_unattended_episodes SET suspendedMs = suspendedMs + ?, blockSuspendedMs = blockSuspendedMs + ?,
       lastBlockedAt = COALESCE(?, lastBlockedAt) WHERE program = ? AND ticketId = ? AND startedAt = ?`,
  ).run(s.suspendedAddMs, s.blockSuspendedAddMs, s.lastBlockedAt, k.program, k.ticketId, k.startedAt);
  if (cur.stepWord === s.stepWord) return;
  db.prepare('UPDATE coord_unattended_episodes SET stepWord = ? WHERE program = ? AND ticketId = ? AND startedAt = ?').run(s.stepWord, k.program, k.ticketId, k.startedAt);
  noteStepWord(db, k, now, s.stepWord);
}

/** Opens an episode (its own transaction); false when the key already stands. */
export function openUnattended(db: DatabaseSync, step: OpenStep): boolean { return tx(db, () => openInTx(db, step)); }
/** Ends an episode that is open (its own transaction); false when it is not. `now` is the pass's time. */
export function endUnattended(db: DatabaseSync, key: EpisodeKey, endedBy: UnattendedEnd, now: number): boolean {
  return tx(db, () => endInTx(db, key, endedBy, now));
}

// ── the programme's pass ───────────────────────────────────────────────────────────────────────────────────────────────

/** An unmeasured reading on the programme's row, in the caller's transaction: `unmeasured` plus one, the reason and `lastReading`.
 *  `stamp` is the judged pass's time, or null for the count-only pass, which leaves `lastJudgedAt` as it stands (a first sight of
 *  the programme then makes its row with none). The one place `unmeasured` is written. */
function noteUnmeasured(db: DatabaseSync, program: string, stamp: number | null, why: string, freed: number): void {
  db.prepare(
    `INSERT INTO coord_unattended_programmes (program, lastJudgedAt, unmeasured, lastUnmeasuredWhy, lastReading, capFullFreedSlot)
     VALUES (?, ?, 1, ?, 'unmeasured', ?) ON CONFLICT (program) DO UPDATE SET lastJudgedAt = COALESCE(excluded.lastJudgedAt, lastJudgedAt),
       unmeasured = unmeasured + 1, lastUnmeasuredWhy = excluded.lastUnmeasuredWhy, lastReading = excluded.lastReading,
       capFullFreedSlot = capFullFreedSlot + excluded.capFullFreedSlot`,
  ).run(program, stamp, why, freed);
}

/** Table 9b's `lastReading` for a `read` reading: `no-current-phase` only for a plan with no current phase while a candidate is
 *  left (`unsequenced` above 0); a plan with no current phase and no candidate left has no work and reads `read` (spec §3.2). */
const readingOf = (r: Extract<Readiness, { kind: 'read' }>): UnattendedReading =>
  !r.hasCurrentPhase && r.counts.unsequenced > 0 ? NO_CURRENT_PHASE : 'read';

/** One judged pass of one programme, ONE transaction (spec §6.4's "each judged pass"): the programme row (its stamp, its reading
 *  and, on a `read`, its counts; `unmeasured` plus one and the reason on an unmeasured reading; `capFullFreedSlot` plus one when the
 *  pass says so), then the decider's step for each episode: an end writes `endedAt` and `endedBy`, an open its row and first
 *  history row, a keep its suspended time, its `lastBlockedAt` and, when the stored step word changed, the word and a history row. */
export function judgeUnattendedProgramme(db: DatabaseSync, program: string, pass: UnattendedPass): void {
  const { now, readiness: r } = pass;
  const freed = pass.capFullFreedSlot ? 1 : 0;
  tx(db, () => {
    if (r.kind === 'read') {
      db.prepare(
        `INSERT INTO coord_unattended_programmes (program, lastJudgedAt, skippedEmpty, unsequenced, unsequencedActiveEpic, failedRetry, lastReading, capFullFreedSlot)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (program) DO UPDATE SET lastJudgedAt = excluded.lastJudgedAt, skippedEmpty = excluded.skippedEmpty,
           unsequenced = excluded.unsequenced, unsequencedActiveEpic = excluded.unsequencedActiveEpic, failedRetry = excluded.failedRetry,
           lastReading = excluded.lastReading, capFullFreedSlot = capFullFreedSlot + excluded.capFullFreedSlot`,
      ).run(program, now, r.counts.skippedEmpty, r.counts.unsequenced, r.counts.unsequencedActiveEpic, r.counts.failedRetry, readingOf(r), freed);
    } else if (r.kind === 'held') {
      db.prepare(
        `INSERT INTO coord_unattended_programmes (program, lastJudgedAt, lastReading, capFullFreedSlot) VALUES (?, ?, 'held', ?)
         ON CONFLICT (program) DO UPDATE SET lastJudgedAt = excluded.lastJudgedAt, lastReading = excluded.lastReading,
           capFullFreedSlot = capFullFreedSlot + excluded.capFullFreedSlot`,
      ).run(program, now, freed);
    } else noteUnmeasured(db, program, now, r.why, freed);
    for (const s of pass.steps) {
      if (s.kind === 'end') endInTx(db, s.key, s.endedBy, now);
      else if (s.kind === 'keep') keepInTx(db, s, now);
      else openInTx(db, s);
    }
  });
}
/** The count-only pass (spec §6.1): `unmeasured` plus one, the reason and `lastReading = 'unmeasured'`, and NO `lastJudgedAt`, so
 *  the next judged pass is a gap. A programme seen for the first time gets its row with no stamp. */
export function countUnmeasured(db: DatabaseSync, program: string, why: string): void {
  noteUnmeasured(db, program, null, why, 0);
}

// ── the rungs ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Each rung's own columns: the mark's `rNAt` is the once-only guard (spec §6.5). */
const RUNG_SQL = {
  1: 'r1At', 2: 'r2At', 3: 'r3At',
} as const;

/** Marks the due rungs of one digest, in ONE transaction of its own (no caller opens one): per due episode a compare-and-set on its own `rNAt` (null, and
 *  the episode open), writing `delivery`, `viaCeiling` (sticky) and, when that `DueRung`'s own `longTurn` is set, one more
 *  `rungsInLongTurn`; at r1 also `r1Mail`, the digest's key, and that `DueRung`'s own `contextAtR1`. Every per-programme reading
 *  is read from the episode's own `DueRung`, never one for the whole call (spec §6.4, C19's variant). `at` is the mark's time.
 *  `inTx` (U5-2) runs after the marks, inside the same transaction, so a write it makes commits or rolls back with them. */
export function markUnattendedRungs(
  db: DatabaseSync, due: readonly DueRung[], at: number, delivery: 'shadow' | 'live', mailKey: string, inTx?: (marks: RungMarks) => void,
): RungMarks {
  return tx(db, () => {
    const marks: RungMarks['marks'] = [];
    for (const d of due) {
      const col = RUNG_SQL[d.rung];
      const r1 = d.rung === 1;
      const done = db.prepare(
        `UPDATE coord_unattended_episodes SET ${col} = ?, delivery = ?, viaCeiling = max(viaCeiling, ?), rungsInLongTurn = rungsInLongTurn + ?,
           r1Mail = CASE WHEN ? THEN ? ELSE r1Mail END, contextAtR1 = CASE WHEN ? THEN ? ELSE contextAtR1 END
         WHERE program = ? AND ticketId = ? AND startedAt = ? AND ${col} IS NULL AND endedAt IS NULL`,
      ).run(at, delivery, d.viaCeiling ? 1 : 0, d.longTurn ? 1 : 0, r1 ? 1 : 0, mailKey, r1 ? 1 : 0, contextText(d.contextAtR1),
        d.key.program, d.key.ticketId, d.key.startedAt);
      marks.push({ key: d.key, rung: d.rung, changed: done.changes > 0 });
    }
    const out: RungMarks = { changed: marks.some((m) => m.changed), marks };
    inTx?.(out);
    return out;
  });
}

/** The members the Live digest reaches: the handle, and `queueRunlessNoticeTx`'s four. */
export type UnattendedMailCoord = Pick<WatcherCoordPort, 'db' | 'hasMailWithSubject' | 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>;

/** The Live digest (spec §6.3, U5-2): the digest's rungs marked `live` and, when a mark changed, its one system mail queued by
 *  `queueRunlessNoticeTx` (from `operator`, run-less, subject deduplicated across every delivery state), in ONE transaction, so
 *  the marks and the mail commit together or neither does. `mail.subject` is the digest's key, which is also `r1Mail`. */
export function mailUnattendedDigest(
  coord: UnattendedMailCoord, due: readonly DueRung[], at: number, mail: { toId: string; subject: string; body: string },
): RungMarks & { queued: boolean } {
  let queued = false;
  const marks = markUnattendedRungs(coord.db, due, at, 'live', mail.subject, (m) => {
    if (m.changed) queued = queueRunlessNoticeTx(coord, { toId: mail.toId, kind: 'status', subject: mail.subject, body: mail.body }).queued;
  });
  return { ...marks, queued };
}
const contextText = (c: UnattendedContext | null): string | null => (c === null ? null : JSON.stringify({ ...c, carryAfter: null }));

/** The after-r1 write (spec §6.4): whether a carry followed r1, written once, where r1 stored a context. */
export function noteCarryAfter(db: DatabaseSync, key: EpisodeKey, carried: boolean): boolean {
  const row = db.prepare('SELECT contextAtR1 FROM coord_unattended_episodes WHERE program = ? AND ticketId = ? AND startedAt = ?')
    .get(key.program, key.ticketId, key.startedAt) as { contextAtR1: string | null } | undefined;
  if (row === undefined || row.contextAtR1 === null) return false;
  const context = JSON.parse(row.contextAtR1) as { carryAfter: boolean | null };
  if (context.carryAfter !== null) return false;
  return db.prepare('UPDATE coord_unattended_episodes SET contextAtR1 = ? WHERE program = ? AND ticketId = ? AND startedAt = ? AND contextAtR1 = ?')
    .run(JSON.stringify({ ...context, carryAfter: carried }), key.program, key.ticketId, key.startedAt, row.contextAtR1).changes > 0;
}

// ── reads ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The programme's open episodes, oldest first. */
export function openUnattendedOf(db: DatabaseSync, program: string): EpisodeRow[] {
  return (db.prepare('SELECT * FROM coord_unattended_episodes WHERE program = ? AND endedAt IS NULL ORDER BY startedAt, ticketId')
    .all(program) as unknown as EpisodeSql[]).map(rowOf);
}
/** The programmes holding an open episode (the second half of the lane's subjects, spec §3.6), in name order. */
export function openUnattendedPrograms(db: DatabaseSync): string[] {
  return (db.prepare('SELECT DISTINCT program FROM coord_unattended_episodes WHERE endedAt IS NULL ORDER BY program').all() as { program: string }[])
    .map((r) => r.program);
}
/** The programme's row (Table 9b), or null when the lane has never counted it. */
export function unattendedProgrammeOf(db: DatabaseSync, program: string): UnattendedProgrammeRow | null {
  const r = db.prepare('SELECT * FROM coord_unattended_programmes WHERE program = ?').get(program) as unknown as UnattendedProgrammeRow | undefined;
  return r ?? null;
}
/** The floor's reader (spec §6.6): the number of DISTINCT `r1Mail` digest keys among the shadow r1 rungs, always (one digest
 *  covering seven episodes is one), and as separate facts the programmes and the calendar days (UTC) those rungs span. It never
 *  folds a short span into the count. */
export function unattendedFloorRecord(db: DatabaseSync): { digests: number; programmes: number; days: number } {
  return db.prepare(
    `SELECT COUNT(DISTINCT r1Mail) AS digests, COUNT(DISTINCT program) AS programmes, COUNT(DISTINCT date(r1At / 1000, 'unixepoch')) AS days
     FROM coord_unattended_episodes WHERE r1Mail IS NOT NULL AND r1At IS NOT NULL AND delivery = 'shadow'`,
  ).get() as { digests: number; programmes: number; days: number };
}
/** The step-side word in force at `at`, for each episode of the named programmes open then (`startedAt` at or before `at`,
 *  `endedAt` null or after it): the history's newest row at or before `at` (a current read passes `now`). It answers words and
 *  decides nothing; every count goes through `unattended.ts#openUnsuspendedCountOf`. No coordinator-side word is stored. */
export function stepWordsAt(db: DatabaseSync, programs: readonly string[], at: number): StepWordAt[] {
  if (programs.length === 0) return [];
  const marks = programs.map(() => '?').join(', ');
  const rows = db.prepare(
    `SELECT e.program AS program, e.ticketId AS ticketId,
       (SELECT w.word FROM coord_unattended_step_words w WHERE w.program = e.program AND w.ticketId = e.ticketId AND w.startedAt = e.startedAt
          AND w.at <= ? ORDER BY w.at DESC LIMIT 1) AS stepWord
     FROM coord_unattended_episodes e WHERE e.program IN (${marks}) AND e.startedAt <= ? AND (e.endedAt IS NULL OR e.endedAt > ?)
     ORDER BY e.program, e.startedAt, e.ticketId`,
  ).all(at, ...programs, at, at) as unknown as { program: string; ticketId: number; stepWord: string | null }[];
  return rows.map((r) => ({ program: r.program, ticketId: r.ticketId, stepWord: r.stepWord as StepSuspension | null }));
}

/** The oldest time the programme's step-side history holds: the earliest episode start or stored step word of the programme (the two
 *  tables `stepWordsAt` reads), or null when it holds none. It answers a time and decides nothing; `unattended.ts#turnEndCounts`
 *  reads it to tell a turn that began before the lane recorded anything from one the history covers. */
export function stepHistoryBeganAt(db: DatabaseSync, program: string): number | null {
  const row = db.prepare(
    `SELECT MIN(t) AS t FROM (SELECT startedAt AS t FROM coord_unattended_episodes WHERE program = ?
       UNION ALL SELECT at AS t FROM coord_unattended_step_words WHERE program = ?)`,
  ).get(program, program) as { t: number | null };
  return row.t;
}

// ── the start scope record (plan M2-3, spec §13) ─────────────────────────────────────────────────────────────────────────

/** One row of `coord_start_scopes`: the steps one start of a coordinator in one bound programme begins with, keyed by
 *  `moveScope.ts#startKeyOf`'s pair. `readyRead` names the ready list's unread word when only the episode half was stored;
 *  `scopeReadAt` is when the ready half was read (a compaction row's is the pass's time, later than its line). */
export interface StartScopeRow {
  readonly session: string; readonly program: string; readonly startKind: StartKind; readonly at: number;
  readonly scope: MoveScope; readonly readyRead: string | null; readonly scopeReadAt: number;
}
/** The one writer: idempotent on the key, so a second write of the same start keeps the first row. Answers whether it wrote. */
export function noteStartScope(db: DatabaseSync, r: StartScopeRow): boolean {
  return db.prepare('INSERT OR IGNORE INTO coord_start_scopes (session, program, startKind, at, tickets, noCurrentPhase, readyRead, scopeReadAt) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(r.session, r.program, r.startKind, r.at, JSON.stringify(r.scope.tickets),
    r.scope.noCurrentPhase ? 1 : 0, r.readyRead, r.scopeReadAt).changes === 1;
}
/** The stored scope of one start, or null when none was stored (a start with no stored row counts no move). A row that does
 *  not read throws, as every reader here does on a malformed row: the caller's catch counts it. */
export function startScopeOf(db: DatabaseSync, session: string, program: string, startKind: StartKind, at: number): StartScopeRow | null {
  const r = db.prepare('SELECT * FROM coord_start_scopes WHERE session = ? AND program = ? AND startKind = ? AND at = ?')
    .get(session, program, startKind, at) as { tickets: string; noCurrentPhase: number; readyRead: string | null; scopeReadAt: number } | undefined;
  if (r === undefined) return null;
  const tickets: unknown = JSON.parse(r.tickets);
  if (!Array.isArray(tickets) || !tickets.every((t) => Number.isSafeInteger(t))) throw new Error(`coord_start_scopes ${session}/${program}/${startKind}/${at}: tickets unreadable`);
  return { session, program, startKind, at, scope: { tickets: tickets as number[], noCurrentPhase: r.noCurrentPhase === 1 }, readyRead: r.readyRead, scopeReadAt: r.scopeReadAt };
}
/** The compaction cursor: the time of the session's newest compaction row in the record, or null when it has none. */
export function newestCompactionScopeAt(db: DatabaseSync, session: string): number | null {
  const r = db.prepare("SELECT MAX(at) AS at FROM coord_start_scopes WHERE session = ? AND startKind = 'compaction'").get(session) as { at: number | null };
  return r.at;
}

// ── the resumption record (plan A1-1, spec §13): `coord_unattended_resumption` ─────────────────────────────────────────────

const [START, TURN_END, GAP] = RESUMPTION_KINDS;
/** The start kinds of the record, each read off the one builder's answer, never respelled here. */
const COMPACTION_KIND = startKeyOf({ by: 'compaction', lineAt: 0 }).startKind;
/** A gap row's `startKind` (its NOT NULL column holds some kind): the turn kind, the one a turn end carries. */
const GAP_START_KIND = startKeyOf({ by: 'turn', turnAt: 0 }).startKind;
/** R2's fallback scope is the newest row of a `turn` or a mint's kind: every start kind but a compaction's (a compaction opens no
 *  turn, ruling P2), derived from the map `moveScope.ts` keeps, so a new mint kind joins by itself. */
const TURN_FALLBACK_KINDS: readonly StartKind[] = START_KINDS.filter((k) => k !== COMPACTION_KIND);

/** One row of the record, typed. A start's `readyCount` is null on a bound-only row (which always carries a word); a turn end's
 *  `at` is its turn's start and its `untilAt` the line's stop; `counted` is a turn end's alone; a gap's `at` is the programme's
 *  previous judgement and its `untilAt` the pass that found the gap (its `startKind` is the turn kind, which the column needs and
 *  nothing reads); `settledAt` is a start's alone: the pass that found its span over with no move. */
export interface ResumptionRow {
  readonly id: number; readonly session: string; readonly program: string; readonly kind: ResumptionKind; readonly startKind: StartKind;
  readonly at: number; readonly untilAt: number | null; readonly readyCount: number | null; readonly firstMoveAt: number | null;
  readonly unmeasuredWhy: string | null; readonly counted: boolean | null; readonly settledAt: number | null;
}
interface ResumptionSql {
  id: number; session: string; program: string; kind: string; startKind: string; at: number; untilAt: number | null; readyCount: number | null;
  firstMoveAt: number | null; unmeasuredWhy: string | null; counted: number | null; settledAt: number | null;
}
function resumptionRowOf(r: ResumptionSql): ResumptionRow {
  if (!isStartKind(r.startKind) || !(RESUMPTION_KINDS as readonly string[]).includes(r.kind)) {
    throw new Error(`coord_unattended_resumption ${r.session}/${r.program}/${r.kind}/${r.startKind}/${r.at}: kind unreadable`);
  }
  return {
    id: r.id, session: r.session, program: r.program, kind: r.kind as ResumptionKind, startKind: r.startKind, at: r.at, untilAt: r.untilAt,
    readyCount: r.readyCount, firstMoveAt: r.firstMoveAt, unmeasuredWhy: r.unmeasuredWhy, counted: r.counted === null ? null : r.counted === 1,
    settledAt: r.settledAt,
  };
}

/** What `openResumption` takes: one start of one coordinator in one bound programme. `key` is `startKeyOf`'s answer (the one
 *  builder; this file never builds the pair). `readyCount` is null on a bound-only row, which carries `unmeasuredWhy`. */
export interface OpenResumption {
  readonly session: string; readonly program: string; readonly key: StartKey; readonly readyCount: number | null; readonly unmeasuredWhy: string | null;
}

/** Lowers the bound of every EARLIER start row of the session (by `at`, never by insertion) whose `untilAt` is null or later than
 *  `at` to `at`, and clears a `firstMoveAt` that falls at or past the new bound, so the lane fills it again inside its new span.
 *  Every programme's rows of the session are bounded: a span ends at the session's next start. Inside `openResumption`'s
 *  transaction. */
function boundEarlierRows(db: DatabaseSync, session: string, at: number): void {
  db.prepare(
    `UPDATE coord_unattended_resumption SET untilAt = ?, firstMoveAt = CASE WHEN firstMoveAt >= ? THEN NULL ELSE firstMoveAt END
     WHERE session = ? AND kind = ? AND at < ? AND (untilAt IS NULL OR untilAt > ?)`,
  ).run(at, at, session, START, at, at);
}
/** One start row, idempotent on its key (a second write of the same start keeps the first and writes nothing; `ON CONFLICT DO
 *  NOTHING` skips a uniqueness conflict only, never a NOT NULL refusal). In ONE transaction of its own (no caller opens one) it
 *  keeps the bounds true whatever the order of recording: the new row's `untilAt` is the smallest later `at` among the session's
 *  start rows (null when none), and `boundEarlierRows` lowers the earlier ones. Bound-only rows take part. Answers whether it wrote.
 *  A row with no count and no word is refused (throws, before any write): a bound-only row always carries its word, and this one
 *  writer holds that invariant, so `unattended.ts#resumptionVerdictOf` can rely on it. */
export function openResumption(db: DatabaseSync, r: OpenResumption): boolean {
  if (r.readyCount === null && r.unmeasuredWhy === null) {
    throw new Error(`coord_unattended_resumption: ${r.session}/${r.program}/${r.key.startKind}/${r.key.at} has no count and no word`);
  }
  return tx(db, () => {
    const made = db.prepare(
      `INSERT INTO coord_unattended_resumption (session, program, kind, startKind, at, untilAt, readyCount, unmeasuredWhy)
       VALUES (?, ?, ?, ?, ?, (SELECT MIN(at) FROM coord_unattended_resumption WHERE session = ? AND kind = ? AND at > ?), ?, ?)
       ON CONFLICT DO NOTHING`,
    ).run(r.session, r.program, START, r.key.startKind, r.key.at, r.session, START, r.key.at, r.readyCount, r.unmeasuredWhy);
    if (made.changes === 0) return false;
    boundEarlierRows(db, r.session, r.key.at);
    return true;
  });
}
/** The first move's time: a compare-and-set from null, refused when `at` is not before the row's `untilAt` (null reads no bound)
 *  and when the row carries a word. Answers whether it wrote. */
export function noteFirstMove(db: DatabaseSync, id: number, at: number): boolean {
  return db.prepare(
    `UPDATE coord_unattended_resumption SET firstMoveAt = ?
     WHERE id = ? AND kind = ? AND firstMoveAt IS NULL AND unmeasuredWhy IS NULL AND (untilAt IS NULL OR ? < untilAt)`,
  ).run(at, id, START, at).changes > 0;
}
/** A span found blind after its start: a compare-and-set of the word from null. Answers whether it wrote. */
export function noteResumptionUnmeasured(db: DatabaseSync, id: number, why: string): boolean {
  return db.prepare('UPDATE coord_unattended_resumption SET unmeasuredWhy = ? WHERE id = ? AND kind = ? AND unmeasuredWhy IS NULL')
    .run(why, id, START).changes > 0;
}
/** What `noteTurnEnd` takes: one turn end, keyed on its turn's start (`key` is `startKeyOf({ by: 'turn', turnAt })`'s answer, so a
 *  second Stop on the same `turnAt` is the same row), `stopAt` the ending line's. `counted` and `unmeasuredWhy` are
 *  `unattended.ts#turnEndRowOf`'s answer for `turnEndCounts`' word. A turn with no `turnAt`, or one inverted, writes no row: the
 *  caller does not call this for it. */
export interface TurnEndRow {
  readonly session: string; readonly program: string; readonly key: StartKey; readonly stopAt: number;
  readonly counted: boolean; readonly unmeasuredWhy: string | null;
}
/** One turn-end row, idempotent on (session, program, turnAt). Answers whether it wrote. */
export function noteTurnEnd(db: DatabaseSync, r: TurnEndRow): boolean {
  return db.prepare(
    `INSERT INTO coord_unattended_resumption (session, program, kind, startKind, at, untilAt, unmeasuredWhy, counted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  ).run(r.session, r.program, TURN_END, r.key.startKind, r.key.at, r.stopAt, r.unmeasuredWhy, r.counted ? 1 : 0).changes === 1;
}
/** What `noteGap` takes: a span of one programme the lane did not observe, `at` the programme's previous judgement and `untilAt`
 *  the pass that found the gap, `unmeasuredWhy` its word (`unattended.ts#gapRowOf` decides all three). `session` is the coordinator
 *  bound then. */
export interface GapRow { readonly session: string; readonly program: string; readonly at: number; readonly untilAt: number; readonly unmeasuredWhy: string }
/** One gap row, idempotent on (program, at): a second write of the same previous judgement keeps the first. A gap neither bounds
 *  nor is bounded by a start row (every start-row statement here filters `kind`). Answers whether it wrote. */
export function noteGap(db: DatabaseSync, r: GapRow): boolean {
  return db.prepare(
    `INSERT INTO coord_unattended_resumption (session, program, kind, startKind, at, untilAt, unmeasuredWhy) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT DO NOTHING`,
  ).run(r.session, r.program, GAP, GAP_START_KIND, r.at, r.untilAt, r.unmeasuredWhy).changes === 1;
}
/** The word of the earliest gap row of the programme that overlaps the turn `[from, to]`, or null when none does. Strictly: a gap
 *  that ends at the turn's start, or begins at its stop, left the turn observed. */
export function gapWordOver(db: DatabaseSync, program: string, from: number, to: number): string | null {
  const r = db.prepare(`SELECT unmeasuredWhy FROM coord_unattended_resumption WHERE program = ? AND kind = '${GAP}' AND at < ? AND untilAt > ?
    ORDER BY at LIMIT 1`).get(program, to, from) as { unmeasuredWhy: string } | undefined;
  return r === undefined ? null : r.unmeasuredWhy;
}
/** Review 6326 F1: the generations pass saw the stall watch disabled at `at` while `program` was bound. An UPDATE only: a programme
 *  with no row was never judged, and its first judged pass is no gap. Answers whether it wrote. */
export function noteWatchDisabled(db: DatabaseSync, program: string, at: number): boolean {
  return db.prepare('UPDATE coord_unattended_programmes SET watchDisabledAt = ? WHERE program = ?').run(at, program).changes > 0;
}
/** A start row whose span is over and found no move: a compare-and-set of `settledAt` from null, on a row with no first move.
 *  Answers whether it wrote. */
export function noteSettled(db: DatabaseSync, id: number, at: number): boolean {
  return db.prepare('UPDATE coord_unattended_resumption SET settledAt = ? WHERE id = ? AND kind = ? AND settledAt IS NULL AND firstMoveAt IS NULL')
    .run(at, id, START).changes > 0;
}
/** Is the turn-end row of this session, programme and turn start recorded? The lane asks before judging a standing line again. */
export function turnEndRecordedAt(db: DatabaseSync, session: string, program: string, at: number): boolean {
  return db.prepare(`SELECT 1 AS hit FROM coord_unattended_resumption WHERE session = ? AND program = ? AND kind = '${TURN_END}' AND at = ?`)
    .get(session, program, at) !== undefined;
}
/** R2's fallback scope key: the newest start scope row of the session and programme with `at` STRICTLY before `at` whose kind is
 *  `turn` or a mint's, or null. Strictly, so a turn's own row is never its fallback. */
export function turnScopeFallbackOf(db: DatabaseSync, session: string, program: string, at: number): StartKey | null {
  const kinds = TURN_FALLBACK_KINDS.map(() => '?').join(', ');
  const r = db.prepare(
    `SELECT startKind, at FROM coord_start_scopes WHERE session = ? AND program = ? AND at < ? AND startKind IN (${kinds})
     ORDER BY at DESC, rowid DESC LIMIT 1`,
  ).get(session, program, at, ...TURN_FALLBACK_KINDS) as { startKind: string; at: number } | undefined;
  if (r === undefined) return null;
  if (!isStartKind(r.startKind)) throw new Error(`coord_start_scopes ${session}/${program}/${r.startKind}/${r.at}: kind unreadable`);
  return { startKind: r.startKind, at: r.at };
}
const rowsOf = (rs: unknown): ResumptionRow[] => (rs as ResumptionSql[]).map(resumptionRowOf);
/** Every row of the session at or after `since`, oldest first (by `at`, then insertion): the reader U6 reports from. */
export function resumptionOf(db: DatabaseSync, session: string, since: number): ResumptionRow[] {
  return rowsOf(db.prepare('SELECT * FROM coord_unattended_resumption WHERE session = ? AND at >= ? ORDER BY at, id').all(session, since));
}
/** The session's start rows with no next start yet (no `untilAt`), oldest first: the rows an unreadable journal may hide an end of. */
export function openResumptionsOf(db: DatabaseSync, session: string): ResumptionRow[] {
  return rowsOf(db.prepare(`SELECT * FROM coord_unattended_resumption WHERE session = ? AND kind = '${START}' AND untilAt IS NULL ORDER BY at, id`).all(session));
}
/** The session's start rows in one programme the lane still has a move to look for: no first move, no word, not settled, a count of
 *  1 or more. (The hot reads here and below spell the kind as a literal, so SQLite can use the partial index that names it.) */
export function resumptionsToFill(db: DatabaseSync, session: string, program: string): ResumptionRow[] {
  return rowsOf(db.prepare(
    `SELECT * FROM coord_unattended_resumption WHERE session = ? AND program = ? AND kind = '${START}' AND firstMoveAt IS NULL
       AND unmeasuredWhy IS NULL AND settledAt IS NULL AND readyCount >= 1 ORDER BY at, id`,
  ).all(session, program));
}
/** The compaction cursor of the resumption rows (ruling P3): the newest `at` among the session's compaction start rows, or null. */
export function newestCompactionResumptionAt(db: DatabaseSync, session: string): number | null {
  const r = db.prepare(`SELECT MAX(at) AS at FROM coord_unattended_resumption WHERE session = ? AND kind = '${START}' AND startKind = ?`)
    .get(session, COMPACTION_KIND) as { at: number | null };
  return r.at;
}
