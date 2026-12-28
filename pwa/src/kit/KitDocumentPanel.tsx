// The Kit page's Edit as JSON (Kit W26, slice kit-document-read; ring L4, context C12): the whole kit as one JSON document
// (`GET /api/kit/document`), read only, with Copy. It decides nothing: every sentence and the reading of the answer are
// `kitDocumentWords.ts`' (L1).
//
// READ WHEN OPENED, NEVER POLLED. The document is asked for when the operator opens it and again on its own Read again. A server from
// before the document answers 404: the button goes away and the panel says the server is older, never an empty kit.
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  /** The newest read wins, and none lands after the panel is closed or gone. */
  const seq = useRef(0);
  useEffect(() => () => { seq.current += 1; }, []);

  const load = async (): Promise<void> => {
    const mine = ++seq.current;
    setOpen(true);
    setRead(null);
    setCopy('idle');
    const r = await api.kitDocument();
    if (mine === seq.current) setRead(r);
  };
  const close = (): void => { seq.current += 1; setOpen(false); };
  const copyText = async (text: string): Promise<void> => {
    const mine = seq.current;
    let done: Copy = 'copied';
    try { await navigator.clipboard.writeText(text); } catch { done = 'failed'; }
    if (mine === seq.current) setCopy(done);
  };

  if (!open) {
    return <div className="kit-actions"><Button variant="ghost" size="fit" onClick={() => { void load(); }}>{DW.open}</Button></div>;
  }
  const said = read === null ? DW.reading : documentReadWords(read);
  const text = read?.kind === 'view' ? documentTextOf(read.view) : null;
  return (
    <div className="kit-part">
      {said !== null && <p className="kit-note" role="status" data-kit-document-said={read?.kind ?? 'reading'}>{said}</p>}
      {text !== null && <pre className="kit-document" role="region" aria-label={DW.label} tabIndex={0}>{text}</pre>}
      {read?.kind !== 'absent' && (
        <div className="kit-actions">
          {text !== null && <Button variant="primary" size="fit" onClick={() => { void copyText(text); }}>{DW.copy}</Button>}
          <Button variant="ghost" size="fit" disabled={read === null} onClick={() => { void load(); }}>{DW.readAgain}</Button>
          <Button variant="ghost" size="fit" onClick={close}>{DW.close}</Button>
        </div>
      )}
      {copy !== 'idle' && <p className="kit-note" role="status" data-kit-document-copy={copy}>{copy === 'copied' ? DW.copied : DW.copyFailed}</p>}
    </div>
  );
}
