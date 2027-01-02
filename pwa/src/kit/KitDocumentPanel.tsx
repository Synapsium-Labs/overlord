// The Kit page's Edit as JSON (Kit W26, slice kit-document-read; ring L4, context C12): the whole kit as one JSON document
// (`GET /api/kit/document`), read only, with Copy. It decides nothing: every sentence and the reading of the answer are
// `kitDocumentWords.ts`' (L1).
//
// READ WHEN OPENED, NEVER POLLED. The document is asked for when the operator opens it and again on its own Read again. A server from
// before the document answers 404: the button goes away and the panel says the server is older, never an empty kit.
//
// THE FOCUS NEVER FALLS TO THE PAGE. Opening gives it to the message, a read that lands hands it on to the document, and Close gives
// it back to Edit as JSON. A read that lands moves only a focus the panel holds, so a person who has moved on keeps theirs. The
// message is one live region that stays while the panel is open, so a screen reader hears each read land.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@ccrc/ui';
import type { KitDocument } from '../../../shared/kitDocument';
import { api } from '../lib/api';
import { DOCUMENT_WORDS as DW, documentReadWords, documentTextOf } from './kitDocumentWords';
import type { KitRead } from './kitWords';

type Copy = 'idle' | 'copied' | 'failed';

export function KitDocumentPanel(): ReactNode {
  const [open, setOpen] = useState(false);
  /** `null` is the read in flight. */
  const [read, setRead] = useState<KitRead<KitDocument> | null>(null);
  const [copy, setCopy] = useState<Copy>('idle');
  /** The newest read wins. Opening always reads again, so a closed panel keeps nothing. */
  const seq = useRef(0);

  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const shown = useRef<HTMLPreElement>(null);
  /** Whether the focus is the panel's to place after the change being drawn: it held it before, or its own button asked. */
  const ours = useRef(false);
  const holdsFocus = (): boolean => root.current?.contains(document.activeElement) ?? false;
  useLayoutEffect(() => {
    if (!ours.current) return;
    ours.current = false;
    if (!open) opener.current?.focus();
    else if (shown.current !== null && document.activeElement === message.current) shown.current.focus();
    else if (!holdsFocus()) message.current?.focus();
  }, [open, read]);

  const load = async (): Promise<void> => {
    const mine = ++seq.current;
    ours.current = !open || holdsFocus();
    setOpen(true);
    setRead(null);
    setCopy('idle');
    const r = await api.kitDocument();
    if (mine !== seq.current) return;
    ours.current = holdsFocus();
    setRead(r);
  };
  const close = (): void => { ours.current = true; setOpen(false); };
  const copyText = async (text: string): Promise<void> => {
    const mine = seq.current;
    let done: Copy = 'copied';
    try { await navigator.clipboard.writeText(text); } catch { done = 'failed'; }
    if (mine === seq.current) setCopy(done);
  };

  if (!open) {
    return <div ref={root} className="kit-actions"><Button ref={opener} variant="ghost" size="fit" onClick={() => { void load(); }}>{DW.open}</Button></div>;
  }
  const said = read === null ? DW.reading : documentReadWords(read);
  const text = read?.kind === 'view' ? documentTextOf(read.view) : null;
  return (
    <div ref={root} className="kit-part">
      <p ref={message} className={said === null ? 'sr-only' : 'kit-note'} role="status" tabIndex={-1} data-kit-document-said={read?.kind ?? 'reading'}>{said ?? DW.shown}</p>
      {text !== null && <pre ref={shown} className="kit-document" role="region" aria-label={DW.label} tabIndex={0}>{text}</pre>}
      {read?.kind !== 'absent' && (
        <div className="kit-actions">
          {text !== null && <Button variant="primary" size="fit" onClick={() => { void copyText(text); }}>{DW.copy}</Button>}
          <Button variant="ghost" size="fit" onClick={() => { void load(); }}>{DW.readAgain}</Button>
          <Button variant="ghost" size="fit" onClick={close}>{DW.close}</Button>
        </div>
      )}
      {copy !== 'idle' && <p className="kit-note" role="status" data-kit-document-copy={copy}>{copy === 'copied' ? DW.copied : DW.copyFailed}</p>}
    </div>
  );
}
