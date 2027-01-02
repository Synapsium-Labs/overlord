// The words and pure readings of the Kit page's Edit as JSON (Kit W26): the document read, its preview and its apply. Ring L1, context
// C12: no React, no fetch, no DOM. `KitDocumentPanel.tsx` draws them and decides nothing.
//
// THE DOCUMENT HAS ONE READER, `shared/kitDocument.ts#judgeKitDocument`. The server's answer is read through it here, so the panel never
// shows a value nothing judged, and an answer it refuses reads as unreadable, never as an empty kit. The size limit is for a text a
// person gives (`readKitDocument`), so a large kit is shown whole.
//
// A PREVIEW'S LINES ARE THE SERVER'S OWN WORDS, composed once for the console and the terminal. What is decided here is which lines mean
// the preview may be confirmed: some line changes the kit, and none is refused. A refusal is said in this console's words, never as the
// server's word or text, and an apply whose outcome is not known is never said to have failed.
import { KIT_DOCUMENT_GROUPS, KIT_DOCUMENT_MAX_BYTES, KIT_DOCUMENT_REFUSALS, judgeKitDocument, type KitDocument, type KitDocumentGroup, type KitDocumentWord } from '../../../shared/kitDocument';
import { utf8Bytes } from '../../../shared/utf8';
import { ApiError, writeOutcomeUnknown } from '../lib/apiError';
import { isCount, isOneOf, isRecord } from '../lib/wire';
import { DOOR_REFUSAL_WORDS, bodyWordOf, doorWordText, readKit, type KitRead } from './kitWords';

export const DOCUMENT_WORDS = {
  title: 'Edit as JSON',
  purpose: 'The whole kit as one JSON document: every source, package and layer. Edit it, preview what would change, then confirm once.',
  open: 'Edit as JSON',
  close: 'Close',
  copy: 'Copy',
  copied: 'Copied.',
  copyFailed: 'The browser did not allow the copy. Select the text and copy it by hand.',
  readAgain: 'Read the document again',
  reading: 'Reading the kit document…',
  shown: 'The kit document is shown.',
  label: 'Kit document',
  older: 'This server is older than this console and has no kit document. Update the server to read the kit as JSON.',
  unreadable: 'This console could not read the kit document. It may be older than the server: reload it.',
  noAnswer: 'The kit document read got no answer. Read it again.',
  refused: (why: string) => `The kit document could not be read: ${why}`,
  // Editing it.
  editHint: "Edit the document here. You may change what each layer holds. Every package's line stays as it is. Every source keeps its line, but you may change whether you trust it.",
  tooLarge: `This text is over ${KIT_DOCUMENT_MAX_BYTES / 1024} KiB, the most an edited document may be, so it cannot be previewed. A kit this large can be read and copied here, and changed with the controls above.`,
  preview: 'Preview',
  confirm: 'Confirm',
  loadCurrent: 'Load the current kit',
  useShown: 'Replace my text with the kit shown',
  previewing: 'Asking what this document would change…',
  applying: 'Applying the document…',
  nothing: 'This document changes nothing.',
  ready: 'Nothing is changed yet. Read what would change, then confirm.',
  mayAsk: "You may be asked to confirm it's you.",
  stepAsked: "Nothing is applied yet. Confirm it's you below, then choose Confirm again.",
  hasRefused: 'Nothing can be applied while a line is refused. Change the refused lines, then preview again.',
  applied: 'Applied.',
  problems: 'This text is not a kit document, so nothing was previewed or applied.',
  notJson: 'this is not JSON. Look for a missing or extra comma, bracket or quotation mark.',
  moreProblems: (n: number) => `And ${n} more.`,
  previewOlder: 'This server is older than this console and cannot change the kit from a document. Update the server.',
  previewUnreadable: 'This console could not read the preview. It may be older than the server: reload it.',
  previewNoAnswer: 'The preview got no answer. Nothing was changed. Preview again.',
  applyUnknown: 'The server did not say whether the document was applied. Load the current kit to see what it holds.',
} as const;

/** The document of an `ok` answer, or null for any body the one reader refuses. */
function documentOf(body: unknown): KitDocument | null {
  if (!isRecord(body) || body['ok'] !== true) return null;
  const read = judgeKitDocument(body['document']);
  return read.ok ? read.document : null;
}

export const readKitDocumentAnswer = (status: number, body: unknown): KitRead<KitDocument> => readKit(status, body, documentOf);

/** The document as text, the one the panel shows and Copy copies. */
export const documentTextOf = (doc: KitDocument): string => JSON.stringify(doc, null, 2);

/** Why there is no document to show, in words; null for a read that has one. */
export function documentReadWords(read: KitRead<KitDocument>): string | null {
  switch (read.kind) {
    case 'view': return null;
    case 'absent': return DOCUMENT_WORDS.older;
    case 'refused': return DOCUMENT_WORDS.refused(doorWordText(read.word));
    case 'unreadable': return DOCUMENT_WORDS.unreadable;
    case 'no-answer': return DOCUMENT_WORDS.noAnswer;
  }
}

// ─── The preview and the apply ───────────────────────────────────────────────────────────────────────────────────────

/** What each group of a preview is headed by, in the order they are drawn (the spec's Table 4): what is refused first. */
const GROUP_TITLES: Readonly<Record<KitDocumentGroup, string>> = {
  refused: 'Refused', added: 'Packages a layer gains', removed: 'Packages a layer loses', trusted: 'Sources newly trusted', distrusted: 'Sources no longer trusted',
  hook: 'Hooks that join a layer', installed: 'Packages to install', kept: 'Kept as is',
};
const GROUP_ORDER = Object.keys(GROUP_TITLES) as KitDocumentGroup[];
/** The groups that change nothing by themselves: a hook line warns about a name its layer's own line adds. */
const STILL: readonly KitDocumentGroup[] = ['refused', 'kept', 'hook'];

const PROBLEM_WORDS: Readonly<Record<KitDocumentWord, string>> = {
  'too-large': DOCUMENT_WORDS.tooLarge,
  'bad-document': 'this is not JSON the document can hold here: a wrong kind of value, or a key written twice.',
  'document-version': 'this is not a version this server reads.',
  'unknown-field': 'the document has no such field.',
  'missing-field': 'this field is missing.',
  'duplicate-name': 'this name is already in its list.',
  'bad-source': 'this is not a source an install can read.',
  'bad-role': 'this is not a role the fleet knows.',
  'bad-project': 'this is not a project name the registry accepts.',
};

export interface PreviewGroup { readonly title: string; readonly lines: readonly string[] }
export interface PreviewView { readonly planHash: string; readonly groups: readonly PreviewGroup[] }

/** What the panel says after a preview or an apply, and what it then offers. */
export interface DocumentOutcome {
  readonly said: string;
  readonly problems: readonly string[];
  readonly preview: PreviewView | null;
  /** Whether the preview shown may be confirmed. */
  readonly confirm: boolean;
  /** Whether to offer Load the current kit. */
  readonly load: boolean;
}
const outcome = (said: string, more: Partial<Omit<DocumentOutcome, 'said'>> = {}): DocumentOutcome =>
  ({ said, problems: [], preview: null, confirm: false, load: false, ...more });

/** A plan as the panel shows it, or null for one it cannot read whole: a line of a group this console does not know may be a change, so
 *  such a plan is never offered to confirm. `lead` opens what is said of a plan that may be confirmed; the step-up is named after it. */
function planOutcomeOf(plan: unknown, lead: string = DOCUMENT_WORDS.ready): DocumentOutcome | null {
  if (!isRecord(plan)) return null;
  const { planHash, stepUp, lines } = plan;
  if (typeof planHash !== 'string' || typeof stepUp !== 'boolean' || !Array.isArray(lines)) return null;
  const read: { readonly group: KitDocumentGroup; readonly text: string }[] = [];
  for (const line of lines as readonly unknown[]) {
    if (!isRecord(line) || !isOneOf(KIT_DOCUMENT_GROUPS, line['group']) || typeof line['text'] !== 'string') return null;
    read.push({ group: line['group'], text: line['text'] });
  }
  const groups = GROUP_ORDER.map((g) => ({ title: GROUP_TITLES[g], lines: read.filter((l) => l.group === g).map((l) => l.text) })).filter((g) => g.lines.length > 0);
  const preview = { planHash, groups };
  if (read.some((l) => l.group === 'refused')) return outcome(DOCUMENT_WORDS.hasRefused, { preview });
  if (read.every((l) => STILL.includes(l.group))) return outcome(DOCUMENT_WORDS.nothing, { preview });
  return outcome(stepUp ? `${lead} ${DOCUMENT_WORDS.mayAsk}` : lead, { preview, confirm: true });
}

function isJson(text: string): boolean {
  try { JSON.parse(text); return true; } catch { return false; }
}

/** `text` is the text the problems are of, where the caller has it. The server's word for a text that is not JSON is also its word for a
 *  wrong kind of value, so the text itself tells the two apart. */
function problemsOutcomeOf(body: Record<string, unknown>, text?: string): DocumentOutcome {
  const given = Array.isArray(body['problems']) ? body['problems'] as readonly unknown[] : [];
  const problems = given.filter(isRecord).map((p) => {
    const why = isOneOf(KIT_DOCUMENT_REFUSALS, p['word']) ? PROBLEM_WORDS[p['word']] : 'the server refused this.';
    if (typeof p['path'] === 'string' && p['path'] !== '') return `${p['path']}: ${why}`;
    return `The whole text: ${p['word'] === 'bad-document' && text !== undefined && !isJson(text) ? DOCUMENT_WORDS.notJson : why}`;
  });
  const more = isCount(body['total']) ? body['total'] - given.length : 0;
  return outcome(DOCUMENT_WORDS.problems, { problems: more > 0 ? [...problems, DOCUMENT_WORDS.moreProblems(more)] : problems });
}

/** A refusal both doors can answer, or null for a body with no word this console reads that way. */
function refusalOutcomeOf(body: unknown, text?: string): DocumentOutcome | null {
  if (!isRecord(body)) return null;
  switch (bodyWordOf(body)) {
    case 'bad-document': return problemsOutcomeOf(body, text);
    case 'store-moved': return outcome(DOOR_REFUSAL_WORDS['store-moved'], { load: true });
    case 'plan-moved': return planOutcomeOf(body['plan'], DOOR_REFUSAL_WORDS['plan-moved']);
    case 'has-refused': return planOutcomeOf(body['plan']);
    default: return null;
  }
}

export const PREVIEW_NO_ANSWER: DocumentOutcome = outcome(DOCUMENT_WORDS.previewNoAnswer);

/** The answer of a preview; `text` is the text that was previewed. */
export function readPreviewAnswer(status: number, body: unknown, text?: string): DocumentOutcome {
  if (status >= 200 && status < 300) return (isRecord(body) && body['ok'] === true ? planOutcomeOf(body['plan']) : null) ?? outcome(DOCUMENT_WORDS.previewUnreadable);
  if (status === 404) return outcome(DOCUMENT_WORDS.previewOlder);
  return refusalOutcomeOf(body, text) ?? outcome(doorWordText(bodyWordOf(body)));
}

const APPLY_UNKNOWN = outcome(DOCUMENT_WORDS.applyUnknown, { load: true });

/** Whether an apply's 2xx says it was applied; any other body leaves it not known. */
export const readApplyAnswer = (body: unknown): DocumentOutcome | 'applied' => (isRecord(body) && body['ok'] === true ? 'applied' : APPLY_UNKNOWN);

/** An apply that was refused or got no answer. A refusal by a word this console knows wrote nothing, so the preview it was of stays and
 *  may be confirmed again; a failure with no such word may follow a write, so it is said as not known and its preview goes. */
export function applyRefusalOf(err: unknown, shown: PreviewView): DocumentOutcome {
  const body = err instanceof ApiError ? err.body : null;
  const read = refusalOutcomeOf(body);
  if (read !== null) return read;
  const word = bodyWordOf(body);
  if (writeOutcomeUnknown(err) && (word === null || !Object.hasOwn(DOOR_REFUSAL_WORDS, word))) return APPLY_UNKNOWN;
  return outcome(doorWordText(word), { preview: shown, confirm: true });
}

/** Whether a text is over the most an edited document may be, which the server would refuse. */
export const tooLargeToEdit = (text: string): boolean => utf8Bytes(text) > KIT_DOCUMENT_MAX_BYTES;
