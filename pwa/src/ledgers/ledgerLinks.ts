// The ledgers' links (desktop-polish PL10, D-7952; spec 2026-10-31 §2, D26 to D28; ring L1: pure, no store, no DOM).
//
// ONE OWNER of every address the ledger screens draw into Docs: `specHref`, the Docs reader address of a programme's pinned
// spec (moved here from `GoalsPanel`, which drew it alone until PL10); `homeProjectOf`, the repository whose Docs hold a programme's spec (moved here from `ProgrammeScreen`); and
// `programmeSpecHref`, the three put together for one programme, which the item band, each programme group of the combined
// list, the programme view's head and Goals all ask. A document address is built only by `docHref`, which moved to the Docs
// context's link owner, `docs/docsLinks.ts`, when chat came to ask it too (chat reading Task L, D-8062).
//
// `linkRuns` splits an item's text into text and link runs. Only three things are links (D27): an `https` address, a path the
// console routes (`routedHref`, which asks `matchRoute` of the path as the browser resolves it, dot-segments and `%2e` ones too:
// review 1466 F8),
// and a repository document path in one of the Docs reader's four sections, which becomes the Docs reader address in the
// programme's home project (D28), at a branch when a `?ref=<branch>` follows the path (overlord wave 304, `docPathHref`). Everything
// else stays text: `http:`, `javascript:`, `data:`, `vbscript:`, `mailto:`, a path
// the console does not route, a protocol-relative `//host`, a path inside another word or address (review 1466 F7), a document
// path with a `..` step or with no home project to open it in, and an `https` address that links a document outside the Docs
// reader (D28). The candidates, their trim and that last decision are shared/ledgers.ts's (`linkCandidates`, `trimLinkTail`,
// `linksDocumentOutside`), the very ones the raise and return routes refuse by, so the console draws as a link nothing the
// server would refuse (review 1466 F5, F6). This is not the chat's Markdown renderer (`lib/markdown.tsx`): item text is plain
// text, and its link set is an allow-list with a rewrite of its own, so it is a different decision, not a second copy of that
// one (`pl10-linkruns-not-chat-markdown`).
//
// ITEM REFERENCES (D-8194). A coordinator names other items in an item's text: "item 129", "item #12", "items 12 and 13".
// `itemRefsIn` finds them, and `linkRuns` draws each number as a link to that item's page when the caller's `itemHref`
// answers one (the number is an item the page has heard, or one the server read back), and as text otherwise. They are found
// in the text between the other links only, so a number inside an address is never one.
//
// OBJECT REFERENCES (D-9977). The same words also name a pull request ("PR #12", "pull requests 12 and 13", a bare "#12"), a run
// ("run 7", "review 6408", "review run 6431"), a commit (a 7 to 40 digit hash holding a digit and a letter, after a space or an
// "@") and, qualified, one of another repository ("owner/repo#12", "owner/repo@<hash>"). `objectRefsIn` finds them and
// `linkRuns` draws each as a link when its fourth argument, `ObjectLinks`, names the repository they belong to: a pull request or
// a commit opens on the code host in the programme's home repository, a run on its console page. The words between two address
// candidates are claimed in a fixed order, and a later span that overlaps an earlier one is dropped: item references first
// (always reserved, linked or not), then the address candidates `linkOf` refused (words), then qualified references (reserved
// whether or not their repository is measured, so an unmeasured "owner-b/repo-b@<hash>" never yields a hash of the home
// repository), then a pull request or commit reference held by the text before it, which ends in a repository-shaped name or a
// dropped inline span and then only spacing or punctuation ("owner-b/repo-b: #12", "see https://github.com/owner-b/repo-b
// #12", held as words, D-10009), then pull and run heads with their lists, then a bare "#N", then a commit. A list goes on after a
// singular head only with a `#` ("PR #12 and #13", not the "2" of "PR #12, 2 files changed": D-10002), and a plural head before
// one number is a verb or a count and stays words ("the suite runs 10 tests": D-10003). A link leads to the object its words
// name, so a reference that could name another stays words. A qualified reference links only when its slug equals a MEASURED
// one, compared without case, and its address is built from the measured spelling, never from the home repository. A span
// that is claimed but not linked, an item no page knows, a repository unmeasured, no repository at all, stays its words. With
// no `ObjectLinks` nothing but an item reference links. A word that names another kind of numbered thing (`BARE_NUMBER_DENY_WORDS`: "call",
// "wave", "issue") heads a list like a pull or run head does, and the whole list, "calls #5 and #6", "wave: 275", stays text.
// Text that names another repository in the forms the cases pin is words, not the home repository (the forms it does not catch
// are the task note's Known edges): a qualified
// span whose owner or repo the address builders refuse (`owner-b/..#12`) is reserved, an `@<hash>` glued to a word, `/`, `.` or
// `-` is no commit, and an address candidate `linkOf` refused is searched for item references only.
import type { ProjectRow, RunSummary } from '../../../shared/api';
import { isSpecPath, linkCandidates, linksDocumentOutside, type GoalsView } from '../../../shared/ledgers';
import { itemProseText, PROSE_DROPPED } from '../../../shared/itemText';
import { COMMIT_SHA_SOURCE, commitUrl, isReleaseSourceName, pullUrl, repoSourceOf } from '../../../shared/release-notes';
import { docHref, sessionBranchRef } from '../docs/docsLinks';
import { runHomeProject } from '../fleet/runWords';
import { routedHref, runPath } from '../lib/routes';
import { isGoalsFor } from './waitingView';

/** What a reference link names (D-9977): an item, a pull request, a run or a commit. `repo` is on a qualified pull request or
 *  commit only, and holds the slug as written; a commit's `id` is its hash as written (lowercase hex). */
export type TextRef =
  | { readonly kind: 'item'; readonly id: number }
  | { readonly kind: 'pull'; readonly id: number; readonly repo?: string }
  | { readonly kind: 'run'; readonly id: number }
  | { readonly kind: 'commit'; readonly id: string; readonly repo?: string };

/** One run of an item's text: words drawn as they are, or a link. `external` is an outside page, which opens in a new tab with
 *  no opener; otherwise `href` is a path inside the console. `ref` is on a reference link (an item, pull request, run or
 *  commit) and never on an address link. */
export type LinkRun =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'link'; readonly text: string; readonly href: string; readonly external: boolean; readonly ref?: TextRef };

/** Where the references of an item's text open (D-9977). `repo` is the programme's home repository, `owner/repo`, or null when it
 *  has none; `measured` is every measured linking slug of the project list, the home one included, and is empty when the list is
 *  unread. A pull request or commit written with no repository is the home one's; a qualified one links only to a measured slug. */
export interface ObjectLinks { readonly repo: string | null; readonly measured: readonly string[] }

/** The Docs page of a pinned spec in the programme's home project, or null: no pin, a path that is not a spec path
 *  (`isSpecPath`: under the specs directory, Markdown, no `..`), or no usable home project. Null has those three meanings and
 *  no caller needs to tell them apart. */
export function specHref(specPath: string | null, homeProject: string | null): string | null {
  return specPath === null || !isSpecPath(specPath) ? null : docHref(specPath, homeProject);
}

/** The measured `owner/repo` of one project row, or null: the row has no linking cell, or its repository is unmeasured or failed.
 *  The one per-row decision of the repository slug (D-9977), which `repoSlugOf` and `measuredSlugsOf` both ask. */
const measuredSlugOfRow = (row: ProjectRow): string | null => {
  const m = row.linking?.measured;
  return m !== undefined && m.state === 'measured' ? m.slug : null;
};

/** `owner/repo` of the named project's repository, from the project list's measured linking cell; null for a null project, a
 *  project the list does not hold, or one whose repository is not measured (D-9977). */
export function repoSlugOf(projects: readonly ProjectRow[], project: string | null): string | null {
  if (project === null) return null;
  const row = projects.find((p) => p.name === project);
  return row === undefined ? null : measuredSlugOfRow(row);
}

/** Every measured `owner/repo` of the project list, in its order: the repositories a qualified reference may name (D-9977). */
export function measuredSlugsOf(projects: readonly ProjectRow[]): readonly string[] {
  return projects.flatMap((p) => { const slug = measuredSlugOfRow(p); return slug === null ? [] : [slug]; });
}

/** The newest run of the programme that names a home project: the repository whose Docs hold its spec. `null` when none does. */
export function homeProjectOf(slug: string, runs: readonly RunSummary[]): string | null {
  const mine = runs.filter((r) => r.program === slug).sort((a, b) => b.id - a.id);
  for (const r of mine) { const home = runHomeProject(r); if (home !== null) return home; }
  return null;
}

/** The Docs page of programme `slug`'s pinned spec, from the Goals views the page holds and the runs it has heard, or null. An
 *  entry is read on the programme view's own terms (`isGoalsFor`), so a box, a list group and the view never disagree. */
export function programmeSpecHref(slug: string, goals: readonly unknown[], runs: readonly RunSummary[]): string | null {
  const entry = goals.find((g) => isGoalsFor(g, slug));
  return specHref(entry === undefined ? null : (entry as GoalsView).specPath, homeProjectOf(slug, runs));
}

/** The pinned spec's Docs address at one goal (desktop polish wave 233; spec 2026-11-29 §2.8): `specAddress` (from
 *  `programmeSpecHref`) with the epic's key as its fragment, encoded once, which the reader frame scrolls to and marks where the
 *  spec carries `<!-- id:<key> -->`, and otherwise opens at the top. Null without a spec address: the goal row is then text. */
export function goalHref(specAddress: string | null, epicKey: string): string | null {
  return specAddress === null ? null : `${specAddress}#${encodeURIComponent(epicKey)}`;
}

/** What follows a document path to name the branch it lives on (overlord wave 304, item-doc-link-ref). */
const DOC_REF_QUERY = '?ref=';

/** The Docs reader address of a document path in item text, or null when it stays text. `docs/…/x.md?ref=<branch>` names a
 *  document that lives only on a branch, and opens at that branch when the branch is a bare ref. `sessionBranchRef`, the bare
 *  grammar that chat and a session's Docs links already share, is the one reader of `?ref=` in item text; it is a subset of
 *  what the Docs reader's own page address admits, which also takes a qualified ref (`refs/heads/…`, `refs/remotes/…`,
 *  `refs/tags/…`). Here a qualified ref, and any other ref outside the bare grammar (`HEAD`, a `..`, an `&` or `#`, none at
 *  all), opens the path at the default branch, never a broken address (review 4747 F1). The bare grammar cannot tell a branch
 *  from a tag or a sha, nor a local `origin/…` branch from the remote's: those open at that name, and the Docs reader answers
 *  one it cannot find on its own page. The path ends at the FIRST `?ref=`, wherever it stands, and everything after it is the
 *  ref, so a second `?ref=` makes the ref fail the grammar and opens the path at the default branch. A path with no `?ref=` is
 *  read whole, as before. */
function docPathHref(text: string, homeProject: string | null): string | null {
  const q = text.indexOf(DOC_REF_QUERY);
  if (q === -1) return docHref(text, homeProject);
  return docHref(text.slice(0, q), homeProject, sessionBranchRef(text.slice(q + DOC_REF_QUERY.length)));
}

/** The link a candidate is, or null when it stays text. */
function linkOf(text: string, homeProject: string | null): LinkRun | null {
  if (/^https:\/\//i.test(text)) {
    let url: URL;
    try { url = new URL(text); } catch { return null; }
    if (url.protocol !== 'https:' || url.hostname === '') return null;
    // A userinfo part (`https://github.com@evil.example/`) reads as one host and opens another: no link (fix round 2 of
    // wave 186, F9).
    if (url.username !== '' || url.password !== '') return null;
    // A document anywhere but the Docs reader (D28) is text: the boundary the raise and return routes refuse at.
    if (linksDocumentOutside(text)) return null;
    return { kind: 'link', text, href: url.href, external: true };
  }
  if (text.startsWith('docs/')) {
    const href = docPathHref(text, homeProject);
    return href === null ? null : { kind: 'link', text, href, external: false };
  }
  const href = routedHref(text);
  return href === null ? null : { kind: 'link', text, href, external: false };
}

/** One reference to an item in a text (D-8194): where it starts, its words as written ("item 129", "Item #12", or a later number
 *  of a list, "13"), and the item's id. */
export interface ItemRef { readonly start: number; readonly text: string; readonly id: number }

/** A reference's number: no leading zero, at most 16 digits. Spelled once: every head, list, bare and qualified number reads it,
 *  each followed by `(?!\w)`, so no word is glued to it (review 6476 F8). */
const NUMBER = String.raw`[1-9]\d{0,15}`;
/** What comes before a later number of a list: ", ", ", and ", ", or ", ", & ", " and ", " or ", " & ". Spelled once for every
 *  list. */
const LIST_SEPARATOR = String.raw`(\s*,\s*(?:(?:and|or)\s+|&\s*)?|\s+(?:and|or)\s+|\s*&\s*)`;
/** "item N", "items N", with an optional `#`: the head of a reference. */
const REF_HEAD = new RegExp(String.raw`\b(items?)\s+(#?${NUMBER})(?!\w)`, 'gi');
/** The head of a pull request reference (D-9977): "PR 12", "PRs #12", "pull request 12", "pull requests #12". */
const PULL_HEAD = new RegExp(String.raw`\b(PRs?|pull\s+requests?)\s+(#?${NUMBER})(?!\w)`, 'gi');
/** The head of a run reference (D-9977): "run 7", "runs 7", "review 7", "reviews 7", "review run 7", "review runs 7". */
const RUN_HEAD = new RegExp(String.raw`\b(review\s+runs?|runs?|reviews?)\s+(#?${NUMBER})(?!\w)`, 'gi');
/** A later number of the same list: ", 5", ", and 6", " and 6", " or 6", " & 6". The grammar of an item list (D-8194), of a
 *  denied word's list, and of a pull request or run list after a plural head ("PRs 12 and 13", "runs 5 and 6"). */
const REF_MORE = new RegExp(String.raw`${LIST_SEPARATOR}(#?${NUMBER})(?!\w)`, 'iy');
/** A later number of a pull request or run list after a singular head (D-10002): the same separator, and only a number written
 *  with `#` ("PR #12 and #13"), so a count after a reference ("PR #12, 2 files changed", "run 7, 3 times") is no second object. */
const REF_MORE_HASH = new RegExp(String.raw`${LIST_SEPARATOR}(#${NUMBER})(?!\w)`, 'iy');
const refId = (digits: string): number | null => {
  const n = Number(digits.replace('#', ''));
  return Number.isSafeInteger(n) ? n : null;
};

/** One list a head starts: the head's word as written ("PRs", "review run") and its numbers in order, the first carrying the
 *  head ("PR #12"), each later one its own ("13"). */
interface NumberList { readonly head: string; readonly refs: readonly ItemRef[] }

/** Every list a `head` starts in a text, in order, each later number read by `more` (by default `REF_MORE`), which is asked
 *  with the head's word. The one walk of a list that items, pull requests, runs and denied words share. */
function numberListsIn(text: string, head: RegExp, more: (word: string) => RegExp = () => REF_MORE): readonly NumberList[] {
  const lists: NumberList[] = [];
  for (const m of text.matchAll(head)) {
    const refs: ItemRef[] = [];
    const id = refId(m[2]!);
    if (id !== null) refs.push({ start: m.index, text: m[0], id });
    const later = more(m[1]!);
    later.lastIndex = m.index + m[0].length;
    for (let next = later.exec(text); next !== null; next = later.exec(text)) {
      const nextId = refId(next[2]!);
      if (nextId !== null) refs.push({ start: next.index + next[1]!.length, text: next[2]!, id: nextId });
    }
    lists.push({ head: m[1]!, refs });
  }
  return lists;
}

/** Every reference to an item in a text, in order (D-8194). The first number of a reference carries its word ("items 12"),
 *  each later number of the same list is its own ("13"). */
export function itemRefsIn(text: string): readonly ItemRef[] {
  return numberListsIn(text, REF_HEAD).flatMap((l) => l.refs);
}

/** The words that head a list of numbers that are not pull requests (D-9977; calls 6719 and 6721): other things the fleet numbers,
 *  in lowercase, each singular and plural (`d` is the D-number prefix, singular only). "D-9977" never matches, for its hyphen. */
export const BARE_NUMBER_DENY_WORDS: readonly string[] = [
  'call', 'wave', 'issue', 'd', 'note', 'mail', 'claim', 'entry', 'delivery', 'timer', 'ask', 'block', 'task', 'step', 'option',
  'phase', 'round', 'finding', 'modification', 'ticket', 'checkpoint', 'epic',
].flatMap((w) => (w === 'd' ? [w] : [w, w.endsWith('y') ? `${w.slice(0, -1)}ies` : `${w}s`]));
/** A denied word, then white space or a `:` or `(`, then a number: the head of a list that stays text, "calls #6719 and #6721",
 *  "call (#5)", "wave: 275". Its list is read by `REF_MORE` like any other. */
const TEXT_HEAD = new RegExp(String.raw`\b(${BARE_NUMBER_DENY_WORDS.join('|')})(?:\s+|\s*[:(]\s*)(#?${NUMBER})(?!\w)`, 'gi');

/** One reference found in a text: its words as written, where they start and end, and what they name. A null `ref` is words
 *  that are claimed and stay text (a denied word's list). */
interface Span { readonly start: number; readonly end: number; readonly text: string; readonly ref: TextRef | null }
const spanOf = (start: number, text: string, ref: TextRef | null): Span => ({ start, end: start + text.length, text, ref });

/** A commit hash: 7 to 40 lowercase hex digits (`COMMIT_SHA_SOURCE`, the one rule), not glued to what makes it a word, a path, a
 *  file name or a longer number. After an `@` it is a commit unless the `@` is glued on its left to a word character, `/`, `.`
 *  or `-`: `name@<hash>` and `host/owner/repo@<hash>` name no repository this grammar knows, so they stay text, while an `@` at
 *  the start, after a space or after other punctuation (`(@<hash>)`, `:@<hash>`) leaves the hash a commit of the home repository. */
const COMMIT_TAIL = String.raw`(?![A-Za-z0-9_/-])(?!\.[A-Za-z0-9])`;
const COMMIT = new RegExp(String.raw`(?<![A-Za-z0-9_./#-])(?<![\w/.-]@)(${COMMIT_SHA_SOURCE})${COMMIT_TAIL}`, 'g');
/** A hash holds a digit and a letter: `deadbeef` and `1797679200` are words and numbers. */
const isCommitShape = (hash: string): boolean => /\d/.test(hash) && /[a-f]/.test(hash);
/** "owner/repo#12" or "owner/repo@<hash>" (call 6719): not preceded by a word character, a slash, a dot or a hyphen. */
const QUALIFIED = new RegExp(
  String.raw`(?<![\w/.-])([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)(?:#(${NUMBER})(?!\w)|@(${COMMIT_SHA_SOURCE})${COMMIT_TAIL})`, 'g');
/** A bare "#N": not preceded by a word character, `&` (an entity), `/` or `-`. */
const BARE_NUMBER = new RegExp(String.raw`(?<![\w&/-])#(${NUMBER})(?!\w)`, 'g');

/** The qualified references of a text. One whose owner or repo the address builders refuse (`owner-b/..#12`) is reserved as
 *  words, a span with no ref, so the number or hash in it never falls to the home repository. */
function qualifiedSpansIn(text: string): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(QUALIFIED)) {
    if (!isReleaseSourceName(m[1]) || !isReleaseSourceName(m[2])) { out.push(spanOf(m.index, m[0], null)); continue; }
    const repo = `${m[1]}/${m[2]}`;
    if (m[3] !== undefined) {
      const id = refId(m[3]);
      if (id !== null) out.push(spanOf(m.index, m[0], { kind: 'pull', id, repo }));
    } else if (isCommitShape(m[4]!)) out.push(spanOf(m.index, m[0], { kind: 'commit', id: m[4]!, repo }));
  }
  return out;
}

/** A plural head: "PRs", "pull requests", "runs", "reviews", "review runs". */
const isPluralHead = (word: string): boolean => /s$/i.test(word);

/** The spans of a pull request or run head's lists. After a singular head a later number needs its `#` (D-10002). A plural head
 *  before one number is a verb or a count ("the suite runs 10 tests", "it reviews 3 files"), so it is held as words, whole, and
 *  its `#N` is no bare one (D-10003); before a list of two or more it links every number. */
function objectListSpansIn(text: string, head: RegExp, ref: (id: number) => TextRef): Span[] {
  return numberListsIn(text, head, (word) => (isPluralHead(word) ? REF_MORE : REF_MORE_HASH)).flatMap(({ head: word, refs }) =>
    (isPluralHead(word) && refs.length === 1
      ? [spanOf(refs[0]!.start, refs[0]!.text, null)]
      : refs.map((r) => spanOf(r.start, r.text, ref(r.id)))));
}

/** Text that may say where the reference after it lives (D-10009, widening D-10004): it ends in a repository-shaped name, two
 *  names joined by `/` (`owner-b/repo-b`, so also an address or a path that ends in one: `github.com/owner-b/repo-b`,
 *  `shared/api.ts`), or in `PROSE_DROPPED`, an inline span the prose dropped (a code span, a writer's own link or image); then
 *  only spacing or punctuation, `#` aside (`: `, ` (`, `, `, a paragraph break, ` @`). Asked at one place in the whole text, so
 *  an address link just before still counts. White space is read however long it runs, as the list reads it collapsed; the
 *  punctuation marks, which a name's characters share (`.`, `-`, `/`), are read up to 64 and a name's last part up to 100
 *  characters, so the look back reads only the white space, marks and name right before the reference (measured on hostile
 *  texts in the task note). */
const NAME_GAP_MARK = String.raw`[!-"$-/:-@\[-\x60{-~]`;
const NAME_GAP = String.raw`(?:\s+(?:${NAME_GAP_MARK}\s*){0,64}|(?:${NAME_GAP_MARK}\s*){1,64})`;
const NAMED_BEFORE = new RegExp(String.raw`(?<=(?:[A-Za-z0-9_.-]/[A-Za-z0-9_.-]{1,100}|${PROSE_DROPPED})${NAME_GAP})`, 'y');
const namedBefore = (whole: string, at: number): boolean => { NAMED_BEFORE.lastIndex = at; return NAMED_BEFORE.test(whole); };

/** The pull request and commit references of a text that a name holds (D-10009): each one its owner's expression finds (a pull
 *  head, a bare `#N`, a commit) that stands right after `NAMED_BEFORE`, with the list after it, held as words, whether or not the
 *  name is a measured slug. A run or an item reference is no repository's object, so a name does not hold one. `whole` is the item's text and `from` where `text` starts in it. */
function namedSpansIn(text: string, whole: string, from: number): Span[] {
  const firsts = [
    ...[...text.matchAll(PULL_HEAD)].map((m) => [m.index, m[0]] as const),
    ...[...text.matchAll(BARE_NUMBER)].map((m) => [m.index, m[0]] as const),
    ...[...text.matchAll(COMMIT)].filter((m) => isCommitShape(m[1]!)).map((m) => [m.index, m[1]!] as const),
  ];
  const out: Span[] = [];
  for (const [start, words] of firsts) {
    if (!namedBefore(whole, from + start)) continue;
    let end = start + words.length;
    REF_MORE.lastIndex = end;
    for (let next = REF_MORE.exec(text); next !== null; next = REF_MORE.exec(text)) end = REF_MORE.lastIndex;
    out.push(spanOf(start, text.slice(start, end), null));
  }
  return out;
}

/** The lists of a text that claim their numbers and stay text (a denied word's), then its pull request and run references, with
 *  their lists. All are heads, so a bare number and a commit never take words from them. */
function headSpansIn(text: string): Span[] {
  return [
    ...numberListsIn(text, TEXT_HEAD).flatMap((l) => l.refs.map((r) => spanOf(r.start, r.text, null))),
    ...objectListSpansIn(text, PULL_HEAD, (id) => ({ kind: 'pull', id })),
    ...objectListSpansIn(text, RUN_HEAD, (id) => ({ kind: 'run', id })),
  ];
}

/** The bare "#N" of a text. */
function bareSpansIn(text: string): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(BARE_NUMBER)) {
    const id = refId(m[1]!);
    if (id !== null) out.push(spanOf(m.index, m[0], { kind: 'pull', id }));
  }
  return out;
}

/** The commit hashes of a text. */
function commitSpansIn(text: string): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(COMMIT)) if (isCommitShape(m[1]!)) out.push(spanOf(m.index, m[1]!, { kind: 'commit', id: m[1]! }));
  return out;
}

/** The spans of a text that win their words: each group in turn, earlier before later, and a span that overlaps one already won
 *  is dropped. A span won is reserved whether or not it ends as a link. In text order. */
function claim(length: number, groups: readonly (readonly Span[])[]): Span[] {
  const taken = new Uint8Array(length);
  const won: Span[] = [];
  for (const span of groups.flat()) {
    if (taken.subarray(span.start, span.end).some((t) => t === 1)) continue;
    taken.fill(1, span.start, span.end);
    won.push(span);
  }
  return won.sort((a, b) => a.start - b.start);
}

/** The object-reference groups of a text, in the order they claim words: qualified, then the references a name holds (words),
 *  then pull and run heads, then bare numbers, then commits. `whole` and `from` place the text in the item's text, which
 *  `NAMED_BEFORE` reads behind it. */
const objectGroupsIn = (text: string, whole = text, from = 0): readonly (readonly Span[])[] =>
  [qualifiedSpansIn(text), namedSpansIn(text, whole, from), headSpansIn(text), bareSpansIn(text), commitSpansIn(text)];

/** Every qualified, pull request, run and commit reference of a text, in order (D-9977): where it starts, its words as written
 *  and what it names. The first number of a list carries its head ("PR #12"), a later one is its own ("#13"); a commit's words are
 *  its hash alone. Found in the words between address candidates, which `linkRuns` asks; asked of a whole text it also reads the
 *  numbers inside an address, and it does not know item references: "items #12 and #13" gives pull requests. `linkRuns` reserves
 *  the item references first. A denied word's list ("call #5") claims its numbers and is not returned. */
export function objectRefsIn(text: string): readonly { start: number; text: string; ref: TextRef }[] {
  return claim(text.length, objectGroupsIn(text)).flatMap(({ start, text: words, ref }) => (ref === null ? [] : [{ start, text: words, ref }]));
}

/** The slug of `objects.measured` that equals `slug` without regard to case, or null. */
const measuredSlug = (objects: ObjectLinks, slug: string): string | null =>
  objects.measured.find((m) => m.toLowerCase() === slug.toLowerCase()) ?? null;

/** The link a reference is, or null when it stays its words: an item no page knows, a pull request or commit with no repository
 *  or one not measured. The address is built from `itemHref`, `runPath` or the measured repository's source, never from words. */
function refLink(span: Span, itemHref: ((id: number) => string | null) | undefined, objects: ObjectLinks | undefined): LinkRun | null {
  const { ref, text } = span;
  if (ref === null) return null;
  if (ref.kind === 'item') {
    const href = itemHref?.(ref.id) ?? null;
    return href === null ? null : { kind: 'link', text, href, external: false, ref };
  }
  if (objects === undefined) return null;
  if (ref.kind === 'run') return { kind: 'link', text, href: runPath(ref.id), external: false, ref };
  const slug = ref.repo === undefined ? objects.repo : measuredSlug(objects, ref.repo);
  const source = repoSourceOf(slug);
  const href = ref.kind === 'pull' ? pullUrl(source, ref.id) : commitUrl(source, ref.id);
  return href === null ? null : { kind: 'link', text, href, external: true, ref };
}

/** The items several texts name, each once, in the order first named (D-8194). */
export function itemRefIds(texts: readonly string[]): number[] {
  return [...new Set(texts.flatMap((t) => itemRefsIn(t).map((r) => r.id)))];
}

/** The links of a list row's texts, for its Mentions line (D-9979): every link `linkRuns` finds over the PROSE of the texts in
 *  the order given (the title, the why, the sent-back note: `itemProseText`, so code, a fenced block and a writer's own link
 *  name nothing: the page keeps the writer's address, the list omits it), the words dropped, each address once at the place it
 *  is first named, and the row's own item page left out (its reference or a console path to it: an item linking itself; an
 *  item reference links to `itemHref`'s address, so one check covers both). `itemHref` and `objects` are `linkRuns`'s, and the
 *  page splits the same prose as one text too (D-10010), so a reference cut by emphasis ("run **7**") or by a paragraph break
 *  opens the same object here and on the page. */
export function mentionLinks(
  texts: readonly string[], homeProject: string | null, itemHref: ((id: number) => string | null) | undefined,
  objects: ObjectLinks | undefined, ownItemId: number,
): readonly Extract<LinkRun, { kind: 'link' }>[] {
  const seen = new Set<string>();
  const out: Extract<LinkRun, { kind: 'link' }>[] = [];
  const ownHref = itemHref?.(ownItemId) ?? null;
  for (const text of texts) {
    for (const run of linkRuns(itemProseText(text), homeProject, itemHref, objects)) {
      if (run.kind !== 'link' || seen.has(run.href) || run.href === ownHref) continue;
      seen.add(run.href);
      out.push(run);
    }
  }
  return out;
}

/** An item's text as runs of text and links, in order; the runs' texts put together are the text, and no two text runs are
 *  adjacent. `homeProject` is the programme's home project, where a document path opens; null, a document path stays text.
 *  `itemHref` answers the page of an item a reference names, or null for a number that is no item (D-8194); absent, every
 *  item reference stays text. `objects` says where pull request, run and commit references open (D-9977); absent, none of them
 *  links, so a caller that passes nothing is as it was. */
export function linkRuns(
  text: string, homeProject: string | null, itemHref?: (id: number) => string | null, objects?: ObjectLinks,
): readonly LinkRun[] {
  const out: LinkRun[] = [];
  const pushText = (t: string): void => {
    if (t === '') return;
    const last = out.at(-1);
    if (last?.kind === 'text') out[out.length - 1] = { kind: 'text', text: last.text + t };
    else out.push({ kind: 'text', text: t });
  };
  // The words between two links, with the references in them drawn as links where an address is known. Item references claim
  // their words first, linked or not, then the address candidates `linkOf` refused (`refused`, placed in `t`: words, but the
  // object references never look inside one, as an item reference cannot), then the object references, when `objects` is given.
  const pushWords = (t: string, refused: readonly Span[], offset: number): void => {
    const items = itemRefsIn(t).map((r) => spanOf(r.start, r.text, { kind: 'item', id: r.id }));
    let from = 0;
    for (const span of claim(t.length, objects === undefined ? [items] : [items, refused, ...objectGroupsIn(t, text, offset)])) {
      const link = refLink(span, itemHref, objects);
      if (link === null) continue;
      pushText(t.slice(from, span.start));
      out.push(link);
      from = span.end;
    }
    pushText(t.slice(from));
  };
  let at = 0;
  let refused: Span[] = [];
  for (const { start, text: candidate } of linkCandidates(text)) {
    const link = linkOf(candidate, homeProject);
    if (link === null) { refused.push(spanOf(start - at, candidate, null)); continue; }
    pushWords(text.slice(at, start), refused, at);
    refused = [];
    out.push(link);
    at = start + candidate.length;
  }
  pushWords(text.slice(at), refused, at);
  return out;
}
