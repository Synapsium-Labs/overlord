// The Atlassian CLI's row in the Kit page's Services part (Kit wave 23; `kit/KitTwgPart.tsx`, ring L4; words in
// `kit/kitTwgWords.ts`). The console sends and the doors decide. The api object is spied; the code is a made-up one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import type { KitStoreAnswer, TwgServiceView } from '../../shared/kit';
import { countdownWords } from '../src/fleet/accountWords';
import { ApiError, api } from '../src/lib/api';
import { KitScreen } from '../src/kit/KitScreen';
import { TWG_REFUSAL_WORDS, TWG_WORDS as W, type TwgFlowState } from '../src/kit/kitTwgWords';
import type { KitRead } from '../src/kit/kitWords';

const STORE: KitStoreAnswer = { ok: true, seeded: true, seededAt: 5, packages: [], sources: [], layers: [] };
const view = <T,>(v: T): KitRead<T> => ({ kind: 'view', view: v });
const twg = (over: Partial<TwgServiceView> = {}): TwgServiceView =>
  ({ release: '1.0.0', binary: 'placed', link: 'unproven', platform: 'linux-x64', signIn: null, policy: 'clear', ...over });
const URL_OK = 'https://auth.atlassian.com/oauth/activate?user_code=ABCD-EFGH';
const PROMPT = { ok: true, url: URL_OK, code: 'ABCD-EFGH', expiresAt: 5 };
const client = () => ({
  stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
  stepUpFinish: vi.fn(),
  stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
});

let servicesSpy: ReturnType<typeof vi.spyOn>;
let stateSpy: ReturnType<typeof vi.spyOn>;
let signInSpy: ReturnType<typeof vi.spyOn>;
let cancelSpy: ReturnType<typeof vi.spyOn>;
let checkSpy: ReturnType<typeof vi.spyOn>;
let signOutSpy: ReturnType<typeof vi.spyOn>;
let openSpy: ReturnType<typeof vi.spyOn>;
let flow: TwgFlowState;

const tick = async (ms = 0): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
/** `null` is an answer with no `twg`. */
async function open(v: TwgServiceView | null = twg()) {
  servicesSpy.mockResolvedValue(view({ v: 1 as const, services: [], ...(v === null ? {} : { twg: v }) }));
  const out = render(<KitScreen stepUpDeps={{ client: client() }} />);
  await tick();
  return out;
}
const row = (): HTMLElement => document.querySelector<HTMLElement>('[data-kit-twg]')!;
const button = (name: string): HTMLButtonElement => within(row()).getByRole('button', { name }) as HTMLButtonElement;
const press = async (name: string): Promise<void> => { fireEvent.click(button(name)); await tick(); };
const text = (sel: string): string | null => row().querySelector(sel)?.textContent ?? null;
const startSignIn = async (): Promise<void> => {
  signInSpy.mockImplementation(async () => { flow = { state: 'waiting', expiresAt: null }; return PROMPT; });
  await press(W.signIn);
};
const countdown = (): string | null => text('[data-kit-twg-countdown]');

beforeEach(() => {
  vi.useFakeTimers();
  flow = { state: 'none' };
  vi.spyOn(api, 'kitStore').mockResolvedValue(view(STORE));
  vi.spyOn(api, 'kitDrift').mockResolvedValue(view({ ok: true, rows: [], census: { homesRead: 0, homesUnread: 0 }, rolesAt: null }));
  vi.spyOn(api, 'kitSeedPreview').mockResolvedValue(view({ ok: true, seeded: true }));
  vi.spyOn(api, 'kitInstalls').mockResolvedValue(view([]));
  vi.spyOn(api, 'laneArm').mockResolvedValue({ lanes: [] } as never);
  servicesSpy = vi.spyOn(api, 'kitServices');
  stateSpy = vi.spyOn(api, 'kitTwgSignInState').mockImplementation(async () => view(flow));
  signInSpy = vi.spyOn(api, 'kitTwgSignIn').mockResolvedValue(PROMPT);
  cancelSpy = vi.spyOn(api, 'kitTwgCancel').mockImplementation(async () => { flow = { state: 'none' }; return { ok: true, cancelled: true }; });
  checkSpy = vi.spyOn(api, 'kitTwgCheck').mockResolvedValue({ ok: true, state: 'signed-in' });
  signOutSpy = vi.spyOn(api, 'kitTwgSignOut').mockResolvedValue({ ok: true, loggedOut: true });
  openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the row', () => {
  it('an answer with no twg draws no row and calls no twg door', async () => {
    await open(null);
    await tick(10_000);
    expect(document.querySelector('[data-kit-twg]')).toBeNull();
    for (const spy of [stateSpy, signInSpy, cancelSpy, checkSpy, signOutSpy]) expect(spy).not.toHaveBeenCalled();
  });

  it('draws the facts, claims no sign-in, and reads the state once without polling', async () => {
    await open();
    expect(text('[data-kit-twg-state]')).toBe('Sign-in not checked in this page view.');
    expect(text('[data-kit-twg-release]')).toContain('1.0.0');
    const link = row().querySelector('[data-kit-twg-link]')!;
    expect(link.getAttribute('data-kit-twg-link')).toBe('unproven');
    expect(link.textContent).toContain('(unproven)');
    expect(row().querySelector('[data-kit-twg-policy]')).toBeNull();
    expect(within(row()).queryByRole('button', { name: W.cancel })).toBeNull();
    await tick(10_000);
    expect(stateSpy).toHaveBeenCalledTimes(1);
  });

  it.each(['warn', 'refuse', 'unmeasured'] as const)('draws the %s policy line', async (policy) => {
    await open(twg({ policy }));
    const line = row().querySelector('[data-kit-twg-policy]')!;
    expect(line.className).toBe(policy === 'unmeasured' ? 'kit-note' : 'kit-warning');
  });

  it.each(['twg-sessions-here', 'twg-staging-unpassed', 'twg-platform-unsupported'] as const)('holds Sign in and says why: %s', async (signIn) => {
    await open(twg({ signIn }));
    expect(button(W.signIn).disabled).toBe(true);
    expect(text('[data-kit-twg-off]')).toMatch(/^Sign in is off: /);
    expect(button(W.check).disabled).toBe(false);
    expect(button(W.signOut).disabled).toBe(false);
  });

  it('draws the CLI gateway line beside the other two', async () => {
    vi.spyOn(api, 'kitStore').mockResolvedValue(view({ ...STORE, gatewayCli: { counts: { live: {}, shadow: {} }, last: [], since: 0 } }));
    await open();
    expect(document.querySelector('[data-kit-gateway-cli]')!.textContent).toContain('the Atlassian CLI');
  });
});

describe('sign in', () => {
  it('shows the code once, opens the address on the tap, polls, and drops both on signed-in', async () => {
    await open();
    await startSignIn();
    expect(text('[data-kit-twg-code]')).toBe('ABCD-EFGH');
    expect(openSpy).not.toHaveBeenCalled();
    await press(W.open);
    expect(openSpy).toHaveBeenCalledWith(URL_OK, '_blank', 'noopener,noreferrer');
    expect(button(W.signIn).disabled).toBe(true);
    const before = stateSpy.mock.calls.length;
    await tick(3000);
    expect(stateSpy.mock.calls.length).toBe(before + 1);
    flow = { state: 'signed-in' };
    await tick(3000);
    expect(row().querySelector('[data-kit-twg-prompt]')).toBeNull();
    expect(document.body.textContent).not.toContain('ABCD-EFGH');
    expect(text('[data-kit-twg-end]')).toBe(W.signedIn);
    expect(text('[data-kit-twg-state]')).toBe('Signed in.');
    const after = stateSpy.mock.calls.length;
    await tick(10_000);
    // At most the one read the cadence change itself makes.
    expect(stateSpy.mock.calls.length).toBeLessThanOrEqual(after + 1);
  });

  it.each<[string, TwgFlowState, string]>([
    ['timed out', { state: 'timed-out' }, W.timedOut],
    ['failed', { state: 'failed', word: 'twg-usage' }, TWG_REFUSAL_WORDS['twg-usage']],
    ['gone', { state: 'none' }, W.ended],
  ])('drops the code when the flow %s', async (_n, ended, words) => {
    await open();
    await startSignIn();
    flow = ended;
    await tick(3000);
    expect(document.body.textContent).not.toContain('ABCD-EFGH');
    expect(text('[data-kit-twg-end]')).toBe(words);
    expect(button(W.signIn).disabled).toBe(false);
  });

  it('Cancel stops it and drops the code', async () => {
    await open();
    await startSignIn();
    await press(W.cancel);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain('ABCD-EFGH');
    expect(row().textContent).toContain(W.cancelled);
    expect(row().querySelector('[data-kit-twg-end]')).toBeNull();
    const after = stateSpy.mock.calls.length;
    await tick(10_000);
    expect(stateSpy.mock.calls.length).toBeLessThanOrEqual(after + 1);
  });

  it('a state read already out when Cancel is pressed is not read as the flow ending by itself', async () => {
    await open();
    await startSignIn();
    let answerRead: (r: KitRead<TwgFlowState>) => void = () => undefined;
    stateSpy.mockImplementation(() => new Promise((resolve) => { answerRead = resolve; }));
    await tick(3000);
    let answerCancel: (a: unknown) => void = () => undefined;
    cancelSpy.mockImplementation(() => new Promise((resolve) => { answerCancel = resolve; }));
    await press(W.cancel);
    // The server has cancelled: the read answers `none` before the cancel's own answer arrives.
    answerRead(view({ state: 'none' }));
    await tick();
    expect(row().querySelector('[data-kit-twg-end]')).toBeNull();
    answerCancel({ ok: true, cancelled: true });
    await tick();
    expect(row().textContent).toContain(W.cancelled);
    expect(row().querySelector('[data-kit-twg-end]')).toBeNull();
  });

  it('unmounting drops the code and stops the poll', async () => {
    const out = await open();
    await startSignIn();
    out.unmount();
    const after = stateSpy.mock.calls.length;
    await tick(10_000);
    expect(document.body.textContent).not.toContain('ABCD-EFGH');
    expect(stateSpy.mock.calls.length).toBe(after);
  });

  it('an address that is not Atlassian’s is never offered', async () => {
    await open();
    signInSpy.mockImplementation(async () => { flow = { state: 'waiting', expiresAt: null }; return { ...PROMPT, url: 'https://example.org/oauth/activate' }; });
    await press(W.signIn);
    expect(text('[data-kit-twg-noprompt]')).toBe(W.noAddress);
    expect(document.body.textContent).not.toContain('ABCD-EFGH');
    expect(within(row()).queryByRole('button', { name: W.open })).toBeNull();
    expect(button(W.cancel).disabled).toBe(false);
  });

  it('a page opened while this session’s sign-in waits shows waiting with Cancel and no code', async () => {
    flow = { state: 'waiting', expiresAt: null };
    await open();
    expect(text('[data-kit-twg-noprompt]')).toBe(W.elsewhere);
    expect(countdown()).toBeNull();
    expect(button(W.cancel).disabled).toBe(false);
    expect(button(W.signIn).disabled).toBe(true);
  });

  it('counts the code down to the time the sign-in answer gave, each second, and stops at the end', async () => {
    await open();
    const expiresAt = Date.now() + 300_000;
    // The state door gives no time here, so the countdown can only be the sign-in answer's own.
    signInSpy.mockImplementation(async () => { flow = { state: 'waiting', expiresAt: null }; return { ...PROMPT, expiresAt }; });
    await press(W.signIn);
    expect(countdown()).toBe(countdownWords(expiresAt, Date.now()));
    expect(countdown()).toMatch(/5:00 left$/);
    await tick(1000);
    expect(countdown()).toMatch(/4:59 left$/);
    await tick(299_000);
    expect(countdown()).toMatch(/0:00 left$/);
    flow = { state: 'timed-out' };
    await tick(3000);
    expect(countdown()).toBeNull();
  });

  it('a page that did not start the sign-in counts down to the time the state door gives', async () => {
    // One read answers and every later one fails, so the countdown can only be the first read's.
    stateSpy.mockResolvedValue({ kind: 'no-answer' }).mockResolvedValueOnce(view({ state: 'waiting', expiresAt: Date.now() + 120_000 }));
    await open();
    expect(text('[data-kit-twg-noprompt]')).toBe(W.elsewhere);
    expect(countdown()).toMatch(/2:00 left$/);
  });

  it('takes a time the state door gives later', async () => {
    flow = { state: 'waiting', expiresAt: null };
    await open();
    flow = { state: 'waiting', expiresAt: Date.now() + 63_000 };
    await tick(3000);
    expect(countdown()).toMatch(/1:00 left$/);
  });

  it('an earlier flow’s end is not announced on open', async () => {
    flow = { state: 'timed-out' };
    await open();
    expect(row().querySelector('[data-kit-twg-end]')).toBeNull();
  });

  it('a failed poll keeps waiting and says so', async () => {
    await open();
    await startSignIn();
    stateSpy.mockResolvedValue({ kind: 'no-answer' });
    await tick(3000);
    expect(text('[data-kit-twg-pollfailed]')).toBe(W.pollFailed);
    expect(text('[data-kit-twg-code]')).toBe('ABCD-EFGH');
  });

  it('a step-up-required answer shows the confirm in the row', async () => {
    await open();
    signInSpy.mockRejectedValue(new ApiError(403, { ok: false, error: 'step-up-required' }));
    await press(W.signIn);
    expect(row().querySelector('[data-step-up]')).not.toBeNull();
    expect(row().querySelector('[data-kit-twg-prompt]')).toBeNull();
  });

  it('a refusal is said in words', async () => {
    await open();
    signInSpy.mockRejectedValue(new ApiError(409, { ok: false, error: 'twg-busy' }));
    await press(W.signIn);
    expect(text('[data-settings-refusal]')).toBe(TWG_REFUSAL_WORDS['twg-busy']);
  });
});

describe('Place binary', () => {
  it('shows only while the pinned file does not stand, places it, says so and reads the row again', async () => {
    await open(twg({ binary: 'unplaced' }));
    const place = vi.spyOn(api, 'kitTwgPlace').mockResolvedValue({ ok: true, binary: 'placed' });
    servicesSpy.mockResolvedValue(view({ v: 1 as const, services: [], twg: twg() }));
    await press(W.place);
    expect(place).toHaveBeenCalledTimes(1);
    expect(row().textContent).toContain(W.placed);
    expect(text('[data-kit-twg-release]')).toContain(', placed on the server.');
    expect(within(row()).queryByRole('button', { name: W.place })).toBeNull();
  });

  it('asks for the step-up in the row', async () => {
    await open(twg({ binary: 'mismatch' }));
    vi.spyOn(api, 'kitTwgPlace').mockRejectedValue(new ApiError(403, { ok: false, error: 'step-up-required' }));
    await press(W.place);
    expect(row().querySelector('[data-step-up]')).not.toBeNull();
    expect(row().textContent).not.toContain(W.placed);
  });

  it('says a refusal in words and keeps the button', async () => {
    await open(twg({ binary: 'mismatch' }));
    vi.spyOn(api, 'kitTwgPlace').mockRejectedValue(new ApiError(409, { ok: false, error: 'twg-release-mismatch', detail: 'sha256' }));
    await press(W.place);
    expect(text('[data-settings-refusal]')).toBe(TWG_REFUSAL_WORDS['twg-release-mismatch']);
    expect(row().textContent).not.toContain(W.placed);
    expect(button(W.place).disabled).toBe(false);
  });

  it('is held while a sign-in waits', async () => {
    await open(twg({ binary: 'unplaced' }));
    await startSignIn();
    expect(button(W.place).disabled).toBe(true);
  });
});

describe('Check and Sign out', () => {
  it.each([['signed-in', 'Signed in.'], ['unmeasured', 'Not signed in, or the sign-in expired: the server cannot tell which yet.'], ['signed-out', 'Not signed in.']])('Check answers %s', async (state, words) => {
    await open();
    checkSpy.mockResolvedValue({ ok: true, state });
    const reads = servicesSpy.mock.calls.length;
    await press(W.check);
    expect(text('[data-kit-twg-state]')).toBe(words);
    expect(servicesSpy.mock.calls.length).toBe(reads + 1);
  });

  it('a refused Check says so and claims nothing', async () => {
    await open();
    checkSpy.mockRejectedValue(new ApiError(502, { ok: false, error: 'twg-unreadable' }));
    await press(W.check);
    expect(text('[data-settings-refusal]')).toBe(TWG_REFUSAL_WORDS['twg-unreadable']);
    expect(text('[data-kit-twg-state]')).toBe('Sign-in not checked in this page view.');
  });

  it('Sign out says the files are removed', async () => {
    await open();
    await press(W.signOut);
    expect(signOutSpy).toHaveBeenCalledTimes(1);
    expect(row().textContent).toContain(W.signedOut);
    expect(text('[data-kit-twg-state]')).toBe('Not signed in.');
  });
});
