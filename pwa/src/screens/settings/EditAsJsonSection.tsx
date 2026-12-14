// Settings › Edit as JSON (settings plan 2026-12-13, wave S1, Task 5; spec 2026-12-08 §4): the live settings document in a
// read-only `<textarea>`, with Copy all and Download. It offers no Paste, Check or Apply yet; wave S2 adds them to this file and
// `editAsJsonWords.ts`. Ring L4: it draws and calls and decides nothing; the text is `documentText`'s (L1), and Copy all and
// Download hand out exactly that string.
//
// A READ IS THE DOCUMENT OR A FAILED READ. `api.settingsDocument` rejects on every non-2xx; an answer without a document object is
// the same failure, and a failed read shows the error line and Retry, never an empty box presented as the document.
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@ccrc/ui';
import type { SettingsDocument } from '../../../../shared/settingsDoc';
import { api } from '../../lib/api';
import type { ReadOpts } from '../../lib/api';
import { onAuthRegained } from '../../lib/auth';
import {
  EDIT_AS_JSON_COPIED, EDIT_AS_JSON_COPY, EDIT_AS_JSON_COPY_FAILED, EDIT_AS_JSON_DOWNLOAD, EDIT_AS_JSON_FILE_NAME, EDIT_AS_JSON_LABEL,
  EDIT_AS_JSON_LEAD, EDIT_AS_JSON_READING, EDIT_AS_JSON_READ_FAILED, EDIT_AS_JSON_RETRY, documentText,
} from './editAsJsonWords';
import './settings.css';

/** The one door the page calls, which a test replaces. */
export interface EditAsJsonApi {
  settingsDocument(opts?: ReadOpts): Promise<{ readonly ok: true; readonly document: SettingsDocument }>;
}

type Slot = { readonly s: 'loading' } | { readonly s: 'ok'; readonly text: string } | { readonly s: 'failed' };
type Copy = 'idle' | 'copied' | 'failed';

/** Saves `text` as `name` through a Blob and an object URL on an `<a download>`, revoked after the click. */
function saveAs(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** The page's one status line, written once (the markup census): a failed read's, or Copy all's outcome. */
function StatusLine({ which, children }: { which: 'failed' | 'copy'; children: string }): ReactNode {
  return <p className="settings-note" role="status" data-edit-as-json={which}>{children}</p>;
}

export function EditAsJsonSection({ settingsApi = api }: { settingsApi?: EditAsJsonApi }): ReactNode {
  const [slot, setSlot] = useState<Slot>({ s: 'loading' });
  const [nonce, setNonce] = useState(0);
  const [copy, setCopy] = useState<Copy>('idle');

  useEffect(() => {
    let live = true;
    settingsApi.settingsDocument().then((answer) => {
      if (!live) return;
      const doc = (answer as { document?: unknown } | null)?.document;
      setSlot(typeof doc === 'object' && doc !== null ? { s: 'ok', text: documentText(doc as SettingsDocument) } : { s: 'failed' });
    }, () => { if (live) setSlot({ s: 'failed' }); });
    return () => { live = false; };
  }, [settingsApi, nonce]);
  const reread = useCallback(() => setNonce((n) => n + 1), []);
  // A sign-in again reads the document again: it was refused (or never read) while this device had no session.
  useEffect(() => onAuthRegained(reread), [reread]);

  if (slot.s === 'loading') return <p className="settings-note" data-edit-as-json="loading">{EDIT_AS_JSON_READING}</p>;
  if (slot.s === 'failed') {
    return (
      <>
        <StatusLine which="failed">{EDIT_AS_JSON_READ_FAILED}</StatusLine>
        <Button variant="ghost" size="fit" onClick={() => { setSlot({ s: 'loading' }); setCopy('idle'); reread(); }}>{EDIT_AS_JSON_RETRY}</Button>
      </>
    );
  }
  const { text } = slot;
  const onCopy = (): void => {
    // `navigator.clipboard` is absent outside a secure context, whatever the DOM types say.
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (clipboard === undefined) { setCopy('failed'); return; }
    let written: Promise<void>;
    try { written = clipboard.writeText(text); } catch { setCopy('failed'); return; }
    written.then(() => setCopy('copied'), () => setCopy('failed'));
  };
  return (
    <>
      <p className="settings-note">{EDIT_AS_JSON_LEAD}</p>
      <textarea
        className="edit-as-json-text"
        aria-label={EDIT_AS_JSON_LABEL}
        readOnly
        spellCheck={false}
        rows={24}
        value={text}
        data-edit-as-json="document"
      />
      <div className="edit-as-json-actions">
        <Button variant="ghost" size="fit" onClick={onCopy}>{EDIT_AS_JSON_COPY}</Button>
        <Button variant="ghost" size="fit" onClick={() => saveAs(EDIT_AS_JSON_FILE_NAME, text)}>{EDIT_AS_JSON_DOWNLOAD}</Button>
      </div>
      {copy !== 'idle' && (
        <StatusLine which="copy">{copy === 'copied' ? EDIT_AS_JSON_COPIED : EDIT_AS_JSON_COPY_FAILED}</StatusLine>
      )}
    </>
  );
}
