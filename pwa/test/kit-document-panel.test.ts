// The Kit page's Edit as JSON (Kit W26; `kit/KitDocumentPanel.tsx`, ring L4, over `kit/kitDocumentWords.ts`, L1): the kit read as one
// JSON document, with Copy. Editing it is `kit-document-preview.test.ts`'s. The api object is spied for the panel's cases; the answer's reading
// is asked directly. Neutral names only (the repository is public).
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, createApi } from '../src/lib/api';
import { KitDocumentPanel } from '../src/kit/KitDocumentPanel';
import { KitScreen } from '../src/kit/KitScreen';
import { DOCUMENT_WORDS as DW, documentReadWords, documentTextOf, readKitDocumentAnswer } from '../src/kit/kitDocumentWords';
import type { KitRead } from '../src/kit/kitWords';
import { KIT_DOCUMENT_MAX_BYTES, readKitDocument, type KitDocument } from '../../shared/kitDocument';
import { utf8Bytes } from '../../shared/utf8';

const DOC: KitDocument = {
  version: 1, storeDigest: 'a'.repeat(64),
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
  packages: [{ name: 'pkg-a@market-a', source: 'market-a', version: '1.0.0' }],
  layers: { role: { worker: ['pkg-a@market-a'] }, project: {} },
};
const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const button = (name: string): HTMLElement | null => screen.queryByRole('button', { name });
const shown = (): HTMLElement | null => screen.queryByRole('region', { name: DW.label });
/** The panel's one message. */
const said = (): string | null => document.querySelector('[data-kit-document-said]')?.textContent ?? null;
/** A document over the limit of a given text. */
const LARGE: KitDocument = { ...DOC, packages: Array.from({ length: 3000 }, (_, i) => ({ name: `pkg-${i}-${'x'.repeat(40)}@market-a`, source: 'market-a', version: '1.0.0' })) };
/** The next read, held until it is landed. */
const pending = (): { land: (r: KitRead<KitDocument>) => void } => {
  let land: (r: KitRead<KitDocument>) => void = () => undefined;
  docSpy.mockReturnValueOnce(new Promise((r) => { land = r; }));
  return { land: (r) => land(r) };
};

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
  it('asks for nothing until it is opened, then shows the document, and the same text in the one box that edits it', async () => {
    render(createElement(KitDocumentPanel));
    await settle();
    expect(docSpy).not.toHaveBeenCalled();
    fireEvent.click(button(DW.open)!);
    await settle();
    expect(docSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(shown()!.textContent!)).toEqual(DOC);
    expect(shown()!.matches('[contenteditable], textarea')).toBe(false);
    expect(screen.getAllByRole('textbox').map((b) => (b as HTMLTextAreaElement).value)).toEqual([shown()!.textContent]);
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

  it('a second read that is still out shows that it is reading, never the document before it (review 6718 M6)', async () => {
    await open();
    const second = pending();
    fireEvent.click(button(DW.readAgain)!);
    await settle();
    expect(said()).toBe(DW.reading);
    expect(shown()).toBeNull();
    expect(button(DW.copy)).toBeNull();
    second.land({ kind: 'view', view: { ...DOC, sources: [] } });
    await settle();
    expect(JSON.parse(shown()!.textContent!)).toEqual({ ...DOC, sources: [] });
  });

  it('a copy that lands after a newer read was asked for says nothing', async () => {
    let copied: () => void = () => undefined;
    write.mockReturnValueOnce(new Promise<void>((r) => { copied = r; }));
    await open();
    fireEvent.click(button(DW.copy)!);
    fireEvent.click(button(DW.readAgain)!);
    await settle();
    copied();
    await settle();
    expect(shown()).not.toBeNull();
    expect(screen.queryByText(DW.copied)).toBeNull();
  });

  it('an answer over the limit of a given text is shown and copied whole (review 6718 I2)', async () => {
    docSpy.mockResolvedValue(readKitDocumentAnswer(200, { ok: true, document: LARGE }));
    await open();
    expect(JSON.parse(shown()!.textContent!)).toEqual(LARGE);
    fireEvent.click(button(DW.copy)!);
    await settle();
    expect(JSON.parse(write.mock.calls[0]![0] as string)).toEqual(LARGE);
  });
});

describe('Edit as JSON: the keyboard focus and the screen reader (review 6718 M3)', () => {
  /** A press as a keyboard makes it: the button holds the focus. */
  const press = (name: string): void => { button(name)!.focus(); fireEvent.click(button(name)!); };
  const message = (): HTMLElement => document.querySelector<HTMLElement>('[data-kit-document-said]')!;
  const elsewhere = (): HTMLElement => { const b = document.body.appendChild(document.createElement('button')); b.focus(); return b; };

  it('opening holds the focus on the message while the read is out, then gives it to the document', async () => {
    const first = pending();
    render(createElement(KitDocumentPanel));
    press(DW.open);
    await settle();
    expect(document.activeElement).toBe(message());
    first.land({ kind: 'view', view: DOC });
    await settle();
    expect(shown()).toHaveFocus();
  });

  it.each([
    ['an older server', { kind: 'absent' }], ['a refusal', { kind: 'refused', word: 'store-unreadable' }], ['no answer', { kind: 'no-answer' }],
  ] as const)('with no document to show (%s), opening leaves the focus on the message', async (_what, read) => {
    docSpy.mockResolvedValueOnce(read);
    render(createElement(KitDocumentPanel));
    press(DW.open);
    await settle();
    expect(document.activeElement).toBe(message());
    expect(said()).toBe(documentReadWords(read));
  });

  it('Read again keeps the focus and stays pressable while its read is out, and after it lands', async () => {
    await open();
    const second = pending();
    press(DW.readAgain);
    await settle();
    expect(button(DW.readAgain)).toHaveFocus();
    expect(button(DW.readAgain)).toBeEnabled();
    second.land({ kind: 'view', view: DOC });
    await settle();
    expect(button(DW.readAgain)).toHaveFocus();
  });

  it('a read again that finds an older server takes its buttons away and gives the focus to the message', async () => {
    await open();
    docSpy.mockResolvedValueOnce({ kind: 'absent' });
    press(DW.readAgain);
    await settle();
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(document.activeElement).toBe(message());
  });

  it('a read again asked for without focusing its button (a pointer in some browsers) never drops the focus the document held', async () => {
    await open();
    shown()!.focus();
    const second = pending();
    fireEvent.click(button(DW.readAgain)!);
    await settle();
    expect(document.activeElement).toBe(message());
    second.land({ kind: 'view', view: DOC });
    await settle();
    expect(shown()).toHaveFocus();
  });

  it.each([['the first read', DW.open], ['a later read', DW.readAgain]])('%s that lands after the person moved on leaves the focus where it is', async (_what, name) => {
    if (name === DW.readAgain) await open(); else render(createElement(KitDocumentPanel));
    const read = pending();
    press(name);
    await settle();
    const other = elsewhere();
    try {
      read.land({ kind: 'view', view: DOC });
      await settle();
      expect(shown()).not.toBeNull();
      expect(other).toHaveFocus();
    } finally { other.remove(); }
  });

  it('Close gives the focus back to Edit as JSON, and the panel takes none before it is opened', async () => {
    render(createElement(KitDocumentPanel));
    expect(document.body).toHaveFocus();
    press(DW.open);
    await settle();
    press(DW.close);
    expect(button(DW.open)).toHaveFocus();
  });

  // The next three press with no focus on the button, as a pointer does in some browsers, so only the panel's own claim can place it.
  it('opening with a press that focuses nothing still gives the focus to the message, then to the document', async () => {
    const first = pending();
    render(createElement(KitDocumentPanel));
    fireEvent.click(button(DW.open)!);
    await settle();
    expect(document.activeElement).toBe(message());
    first.land({ kind: 'view', view: DOC });
    await settle();
    expect(shown()).toHaveFocus();
  });

  it('a read again pressed while the focus is elsewhere takes none', async () => {
    await open();
    const other = elsewhere();
    try {
      fireEvent.click(button(DW.readAgain)!);
      expect(other).toHaveFocus();
      await settle();
      expect(other).toHaveFocus();
    } finally { other.remove(); }
  });

  it('Close gives the focus back to Edit as JSON even when the panel held none', async () => {
    await open();
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    fireEvent.click(button(DW.close)!);
    expect(button(DW.open)).toHaveFocus();
  });

  it('the arrival is said in the live region that was already there', async () => {
    const first = pending();
    render(createElement(KitDocumentPanel));
    press(DW.open);
    await settle();
    const live = message();
    expect([live.getAttribute('role'), live.textContent]).toEqual(['status', DW.reading]);
    first.land({ kind: 'view', view: DOC });
    await settle();
    expect(message()).toBe(live);
    expect(live.textContent).toBe(DW.shown);
  });
});

describe('the console asks for the document', () => {
  it('at its own door, and reads the answer (review 6718 M4)', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true, document: DOC }), { status: 200, headers: { 'content-type': 'application/json' } }));
    docSpy.mockRestore();
    expect(await createApi(fetchImpl as unknown as typeof fetch).kitDocument()).toEqual({ kind: 'view', view: DOC });
    expect((fetchImpl.mock.calls as unknown[][]).map(([url]) => url)).toEqual(['/api/kit/document']);
  });
});

describe('the Kit page (review 6718 M4)', () => {
  it('holds Edit as JSON as a section of its own, and reads no document until its button is pressed', async () => {
    vi.spyOn(api, 'kitStore').mockResolvedValue({ kind: 'view', view: { ok: true, seeded: true, seededAt: 5, packages: [], sources: [], layers: [] } });
    vi.spyOn(api, 'kitDrift').mockResolvedValue({ kind: 'view', view: { ok: true, rows: [], census: { homesRead: 1, homesUnread: 0 }, rolesAt: 1 } });
    vi.spyOn(api, 'kitSeedPreview').mockResolvedValue({ kind: 'view', view: { ok: true, seeded: true } });
    render(createElement(KitScreen));
    await settle();
    const section = within(document.querySelector<HTMLElement>('[data-kit-document]')!);
    expect(section.getByRole('heading', { level: 2, name: DW.title })).toBeInTheDocument();
    expect(docSpy).not.toHaveBeenCalled();
    fireEvent.click(section.getByRole('button', { name: DW.open }));
    await settle();
    expect(shown()).not.toBeNull();
  });
});

describe('readKitDocumentAnswer', () => {
  it('the limit is a given text\'s, never the server\'s own answer\'s (review 6718 I2)', () => {
    expect(utf8Bytes(JSON.stringify(LARGE)), 'the document is small, so this case proves nothing').toBeGreaterThan(KIT_DOCUMENT_MAX_BYTES);
    expect(readKitDocumentAnswer(200, { ok: true, document: LARGE })).toEqual({ kind: 'view', view: LARGE });
    expect(readKitDocument(JSON.stringify(LARGE))).toEqual({ ok: false, problems: [{ path: '', word: 'too-large' }] });
    expect(readKitDocumentAnswer(200, { ok: true, document: { ...LARGE, flows: [] } })).toEqual({ kind: 'unreadable' });
  });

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
