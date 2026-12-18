// The coordinator call record's SQL (D-8126, coordinator-autonomy-default plan Task A3-2, spec §8.2): `coordinator_calls`
// (migration 55). It sits beside `store.ts` in the same ring and context (Coordination), as `ledgersStore.ts` does: every
// function takes the store's `DatabaseSync` and is synchronous, and `CoordStore` keeps one-line delegates of the same names.
//
//
// Ring L3, context C5 (Coordination). Declared here, as `planStore.ts` does (D-9148): its only `node:sqlite` import is a type,
// so `rings/ring.ts` would read its facts alone as L1, and it now loads a value from `planActStore.ts` (L3), which an L1 file may not.
//
// One writer per column, and nothing else writes the table:
//   * `insertCall`        the only INSERT (every column but the four below, `ticketKey` included), and, for a block that
//                         names a ticket, the only writer of its `block-ticket` plan act (`planActStore.ts#notePlanActInTx`,
//                         inside the caller's transaction; `recordCallTx` is the transaction around it, joining the caller's
//                         when one is open);
//   * `markCallSeen`      the only writer of `seenAt`;
//   * `overturnCallTx`    the only writer of `overturnedAt` and `overturnNote`, inside `correctWithMail`'s transaction;
//   * `markBlockWoken`    the only writer of `wokenAt`, alone or inside `wakeBlockTx`'s transaction.
// The pure rules (`isLiveBlock`, `callIsForOperator`, `callClearedAt`, `blockExpiresAt`) are `coordCalls.ts`'s, and the
// operator's group is `callsFor.ts`'s.
import type { DatabaseSync } from 'node:sqlite';
import { CALL_CLASSES, type CallWake, type CoordCallClass } from '../../../shared/api.js';
import { tx } from './tx.js';
import { operatorCallRows } from './callsFor.js';
import { blockExpiresAt, isLiveBlock, parseWake, type CallRow, type NewCall } from './coordCalls.js';
import { notePlanActInTx } from './planActStore.js';

const CALL_COLS =
  'id, program, runId, madeBy, class, question, options, chosen, why, reversible, wakeOn, expiresAt, at, seenAt, ' +
  'overturnedAt, overturnNote, wokenAt, build, ticketKey';

/** The table's row before `options`, `reversible` and `wakeOn` are read back into their types. */
interface CallRowRaw {
  id: number; program: string; runId: number | null; madeBy: string; class: string; question: string | null;
  options: string | null; chosen: string; why: string; reversible: number; wakeOn: string | null; expiresAt: number | null;
  at: number; seenAt: number | null; overturnedAt: number | null; overturnNote: string | null; wokenAt: number | null;
  build: string | null; ticketKey: string | null;
}

/** `options` is written by `insertCall` alone, from a typed array, so a value that does not parse as one is a corrupt
 *  file and throws, naming the call, rather than reading as none. A `wakeOn` that no longer parses reads as null: absence
 *  permits (a block whose word is unreadable holds nothing). */
function callRowOf(r: CallRowRaw): CallRow {
  let options: string[] | null = null;
  if (r.options !== null) {
    const v: unknown = JSON.parse(r.options);
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw new Error(`coordinator call ${r.id}: options is not a string list`);
    options = v as string[];
  }
  return {
    id: r.id, program: r.program, runId: r.runId, madeBy: r.madeBy, class: r.class as CoordCallClass, question: r.question,
    options, chosen: r.chosen, why: r.why, reversible: r.reversible !== 0,
    wakeOn: r.wakeOn === null ? null : (parseWake(r.wakeOn) as CallWake | null),
    expiresAt: r.expiresAt, at: r.at, seenAt: r.seenAt, overturnedAt: r.overturnedAt, overturnNote: r.overturnNote,
    wokenAt: r.wokenAt, build: r.build, ticketKey: r.ticketKey,
  };
}

/** The plan ticket of `program` a block names, by key, among those not put back; null when there is none. */
function planTicketOf(db: DatabaseSync, program: string, key: string): { id: number; epicId: number } | null {
  const r = db.prepare('SELECT id, epicId FROM plan_tickets WHERE program = ? AND key = ? AND putBackAt IS NULL').get(program, key) as
    { id: number; epicId: number } | undefined;
  return r ?? null;
}

/** Records one call. A block's `expiresAt` is `blockExpiresAt` of its wake; every other class has none. THE ONLY INSERT.
 *  `build` is the server's build stamp (the one `/health` answers). Returns the new id. A block that names a ticket also
 *  records one `block-ticket` plan act under `madeBy` right after the INSERT (no other call writes an act), and throws when
 *  the ticket does not resolve in the programme's plan: the door refuses before that (`recordCallTx`). It opens no
 *  transaction, because `linkingStore.ts#linkTeamOverlord` calls it inside its own: a caller with none open goes through
 *  `recordCallTx` (what `CoordStore.insertCall` and the door do), so a throw here never leaves a call row without its act. */
export function insertCall(db: DatabaseSync, program: string, madeBy: string, call: NewCall, build: string | null, now: number): number {
  const expiresAt = call.class === 'block' && call.wakeOn !== null ? blockExpiresAt(call.wakeOn, now) : null;
  const ticketKey = call.class === 'block' ? (call.ticketKey ?? null) : null;
  const r = db.prepare(
    'INSERT INTO coordinator_calls (program, runId, madeBy, class, question, options, chosen, why, reversible, wakeOn, expiresAt, at, build, ticketKey) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    program, call.runId, madeBy, call.class, call.question, call.options === null ? null : JSON.stringify(call.options),
    call.chosen, call.why, call.reversible ? 1 : 0, call.wakeOn, expiresAt, now, build, ticketKey,
  );
  if (ticketKey !== null) {
    const ticket = planTicketOf(db, program, ticketKey);
    if (ticket === null) throw new Error(`coordinator call: ticket ${ticketKey} is not in the plan of programme ${program}`);
    notePlanActInTx(db, { at: now, session: madeBy, program, kind: 'block-ticket', ticketId: ticket.id, epicId: ticket.epicId });
  }
  return Number(r.lastInsertRowid);
}

/** What the door's one transaction answers: the new call's id, or the refusal of a ticket the programme's plan does not hold. */
export type RecordedCall = { ok: true; id: number } | { ok: false; refused: 'unplanned' };

/** The call record's write (unattended work U4-1): the programme check and `insertCall` in ONE transaction, so a refused
 *  ticket writes nothing and a failed act leaves no call row. It joins a transaction the caller holds (`tx` does not nest:
 *  the decide-yourself door calls it, through `CoordStore.insertCall`, inside `moveItemWithMail`'s), and then the caller's
 *  rollback is what undoes a throw; with none open it opens its own. Every caller outside `linkingStore.ts` goes through it. */
export function recordCallTx(db: DatabaseSync, program: string, madeBy: string, call: NewCall, build: string | null, now: number): RecordedCall {
  const inTx = <T>(fn: () => T): T => (db.isTransaction ? fn() : tx(db, fn));
  return inTx((): RecordedCall => {
    if (call.ticketKey != null && planTicketOf(db, program, call.ticketKey) === null) return { ok: false, refused: 'unplanned' };
    return { ok: true, id: insertCall(db, program, madeBy, call, build, now) };
  });
}

export function callById(db: DatabaseSync, id: number): CallRow | null {
  const r = db.prepare(`SELECT ${CALL_COLS} FROM coordinator_calls WHERE id = ?`).get(id) as CallRowRaw | undefined;
  return r === undefined ? null : callRowOf(r);
}

/** Every class of call that names the run, oldest first. */
export function callsForRun(db: DatabaseSync, runId: number): CallRow[] {
  return (db.prepare(`SELECT ${CALL_COLS} FROM coordinator_calls WHERE runId = ? ORDER BY at, id`).all(runId) as unknown as CallRowRaw[]).map(callRowOf);
}

/** Big calls, newest first; `program === null` means every programme. */
export function bigCallsFor(db: DatabaseSync, program: string | null, limit: number): CallRow[] {
  const scope = program === null ? '' : ' AND program = ?';
  const args: (string | number)[] = program === null ? [limit] : [program, limit];
  return (db.prepare(
    `SELECT ${CALL_COLS} FROM coordinator_calls WHERE class = 'big'${scope} ORDER BY at DESC, id DESC LIMIT ?`,
  ).all(...args) as unknown as CallRowRaw[]).map(callRowOf);
}

/** One programme's calls of every class for the Decisions tab (programme console C3): the newest `perClass` of each class, all
 *  newest first. Each class is read on its own, so a run of routine calls never pushes the big ones out. */
export function programmeCalls(db: DatabaseSync, program: string, perClass: number): CallRow[] {
  const read = db.prepare(`SELECT ${CALL_COLS} FROM coordinator_calls WHERE program = ? AND class = ? ORDER BY at DESC, id DESC LIMIT ?`);
  return CALL_CLASSES.flatMap((cls) => (read.all(program, cls, perClass) as unknown as CallRowRaw[]).map(callRowOf))
    .sort((a, b) => b.at - a.at || b.id - a.id);
}

/** Big calls made inside `[fromMs, toMs)`, oldest first: the digest's window read (`callDecision` names which are lines). */
export function bigCallsIn(db: DatabaseSync, fromMs: number, toMs: number): CallRow[] {
  return (db.prepare(
    `SELECT ${CALL_COLS} FROM coordinator_calls WHERE class = 'big' AND at >= ? AND at < ? ORDER BY at, id`,
  ).all(fromMs, toMs) as unknown as CallRowRaw[]).map(callRowOf);
}

/** Every big call, newest first: what the operator's group is decided over (`callsFor.ts`, Overlord W2 act reads). */
export function bigCalls(db: DatabaseSync): CallRow[] {
  return (db.prepare(`SELECT ${CALL_COLS} FROM coordinator_calls WHERE class = 'big' ORDER BY at DESC, id DESC`).all() as unknown as CallRowRaw[]).map(callRowOf);
}

/** The operator's group: the big calls still open, and those that left it inside the window, each newest first. The read
 *  takes every big call and `callsFor.ts#operatorCallRows` decides, so the rule lives in one place. */
export function callsForOperator(db: DatabaseSync, now: number): { open: CallRow[]; cleared: CallRow[] } {
  return operatorCallRows(bigCalls(db), now);
}

/** The blocks that still hold a thread for `madeBy` (P4: not woken, not expired). */
export function liveBlocksOf(db: DatabaseSync, madeBy: string, now: number): CallRow[] {
  return (db.prepare(
    `SELECT ${CALL_COLS} FROM coordinator_calls WHERE madeBy = ? AND class = 'block' AND wokenAt IS NULL AND expiresAt > ? ORDER BY at, id`,
  ).all(madeBy, now) as unknown as CallRowRaw[]).map(callRowOf).filter((r) => isLiveBlock(r, now));
}

/** The live blocks that name a programme and no run, whoever made them (unattended work U1-3, spec §3.7): the same live
 *  predicate as `liveBlocksOf`, read by `program`, so a hand-over does not hide the old coordinator's block. */
export function liveProgrammeBlocksOf(db: DatabaseSync, program: string, now: number): CallRow[] {
  return (db.prepare(
    `SELECT ${CALL_COLS} FROM coordinator_calls WHERE program = ? AND runId IS NULL AND class = 'block' AND wokenAt IS NULL AND expiresAt > ? ORDER BY at, id`,
  ).all(program, now) as unknown as CallRowRaw[]).map(callRowOf).filter((r) => isLiveBlock(r, now));
}

/** The blocks the wake lanes judge for `madeBy` (P7): every unwoken block whose condition has not lapsed, and every unwoken
 *  `time:` block however long ago its time passed (it lapses AT its time, and the wake is what it waits for). A lapsed
 *  condition block is not read: it is no longer a wake, and `coord-ball` may fire for the coordinator again. */
export function blocksToWake(db: DatabaseSync, madeBy: string, now: number): CallRow[] {
  return (db.prepare(
    `SELECT ${CALL_COLS} FROM coordinator_calls WHERE madeBy = ? AND class = 'block' AND wokenAt IS NULL ` +
    "AND (wakeOn LIKE 'time:%' OR expiresAt > ?) ORDER BY at, id",
  ).all(madeBy, now) as unknown as CallRowRaw[]).map(callRowOf);
}

/** Every coordinator with a block the wake lane still judges (the same rows `blocksToWake` reads), run-holding or not. */
export function blockClaimants(db: DatabaseSync, now: number): string[] {
  return (db.prepare(
    "SELECT DISTINCT madeBy FROM coordinator_calls WHERE class = 'block' AND wokenAt IS NULL " +
    "AND (wakeOn LIKE 'time:%' OR expiresAt > ?) ORDER BY madeBy",
  ).all(now) as unknown as Array<{ madeBy: string }>).map((r) => r.madeBy);
}

/** The operator's Seen. THE ONLY WRITER of `seenAt`. */
export function markCallSeen(db: DatabaseSync, id: number, now: number): 'seen' | 'already' | 'unknown' | 'not-big' {
  const row = callById(db, id);
  if (row === null) return 'unknown';
  if (row.class !== 'big') return 'not-big';
  if (row.seenAt !== null) return 'already';
  const r = db.prepare("UPDATE coordinator_calls SET seenAt = ? WHERE id = ? AND class = 'big' AND seenAt IS NULL").run(now, id);
  return Number(r.changes) === 1 ? 'seen' : 'already';
}

/** The overturn: the operator's correction, inside `correctWithMail`'s transaction (the caller holds it; `tx` does not
 *  nest). THE ONLY WRITER of `overturnedAt` and `overturnNote`. */
export function overturnCallTx(db: DatabaseSync, id: number, note: string, now: number): void {
  db.prepare('UPDATE coordinator_calls SET overturnedAt = ?, overturnNote = ? WHERE id = ?').run(now, note, id);
}

/** A block's wake, compare-and-set. THE ONLY WRITER of `wokenAt` (wave A6's executor). True once, false after. */
export function markBlockWoken(db: DatabaseSync, id: number, now: number): boolean {
  const r = db.prepare("UPDATE coordinator_calls SET wokenAt = ? WHERE id = ? AND class = 'block' AND wokenAt IS NULL").run(now, id);
  return Number(r.changes) === 1;
}

/** A block's wake and what it sends, in ONE transaction (D-8126 A6, review 2817 R2): `markBlockWoken`'s compare-and-set,
 *  then `onWoken` (the wake mail's insert, which opens no transaction of its own) only when this call won it. A throw in
 *  `onWoken` rolls the mark back, so the row stays unwoken for the next pass. True when this call woke the row. */
export function wakeBlockTx(db: DatabaseSync, id: number, now: number, onWoken: () => void): boolean {
  return tx(db, () => {
    if (!markBlockWoken(db, id, now)) return false;
    onWoken();
    return true;
  });
}
