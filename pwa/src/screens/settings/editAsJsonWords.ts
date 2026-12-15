// Settings › Edit as JSON (settings plan 2026-12-13, waves S1 and S2; spec 2026-12-08 §4): the page's words and its pure helpers.
// Ring L1: pure, no React, no fetch, no DOM. The section (`EditAsJsonSection.tsx`) draws them and decides nothing: every sentence
// below is a named export, and the few decisions the page needs (a problem's line, a verdict's word, a refusal's reading, Format)
// are the functions at the end.
//
// NOTHING HERE ECHOES THE TEXT. A problem names a path (masked by the shared check) and a position; a plan line names a path and
// the owner's own words. No word, no helper and no status line carries a pasted value.
import {
  SETTINGS_DOC_MAX_STRING_CHARS, SETTINGS_DOC_MAX_WHITESPACE_RUN, checkDocumentText, type ApplyLine, type ApplyOutcome,
  type DocProblem, type DocProblemWord, type PlanLine, type PlanVerdict, type SettingsDocument, type SettingsPlan,
} from '../../../../shared/settingsDoc';
import { isRecord } from '../../lib/wire';

/** The page's one-line lead, under its title. */
export const EDIT_AS_JSON_LEAD =
  'The whole settings document as this server reads it now. Edit it or paste one in, Check what it would change, then Apply it. '
  + 'Check changes nothing.';

/** The text box's accessible name. */
export const EDIT_AS_JSON_LABEL = 'Settings document';

/** The page's buttons. */
export const EDIT_AS_JSON_COPY = 'Copy all';
export const EDIT_AS_JSON_DOWNLOAD = 'Download';
export const EDIT_AS_JSON_PASTE = 'Paste';
export const EDIT_AS_JSON_FORMAT = 'Format';
export const EDIT_AS_JSON_CHECK = 'Check';
export const EDIT_AS_JSON_APPLY = 'Apply';
export const EDIT_AS_JSON_RESET = 'Reset';

/** The file Download saves. */
export const EDIT_AS_JSON_FILE_NAME = 'overlord-settings.json';

/** Said while the first read is out. */
export const EDIT_AS_JSON_READING = 'Reading the settings…';

/** Said when the read failed or answered no document, with the button that reads again. */
export const EDIT_AS_JSON_READ_FAILED = 'The settings document could not be read.';
export const EDIT_AS_JSON_RETRY = 'Retry';

/** Said after Copy all: it worked, or the browser refused (no clipboard outside a secure context, or a refusal). */
export const EDIT_AS_JSON_COPIED = 'Copied';
export const EDIT_AS_JSON_COPY_FAILED = 'The browser did not allow the copy. Select the text above and copy it by hand.';

/** Said when Paste cannot read the clipboard (no clipboard outside a secure context, or the browser refused). */
export const EDIT_AS_JSON_PASTE_UNAVAILABLE =
  'The browser did not allow reading the clipboard. Paste into the box by hand, then press Check.';

/** Said while a request is out. */
export const EDIT_AS_JSON_CHECKING = 'Checking…';
export const EDIT_AS_JSON_APPLYING = 'Applying…';

/** What the browser's own check found, before any request. */
export function problemsHeading(count: number, source: 'browser' | 'server'): string {
  const found = count === 1 ? 'One problem found.' : `${count} problems found.`;
  return source === 'browser' ? `${found} Nothing was sent.` : `${found} Nothing was changed.`;
}

/** Said under the problems when the check found more than it names (review 5989's F3): how many it left out. */
export const moreProblemsLine = (more: number): string => (more === 1 ? 'And one more, not listed.' : `And ${more} more, not listed.`);

/** Each problem word in plain words. A `Record` over the shared words, so a word the check gains is a compile error here. */
const PROBLEM_WORDS: Readonly<Record<DocProblemWord, string>> = {
  'not-json': 'This is not valid JSON.',
  version: 'The version must be 1.',
  'revision-missing': 'A pasted document needs the revision of the export it came from.',
  'unknown-key': 'This is not a setting this console knows.',
  'bad-value': 'This value is not allowed for this setting.',
  'secret-value': 'Only a status is allowed under secrets; a secret is never pasted here.',
  'secret-shape': 'This looks like a secret. A secret is never pasted or sent; set it where the console keeps it.',
  // Review 6018's F1: the check refuses a whole text for a run of whitespace a person may well have pasted (an indented line
  // inside a value), so the words name that cause and its number, not only a size.
  'too-large': 'The text passes one of the check\'s limits: it is too large or nested too deeply, it has too many keys, a key '
    + `or a path in it is too long, a string in it is longer than ${SETTINGS_DOC_MAX_STRING_CHARS} characters, or a key or a `
    + `string holds more than ${SETTINGS_DOC_MAX_WHITESPACE_RUN} spaces, tabs or line breaks in a row.`,
};
export const PROBLEM_UNKNOWN_WORD = 'This part of the text is not accepted.';

/** The plan's six verdicts in the spec's words (Table 7); `moved` is the changes file's own word. */
const VERDICT_WORDS: Readonly<Record<PlanVerdict, string>> = {
  applies: 'Applies',
  confirm: 'Needs your confirmation',
  restart: 'Restart needed',
  'do-it-there': 'Do it there',
  refused: 'Refused',
  moved: 'Moved since it was read',
};

/** Each Apply line's outcome in plain words. */
const OUTCOME_WORDS: Readonly<Record<ApplyOutcome, string>> = {
  applied: 'Applied',
  unchanged: 'Already as asked',
  refused: 'Refused',
  moved: 'Moved, not written',
  unmeasured: 'Not confirmed',
  skipped: 'Not set from here',
};

/** The plan, under the box. */
export const PLAN_HEADING = 'What Apply would do';
export const PLAN_EMPTY = 'Nothing would change.';
export const PLAN_STEP_UP = 'Apply will ask you to confirm it is you.';
export const PLAN_HAS_REFUSED = 'Apply will not start while any line is refused.';
export const PLAN_NOTHING_CHANGED = 'Nothing was changed.';

/** What Apply did, under the box. */
export const APPLIED_HEADING = 'Apply finished. The box now holds the live document.';

/** A refusal or a failure that is one sentence. */
export const CHECK_FAILED = 'The check did not go through. Nothing was changed.';
export const APPLY_REFUSED = 'Apply was refused. Nothing was changed.';
export const APPLY_HAS_REFUSED = 'Apply will not start while any line is refused. Nothing was changed.';
export const APPLY_REVISION_MISSING = 'A pasted document needs the revision of the export it came from. Nothing was changed.';
export const APPLY_AUTH_OFF = 'Sign-in is off on this console; Apply needs it on. Nothing was changed.';
export const APPLY_STEP_UP = 'Apply needs you to confirm it is you. Confirm below, then tap Apply again. Nothing was changed.';
/** The step-up's subject, in "Changing … needs a fresh check that it's you." */
export const APPLY_STEP_UP_SUBJECT = 'the settings';
export const APPLY_UNKNOWN =
  'Apply\'s answer did not arrive, so some of it may have been applied. The box now shows the live document read again.';
export const APPLY_UNKNOWN_UNREAD =
  'Apply\'s answer did not arrive, so some of it may have been applied, and the live document could not be read again. Leave this page and open it again to read it.';

/** A text that is out of date: the settings changed after it was exported (`moved` is null when which keys is not known). */
export function staleSentence(moved: readonly string[] | null): string {
  const which = moved === null
    ? 'it is not known which keys moved'
    : moved.length === 0 ? 'no key is named' : `moved: ${moved.join(', ')}`;
  return `This text is out of date: the settings changed after it was exported (${which}). Apply refuses an out-of-date text. `
    + 'Reset, then make your change again.';
}

/** A line's warning, beside its why. */
export const warningWord = (warning: string): string => `Warning: ${warning}`;

/** One problem as a line: its position when it has one, its path when it has one, then its word. Never a value. */
export function problemLine(p: DocProblem): string {
  const word = Object.hasOwn(PROBLEM_WORDS, p.word) ? PROBLEM_WORDS[p.word] : PROBLEM_UNKNOWN_WORD;
  const what = p.path === '' ? word : `${p.path} — ${word}`;
  return p.at === undefined ? what : `Line ${p.at.line}, column ${p.at.column}: ${what}`;
}

/** A plan verdict's word. */
export const verdictWord = (v: PlanVerdict): string => VERDICT_WORDS[v];

/** An Apply outcome's word. */
export const outcomeWord = (o: ApplyOutcome): string => OUTCOME_WORDS[o];

/** One written line of a plan's or an Apply's answer, as the row draws it. */
export interface ResultRowFacts { readonly path: string; readonly kind: string; readonly word: string; readonly why: string | null; readonly warning: string | null }

export const planRow = (l: PlanLine): ResultRowFacts =>
  ({ path: l.path, kind: l.verdict, word: verdictWord(l.verdict), why: l.why, warning: l.warning });

export const applyRow = (l: ApplyLine): ResultRowFacts =>
  ({ path: l.path, kind: l.outcome, word: outcomeWord(l.outcome), why: l.detail, warning: null });

/** What a door's refusal body says, read once: the word and what it carries. Anything it does not recognise is `other`. */
export type DoorRefusal =
  | { readonly word: 'stale'; readonly moved: readonly string[] | null }
  | { readonly word: 'has-refused'; readonly plan: SettingsPlan | null }
  | { readonly word: 'bad-document'; readonly problems: readonly DocProblem[]; readonly more: number }
  | { readonly word: 'revision-missing' | 'auth-off' | 'step-up-required' | 'bad-request' | 'other' };


/** A plan as the wire gives it, or null when it is not one (an older or newer server answers a shape this does not read). */
export function readPlan(v: unknown): SettingsPlan | null {
  if (!isRecord(v) || !Array.isArray(v['lines'])) return null;
  const lines = (v['lines'] as unknown[]).filter((l): l is PlanLine => isRecord(l) && typeof l['path'] === 'string'
    && typeof l['verdict'] === 'string' && Object.hasOwn(VERDICT_WORDS, l['verdict']));
  const stale = isRecord(v['stale'])
    ? { moved: Array.isArray(v['stale']['moved']) ? (v['stale']['moved'] as unknown[]).filter((k): k is string => typeof k === 'string') : null }
    : null;
  return { revision: typeof v['revision'] === 'string' ? v['revision'] : '', stale, lines, stepUp: v['stepUp'] === true };
}

const readProblems = (v: unknown): DocProblem[] =>
  (Array.isArray(v) ? v : []).filter((p): p is DocProblem => isRecord(p) && typeof p['word'] === 'string' && typeof p['path'] === 'string');

/** The refusal an `ApiError`'s body carries. */
export function doorRefusal(body: unknown): DoorRefusal {
  if (!isRecord(body) || typeof body['error'] !== 'string') return { word: 'other' };
  switch (body['error']) {
    case 'stale':
      return { word: 'stale', moved: Array.isArray(body['moved']) ? (body['moved'] as unknown[]).filter((k): k is string => typeof k === 'string') : null };
    case 'has-refused': return { word: 'has-refused', plan: readPlan(body['plan']) };
    case 'bad-document': return {
      word: 'bad-document', problems: readProblems(body['problems']),
      more: typeof body['more'] === 'number' && Number.isInteger(body['more']) && body['more'] > 0 ? body['more'] : 0,
    };
    case 'revision-missing': case 'auth-off': case 'step-up-required': case 'bad-request': return { word: body['error'] };
    default: return { word: 'other' };
  }
}

/** The one sentence for a refusal that is only a sentence (a stale, a missing revision, a dark sign-in, a step-up, any other). */
export function refusalSentence(r: DoorRefusal): string {
  switch (r.word) {
    case 'stale': return staleSentence(r.moved);
    case 'has-refused': return APPLY_HAS_REFUSED;
    case 'bad-document': return problemsHeading(r.problems.length + r.more, 'server');
    case 'revision-missing': return APPLY_REVISION_MISSING;
    case 'auth-off': return APPLY_AUTH_OFF;
    case 'step-up-required': return APPLY_STEP_UP;
    case 'bad-request': case 'other': return APPLY_REFUSED;
  }
}

/** An Apply answer's lines, or null when the answer is not one (it carries no `lines` list or no `live` document). */
export function readApplied(answer: unknown): { readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument } | null {
  if (!isRecord(answer) || !Array.isArray(answer['lines']) || !isRecord(answer['live'])) return null;
  const lines = (answer['lines'] as unknown[]).filter((l): l is ApplyLine => isRecord(l) && typeof l['path'] === 'string'
    && typeof l['outcome'] === 'string' && Object.hasOwn(OUTCOME_WORDS, l['outcome']));
  return { lines, live: answer['live'] as unknown as SettingsDocument };
}

/** The one text the page shows, copies and saves: the document, two-space indented. */
export function documentText(doc: SettingsDocument): string {
  return JSON.stringify(doc, null, 2);
}

/** Format: valid JSON re-indented two spaces, or the problems of the text that is not JSON (its position among them). */
export function formatText(text: string, live: SettingsDocument): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly problems: readonly DocProblem[] } {
  try {
    return { ok: true, text: JSON.stringify(JSON.parse(text), null, 2) };
  } catch {
    const checked = checkDocumentText(text, live);
    return { ok: false, problems: checked.ok ? [{ path: '', word: 'not-json' }] : checked.problems };
  }
}
