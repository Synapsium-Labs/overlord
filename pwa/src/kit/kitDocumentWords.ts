// The words and pure readings of the Kit page's Edit as JSON (Kit W26, slice kit-document-read). Ring L1, context C12: no React, no
// fetch, no DOM. `KitDocumentPanel.tsx` draws them and decides nothing.
//
// THE DOCUMENT HAS ONE READER, `shared/kitDocument.ts#judgeKitDocument`. The server's answer is read through it here, so the panel never
// shows a value nothing judged, and an answer it refuses reads as unreadable, never as an empty kit. The size limit is for a text a
// person gives (`readKitDocument`), so a large kit is shown whole.
import { judgeKitDocument, type KitDocument } from '../../../shared/kitDocument';
import { isRecord } from '../lib/wire';
import { doorWordText, readKit, type KitRead } from './kitWords';

export const DOCUMENT_WORDS = {
  title: 'Edit as JSON',
  purpose: 'The whole kit as one JSON document: every source, package and layer. For now it only reads.',
  open: 'Edit as JSON',
  close: 'Close',
  copy: 'Copy',
  copied: 'Copied.',
  copyFailed: 'The browser did not allow the copy. Select the text and copy it by hand.',
  readAgain: 'Read the document again',
  reading: 'Reading the kit document…',
  shown: 'The kit document is shown.',
  label: 'Kit document',
  older: 'This server is older than this console and has no kit document. Update the server to read the kit as JSON.',
  unreadable: 'This console could not read the kit document. It may be older than the server: reload it.',
  noAnswer: 'The kit document read got no answer. Read it again.',
  refused: (why: string) => `The kit document could not be read: ${why}`,
} as const;

/** The document of an `ok` answer, or null for any body the one reader refuses. */
function documentOf(body: unknown): KitDocument | null {
  if (!isRecord(body) || body['ok'] !== true) return null;
  const read = judgeKitDocument(body['document']);
  return read.ok ? read.document : null;
}

export const readKitDocumentAnswer = (status: number, body: unknown): KitRead<KitDocument> => readKit(status, body, documentOf);

/** The document as text, the one the panel shows and Copy copies. */
export const documentTextOf = (doc: KitDocument): string => JSON.stringify(doc, null, 2);

/** Why there is no document to show, in words; null for a read that has one. */
export function documentReadWords(read: KitRead<KitDocument>): string | null {
  switch (read.kind) {
    case 'view': return null;
    case 'absent': return DOCUMENT_WORDS.older;
    case 'refused': return DOCUMENT_WORDS.refused(doorWordText(read.word));
    case 'unreadable': return DOCUMENT_WORDS.unreadable;
    case 'no-answer': return DOCUMENT_WORDS.noAnswer;
  }
}
