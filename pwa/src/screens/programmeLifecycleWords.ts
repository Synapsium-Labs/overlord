// The console's ONE reader of a programme's lifecycle (programme lifecycle spec §15: "read by one PWA reader (W6)"; built
// early by desktop polish wave 234 under the name and home W6 planned, by the coordinator's ruling). Ring L1: pure, no store,
// no component. It holds only what the programme screen's header needs: the shown state as a word, which of Pause, Resume or
// Reopen is offered, End (below) and Hand over (below). W6 extends this file (Repair, History); nothing else reads `lifecycle`.
//
// `GET /api/programmes` adds `lifecycle` to a row additively, so an older server sends none: that, and a word this build does
// not hold, read as null, which offers no door and draws no state word. Never folded into a lifecycle.
import { isArchivedRow, type FleetSession, type ReclaimRefuseCode } from '../../../shared/api';
import {
  PROGRAMME_LIFECYCLES, type ProgrammeDoorRefusal, type ProgrammeEndOutcome, type ProgrammeLifecycle, type ProgrammeStateEdge,
} from '../../../shared/programmeLifecycle';
import { presenceOf } from '../fleet/presence';
import { isOneOf, isRecord } from '../lib/wire';

/** A row's shown lifecycle, or null when it carries none this build can read (an older server, or a newer word). */
export function lifecycleOf(row: unknown): ProgrammeLifecycle | null {
  return isRecord(row) && isOneOf(PROGRAMME_LIFECYCLES, row.lifecycle) ? row.lifecycle : null;
}

/** The body of `POST /api/programmes/:slug/state` this console sends (`programmeLifecycleRoutes.ts`' `parseEdge`): an edge and
 *  its why, and for an end its outcome and whether to abandon the open runs first. `abandonRuns` rides only an Abandoned end,
 *  because the decider (`programmeEdgePolicy.ts#endOver`) refuses a Done end over open runs whatever it says. Repair is W6's. */
export type ProgrammeStateBody =
  | { readonly edge: Extract<ProgrammeStateEdge, 'pause' | 'resume' | 'reopen'>; readonly why: string }
  | { readonly edge: 'end'; readonly outcome: Extract<ProgrammeEndOutcome, 'done'>; readonly why: string }
  | { readonly edge: 'end'; readonly outcome: Extract<ProgrammeEndOutcome, 'abandoned'>; readonly abandonRuns?: boolean; readonly why: string };

/** The one-edge door the header offers for a lifecycle (spec §5's pause, resume and reopen rows): Pause while the programme can
 *  still run, Resume while it is paused, Reopen once it has ended, and nothing while its stored state is unreadable (repair is
 *  W6's). End is a door of its own (`endOffered`, below), drawn beside this one. */
export type LifecycleOfferEdge = Extract<ProgrammeStateEdge, 'pause' | 'resume' | 'reopen'>;
const OFFER: Readonly<Record<ProgrammeLifecycle, LifecycleOfferEdge | null>> = {
  open: 'pause', active: 'pause', idle: 'pause', paused: 'resume', done: 'reopen', abandoned: 'reopen', unknown: null,
};
export const lifecycleOffer = (l: ProgrammeLifecycle | null): LifecycleOfferEdge | null =>
  l === null || !Object.hasOwn(OFFER, l) ? null : OFFER[l];

/** Whether an edge asks the account gate's step-up (spec §14's credential rule, the server's `OPERATOR_DOOR_CREDENTIALS` in
 *  `programmeEdgePolicy.ts`): a pause works while sign-in is dark; every other edge changes whether a programme runs or lives,
 *  so it runs through the step-up and a `step-up-required` refusal shows the step. */
const STEPS_UP: Readonly<Record<ProgrammeStateEdge, boolean>> = { pause: false, resume: true, end: true, reopen: true, repair: true };
export const edgeStepsUp = (edge: ProgrammeStateEdge): boolean => STEPS_UP[edge];

/** The state door's refusals to Pause, Resume, Reopen and End, one plain sentence per word `POST /api/programmes/:slug/state`
 *  answers (review 4952 F3): the door's own table (`PROGRAMME_DOOR_REFUSALS`), the ledger's `programme-ended`, the account
 *  gate's `auth-off` (a stepped-up edge while sign-in is dark), and the route's own `not-configured` (no coordination store) and
 *  `bad-request` (an edge the decider does not decide; wave 234's second review, F7). Never the item doors' words: their
 *  `programme-ended` says to dismiss an item.
 *  `step-up-required` is the step-up's to show and `unauthenticated` the sign-in's, so neither has a sentence here; any other
 *  word (an open run's own refusal, when an Abandoned end abandons its runs first) reads through `apiErrorText`. */
export const PROGRAMME_STATE_REFUSAL_TEXT: Readonly<Record<
  Extract<ProgrammeDoorRefusal, 'not-paused' | 'not-ended' | 'programme-runs-open' | 'why-required' | 'programme-provisional'
    | 'programme-unknown' | 'unknown-programme'>
  | 'programme-ended' | 'auth-off' | 'not-configured' | 'bad-request', string>> = {
  'programme-ended': 'This programme has already ended. Refresh to see its state.',
  'not-paused': 'This programme is not paused, so there is nothing to resume. Refresh to see its state.',
  'not-ended': 'This programme has not ended, so there is nothing to reopen. Refresh to see its state.',
  'programme-runs-open': 'This programme still has open runs, so it was not ended. Close them first, or end it as Abandoned '
    + 'and abandon its open runs.',
  'why-required': 'Say in one line why, then try again.',
  'programme-provisional': 'This programme is still a placeholder: it is filed or withdrawn, never paused, resumed or ended.',
  'programme-unknown': 'This programme\'s stored state cannot be read, so it cannot be paused or ended until it is repaired.',
  'unknown-programme': 'There is no programme by this name any more. Go back to Fleet and open it again.',
  'auth-off': 'Resuming, reopening or ending a programme needs sign-in, which is off on this console.',
  'not-configured': 'This console cannot change a programme\'s state: its coordination store is not running.',
  'bad-request': 'This console asked for a change the server does not make here. Refresh and try again.',
};

// END: the header's door to the state door's `end` edge (spec §5's end row), behind the step-up. The decider
// (`programmeEdgePolicy.ts#endOver`) ends a programme with no open run as Done or Abandoned; over open runs it refuses
// `programme-runs-open` unless the end is Abandoned and asks to abandon them (`abandonRuns`), and then the door abandons each
// open run first, through the abandon door's own decision, and ends the programme after. The sheet offers exactly those
// three choices, and starts on none: never a guess.

/** Whether the header offers End: on a programme that has not ended and whose stored state reads (`open`, `active`, `idle` and
 *  `paused` are stored `active` or `paused`, the decider's two live states); never on an ended or unknown one (the door refuses
 *  `programme-ended` and `programme-unknown`), and never on a row with no lifecycle (an older server). Active too, beyond spec
 *  §6's table (D-9806): the decider ends it as Abandoned over its open runs, which the sheet's third choice asks. */
const END: Readonly<Record<ProgrammeLifecycle, boolean>> = {
  open: true, active: true, idle: true, paused: true, done: false, abandoned: false, unknown: false,
};
export const endOffered = (l: ProgrammeLifecycle | null): boolean => l !== null && Object.hasOwn(END, l) && END[l];

/** The End sheet's three choices: the server's two outcomes (`ProgrammeEndOutcome`), and Abandoned over its open runs. */
export const END_CHOICES = ['done', 'abandoned', 'abandon-runs'] as const;
export type EndChoice = (typeof END_CHOICES)[number];

/** The End button and sheet's words. */
export const END_TEXT = {
  button: 'End programme',
  title: (title: string) => `End ${title}?`,
  consequence: 'Ending releases its coordinator. Done or Abandoned ends it only when none of its runs is open: the server '
    + 'refuses it otherwise. The third choice ends it over open runs: the server abandons each open run first, then ends the '
    + 'programme as Abandoned. Reopen undoes the end, never an abandoned run.',
  outcome: 'Outcome',
  choices: {
    done: 'Done: its work is finished',
    abandoned: 'Abandoned: stop it here',
    'abandon-runs': 'Abandoned, and abandon its open runs',
  } satisfies Readonly<Record<EndChoice, string>>,
  stepUpSubject: 'ending a programme',
} as const;

/** The state door's body for a choice and its why: only the third choice names `abandonRuns`. */
export function endBody(choice: EndChoice, why: string): ProgrammeStateBody {
  switch (choice) {
    case 'done': return { edge: 'end', outcome: 'done', why };
    case 'abandoned': return { edge: 'end', outcome: 'abandoned', why };
    case 'abandon-runs': return { edge: 'end', outcome: 'abandoned', abandonRuns: true, why };
  }
}

/** The state word, one per lifecycle; a word a newer server adds reads as itself. */
const WORD: Readonly<Record<ProgrammeLifecycle, string>> = {
  open: 'Open', active: 'Active', idle: 'Idle', paused: 'Paused', done: 'Done', abandoned: 'Abandoned', unknown: 'State unknown',
};
export const lifecycleWord = (l: ProgrammeLifecycle): string => (Object.hasOwn(WORD, l) ? WORD[l] : l);

// HAND OVER (D-9495): the header's door to `POST /api/programmes/:slug/coordinator`, the
// operator's hand-over, behind the account gate's step-up. Handing a programme to the session it is already bound to is the
// repair after a renewal moved that session to a new conversation: the door binds the session's current one.

/** The Hand over button and sheet's words. */
export const HAND_OVER_TEXT = {
  button: 'Hand over',
  title: (title: string) => `Hand over ${title}?`,
  consequence: 'The session you choose becomes this programme\'s coordinator, and its runs are handed to it. Choosing the '
    + 'current coordinator again binds that session\'s current conversation, which mends the programme after a renewal.',
  to: 'To session',
  none: 'Choose a session',
  stepUpSubject: 'handing over a programme',
} as const;

/** Whether the header offers Hand over: on every lifecycle but an ended one (the door refuses `programme-ended`: reopen
 *  first), and never on a row with no lifecycle (an older server). */
const HAND_OVER: Readonly<Record<ProgrammeLifecycle, boolean>> = {
  open: true, active: true, idle: true, paused: true, unknown: true, done: false, abandoned: false,
};
export const handOverOffered = (l: ProgrammeLifecycle | null): boolean => l !== null && Object.hasOwn(HAND_OVER, l) && HAND_OVER[l];

/** The session a row says the programme is bound to, or null when it names none (no binding, or an older server). The
 *  stored binding (`boundSession`, D-9495) first, whatever the line reads: a renewed coordinator's line reads
 *  `no-coordinator`, and that is the programme the Hand over sheet mends; an older server's `coordinator` otherwise. */
export function boundCoordinatorOf(row: unknown): string | null {
  if (!isRecord(row)) return null;
  if (typeof row.boundSession === 'string' && row.boundSession !== '') return row.boundSession;
  return typeof row.coordinator === 'string' && row.coordinator !== '' ? row.coordinator : null;
}

/** The sessions the Hand over sheet lists, by id: every session that is not dead (`presenceOf`), not archived
 *  (`isArchivedRow`) and, when the programme's project is known, in that project (the door refuses another project's
 *  session `project-mismatch`); the door's own ladder decides the rest. It starts on the bound coordinator when that session is
 *  listed, and on none otherwise: never a guess. */
export function handOverChoices(
  sessions: readonly (Pick<FleetSession, 'id' | 'bucket'> & Partial<Pick<FleetSession, 'presence' | 'project'>>)[], coordinator: string | null,
  project: string | null = null,
): { readonly ids: readonly string[]; readonly initial: string | null } {
  const ids = sessions.filter((s) => !isArchivedRow(s) && presenceOf(s) !== 'dead' && (project === null || s.project === project))
    .map((s) => s.id).sort();
  return { ids, initial: coordinator !== null && ids.includes(coordinator) ? coordinator : null };
}

/** The hand-over door's refusals, one sentence per word it answers: its own (`why-required`, the lifecycle's
 *  `programme-ended`, `unknown-programme`), the heir's ladder (the server's `sendReclaimRefusal`, sent as
 *  `error` or as `refused`), and the account gate's `auth-off`. `step-up-required` is the step-up's to show and
 *  `unauthenticated` the sign-in's, so neither has a sentence here. */
export const HAND_OVER_REFUSAL_TEXT: Readonly<Record<
  | 'why-required' | 'programme-ended' | 'programme-provisional' | 'unknown-programme' | 'unknown-session' | 'unknown-run' | 'registry-unmeasurable'
  | 'run-unreadable' | 'owns-another-programme' | 'overlord-not-a-coordinator' | 'unmeasured' | 'bad-session' | 'bad-session-id'
  | 'project-mismatch' | ReclaimRefuseCode | 'auth-off' | 'not-configured' | 'bad-request', string>> = {
  'why-required': 'Say in one line why, then try again.',
  'programme-ended': 'This programme has ended, so it has no coordinator to hand over. Reopen it first.',
  'programme-provisional': 'This programme is still a placeholder, so it has no coordinator to hand over. File it first.',
  'unknown-programme': 'There is no programme by this name any more. Go back to Fleet and open it again.',
  'unknown-session': 'That session is not in the registry. Refresh and choose a running session.',
  'unknown-run': 'One of this programme\'s runs is gone. Refresh and try again.',
  'registry-unmeasurable': 'The session registry could not be read, so nothing was handed over. Try again.',
  'run-unreadable': 'This programme\'s runs could not be read, so nothing was handed over. Try again.',
  'owns-another-programme': 'That session already coordinates another programme, and one coordinator owns one programme.',
  'overlord-not-a-coordinator': 'The Overlord never coordinates a programme. Choose another session.',
  'unmeasured': 'This console could not tell whether that session is the Overlord, so nothing was handed over. Try again.',
  'bad-session': 'The programme\'s current coordinator has a session id the registry cannot hold. Choose a session from the list.',
  'bad-session-id': 'That is not a session id the registry can hold. Choose a session from the list.',
  'project-mismatch': 'That session works in another project than this programme\'s runs. Choose a session in the same project.',
  'claimant-alive': 'Another running session holds this programme\'s runs, so they were not handed over.',
  'no-claimant': 'Nothing holds this programme\'s runs to hand over. Refresh to see the programme.',
  'heir-is-a-worker': 'That session is a worker on a run, not a coordinator. Choose another session.',
  'auth-off': 'Handing over a programme needs sign-in, which is off on this console.',
  'not-configured': 'This console cannot hand over a programme: its coordination store is not running.',
  'bad-request': 'This console asked for a change the server does not make here. Refresh and try again.',
};

/** The sentence for a refused hand-over's answer body, or null for a word without one: the door answers its own words and
 *  the gate's under `error`, and some of the heir ladder's under `refused` (`refuseReclaim`, `refuseRun`), so both are read.
 *  A refusal that names the session behind it (`by`) says it after the sentence, as the resume sheet does. */
export function handOverRefusalText(body: unknown): string | null {
  if (!isRecord(body)) return null;
  const word = typeof body.error === 'string' ? body.error : typeof body.refused === 'string' ? body.refused : null;
  if (word === null || !Object.hasOwn(HAND_OVER_REFUSAL_TEXT, word)) return null;
  const sentence = HAND_OVER_REFUSAL_TEXT[word as keyof typeof HAND_OVER_REFUSAL_TEXT];
  return typeof body.by === 'string' && body.by !== '' ? `${sentence} — ${body.by}` : sentence;
}
