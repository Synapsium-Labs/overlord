// The operator's request doors' deciders (Overlord W2 operator request doors, Task 1; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-operator-request-doors.md §4 Table 2 and the raced-act paragraph, §5 Table 3). Ring L1 (policy: pure, no I/O), context C5
// (Coordination). Decide in L1, act in L4: the doors' routes read the row and the facts, ask `operatorTapPlan` what the tap means,
// and write the move; nothing here reads a database, a clock or a file.
//
// `operatorTapPlan` is Table 2, first match. The revision decides nothing: the caller has already put into `facts.raced` only the
// acts that raced the tap. `racedActOutcomes` names what each raced act did to the tap (concurred or superseded, never
// overturned). `requestGroupOf` is Table 3: the group a request shows in on the home, or null when it ended long enough ago to
// leave the operator's list. A stored state or `takenFrom` word may be one this build lacks, so each is guarded and none throws.
import {
  OPERATOR_REQUEST_NOTES, REQUEST_DONE_SHOWN_MS, REQUEST_GROUPS, REQUEST_TRANSITIONS, TAP_INTENT_STATES, isRequestState, isTerminalRequestState, movesOfDoor,
  type OperatorRequestDoor, type OperatorTapOutcome, type OperatorTapRefusalDetail, type RequestGroup, type RequestMove,
  type RequestMoveReason, type RequestState,
} from '../../../shared/overlordRequests.js';
import { ACTIVE_RUN_STATES } from '../../../shared/api.js';

/** The request row as a tap reads it: stored words, so either may be one this build lacks. */
export interface TapRow { readonly state: string; readonly takenFrom: string | null }
/** One act that raced the tap, and the state it moved the request to. */
export interface RacedAct { readonly actId: number; readonly toState: string }
export interface TapFacts {
  readonly ownerAcknowledged: boolean;
  readonly lastMove: { readonly move: string; readonly actorKind: string } | null;
  readonly raced: readonly RacedAct[];
}
export type TapPlan =
  | { readonly kind: 'apply'; readonly move: RequestMove; readonly to: RequestState; readonly reason: RequestMoveReason | null;
      readonly set: { readonly closeNote?: string } }
  // `repeated` tells Table 2's row 1 (the operator's own last move, made by this door: the tap did nothing) from row 2 (the door's
  // intent already holds, reached by a real move): both answer `satisfied`, and only row 2 marks raced acts (plan OD3).
  | { readonly kind: 'satisfied'; readonly repeated: boolean }
  | { readonly kind: 'refuse'; readonly word: 'bad-transition'; readonly detail: OperatorTapRefusalDetail };

const applyOf = (move: RequestMove, reason: RequestMoveReason | null = null, set: { closeNote?: string } = {}): TapPlan =>
  ({ kind: 'apply', move, to: REQUEST_TRANSITIONS[move].to, reason, set });
const refuse = (detail: OperatorTapRefusalDetail): TapPlan => ({ kind: 'refuse', word: 'bad-transition', detail });
const leaves = (move: RequestMove, state: string): boolean => (REQUEST_TRANSITIONS[move].from as readonly string[]).includes(state);

/** Table 2, first match: what one tap of a door means for a request row. */
export function operatorTapPlan(door: OperatorRequestDoor, row: TapRow, facts: TapFacts): TapPlan {
  const moves = movesOfDoor(door);
  // 1. the operator's own last move, made by this door: a repeated tap
  if (facts.lastMove !== null && facts.lastMove.actorKind === 'operator' && (moves as readonly string[]).includes(facts.lastMove.move)) {
    return { kind: 'satisfied', repeated: true };
  }
  // 2. the door's intent already holds
  if (isRequestState(row.state) && TAP_INTENT_STATES[door].includes(row.state) && (door !== 'hand-back' || row.takenFrom === null)) {
    return { kind: 'satisfied', repeated: false };
  }
  if (door === 'answer' && row.state === 'needs-you') {
    // 3. a request the operator took holds its answer: recorded, never moved
    if (row.takenFrom !== null) return applyOf('answer-recorded');
    // 4. its owner acknowledged it before the hold: the answer moves it on
    if (facts.ownerAcknowledged) return applyOf('answer');
    // 5. nobody acknowledged it: the answer waits recorded
    return applyOf('answer-recorded');
  }
  // 6. a hand back returns the request to the state the take left
  if (door === 'hand-back' && row.state === 'needs-you') {
    const back = moves.find((m) => REQUEST_TRANSITIONS[m].to === row.takenFrom);
    if (back !== undefined) return applyOf(back);
  }
  // 7. a confirm, a withdraw or a take, from a state its row leaves
  if (door === 'confirm' || door === 'withdraw' || door === 'take') {
    const move = moves[0]!;
    if (leaves(move, row.state)) {
      return door === 'take' ? applyOf(move, 'operator-took-it') : applyOf(move, null, { closeNote: OPERATOR_REQUEST_NOTES[door] });
    }
  }
  // 8 and 9. refused: raced when an act that raced the tap is in the way, else the row's state alone
  if (facts.raced.length > 0) return refuse('raced');
  return refuse('state');
}

/** What each raced act did to the tap: it concurred when it reached the state the tap reaches (or any state the door's intent
 *  holds in), else the tap superseded it. Never `overturned`, the correction door's word. A refused tap names none, and so does a
 *  repeated one (Table 2 row 1, plan OD3 "Repeated": it answers `satisfied` and writes nothing), so an act the operator's real tap
 *  had in view is never marked by a second device's stale tap. */
export function racedActOutcomes(plan: TapPlan, door: OperatorRequestDoor, raced: readonly RacedAct[]): readonly OperatorTapOutcome[] {
  if (plan.kind === 'refuse' || (plan.kind === 'satisfied' && plan.repeated) || raced.length === 0) return [];
  const target = plan.kind === 'apply' ? plan.to : null;
  const intent = TAP_INTENT_STATES[door] as readonly string[];
  return raced.map((a) => ({ actId: a.actId, outcome: a.toState === target || intent.includes(a.toState) ? 'concurred' : 'superseded' }));
}

export interface GroupRow { readonly state: string; readonly closedAt: number | null }

/** Table 3, first match: the group a request shows in, or null when it ended seven days ago or more. */
export function requestGroupOf(row: GroupRow, runStates: readonly string[], now: number): RequestGroup | null {
  const s = row.state;
  // 0. an ended request leaves the list after its shown window, whatever its runs
  if (isRequestState(s) && isTerminalRequestState(s) && row.closedAt !== null && now - row.closedAt >= REQUEST_DONE_SHOWN_MS) return null;
  // 1. it waits on the operator
  if (s === 'needs-you' || s === 'done-unverified' || s === 'declined') return 'needs-you';
  // 2. and 3. a linked run waits on review, or is landing
  if (runStates.includes('awaiting-review')) return 'review';
  if (runStates.includes('merging') || runStates.includes('closing')) return 'landing';
  // 4. in progress with an active run
  if (s === 'in-progress' && runStates.some((r) => (ACTIVE_RUN_STATES as readonly string[]).includes(r))) return 'working';
  // 5. waiting, or in progress with no active run
  if (s === 'received' || s === 'routed' || s === 'blocked' || s === 'in-progress') return 'idle';
  // 6. ended, still shown
  if (s === 'done' || s === 'failed' || s === 'dropped') return 'done';
  // 7. a state word this build lacks is never dropped from view
  return 'idle';
}

export interface ListOrderRow { readonly state: string; readonly group: RequestGroup; readonly lastNewsAt: number | null; readonly id: number }

/** The requests read's order (plan §5), as a sort comparator: the open requests first, then the ended ones (a state word this build
 *  lacks counts as open); within each part by group in `REQUEST_GROUPS` order, then the newest news first (none last), then the
 *  newest id. */
export function requestListOrder(a: ListOrderRow, b: ListOrderRow): number {
  const ended = (s: string): number => (isRequestState(s) && isTerminalRequestState(s) ? 1 : 0);
  return ended(a.state) - ended(b.state)
    || REQUEST_GROUPS.indexOf(a.group) - REQUEST_GROUPS.indexOf(b.group)
    || (b.lastNewsAt ?? -1) - (a.lastNewsAt ?? -1)
    || b.id - a.id;
}
