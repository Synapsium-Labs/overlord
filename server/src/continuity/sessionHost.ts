// L2 port, context C3 (Session Conversation): `SessionHost`, the renewal lane's view of a session's host (Overlord spec
// §3.6 H2, Table 11.1c row `SessionHost`; W1a renewal act Task 1). Declared by its consumer, the generations lane's acts
// (`renewalActs.ts`); adapter one is ccd (`ccdSessionHost.ts`). Every top-level statement is a type.
//
// THE FAILURE CONTRACT. No method throws: every failure is an answer, and every answer keeps the distinction its
// adapter received. `renew`'s answers sit on one side or the other of the receipt's first half (§3.3.11, "The receipt has
// two halves"): `refused` and `capability-missing` touched nothing and are BEFORE it (the old conversation still runs);
// `kill-failed` (ccd's exit 6) is BEFORE it too, since the old conversation did not end, but it did touch the session: ccd
// stopped its unit and wrote `$REG/<id>.hibernated` before the kill failed, so the pane may run unsupervised with a stale
// marker, and the lane tells the operator (review 2149 F4); `wake-failed` and `wake-unrestored` are AFTER it (the old
// conversation ended and no fresh one is proven; on `wake-failed` ccd put the row back to sleep on the old uuid);
// `unproven` (ccd's exit 7, `roll-fresh-unproven`) means the fresh start could not be proven and the old uuid is back, so
// a fresh start can be asked for again: try again later, never a failure (review 1919); `unreachable` is no answer at all,
// so the half is UNKNOWN, and the lane treats it as after the first half for a retry (it reads the receipt before trying
// again), never as before. `started` is the act answered: both halves are proven only when the start report lands, which
// `receipt` reads: a fresh conversation's own start (`startup`, under a uuid other than the one the renewal ended), never a
// resume of the old one, which exit 7's put-back or a concurrent wake reports (review 2149 F2).
//
// `compact` (C39's act) is not declared: no consumer asks for it in W1a, so it stays ccd's auto-compact until one does
// (slug port-declares-what-w1a-consumes).
import type { InjectedPromptKey } from '../../../shared/injected-prompts.mjs';
import type { TypeStop } from '../unmeasured.js';
import type { LineMoment } from './lineTarget.js';
import type { Reading } from './renewalDue.js';

/** The rows of `INJECTED_PROMPTS` the lane types through `deliver`: the port types list rows, never free text (spec §3.8
 *  H7; slug port-delivers-list-rows). */
export type RenewalPrompt = Extract<InjectedPromptKey, 'renewal-first-prompt' | 'renewal-continue' | 'overlord-first-prompt'
  | 'coordinator-renewal-first-prompt' | 'renewal-continue-nudge'>;

/** The renewal lane's view of a session's host (§3.6 H2). Declared by its consumer; adapter one is ccd. */
export interface SessionHost {
  /** End the conversation and start a fresh one under the same session id, with the role's launch profile. `n` is the
   *  renewal's generation number, carried for the record: the caller keeps the call idempotent on `(n, try)` by reading
   *  the receipt before any retry, and never asks twice for one try. */
  renew(sessionId: string, n: number): Promise<RenewResult>;
  /** Type the one line that starts the fresh conversation's first turn: a row of `INJECTED_PROMPTS`, by its key. `beforeTyping`
   *  (#5670) is asked just before its first character, and `stop` types nothing; never asked, nothing was typed. `stillMeant`
   *  (#6002) is asked as the session's queue takes the line up and right before every key that types, saves a draft or submits;
   *  after `stop` the line goes no further, and the answer is `refused` with `target-moved`. `more`: `DeliverMore`. */
  deliver(sessionId: string, prompt: RenewalPrompt, beforeTyping?: BeforeTyping, stillMeant?: StillMeant, more?: DeliverMore): Promise<DeliverResult>;
  /** The session's context, from a fresh usage sidecar; a stale or missing one is unmeasured. */
  contextUsage(sessionId: string): Promise<Reading<{ readonly tokens: number; readonly window: number }>>;
  /** The second half of the receipt: the newest fresh conversation's start (`startup`) reported since a start id, under a
   *  uuid other than that start's, if any. */
  receipt(sessionId: string, sinceStartId: number): Promise<ReceiptRead>;
}

/** `renew`'s answers, each on its side of the receipt's first half (the header). */
export type RenewResult =
  | { readonly kind: 'started' }                                   // both halves pending the start report
  // Nothing touched: before the first half. `reason` is ccd's word, `cause` the listed code beside it (`renewalRefusal.ts`, #5670),
  // which says whether the refusal passes when the session is idle.
  | { readonly kind: 'refused'; readonly reason: string; readonly cause?: string }
  | { readonly kind: 'kill-failed' }                              // before the first half; the unit was stopped
  | { readonly kind: 'wake-failed' } | { readonly kind: 'wake-unrestored' }   // after the first half
  | { readonly kind: 'unproven' }                                  // exit 7: the old uuid is back; try again later
  | { readonly kind: 'unreachable'; readonly detail: string }      // no answer: the half is unknown
  | { readonly kind: 'capability-missing' };                       // the host cannot renew: nothing sent

/** The words of `RenewResult`, for a reader that must name each. */
export type RenewKind = RenewResult['kind'];

/** The caller's last word before a prompt's first character. */
export type BeforeTyping = () => 'go' | 'stop';
/** Is the line still meant for what it was planned for, at this moment (#6002)? */
export type StillMeant = (at: LineMoment) => 'go' | 'stop';
/** `beforeLook` (#6002): what `stillMeant` must know and can only wait for, asked before every look at the pane that a key can follow; the
 *  caller keeps what it read. `finish`: this line was typed before and left in the box, so nothing is typed now, and Enter is pressed only
 *  where the whole box is exactly it. */
export interface DeliverMore { readonly beforeLook?: () => Promise<void>; readonly finish?: true }

/** `deliver`'s answers: typed, refused by the pane (a dialog, a draft, a session not alive), or no answer. `typeStop` (#5670): the
 *  typing began and stopped, where and why; given only to a caller that gave `beforeTyping`. `takenBack` (#6002): the line was typed and
 *  then cleared again, unsent, so nothing of it is left in the box. */
export type DeliverResult =
  | { readonly kind: 'sent' }
  | { readonly kind: 'refused'; readonly reason: string; readonly typeStop?: TypeStop; readonly takenBack?: true }
  | { readonly kind: 'unreachable'; readonly detail: string };

/** `receipt`'s answers: a start reported since the id (the newest one), none yet, or the starts could not be read. */
export type ReceiptRead =
  | { readonly kind: 'started'; readonly startId: number; readonly uuid: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'unreadable'; readonly detail: string };
