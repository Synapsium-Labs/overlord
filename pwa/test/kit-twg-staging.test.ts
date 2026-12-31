// The staging test of the Atlassian CLI on the Kit page (Kit wave 23 PR B, slice 4): its words and readers (`kit/kitTwgStagingWords.ts`, L1)
// and its part (`kit/KitTwgStagingPart.tsx`, L4), drawn through the page. The api object is spied; the code and the site are made up.
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { TWG_REFUSALS } from '../../shared/refusal';
import {
  TWG_STAGING_END_MAP, TWG_STAGING_REASON_MAP, TWG_STAGING_STEP_MAP, type TwgStagingAnswer, type TwgStagingEnd, type TwgStagingReport, type TwgStagingStep,
} from '../../shared/twgStaging';
import { ApiError, api } from '../src/lib/api';
import { KitScreen } from '../src/kit/KitScreen';
import {
  readKitTwgStaging, TWG_REASON_WORDS, TWG_STAGING_WORDS as W, twgJobLines, twgReportLines, twgReportsOf, twgSignOutLine, twgStagingBodyOf, twgStagingOf,
  twgStagingPollMsOf, twgStagingRefusalText, twgStopSaid,
} from '../src/kit/kitTwgStagingWords';
import type { KitRead } from '../src/kit/kitWords';

const JOB = 'a'.repeat(32);
const report = (over: Partial<TwgStagingReport> = {}): TwgStagingReport => ({
  v: 1, jobId: JOB, manifest: 'twg-1', sha256: 'b'.repeat(64), runDigest: 'c'.repeat(64),
  signIn: { completed: true, sites: 1, scopes: 4, processLeft: false },
  slot: [{ file: 'config/<profile>.json', mode: '600', keys: ['token'] }],
  calls: [{ op: 'jira.workitem.get', fits: true, exit: 0, code: null, bytes: 10 }, { op: 'jira.workitem.search', fits: false, exit: 3, code: 'NOT_FOUND', bytes: 0 }],
  cursors: [{ op: 'jira.workitem.search', seen: 2, fitting: 1 }],
  errors: { missing: { exit: 4, code: 'NOT_FOUND' }, hidden: { exit: 5, code: null } },
  refresh: null, skills: { files: 7 },
  logout: [{ slot: 'copy', answered: true, exit: 0 }, { slot: 'first', answered: false, exit: 9 }],
  trace: { state: 'complete', hosts: ['api.atlassian.com', '<site>'], unnamed: 0, outside: 0 }, dropped: 0, removed: true, ...over,
});
const answer = (over: Partial<TwgStagingAnswer> = {}): TwgStagingAnswer => ({ ok: true, job: null, full: null, limited: null, signingOff: false, ...over });
const job = (step: TwgStagingStep, end: TwgStagingEnd | null = null, grantMayRemain = false): TwgStagingAnswer['job'] => ({ id: JOB, run: 'full', step, end, grantMayRemain });

describe('the state door\'s answer', () => {
  it('is read whole or not at all', () => {
    const whole = answer({ job: { ...job('reads')!, trouble: 'timeout' }, full: { verdict: 'failed', reasons: ['dropped'], report: report(), at: 5 }, limited: { report: report(), at: 6 }, stale: true });
    expect(twgStagingOf(whole)).toEqual(whole);
    expect(twgStagingOf(answer())).toEqual(answer());
    const bad: unknown[] = [
      null, { ...whole, ok: false }, { ...whole, signingOff: undefined }, { ...whole, job: { ...whole.job, step: 'x' } }, { ...whole, job: { ...whole.job, end: 'x' } },
      { ...whole, full: { ...whole.full, reasons: ['x'] } }, { ...whole, full: { ...whole.full, verdict: 'x' } }, { ...whole, full: { ...whole.full, report: {} } },
      { ...whole, limited: { report: { ...report(), extra: 1 }, at: 6 } }, { ...whole, job: undefined },
    ];
    for (const b of bad) expect(twgStagingOf(b), JSON.stringify(b)?.slice(0, 80)).toBeNull();
  });

  it('a server without the door is told apart from one that refuses', () => {
    expect(readKitTwgStaging(404, {})).toEqual({ kind: 'absent' });
    expect(readKitTwgStaging(501, { error: 'auth-off' })).toEqual({ kind: 'refused', word: 'auth-off' });
  });

  it('a stop says whether there was a run', () => {
    expect(twgStopSaid({ ok: true, cancelled: true })).toEqual([W.stopping]);
    expect(twgStopSaid({ ok: true, cancelled: false })).toEqual([W.nothingToStop]);
    expect(twgStopSaid({ ok: true })).toEqual([W.unreadableAnswer]);
    // A stop that came before anything reached the box is answered alike, and there nothing was signed in.
    expect(W.stopping).toBe('The stop was taken. A run that has signed in signs out first.');
  });

  it('polls only while a run is under way', () => {
    expect(twgStagingPollMsOf(true)).toBe(3000);
    expect(twgStagingPollMsOf(false)).toBeNull();
  });
});

describe('the words', () => {
  it('every step, end and reason has a sentence of its own, with no raw underscore and no em dash', () => {
    const texts = [
      ...(Object.keys(TWG_STAGING_STEP_MAP) as TwgStagingStep[]).map((s) => twgJobLines(answer({ job: job(s) }))[0]!.text),
      ...(Object.keys(TWG_STAGING_END_MAP) as TwgStagingEnd[]).map((e) => twgJobLines(answer({ job: job('ended', e) }))[0]!.text),
      ...Object.keys(TWG_STAGING_REASON_MAP).map((r) => TWG_REASON_WORDS[r as keyof typeof TWG_REASON_WORDS]),
    ];
    expect(new Set(texts).size).toBe(texts.length);
    for (const t of texts) expect(t).toMatch(/^[A-Z][^—_]+\.$/);
  });

  it('names the tap that cures each answer of the box', () => {
    expect(twgStagingRefusalText('twg-box-not-applied')).toContain('Apply release');
    for (const w of ['twg-box-key-missing', 'twg-box-key-mismatch']) {
      const t = twgStagingRefusalText(w);
      expect(t, w).toContain('press Apply release if it is offered, otherwise Repair');
      expect(t, w).toContain('read it again first');
      expect(t, w).toContain('must be connected on that card first');
    }
    for (const w of ['twg-box-unwritable', 'twg-box-unreadable']) expect(twgStagingRefusalText(w), w).toMatch(/on the test box card, press Apply release if it is offered, otherwise Repair\. Then try again\.$/i);
    for (const w of [...Object.keys(TWG_REFUSALS), 'fleet-not-ready', 'box-unsupported', 'unreachable', 'timeout', 'write-failed']) {
      expect(twgStagingRefusalText(w), w).not.toBe(twgStagingRefusalText('no-such-word'));
    }
  });

  it('says that the grant may remain only once a run has ended so', () => {
    const says = (a: TwgStagingAnswer): boolean => twgJobLines(a).some((l) => l.text === W.grant);
    expect(says(answer({ job: job('ended', 'box-restarted', true) }))).toBe(true);
    expect(says(answer({ job: job('ended', 'reported', false) }))).toBe(false);
    expect(says(answer({ job: job('reads', null, true) }))).toBe(false);
  });

  it('says the signing switch once, in the place of the failed ask it causes', () => {
    const lines = twgJobLines(answer({ job: { ...job('reads')!, trouble: 'twg-signing-off' }, signingOff: true })).map((l) => l.text);
    expect(lines).toEqual(['The full run is reading from the site.', W.signingOff]);
  });

  it('a failed ask of a run under way says the run was lost sight of, and promises no stop; a refused start does', () => {
    for (const [trouble, why] of [['timeout', 'did not answer in time'], ['unreachable', 'could not be reached']] as const) {
      const [step, lost] = twgJobLines(answer({ job: { ...job('reads')!, trouble } }));
      expect(step!.text).toBe('The full run is reading from the site.');
      expect(lost!.text).toBe(`${W.lost} The test box ${why}.`);
      expect(lost!.text).not.toMatch(/being stopped/);
      expect(twgStagingRefusalText(trouble)).toMatch(/If a run had started, it is being stopped\.$/);
    }
    for (const said of ['lost sight of the run', 'may still be going on the test box', 'keeps asking', `${W.cancel} can still be pressed: it is sent until the test box takes it`]) expect(W.lost).toContain(said);
    // The box refuses every request then, a stop among them, so none is said to work.
    for (const trouble of ['twg-unreadable', 'twg-box-key-mismatch', 'twg-frame-refused']) {
      const text = twgJobLines(answer({ job: { ...job('reads')!, trouble } })).at(-1)!.text;
      expect(text).toBe(`${W.lost} ${twgStagingRefusalText(trouble)}`);
      expect(text, trouble).not.toMatch(/still works/);
    }
  });

  it('says what the site must hold, and never that it is empty', () => {
    for (const said of ['no real data', 'at least two work items', 'a page that has a child page and a comment']) expect(W.about).toContain(said);
    expect(W.about).not.toContain('empty');
  });

  it('draws each slot\'s sign-out answer, and that none was made', () => {
    expect(twgSignOutLine(report())).toBe('Sign-out: its copy confirmed; the first sign-in not confirmed, exit 9.');
    expect(twgSignOutLine({ logout: [{ slot: 'first', answered: false, exit: null }] })).toBe('Sign-out: the first sign-in did not answer.');
    expect(twgSignOutLine({ logout: [] })).toBe('Sign-out: none was made.');
  });

  it('what was not measured is never drawn as a number', () => {
    const lines = twgReportLines(report({ dropped: null, signIn: { completed: true, sites: null, scopes: null, processLeft: false } })).join('\n');
    expect(lines).toContain('Stopped by the firewall: not counted.');
    expect(lines).toContain('unknown sites, unknown scopes');
    expect(twgReportLines(report())[0]).toBe('Sign-in: completed, 1 site, 4 scopes.');
    expect(twgReportLines(report({ signIn: { completed: true, sites: 2, scopes: 1, processLeft: false } }))[0]).toBe('Sign-in: completed, 2 sites, 1 scope.');
    expect(twgReportLines(report()).join('\n')).toContain('Hosts contacted or tried: api.atlassian.com, <site>;');
    expect(twgReportLines(report()).join('\n')).toContain('Files of the sign-in: config/<profile>.json (600).');
    expect(twgReportLines(report({ slot: [] })).join('\n')).toContain('Files of the sign-in: none were listed, or the listing failed.');
    expect(lines).not.toContain('null');
    expect(twgReportLines(report()).join('\n')).toContain('1 of 2 answered in the recorded form. Not: jira.workitem.search (NOT_FOUND, exit 3)');
  });

  it('a limited report is drawn as kept, never as a verdict; a stale pass is not drawn as one that counts', () => {
    const [full, limited] = twgReportsOf(answer({ full: { verdict: 'passed', reasons: [], report: report(), at: 5 }, limited: { report: report(), at: 6 }, stale: true }));
    expect(full!.head).toEqual({ tone: 'warn', text: `Last full run: passed. ${W.stale}` });
    expect(limited!.head.text).toBe('Last limited run: kept, not judged.');
    expect(twgReportsOf(answer({ full: { verdict: 'failed', reasons: ['dropped'], report: report(), at: 5 } }))[0]!.reasons).toEqual([TWG_REASON_WORDS.dropped]);
  });

  it('sends each value without the blanks a paste brings', () => {
    expect(twgStagingBodyOf({ run: 'limited', site: ' s.atlassian.net\n', project: ' P ', space: '1 ', hidden: ' P-1' }))
      .toEqual({ run: 'limited', site: 's.atlassian.net', project: 'P', space: '1', hidden: 'P-1' });
  });
});

describe('the part', () => {
  const URL_OK = 'https://auth.atlassian.com/oauth/activate?user_code=ABCD-EFGH';
  const started = () => ({ ok: true, job: JOB, url: URL_OK, code: 'ABCD-EFGH', expiresAt: Date.now() + 300_000 });
  const view = <T>(v: T): KitRead<T> => ({ kind: 'view', view: v });
  let now: KitRead<TwgStagingAnswer>;
  let readSpy: ReturnType<typeof vi.spyOn>;
  let startSpy: ReturnType<typeof vi.spyOn>;
  let cancelSpy: ReturnType<typeof vi.spyOn>;
  let openSpy: ReturnType<typeof vi.spyOn>;
  const tick = async (ms = 0): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  const part = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-kit-twg-staging]');
  const button = (name: string): HTMLButtonElement => within(part()!).getByRole('button', { name }) as HTMLButtonElement;
  const press = async (name: string): Promise<void> => { fireEvent.click(button(name)); await tick(); };
  const open = async (): Promise<void> => {
    const client = { stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }), stepUpFinish: vi.fn(), stepUpPassphrase: vi.fn() };
    render(createElement(KitScreen, { stepUpDeps: { client } }));
    await tick();
  };
  const fill = (): void => {
    for (const [f, value] of [['site', 's.atlassian.net'], ['project', 'P'], ['space', '1'], ['hidden', 'P-1']] as const) {
      fireEvent.change(document.getElementById(`kit-twg-staging-${f}`)!, { target: { value } });
    }
  };

  beforeEach(() => {
    vi.useFakeTimers();
    now = view(answer());
    vi.spyOn(api, 'kitStore').mockResolvedValue(view({ ok: true, seeded: true, seededAt: 5, packages: [], sources: [], layers: [] }));
    vi.spyOn(api, 'kitDrift').mockResolvedValue(view({ ok: true, rows: [], census: { homesRead: 0, homesUnread: 0 }, rolesAt: null }));
    vi.spyOn(api, 'kitSeedPreview').mockResolvedValue(view({ ok: true, seeded: true }));
    vi.spyOn(api, 'kitInstalls').mockResolvedValue(view([]));
    vi.spyOn(api, 'laneArm').mockResolvedValue({ lanes: [] } as never);
    vi.spyOn(api, 'kitServices').mockResolvedValue(view({
      v: 1, services: [], twg: { release: '1.0.0', binary: 'placed', link: 'unproven', platform: 'linux-x64', signIn: 'twg-staging-unpassed', policy: 'clear' },
    }));
    vi.spyOn(api, 'kitTwgSignInState').mockResolvedValue(view({ state: 'none' }));
    readSpy = vi.spyOn(api, 'kitTwgStaging').mockImplementation(async () => now);
    startSpy = vi.spyOn(api, 'kitTwgStagingStart').mockImplementation(async () => { now = view(answer({ job: job('sign-in') })); return started(); });
    cancelSpy = vi.spyOn(api, 'kitTwgStagingCancel').mockResolvedValue({ ok: true, cancelled: true });
    openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it('draws nothing for a server without the doors', async () => {
    now = { kind: 'absent' };
    await open();
    expect(part()).toBeNull();
  });

  it('starts with the entered values, shows the code with its countdown, and drops it once the sign-in is over', async () => {
    await open();
    expect(button(W.start).disabled).toBe(true);
    fill();
    await press(W.start);
    expect(startSpy).toHaveBeenCalledWith({ run: 'full', site: 's.atlassian.net', project: 'P', space: '1', hidden: 'P-1' });
    expect(part()!.querySelector('[data-kit-twg-staging-code]')!.textContent).toBe('ABCD-EFGH');
    expect(part()!.querySelector('[data-kit-twg-staging-countdown]')).not.toBeNull();
    expect(openSpy).not.toHaveBeenCalled();
    await press(W.open);
    expect(openSpy).toHaveBeenCalledWith(URL_OK, '_blank', 'noopener,noreferrer');
    now = view(answer({ job: job('reads') }));
    await tick(3000);
    expect(document.body.textContent).not.toContain('ABCD-EFGH');
    expect(part()!.textContent).toContain('reading from the site');
  });

  it('a run another page started shows no code and says where it is; it can be stopped', async () => {
    now = view(answer({ job: job('sign-in') }));
    await open();
    expect(part()!.querySelector('[data-kit-twg-staging-code]')).toBeNull();
    expect(part()!.textContent).toContain(W.elsewhere);
    expect(within(part()!).queryByRole('button', { name: W.start })).toBeNull();
    await press(W.cancel);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(part()!.textContent).toContain(W.stopping);
  });

  it('polls only while a run is under way, and stops once it has ended', async () => {
    await open();
    await tick(10_000);
    expect(readSpy).toHaveBeenCalledTimes(1);
    now = view(answer({ job: job('reads') }));
    fill();
    startSpy.mockResolvedValue(started());
    await press(W.start);
    const before = readSpy.mock.calls.length;
    await tick(3000);
    expect(readSpy.mock.calls.length).toBe(before + 1);
    now = view(answer({ job: job('ended', 'timed-out', true) }));
    await tick(3000);
    const after = readSpy.mock.calls.length;
    await tick(10_000);
    expect(readSpy.mock.calls.length).toBe(after);
    expect(part()!.textContent).toContain(W.grant);
  });

  it('a refused start says why, keeps the values and reads the state again', async () => {
    startSpy.mockRejectedValue(new ApiError(409, { ok: false, error: 'twg-box-key-mismatch' }));
    await open();
    fill();
    const before = readSpy.mock.calls.length;
    await press(W.start);
    expect(within(part()!).getByRole('alert').textContent).toBe(twgStagingRefusalText('twg-box-key-mismatch'));
    expect((document.getElementById('kit-twg-staging-site') as HTMLInputElement).value).toBe('s.atlassian.net');
    expect(readSpy.mock.calls.length).toBe(before + 1);
  });

  it('while signing is off nothing can be pressed, and the last step stays', async () => {
    now = view(answer({ job: job('writes'), signingOff: true }));
    await open();
    expect(part()!.textContent).toContain('writing to the site');
    expect(part()!.textContent).toContain(W.signingOff);
    expect(button(W.cancel).disabled).toBe(true);
  });

  it('draws both reports, the reasons of a failed one and the sign-out answers', async () => {
    now = view(answer({ job: job('ended', 'reported'), full: { verdict: 'failed', reasons: ['dropped'], report: report(), at: 5 }, limited: { report: report(), at: 6 } }));
    await open();
    const full = part()!.querySelector('[data-kit-twg-staging-report="full"]')!;
    expect(full.querySelector('[data-kit-twg-staging-reasons]')!.textContent).toBe(TWG_REASON_WORDS.dropped);
    expect(full.textContent).toContain(twgSignOutLine(report()));
    expect(part()!.querySelector('[data-kit-twg-staging-report="limited"]')!.textContent).toContain('kept, not judged');
  });
});
