// The session's generation, in words (Overlord wave 355, the operator's request: "add Generation to the side panel for the
// session where generation is a property - we can add it next to the renew button perhaps", and how close it is to its
// renewal). Pure, no React: L1. The overview card's Overview section draws what this answers and decides nothing.
//
//   * `generationLineOf` reads the row through the field's one reader (`sessionGenerationOf`) and answers the words, or null
//     when there is nothing to say: no generation, or a server that did not say.
//   * `generationPlaceOf` answers where the section draws them: after the Renew now row's label when that row is drawn, else a
//     read-only line in its place.
import type { FleetSession } from '../../../shared/api';
import { isRenewalTrigger, renewalTriggerWords } from '../../../shared/continuity';
import {
  isNotVerifiedWord, sessionGenerationOf, sessionNotVerifiedOf, type GenerationPhase, type GenerationStopStep, type NotVerifiedWord, type SessionGenerationView,
} from '../../../shared/sessionGeneration';
import type { LadderWire } from '../../../shared/overlord-ladder';
import { causeWords, rungLabel } from '../overlord/ladderWords';
import { clockOf } from '../overlord/readinessWords';
import type { RenewRow } from './renewRequest';
import type { SessionMenuEntry } from './sessionMenu';

/** What the section draws: the muted words, the title the pointer shows (null: none), and `spoken`, the words and the title's
 *  reason together, which the section gives a screen reader as the row's description, so touch and keyboard users hear what
 *  the hover title shows (review 5490, lens 2). */
export interface GenerationLine {
  readonly text: string;
  readonly title: string | null;
  readonly spoken: string;
  readonly unverifiedReason?: string;
}

const lineOf = (text: string, title: string | null, spoken?: string): GenerationLine =>
  ({ text, title, spoken: spoken ?? (title === null ? `${text}.` : `${text}. ${title}`) });

/** A generation that could not be read: a dash, its reason in the title. */
export const GENERATION_UNREAD_TEXT = '—';

const PHASE_WORDS: Readonly<Record<GenerationPhase, string>> = { renewing: 'renewing', degraded: 'renewal stopped' };
const PHASE_TITLES: Readonly<Record<GenerationPhase, string>> = {
  renewing: 'A renewal is in flight: the session is handing over to a fresh conversation.',
  degraded: 'The renewal stopped and waits on you: an item says why.',
};

/** The generation's name: its number, and its term only when it is above 1. */
function generationName(term: number, n: number): string {
  return term > 1 ? `Term ${term} · generation ${n}` : `Generation ${n}`;
}

/** Float error a whole percent must not lose to: 0.58 × 100 is 57.99999999999999 in binary floating point (review 5490 F6). */
const PERCENT_EPSILON = 1e-9;

/** The whole percent a fraction reaches, never past 100 (a renewal past its threshold is due, and says so instead). */
const percentOf = (fraction: number): number => Math.min(100, Math.floor(fraction * 100 + PERCENT_EPSILON));

/** A hold-off's words (wave 410): renewal waits, and until when. */
const HOLD_OFF_TEXT = 'renewal waits: held off';
const holdOffTitle = (until: number): string =>
  `Held off until ${clockOf(until)} after a renewal that did not complete, so renewal waits until then.`;

/** Two titles as one, either of which may be absent. */
const titles = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : `${a} ${b}`);

/** A due while the lane is in shadow (review 6536 F12): nothing will start it, so it never says it waits to start. */
const SHADOW_DUE_TEXT = 'renewal due, recorded in shadow';
const shadowDueTitle = (why: string | null): string =>
  `${why === null ? 'Renewal due.' : `Renewal due: ${why}.`} Continuity is in shadow: this is recorded, and no renewal starts.`;

/** The words for one reading of the field. A phase speaks before a due, and a due before the gauge; a due or a gauge that is
 *  not measured says nothing, never a guess. The gauge's title names the row that is nearest, in its trigger's own words. A
 *  due that has not started says renewal waits for it to start, and a hold-off that stands says renewal waits and until when
 *  (wave 410); neither says a renewal is under way. In shadow a due says it is recorded only. */
export function generationLine(view: SessionGenerationView): GenerationLine | null {
  if (view.kind === 'none' || view.kind === 'unknown') return null;
  if (view.kind === 'unmeasured') return lineOf(GENERATION_UNREAD_TEXT, `The generation could not be read: ${view.what}.`);
  const name = generationName(view.term, view.n);
  const hold = view.holdOff === null ? null : { text: HOLD_OFF_TEXT, title: holdOffTitle(view.holdOff.until) };
  if (view.phase !== null) {
    const title = titles(PHASE_TITLES[view.phase], hold?.title ?? null);
    return lineOf([name, PHASE_WORDS[view.phase], ...(hold === null ? [] : [hold.text])].join(' · '), title);
  }
  if (view.due?.kind === 'due' && view.lane === 'shadow') {
    const why = isRenewalTrigger(view.due.why) ? renewalTriggerWords(view.due.why) : null;
    return hold === null
      ? lineOf(`${name} · ${SHADOW_DUE_TEXT}`, shadowDueTitle(why))
      : lineOf(`${name} · ${SHADOW_DUE_TEXT} · ${hold.text}`, titles(shadowDueTitle(why), hold.title));
  }
  if (view.due?.kind === 'due') {
    const why = isRenewalTrigger(view.due.why) ? `Renewal due: ${renewalTriggerWords(view.due.why)}. It has not started yet.` : null;
    return hold === null
      ? lineOf(`${name} · renewal due, waiting to start`, why)
      : lineOf(`${name} · renewal due · ${hold.text}`, titles(why, hold.title));
  }
  if (hold !== null) return lineOf(`${name} · ${hold.text}`, hold.title);
  if (view.due?.kind !== 'unmeasured' && view.headroom?.kind === 'measured') {
    const pct = percentOf(view.headroom.fraction);
    const row = renewalTriggerWords(view.headroom.row);
    // Spoken once: the words and the row, without the title's repeat of the percent (wave 357, fix E, F3).
    return lineOf(`${name} · ${pct}% to renewal`, `${pct}% to renewal (${row}).`, `${name} · ${pct}% to renewal (${row}).`);
  }
  return lineOf(name, null);
}

/** The session's generation words, or null when its row says nothing (or there is no row yet). */
export function generationLineOf(session: FleetSession | null, request?: RenewRow): GenerationLine | null {
  if (session === null) return null;
  const view = sessionGenerationOf(session);
  const line = generationLine(view);
  // A fresh device has no local request. Use the live mark unless the manual outcome already explains it.
  if (line === null || view.kind !== 'live' || view.phase !== null || request?.kind === 'not-verified') return line;
  const mark = sessionNotVerifiedOf(session);
  if (!mark) return line;
  const reason = notVerifiedReason(mark.why);
  return { ...line, unverifiedReason: reason, spoken: `${line.spoken} Not verified. ${reason}.` };
}

/** The step a degraded renewal stopped at, in fixed plain words (wave 410): one per edge into `degraded`
 *  (`GenerationStopStep`). */
export const STOP_STEP_WORDS: Readonly<Record<GenerationStopStep, string>> = {
  'drain-timed-out': 'its work did not settle in time',
  'switched-off': 'renewal was switched off',
  'end-failed': 'ending the old conversation failed',
  'end-timed-out': 'ending the old conversation timed out',
  'start-failed': 'the new conversation could not be started',
  'start-timed-out': 'the new conversation did not start in time',
  refused: 'the renewal was refused before it ran',
  'card-not-read': 'the new conversation did not read its card',
  'checks-failed': 'the start checks failed',
  'checks-timed-out': 'the start checks did not finish in time',
};
/** A degraded renewal whose step the server did not name, or named in a word this build does not know. */
export const STEP_NOT_RECORDED = 'step not recorded';

/** Why a renewed session is not verified (#5670), in fixed plain words: one per word the server sends. */
export const NOT_VERIFIED_REASONS: Readonly<Record<NotVerifiedWord, string>> = {
  'nothing-fair': 'its card held nothing fair to ask about',
  'no-record': 'no record says what its card showed',
  'not-judged': 'its answer could not be judged',
  'facts-unread': 'what its card showed could not be read',
  'switch-changed': 'the renewal switch was changed during the check',
  'no-live-check': 'it has not passed a live check',
};
/** A reason from a newer server, in a word this build does not know. */
export const NOT_VERIFIED_UNKNOWN = 'the check was not measured, and this page does not know the reason';

function notVerifiedReason(why: string): string {
  return isNotVerifiedWord(why) ? NOT_VERIFIED_REASONS[why] : NOT_VERIFIED_UNKNOWN;
}

/** Why the Overlord's renewed generation did not restore its rung: held below the chosen rung, or a cause binds it. */
function rungHeldWords(l: LadderWire): string {
  if (l.effectiveRung !== l.operatorRung) {
    return l.effectiveRung === 'chat'
      ? `the Overlord is held chat-only, not at your ${rungLabel(l.operatorRung)}`
      : `the Overlord is held at ${rungLabel(l.effectiveRung)}, not at your ${rungLabel(l.operatorRung)}`;
  }
  const first = l.binding[0];
  return `${first === undefined ? 'a cause' : causeWords(first.cause).text} still binds the Overlord's rung`;
}

/** What the request's outcome says before the generation's words, or null when the row says nothing of a request. */
function renewWords(row: RenewRow): { readonly text: string; readonly title: string } | null {
  switch (row.kind) {
    case 'requested': return { text: 'Requested', title: 'Renew now requested: waiting for the renewal.' };
    case 'renewed':
      return { text: 'Renewed', title: row.overlord
        ? 'Renewed: the new generation is live and the Overlord\'s rung is back where you set it.'
        : 'Renewed: the new generation is live.' };
    case 'not-verified': {
      const why = notVerifiedReason(row.why);
      return { text: `Renewed, not verified · ${why}`, title: `The new conversation is at work, and no check has verified it: ${why}. A later check can still verify it.` };
    }
    case 'not-restored': {
      // A rung read after the renewal says what is true now, whatever binds it, and never blames the renewal for a cause that
      // came later (review 6536 F6, D-10036); a degraded renewal is the renewal's own failure.
      if (row.why.kind === 'rung') {
        const why = rungHeldWords(row.why.ladder);
        return { text: `Not restored · ${why}`, title: `Normal operation is not restored now: ${why}.` };
      }
      const why = row.why.step === null ? STEP_NOT_RECORDED : STOP_STEP_WORDS[row.why.step];
      return { text: `Not restored · ${why}`, title: `The renewal did not restore normal operation: ${why}.` };
    }
    default: return null;
  }
}

/** The Renew now row's words (wave 410): the request's outcome, then the generation's own words. */
export function renewLine(generation: GenerationLine | null, row: RenewRow): GenerationLine | null {
  const words = renewWords(row);
  if (words === null) return generation;
  if (generation === null) return lineOf(words.text, words.title);
  const combined = lineOf(`${words.text} · ${generation.text}`, titles(words.title, generation.title));
  if (!generation.unverifiedReason) return combined;
  return { ...combined, unverifiedReason: generation.unverifiedReason, spoken: `${words.text}. ${words.title} ${generation.spoken}` };
}

/** Where the Overview section draws the words: on the Renew now row when it draws one, else a read-only line in its place. */
export function generationPlaceOf(acts: readonly Pick<SessionMenuEntry, 'id'>[]): 'renew-row' | 'line' {
  return acts.some((a) => a.id === 'session-renew') ? 'renew-row' : 'line';
}
