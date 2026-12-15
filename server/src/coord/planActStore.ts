// `coord_plan_acts`: what a session did to a programme's plan, one row per act, and the one reader of moves (coordinator
// unattended work, plan `docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md` Task M1-3, spec 2026-12-12 §13).
// Ring L3, context C5, in `runTipStore.ts`'s idiom: every function takes the store's `DatabaseSync` and is synchronous. Its
// `node:sqlite` import is a type, so its facts alone read L1, and this line is what holds it in L3 (D-9148, pinned by
// `outward-edges.test.ts`).
// ONE writer, `notePlanActInTx`, which the plan writers (`planStore.ts`) and the call record's writer (a `block-ticket` act,
// unattended work U4-1) call inside their own transaction and which opens none: an act and the change it records commit
// together or not at all. ONE reader, `firstMoveSince`: the earliest move
// of one session in one programme inside a window, held to a span's steps (`moveScope.ts`). It reads runs and acts, and
// `plan_tickets` only to name a scoped ticket's epic for an `epic-dropped` act; never mail, a call record or an item (review
// 5916 F9). A whole-epic reference's act (`ref-added`, `ref-removed` with `ticketId` null) is not matched by a ticket scope
// yet: inert under `UNSCOPED`, and left to R1, which stores a scope (task note `uw-m1-next-steps.md`).
import type { DatabaseSync } from 'node:sqlite';
import type { MoveScope, UNSCOPED } from './moveScope.js';

/** What a plan writer records, each with the door that writes it (the one map, so the list is derived and never retyped). */
const PLAN_ACT_KIND_MAP = {
  'phase-declared': 'plan put: a phase inserted',
  'ref-added': 'plan put or plan phase-ref: a reference inserted',
  'ref-removed': 'plan phase-ref: a reference deleted',
  carry: 'plan phase-ref: a ticket carried to a later phase',
  'ticket-done': 'plan ticket-done: an open ticket set done',
  'ticket-dropped': 'plan put: a ticket dropped',
  'epic-dropped': 'plan put: an epic dropped',
  'block-ticket': 'calls record: a block that names a ticket (the call record writer, coordCallsStore.ts#insertCall)',
} as const;
export type PlanActKind = keyof typeof PLAN_ACT_KIND_MAP;
export const PLAN_ACT_KINDS = Object.keys(PLAN_ACT_KIND_MAP) as PlanActKind[];

export interface PlanAct { at: number; session: string; program: string; kind: PlanActKind; ticketId: number | null; epicId: number | null }

/** The one INSERT into `coord_plan_acts`. Runs inside the caller's open transaction and opens none; throws when the table
 *  cannot be written, which rolls the plan change back with it. */
export function notePlanActInTx(db: DatabaseSync, act: PlanAct): void {
  db.prepare('INSERT INTO coord_plan_acts (at, session, program, kind, ticketId, epicId) VALUES (?, ?, ?, ?, ?, ?)')
    .run(act.at, act.session, act.program, act.kind, act.ticketId, act.epicId);
}

/** The two run moves `firstMoveSince` reads beside the acts (the one map, as above). */
const RUN_MOVE_KIND_MAP = {
  'run-opened': 'a run the session claims opened',
  'run-dispatched': 'a run the session claims dispatched',
} as const;
export type PlanMoveKind = keyof typeof RUN_MOVE_KIND_MAP | PlanActKind;
/** Every word a move's `kind` can carry: a row fact, never a mail or run code (the coord token census admits them here). */
export const PLAN_MOVE_KINDS = [...Object.keys(RUN_MOVE_KIND_MAP), ...PLAN_ACT_KINDS] as PlanMoveKind[];

export interface PlanMove { at: number; kind: PlanMoveKind; ticketId: number | null; runId: number | null }
export interface MoveQuery {
  session: string; program: string;
  /** Exclusive lower bound. */
  from: number;
  /** Exclusive upper bound; null reads none. */
  until: number | null;
  scope: MoveScope | typeof UNSCOPED;
}

const marks = (n: number): string => Array.from({ length: n }, () => '?').join(', ');

/** The earliest move of `session` in `program` strictly after `from` and before `until` (null: no bound): a run it claims
 *  opened or dispatched holding a ticket of the scope, or an act of its own on a ticket of the scope (`epic-dropped` when a
 *  scoped ticket's epic is that epic; `phase-declared` only when the scope has no current phase). `UNSCOPED` counts every run
 *  and every act of the session in the programme. A tie answers runs before acts, then the lower id. */
export function firstMoveSince(db: DatabaseSync, q: MoveQuery): PlanMove | null {
  const scope = 'tickets' in q.scope ? q.scope : null;
  const ids = scope === null ? [] : [...scope.tickets];
  const win = (col: string): string => `${col} > ?${q.until === null ? '' : ` AND ${col} < ?`}`;
  const winArgs: number[] = q.until === null ? [q.from] : [q.from, q.until];
  const runScope = scope === null ? '' : ids.length === 0 ? ' AND 0' : ` AND r.ticketId IN (${marks(ids.length)})`;
  const runArgs = (): (string | number)[] => [q.session, q.program, ...winArgs, ...ids];
  let actScope = '';
  let actArgs: number[] = [];
  if (scope !== null) {
    const parts: string[] = [];
    if (ids.length > 0) {
      parts.push(`a.ticketId IN (${marks(ids.length)})`);
      parts.push(`(a.kind = 'epic-dropped' AND a.epicId IN (SELECT epicId FROM plan_tickets WHERE id IN (${marks(ids.length)})))`);
      actArgs = [...ids, ...ids];
    }
    if (scope.noCurrentPhase) parts.push("a.kind = 'phase-declared'");
    actScope = parts.length === 0 ? ' AND 0' : ` AND (${parts.join(' OR ')})`;
  }
  const sql = `SELECT at, kind, ticketId, runId FROM (
      SELECT r.openedAt AS at, 'run-opened' AS kind, r.ticketId AS ticketId, r.id AS runId, 0 AS rank, r.id AS ord
        FROM runs r WHERE r.claimedBy = ? AND r.program = ? AND ${win('r.openedAt')}${runScope}
      UNION ALL
      SELECT r.dispatchedAt, 'run-dispatched', r.ticketId, r.id, 1, r.id
        FROM runs r WHERE r.claimedBy = ? AND r.program = ? AND ${win('r.dispatchedAt')}${runScope}
      UNION ALL
      SELECT a.at, a.kind, a.ticketId, NULL, 2, a.id
        FROM coord_plan_acts a WHERE a.session = ? AND a.program = ? AND ${win('a.at')}${actScope}
    ) ORDER BY at, rank, ord LIMIT 1`;
  const args = [...runArgs(), ...runArgs(), q.session, q.program, ...winArgs, ...actArgs];
  const row = db.prepare(sql).get(...(args as never[])) as { at: number; kind: PlanMove['kind']; ticketId: number | null; runId: number | null } | undefined;
  return row === undefined ? null : { at: Number(row.at), kind: row.kind, ticketId: row.ticketId === null ? null : Number(row.ticketId), runId: row.runId === null ? null : Number(row.runId) };
}
