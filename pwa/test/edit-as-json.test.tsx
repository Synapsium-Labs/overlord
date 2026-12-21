// Settings › Edit as JSON (settings plan 2026-12-13, waves S1 and S2; spec 2026-12-08 §4): the live settings document in an
// editable `<textarea>`, with Copy all, Download, Paste, Format, Check, Apply and Reset. Every sentence is `editAsJsonWords.ts`'s,
// so these cases compare against the words file and never retype a sentence. The three doors are fakes (`settingsApi`) and the
// step-up's client is a fake (`stepUpDeps`), so nothing here reaches a server. Neutral fixture.
//
// Mutation rows: a Copy all that writes anything but the shown text fails the first case; a box that stays read only fails the
// editing case; a Check or Apply that sends before the browser's own check fails the secret case; a problem drawn without its
// line and column fails the position case; a verdict with no word, or a warning not drawn beside its why, fails the plan case;
// an Apply that leaves the typed text in the box fails the replace case; an Apply that retries by itself after a step-up refusal,
// or draws no step, fails the step-up case; a failed read that draws the box with no text fails the read cases.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  SETTINGS_DOC_MAX_STRING_CHARS, SETTINGS_DOC_MAX_WHITESPACE_RUN, checkDocumentText, PLAN_VERDICTS, type ApplyLine, type PlanLine,
  type SettingsDocument, type SettingsPlan,
} from '../../shared/settingsDoc';
import { ApiError } from '../src/lib/apiError';
import { EditAsJsonSection } from '../src/screens/settings/EditAsJsonSection';
import {
  APPLIED_HEADING, APPLY_AUTH_OFF, APPLY_HAS_REFUSED, APPLY_STEP_UP, APPLY_UNKNOWN, CHECK_FAILED, EDIT_AS_JSON_APPLY, EDIT_AS_JSON_CHECK,
  EDIT_AS_JSON_COPY, EDIT_AS_JSON_DOWNLOAD, EDIT_AS_JSON_FILE_NAME, EDIT_AS_JSON_FORMAT, EDIT_AS_JSON_PASTE, EDIT_AS_JSON_PASTE_UNAVAILABLE,
  EDIT_AS_JSON_READ_FAILED, EDIT_AS_JSON_RESET, EDIT_AS_JSON_RETRY, PLAN_EMPTY, PLAN_STEP_UP, applyRow, documentText, moreProblemsLine,
  outcomeWord, planRow, problemLine, problemsHeading, staleSentence, verdictWord, warningWord,
} from '../src/screens/settings/editAsJsonWords';
import { clearAuthLost, raiseAuthLost } from '../src/lib/auth';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const FIXTURE = {
  version: 1,
  revision: 'c41f9a07',
  fleet: { update: { channel: 'stable', auto: 'off' } },
} as unknown as SettingsDocument;
const NEWDOC = {
  version: 1,
  revision: '0badf00d',
  fleet: { update: { channel: 'dev', auto: 'off' } },
} as unknown as SettingsDocument;

type Doc = { readonly ok: true; readonly document: SettingsDocument };
type Planned = { readonly ok: true; readonly plan: SettingsPlan };
type Applied = { readonly ok: true; readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument };
const fakeApi = (over: { plan?: () => Promise<Planned>; apply?: () => Promise<Applied>; doc?: () => Promise<Doc> } = {}) => {
  const settingsDocument = vi.fn<() => Promise<Doc>>(over.doc ?? (async () => ({ ok: true, document: FIXTURE })));
  const settingsPlan = vi.fn<(text: string) => Promise<Planned>>(over.plan ?? (async () => ({ ok: true, plan: planOf([]) })));
  const settingsApply = vi.fn<(text: string) => Promise<Applied>>(over.apply ?? (async () => ({ ok: true, lines: [], live: FIXTURE })));
  return { settingsDocument, settingsPlan, settingsApply };
};
const planOf = (lines: PlanLine[], extra: Partial<SettingsPlan> = {}): SettingsPlan =>
  ({ revision: 'c41f9a07', stale: null, lines, stepUp: false, ...extra });
const lineOf = (path: string, verdict: PlanLine['verdict'], extra: Partial<PlanLine> = {}): PlanLine =>
  ({ path, from: null, to: { value: null }, verdict, cls: 'ordinary', yoursAlone: false, stepUp: false, why: null, warning: null, place: null, ...extra });

const box = async (): Promise<HTMLTextAreaElement> => (await screen.findByRole('textbox')) as HTMLTextAreaElement;
const type = async (text: string): Promise<HTMLTextAreaElement> => {
  const field = await box();
  fireEvent.change(field, { target: { value: text } });
  return field;
};
const press = (name: string): void => { fireEvent.click(screen.getByRole('button', { name })); };
/** A pasted document the shared check refuses, holding a token-looking value under a secrets key. */
const SECRET_TEXT = JSON.stringify({ version: 1, revision: 'c41f9a07', secrets: { dnsSecret: `sk-${'a1B2c3D4'.repeat(6)}` } }, null, 2);

describe('Settings › Edit as JSON, read and hand out (settings plan S1 Task 5)', () => {
  it('shows the fetched document, and Copy all writes exactly that text to the clipboard', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<EditAsJsonSection settingsApi={fakeApi()} />);
    const text = JSON.stringify(FIXTURE, null, 2);
    expect(documentText(FIXTURE)).toBe(text);
    expect((await box()).value).toBe(text);
    press(EDIT_AS_JSON_COPY);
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
    press(EDIT_AS_JSON_DOWNLOAD);
    expect(EDIT_AS_JSON_FILE_NAME).toBe('overlord-settings.json');
    expect(names).toEqual([EDIT_AS_JSON_FILE_NAME]);
    expect(created).toHaveLength(1);
    expect(created[0]!.type).toBe('application/json');
    expect(await created[0]!.text()).toBe(JSON.stringify(FIXTURE, null, 2));
    expect(revoke).toHaveBeenCalledWith('blob:fixture');
  });

  it('a failed read shows the error line and a Retry, never the box, and Retry reads again', async () => {
    const api = fakeApi();
    api.settingsDocument.mockRejectedValueOnce(new Error('503'));
    render(<EditAsJsonSection settingsApi={api} />);
    await screen.findByText(EDIT_AS_JSON_READ_FAILED);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: EDIT_AS_JSON_COPY })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: EDIT_AS_JSON_RETRY }));
    expect((await box()).value).toBe(JSON.stringify(FIXTURE, null, 2));
    expect(api.settingsDocument).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(EDIT_AS_JSON_READ_FAILED)).toBeNull();
  });

  it('an answer without a document is a failed read too', async () => {
    const api = fakeApi({ doc: async () => ({ ok: true }) as unknown as Doc });
    render(<EditAsJsonSection settingsApi={api} />);
    await screen.findByText(EDIT_AS_JSON_READ_FAILED);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('Settings › Edit as JSON, the editor (settings plan S2 Task 5)', () => {
  it('draws the seven controls, and the box takes typing', async () => {
    render(<EditAsJsonSection settingsApi={fakeApi()} />);
    const field = await box();
    expect(field.readOnly).toBe(false);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      EDIT_AS_JSON_COPY, EDIT_AS_JSON_DOWNLOAD, EDIT_AS_JSON_PASTE, EDIT_AS_JSON_FORMAT, EDIT_AS_JSON_CHECK, EDIT_AS_JSON_APPLY, EDIT_AS_JSON_RESET,
    ]);
    fireEvent.change(field, { target: { value: '{}' } });
    expect(field.value).toBe('{}');
  });

  it('a fixture is a document the shared check accepts pasted back unchanged', () => {
    expect(checkDocumentText(documentText(FIXTURE), FIXTURE).ok).toBe(true);
    expect(checkDocumentText(documentText(NEWDOC), NEWDOC).ok).toBe(true);
  });

  it('a pasted secret sends no request from Check or from Apply, and a problem line shows', async () => {
    const api = fakeApi();
    render(<EditAsJsonSection settingsApi={api} />);
    const checked = checkDocumentText(SECRET_TEXT, FIXTURE);
    expect(checked.ok).toBe(false);
    const problems = checked.ok ? [] : checked.problems;
    await type(SECRET_TEXT);
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(problemsHeading(problems.length, 'browser'));
    expect(screen.getByText(problemLine(problems[0]!))).toBeTruthy();
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(problemsHeading(problems.length, 'browser'));
    expect(api.settingsPlan).not.toHaveBeenCalled();
    expect(api.settingsApply).not.toHaveBeenCalled();
    // The secret itself is nowhere on the page outside the box.
    const page = document.body.cloneNode(true) as HTMLElement;
    page.querySelectorAll('textarea').forEach((t) => t.remove());
    expect(page.textContent ?? '').not.toContain('a1B2c3D4');
  });

  it('a value holding a longer run of whitespace than the check reads sends nothing, and its line names that cause and the cap (review 6018 F1)', async () => {
    const api = fakeApi();
    render(<EditAsJsonSection settingsApi={api} />);
    // An indented line inside a value: a line break and one more space than the cap, in a row.
    const indented = JSON.stringify({ ...FIXTURE, fleet: { update: { channel: 'stable', auto: 'off', note: `a\n${' '.repeat(SETTINGS_DOC_MAX_WHITESPACE_RUN)}b` } } }, null, 2);
    const checked = checkDocumentText(indented, FIXTURE);
    expect(checked.ok ? [] : checked.problems).toEqual([{ path: 'fleet.update', word: 'too-large' }]);
    const line = problemLine({ path: 'fleet.update', word: 'too-large' });
    expect(line).toContain(`more than ${SETTINGS_DOC_MAX_WHITESPACE_RUN} spaces, tabs or line breaks in a row`);
    expect(line).toContain(`longer than ${SETTINGS_DOC_MAX_STRING_CHARS} characters`);
    await type(indented);
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(problemsHeading(1, 'browser'));
    expect(screen.getByText(line)).toBeTruthy();
    expect(api.settingsPlan).not.toHaveBeenCalled();
    // One space fewer is read: the same value then answers as the setting it is not.
    const shorter = JSON.stringify({ ...FIXTURE, fleet: { update: { channel: 'stable', auto: 'off', note: `a\n${' '.repeat(SETTINGS_DOC_MAX_WHITESPACE_RUN - 1)}b` } } }, null, 2);
    const read = checkDocumentText(shorter, FIXTURE);
    expect(read.ok ? [] : read.problems.map((p) => [p.path, p.word])).toEqual([['fleet.update.note', 'unknown-key']]);
  });

  it('a server answer naming 100 problems and counting more shows the whole count and the line for the rest (review 5989 F3)', async () => {
    const problems = Array.from({ length: 100 }, (_, n) => ({ path: `fleet.k${n}`, word: 'unknown-key' as const }));
    const api = fakeApi({ plan: async () => { throw new ApiError(400, { ok: false, error: 'bad-document', problems, more: 3995 }); } });
    render(<EditAsJsonSection settingsApi={api} />);
    await type(documentText(FIXTURE));
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(problemsHeading(4095, 'server'));
    expect(screen.getByText(moreProblemsLine(3995))).toBeTruthy();
  });

  it('a sign-in again reads the document again and keeps the text the person typed (review 5989 A1)', async () => {
    const api = fakeApi();
    render(<EditAsJsonSection settingsApi={api} />);
    await waitFor(async () => expect((await box()).value).toBe(documentText(FIXTURE)));
    const edited = documentText(FIXTURE).replace('"stable"', '"dev"');
    const field = await type(edited);
    raiseAuthLost('expired');
    clearAuthLost();
    await waitFor(() => expect(api.settingsDocument).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 20));
    expect(field.value).toBe(edited);
  });

  it('a problem shows at its line and column', async () => {
    const api = fakeApi();
    render(<EditAsJsonSection settingsApi={api} />);
    // An unknown key on line 4 of the text.
    const text = JSON.stringify({ version: 1, revision: 'c41f9a07', fleet: { nope: 1 } }, null, 2);
    const checked = checkDocumentText(text, FIXTURE);
    expect(checked.ok).toBe(false);
    const first = checked.ok ? null : checked.problems[0]!;
    expect(first?.at).toBeDefined();
    await type(text);
    press(EDIT_AS_JSON_CHECK);
    const shown = await screen.findByText(problemLine(first!));
    expect(shown.textContent).toContain(`Line ${first!.at!.line}, column ${first!.at!.column}`);
    expect(api.settingsPlan).not.toHaveBeenCalled();
  });

  it('text that is not JSON shows its position, and Format shows it too instead of re-indenting', async () => {
    const api = fakeApi();
    render(<EditAsJsonSection settingsApi={api} />);
    const text = '{\n  "version": 1,\n  oops\n}';
    const checked = checkDocumentText(text, FIXTURE);
    expect(checked.ok).toBe(false);
    const first = checked.ok ? null : checked.problems[0]!;
    const field = await type(text);
    press(EDIT_AS_JSON_FORMAT);
    await screen.findByText(problemLine(first!));
    expect(field.value).toBe(text);
    expect(api.settingsPlan).not.toHaveBeenCalled();
  });

  it('Format re-indents valid JSON two spaces and sends nothing', async () => {
    const api = fakeApi();
    render(<EditAsJsonSection settingsApi={api} />);
    const field = await type('{"version":1,"revision":"c41f9a07"}');
    press(EDIT_AS_JSON_FORMAT);
    expect(field.value).toBe('{\n  "version": 1,\n  "revision": "c41f9a07"\n}');
    expect(api.settingsPlan).not.toHaveBeenCalled();
    expect(api.settingsApply).not.toHaveBeenCalled();
  });

  it('Paste reads the clipboard into the box and runs Check on it; an unavailable clipboard says so', async () => {
    const readText = vi.fn<() => Promise<string>>(async () => documentText(FIXTURE));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText } });
    const api = fakeApi();
    render(<EditAsJsonSection settingsApi={api} />);
    const field = await type('{}');
    press(EDIT_AS_JSON_PASTE);
    await waitFor(() => expect(api.settingsPlan).toHaveBeenCalledTimes(1));
    expect(field.value).toBe(documentText(FIXTURE));
    expect(api.settingsPlan).toHaveBeenCalledWith(documentText(FIXTURE));
    cleanup();
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    render(<EditAsJsonSection settingsApi={fakeApi()} />);
    await box();
    press(EDIT_AS_JSON_PASTE);
    await screen.findByText(EDIT_AS_JSON_PASTE_UNAVAILABLE);
  });

  it('Check sends the text once the browser accepts it, and renders each of the six verdicts, a warning beside its why', async () => {
    const lines = PLAN_VERDICTS.map((v, n) => lineOf(`fleet.update.k${n}`, v, v === 'restart'
      ? { why: 'takes effect at the next restart', warning: 'the sessions on this box stop for a moment' }
      : v === 'refused' ? { why: 'bad-value: not a channel' } : {}));
    expect(lines).toHaveLength(6);
    const api = fakeApi({ plan: async () => ({ ok: true, plan: planOf(lines, { stepUp: true }) }) });
    render(<EditAsJsonSection settingsApi={api} />);
    await type(documentText(FIXTURE));
    press(EDIT_AS_JSON_CHECK);
    for (const l of lines) {
      const row = (await screen.findByText(l.path)).closest('li')!;
      expect(within(row).getByText(verdictWord(l.verdict))).toBeTruthy();
      expect(row.getAttribute('data-verdict')).toBe(l.verdict);
      expect(planRow(l).word).toBe(verdictWord(l.verdict));
    }
    expect(api.settingsPlan).toHaveBeenCalledWith(documentText(FIXTURE));
    const restart = screen.getByText('fleet.update.k2').closest('li')!;
    expect(restart.textContent).toContain('takes effect at the next restart');
    expect(restart.textContent).toContain(warningWord('the sessions on this box stop for a moment'));
    expect(restart.textContent!.indexOf('takes effect')).toBeLessThan(restart.textContent!.indexOf(warningWord('the sessions')));
    expect(screen.getByText(PLAN_STEP_UP)).toBeTruthy();
    expect(new Set(PLAN_VERDICTS.map(verdictWord)).size).toBe(6);
    expect(api.settingsApply).not.toHaveBeenCalled();
  });

  it('Check says when nothing would change, and when the text is out of date, naming the keys that moved', async () => {
    const api = fakeApi();
    api.settingsPlan.mockResolvedValueOnce({ ok: true, plan: planOf([]) });
    api.settingsPlan.mockResolvedValueOnce({ ok: true, plan: planOf([], { stale: { moved: ['fleet.update.channel'] } }) });
    api.settingsPlan.mockResolvedValueOnce({ ok: true, plan: planOf([], { stale: { moved: null } }) });
    render(<EditAsJsonSection settingsApi={api} />);
    await box();
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(PLAN_EMPTY);
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(staleSentence(['fleet.update.channel']));
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(staleSentence(null));
  });

  it('a server problem list shows at its line, and a failed plan says nothing was changed', async () => {
    const api = fakeApi();
    const problem = { path: 'fleet.update.channel', word: 'bad-value' as const, at: { line: 5, column: 9 } };
    api.settingsPlan.mockRejectedValueOnce(new ApiError(400, { ok: false, error: 'bad-document', problems: [problem] }));
    api.settingsPlan.mockRejectedValueOnce(new ApiError(503, { ok: false, error: 'unmeasured' }));
    render(<EditAsJsonSection settingsApi={api} />);
    await box();
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(problemLine(problem));
    expect(problemLine(problem)).toContain('Line 5, column 9');
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText(CHECK_FAILED);
    expect(screen.queryByText(problemLine(problem))).toBeNull();
  });

  it('Apply sends the text, and its answer replaces the text with the live document and shows each outcome', async () => {
    const applied: ApplyLine[] = [
      { path: 'fleet.update.channel', outcome: 'applied', detail: null },
      { path: 'fleet.update.auto', outcome: 'refused', detail: 'bad-value: not a mode' },
      { path: 'secrets.dnsSecret', outcome: 'skipped', detail: 'set it on the installer' },
    ];
    const api = fakeApi({ apply: async () => ({ ok: true, lines: applied, live: NEWDOC }) });
    render(<EditAsJsonSection settingsApi={api} />);
    const typed = JSON.stringify({ version: 1, revision: 'c41f9a07', fleet: { update: { channel: 'dev' } } }, null, 4);
    const field = await type(typed);
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(APPLIED_HEADING);
    expect(api.settingsApply).toHaveBeenCalledWith(typed);
    expect(field.value).toBe(documentText(NEWDOC));
    for (const l of applied) {
      const row = screen.getByText(l.path).closest('li')!;
      expect(within(row).getByText(outcomeWord(l.outcome))).toBeTruthy();
      expect(applyRow(l).word).toBe(outcomeWord(l.outcome));
      if (l.detail !== null) expect(row.textContent).toContain(l.detail);
    }
    // The live document is now NEWDOC: Reset puts it back, and Copy all hands it out.
    fireEvent.change(field, { target: { value: 'x' } });
    press(EDIT_AS_JSON_RESET);
    expect(field.value).toBe(documentText(NEWDOC));
  });

  it('Reset puts the live document back and clears the plan', async () => {
    const api = fakeApi({ plan: async () => ({ ok: true, plan: planOf([lineOf('fleet.update.channel', 'applies')]) }) });
    render(<EditAsJsonSection settingsApi={api} />);
    const field = await type(documentText(FIXTURE));
    press(EDIT_AS_JSON_CHECK);
    await screen.findByText('fleet.update.channel');
    fireEvent.change(field, { target: { value: '{}' } });
    expect(screen.queryByText('fleet.update.channel')).toBeNull();
    press(EDIT_AS_JSON_CHECK);
    press(EDIT_AS_JSON_RESET);
    expect(field.value).toBe(documentText(FIXTURE));
    expect(screen.queryByText('fleet.update.channel')).toBeNull();
  });

  it('a step-up-required refusal shows the note and the step once, and does not retry by itself', async () => {
    const stepUpStart = vi.fn(async () => ({ challengeB64url: 'AQID', rpId: 'box.example.invalid', allowCredentialIdsB64url: [] }));
    const stepUpPassphrase = vi.fn(async () => ({ ok: true as const, stepUpFreshUntil: Date.now() + 300_000 }));
    const stepUpDeps = { client: { stepUpStart, stepUpFinish: vi.fn(), stepUpPassphrase } };
    const api = fakeApi();
    api.settingsApply.mockRejectedValueOnce(new ApiError(403, { ok: false, error: 'step-up-required' }));
    api.settingsApply.mockResolvedValueOnce({ ok: true, lines: [{ path: 'fleet.update.channel', outcome: 'applied', detail: null }], live: NEWDOC });
    render(<EditAsJsonSection settingsApi={api} stepUpDeps={stepUpDeps} />);
    await type(documentText(FIXTURE));
    expect(document.querySelector('[data-step-up]')).toBeNull();
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(APPLY_STEP_UP);
    await waitFor(() => expect(document.querySelectorAll('[data-step-up]')).toHaveLength(1));
    expect(stepUpStart).toHaveBeenCalledTimes(1);
    expect(api.settingsApply).toHaveBeenCalledTimes(1);
    // The person confirms, then taps Apply again; that second tap is the one retry.
    const pass = await screen.findByLabelText('Passphrase');
    fireEvent.change(pass, { target: { value: 'fixture' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm with passphrase' }));
    await waitFor(() => expect(stepUpPassphrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('[data-step-up]')).toBeNull());
    // The sentence clears in an effect one render after the step unmounts (review 5989's F11).
    await waitFor(() => expect(screen.queryByText(APPLY_STEP_UP)).toBeNull());
    expect(api.settingsApply).toHaveBeenCalledTimes(1);
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(APPLIED_HEADING);
    expect(api.settingsApply).toHaveBeenCalledTimes(2);
  });

  it('each other refusal of Apply is one plain sentence, and has-refused draws the returned plan', async () => {
    const api = fakeApi();
    api.settingsApply.mockRejectedValueOnce(new ApiError(501, { ok: false, error: 'auth-off' }));
    api.settingsApply.mockRejectedValueOnce(new ApiError(409, { ok: false, error: 'stale', moved: ['fleet.update.auto'], revision: 'c41f9a07' }));
    api.settingsApply.mockRejectedValueOnce(new ApiError(409, {
      ok: false, error: 'has-refused', plan: planOf([lineOf('fleet.update.auto', 'refused', { why: 'bad-value: not a mode' })]),
    }));
    render(<EditAsJsonSection settingsApi={api} />);
    await box();
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(APPLY_AUTH_OFF);
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(staleSentence(['fleet.update.auto']));
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(APPLY_HAS_REFUSED);
    const row = screen.getByText('fleet.update.auto').closest('li')!;
    expect(within(row).getByText(verdictWord('refused'))).toBeTruthy();
    expect(row.textContent).toContain('bad-value: not a mode');
  });

  it('an Apply whose answer never arrives says it may have landed, and reads the live document again', async () => {
    const api = fakeApi();
    api.settingsApply.mockRejectedValueOnce(new Error('network'));
    api.settingsDocument.mockResolvedValueOnce({ ok: true, document: FIXTURE });
    api.settingsDocument.mockResolvedValueOnce({ ok: true, document: NEWDOC });
    render(<EditAsJsonSection settingsApi={api} />);
    const field = await type(documentText(FIXTURE));
    press(EDIT_AS_JSON_APPLY);
    await screen.findByText(APPLY_UNKNOWN);
    await waitFor(() => expect(field.value).toBe(documentText(NEWDOC)));
    expect(api.settingsDocument).toHaveBeenCalledTimes(2);
  });
});
