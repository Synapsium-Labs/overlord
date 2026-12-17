// The one reader of whether an element's text is cut (moved out of `docs/DocsHead.tsx`, where it was `nameCut`; the Docs
// head's row stage asks it of the page's name). It reads the laid-out page, so it is a DOM reader: L4. A pure decider of
// a layout is not here; each caller decides what a cut text means.

/** Whether the element's text is cut: the integer `scrollWidth` over `clientWidth`, or a cut by a fraction of a pixel,
 *  which still draws its ellipsis while those two agree: its text's own width against its box's. Unmeasurable (no Range
 *  geometry): not cut. */
export function textCut(el: HTMLElement): boolean {
  if (el.scrollWidth > el.clientWidth) return true;
  const text = document.createRange();
  text.selectNodeContents(el);
  if (typeof text.getBoundingClientRect !== 'function') return false;
  return text.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.01;
}
