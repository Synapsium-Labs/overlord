// The Flows screen's words for assistive tech (flows design 2026-11-19 §9, wave 5a), and for the account gate's answers
// to a Flows write (Kit wave 15 PR A). Ring L1: pure, no store, no DOM.
import type { FlowBlock, FlowMoveMapping,FlowMovePreview, FlowMoveView } from '../../../shared/flows';
import { reviveFlowNeedsView, type FlowDefaultNeedsView, type FlowNeed, type FlowNeedsView } from '../../../shared/kit';
import type { FlowDoorRefusal, KitDoorRefusal } from '../../../shared/refusal';
import { ApiError } from '../lib/apiError';
import { refusalText } from '../lib/refusalWords';
import { KIND_WORD } from './flowEdits';
import type { LiveHere } from './flowCanvas';

/** The account gate's refusals of a Flows write, said in words after "Not saved:", "Not published:" and the like. Since Kit
 *  wave 15 every Flows write asks the gate, so a dark console refuses each one `auth-off`. `step-up-required` is not here:
 *  the screen shows the step for it (`flowStepNote`). Keyed by code for `refusalText`, the one code-to-text reader
 *  (ARCH-13b; review 4863 F3). */
export const FLOW_GATE_TEXT: Readonly<Record<'auth-off' | 'unauthenticated' | 'insecure-origin' | 'step-up-locked', string>> = {
  'auth-off': 'sign-in is off on this console, and only a signed-in operator can change a flow',
  'unauthenticated': 'you are not signed in, and only a signed-in operator can change a flow',
  'insecure-origin': 'this console is not served over HTTPS, so it refuses every change to a flow',
  'step-up-locked': "Confirm it's you is locked on this device after too many tries; sign out and sign in again",
};

/** The code a Flows write is refused with when the version's packages alone overflow the kit route (kit-flow-budget-1), picked from
 *  its own union in `shared/refusal.ts`, so renaming the code there fails to compile here. */
const FLOW_TOO_LARGE: Readonly<Pick<Record<FlowDoorRefusal, string>, 'flow-too-large'>> = { 'flow-too-large': 'flow-too-large' };

/** A refusal's word, with the server's detail when it sent one ("conflict: the draft breaks the flow rules"); the pinned
 *  delete's own word is said in words instead ("it is pinned by 1 programme, and a pinned flow is kept", D-9211). It moved here
 *  from the screen (Kit wave 18) so the programmes hook and the screen say a failure alike. */
export const failWord = (e: unknown, gateText: Readonly<Record<string, string>> = FLOW_GATE_TEXT): string => {
  const detail = e instanceof ApiError ? (e.body as { detail?: unknown } | null)?.detail : undefined;
  const word = e instanceof Error ? e.message : String(e);
  // The account gate's refusals (Kit wave 15 PR A), said in words; the move's own door says them for a move (Kit wave 17).
  const gate = refusalText(e, gateText);
  if (gate !== null) return gate;
  if (typeof detail !== 'string' || detail === '') return word;
  // The pinned delete's own word (D-9211): said in words, since the detail already counts the programmes.
  if (word === 'flow-pinned') return `it is ${detail}, and a pinned flow is kept`;
  // kit-flow-budget-1: the detail is the whole sentence ("this version's packages alone make a kit of ..."), so no code goes in front.
  return word === FLOW_TOO_LARGE['flow-too-large'] ? detail : `${word}: ${detail}`;
};

/** The programmes read answered with no list: a failed read, said after "The programmes could not be read:". */
export const FLOW_PROGRAMMES_NO_LIST = 'the answer carried no list of programmes';
/** A hide or unhide answered with no list of hidden templates: a failed act, said after "Not hidden:" or "Still hidden:". */
export const FLOW_HIDDEN_NO_LIST = 'the answer carried no list of hidden templates';
/** The answer's list held an entry that is not a programme, so none of it can be trusted: a failed read too. */
export const FLOW_PROGRAMMES_BAD_ROW = 'the answer held a programme that could not be read';

/** A read that failed after a good one: the rows stay on screen, and this line says they may be old. */
export const flowProgrammesStale = (why: string): string => `Not read again: ${why}. What is shown may be out of date.`;

/** The same refusals for the Move to vN door (Kit wave 17): the act moves a programme's flow pin, never changes a flow. */
export const FLOW_MOVE_GATE_TEXT: Readonly<Record<keyof typeof FLOW_GATE_TEXT, string>> = {
  'auth-off': "sign-in is off on this console, and only a signed-in operator can move a programme's flow pin",
  'unauthenticated': "you are not signed in, and only a signed-in operator can move a programme's flow pin",
  'insecure-origin': "this console is not served over HTTPS, so it refuses every move of a programme's flow pin",
  'step-up-locked': FLOW_GATE_TEXT['step-up-locked'],
};

/** What the step names when a move was refused `step-up-required`: "Changing <this> needs a fresh check that it's you." */
export const FLOW_STEP_SUBJECT_FLOW = 'this flow';
export const FLOW_STEP_SUBJECT_MOVE = "which version of a flow a programme follows";

/** The row's own line when the apply was refused `step-up-required`: the step itself is drawn in the editor's note above. */
export const FLOW_MOVE_STEP_ECHO = "Confirm it's you in the note above, then press Confirm the move again.";

/** The note beside the step when an act was refused `step-up-required`: nothing was changed, and the act is pressed again
 *  after the check (the step never sends it by itself, `useStepUp`'s rule). */
export const flowStepNote = (act: string): string => `Nothing changed yet. Confirm it's you, then press ${act} again.`;

/** A publish refused `superseded` (D-9306): the stored draft is no longer the one on screen, so nothing was published and the
 *  page reads the draft again. */
export const FLOW_SUPERSEDED_NOTE =
  'Not published: the draft changed since this page read it. It has been read again; check it, then publish.';

/** The publish refusals the editor answers by reading the draft again, keyed by code for `refusalText` (ARCH-13b: never a
 *  literal comparison of the code). */
export const FLOW_PUBLISH_REREAD_TEXT: Readonly<Record<'superseded', string>> = { superseded: FLOW_SUPERSEDED_NOTE };

/** A `superseded` publish whose re-read came back while text typed since the request left was on screen (review 4863 F4):
 *  the typed text stays, unsaved, over the stored draft that was read. */
export const FLOW_SUPERSEDED_KEPT_NOTE =
  'Not published: the draft changed since this page read it. What you typed since is kept, not saved; saving it replaces the stored draft.';

/** A `superseded` publish whose re-read failed: the editor keeps what is on screen and says the draft changed. */
export const flowSupersededUnreadNote = (why: string): string =>
  `Not published: the draft changed since this page read it, and it could not be read again (${why}). What is on screen is kept.`;

/** What the engine did with a programme's last reported outcome (Kit wave 15, B6), said from the entry it recorded at report
 *  time: `sent <role> <session> mail <id>`, `held <why>`, `shadow`, `observe <step>` or `measure <gate>`. A send names the role
 *  only, never the session or the mail. An observe or measure next is the run machine's or the server's, so nothing was sent;
 *  an absent entry (an older server) and a word this page does not know read the same way, because doubt never claims a send. */
export function flowEntryWords(entered: string | undefined): string {
  const [word = '', ...rest] = (entered ?? '').trim().split(/\s+/);
  if (word === 'sent' && rest.length > 0) return `sent to ${rest[0]}`;
  if (word === 'held') return rest.length === 0 ? 'held' : `held: ${rest.join(' ')}`;
  if (word === 'raised' && rest[0] === 'approval' && rest[1] === 'item' && rest.length === 3) return `asked you (item ${rest[2]})`;
  return 'recorded, not sent';
}

/** The newest outcome's line (Kit wave 17, M2): the operator's own tick on an approval gate reads "You answered <gate> → <outcome>",
 *  the gate by its title, else its id; a coordinator's report, and an older server's row that names no `by`, read as they always
 *  did, "Last reported", with what the flow would do. */
export function flowLastOutcomeWords(last: { blockId: string; blockTitle?: string | null; outcome: string; wouldSend: string; by?: 'operator' | 'coordinator' }): string {
  const block = last.blockTitle ?? last.blockId;
  if (last.by === 'operator') return `You answered ${block} → ${last.outcome}`;
  return `Last reported: ${block} → ${last.outcome}; the flow would ${flowWouldWords(last.wouldSend)}`;
}

/** What the flow would do after the last report, said from the shadow verdict (`wouldSend`, Kit wave 16): `raise approval
 *  <block> options=<o1>,<o2>` is an ask to the operator (nothing is raised in Shadow, so the coordinator reports the step after
 *  the gate), and `hold approval <block> outcomes=<n>` a gate with more outcomes than an item offers. Any other verdict reads
 *  as it is. */
export function flowWouldWords(wouldSend: string): string {
  const raise = /^raise approval (\S+) options=(.+)$/.exec(wouldSend);
  if (raise !== null) {
    return `ask you at ${raise[1]} (${raise[2]!.split(',').join(', ')}); your answer settles its item and the coordinator confirms nothing; in Shadow nothing is raised, so the coordinator reports the step after the gate`;
  }
  const hold = /^hold approval (\S+) outcomes=(\d+)$/.exec(wouldSend);
  if (hold !== null) return `ask you at ${hold[1]}, but its ${hold[2]} outcomes are more than an item offers, so it would hold`;
  return wouldSend;
}

/** Whether the coordinator went where the flow led (Kit wave 15, B6): `block` is the newest report's block (its title, or its
 *  id on an older server), `reportedId` its id, and `priorNext` the step the flow led to at the report before it. Null when
 *  no earlier report is on record, so there is nothing to compare, and null when the operator moved the programme at or
 *  after that earlier report (`flowMovedSince`): `priorNext` is where the flow led at the earlier report, and a move since
 *  placed the programme elsewhere, so the newest report followed the operator, not the flow. */
export function flowPriorWords(priorNext: string | undefined, reportedId: string, block: string, movedSince = false): string | null {
  if (priorNext === undefined || movedSince) return null;
  return `the coordinator then reported ${block}, ${priorNext === reportedId ? 'as the flow led' : 'not where the flow led'}`;
}

/** Whether the operator moved the programme at or after the PRIOR report (`priorAt`): any move with `at >= priorAt`. The tie
 *  goes to the move, as the server's `ledBlockOf` gives it, so the line is not judged. */
export function flowMovedSince(priorAt: number, moves: readonly FlowMoveView[] | undefined): boolean {
  return moves !== undefined && moves.some((m) => m.at >= priorAt);
}

/** Kit wave 17: the offer to move a programme to the flow's newest version. */
export const flowMoveOfferWord = (newest: number): string => `Move to v${newest}`;

/** Where the programme is now, and which fact places it: a coordinator's last report, or its runs. `title` is null when the
 *  step's title could not be read, so the id is said instead. */
export function flowMoveCurrentWords(current: FlowMovePreview['current']): string {
  if (current === null) return 'It is not on a step yet.';
  const at = current.title ?? current.blockId;
  return `Now at ${at}, where ${current.source === 'report' ? "its coordinator's last report places it" : 'its runs place it'}.`;
}

/** Where it lands on version `to`: the same step, where its runs place it, or a step the operator picks. */
export function flowMoveMappingWords(mapping: FlowMoveMapping, to: number): string {
  if (mapping.kind === 'maps') return `It lands on ${mapping.title}, the step it is at now.`;
  if (mapping.kind === 'run') return `It lands where its runs place it on v${to}: ${mapping.position.why}.`;
  return `The step it is at is not in v${to}. Pick the step it lands on.`;
}

/** The preview's own labels: the pick's field and its empty choice, and the act that applies the move. */
export const FLOW_MOVE_PICK_LABEL = 'Step it lands on';
export const FLOW_MOVE_PICK_NONE = 'Pick a step';
export const FLOW_MOVE_CONFIRM = 'Confirm the move';

export const FLOW_MOVE_LOADING = 'Loading…';
export const FLOW_MOVE_CLOSE = 'Close';
export const FLOW_MOVE_CANCEL = 'Cancel';
export const FLOW_MOVE_BEFORE = 'Before';
export const FLOW_MOVE_AFTER = 'After';
/** A refused preview or apply, said after its prefix with the server's detail. */
export const flowMoveNotPreviewed = (why: string): string => `Not previewed: ${why}`;
export const flowMoveNotMoved = (why: string): string => `Not moved: ${why}`;
/** Kit wave 18: hiding a template from the Flows list. Hiding changes the list only; a hidden template stays usable. */
export const FLOW_TEMPLATE_HIDE = 'Hide';
export const FLOW_TEMPLATE_UNHIDE = 'Unhide';
export const FLOW_TEMPLATES_ALL_HIDDEN = 'Every template is hidden.';
export const flowTemplateHideName = (title: string): string => `Hide the template ${title}`;
export const flowTemplateUnhideName = (title: string): string => `Unhide the template ${title}`;
export const flowShowHiddenWord = (n: number): string => `Show hidden (${n})`;
/** What a successful hide or unhide says, in the list's polite status line. */
export const flowTemplateHiddenWords = (title: string): string => `${title} is hidden.`;
export const flowTemplateUnhiddenWords = (title: string): string => `${title} is back in the list.`;
/** A refused hide or unhide, said after its prefix with the server's detail. */
export const flowTemplateNotHidden = (why: string): string => `Not hidden: ${why}`;
export const flowTemplateNotUnhidden = (why: string): string => `Still hidden: ${why}`;
/** The accessible names that tell each older row's move apart: the programme's title is in every one. */
export const flowMoveOfferName = (newest: number, title: string): string => `${flowMoveOfferWord(newest)}, ${title}`;
export const flowMoveConfirmName = (title: string): string => `${FLOW_MOVE_CONFIRM}, ${title}`;
export const flowMoveCancelName = (title: string): string => `${FLOW_MOVE_CANCEL} the move, ${title}`;
export const flowMoveCloseName = (title: string): string => `${FLOW_MOVE_CLOSE} the preview, ${title}`;

export const FLOW_MOVE_NO_CHANGED = 'No step has a changed prompt.';
export const FLOW_MOVE_NO_REMOVED = 'No step is removed.';

/** One move of a programme's pin, as its row's history says it. A null step is the runs' placement, never a step's id. */
export function flowMoveHistoryWords(m: FlowMoveView): string {
  const head = `Moved from v${m.from} to v${m.to}`;
  return m.toBlock === null ? `${head}, where its runs place it` : `${head}, at ${m.toBlock}${m.picked ? ' (picked)' : ''}`;
}

/** Who stands on a step, said once: "1 programme here: A" or "2 programmes here: A, B". The step's accessible name and its
 *  `<title>` both use it. */
export const flowHereWords = (here: LiveHere): string =>
  `${here.titles.length} programme${here.titles.length === 1 ? '' : 's'} here: ${here.titles.join(', ')}`;

/** A movable step's accessible name: the step's own text (its kind, whether it is ccrc's locked one, its title and its role),
 *  then how to move it. The button's name replaces its children's text, so everything the step shows is said here. A diagram
 *  that cannot move a step (`movable` false: it selects and connects only) does not offer the arrow keys. */
export function stepButtonName(b: Pick<FlowBlock, 'kind' | 'title' | 'role'>, here?: LiveHere, movable = true): string {
  const locked = b.kind === 'protocol' ? ', locked' : '';
  // Kit wave 18: the programmes standing on the step, said before the key hint.
  const who = here === undefined || here.titles.length === 0 ? '' : `, ${flowHereWords(here)}`;
  return `${b.title}, ${KIND_WORD[b.kind].toLowerCase()}${locked}, ${b.role}${who}${movable ? ': arrow keys move it' : ''}`;
}

/** Kit wave 18, task 6: connecting one step's outcome to another on the canvas. A handle's name says which outcome of which
 *  step it connects, and where that outcome leads now (`to` null: nowhere yet). */
export const flowHandleName = (outcome: string, from: string, to: string | null): string =>
  `Connect ${outcome} from ${from}; it leads to ${to ?? 'nowhere yet'}`;
/** The status line while a connection waits for its step. */
export const flowConnectingWords = (outcome: string, from: string): string =>
  `Connecting ${outcome} from ${from}. Press a step to lead it there, or Escape to cancel.`;
/** The status line while a pointer drag from a handle is live: a release connects (Kit wave 18, fix round 2: F6). */
export const flowDraggingWords = (outcome: string, from: string): string =>
  `Connecting ${outcome} from ${from}. Release over a step to lead it there, or Escape to cancel.`;
/** The status line after a connection: the editor's edit has been made. */
export const flowConnectedWords = (outcome: string, from: string, to: string): string => `${outcome} from ${from} now leads to ${to}.`;
export const FLOW_CONNECT_CANCELLED = 'Not connected.';
export const FLOW_CONNECT_MISSED = 'Not connected: release over a step.';

// Kit wave 19, task 7: what a flow needs from the kit store, and the plugin templates beside the built-in ones.

/** The plugin count a flow needs from the kit store: "Needs 2 plugins." */
export const flowNeedsLine = (needs: readonly FlowNeed[]): string => `Needs ${needs.length} plugin${needs.length === 1 ? '' : 's'}.`;

/** Where a need sentence is read: the Flows editor (the default) or the Kit page. Only the clause that points the operator at the
 *  place to mend it varies, so the page the reader is on never sends them to itself. */
export type FlowNeedPlace = 'flows' | 'kit';

/** The pointer clause of a need sentence, by place. It ends the sentence, full stop included. */
const NEED_POINTER: Readonly<Record<FlowNeedPlace, { seed: string; untrusted: string; ambiguous: string; otherVersion: string }>> = {
  flows: { seed: ': apply the seed on the Kit page.', untrusted: ': trust it on the Kit page.', ambiguous: ': name one under Plugins.', otherVersion: ': change or drop the version under Plugins.' },
  kit: { seed: '.', untrusted: '.', ambiguous: ': name one in Flows, under Plugins.', otherVersion: ': change or drop the version in Flows, under Plugins.' },
};

/** One need, in a sentence: what the kit store lacks of the plugin, and where the operator mends it (`at`: the place it is read in).
 *  The one table of the sentences, read in both places. A store never seeded is mended by the seed (review 6213 F1). */
export function flowNeedWords(n: FlowNeed, at: FlowNeedPlace = 'flows'): string {
  const pointer = NEED_POINTER[at];
  if (n.why === 'absent') return `${n.package} is not in the kit store. Installing a package is not available yet.`;
  if (n.why === 'not-seeded') return `${n.package} is not in the kit store, which is not seeded yet${pointer.seed}`;
  if (n.why === 'untrusted-source') return `${n.package}'s source${n.source === null ? '' : `, ${n.source},`} is not trusted${pointer.untrusted}`;
  if (n.why === 'other-version') return `The kit store holds ${n.package} at another version${pointer.otherVersion}`;
  const from = n.candidates ?? [];
  return from.length === 0 ? `${n.package} is offered by more than one source${pointer.ambiguous}`
    : `${n.package} is offered by ${from.length === 2 ? 'two' : from.length} sources (${from.join(', ')})${pointer.ambiguous}`;
}

export const FLOW_OPEN_KIT = 'Open Kit';

/** A needs read says what it says in one line: the count, nothing for none, or why the kit store could not be read. With a `version`
 *  the count is that version's ("v3 needs 2 plugins."), so a refusal of a version never poses as the draft's own needs. */
export function flowNeedsViewLine(view: FlowNeedsView, version?: number): string {
  if (view.state === 'unreadable') {
    return view.detail === '' ? 'The kit store could not be read, so what this flow needs is not known.' : `The kit store could not be read: ${view.detail}`;
  }
  if (view.needs.length === 0) return '';
  return version === undefined ? flowNeedsLine(view.needs) : `v${version} needs ${view.needs.length} plugin${view.needs.length === 1 ? '' : 's'}.`;
}

/** The line under "New programmes pin this flow's newest version." (plan D-9837): the newest version no longer served by the kit store,
 *  which new programmes are pinned to anyway; why the store could not be read; or why that version could not be had. Nothing for
 *  no needs and for an older server. */
export function flowDefaultNeedsLine(view: FlowDefaultNeedsView | undefined, version: number): string {
  if (view === undefined) return '';
  // Review 6213 F2: the newest version could not be had, which is the flow's failure, not the kit store's.
  if (view.state === 'version-unreadable') return `What v${version} needs is not known: ${view.detail}`;
  if (view.state === 'unreadable') return flowNeedsViewLine(view);
  const n = flowNeedsViewLine(view, version);
  return n === '' ? '' : `${n.slice(0, -1)}: new programmes are pinned to it anyway.`;
}

/** Whether the default's line offers Open Kit: for what the kit store says, never for a version that could not be had, which the
 *  Kit page cannot mend (review 6213 F2). */
export const flowDefaultNeedsOpensKit = (view: FlowDefaultNeedsView): boolean => view.state !== 'version-unreadable';

/** Whether Publish waits: the draft is saved (a dirty draft saves first, and the save's answer decides) and the kit store cannot
 *  serve it, or could not be read. An older server sends no reading, which gates nothing. */
export const flowPublishGated = (needs: FlowNeedsView | undefined, dirty: boolean): boolean =>
  !dirty && needs !== undefined && (needs.state === 'unreadable' || needs.needs.length > 0);

/** The two codes a Flows write is refused with when the kit store cannot serve the flow (Kit wave 19), each in a table of its own
 *  so `refusalText` alone tells them apart and no branch compares a code to a literal (ARCH-13b's ratchet): `needs-packages` (409,
 *  carrying the needs) and `store-unreadable` (503, carrying the reason). Each key is picked from its code's own union in
 *  `shared/refusal.ts`, so renaming the code there fails to compile here (review 6213 F13). */
const FLOW_NEEDS_PACKAGES: Readonly<Pick<Record<FlowDoorRefusal, string>, 'needs-packages'>> = { 'needs-packages': 'needs-packages' };
const FLOW_STORE_UNREADABLE: Readonly<Pick<Record<KitDoorRefusal, string>, 'store-unreadable'>> = { 'store-unreadable': 'store-unreadable' };

/** A refused Publish, "Use for new programmes" or move read as a needs view: the needs the 409 carries, or the 503's reason. Null
 *  for any other refusal, and for a 409 whose needs do not read, which the caller says in its ordinary words. */
export function flowRefusalNeeds(e: unknown): FlowNeedsView | null {
  if (refusalText(e, FLOW_STORE_UNREADABLE) !== null) {
    const detail = ((e as ApiError).body as { detail?: unknown }).detail;
    return { state: 'unreadable', detail: typeof detail === 'string' ? detail : '' };
  }
  if (refusalText(e, FLOW_NEEDS_PACKAGES) === null) return null;
  // The one shared reader: an unknown `why` does not revive, and a 409 that names no need is no needs view.
  const view = reviveFlowNeedsView({ state: 'read', needs: ((e as ApiError).body as { needs?: unknown }).needs });
  return view !== null && view.state === 'read' && view.needs.length > 0 ? view : null;
}

/** Why a write was refused for the kit store, said after "Not published:", "Not changed:" and "Not moved:"; the needs themselves
 *  are said under the action row. */
export const flowNeedsRefusedWhy = (view: FlowNeedsView): string =>
  view.state === 'unreadable' ? 'the kit store could not be read' : 'the kit store cannot serve this flow';

/** What the Plugins section says it is for, and its two lists. */
export const FLOW_PLUGINS_PURPOSE =
  "The plugins this flow needs. A skill step names its plugin; list one here to say which source it comes from.";
export const FLOW_PLUGINS_FROM_STEPS = 'From steps';
export const FLOW_PLUGINS_LISTED = 'Listed';
export const FLOW_PLUGINS_NONE_STEPS = 'No step names a plugin.';
export const FLOW_PLUGINS_NONE_LISTED = 'None listed.';
/** The status line when an Add names a package and source the list already holds: nothing is added, and the fields stay as typed. */
export const FLOW_PLUGIN_ALREADY_LISTED = 'Already listed.';

/** One listed requirement, as the kit store names it: `<package>@<source>`, then the version when the flow cares. */
export const flowRequirementWords = (r: { readonly package: string; readonly source: string; readonly version?: string }): string =>
  `${r.package}@${r.source}${r.version === undefined ? '' : ` ${r.version}`}`;

/** The chip on a template a package contributes: the package and its version. */
export const flowTemplatePackageWords = (p: { readonly name: string; readonly version: string }): string => `from ${p.name} ${p.version}`;

/** The Templates section's line when the server took none of some package templates. */
export const flowSkippedTemplatesLine = (n: number): string => `${n} package template${n === 1 ? '' : 's'} could not be read.`;

/** A hidden id no template carries any more (a package that left the kit store), listed under Show hidden so it can be unhidden. */
export const flowStaleHiddenWords = (id: string): string => `${id}: no longer offered`;
