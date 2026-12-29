// The Kit page's Edit as JSON (Kit W26, slice kit-document-read; `kit/KitDocumentPanel.tsx`, ring L4, over `kit/kitDocumentWords.ts`,
// L1): the kit read as one JSON document, read only, with Copy. The api object is spied for the panel's cases; the answer's reading
// is asked directly. Neutral names only (the repository is public).
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { KitDocumentPanel } from '../src/kit/KitDocumentPanel';
import { DOCUMENT_WORDS as DW, documentReadWords, documentTextOf, readKitDocumentAnswer } from '../src/kit/kitDocumentWords';
import type { KitDocument } from '../../shared/kitDocument';

const DOC: KitDocument = {
  version: 1, storeDigest: 'a'.repeat(64),
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
  packages: [{ name: 'pkg-a@market-a', source: 'market-a', version: '1.0.0' }],
  layers: { role: { worker: ['pkg-a@market-a'] }, project: {} },
};
const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const button = (name: string): HTMLElement | null => screen.queryByRole('button', { name });
const shown = (): HTMLElement | null => screen.queryByRole('region', { name: DW.label });

let docSpy: ReturnType<typeof vi.spyOn>;
let write: ReturnType<typeof vi.fn>;
beforeEach(() => {
  docSpy = vi.spyOn(api, 'kitDocument').mockResolvedValue({ kind: 'view', view: DOC });
  write = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); Reflect.deleteProperty(navigator, 'clipboard'); });

async function open(): Promise<void> {
  render(createElement(KitDocumentPanel));
  fireEvent.click(button(DW.open)!);
  await settle();
}

describe('Edit as JSON', () => {
  it('asks for nothing until it is opened, then shows the document read only', async () => {
    render(createElement(KitDocumentPanel));
    await settle();
    expect(docSpy).not.toHaveBeenCalled();
    fireEvent.click(button(DW.open)!);
    await settle();
    expect(docSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(shown()!.textContent!)).toEqual(DOC);
    expect(screen.queryAllByRole('textbox')).toEqual([]);
  });

  it('Copy copies the text it shows and says so', async () => {
    await open();
    fireEvent.click(button(DW.copy)!);
    await settle();
    expect(write.mock.calls).toEqual([[shown()!.textContent]]);
    expect(screen.getByText(DW.copied)).toBeInTheDocument();
  });

  it('a browser that refuses the copy, or has no clipboard, is said, and the text stays', async () => {
    write.mockRejectedValueOnce(new Error('refused'));
    await open();
    fireEvent.click(button(DW.copy)!);
    await settle();
    expect(screen.getByText(DW.copyFailed)).toBeInTheDocument();
    Reflect.deleteProperty(navigator, 'clipboard');
    fireEvent.click(button(DW.readAgain)!);
    await settle();
    expect(screen.queryByText(DW.copyFailed), 'a new read starts without the last copy\'s word').toBeNull();
    fireEvent.click(button(DW.copy)!);
    await settle();
    expect(screen.getByText(DW.copyFailed)).toBeInTheDocument();
    expect(shown()).not.toBeNull();
  });

  it('a server from before the document is said to be older, with no button left and no empty kit', async () => {
    docSpy.mockResolvedValue({ kind: 'absent' });
    await open();
    expect(screen.getByRole('status')).toHaveTextContent(DW.older);
    expect(shown()).toBeNull();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it.each([
    ['refused', { kind: 'refused', word: 'store-unreadable' }], ['unreadable', { kind: 'unreadable' }], ['no answer', { kind: 'no-answer' }],
  ] as const)('a read that failed (%s) is said, never shown as a document, and can be read again', async (_what, read) => {
    docSpy.mockResolvedValueOnce(read);
    await open();
    expect(screen.getByRole('status')).toHaveTextContent(documentReadWords(read)!);
    expect(document.body.textContent).not.toContain('store-unreadable');
    expect(shown()).toBeNull();
    expect(button(DW.copy)).toBeNull();
    fireEvent.click(button(DW.readAgain)!);
    await settle();
    expect(shown()).not.toBeNull();
  });

  it('an answer that lands after Close opens nothing', async () => {
    let land: (r: { kind: 'view'; view: KitDocument }) => void = () => undefined;
    docSpy.mockReturnValueOnce(new Promise((r) => { land = r; }));
    await open();
    fireEvent.click(button(DW.close)!);
    land({ kind: 'view', view: DOC });
    await settle();
    expect(shown()).toBeNull();
    expect(button(DW.open)).not.toBeNull();
  });

  it('opened again while the first read is out, it shows the newer read, whichever lands last', async () => {
    let land: (r: { kind: 'absent' }) => void = () => undefined;
    docSpy.mockReturnValueOnce(new Promise((r) => { land = r; }));
    await open();
    fireEvent.click(button(DW.close)!);
    fireEvent.click(button(DW.open)!);
    await settle();
    land({ kind: 'absent' });
    await settle();
    expect(JSON.parse(shown()!.textContent!)).toEqual(DOC);
  });
});

describe('readKitDocumentAnswer', () => {
  it('reads a whole document, and its text reads back to it', () => {
    const read = readKitDocumentAnswer(200, { ok: true, document: DOC });
    expect(read).toEqual({ kind: 'view', view: DOC });
    expect(JSON.parse(documentTextOf(DOC))).toEqual(DOC);
    expect(documentReadWords(read)).toBeNull();
  });

  it.each<[string, unknown]>([
    ['no body', null], ['no document', { ok: true }], ['not ok', { ok: false, document: DOC }], ['another version', { ok: true, document: { ...DOC, version: 2 } }],
    ['a field nothing here knows', { ok: true, document: { ...DOC, flows: [] } }], ['a wrong type', { ok: true, document: { ...DOC, packages: [{ name: 7, source: '', version: '' }] } }],
  ])('a 200 with %s is unreadable, never a smaller document', (_what, body) => {
    expect(readKitDocumentAnswer(200, body)).toEqual({ kind: 'unreadable' });
  });

  it('a 404 is an older server and a refusal keeps its word', () => {
    expect(readKitDocumentAnswer(404, { ok: false, error: 'not-found' })).toEqual({ kind: 'absent' });
    expect(readKitDocumentAnswer(503, { ok: false, error: 'store-unreadable' })).toEqual({ kind: 'refused', word: 'store-unreadable' });
  });
});
