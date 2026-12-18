// The place a Docs fragment names, and what its arrival marks (native Docs reader wave 97, run 4918; plan
// `docs/superpowers/plans/2026-12-04-docs-fragment-arrival-mark.md` §2 and §3). Ring L1: pure decisions over a document
// tree, no I/O, no timer and no React. `DocsLeaf.tsx` acts on the plain view's answer (the mark and its deadline). The reader
// frame's arrival is the library's own since 1.3.0 (native Docs reader wave 130, D-9950): the bridge opens the frame at the
// fragment as written, so, for the frame, this file keeps only the decoder the opening hash goes through (the plain view's
// target and mark constants stay).
//
// Ids are compared as strings: no selector is ever built from document text, and no document text reaches a class name or a
// style value (the mark is the fixed attribute `ARRIVAL_MARK_ATTR`).

/** How long the mark stays, in milliseconds: the shared library's own flash (`FLASH_MS` in its `enhance/nav.js`), so a mark in
 *  the plain view and one in the reader frame last alike. `docs.css`'s animation names the same span. */
export const FRAGMENT_MARK_MS = 1900;

/** The attribute the plain view's mark sets, with an empty value, on the element `fragmentTarget` names. */
export const ARRIVAL_MARK_ATTR = 'data-arrival-mark';

/** A fragment as the frame matches it: the address bar holds it percent-encoded, and the frame matches decoded ids. Decoded
 *  once; a malformed escape keeps the raw text. The one decoder of a Docs fragment: `fragmentTarget` and the frame's opening
 *  hash both go through it. */
export function decodedOnce(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/** The element inside `root` whose id is `fragment` as written, or `fragment` decoded once (`decodedOnce`). The ids are compared
 *  as strings, so no selector is ever built from document text (spec 4.11 names `CSS.escape`; this needs no escaping, and jsdom
 *  has no `CSS`). An empty fragment names nothing. It is also the element the plain view marks: the plain view draws comments as
 *  literal text (spec 2026-10-01 §4.11), so every id it has is carried by the element it names. */
export function fragmentTarget(root: ParentNode, fragment: string): Element | null {
  if (fragment === '') return null;
  const decoded = decodedOnce(fragment);
  for (const el of root.querySelectorAll('[id]')) {
    if (el.id === fragment || el.id === decoded) return el;
  }
  return null;
}

