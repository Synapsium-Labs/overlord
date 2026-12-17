// Whether the session title's box is cut (review 4838 G2), read from the laid-out page for `HeaderTitleText`, which draws the
// title as a toggle button only while it is cut, open or focused (`titleToggle`). L4: it observes the DOM and holds state.
//
// Why not `useMeasured` (`lib/useMeasured.ts`): that observer hands a reader one element's width through a ref that never
// changes. This decision needs the text's width against its box (`textCut`), follows an element React replaces (the span and the
// button are two elements, so the node changes under it), and holds while the title is open. It decides one control's shape,
// not a layout from a width.
import { useLayoutEffect, useState } from 'react';
import { textCut } from '../lib/textCut';

/** `textCut(el)` for the title's own box: read in a layout effect when `el` changes (before paint) and on every callback of
 *  one `ResizeObserver` on `el`. One observer is enough: an uncut title's box is its text's width, so a longer text, or a
 *  narrower row, resizes the box at the moment it becomes cut, and a cut box resizes when the row widens or the text shortens
 *  below it. No heading observer and no `MutationObserver`.
 *
 *  While `open` nothing is read and no observer stands: an open title wraps and reads uncut, and the last closed reading
 *  stays, so a close that does not focus the button (a tap in Safari) does not swap it for a span and back in the frame it
 *  closes. When `open` turns true the effect's cleanup disconnects the closed observer and the new run does nothing; when it
 *  turns false the new run reads once, in the closed shape and before paint, and installs a fresh observer. No callback reads
 *  `open` through a closure or a ref: an observer exists only while closed. False while `el` is null. */
export function useTitleCut(el: HTMLElement | null, open: boolean): boolean {
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    if (el === null) {
      setCut(false);
      return undefined;
    }
    if (open) return undefined;
    setCut(textCut(el));
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setCut(textCut(el)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, open]);
  return cut;
}
