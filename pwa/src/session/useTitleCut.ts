// Whether the session heading is cut: the title's box (review 4838 G2) or Instrument's in-heading crumb (D-9895), read
// from the laid-out page for `HeaderTitleText`, which draws the title as a toggle button only while the heading is cut,
// the title is open or it is focused (`titleToggle`). L4: it observes the DOM and holds state.
//
// Why not `useMeasured` (`lib/useMeasured.ts`): that observer hands a reader one element's width through a ref that
// never changes. This decision needs the text's width against its box (`textCut`), follows an element React replaces
// (the span and the button are two elements, so the node changes under it), and holds while the title is open. It
// decides one control's shape, not a layout from a width.
import { useLayoutEffect, useState } from 'react';
import { textCut } from '../lib/textCut';

/** Instrument's crumb, the heading's own child before the title (absent in Refined, whose crumb sits outside the heading). */
function headingCrumb(el: HTMLElement): HTMLElement | null {
  return el.parentElement?.querySelector<HTMLElement>(':scope > .chat-crumb') ?? null;
}

/** Whether the heading draws an ellipsis: `textCut` for the title's own box, or for the in-heading crumb (D-9895). The
 *  crumb counts because the title is the only control that can open the heading: a crumb cut beside a whole title would
 *  otherwise have no way to be read. Read in a layout effect when `el` changes (before paint) and on every callback of
 *  one `ResizeObserver` on each of the two boxes. An uncut box is its text's width, so a longer text, or a narrower row,
 *  resizes the box at the moment it becomes cut, and a cut box resizes when the row widens or the text shortens below
 *  it. A typed rename can hit the exact width before the next letter overflows.
 *
 *  `crumbKey` names the crumb's node: the caller changes it when React replaces or inserts that node while the title's
 *  node stays (a deep link's fallback crumb, a plain span, becomes the row's typed label when the row arrives). It is a
 *  dependency only, so the effect looks the crumb up again (final review N-1).
 *
 *  While `open` nothing is read and no observer stands: an open title wraps and reads uncut, and the last closed reading
 *  stays, so a close that does not focus the button (a tap in Safari) does not swap it for a span and back in the frame
 *  it closes. When `open` turns true the effect's cleanup disconnects the closed observer and the new run does nothing;
 *  when it turns false the new run reads once, in the closed shape and before paint, and installs a fresh observer. No
 *  callback reads `open` through a closure or a ref: an observer exists only while closed. False while `el` is null. */
export function useTitleCut(el: HTMLElement | null, open: boolean, crumbKey: string): boolean {
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    if (el === null) {
      setCut(false);
      return undefined;
    }
    if (open) return undefined;
    const crumb = headingCrumb(el);
    const read = (): boolean => textCut(el) || (crumb !== null && textCut(crumb));
    setCut(read());
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setCut(read()));
    ro.observe(el);
    if (crumb !== null) ro.observe(crumb);
    // A typed title can grow past the fixed width without resizing its box.
    // Watch just that label until it becomes a toggle or the header leaves.
    const label = el.querySelector('.chat-title-typed');
    const typing = label && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => setCut(read())) : null;
    if (label) typing?.observe(label, { childList: true, characterData: true, subtree: true });
    return () => { ro.disconnect(); typing?.disconnect(); };
  }, [el, open, crumbKey]);
  return cut;
}
