// The Kit page's Edit as JSON, edited (Kit W26, slice kit-document-apply; `kit/KitDocumentPanel.tsx`, ring L4, over
// `kit/kitDocumentWords.ts`, L1): what the operator's text, a preview and an apply become on the page. The doors' addresses and the
// pinned flow are `kit-document-edit.test.ts`'. Neutral names only (the repository is public).
import { createElement, useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, createApi } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { KitDocumentPanel } from '../src/kit/KitDocumentPanel';
import { DOCUMENT_WORDS as DW, PREVIEW_NO_ANSWER, applyRefusalOf, documentTextOf, readApplyAnswer, readPreviewAnswer, tooLargeToEdit } from '../src/kit/kitDocumentWords';
import { DOOR_REFUSAL_WORDS } from '../src/kit/kitWords';
import type { SectionCtx } from '../src/screens/settings/overlordCards';
import { KIT_DOCUMENT_GROUPS, KIT_DOCUMENT_MAX_BYTES, KIT_DOCUMENT_REFUSALS, type KitDocument, type KitDocumentGroup } from '../../shared/kitDocument';

const DOC: KitDocument = {
  version: 1, storeDigest: 'a'.repeat(64), sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
  packages: [{ name: 'pkg-a@market-a', source: 'market-a', version: '1.0.0' }], layers: { role: { worker: ['pkg-a@market-a'] }, project: {} },
};
const NEXT: KitDocument = { ...DOC, storeDigest: 'b'.repeat(64), layers: { role: { worker: [] }, project: {} } };
const OWN = 'the operator\'s own text';
const line = (group: KitDocumentGroup, text: string = `a ${group} line`) => ({ group, path: 'layers.role.worker', names: ['pkg-a@market-a'], word: null, text });
const planOf = (...lines: ReturnType<typeof line>[]) => ({ planHash: 'c'.repeat(64), stepUp: false, lines });
const PLAN = planOf(line('removed', 'worker role: removes pkg-a@market-a'));
const refusal = (status: number, error: string, more: object = {}): ApiError => new ApiError(status, { ok: false, error, ...more });

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const button = (name: string): HTMLButtonElement | null => screen.queryByRole('button', { name }) as HTMLButtonElement | null;
const box = (): HTMLTextAreaElement => screen.getByRole('textbox', { name: DW.label }) as HTMLTextAreaElement;
const answered = (): string | null => document.querySelector('[data-kit-document-answer]')?.textContent ?? null;
const message = (): string | null => document.querySelector('[data-kit-document-said]')?.textContent ?? null;
const press = async (name: string): Promise<void> => { button(name)!.focus(); fireEvent.click(button(name)!); await settle(); };
const type = (text: string): void => { fireEvent.change(box(), { target: { value: text } }); };
const held = <T,>(): { promise: Promise<T>; land: (v: T) => void } => { let land!: (v: T) => void; return { promise: new Promise<T>((r) => { land = r; }), land: (v) => land(v) }; };

let docSpy: ReturnType<typeof vi.spyOn>;
let planSpy: ReturnType<typeof vi.spyOn>;
let applySpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  docSpy = vi.spyOn(api, 'kitDocument').mockResolvedValue({ kind: 'view', view: DOC });
  planSpy = vi.spyOn(api, 'planKitDocument').mockResolvedValue(readPreviewAnswer(200, { ok: true, plan: PLAN }));
  applySpy = vi.spyOn(api, 'applyKitDocument').mockResolvedValue({ ok: true, plan: PLAN, storeDigest: NEXT.storeDigest });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const open = async (props: Parameters<typeof KitDocumentPanel>[0] = {}): Promise<void> => {
  render(createElement(KitDocumentPanel, props));
  await press(DW.open);
};
const previewed = async (props: Parameters<typeof KitDocumentPanel>[0] = {}): Promise<void> => { await open(props); type(OWN); await press(DW.preview); };

describe('a preview as the panel reads it', () => {
  it('heads each group once, with the refused lines first, and every group this console knows has a title', () => {
    const read = readPreviewAnswer(200, { ok: true, plan: planOf(...[...KIT_DOCUMENT_GROUPS, ...KIT_DOCUMENT_GROUPS].map((g) => line(g))) });
    const groups = read.preview!.groups;
    expect(groups[0]!.lines).toEqual(['a refused line', 'a refused line']);
    expect(groups.flatMap((g) => g.lines).length).toBe(KIT_DOCUMENT_GROUPS.length * 2);
    expect(new Set(groups.map((g) => g.title)).size).toBe(KIT_DOCUMENT_GROUPS.length);
  });

  it.each<[string, readonly KitDocumentGroup[], boolean, string]>([
    ['a change', ['removed'], true, DW.ready], ['a change beside a kept layer', ['kept', 'trusted'], true, DW.ready], ['an added name and its hook', ['added', 'hook'], true, DW.ready],
    ['no line', [], false, DW.nothing], ['kept layers alone', ['kept'], false, DW.nothing], ['a change beside a refused line', ['added', 'refused'], false, DW.hasRefused],
  ])('%s: whether it may be confirmed, and what it says', (_what, groups, confirm, said) => {
    expect(readPreviewAnswer(200, { ok: true, plan: planOf(...groups.map((g) => line(g))) })).toMatchObject({ confirm, said });
  });

  it('a plan that will ask the step-up says so before Confirm is pressed, the new one after plan-moved too', () => {
    const plan = { ...PLAN, stepUp: true };
    expect(readPreviewAnswer(200, { ok: true, plan })).toMatchObject({ confirm: true, said: `${DW.ready} ${DW.mayAsk}` });
    const moved = applyRefusalOf(refusal(409, 'plan-moved', { plan }), readPreviewAnswer(200, { ok: true, plan: PLAN }).preview!);
    expect(moved).toMatchObject({ confirm: true, said: `${DOOR_REFUSAL_WORDS['plan-moved']} ${DW.mayAsk}` });
  });

  it('a text that is not JSON at all is told so, and a JSON text that is no document is not', async () => {
    vi.restoreAllMocks();
    const client = createApi(vi.fn(async () => Response.json({ ok: false, error: 'bad-document', problems: [{ path: '', word: 'bad-document' }], total: 1 }, { status: 400 })) as unknown as typeof fetch);
    for (const text of ['{', '{"version":1,}', OWN]) expect((await client.planKitDocument(text)).problems, text).toEqual([`The whole text: ${DW.notJson}`]);
    for (const text of ['[]', '7']) expect((await client.planKitDocument(text)).problems.join(), text).toMatch(/^The whole text: .*wrong kind of value/);
  });

  it.each<[string, unknown]>([
    ['a group this console does not know', { ...PLAN, lines: [line('removed'), { ...line('removed'), group: 'flows' }] }], ['a line with no text', { ...PLAN, lines: [{ group: 'removed' }] }],
    ['no hash', { ...PLAN, planHash: undefined }], ['no step-up word', { ...PLAN, stepUp: 'no' }], ['no lines', { ...PLAN, lines: undefined }], ['no plan', undefined],
  ])('a plan with %s is never offered to confirm', (_what, plan) => {
    expect(readPreviewAnswer(200, { ok: true, plan })).toMatchObject({ confirm: false, preview: null, said: DW.previewUnreadable });
  });

  it('a text that is no document lists each problem by its path in words, and counts the rest', () => {
    const problems = KIT_DOCUMENT_REFUSALS.map((word, i) => ({ path: i === 0 ? '' : `sources.${i}`, word }));
    const read = readPreviewAnswer(400, { ok: false, error: 'bad-document', problems, total: problems.length + 7 });
    expect(read.said).toBe(DW.problems);
    expect(read.problems.length).toBe(KIT_DOCUMENT_REFUSALS.length + 1);
    expect(read.problems[1]).toMatch(/^sources\.1: /);
    expect(read.problems.at(-1)).toBe(DW.moreProblems(7));
    for (const word of KIT_DOCUMENT_REFUSALS) expect(read.problems.join('\n'), word).not.toContain(word);
    expect([read.confirm, read.load]).toEqual([false, false]);
  });

  it('an older server, and a refusal by a word, are said and offer nothing to confirm', () => {
    expect(readPreviewAnswer(404, { ok: false, error: 'not-found' })).toMatchObject({ said: DW.previewOlder, confirm: false });
    expect(readPreviewAnswer(503, { ok: false, error: 'store-unreadable' })).toMatchObject({ said: DOOR_REFUSAL_WORDS['store-unreadable'], confirm: false });
  });
});

describe('an apply as the panel reads it', () => {
  const shown = readPreviewAnswer(200, { ok: true, plan: PLAN }).preview!;
  it('a refusal by a known word wrote nothing: it is said, and the preview may be confirmed again', () => {
    for (const [status, word] of [[501, 'auth-off'], [503, 'write-failed'], [403, 'step-up-required'], [401, 'unauthenticated']] as const) {
      expect(applyRefusalOf(refusal(status, word), shown), word).toEqual({ said: DOOR_REFUSAL_WORDS[word], problems: [], preview: shown, confirm: true, load: false });
    }
  });

  it('a failure that may follow a write is said as not known, its preview goes, and the current kit is offered', () => {
    for (const err of [new TypeError('dropped'), new ApiError(500, null), refusal(502, 'no-word-of-ours')]) {
      expect(applyRefusalOf(err, shown)).toMatchObject({ said: DW.applyUnknown, preview: null, confirm: false, load: true });
    }
    expect(readApplyAnswer('unreadable')).toMatchObject({ said: DW.applyUnknown, load: true });
    expect(readApplyAnswer({ ok: true })).toBe('applied');
  });

  it('has-refused shows the refused lines with nothing to confirm, and plan-moved the new preview with its own sentence', () => {
    expect(applyRefusalOf(refusal(409, 'has-refused', { plan: planOf(line('refused')) }), shown)).toMatchObject({ said: DW.hasRefused, confirm: false, preview: { groups: [{ lines: ['a refused line'] }] } });
    const moved = applyRefusalOf(refusal(409, 'plan-moved', { plan: { ...PLAN, planHash: 'd'.repeat(64) } }), shown);
    expect(moved).toMatchObject({ said: DOOR_REFUSAL_WORDS['plan-moved'], confirm: true, preview: { planHash: 'd'.repeat(64) } });
  });
});

describe('the text box', () => {
  it('a text over the limit is said and cannot be previewed; at the limit it can', async () => {
    expect([tooLargeToEdit('x'.repeat(KIT_DOCUMENT_MAX_BYTES)), tooLargeToEdit(`${'x'.repeat(KIT_DOCUMENT_MAX_BYTES - 1)}é`)]).toEqual([false, true]);
    await open();
    type('x'.repeat(KIT_DOCUMENT_MAX_BYTES + 1));
    expect(screen.getByText(DW.tooLarge)).toBeInTheDocument();
    expect(button(DW.preview)).toBeDisabled();
    type('{}');
    expect(screen.queryByText(DW.tooLarge)).toBeNull();
    expect(button(DW.preview)).toBeEnabled();
  });

  it('a read fills a box nobody changed, and never one the operator changed', async () => {
    await open();
    docSpy.mockResolvedValue({ kind: 'view', view: NEXT });
    await press(DW.readAgain);
    expect(box().value).toBe(documentTextOf(NEXT));
    expect(button(DW.useShown)).toBeNull();
    type(OWN);
    await press(DW.readAgain);
    expect(box().value).toBe(OWN);
    await press(DW.close);
    await press(DW.open);
    expect(box().value, 'a changed text outlives a Close').toBe(OWN);
    await press(DW.useShown);
    expect(box().value).toBe(documentTextOf(NEXT));
    expect(button(DW.useShown)).toBeNull();
    expect(document.body, 'the button that went away dropped the focus').not.toHaveFocus();
  });

  it('a changed text stays when a later read fails', async () => {
    await open();
    type(OWN);
    docSpy.mockResolvedValue({ kind: 'no-answer' });
    await press(DW.readAgain);
    expect([message(), box().value]).toEqual([DW.noAnswer, OWN]);
  });

  it('an edit takes the preview and its Confirm away, and drops the answer of a preview that is out', async () => {
    await previewed();
    expect(button(DW.confirm)).not.toBeNull();
    type(`${OWN}, changed`);
    expect(button(DW.confirm)).toBeNull();
    const out = held<Awaited<ReturnType<typeof api.planKitDocument>>>();
    planSpy.mockReturnValueOnce(out.promise);
    await press(DW.preview);
    expect(answered()).toBe(DW.previewing);
    type(`${OWN}, changed again`);
    out.land(readPreviewAnswer(200, { ok: true, plan: PLAN }));
    await settle();
    expect([answered(), button(DW.confirm)]).toEqual(['', null]);
  });

  it('a preview with no answer is said, with nothing to confirm', async () => {
    planSpy.mockResolvedValue(PREVIEW_NO_ANSWER);
    await previewed();
    expect([answered(), button(DW.confirm)]).toEqual([DW.previewNoAnswer, null]);
  });
});

describe('Confirm', () => {
  it('sends the text and the hash that were shown, once however often it is pressed', async () => {
    const out = held<unknown>();
    applySpy.mockReturnValueOnce(out.promise);
    await previewed();
    const confirm = button(DW.confirm)!;
    fireEvent.click(confirm); fireEvent.click(confirm);
    await settle();
    expect(applySpy.mock.calls).toEqual([[OWN, PLAN.planHash]]);
    expect([answered(), box().readOnly, button(DW.preview)!.disabled, button(DW.readAgain)!.disabled]).toEqual([DW.applying, true, true, true]);
    out.land({ ok: true });
    await settle();
  });

  it('after an apply it says so, shows and edits the kit as it now stands, and tells the page', async () => {
    const onApplied = vi.fn();
    await previewed({ onApplied });
    const next = held<Awaited<ReturnType<typeof api.kitDocument>>>();
    docSpy.mockReturnValueOnce(next.promise);
    await press(DW.confirm);
    expect(message()).toBe(`${DW.applied} ${DW.reading}`);
    next.land({ kind: 'view', view: NEXT });
    await settle();
    expect(message()).toBe(`${DW.applied} ${DW.shown}`);
    expect(box().value).toBe(documentTextOf(NEXT));
    expect([onApplied.mock.calls.length, button(DW.confirm), docSpy.mock.calls.length]).toEqual([1, null, 2]);
    expect(screen.getByRole('region', { name: DW.label })).toHaveFocus();
    await press(DW.readAgain);
    expect(message(), 'a later read is not an apply').toBe(DW.shown);
  });

  it('an apply that lands after Close opens nothing, tells the page, and its text is not kept', async () => {
    const out = held<unknown>();
    applySpy.mockReturnValueOnce(out.promise);
    const onApplied = vi.fn();
    await previewed({ onApplied });
    await press(DW.confirm);
    await press(DW.close);
    out.land({ ok: true });
    await settle();
    expect([onApplied.mock.calls.length, button(DW.open) !== null]).toEqual([1, true]);
    await press(DW.open);
    expect(box().value).toBe(documentTextOf(DOC));
  });

  it('a refusal whose Confirm goes away gives the focus to what it said, unless the person moved on', async () => {
    applySpy.mockRejectedValue(refusal(409, 'store-moved', { storeDigest: NEXT.storeDigest }));
    await previewed();
    await press(DW.confirm);
    expect(document.activeElement?.textContent).toBe(DOOR_REFUSAL_WORDS['store-moved']);
    await press(DW.preview);
    const out = held<unknown>();
    applySpy.mockReturnValueOnce(out.promise);
    await press(DW.confirm);
    const other = document.body.appendChild(document.createElement('button'));
    try {
      other.focus();
      out.land('unreadable');
      await settle();
      expect(answered()).toBe(DW.applyUnknown);
      expect(other).toHaveFocus();
    } finally { other.remove(); }
  });

  it('an apply the step-up is asked for shows the page\'s one step in the panel and holds Confirm; then the same text and hash go', async () => {
    let step: 'step-up' | 'done' = 'step-up';
    const ask = vi.fn();
    const ctx = {
      stepUp: { runAct: async (send: () => Promise<unknown>) => { if (step === 'done') await send(); return step; } }, gate: { kind: 'absent' }, ask,
      confirmFor: (card: string) => (step === 'step-up' && ask.mock.lastCall?.[0] === card ? 'THE STEP' : null),
      held: (card: string) => step === 'step-up' && ask.mock.lastCall?.[0] === card,
    } as unknown as SectionCtx;
    await previewed({ ctx });
    await press(DW.confirm);
    expect(ask.mock.calls).toEqual([['document']]);
    expect(document.body.textContent).toContain('THE STEP');
    expect([button(DW.confirm)!.disabled, box().value, applySpy.mock.calls.length]).toEqual([true, OWN, 0]);
    step = 'done';
    cleanup();
    ask.mockClear();
    await previewed({ ctx });
    await press(DW.confirm);
    expect(applySpy.mock.calls).toEqual([[OWN, PLAN.planHash]]);
    expect(ask.mock.calls).toEqual([[null]]);
  });

  it('the step takes the focus from a Confirm it turned off, and gives it back when it goes, unless the person moved on', async () => {
    let landed!: () => void;
    const Page = (): ReactNode => {
      const [asking, ask] = useState<string | null>(null);
      landed = () => ask(null);
      const ctx = {
        stepUp: { runAct: async () => 'step-up' }, gate: { kind: 'absent' }, ask,
        confirmFor: (card: string) => (asking === card ? createElement('button', { type: 'button' }, 'THE STEP') : null), held: (card: string) => asking === card,
      } as unknown as SectionCtx;
      return createElement(KitDocumentPanel, { ctx });
    };
    render(createElement(Page));
    await press(DW.open);
    type(OWN);
    await press(DW.preview);
    await press(DW.confirm);
    expect(button(DW.confirm)).toBeDisabled();
    expect(document.activeElement?.textContent).toBe(DW.stepAsked);
    button('THE STEP')!.focus();
    act(() => landed());
    expect(button(DW.confirm)).toHaveFocus();
    await press(DW.confirm);
    box().focus();
    act(() => landed());
    expect(box()).toHaveFocus();
  });

  it('an edit withdraws the step its preview asked for, so the next preview may be confirmed; another card\'s step stays', async () => {
    let asking!: string | null;
    let ask!: (card: string | null) => void;
    const Page = (): ReactNode => {
      [asking, ask] = useState<string | null>(null);
      const ctx = {
        stepUp: { runAct: async () => 'step-up' }, gate: { kind: 'absent' }, ask,
        confirmFor: (card: string) => (asking === card ? createElement('button', { type: 'button' }, 'THE STEP') : null), held: (card: string) => asking === card,
      } as unknown as SectionCtx;
      return createElement(KitDocumentPanel, { ctx });
    };
    render(createElement(Page));
    await press(DW.open);
    type(OWN);
    await press(DW.preview);
    await press(DW.confirm);
    expect([asking, button('THE STEP') !== null]).toEqual(['document', true]);
    type(`${OWN}, changed`);
    expect(asking).toBeNull();
    await press(DW.preview);
    expect([button('THE STEP'), button(DW.confirm)!.disabled]).toEqual([null, false]);
    act(() => ask('sources'));
    type(OWN);
    expect(asking, 'the step of another card is not this panel\'s to withdraw').toBe('sources');
  });

  it('an apply that ends after the panel was closed and opened again still says how it ended; left closed, it asks for no step', async () => {
    const out = held<unknown>();
    applySpy.mockReturnValueOnce(out.promise);
    await previewed();
    await press(DW.confirm);
    await press(DW.close);
    await press(DW.open);
    expect([answered(), box().value]).toEqual([DW.applying, OWN]);
    out.land('unreadable');
    await settle();
    expect([answered(), button(DW.confirm), button(DW.loadCurrent) !== null]).toEqual([DW.applyUnknown, null, true]);
    cleanup();
    const step = held<'step-up'>();
    const ask = vi.fn();
    await previewed({ ctx: { stepUp: { runAct: () => step.promise }, gate: { kind: 'absent' }, ask, confirmFor: () => null, held: () => false } as unknown as SectionCtx });
    await press(DW.confirm);
    await press(DW.close);
    step.land('step-up');
    await settle();
    expect(ask.mock.calls).toEqual([[null]]);
  });

  it('with no step-up to show, the refusal is said in words', async () => {
    applySpy.mockRejectedValue(refusal(403, 'step-up-required'));
    await previewed();
    await press(DW.confirm);
    expect(answered()).toBe(DOOR_REFUSAL_WORDS['step-up-required']);
    expect(button(DW.confirm)).not.toBeNull();
  });
});

describe('the console\'s two calls', () => {
  it('a preview\'s refusal is an answer and its silence is said; an apply\'s refusal rejects', async () => {
    vi.restoreAllMocks();
    const client = (answer: () => Promise<Response>): ReturnType<typeof createApi> => createApi(vi.fn(answer) as unknown as typeof fetch);
    const moved = client(async () => Response.json({ ok: false, error: 'store-moved', storeDigest: NEXT.storeDigest }, { status: 409 }));
    expect(await moved.planKitDocument(OWN)).toMatchObject({ load: true });
    await expect(moved.applyKitDocument(OWN, PLAN.planHash)).rejects.toBeInstanceOf(ApiError);
    expect(await client(async () => { throw new TypeError('dropped'); }).planKitDocument(OWN)).toEqual(PREVIEW_NO_ANSWER);
    expect(await client(async () => new Response('not json', { status: 200 })).applyKitDocument(OWN, PLAN.planHash)).toBe('unreadable');
  });
});
