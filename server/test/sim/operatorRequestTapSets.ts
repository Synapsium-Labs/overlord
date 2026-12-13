// The operator's request doors' deciders' mutant sets (Overlord W2 operator request doors; plan docs/superpowers/plans/
// 2026-11-16-overlord-w2/w2-operator-request-doors.md Task 1, Step 6; the floors rule is D-8217's). The cases are
// `../operatorRequestTapCases.ts`; `mutation-floors.test.ts` runs each set against its textual mutants. The plan's six come first:
// rows 1 and 2 swapped, row 3 and row 6 without their needs-you test, row 8 dropped, concurred and superseded swapped, and
// Table 3's row 0 moved after row 3.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MutantSet } from './mutate.js';
import {
  operatorTapPlanCases, racedActOutcomesCases, requestGroupOfCases, requestListOrderCases, type OperatorRequestTaps,
} from '../operatorRequestTapCases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const MODULE = path.join(ROOT, 'server/src/coord/operatorRequestTaps.ts');
const KEY = 'server/src/coord/operatorRequestTaps.ts';
type M = OperatorRequestTaps;
const set = (suite: (m: M) => ReturnType<typeof operatorTapPlanCases>, mutants: MutantSet<M>['mutants']): MutantSet<M> =>
  ({ modulePath: MODULE, mutants, suite });

const C1 = "  // 1. the operator's own last move, made by this door: a repeated tap\n";
const C2 = "  // 2. the door's intent already holds\n";
const ROW1 =
  "  if (facts.lastMove !== null && facts.lastMove.actorKind === 'operator' && (moves as readonly string[]).includes(facts.lastMove.move)) {\n" +
  "    return { kind: 'satisfied', repeated: true };\n  }\n";
const ROW2 =
  "  if (isRequestState(row.state) && TAP_INTENT_STATES[door].includes(row.state) && (door !== 'hand-back' || row.takenFrom === null)) {\n" +
  "    return { kind: 'satisfied', repeated: false };\n  }\n";
const ROW0 =
  "  // 0. an ended request leaves the list after its shown window, whatever its runs\n" +
  "  if (isRequestState(s) && isTerminalRequestState(s) && row.closedAt !== null && now - row.closedAt >= REQUEST_DONE_SHOWN_MS) return null;\n";
const ROW1G = "  // 1. it waits on the operator\n  if (s === 'needs-you' || s === 'done-unverified' || s === 'declined') return 'needs-you';\n";
const ROW2G = "  // 2. and 3. a linked run waits on review, or is landing\n  if (runStates.includes('awaiting-review')) return 'review';\n";
const ROW3G = "  if (runStates.includes('merging') || runStates.includes('closing')) return 'landing';\n";

const ANSWER =
  "  if (door === 'answer' && row.state === 'needs-you') {\n" +
  "    // 3. a request the operator took holds its answer: recorded, never moved\n" +
  "    if (row.takenFrom !== null) return applyOf('answer-recorded');\n" +
  "    // 4. its owner acknowledged it before the hold: the answer moves it on\n" +
  "    if (facts.ownerAcknowledged) return applyOf('answer');\n" +
  "    // 5. nobody acknowledged it: the answer waits recorded\n" +
  "    return applyOf('answer-recorded');\n  }\n";

const PLAN_SET =set(operatorTapPlanCases, [
  // Rows 1 and 2 both answer `satisfied`, told apart by `repeated` (only row 2 marks raced acts, plan OD3), so T15 swaps them;
  // T1 breaks the other order that matters, row 1 before the rows that apply, by moving row 1 after the answer rows.
  { id: 'T1 row 1 moved after the answer rows', old: C1 + ROW1 + C2 + ROW2 + ANSWER, new: C2 + ROW2 + ANSWER + C1 + ROW1 },
  { id: 'T15 rows 1 and 2 swapped', old: C1 + ROW1 + C2 + ROW2, new: C2 + ROW2 + C1 + ROW1 },
  { id: 'T16 row 1 is not repeated', old: "return { kind: 'satisfied', repeated: true };", new: "return { kind: 'satisfied', repeated: false };" },
  { id: 'T17 row 2 is repeated', old: "return { kind: 'satisfied', repeated: false };", new: "return { kind: 'satisfied', repeated: true };" },
  { id: 'T2 row 3 without its needs-you condition', old: "if (door === 'answer' && row.state === 'needs-you') {", new: "if (door === 'answer') {" },
  { id: 'T3 row 6 without its needs-you condition', old: "if (door === 'hand-back' && row.state === 'needs-you') {", new: "if (door === 'hand-back') {" },
  { id: 'T4 row 8 dropped: a raced refusal says state', old: "  if (facts.raced.length > 0) return refuse('raced');\n", new: '' },
  { id: 'T5 row 4 without the ownerAcknowledged check', old: 'if (facts.ownerAcknowledged) return applyOf(\'answer\');', new: "return applyOf('answer');" },
  { id: 'T6 row 3 without its takenFrom check', old: "if (row.takenFrom !== null) return applyOf('answer-recorded');", new: '' },
  { id: 'T7 a take without its reason', old: "applyOf(move, 'operator-took-it')", new: 'applyOf(move)' },
  { id: 'T8 a withdraw without its note', old: 'applyOf(move, null, { closeNote: OPERATOR_REQUEST_NOTES[door] })', new: 'applyOf(move, null, {})' },
  { id: 'T9 row 2\'s hand back takenFrom check dropped', old: "(door !== 'hand-back' || row.takenFrom === null)", new: 'true' },
  { id: 'T10 row 1 by any actor', old: "facts.lastMove.actorKind === 'operator' && ", new: '' },
  { id: 'T11 row 1 by any door\'s move', old: "&& (moves as readonly string[]).includes(facts.lastMove.move)", new: '' },
  { id: 'T12 row 7 without the from check', old: 'if (leaves(move, row.state)) {', new: 'if (true) {' },
  { id: 'T13 a take sets takenFrom itself', old: "applyOf(move, 'operator-took-it')", new: "applyOf(move, 'operator-took-it', { takenFrom: row.state } as { closeNote?: string })" },
  { id: 'T14 row 6 applies the first hand back, whatever takenFrom', old: 'moves.find((m) => REQUEST_TRANSITIONS[m].to === row.takenFrom)', new: 'moves[0]' },
]);

const OUTCOME_SET = set(racedActOutcomesCases, [
  { id: 'R1 concurred and superseded swapped', old: "? 'concurred' : 'superseded'", new: "? 'superseded' : 'concurred'" },
  { id: 'R2 a refused plan names outcomes', old: "if (plan.kind === 'refuse' || (plan.kind", new: 'if ((plan.kind' },
  { id: 'R8 a repeated tap names outcomes', old: "(plan.kind === 'satisfied' && plan.repeated) || ", new: '' },
  { id: 'R3 the target is not compared', old: 'a.toState === target || ', new: '' },
  { id: 'R4 the intent states are not compared', old: ' || intent.includes(a.toState)', new: '' },
  { id: 'R5 only the first raced act is named', old: 'return raced.map(', new: 'return raced.slice(0, 1).map(' },
  { id: 'R6 the outcomes in reverse order', old: 'return raced.map(', new: 'return [...raced].reverse().map(' },
  { id: 'R7 a satisfied plan names none', old: "if (plan.kind === 'refuse' ||", new: "if (plan.kind !== 'apply' ||" },
]);

const GROUP_SET = set(requestGroupOfCases, [
  { id: 'G1 row 0 moved after row 3', old: ROW0 + ROW1G + ROW2G + ROW3G, new: ROW1G + ROW2G + ROW3G + ROW0 },
  { id: 'G2 the seven-day cut is strict', old: 'now - row.closedAt >= REQUEST_DONE_SHOWN_MS', new: 'now - row.closedAt > REQUEST_DONE_SHOWN_MS' },
  { id: 'G3 row 0 for open states too', old: 'isRequestState(s) && isTerminalRequestState(s) && row.closedAt', new: 'isRequestState(s) && row.closedAt' },
  { id: 'G4 row 0 with no closedAt', old: 'row.closedAt !== null && now', new: 'now' },
  { id: 'G5 declined is not a needs-you', old: " || s === 'declined') return 'needs-you'", new: ") return 'needs-you'" },
  { id: 'G6 done-unverified is not a needs-you', old: " || s === 'done-unverified'", new: '' },
  { id: 'G7 review after landing', old: ROW2G + ROW3G, new: ROW3G + ROW2G },
  { id: 'G8 closing is not landing', old: " || runStates.includes('closing')", new: '' },
  { id: 'G9 working for any state', old: "if (s === 'in-progress' && runStates.some(", new: 'if (runStates.some(' },
  { id: 'G10 an unknown state is dropped', old: "  return 'idle';\n}", new: '  return null;\n}' },
  { id: 'G11 an unknown state is done', old: "  return 'idle';\n}", new: "  return 'done';\n}" },
  { id: 'G12 failed is not done', old: " || s === 'failed'", new: '' },
  { id: 'G13 the runs of any state are active', old: '(ACTIVE_RUN_STATES as readonly string[]).includes(r)', new: 'true' },
  { id: 'G14 needs-you is not first: runs win', old: ROW1G + ROW2G, new: ROW2G + ROW1G },
]);

const ORDER_SET = set(requestListOrderCases, [
  { id: 'L1 ended requests first', old: 'return ended(a.state) - ended(b.state)', new: 'return ended(b.state) - ended(a.state)' },
  { id: 'L2 no open-then-ended part', old: 'return ended(a.state) - ended(b.state)\n    || ', new: 'return ' },
  { id: 'L3 an unknown state counts as ended', old: '(isRequestState(s) && isTerminalRequestState(s) ? 1 : 0)', new: '(isRequestState(s) && !isTerminalRequestState(s) ? 0 : 1)' },
  { id: 'L4 groups reversed', old: 'REQUEST_GROUPS.indexOf(a.group) - REQUEST_GROUPS.indexOf(b.group)', new: 'REQUEST_GROUPS.indexOf(b.group) - REQUEST_GROUPS.indexOf(a.group)' },
  { id: 'L5 no group order', old: '    || REQUEST_GROUPS.indexOf(a.group) - REQUEST_GROUPS.indexOf(b.group)\n', new: '' },
  { id: 'L6 oldest news first', old: '(b.lastNewsAt ?? -1) - (a.lastNewsAt ?? -1)', new: '(a.lastNewsAt ?? -1) - (b.lastNewsAt ?? -1)' },
  { id: 'L7 none counts as zero', old: '(b.lastNewsAt ?? -1) - (a.lastNewsAt ?? -1)', new: '(b.lastNewsAt ?? 0) - (a.lastNewsAt ?? 0)' },
  { id: 'L8 oldest id first', old: '|| b.id - a.id;', new: '|| a.id - b.id;' },
]);

/** One entry per decider, keyed `<path>#<function>`; `mutation-floors.test.ts` spreads it into `MUTANT_SETS`. */
export const OPERATOR_REQUEST_TAP_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [`${KEY}#operatorTapPlan`]: PLAN_SET as MutantSet<never>,
  [`${KEY}#racedActOutcomes`]: OUTCOME_SET as MutantSet<never>,
  [`${KEY}#requestGroupOf`]: GROUP_SET as MutantSet<never>,
  [`${KEY}#requestListOrder`]: ORDER_SET as MutantSet<never>,
};
