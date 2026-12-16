// The item raise's refusals of an ask the operator does not need (D-9769). Ring L1, context C5: pure deciders, no I/O, no
// store and no clock. The raise door (`ledgersRoutes.ts`, `POST /api/programmes/:slug/items`) reads the programme's pinned
// goals and the items a duplicate is measured against, hands them in with the raise, and sends what `decideItemRaise` answers.
//
// Measured on a live fleet over seven days: of the items coordinators raised, about six in ten did not need the operator:
// judgements the coordinator could have made, acts it could have done, and duplicates or stale re-raises. The operator ruled
// on 2026-12-15 that the server REFUSES such a raise and tells the coordinator why, rather than shadowing or downgrading it.
// Each refusal carries a one-line remedy. Four rules, in this order:
//   1. a `decide` item names its recommended option and why (`decide-needs-recommendation`);
//   2. an O3 item names the line of the programme's pinned goals it changes (`o3-needs-done-when`);
//   3. an item that says no operator action is needed yet is not raised (`nothing-needed-yet`);
//   4. an item whose title matches an open item, or one withdrawn in the last 24 hours, is not raised (`duplicate-item`).
// O1, O2 and O4 (irreversible acts, spend, credentials) are never refused by rules 2 and 3, so they can always reach the
// operator; rules 1 and 4 hold for every class. Server-raised items never come through here.
import { ITEM_TEXT_MAX, OPEN_ITEM_STATES, type ItemKind, type ItemState } from '../../../shared/ledgers.js';
import type { StatedClass } from '../../../shared/overlord.js';
import { ITEM_RAISE_REFUSALS, type ItemRaiseRefusal } from '../../../shared/refusal.js';

/** The line of the goals an O3 item changes, as the raise body's `doneWhenLine` gives it: a 1-based number of one of the
 *  programme's pinned done-when lines, or a quote of the pinned goals (the In short copy or a done-when line). */
export type DoneWhenCite = { readonly line: number } | { readonly quote: string };

/** The raise, as the door parsed it. `cls` is the stated class, null when none was stated. */
export interface RaiseFacts {
  readonly kind: ItemKind;
  readonly title: string;
  readonly why: string;
  readonly soonLabel: string | null;
  readonly recommended: number | null;
  readonly recommendedWhy: string | null;
  readonly cls: StatedClass | null;
  readonly doneWhenLine: DoneWhenCite | null;
}

/** The programme's pinned goals (`CoordStore.goalsFor`): its In short copy and its definition of done, each null (or, for the
 *  definition of done, absent) when none. */
export interface PinnedGoals { readonly inShort: string | null; readonly doneWhen?: readonly string[] | null }

/** An item a duplicate is measured against (`CoordStore.raiseNeighbours`): this programme's live items and its recently
 *  withdrawn ones, held or not, whoever raised them. */
export interface RaiseNeighbour { readonly id: number; readonly title: string; readonly state: ItemState; readonly closedAt: number | null }

export type RaiseVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly why: ItemRaiseRefusal; readonly detail: string; readonly remedy: string; readonly id?: number };

/** How long a withdrawn item still counts as a duplicate of a raise with its title. */
export const WITHDRAWN_DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** The shortest quote of the goals that counts as a citation, once normalised: long enough that it names a line, not a word. */
export const GOALS_QUOTE_MIN = 16;
/** The classes rules 2 and 3 never refuse: an irreversible or outward act, spend, and credentials must always reach the operator. */
const ALWAYS_REACHES: ReadonlySet<StatedClass> = new Set<StatedClass>(['O1', 'O2', 'O4']);

/** The phrases that say an item needs nothing of the operator now (rule 3). There is no structural field that says so
 *  (`neededBy` is `blocking`, `soon` or `later`, and `later` still asks), so the rule reads the item's title, why and soon
 *  label for these, as whole words, after `normalisedText`. Kept short on purpose: each one is a sentence a coordinator
 *  writes only when it is telling the operator there is nothing to do. */
export const NOTHING_NEEDED_PHRASES: readonly string[] = [
  'no action needed', 'no action is needed', 'no action required', 'no action is required', 'no action yet',
  'no action needed yet', 'nothing needed yet', 'nothing to do yet', 'for information only', 'fyi',
];

/** Lower case, compatibility forms folded, curly quotes made straight, and every run of white space one space, trimmed. */
export function normalisedText(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

/** A title as the duplicate rule compares it: `normalisedText`, a commit id (7 to 40 hex digits with a digit and a letter
 *  among them) dropped, so a re-raise that only names a newer commit is the same title, and every run of characters that is
 *  not a letter or a digit one space. */
export function itemTitleKey(title: string): string {
  return normalisedText(title)
    .replace(/\b(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NOTHING_NEEDED_RE = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${NOTHING_NEEDED_PHRASES.map(escapeRe).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'u');

/** The first of `NOTHING_NEEDED_PHRASES` the texts carry, or null. */
export function nothingNeededPhrase(texts: readonly (string | null)[]): string | null {
  for (const t of texts) {
    if (t === null) continue;
    const m = NOTHING_NEEDED_RE.exec(normalisedText(t));
    if (m !== null) return m[0].replace(/^[^\p{L}\p{N}]/u, '');
  }
  return null;
}

/** Whether a citation names the programme's pinned goals (rule 2): a line number among the done-when lines, or a quote of at
 *  least `GOALS_QUOTE_MIN` characters found in the In short copy or a done-when line, all normalised. */
export function citesGoals(cite: DoneWhenCite, goals: PinnedGoals): boolean {
  const lines = goals.doneWhen ?? [];
  if ('line' in cite) return Number.isSafeInteger(cite.line) && cite.line >= 1 && cite.line <= lines.length;
  const q = normalisedText(cite.quote);
  if (q.length < GOALS_QUOTE_MIN) return false;
  return [goals.inShort, ...lines].some((t) => t !== null && normalisedText(t).includes(q));
}

/** Whether the programme has any goals pinned to cite. A programme with none raises its O3 item to set them. */
const hasPinnedGoals = (goals: PinnedGoals): boolean =>
  (goals.inShort !== null && goals.inShort.trim() !== '') || (goals.doneWhen ?? []).length > 0;

const refuse = (why: ItemRaiseRefusal, detail: string, remedy: string, id?: number): RaiseVerdict =>
  ({ ok: false, why, detail, remedy, ...(id === undefined ? {} : { id }) });

/** The verdict on one coordinator raise: the first rule it breaks, in the order above, or `ok`. */
export function decideItemRaise(raise: RaiseFacts, goals: PinnedGoals, neighbours: readonly RaiseNeighbour[], now: number): RaiseVerdict {
  // Rule 1: a decide item names its recommendation, both halves.
  if (raise.kind === 'decide' && (raise.recommended === null || raise.recommendedWhy === null)) {
    return refuse(ITEM_RAISE_REFUSALS.decideNeedsRecommendation,
      'a decide item names the option this session recommends (recommended, the 0-based index of one of its options) and why it beats each alternative (recommendedWhy)',
      'if the goals and earlier rulings settle it, decide it and record the call (ccrc-api calls record); otherwise raise it again with recommended and recommendedWhy');
  }
  const reaches = raise.cls !== null && ALWAYS_REACHES.has(raise.cls);
  // Rule 2: an O3 item cites the line of the pinned goals it changes. A programme with nothing pinned has nothing to cite.
  if (raise.cls === 'O3' && hasPinnedGoals(goals) && (raise.doneWhenLine === null || !citesGoals(raise.doneWhenLine, goals))) {
    const n = (goals.doneWhen ?? []).length;
    return refuse(ITEM_RAISE_REFUSALS.o3NeedsDoneWhen,
      raise.doneWhenLine === null
        ? `an O3 item changes what the programme is pinned to deliver: doneWhenLine names the line it changes, by its number (1 to ${n}) or by a quote of at least ${GOALS_QUOTE_MIN} characters of the pinned goals (ccrc-api goals show)`
        : `doneWhenLine names no line of the programme's pinned goals: give a number from 1 to ${n}, or quote at least ${GOALS_QUOTE_MIN} characters of the goals as pinned`,
      'a technical amendment that changes no goal or done-when line is a big call recorded with ccrc-api calls record (class big), not an operator item');
  }
  // Rule 3: an item that says the operator need do nothing yet is not raised.
  if (!reaches) {
    const phrase = nothingNeededPhrase([raise.title, raise.why, raise.soonLabel]);
    if (phrase !== null) {
      return refuse(ITEM_RAISE_REFUSALS.nothingNeededYet, `the item says "${phrase}": it asks nothing of the operator now`,
        'raise it when the operator has something to do; until then keep it in the ledger, or record it as a call');
    }
  }
  // Rule 4: one item per question. An open item, or one withdrawn in the last 24 hours, with the same title is this one.
  const key = itemTitleKey(raise.title);
  const same = neighbours.find((n) => itemTitleKey(n.title) === key && (OPEN_ITEM_STATES.includes(n.state)
    || (n.state === 'withdrawn' && n.closedAt !== null && now - n.closedAt < WITHDRAWN_DUPLICATE_WINDOW_MS)));
  if (same !== undefined) {
    return same.state === 'withdrawn'
      ? refuse(ITEM_RAISE_REFUSALS.duplicateItem, `item ${same.id}, with this title, was withdrawn in the last 24 hours`,
        'if the question is still open, it is the same question: decide it and record the call; if it is a different one, give it a title that says how it differs',
        same.id)
      : refuse(ITEM_RAISE_REFUSALS.duplicateItem, `item ${same.id} already asks this, with the same title, and is ${same.state}`,
        `leave item ${same.id} to the operator; if it is out of date, withdraw it (ccrc-api items withdraw ${same.id}) and raise the new one (an item has no edit door)`,
        same.id);
  }
  return { ok: true };
}

/** The raise body's `doneWhenLine`, read with the class it goes with: absent (undefined or null), a citation on an O3 item, or a
 *  refusal of its shape, or of a citation on any other class (as `notInferable` goes with O7 only). */
export function readDoneWhenLine(raw: unknown, cls: StatedClass | null): { ok: true; cite: DoneWhenCite | null } | { ok: false; detail: string } {
  if (raw === undefined || raw === null) return { ok: true, cite: null };
  if (cls !== 'O3') return { ok: false, detail: `doneWhenLine goes with O3 only, not ${cls ?? 'no class'}` };
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 1) return { ok: true, cite: { line: raw } };
  if (typeof raw === 'string' && raw.trim() !== '' && raw.length <= ITEM_TEXT_MAX) return { ok: true, cite: { quote: raw.trim() } };
  return { ok: false, detail: `doneWhenLine is a done-when line's 1-based number, or a quote of the pinned goals of 1 to ${ITEM_TEXT_MAX} characters` };
}
