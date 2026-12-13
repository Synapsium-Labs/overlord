// The Runs panel's Finished fold under a PASSIVE reread (desktop polish Task 6e; the two edges were reported on the Finished fold
// after wave 235's paging). The REAL hook (`useProgrammeRuns`, so `useClosedWaves`' re-read on a moved key or a Refresh) is
// composed with the REAL panel (`RunsPanel`); only `find` is a controlled fake: every call is queued with its query and a
// deferred promise, and a case resolves or rejects each one inside `act(async …)`. No timer and no sleep decide any order.
// Placeholders only: programme `prog-a`, project `project-a`, session `lane-a`.
//
// EDGE A. With more than one page drawn (60 of 70 held: 50 rows with a next cursor, then 20 with none), a reread with no press
// (a live run leaves the live frame, or Refresh) replaces the held runs with the new first page alone, so the rows drawn past
// row 50 vanish, Show more reports `aria-busy`, and only then does the auto-load read the next page and bring them back.
// Expected (the fix): the rows already drawn stay drawn through the first page's answer, until the refill resolves; the final
// rows are what the new read measured; the status region says nothing and Show more is never busy.
// EDGE A'. A genuine shrink still drops rows: the read PROVES the rest are gone, so nothing obsolete is kept.
// EDGE A''. The refill page rejects: the rows already drawn stay drawn (they were not proven gone), the failed line shows with
// Try again, nothing is announced, and Try again reads the refill again.
// EDGE B. A shrinking reread that removes a focused Show more drops the focus on the page. Expected (the fix): the run link of
// the LAST drawn Finished row takes it; a reread that FAILS puts it on the failed line's Try again; focus on any other control
// (or on nothing) is never moved.
//
// MEASURED ON THE UNCHANGED BASE (4e55247441), `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx`;
// each edge runs once per trigger (a run leaves the live frame, Refresh); RED means the case fails there, GREEN that it passes:
//   A    keeps the drawn rows through the reread ........ RED, both triggers: "the drawn rows never fall below the 60 the
//        operator drew: expected 50 to be greater than or equal to 60", the rows past the first page are gone, Show more reads
//        aria-busy "true" ("expected 'true' not to be 'true'"), and the page's lowest count stays 50. The final rows (after
//        the refill) and the silent status already hold: only the drop and the busy flag are red.
//   A'   a first page that proves the end drops to exactly what it measured ........ GREEN, both triggers
//   A'   a refill that proves the end leaves exactly what was measured ............ GREEN, both triggers
//   A''  a refill that fails keeps the drawn rows, shows Try again, which re-reads . RED, both triggers: "the rows drawn were
//        not proven gone: they stay: expected 50 to be greater than or equal to 60"; and the same drop while Try again's retried
//        page is still being read: "the rows drawn stay while Try again re-reads: expected 50 to be greater than or equal to
//        60" (the failed line, the silent status and Try again's re-read already hold)
//   A    no steal: a focused Show more that stays on the page keeps the focus at the first page's answer and at the
//        refill's ................................................................. GREEN, both triggers
//   B    Show more removed by a shrink hands the focus to the last drawn row's link . RED, both triggers: "not the page:
//        expected <body> not to be <body>"
//   B    a reread that fails hands the focus to Try again ............................ RED, both triggers: the same line
//   B    no steal: focus on the fold toggle, a control outside, or nothing is kept .. GREEN, both triggers (3 cases each)
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { RunFindQuery, RunHit, RunSummary } from '../../shared/api';
import { useProgrammeRuns, type ProgrammeRunsView } from '../src/ledgers/ProgrammeRuns';
import { RunsPanel } from '../src/ledgers/RunsPanel';
import { CLOSED_FAILED, READING_MORE } from '../src/ledgers/runsClaimsWords';
import type { FindReader } from '../src/screens/useRunList';
import type { ProgrammesReader } from '../src/screens/usePrograms';

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;

afterEach(() => { cleanup(); for (const o of observers.splice(0)) o.disconnect(); });

// ---------------------------------------------------------------- fixtures

const live = (id: number): RunSummary => ({
  id, program: 'prog-a', programTitle: 'Programme A', kind: 'work', reviews: null, wave: id, waveOf: null, project: 'project-a',
  homeProject: 'project-a', branch: `ws/w${id}`, workspace: `w${id}`, state: 'working', claimedBy: 'lane-a-coord', sessionId: `w${id}`,
  handoffCommit: null, items: { done: 1, total: 3 }, reviewCap: { rounds: 1, cap: 3, askedAt: null, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null },
  openedAt: NOW - HOUR, dispatchedAt: NOW - 50 * MIN, closedAt: null, lastMoveAt: NOW - 4 * MIN, stuck: null,
} as RunSummary);

/** A run closed later has the larger id, so ids descending are `closedAt` descending: the table's order is the page's order. */
const closedAtOf = (id: number): number => NOW - (1000 - id) * MIN;
const hit = (id: number): RunHit => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: id, waveOf: null, kind: 'work', reviews: null, state: 'done',
  project: 'project-a', workspace: `w${id}`, branch: `ws/w${id}`, claimedBy: 'lane-a-coord', openedAt: closedAtOf(id) - HOUR,
  closedAt: closedAtOf(id), runTitle: null, closedBy: 'coordinator', closeDetail: null,
});
type Cursor = { beforeAt: number; beforeId: number };
const cursorAt = (id: number): Cursor => ({ beforeAt: closedAtOf(id), beforeId: id });
/** Ids `from` down to `to`, both included. */
const range = (from: number, to: number): number[] => Array.from({ length: from - to + 1 }, (_, i) => from - i);

/** What the first read measured: 70 closed runs, ids 200 down to 131. */
const OLD = range(200, 131);

// ---------------------------------------------------------------- the controlled `find`

interface FindCall {
  readonly q: RunFindQuery;
  /** A next-page read (it names a cursor), as against a first-page read. */
  readonly nextPage: boolean;
  resolve: (a: unknown) => void;
  reject: (e: unknown) => void;
}
function fakeFind() {
  const calls: FindCall[] = [];
  let taken = 0;
  const read = ((q: RunFindQuery) => new Promise((resolve, reject) => {
    calls.push({ q, nextPage: q.beforeAt !== undefined, resolve, reject });
  })) as unknown as FindReader;
  return {
    read,
    /** The calls made and not yet taken by the case. */
    pending: (): number => calls.length - taken,
    /** The oldest call not yet taken. */
    take(): FindCall {
      const c = calls[taken];
      if (c === undefined) throw new Error('no find call is pending');
      taken += 1;
      return c;
    },
  };
}
type Fake = ReturnType<typeof fakeFind>;

const answerOk = (c: FindCall, ids: readonly number[], next: Cursor | null): Promise<void> =>
  act(async () => { c.resolve({ ok: true, exact: null, runs: ids.map(hit), reviewsOf: [], next }); });
const answerFail = (c: FindCall): Promise<void> => act(async () => { c.reject(new TypeError('offline')); });

// ---------------------------------------------------------------- the harness: the real hook and the real panel

const programmes: ProgrammesReader = () => new Promise(() => {});
const NO_LIVE: readonly RunSummary[] = [];
const TICKETS = { byRun: new Map(), why: 'none' } as const;
const epicHref = (k: string): string => `/programmes/prog-a/epics/${k}`;
const readSignals = (): Promise<never> => new Promise<never>(() => {});
let latest: ProgrammeRunsView | null = null;

function Harness({ liveRuns, find }: { liveRuns: readonly RunSummary[]; find: FindReader }): ReactNode {
  const v = useProgrammeRuns('prog-a', liveRuns, { programmes, find });
  latest = v;
  return (
    <>
      <button type="button" className="outside">Outside the panel</button>
      <RunsPanel open={v.open} closed={v.closed} retryClosed={v.retryClosed} moreClosed={v.moreClosed} sessions={[]} fleetFrameSeen
        runsHeard quietMs={null} tickets={TICKETS} epicHref={epicHref} epoch={0} onReload={v.reload} readSignals={readSignals} />
    </>
  );
}

/** The two ways a reread comes with no press. `top` is what the new first page holds above the old rows: the run that left the
 *  live frame is closed by then, and a Refresh finds the same runs. */
interface Trigger { readonly name: string; readonly live: readonly RunSummary[]; readonly top: readonly number[] }
const TRIGGERS: readonly Trigger[] = [
  { name: 'a run leaves the live frame', live: [live(300)], top: [300] },
  { name: 'Refresh', live: NO_LIVE, top: [] },
];

interface Started { readonly find: Fake; readonly trigger: Trigger; reread: () => Promise<void> }

/** Renders the hook and the panel, answers the first page, and opens the fold (a live run folds it; with none it starts open). */
async function start(trigger: Trigger, firstIds: readonly number[], firstNext: Cursor | null): Promise<Started> {
  const find = fakeFind();
  const view = render(<Harness liveRuns={trigger.live} find={find.read} />);
  expect(find.pending()).toBe(1);
  const first = find.take();
  expect(first.nextPage).toBe(false);
  await answerOk(first, firstIds, firstNext);
  if (trigger.live.length > 0) fireEvent.click(document.querySelector('.prc-fold')!);
  const reread = async (): Promise<void> => {
    if (trigger.live.length > 0) await act(async () => { view.rerender(<Harness liveRuns={NO_LIVE} find={find.read} />); });
    else await act(async () => { latest!.reload(); });
  };
  return { find, trigger, reread };
}

// ---------------------------------------------------------------- what a case reads off the page

const more = (): HTMLElement => screen.getByRole('button', { name: 'Show 20 more' });
const moreButton = (): HTMLElement | null => document.querySelector<HTMLElement>('.prc-fold-body .prc-more');
const moreSaid = (): string => document.querySelector('.prc-more-said')!.textContent ?? '';
const rowsOf = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.prc-fold-body ul.prc-rows > li.prc-row')];
const drawnIds = (): number[] => rowsOf().map((li) => Number(li.dataset.run));
const observers: MutationObserver[] = [];

/** The texts the one polite status was given, one per node put in it, from the moment this is called. */
function sayings(): string[] {
  const said: string[] = [];
  const watch = new MutationObserver((records) => { for (const r of records) for (const n of r.addedNodes) said.push(n.textContent ?? ''); });
  watch.observe(document.querySelector('.prc-more-said')!, { childList: true });
  observers.push(watch);
  return said;
}
/** The fewest Finished rows any DOM change left on the page from the moment this is called. */
function watchDrawn(): { lowest: () => number } {
  let lowest = drawnIds().length;
  const watch = new MutationObserver(() => { lowest = Math.min(lowest, drawnIds().length); });
  watch.observe(document.body, { childList: true, subtree: true });
  observers.push(watch);
  return { lowest: () => lowest };
}

/** Draws 60 of the 70 held: 20 at first, Show more twice, the second reaching the end of page one, so the next page is read. */
async function drawSixty(s: Started): Promise<void> {
  expect(drawnIds()).toEqual(OLD.slice(0, 20));
  fireEvent.click(more());
  fireEvent.click(more());
  expect(s.find.pending(), 'the second press reaches the end of page one: the next page is read').toBe(1);
  const second = s.find.take();
  expect(second.nextPage).toBe(true);
  await answerOk(second, OLD.slice(50), null);
  expect(drawnIds()).toEqual(OLD.slice(0, 60));
}
const startSixty = async (trigger: Trigger): Promise<Started> => {
  const s = await start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!));
  await drawSixty(s);
  return s;
};

/** The reread's own first page: the new top rows, then the old rows, `n` in all. */
const rereadIds = (t: Trigger, n: number): number[] => [...t.top, ...OLD].slice(0, n);

// ---------------------------------------------------------------- the cases

describe.each(TRIGGERS)('Finished reread: $name', (trigger) => {
  describe('edge A: the rows drawn stay drawn through a passive reread', () => {
    it('no row that was drawn disappears between the first page and its refill; nothing is announced, Show more is never busy', async () => {
      const s = await startSixty(trigger);
      const before = drawnIds();
      const said = sayings();
      const low = watchDrawn();
      const full = [...trigger.top, ...OLD];
      const page1 = full.slice(0, 50);

      await s.reread();
      expect(s.find.pending()).toBe(1);
      const reread = s.find.take();
      expect(reread.nextPage, 'the reread reads the first page again').toBe(false);
      await answerOk(reread, page1, cursorAt(page1[49]!));

      // The intermediate answer: the new first page is held, the refill is not read yet. Soft, so every red line is measured.
      expect.soft(drawnIds().length, 'the drawn rows never fall below the 60 the operator drew').toBeGreaterThanOrEqual(60);
      expect.soft(drawnIds(), 'no row that was drawn disappears (the run on top pushes one out at most)')
        .toEqual(expect.arrayContaining(before.slice(0, 60 - trigger.top.length)));
      expect.soft(moreButton()?.getAttribute('aria-busy'), 'Show more is not busy: no press waits').not.toBe('true');
      expect.soft(said, 'nothing is announced').toEqual([]);
      expect.soft(moreSaid(), 'the status does not say a page is being read').not.toBe(READING_MORE);

      expect(s.find.pending(), 'the refill is read, from the new page\'s own cursor').toBe(1);
      const refill = s.find.take();
      expect(refill.nextPage).toBe(true);
      expect(refill.q.beforeId).toBe(page1[49]);
      await answerOk(refill, full.slice(50), null);

      // The final answer: what the new read measured, at least the 60 drawn.
      const after = drawnIds();
      expect(after.length).toBeGreaterThanOrEqual(60);
      expect(after, 'the final rows are the new read\'s, in its order').toEqual(full.slice(0, after.length));
      expect(said, 'nothing was announced through the reread and the refill').toEqual([]);
      expect(moreSaid()).not.toBe(READING_MORE);
      expect(moreButton()?.getAttribute('aria-busy')).not.toBe('true');
      expect(low.lowest(), 'no change of the page left fewer than 60 rows').toBeGreaterThanOrEqual(60);
    });
  });

  describe('edge A: a focused Show more that stays is not moved', () => {
    // GREEN on the base, and it must stay green: more rows remain, so the same button is on the page through the whole reread.
    it('focus on Show more is still on it at the first page\'s answer and at the refill\'s', async () => {
      const s = await startSixty(trigger);
      const button = more();
      button.focus();
      expect(document.activeElement).toBe(button);
      const full = [...trigger.top, ...OLD];
      const page1 = full.slice(0, 50);

      await s.reread();
      await answerOk(s.find.take(), page1, cursorAt(page1[49]!));
      expect(moreButton(), 'Show more is on the page at the intermediate answer').toBe(button);
      expect(document.activeElement, 'at the intermediate answer').toBe(button);

      await answerOk(s.find.take(), full.slice(50), null);
      expect(moreButton(), 'Show more is on the page at the final answer').toBe(button);
      expect(document.activeElement, 'at the final answer').toBe(button);
    });
  });

  describe('edge A\': a genuine shrink still drops rows', () => {
    // GREEN on the base: the read proves the rest are gone, and these guard the fix from keeping rows it must not.
    it('a first page that answers the end with fewer rows than were drawn leaves exactly the rows it measured, at once', async () => {
      const s = await startSixty(trigger);
      const said = sayings();
      const measured = rereadIds(trigger, 45);
      await s.reread();
      await answerOk(s.find.take(), measured, null);
      expect(drawnIds()).toEqual(measured);
      expect(s.find.pending(), 'nothing more is read').toBe(0);
      expect(moreButton(), 'nothing is left to show').toBeNull();
      expect(said).toEqual([]);
    });

    it('a refill that answers the end with fewer rows than before leaves exactly the rows measured; a run the read never returned is not drawn', async () => {
      const s = await startSixty(trigger);
      const said = sayings();
      const full = [...trigger.top, ...OLD];
      const page1 = full.slice(0, 50);
      const measured = full.slice(0, 55);
      await s.reread();
      await answerOk(s.find.take(), page1, cursorAt(page1[49]!));
      const refill = s.find.take();
      expect(refill.nextPage).toBe(true);
      await answerOk(refill, full.slice(50, 55), null);
      expect(drawnIds(), '50 + 5 = 55 measured, fewer than the 60 drawn').toEqual(measured);
      for (const id of full.slice(55)) expect(document.querySelector(`.prc-fold-body li[data-run="${id}"]`), `run ${id} was never returned`).toBeNull();
      expect(moreButton()).toBeNull();
      expect(said).toEqual([]);
    });
  });

  describe('edge A\'\': the refill page fails', () => {
    it('the rows drawn stay drawn, the failed line shows with Try again and says nothing aloud, and Try again reads the refill again', async () => {
      const s = await startSixty(trigger);
      const before = drawnIds();
      const said = sayings();
      const full = [...trigger.top, ...OLD];
      const page1 = full.slice(0, 50);

      await s.reread();
      await answerOk(s.find.take(), page1, cursorAt(page1[49]!));
      expect(s.find.pending()).toBe(1);
      const refill = s.find.take();
      expect(refill.nextPage).toBe(true);
      await answerFail(refill);

      expect.soft(drawnIds().length, 'the rows drawn were not proven gone: they stay').toBeGreaterThanOrEqual(60);
      expect.soft(drawnIds()).toEqual(expect.arrayContaining(before.slice(0, 60 - trigger.top.length)));
      const failed = document.querySelector('.prc-fold-body .prc-failed');
      expect.soft(failed?.textContent, 'the existing failed line').toContain(CLOSED_FAILED);
      expect.soft(document.querySelector('.prc-fold-body .prc-retry'), 'with its Try again').not.toBeNull();
      expect.soft(said, 'nothing is announced').toEqual([]);
      expect.soft(moreSaid()).not.toBe(READING_MORE);

      const retry = document.querySelector<HTMLElement>('.prc-fold-body .prc-retry');
      expect(retry, 'Try again is on the page').not.toBeNull();
      fireEvent.click(retry!);
      expect(s.find.pending(), 'Try again reads the refill page again').toBe(1);
      const again = s.find.take();
      expect(again.nextPage).toBe(true);
      expect(again.q.beforeId).toBe(page1[49]);
      // While the retried page is still being read the drawn rows hold, as they did through the failure.
      expect.soft(drawnIds().length, 'the rows drawn stay while Try again re-reads').toBeGreaterThanOrEqual(60);
      expect.soft(drawnIds()).toEqual(expect.arrayContaining(before.slice(0, 60 - trigger.top.length)));
      await answerOk(again, full.slice(50), null);

      const after = drawnIds();
      expect(after.length).toBeGreaterThanOrEqual(60);
      expect(after, 'the final rows are the measured ones').toEqual(full.slice(0, after.length));
      expect(document.querySelector('.prc-fold-body .prc-failed')).toBeNull();
      expect(said).toEqual([]);
    });
  });

  describe('edge B: the focus when a shrinking reread removes a focused Show more', () => {
    /** 25 held with no next page, 20 drawn: Show more shows. The reread answers 20 rows with no next page, so it leaves. */
    const startShort = (): Promise<Started> => start(trigger, range(200, 176), null);
    const shrink = async (s: Started): Promise<number[]> => {
      const measured = rereadIds(trigger, 20);
      await s.reread();
      await answerOk(s.find.take(), measured, null);
      return measured;
    };

    it('the run link of the last drawn Finished row takes the focus, never the page', async () => {
      const s = await startShort();
      expect(drawnIds()).toEqual(range(200, 181));
      const button = more();
      button.focus();
      expect(document.activeElement).toBe(button);
      const measured = await shrink(s);
      expect(drawnIds()).toEqual(measured);
      expect(moreButton(), 'Show more left the page').toBeNull();
      expect(document.activeElement, 'not the page').not.toBe(document.body);
      const last = rowsOf().at(-1)!.querySelector<HTMLElement>('.prc-run-link')!;
      expect(last.getAttribute('aria-label')).toBe(`Open run ${measured.at(-1)}`);
      expect(document.activeElement).toBe(last);
    });

    // GREEN on the base, and it must stay green: a focus that is somewhere else is never taken.
    it.each([
      ['the fold toggle', () => document.querySelector<HTMLElement>('.prc-fold')!],
      ['a control outside the panel', () => document.querySelector<HTMLElement>('.outside')!],
    ])('no steal: focus on %s is unchanged by the shrink', async (_name, pick) => {
      const s = await startShort();
      const elsewhere = pick();
      elsewhere.focus();
      expect(document.activeElement).toBe(elsewhere);
      await shrink(s);
      expect(moreButton(), 'Show more left the page').toBeNull();
      expect(document.activeElement).toBe(elsewhere);
    });

    it('no steal: with nothing focused the shrink leaves the focus on the page', async () => {
      const s = await startShort();
      (document.activeElement as HTMLElement | null)?.blur();
      expect(document.activeElement).toBe(document.body);
      await shrink(s);
      expect(moreButton(), 'Show more left the page').toBeNull();
      expect(document.activeElement).toBe(document.body);
    });

    it('a reread that fails while Show more is focused: Try again on the failed line takes the focus, never the page', async () => {
      const s = await startShort();
      const button = more();
      button.focus();
      expect(document.activeElement).toBe(button);
      await s.reread();
      await answerFail(s.find.take());
      expect(document.querySelector('.prc-fold-body .prc-failed')?.textContent, 'the whole fold body is the failed line').toContain(CLOSED_FAILED);
      expect(moreButton()).toBeNull();
      expect(document.activeElement, 'not the page').not.toBe(document.body);
      const retry = document.querySelector<HTMLElement>('.prc-fold-body .prc-retry');
      expect(retry).not.toBeNull();
      expect(document.activeElement).toBe(retry);
    });
  });
});
