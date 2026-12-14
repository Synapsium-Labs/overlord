// Settings › Edit as JSON (settings plan 2026-12-13, wave S1, Task 5; spec 2026-12-08 §4): the live settings document in a
// read-only `<textarea>`, with Copy all and Download. Every sentence is `editAsJsonWords.ts`'s, so these cases compare against the
// words file and never retype a sentence. The read is a fake (`settingsApi`), so nothing here reaches a server. Neutral fixture.
//
// Mutation rows: a Copy all that writes anything but the shown text fails the first case; a page that draws a Paste control, or an
// editable box, fails the second; a failed read that draws the box with no text fails the third.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SettingsDocument } from '../../shared/settingsDoc';
import { EditAsJsonSection } from '../src/screens/settings/EditAsJsonSection';
import {
  EDIT_AS_JSON_COPY, EDIT_AS_JSON_DOWNLOAD, EDIT_AS_JSON_FILE_NAME, EDIT_AS_JSON_READ_FAILED, EDIT_AS_JSON_RETRY, documentText,
} from '../src/screens/settings/editAsJsonWords';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const FIXTURE = {
  version: 1,
  revision: 'rev-a',
  updates: { channel: 'stable', auto: 'off' },
  automation: { rollIdle: 'coordinators', pools: ['pool-a'] },
} as unknown as SettingsDocument;

type Answer = { readonly ok: true; readonly document: SettingsDocument };
const fakeApi = (first: Promise<Answer> | Answer = { ok: true, document: FIXTURE }) => {
  const settingsDocument = vi.fn<() => Promise<Answer>>();
  settingsDocument.mockImplementationOnce(async () => first);
  settingsDocument.mockImplementation(async () => ({ ok: true, document: FIXTURE }));
  return { settingsDocument };
};
const box = async (): Promise<HTMLTextAreaElement> => (await screen.findByRole('textbox')) as HTMLTextAreaElement;

describe('Settings › Edit as JSON, read only (settings plan S1 Task 5)', () => {
  it('shows the fetched document, and Copy all writes exactly that text to the clipboard', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<EditAsJsonSection settingsApi={fakeApi()} />);
    const text = JSON.stringify(FIXTURE, null, 2);
    expect(documentText(FIXTURE)).toBe(text);
    expect((await box()).value).toBe(text);
    fireEvent.click(screen.getByRole('button', { name: EDIT_AS_JSON_COPY }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(text);
  });

  it('Download saves exactly the shown text as overlord-settings.json, and revokes its object URL', async () => {
    const created: Blob[] = [];
    const create = vi.fn((b: Blob) => { created.push(b); return 'blob:fixture'; });
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    render(<EditAsJsonSection settingsApi={fakeApi()} />);
    await box();
    fireEvent.click(screen.getByRole('button', { name: EDIT_AS_JSON_DOWNLOAD }));
    expect(EDIT_AS_JSON_FILE_NAME).toBe('overlord-settings.json');
    expect(names).toEqual([EDIT_AS_JSON_FILE_NAME]);
    expect(created).toHaveLength(1);
    expect(created[0]!.type).toBe('application/json');
    expect(await created[0]!.text()).toBe(JSON.stringify(FIXTURE, null, 2));
    expect(revoke).toHaveBeenCalledWith('blob:fixture');
  });

  it('offers no Paste yet, and the box is read only', async () => {
    render(<EditAsJsonSection settingsApi={fakeApi()} />);
    const field = await box();
    expect(field.readOnly).toBe(true);
    expect(screen.queryByRole('button', { name: /paste/i })).toBeNull();
    expect(screen.queryAllByRole('button').filter((b) => /paste/i.test(b.textContent ?? '') || /paste/i.test(b.getAttribute('aria-label') ?? ''))).toEqual([]);
    expect(document.body.textContent ?? '').not.toMatch(/paste/i);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([EDIT_AS_JSON_COPY, EDIT_AS_JSON_DOWNLOAD]);
  });

  it('a failed read shows the error line and a Retry, never the box, and Retry reads again', async () => {
    const settingsDocument = vi.fn<() => Promise<Answer>>();
    settingsDocument.mockRejectedValueOnce(new Error('503'));
    settingsDocument.mockResolvedValue({ ok: true, document: FIXTURE });
    render(<EditAsJsonSection settingsApi={{ settingsDocument }} />);
    await screen.findByText(EDIT_AS_JSON_READ_FAILED);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: EDIT_AS_JSON_COPY })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: EDIT_AS_JSON_RETRY }));
    expect((await box()).value).toBe(JSON.stringify(FIXTURE, null, 2));
    expect(settingsDocument).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(EDIT_AS_JSON_READ_FAILED)).toBeNull();
  });

  it('an answer without a document is a failed read too', async () => {
    const settingsDocument = vi.fn(async () => ({ ok: true }) as unknown as Answer);
    render(<EditAsJsonSection settingsApi={{ settingsDocument }} />);
    await screen.findByText(EDIT_AS_JSON_READ_FAILED);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
