// Links found in a rendered Markdown tree's prose (desktop-polish wave 186): the item renderer hands the tree's prose, joined as
// one text in reading order (D-10010, fix round 2 of wave 275), to its caller's splitter (an item's `linkRuns`,
// `ledgers/ledgerLinks.ts`: item references, console paths, repository document paths) and draws each text node's share of the
// link runs as an anchor that says where it goes. Text inside code, a fenced block or a link
// is never split, so a path or a number in code stays code and a link never holds a link; a link the writer made is judged by
// the same splitter (`judgeAnchor`), so the text links nothing its prose would not, and a refused link's words are walked for
// addresses only (fix round 1, F1; call 6791). The item's anchor draws only what this step marked (`TEXT_LINK_ATTR`): any
// other anchor is words. Pure and copy-on-write: the tree a
// parse returned (the worker's, or one react-markdown made) is never written, so the same outcome can be drawn twice.
import type { Element, ElementContent, Root, RootContent, Text } from 'hast';
import { PROSE_DROPPED } from '../../../shared/itemText';

/** One run of a prose text: words as they are, or a link. `external` is an outside page (a new tab, no opener); otherwise
 *  `href` is a path inside the console. The shape of an item's `LinkRun`. */
export type TextLinkRun =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'link'; readonly text: string; readonly href: string; readonly external: boolean; readonly ref?: { readonly kind: string } };

/** The one reference kind a writer's own link or image address keeps (D-9978): `[x](#12)` is its words, not a pull request
 *  link, so any other kind, one named today or added later, is refused as an address (fails closed). A run with no `ref` (an
 *  address) or an `item` one is judged as before. The kind is named here, not imported (L1 reads no ledgers). */
const REF_KIND_KEPT_AS_ADDRESS = 'item';

/** The one link a splitter reads a whole address as, or null: not a link, not the whole address, or a refused reference. */
function wholeLink(runs: readonly TextLinkRun[], address: unknown): Extract<TextLinkRun, { kind: 'link' }> | null {
  const only = runs.length === 1 ? runs[0]! : null;
  if (only === null || only.kind !== 'link' || only.text !== address) return null;
  return only.ref === undefined || only.ref.kind === REF_KIND_KEPT_AS_ADDRESS ? only : null;
}

/** What splits one prose text into runs. */
export type TextLinkSplitter = (text: string) => readonly TextLinkRun[];

/** The property an anchor this step made carries: `external` or `internal`, the splitter's own decision, which the item's
 *  anchor component honours as it is (react-markdown hands it on as `data-text-link`). */
export const TEXT_LINK_PROP = 'dataTextLink';
export const TEXT_LINK_ATTR = 'data-text-link';

/** Elements whose text is never split. */
const NEVER_SPLIT: ReadonlySet<string> = new Set(['a', 'code', 'pre', 'kbd']);

type Parent = Root | Element;

/** A Markdown link the writer made (`[words](address)`, `<address>`), judged by the same splitter as the prose: it stays a
 *  link only when the splitter reads its whole address as one link, which then carries the splitter's address and decision;
 *  otherwise its words stay, as text. So an item's text links exactly what its prose would (an `https` page, a console path,
 *  a repository document path), never a `javascript:` address, an `http:` page or a document outside the Docs reader. */
function judgeAnchor<T extends RootContent | ElementContent>(el: Element, split: TextLinkSplitter): T[] {
  const href = el.properties['href'];
  const runs = typeof href === 'string' && href !== '' ? split(href) : [];
  const only = wholeLink(runs, href);
  if (only !== null) {
    const words = wordsOf(el.children);
    // Words that are an address or a path of their own, other than this one, would say one place and open another: the link
    // is drawn as where it opens (fix round 1 of wave 186, A3).
    const children: ElementContent[] = words !== null && words !== href && LOOKS_LIKE_ADDRESS.test(words) ? [{ type: 'text', value: only.text }] : el.children;
    const judged: Element = { ...el, children, properties: { ...el.properties, href: only.href, [TEXT_LINK_PROP]: only.external ? 'external' : 'internal' } };
    return [judged as T];
  }
  // A refused link is its words. They are split alone, into address links only, each drawn as where it opens, and every
  // reference in them ("[PR #12](#99)") is drawn as its words, so it never opens an object the writer did not point at (call
  // 6791). An anchor or image inside them is judged by that narrowed splitter, so it too is kept only as an address, never
  // handed on as it came (fix round 1 of wave 186, F1; review 6476 F7).
  const narrowed = addressesOnly(split);
  return splitChildren(el.children as T[], narrowed, (t) => narrowed(t.value));
}

/** `split`, with every reference link drawn as its words: what a refused link's words may still link is an address they
 *  spell, never an object they name. */
const addressesOnly = (split: TextLinkSplitter): TextLinkSplitter => (text) =>
  split(text).map((r) => (r.kind === 'link' && r.ref !== undefined ? { kind: 'text', text: r.text } : r));

/** Words that read as an address or a path: one token holding a scheme's colon or a slash, or starting `www.`. */
const LOOKS_LIKE_ADDRESS = /^(?=\S+$)(?:[A-Za-z][A-Za-z0-9+.-]*:|www\.|.*\/)/;

/** A link's words when they are text alone, else null. */
function wordsOf(children: readonly ElementContent[]): string | null {
  let out = '';
  for (const c of children) {
    if (c.type !== 'text') return null;
    out += c.value;
  }
  return out.trim();
}

/** An image the writer made (`![words](address)`), judged by the same splitter: the item never fetches it, and draws it as a
 *  link only when the splitter reads its whole address as one link (marked as an anchor it made is); otherwise its alt text
 *  stays, as text. So an image cannot link what the prose would not (security review of wave 186). */
function judgeImage<T>(el: Element, split: TextLinkSplitter): T[] {
  const src = el.properties['src'];
  const alt = el.properties['alt'];
  const runs = typeof src === 'string' && src !== '' ? split(src) : [];
  const only = wholeLink(runs, src);
  if (only !== null) {
    return [{ ...el, properties: { ...el.properties, src: only.href, [TEXT_LINK_PROP]: only.external ? 'external' : 'internal' } } as T];
  }
  return typeof alt === 'string' && alt !== '' ? [{ type: 'text', value: alt } as T] : [];
}

/** The children of `parent` with every prose text drawn from its runs (`runsOf`), or the same array when nothing changed. `split`
 *  judges a writer's link or image address. */
function splitChildren<T extends RootContent | ElementContent>(
  children: readonly T[], split: TextLinkSplitter, runsOf: (node: Text) => readonly TextLinkRun[],
): T[] {
  let out: T[] | null = null;
  children.forEach((node, i) => {
    let next: T[] = [node];
    if (node.type === 'text') {
      const runs = runsOf(node);
      if (runs.some((r) => r.kind === 'link')) {
        next = runs.map((r) => (r.kind === 'text'
          ? { type: 'text', value: r.text }
          : {
            type: 'element', tagName: 'a',
            properties: { href: r.href, [TEXT_LINK_PROP]: r.external ? 'external' : 'internal' },
            children: [{ type: 'text', value: r.text }],
          }) as T);
      }
    } else if (node.type === 'element' && node.tagName === 'a') {
      next = judgeAnchor<T>(node, split);
    } else if (node.type === 'element' && node.tagName === 'img') {
      next = judgeImage<T>(node, split);
    } else if (node.type === 'element' && !NEVER_SPLIT.has(node.tagName)) {
      const kids = splitChildren(node.children, split, runsOf);
      if (kids !== node.children) next = [{ ...node, children: kids } as T];
    }
    if (next.length !== 1 || next[0] !== node) {
      out ??= children.slice(0, i);
      out.push(...next);
    } else if (out !== null) {
      out.push(node);
    }
  });
  return out ?? (children as T[]);
}

/** Inline marks whose text runs on in the sentence around them: no break between their text and the words beside it. */
const RUNS_ON: ReadonlySet<string> = new Set(['strong', 'em', 'del']);
/** What stands in the joined prose for a span the page draws but never splits: the mark the list's prose leaves for it. */
const DROPPED_SPAN = ` ${PROSE_DROPPED} `;

/** The tree's prose as one text, in reading order, and where each prose text node starts in it (D-10010). Emphasis runs on with
 *  the words beside it; any other element is a break (a space); a link, an image, inline code and `kbd` stand as the list's
 *  prose leaves them (`DROPPED_SPAN`), and a fenced block as a break, which the list leaves too. */
function joinProse(children: readonly (RootContent | ElementContent)[], joined: { text: string; at: Map<Text, number> }): void {
  for (const node of children) {
    if (node.type === 'text') { joined.at.set(node, joined.text.length); joined.text += node.value; continue; }
    if (node.type !== 'element') continue;
    if (node.tagName === 'pre') joined.text += ' ';
    else if (node.tagName === 'a' || node.tagName === 'img' || NEVER_SPLIT.has(node.tagName)) joined.text += DROPPED_SPAN;
    else if (RUNS_ON.has(node.tagName)) joinProse(node.children, joined);
    else { joined.text += ' '; joinProse(node.children, joined); joined.text += ' '; }
  }
}

/** The part of `runs` (which put together are the joined text; `starts[i]` is where run `i` starts in it) that lies in
 *  `[start, end)`, found by a binary search, so a long item costs no more than its runs. A link cut by the edge keeps its address
 *  and `ref`; the spaces at either end of a cut piece are words, so an anchor never opens or closes on a space. */
function runsWithin(runs: readonly TextLinkRun[], starts: readonly number[], start: number, end: number): TextLinkRun[] {
  const out: TextLinkRun[] = [];
  const pushText = (t: string): void => {
    if (t === '') return;
    const last = out.at(-1);
    if (last?.kind === 'text') out[out.length - 1] = { kind: 'text', text: last.text + t };
    else out.push({ kind: 'text', text: t });
  };
  let lo = 0;
  let hi = runs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= start) lo = mid; else hi = mid - 1;
  }
  for (let i = lo; i < runs.length && starts[i]! < end; i++) {
    const run = runs[i]!;
    const at = starts[i]!;
    const from = Math.max(at, start);
    const to = Math.min(at + run.text.length, end);
    if (from < to) {
      const piece = run.text.slice(from - at, to - at);
      if (run.kind === 'text') pushText(piece);
      else {
        const word = piece.trim();
        const lead = piece.length - piece.trimStart().length;
        pushText(piece.slice(0, lead));
        if (word !== '') out.push({ ...run, text: word });
        pushText(piece.slice(lead + word.length));
      }
    }
  }
  return out;
}

/** The tree with its prose texts split by `split`; the same tree when no text holds a link. The prose is split once, as one text
 *  (D-10010): each text node is judged with the words around it, as the list's Mentions line judges the item's prose, so
 *  emphasis or a paragraph break never changes what a reference opens. A link's own words are split alone (`judgeAnchor`).
 *  Recursion follows element depth, which the parse has already bounded (`MD_MAX_TREE_DEPTH`). */
export function linkProseRuns<T extends Parent>(tree: T, split: TextLinkSplitter): T {
  const children = tree.children as readonly (RootContent | ElementContent)[];
  const joined = { text: '', at: new Map<Text, number>() };
  joinProse(children, joined);
  const runs = joined.text === '' ? [] : split(joined.text);
  const starts: number[] = [];
  runs.reduce((at, r) => { starts.push(at); return at + r.text.length; }, 0);
  // Every text node this walk draws was joined: the two walks enter the same elements. A node that was not is split alone,
  // as before D-10010, rather than given another node's runs.
  const runsOf = (node: Text): readonly TextLinkRun[] => {
    const start = joined.at.get(node);
    return start === undefined ? split(node.value) : runsWithin(runs, starts, start, start + node.value.length);
  };
  const kids = splitChildren(children, split, runsOf);
  return kids === tree.children ? tree : { ...tree, children: kids } as T;
}
