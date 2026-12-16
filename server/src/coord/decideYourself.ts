// "Decide this yourself" (programme console C2, spec 2026-12-15 §5.4 item 1): the operator sends a Waiting item back to its
// programme's coordinator with the words "this was yours to decide; record the call and continue". L1 pure, context
// Coordination: it reads an item and its programme's lifecycle row and answers the refusal, or everything the door writes in
// its one transaction (the withdraw's note, the system mail, the ruling's call). It writes nothing and reads no clock.
//
// WHO MAY BE SENT BACK is `decideYourselfRefusal`'s (shared/ledgers.ts), the rule the console asks before it offers the act:
// never an O1, O2 or O4 item, a class this build cannot read, a secret, an item carrying an action or one not open. Here too:
// a held item (the operator never saw it), a programme that has ended, and one with no coordinator to send it to.
//
// THE RULING'S RECORD. The programme's calls live in `coordinator_calls`; no ruling class exists, so the operator's ruling is
// recorded in the closest existing shape: a `routine` call made by `operator` (`DECIDE_YOURSELF_BY`), naming the item's run,
// its question the item's title and its why the item's why. A reader tells a ruling from a coordinator's call by `madeBy`.
import { MAIL_BODY_MAX_BYTES, MAIL_SUBJECT_MAX_BYTES } from '../../../shared/api.js';
import { LEDGER_ROUTE_REFUSALS } from '../../../shared/refusal.js';
import { decideYourselfRefusal } from '../../../shared/ledgers.js';
import { isEnded } from '../../../shared/programmeLifecycle.js';
import { CALL_TEXT_MAX, CALL_WHY_MAX, type NewCall } from './coordCalls.js';
import type { ItemRow } from './ledgersStore.js';

/** Who the ruling's call is made by: the operator, never a session id. */
export const DECIDE_YOURSELF_BY = 'operator';
/** The operator's words, the spec's own (§5.4 item 1). */
export const DECIDE_YOURSELF_WORDS = 'this was yours to decide; record the call and continue';
/** The withdraw's note on the item's history. */
export const DECIDE_YOURSELF_NOTE = `The operator sent it back to the coordinator: ${DECIDE_YOURSELF_WORDS}.`;
/** What the ruling's call records as chosen. */
export const DECIDE_YOURSELF_CHOSEN = `The coordinator decides: ${DECIDE_YOURSELF_WORDS}.`;
/** What every such mail's subject starts with, before the item's id. */
const SUBJECT_HEAD = 'decide yourself: item ';

/** The facts of the item's programme the plan reads: its lifecycle state and its bound coordinator, or null with no row. */
export interface DecideYourselfProgramme { readonly state: string; readonly coordinator: string | null }

export type DecideYourselfPlan =
  | { readonly ok: true; readonly coordinator: string; readonly note: string; readonly mail: { readonly subject: string; readonly body: string }; readonly call: NewCall }
  | { readonly ok: false; readonly why: 'not-open' | typeof LEDGER_ROUTE_REFUSALS.yoursToDecide | 'programme-ended' | 'no-coordinator'; readonly detail: string };

const bytesOf = (s: string): number => Buffer.byteLength(s, 'utf8');

/** `s` cut to `max` characters on a code-point boundary, with an ellipsis when it was cut. */
function cutChars(s: string, max: number): string {
  const cps = [...s];
  return cps.length <= max ? s : `${cps.slice(0, max - 1).join('')}…`;
}

/** `s` cut until `fits` holds, a code point at a time from the end, with an ellipsis when it was cut. */
function cutToFit(s: string, fits: (t: string) => boolean): string {
  if (fits(s)) return s;
  let cps = [...s];
  while (cps.length > 0 && !fits(`${cps.join('')}…`)) cps = cps.slice(0, -1);
  return `${cps.join('')}…`;
}

/** The mail to the coordinator: the subject names the item, the body says what it was and why it was raised, the operator's
 *  words, and what to do. Bounded in bytes: the why is cut to fit, never refused. */
export function decideYourselfMail(item: Pick<ItemRow, 'id' | 'program' | 'kind' | 'title' | 'why'>): { subject: string; body: string } {
  const subject = cutToFit(`${SUBJECT_HEAD}${item.id}: ${item.title}`, (t) => bytesOf(t) <= MAIL_SUBJECT_MAX_BYTES);
  const head = [
    `The operator sent item ${item.id} (${item.kind}) of programme ${item.program} back to you: ${DECIDE_YOURSELF_WORDS}.`,
    `The item: ${item.title}`,
  ];
  const tail = [
    'The item is withdrawn and the operator\'s ruling is recorded among the programme\'s calls. Decide it from the spec, the plan '
    + 'and your earlier calls, record your call with `ccrc-api calls record`, and carry on. Do not raise it again.',
  ];
  const bodyWith = (why: string): string => [...head, `Why it was raised: ${why}`, ...tail].join('\n');
  const why = cutToFit(item.why, (w) => bytesOf(bodyWith(w)) <= MAIL_BODY_MAX_BYTES);
  return { subject, body: bodyWith(why) };
}

/** The plan, or the refusal, for one item at `now`. */
export function decideYourselfPlan(item: ItemRow, programme: DecideYourselfProgramme | null, now: number): DecideYourselfPlan {
  const refused = decideYourselfRefusal(item);
  if (refused === LEDGER_ROUTE_REFUSALS.yoursToDecide) {
    return { ok: false, why: refused, detail: `item ${item.id} is the operator's to decide (class ${item.operatorClass ?? item.kind}), so it is not sent back` };
  }
  if (refused === 'not-open') {
    return { ok: false, why: refused, detail: item.state === 'open' ? `item ${item.id} is answered with the controls on its row` : `item ${item.id} is ${item.state}, not open` };
  }
  if (item.heldUntil !== null && item.heldUntil > now) return { ok: false, why: 'not-open', detail: `item ${item.id} is held and is not yet on the operator's list` };
  if (programme === null || isEnded(programme.state)) {
    return { ok: false, why: 'programme-ended', detail: 'the programme has ended, so no coordinator is waiting: dismiss the item instead' };
  }
  if (programme.coordinator === null) return { ok: false, why: 'no-coordinator', detail: 'the programme has no coordinator to send it to: hand it to a coordinator first' };
  const call: NewCall = {
    class: 'routine', runId: item.runId, question: cutChars(item.title, CALL_TEXT_MAX), options: null,
    chosen: DECIDE_YOURSELF_CHOSEN, why: cutChars(item.why, CALL_WHY_MAX), reversible: true, wakeOn: null,
  };
  return { ok: true, coordinator: programme.coordinator, note: DECIDE_YOURSELF_NOTE, mail: decideYourselfMail(item), call };
}
