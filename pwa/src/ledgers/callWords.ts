// The words and the readers of a coordinator's calls (D-8126; ring L1: no fetch, no store, no component). A call is a
// decision a coordinator made on the operator's behalf and recorded; the console shows them on their programme's Decisions tab
// (programme console C3, `decisionsWords.ts`), lets the operator mark a big one Seen or Overturn it, and never counts one as
// blocking. They are no longer on Waiting on you, whose route only forwards a call's address to that tab.
import type { CallView } from '../../../shared/api';
import type { WaitingView } from '../../../shared/ledgers';
import { LEDGER_REFUSAL_TEXT, refusalText } from '../lib/refusalWords';
import { programmeIsOpenable } from '../lib/routes';
import { ageWords } from './ledgerWords';

export const OVERTURN_WORD = 'Overturn…';
export const SEEN_WORD = 'Seen';

/** One programme's big calls still to see, from the waiting view: the Decisions tab's count. An older server omits the field,
 *  which reads as none. */
export function openCallsOf(view: WaitingView, program: string): CallView[] {
  return (view.calls ?? []).filter((c) => c.program === program);
}

/** Where a call's address (`?call=<id>` on the Waiting on you route, D-8808, D-8809) leads since the calls moved to their
 *  programme's Decisions tab (programme console C3, spec 2026-12-15 §6 call 7):
 *  - `to`: the programme of a call the waiting view holds (still to see, or cleared inside the window), whose tab it opens;
 *  - `gone`: on the live list, a call in neither list (it cleared long ago, or is not a big call): its programme is not known
 *    here; and a call whose programme has no page (`programmeIsOpenable`);
 *  - `unheard`: on the device's saved list, which may not have heard it yet. */
export type CallRedirect = { at: 'to'; program: string } | { at: 'gone' } | { at: 'unheard' };
export function callRedirectOf(view: WaitingView, id: number, live: boolean): CallRedirect {
  const call = [...(view.calls ?? []), ...(view.callsCleared ?? [])].find((c) => c.id === id);
  if (call !== undefined) return programmeIsOpenable(call.program) ? { at: 'to', program: call.program } : { at: 'gone' };
  return { at: live ? 'gone' : 'unheard' };
}

/** The one-line notice on Waiting on you for an address whose call it cannot place. */
export const CALL_REDIRECT_WORDS = {
  gone: 'That call is no longer on this list. Its programme\'s Decisions tab still records it.',
  unheard: 'That call is not in the list saved on this device. It opens on its programme\'s Decisions tab once the list is current.',
} as const;

/** The line of one call: the question (when it asked one), the option chosen, the reason, and the age. */
export function callLine(c: CallView, now: number): string {
  const parts: string[] = [];
  if (c.question !== null && c.question !== '') parts.push(c.question);
  parts.push(`Chose: ${c.chosen}`);
  if (c.why !== '') parts.push(`Because: ${c.why}`);
  parts.push(ageWords(c.at, now));
  return parts.join(' · ');
}

/** The refusals of the Seen door and of a correction on a call, in the operator's words. Declared a `Record` over its
 *  keys so a code cannot lose its sentence. */
export type CallRefusal = 'not-coordinator' | 'duplicate' | 'not-big' | 'unknown-call';
export const CALL_REFUSAL_TEXT: Readonly<Record<CallRefusal, string>> = {
  'not-coordinator': 'No coordinator decided this call, so there is no one to correct.',
  'duplicate': 'Your last correction on this call has not been read yet.',
  'not-big': LEDGER_REFUSAL_TEXT['not-big'],
  // The Seen door and the correction both answer it for a call the server no longer holds.
  'unknown-call': 'The server has no such call any more. The list will update.',
};

/** A refusal in words, or `null` for one this table does not own. */
export const callRefusalText = (err: unknown): string | null => refusalText(err, CALL_REFUSAL_TEXT);
