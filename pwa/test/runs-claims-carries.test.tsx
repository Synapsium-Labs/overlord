// The Runs & claims tab's focus and Break edges (desktop polish completion plan, Task 6b, step 2): the focus after a page that
// nests a review under an already drawn run, and Break's double press, its cancellation while a request is pending, and its
// cancellation before a re-read removes the opener. Every fetch is injected. Placeholders only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import type { ClaimSummary, ClaimsListAnswer, RunHit, RunSummary } from '../../shared/api';
import { COPY_FAILED } from '../src/fleet/TroubleCard';
import type { RunSignalsAnswer } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { clearAuthLost } from '../src/lib/auth';
import { ClaimsPanel, type BreakClaim } from '../src/ledgers/ClaimsPanel';
import { programmeClaimsOf } from '../src/ledgers/claimsTable';
import type { ClosedRead } from '../src/ledgers/ProgrammeRuns';
import { RunsPanel, SAID_HOLD_MS, type RunsPanelProps } from '../src/ledgers/RunsPanel';
import {
  BREAK_REFUSAL_TEXT, claimBrokenWords, COPIED_WORD, moreShownWords, READING_MORE, saidTogether,
} from '../src/ledgers/runsClaimsWords';

afterEach(() => { cleanup(); clearAuthLost(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;

const claim = (over: Partial<ClaimSummary> & { id: number }): ClaimSummary => ({
  project: 'project-a', paths: ['pwa/src/a.ts'], heldBy: 'worker-a', heldByUuid: null, intent: 'wave 3',
  runId: 412, state: 'live', createdAt: NOW - HOUR, renewedAt: NOW - MIN, expiresAt: NOW + 12 * MIN,
  hardExpiresAt: NOW - HOUR + 8 * HOUR, endedAt: null, endedBy: null, chainedFrom: null, ...over,
});
const answer = (claims: ClaimSummary[]): ClaimsListAnswer => ({ ok: true, claims, recentlyLapsed: [] });
const hit = (id: number, closedAt: number, over: Partial<RunHit> = {}): RunHit => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: id, waveOf: null, kind: 'work', reviews: null, state: 'done',
  project: 'project-a', workspace: `w${id}`, branch: `ws/w${id}`, claimedBy: 'prog-a-coord', openedAt: closedAt - HOUR, closedAt,
  runTitle: null, closedBy: 'coordinator', closeDetail: null, ...over,
});
const okClosed = (runs: RunHit[], over: Partial<Extract<ClosedRead, { kind: 'ok' }>> = {}): ClosedRead =>
  ({ kind: 'ok', runs, next: null, more: 'idle', ...over });
const signals = (): RunSignalsAnswer =>
  ({ ok: true, signals: { signals: { suite: { ok: true, value: 'green' } } } } as unknown as RunSignalsAnswer);
const many = (n: number, from = 100): RunHit[] => Array.from({ length: n }, (_, i) => hit(from - i, NOW - (i + 1) * HOUR));

function panel(over: Partial<RunsPanelProps> = {}): RunsPanelProps {
  return {
    open: [], closed: okClosed([]), retryClosed: () => {}, moreClosed: () => {}, sessions: [], fleetFrameSeen: true, runsHeard: true,
    quietMs: null, tickets: { byRun: new Map(), why: 'none' }, epicHref: (k) => `/programmes/prog-a/epics/${k}`, epoch: 0, onReload: () => {},
    readSignals: vi.fn(async () => signals()), ...over,
  };
}

const settleTask = (): Promise<void> => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

describe('Show more after a page that nests a review under a run already drawn', () => {
  const next = { beforeAt: 1, beforeId: 1 };
  let answerWith: (c: ClosedRead) => void = () => {};
  let openWith: (o: RunSummary[]) => void = () => {};
  function Harness({ first, moreClosed, firstOpen = [] }: { first: ClosedRead; moreClosed: () => void; firstOpen?: RunSummary[] }): ReactNode {
    const [closed, setClosed] = useState(first);
    const [open, setOpen] = useState(firstOpen);
    answerWith = setClosed;
    openWith = setOpen;
    return <RunsPanel {...panel({ open, closed, moreClosed })} />;
  }
  /** A review run that is live, of the work run `of`. */
  const liveReview = (id: number, of: number): RunSummary => ({
    id, program: 'prog-a', programTitle: 'Programme A', kind: 'review', reviews: of, wave: id, waveOf: null, project: 'project-a',
    homeProject: 'project-a', branch: `ws/w${id}`, workspace: `w${id}`, state: 'working', claimedBy: 'prog-a-coord', sessionId: `w${id}`,
    handoffCommit: null, items: { done: 0, total: 1 }, reviewCap: { rounds: 0, cap: 3, askedAt: null, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null },
    openedAt: NOW - HOUR, dispatchedAt: NOW - 50 * MIN, closedAt: null, lastMoveAt: NOW - 4 * MIN, stuck: null,
  } as RunSummary);
  const more = (): HTMLElement => screen.getByRole('button', { name: 'Show 20 more' });
  const moreSaid = (): string => document.querySelector('.prc-more-said')!.textContent ?? '';
  const drawnIds = (): number[] => [...document.querySelectorAll<HTMLElement>('.prc-fold-body li.prc-row')].map((li) => Number(li.dataset.run));
  const runLink = (id: number): HTMLElement => document.querySelector<HTMLElement>(`li[data-run="${id}"] .prc-run-link`)!;

  it('the focus goes to a row the press added (the nested review), not to a row drawn before the press', () => {
    const held = many(25);
    const moreClosed = vi.fn();
    render(<Harness first={okClosed(held, { next })} moreClosed={moreClosed} />);
    expect(drawnIds()).toHaveLength(20);
    more().focus();
    fireEvent.click(more());
    expect(moreSaid()).toBe(READING_MORE);
    expect(more().getAttribute('aria-busy')).toBe('true');
    expect(moreClosed).toHaveBeenCalledTimes(1);
    act(() => answerWith(okClosed(held, { next, more: 'reading' })));
    const before = new Set(drawnIds());
    // The page: one review of the 4th drawn work run (97) and four work runs, every one closed before the held rows.
    const page = [
      hit(200, NOW - 30 * HOUR, { kind: 'review', reviews: 97 }),
      ...Array.from({ length: 4 }, (_, i) => hit(75 - i, NOW - (31 + i) * HOUR)),
    ];
    act(() => answerWith(okClosed([...held, ...page], { next: null })));
    expect(drawnIds()).toHaveLength(30);
    expect(screen.queryByRole('button', { name: 'Show 20 more' })).toBeNull();
    // The review is drawn directly under its work run, above rows that were drawn before the press.
    expect(drawnIds().indexOf(200)).toBe(drawnIds().indexOf(97) + 1);
    expect(before.has(200)).toBe(false);
    expect(document.activeElement).toBe(runLink(200));
    expect(moreSaid()).toBe(moreShownWords(10));
  });

  it('a run that closes while the press waits enters Finished above the drawn rows and does not take the focus', () => {
    const held = many(25);
    render(<Harness first={okClosed(held, { next })} moreClosed={() => {}} />);
    more().focus();
    fireEvent.click(more());
    act(() => answerWith(okClosed(held, { next, more: 'reading' })));
    const page = [
      hit(200, NOW - 30 * HOUR, { kind: 'review', reviews: 97 }),
      ...Array.from({ length: 4 }, (_, i) => hit(75 - i, NOW - (31 + i) * HOUR)),
    ];
    // The page and a run that closed meanwhile (the newest close of all) arrive together: it takes the first place in Finished.
    const closedMeanwhile = hit(300, NOW - MIN);
    act(() => answerWith(okClosed([closedMeanwhile, ...held, ...page], { next: null })));
    expect(drawnIds()[0]).toBe(300);
    expect(drawnIds()).toHaveLength(31);
    expect(screen.queryByRole('button', { name: 'Show 20 more' })).toBeNull();
    expect(document.activeElement).toBe(runLink(200));
  });

  it('a review that was live at the press and closes while the page is awaited, under a drawn work run, does not take the focus', () => {
    const held = many(25);
    // Work run 97 is closed and drawn; its review 201 is live, so the fold starts shut and is opened by hand.
    render(<Harness first={okClosed(held, { next })} firstOpen={[liveReview(201, 97)]} moreClosed={() => {}} />);
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold')!);
    expect(drawnIds()).toHaveLength(20);
    expect(drawnIds()).toContain(97);
    more().focus();
    fireEvent.click(more());
    act(() => answerWith(okClosed(held, { next, more: 'reading' })));
    // The page: four older work runs. The review closes meanwhile (its close is the newest but one) and nests under run 97.
    const page = Array.from({ length: 4 }, (_, i) => hit(75 - i, NOW - (31 + i) * HOUR));
    act(() => { openWith([]); answerWith(okClosed([hit(201, NOW - 2 * MIN, { kind: 'review', reviews: 97 }), ...held, ...page], { next: null })); });
    expect(screen.queryByRole('button', { name: 'Show 20 more' })).toBeNull();
    // The closed review sits directly under run 97, a row that was drawn before the press, and is not a row the press added.
    expect(drawnIds().indexOf(201)).toBe(drawnIds().indexOf(97) + 1);
    // The first row the press added is run 80, the first held row the press drew.
    expect(drawnIds().indexOf(80)).toBe(drawnIds().indexOf(81) + 1);
    expect(document.activeElement).toBe(runLink(80));
  });

  it('a review that appears live after the press, then closes before the page arrives, under a drawn work run, does not take the focus', () => {
    const held = many(25);
    render(<Harness first={okClosed(held, { next })} moreClosed={() => {}} />);
    // No live run: Finished starts open. Two presses of its toggle make the open state explicit, so a live run later cannot shut it.
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold')!);
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold')!);
    expect(drawnIds()).toHaveLength(20);
    more().focus();
    fireEvent.click(more());
    act(() => answerWith(okClosed(held, { next, more: 'reading' })));
    // The review of drawn run 97 is dispatched after the press, while the page is awaited ...
    act(() => openWith([liveReview(201, 97)]));
    expect(document.querySelector('.prc-fold-body')).not.toBeNull();
    // ... and closes before the page arrives: it nests under run 97, and the press did not add it.
    const page = Array.from({ length: 4 }, (_, i) => hit(75 - i, NOW - (31 + i) * HOUR));
    act(() => { openWith([]); answerWith(okClosed([hit(201, NOW - 2 * MIN, { kind: 'review', reviews: 97 }), ...held, ...page], { next: null })); });
    expect(screen.queryByRole('button', { name: 'Show 20 more' })).toBeNull();
    expect(drawnIds().indexOf(201)).toBe(drawnIds().indexOf(97) + 1);
    expect(document.activeElement).toBe(runLink(80));
  });

  it('characterization (green on main): a press that does not draw the last rows leaves the focus on Show more', () => {
    const held = many(45);
    render(<Harness first={okClosed(held, { next })} moreClosed={() => {}} />);
    more().focus();
    fireEvent.click(more());
    expect(drawnIds()).toHaveLength(40);
    expect(document.activeElement).toBe(more());
    expect(moreSaid()).toBe(moreShownWords(20));
  });
});

describe('Break: one request in flight, owned by the panel', () => {
  const rows = (claims: ClaimSummary[]) => programmeClaimsOf([answer(claims)], new Set([412]), NOW);
  const lapsed = (): ApiError => new ApiError(409, { ok: false, error: 'claim-terminal', state: 'lapsed' });

  interface Pending { resolve: (v: unknown) => void; reject: (e: unknown) => void }
  /** A `call` whose every request stays pending until the case answers it. */
  function pendingCall(): { call: ReturnType<typeof vi.fn<BreakClaim>>; pending: Pending[] } {
    const pending: Pending[] = [];
    const call = vi.fn<BreakClaim>(() => new Promise((resolve, reject) => { pending.push({ resolve, reject }); }));
    return { call, pending };
  }

  let setClaims: (c: ClaimSummary[]) => void = () => {};
  function Harness({ initial, call, onReload }: { initial: ClaimSummary[]; call: BreakClaim; onReload: () => void }): ReactNode {
    const [claims, set] = useState(initial);
    setClaims = set;
    return <ClaimsPanel claims={rows(claims)} sessionIds={new Set()} onReload={onReload} call={call} />;
  }
  // An open sheet hides the rest of the page from the accessibility tree, so the panel's own nodes are found by class.
  const status = (): HTMLElement => screen.getByTestId('programme-claims').querySelector<HTMLElement>('p.prc-said[role="status"]')!;
  const heading = (): HTMLElement => screen.getByTestId('programme-claims').querySelector<HTMLElement>('h2')!;
  const openSheet = (id: number): HTMLElement => {
    fireEvent.click(screen.getByRole('button', { name: `Break claim ${id}` }));
    return screen.getByRole('dialog', { name: `Break claim #${id}?` });
  };
  const breakAct = (sheet: HTMLElement): HTMLElement => within(sheet).getByRole('button', { name: 'Break' });
  const cancel = (sheet: HTMLElement): void => { fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' })); };
  const formOf = (sheet: HTMLElement): HTMLFormElement => sheet.querySelector<HTMLFormElement>('form[data-sheet="break"]')!;
  /** An outcome that arrived while another claim's sheet was open: the open sheet hides the panel from the accessibility tree, so
   *  words written into the status then would never be heard. They are held (the status is still empty), and said as a fresh
   *  child of the same status once that sheet closes and the panel is visible again. */
  async function expectHeldThenSaid(words: string): Promise<void> {
    const region = status();
    expect(region.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(region.textContent).toBe('');
    expect(region.firstChild).toBeNull();
    const order = watchOrder(region);
    cancel(screen.getByRole('dialog'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(region.closest('[aria-hidden="true"]')).toBeNull());
    await waitFor(() => expect(region.textContent).toBe(words));
    expect(status()).toBe(region);
    expect(region.firstElementChild).not.toBeNull();
    expect(region.firstElementChild!.textContent).toBe(words);
    // Words already in a region when it is exposed again are not announced: the node goes in after the page is un-hidden.
    expect(order).toEqual(['exposed', 'inserted']);
  }
  /** Records, as they happen, two events in the status region: the page being exposed to assistive technology (the first removal
   *  of an `aria-hidden` that leaves no hidden ancestor above the region) and each node put into the region, with whether the
   *  region was still hidden when it went in. */
  function watchOrder(region: HTMLElement): string[] {
    const log: string[] = [];
    const hidden = (): boolean => region.closest('[aria-hidden="true"]') !== null;
    let wasHidden = hidden();
    const removeAttribute = Element.prototype.removeAttribute;
    vi.spyOn(Element.prototype, 'removeAttribute').mockImplementation(function (this: Element, name: string): void {
      removeAttribute.call(this, name);
      if (name === 'aria-hidden' && wasHidden && !hidden()) { wasHidden = false; log.push('exposed'); }
    });
    for (const name of ['appendChild', 'insertBefore'] as const) {
      const real = Node.prototype[name] as (this: Node, ...args: unknown[]) => unknown;
      Object.defineProperty(region, name, {
        configurable: true,
        value(this: Node, ...args: unknown[]): unknown { log.push(hidden() ? 'inserted while hidden' : 'inserted'); return real.apply(this, args); },
      });
    }
    return log;
  }

  it('a second submit of the form while a break is in flight sends nothing', () => {
    const { call } = pendingCall();
    render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={() => {}} />);
    const form = formOf(openSheet(87));
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('characterization (green on main, the button disables): two clicks on Break send one request', () => {
    const { call } = pendingCall();
    render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={() => {}} />);
    const act1 = breakAct(openSheet(87));
    fireEvent.click(act1);
    fireEvent.click(act1);
    expect(call).toHaveBeenCalledTimes(1);
    expect(act1).toBeDisabled();
  });

  it('(a) Cancel while pending, then another claim opened: its sheet stays open and quiet when the first answers, and says the first broke', async () => {
    const { call, pending } = pendingCall();
    const onReload = vi.fn();
    render(<Harness initial={[claim({ id: 87 }), claim({ id: 88 })]} call={call} onReload={onReload} />);
    const first = openSheet(87);
    fireEvent.click(breakAct(first));
    expect(call).toHaveBeenCalledTimes(1);
    cancel(first);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const second = openSheet(88);
    // One break at a time, for any claim: the second sheet cannot send while the first is in flight; Cancel still works.
    expect(breakAct(second)).toBeDisabled();
    expect(within(second).getByRole('button', { name: 'Cancel' })).not.toBeDisabled();
    await act(async () => { pending[0]!.resolve({ ok: true, state: 'broken' }); });
    await settleTask();
    expect(screen.getByRole('dialog', { name: 'Break claim #88?' })).toBeTruthy();
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).toBeNull();
    expect(call).toHaveBeenCalledTimes(1);
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(heading());
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    // The request has settled: the other claim's Break works again.
    expect(breakAct(screen.getByRole('dialog'))).not.toBeDisabled();
    await expectHeldThenSaid(claimBrokenWords(87));
  });

  it('(b) the same, the first refused: the panel says the refusal with the claim\'s number, and the other sheet shows none', async () => {
    const { call, pending } = pendingCall();
    const onReload = vi.fn();
    render(<Harness initial={[claim({ id: 87 }), claim({ id: 88 })]} call={call} onReload={onReload} />);
    const first = openSheet(87);
    fireEvent.click(breakAct(first));
    cancel(first);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    openSheet(88);
    await act(async () => { pending[0]!.reject(lapsed()); });
    await settleTask();
    expect(screen.getByRole('dialog', { name: 'Break claim #88?' })).toBeTruthy();
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).toBeNull();
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(heading());
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    expect(breakAct(screen.getByRole('dialog'))).not.toBeDisabled();
    // The sentence is written out: a change to the refusal's format changes only the code, never the expectation.
    await expectHeldThenSaid('Break of claim #87: This claim had already lapsed, so there was nothing to break.');
  });

  it('(e) a held outcome that already ends in a full stop is joined with the sheet\'s own answer without a second one', async () => {
    const { call, pending } = pendingCall();
    render(<Harness initial={[claim({ id: 87 }), claim({ id: 88 })]} call={call} onReload={() => {}} />);
    const first = openSheet(87);
    fireEvent.click(breakAct(first));
    cancel(first);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    openSheet(88);
    // The first break's 2xx cannot be read: its sentence ends in a full stop and is held behind the open sheet.
    await act(async () => { pending[0]!.resolve('unreadable'); });
    await settleTask();
    expect(status().textContent).toBe('');
    fireEvent.click(breakAct(screen.getByRole('dialog')));
    await act(async () => { pending[1]!.resolve({ ok: true, state: 'broken' }); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(status().textContent).toBe('The break of claim #87 may have landed; the list is read again. Claim #88 broken'));
    expect(status().children).toHaveLength(1);
  });

  it('a sentence is said at once when nothing hides the status: the answer to a break whose sheet is gone, with no sheet open', async () => {
    const { call, pending } = pendingCall();
    render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={() => {}} />);
    const first = openSheet(87);
    fireEvent.click(breakAct(first));
    cancel(first);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(status().closest('[aria-hidden="true"]')).toBeNull());
    await act(async () => { pending[0]!.resolve({ ok: true, state: 'broken' }); });
    expect(status().textContent).toBe(claimBrokenWords(87));
  });

  it('the sheet\'s own success is said only after the page is exposed again, the same order as a held outcome', async () => {
    const { call, pending } = pendingCall();
    render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={() => {}} />);
    const sheet = openSheet(87);
    fireEvent.click(breakAct(sheet));
    const region = status();
    expect(region.closest('[aria-hidden="true"]')).not.toBeNull();
    const order = watchOrder(region);
    await act(async () => { pending[0]!.resolve({ ok: true, state: 'broken' }); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(region.textContent).toBe(claimBrokenWords(87)));
    expect(order).toEqual(['exposed', 'inserted']);
  });

  it('the watcher for an exposed status is disconnected when the panel unmounts', async () => {
    const { call, pending } = pendingCall();
    const watching: unknown[] = [];
    const stopped: unknown[] = [];
    // A page watcher that never fires, so the sentence stays pending while the panel goes.
    vi.stubGlobal('MutationObserver', class {
      constructor(_cb: unknown) {}
      observe(_target: unknown, options: { attributeFilter?: string[] }): void { if (options.attributeFilter?.includes('aria-hidden')) watching.push(this); }
      disconnect(): void { stopped.push(this); }
      takeRecords(): unknown[] { return []; }
    });
    const view = render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={() => {}} />);
    fireEvent.click(breakAct(openSheet(87)));
    await act(async () => { pending[0]!.resolve({ ok: true, state: 'broken' }); });
    expect(watching).toHaveLength(1);
    expect(stopped).not.toContain(watching[0]);
    view.unmount();
    expect(stopped).toContain(watching[0]);
  });

  it('(d) a held outcome and the open sheet\'s own answer are said together, in order, in one fresh node, and nothing is owed after', async () => {
    const { call, pending } = pendingCall();
    const onReload = vi.fn();
    render(<Harness initial={[claim({ id: 87 }), claim({ id: 88 })]} call={call} onReload={onReload} />);
    const first = openSheet(87);
    fireEvent.click(breakAct(first));
    cancel(first);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    openSheet(88);
    await act(async () => { pending[0]!.resolve({ ok: true, state: 'broken' }); });
    await settleTask();
    expect(status().textContent).toBe('');
    // The sheet that is open breaks its own claim: its answer says both, the held one first, as two sentences.
    fireEvent.click(breakAct(screen.getByRole('dialog')));
    expect(call).toHaveBeenCalledTimes(2);
    await act(async () => { pending[1]!.resolve({ ok: true, state: 'broken' }); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const together = saidTogether(claimBrokenWords(87), claimBrokenWords(88));
    expect(together).toBe('Claim #87 broken. Claim #88 broken');
    await waitFor(() => expect(status().textContent).toBe(together));
    expect(status().children).toHaveLength(1);
    const node = status().firstElementChild;
    await waitFor(() => expect(document.activeElement).toBe(heading()));
    // Nothing is held any more: another sheet opened and closed says nothing and puts no new node in the status.
    cancel(openSheet(87));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await settleTask();
    expect(status().textContent).toBe(together);
    expect(status().firstElementChild).toBe(node);
    expect(onReload).toHaveBeenCalledTimes(2);
  });

  it('(c) Cancel while pending, the same claim reopened: its Break is disabled and sends nothing, by button or by submit', async () => {
    const { call, pending } = pendingCall();
    render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={() => {}} />);
    const first = openSheet(87);
    fireEvent.click(breakAct(first));
    cancel(first);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const again = openSheet(87);
    expect(breakAct(again)).toBeDisabled();
    fireEvent.click(breakAct(again));
    fireEvent.submit(formOf(again));
    expect(call).toHaveBeenCalledTimes(1);
    // The request answers while this sheet is still open on its claim: today's arm, the sheet closes, the panel says it and
    // the focus goes to the heading.
    await act(async () => { pending[0]!.resolve({ ok: true, state: 'broken' }); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(status().textContent).toBe(claimBrokenWords(87)));
    await waitFor(() => expect(document.activeElement).toBe(heading()));
    await settleTask();
    expect(document.activeElement).toBe(heading());
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('an answer to a sheet still open on that claim is as before: success closes it and says it, a refusal stays in it', async () => {
    const { call, pending } = pendingCall();
    const onReload = vi.fn();
    render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={onReload} />);
    const sheet = openSheet(87);
    fireEvent.click(breakAct(sheet));
    expect(breakAct(sheet)).toBeDisabled();
    await act(async () => { pending[0]!.reject(lapsed()); });
    expect(within(sheet).getByRole('alert').textContent).toBe(BREAK_REFUSAL_TEXT.lapsed);
    expect(breakAct(sheet)).not.toBeDisabled();
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(status().textContent).toBe('');
    fireEvent.click(breakAct(sheet));
    await act(async () => { pending[1]!.resolve({ ok: true, state: 'broken' }); });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(status().textContent).toBe(claimBrokenWords(87)));
    expect(onReload).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(document.activeElement).toBe(heading()));
  });

  it('Cancel before the re-read removes the opener: the focus goes to the panel heading, never the page', async () => {
    const { call, pending } = pendingCall();
    const onReload = vi.fn();
    render(<Harness initial={[claim({ id: 87 })]} call={call} onReload={onReload} />);
    const opener = screen.getByRole('button', { name: 'Break claim 87' });
    opener.focus();
    const sheet = openSheet(87);
    fireEvent.click(breakAct(sheet));
    await act(async () => { pending[0]!.reject(lapsed()); });
    expect(within(sheet).getByRole('alert').textContent).toBe(BREAK_REFUSAL_TEXT.lapsed);
    expect(onReload).toHaveBeenCalledTimes(1);
    // The operator cancels before the re-read lands.
    cancel(sheet);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await settleTask();
    // The sheet's own give-back returns the focus to the opener (measured in jsdom; no explicit focus is needed).
    expect(document.activeElement).toBe(opener);
    // The re-read lands without the claim (it lapsed): the opener goes, holding the focus.
    act(() => setClaims([]));
    expect(screen.queryByRole('button', { name: 'Break claim 87' })).toBeNull();
    expect(document.activeElement).toBe(heading());
    await settleTask();
    expect(document.activeElement).toBe(heading());
  });

  it('an opener that goes while the focus is elsewhere moves nothing', async () => {
    render(<Harness initial={[claim({ id: 87 }), claim({ id: 88 })]} call={vi.fn()} onReload={() => {}} />);
    const other = screen.getByRole('button', { name: 'Break claim 88' });
    other.focus();
    act(() => setClaims([claim({ id: 88 })]));
    expect(screen.queryByRole('button', { name: 'Break claim 87' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Break claim 88' }));
  });

  it('an opener that does not hold the focus goes while the focus is on the page: the heading does not take it', () => {
    render(<Harness initial={[claim({ id: 87 }), claim({ id: 88 })]} call={vi.fn()} onReload={() => {}} />);
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    act(() => setClaims([claim({ id: 88 })]));
    expect(screen.queryByRole('button', { name: 'Break claim 87' })).toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect(document.activeElement).not.toBe(heading());
  });
});

describe('Copy: a failure is held for its duration and said again on every failure', () => {
  const SHA = 'abcdef0123456789abcdef0123456789abcdef01';
  const run = (): RunSummary => ({
    id: 13, program: 'prog-a', programTitle: 'Programme A', kind: 'work', reviews: null, wave: 13, waveOf: null, project: 'project-a',
    homeProject: 'project-a', branch: 'ws/w13', workspace: 'w13', state: 'working', claimedBy: 'prog-a-coord', sessionId: 'w13',
    handoffCommit: SHA, items: { done: 1, total: 3 }, reviewCap: { rounds: 1, cap: 3, askedAt: null, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null },
    openedAt: NOW - HOUR, dispatchedAt: NOW - 50 * MIN, closedAt: null, lastMoveAt: NOW - 4 * MIN, stuck: null,
  } as RunSummary);
  const region = (): HTMLElement => document.querySelector<HTMLElement>('li[data-run="13"] .prc-copied[role="status"]')!;
  const press = (): void => { fireEvent.click(screen.getByRole('button', { name: /^Copy .*13/ })); };
  /** Lets a settled clipboard promise and its continuation run. */
  const flush = (): Promise<void> => act(async () => { await Promise.resolve(); await Promise.resolve(); });
  const withClipboard = (clipboard: unknown): void => { vi.stubGlobal('navigator', { ...navigator, clipboard }); };
  const rejecting = (): ReturnType<typeof vi.fn> => vi.fn(async () => { throw new Error('denied'); });

  // Only the timers are faked, so the promises settle as they do in the browser.
  const withTimers = async (body: () => Promise<void>): Promise<void> => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try { await body(); } finally { vi.useRealTimers(); }
  };

  it('(a) a copy that took, then a refusal inside the first hold: the failure is still said after that hold would have ended', async () => {
    await withTimers(async () => {
      const writeText = vi.fn<(s: string) => Promise<void>>()
        .mockImplementationOnce(async () => {})
        .mockImplementationOnce(async () => { throw new Error('denied'); });
      withClipboard({ writeText });
      render(<RunsPanel {...panel({ open: [run()] })} />);
      press();
      await flush();
      expect(region().textContent).toBe(COPIED_WORD);
      act(() => { vi.advanceTimersByTime(SAID_HOLD_MS - 1_000); });
      press();
      await flush();
      expect(writeText).toHaveBeenCalledTimes(2);
      expect(region().textContent).toBe(COPY_FAILED);
      // The first press's hold would fire inside this advance: it must not empty the failure.
      act(() => { vi.advanceTimersByTime(SAID_HOLD_MS); });
      expect(region().textContent).toBe(COPY_FAILED);
      act(() => { vi.advanceTimersByTime(10 * SAID_HOLD_MS); });
      expect(region().textContent).toBe(COPY_FAILED);
    });
  });

  it('(b) two refusals in a row with no clipboard (a synchronous failure): the second is a new node in the same region', () => {
    withClipboard(undefined);
    render(<RunsPanel {...panel({ open: [run()] })} />);
    const live = region();
    press();
    const first = live.firstElementChild;
    expect(live.textContent).toBe(COPY_FAILED);
    expect(first).not.toBeNull();
    press();
    const second = live.firstElementChild;
    expect(live.textContent).toBe(COPY_FAILED);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    // The region itself stays the one mounted node.
    expect(region()).toBe(live);
  });

  it('(c) two refusals in a row by a rejected write (an asynchronous failure): the second is a new node in the same region', async () => {
    withClipboard({ writeText: rejecting() });
    render(<RunsPanel {...panel({ open: [run()] })} />);
    const live = region();
    press();
    await flush();
    const first = live.firstElementChild;
    expect(live.textContent).toBe(COPY_FAILED);
    expect(first).not.toBeNull();
    press();
    await flush();
    const second = live.firstElementChild;
    expect(live.textContent).toBe(COPY_FAILED);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(region()).toBe(live);
  });

  it('(d) characterization: Copied is emptied after SAID_HOLD_MS and the region has no child then, so it collapses', async () => {
    await withTimers(async () => {
      withClipboard({ writeText: vi.fn(async () => {}) });
      render(<RunsPanel {...panel({ open: [run()] })} />);
      // Nothing said yet: the region is mounted and empty.
      expect(region().childNodes).toHaveLength(0);
      press();
      await flush();
      expect(region().textContent).toBe(COPIED_WORD);
      act(() => { vi.advanceTimersByTime(SAID_HOLD_MS - 1); });
      expect(region().textContent).toBe(COPIED_WORD);
      act(() => { vi.advanceTimersByTime(1); });
      expect(region().textContent).toBe('');
      expect(region().childNodes).toHaveLength(0);
      expect(region().matches(':empty')).toBe(true);
    });
  });

  // Only the latest press's clipboard answer is said: an earlier press's answer, arriving late, does nothing.
  interface Deferred { resolve: () => void; reject: (e: unknown) => void }
  /** A clipboard whose every write stays pending until the case settles it, in the order the presses were made. */
  function manualClipboard(): { clipboard: { writeText: ReturnType<typeof vi.fn> }; writes: Deferred[] } {
    const writes: Deferred[] = [];
    const writeText = vi.fn(() => new Promise<void>((resolve, reject) => { writes.push({ resolve, reject }); }));
    return { clipboard: { writeText }, writes };
  }

  it('(e) an earlier press that is refused after a later one took: "Copied" stays, and its hold still ends it', async () => {
    await withTimers(async () => {
      const { clipboard, writes } = manualClipboard();
      withClipboard(clipboard);
      render(<RunsPanel {...panel({ open: [run()] })} />);
      press();
      press();
      expect(writes).toHaveLength(2);
      await act(async () => { writes[1]!.resolve(); });
      expect(region().textContent).toBe(COPIED_WORD);
      await act(async () => { writes[0]!.reject(new Error('denied')); });
      expect(region().textContent).toBe(COPIED_WORD);
      act(() => { vi.advanceTimersByTime(SAID_HOLD_MS); });
      expect(region().textContent).toBe('');
    });
  });

  it('(f) an earlier press that took after a later one was refused: the failure stays, with no hold started', async () => {
    await withTimers(async () => {
      const { clipboard, writes } = manualClipboard();
      withClipboard(clipboard);
      render(<RunsPanel {...panel({ open: [run()] })} />);
      press();
      press();
      await act(async () => { writes[1]!.reject(new Error('denied')); });
      expect(region().textContent).toBe(COPY_FAILED);
      await act(async () => { writes[0]!.resolve(); });
      expect(region().textContent).toBe(COPY_FAILED);
      act(() => { vi.advanceTimersByTime(10 * SAID_HOLD_MS); });
      expect(region().textContent).toBe(COPY_FAILED);
    });
  });

  it('(g) a write that takes after the panel is gone says nothing and starts no hold', async () => {
    await withTimers(async () => {
      const { clipboard, writes } = manualClipboard();
      withClipboard(clipboard);
      const view = render(<RunsPanel {...panel({ open: [run()] })} />);
      press();
      view.unmount();
      await act(async () => { writes[0]!.resolve(); });
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
