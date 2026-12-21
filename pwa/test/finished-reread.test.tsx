// The Runs panel's Finished fold under a PASSIVE reread (desktop polish Task 6e; the two edges were reported on the Finished fold
// after wave 235's paging). The REAL hook (`useProgrammeRuns`, so `useClosedWaves`' re-read on a moved key or a Refresh) is
// composed with the REAL panel (`RunsPanel`); only `find` is a controlled fake: every call is queued with its query and a
// deferred promise, and a case resolves or rejects each one inside `act(async …)`. No timer and no sleep decide any order.
// Placeholders only: programme `prog-a`, project `project-a`, session `lane-a`.
//
// EDGE A. With more than one page drawn (60 of 70 held: 50 rows with a next cursor, then 20 with none), a reread with no press
// (a live run leaves the live frame, or Refresh) replaces the held runs with the new first page alone, so the rows drawn past
// row 50 vanish, Show more reports `aria-busy`, and only then does the auto-load read the next page and bring them back.
// Expected (the fix): the rows already drawn stay drawn through the first page's answer, until the next page's read resolves
// them; the final rows are what the new read measured; the status region says nothing. Show more is busy while the base's own
// page read is out, as on the base (fix round 3; fix rounds 0 to 2 asserted it never busy).
// EDGE A'. A genuine shrink still drops rows: the read PROVES the rest are gone, so nothing obsolete is kept.
// EDGE A''. The next page's read rejects: the rows already drawn stay drawn (they were not proven gone), the failed line shows
// with Try again, nothing is announced, and Try again reads that page again.
// EDGE B. A shrinking reread that removes a focused Show more drops the focus on the page. Expected (the fix): the run link of
// the LAST drawn Finished row takes it; a reread that FAILS puts it on the failed line's Try again; focus on any other control
// (or on nothing) is never moved.
//
// MEASURED ON THE UNCHANGED BASE (4e55247441), `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx`;
// each edge runs once per trigger (a run leaves the live frame, Refresh); RED means the case fails there, GREEN that it passes:
//   A    keeps the drawn rows through the reread ........ RED, both triggers: "the drawn rows never fall below the 60 the
//        operator drew: expected 50 to be greater than or equal to 60", the rows past the first page are gone, the carried
//        count is 0, and the page's lowest count stays 50. The final rows (after the next page) and the silent status already
//        hold. Show more reads aria-busy "true" there, which fix round 3 asserts too (review 5899 K2: a press is taken on the
//        measured rows, as on the base); fix rounds 0 to 2 asserted it not busy, so the base was red on it then.
//   A'   a first page that proves the end drops to exactly what it measured ........ GREEN, both triggers
//   A'   a next page that proves the end leaves exactly what was measured .......... RED, both triggers, since fix round 1 added
//        its first-moment assertion ("at the first page's answer the 60 drawn stay": the base drops to 50); its end-of-pages
//        assertions hold on the base (review 5896 F5)
//   A''  a next page that fails keeps the drawn rows, shows Try again (re-reads) .. RED, both triggers: "the rows drawn were
//        not proven gone: they stay: expected 50 to be greater than or equal to 60"; and the same drop while Try again's retried
//        page is still being read: "the rows drawn stay while Try again re-reads: expected 50 to be greater than or equal to
//        60" (the failed line, the silent status and Try again's re-read already hold)
//   A    no steal: a focused Show more that stays on the page keeps the focus at the first page's answer and at the
//        next page's ............................................................. GREEN, both triggers
//   B    Show more removed by a shrink hands the focus to the last drawn row's link . RED, both triggers: "not the page:
//        expected <body> not to be <body>"
//   B    a reread that fails hands the focus to Try again ............................ RED, both triggers: the same line
//   B    no steal: focus on the fold toggle, a control outside, or nothing is kept .. GREEN, both triggers (3 cases each)
//
// FIX ROUND 1 (review 5886). The hook makes NO page read of its own: the carry reads nothing (its runs are exposed to every
// reader of the closed runs, review 5896 F3), and the panel's auto-load compares the drawn rows with the MEASURED rows, so every next-page read is one the base made (R1 to R4 count the real
// `find` calls and their cursors; R3 has no panel mounted). R5 asserts both moments of a shrink through a page read. The
// carry's stop term, its "a run left out of a first page of the same length" term, the settle path's focus hand-offs and the
// layout effect's each have a case that goes red when that one guard is deleted (F3, F8, F4, the early branch, edge B). F2's cases
// show the removed in-flight guard was not needed: a superseded page changes nothing, and two callers never read twice.
//
// FIX ROUND 2 (review 5896). A count proves no run: the carry keeps each run until a page returns it or a page answers the end.
// R4, R6 and the press case answer every read as the real `find` does (`answerAsFind`: at most 50 runs, a cursor only when more
// remain) and watch the previously drawn ids, not a count. Their cursor sequences are the base's, measured by running these same
// cases on the base's product files: R4 reads from the 50th, 100th and 150th run when a run leaves the live frame and from the
// 50th and 100th on Refresh; R6 and the press case from the 50th and 100th. The reviewed tip's count rule makes 4 cases red, R4's
// on run 51 leaving at the third page and the press case's on 20 drawn rows leaving.
//
// FIX ROUND 3 (review 5899). F1: a press in the reread window read the superseded chain's cursor under the new reread (101, then
// the new chain's 152, and 102 when the page reads are answered first), and when that read answered the end after the first
// page and before the new chain's page it released the carry: 31 drawn runs left; the base reads the same and drops rows too. A page is now read only from the
// current reread's own chain (152, then 102, both after the first page lands). The control case shows a page read made before
// the reread is superseded and releases nothing. K2: a press is taken or refused on the measured rows, as the base does, so two
// presses on a carried Refresh wait on the page and no third page is read (base and fix: one read, from 201; the reviewed tip:
// 201 and 151, and it said "20 more finished runs shown"); the failed-page case is the same rule after a failed page; and round
// 2's press case now waits as on the base. F4: a focus moved to another control after the commit that folds the list and before
// the press's passive settle stays there (synthetic, outside `act`; the base has no hand-off; human timing is unmeasured).
//
// FIX ROUND 4 (review 5900). F1: a press that drew carried rows and then settled early (its page failed, or the fold closed while it
// waited) kept its count, so the next page was read one press before the base read it. The panel now keeps the base's press count
// for every paging decision and keeps the rows on screen apart from it. The two traced cases record, per action, the reads and
// Show more's busy flag, which equal the base's (measured by running them on the base's product files), and the rows and status,
// which differ by the carried rows kept; the reviewed tip read the next page at press 4, the base and the fix at press 5. F2: each
// focus guard that a one-edit mutant could delete with no case going red now has one (nothing focused on either path, a focus moved
// on the fallback path, a suspending boundary that hides and shows Show more again), and a page of another programme lands on
// nothing. The cut-back cases pin the carry kept through a failed page in both its forms and Show more gone once every exposed row
// is on screen.
//
// FIX ROUND 5 (review 5971; tests and the task note only, no product change). F3: S11 and S12, the reviewer's schedules where the
// rows a cut-back kept stand far above the press count, assert the reads equal the base's at every action (measured by running
// them on the base's product files, where they go red only on the rows: 150 drawn rows leave at the first page) and that no drawn
// row leaves the page. They do not assert what a press draws or says while the kept rows stand (review 5971 F4, a known limit).
// F2: the cases that run longer than about 2 s under load carry an explicit 60 s limit, since vitest's 5 s default timed them out.
//
// TASK 6s (review 5978 F8; the operator's ruling on item 1156, calls 5878 and 5533). A reread whose first page FAILS (rejected, or
// answered without a `runs` array) keeps the runs held, the carry included: the hook marks the read `reread: 'failed'`, the panel
// draws every row it drew, one failed line follows them (`CLOSED_REREAD_FAILED`, its Try again re-reads the first page), Show more
// waits, and no page is read from the superseded cursor. Press-by-press parity is the reads, the presses taken and Show more's busy
// flag; a press that waited is settled by the reread-failed arm. With no run to keep, the failure is the failed line as before (Z1).
// Each case below ran RED on the base (47b4b5154f): the read was `failed`, so no row was drawn and no `CLOSED_REREAD_FAILED` said
// (Z1 GREEN there, and C1, which pins what the base already does: its proof is the mutation M4); the line of each red is in the
// task note. T1's reads were measured on the base by running its schedule there.
// FIX ROUND 1 (review 6143, call 5920) adds one case for each condition of the reread-failed rule that no case pinned: NC1 (the arm
// cuts nothing back), CF1 (the arm leaves a closed fold to the cut-back) and PG1 (another programme's answer is not kept). Each is
// proved by a mutant of its own, recorded in the task note.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Suspense, use, useState, type ReactNode } from 'react';
import type { RunFindQuery, RunHit, RunSummary } from '../../shared/api';
import { CLOSED_PAGE, HeadResumeSheet, useProgrammeRuns, type ProgrammeRunsView } from '../src/ledgers/ProgrammeRuns';
import { RunsPanel } from '../src/ledgers/RunsPanel';
import { CLOSED_FAILED, CLOSED_REREAD_FAILED, READING_MORE, finishedHeading, moreShownWords } from '../src/ledgers/runsClaimsWords';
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
    /** The cursor (`beforeId`) of every next-page read made so far, taken or not: the read budget of a case. */
    nextReads: (): (number | undefined)[] => calls.filter((c) => c.nextPage).map((c) => c.q.beforeId),
    /** The oldest call not yet taken. */
    take(): FindCall {
      const c = calls[taken];
      if (c === undefined) throw new Error('no find call is pending');
      taken += 1;
      return c;
    },
    /** Every call not yet taken, oldest first, so a case can answer them in an order of its own. */
    takeAll(): FindCall[] {
      const all = calls.slice(taken);
      taken = calls.length;
      return all;
    },
  };
}
type Fake = ReturnType<typeof fakeFind>;

const answerOk = (c: FindCall, ids: readonly number[], next: Cursor | null): Promise<void> =>
  act(async () => { c.resolve({ ok: true, exact: null, runs: ids.map(hit), reviewsOf: [], next }); });
const answerFail = (c: FindCall): Promise<void> => act(async () => { c.reject(new TypeError('offline')); });
/** Answers a read as the real `find` does (`runFind` in `server/src/coord/runFind.ts`): at most a page of runs after the read's
 *  cursor, and a next cursor only when more runs remain past them (it reads one more than its limit to know). */
async function answerAsFind(c: FindCall, all: readonly number[]): Promise<void> {
  expect(c.q.limit).toBe(CLOSED_PAGE);
  const at = c.q.beforeId === undefined ? -1 : all.indexOf(c.q.beforeId);
  if (c.q.beforeId !== undefined) expect(at, `the cursor ${c.q.beforeId} names a run this find holds`).toBeGreaterThanOrEqual(0);
  const from = at + 1;
  const ids = all.slice(from, from + CLOSED_PAGE);
  await answerOk(c, ids, from + CLOSED_PAGE < all.length ? cursorAt(ids.at(-1)!) : null);
}

// ---------------------------------------------------------------- the harness: the real hook and the real panel

const programmes: ProgrammesReader = () => new Promise(() => {});
const NO_LIVE: readonly RunSummary[] = [];
const TICKETS = { byRun: new Map(), why: 'none' } as const;
const epicHref = (k: string): string => `/programmes/prog-a/epics/${k}`;
const readSignals = (): Promise<never> => new Promise<never>(() => {});
let latest: ProgrammeRunsView | null = null;

function Harness({ liveRuns, find, slug = 'prog-a' }: { liveRuns: readonly RunSummary[]; find: FindReader; slug?: string }): ReactNode {
  const v = useProgrammeRuns(slug, liveRuns, { programmes, find });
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

interface Started { readonly find: Fake; readonly trigger: Trigger; reread: () => Promise<void>; view: ReturnType<typeof render> }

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
  return { find, trigger, reread, view };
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

/** Every id of the Finished rows that is absent at some DOM change from the moment this is called, of the ids given. */
function watchPresent(ids: readonly number[]): { missing: () => number[] } {
  const gone = new Set<number>();
  const watch = new MutationObserver(() => {
    const here = new Set(drawnIds());
    for (const id of ids) if (!here.has(id)) gone.add(id);
  });
  watch.observe(document.body, { childList: true, subtree: true });
  observers.push(watch);
  return { missing: () => [...gone] };
}
/** Runs `update` outside `act`, as a fleet frame or a read's answer arrives, so React renders it through its scheduler and runs the
 *  passive effects in a later task than the commit; then waits for `settled` to hold. */
async function outsideAct(update: () => void, settled: () => void): Promise<void> {
  const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const was = actEnv.IS_REACT_ACT_ENVIRONMENT;
  actEnv.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    update();
    await waitFor(settled);
  } finally {
    actEnv.IS_REACT_ACT_ENVIRONMENT = was;
  }
}
/** How many runs at the end of the hook's exposed runs are carried, not measured (0 when the hook says nothing of it). */
const carriedOf = (v: ProgrammeRunsView): number => (v.closed.kind === 'ok' ? (v.closed as { carried?: number }).carried ?? 0 : 0);
const exposedIds = (v: ProgrammeRunsView): number[] => (v.closed.kind === 'ok' ? v.closed.runs.map((r) => r.id) : []);
const foldToggle = (): HTMLElement => document.querySelector<HTMLElement>('.prc-fold')!;
const lastRowLink = (): HTMLElement => rowsOf().at(-1)!.querySelector<HTMLElement>('.prc-run-link')!;

/** Presses Show more until it is gone, answering each next page the panel asks for with the page given, in order. */
async function drawAll(s: Started, pages: readonly (readonly number[])[]): Promise<void> {
  let i = 0;
  for (let n = 0; n < 60 && moreButton() !== null; n++) {
    fireEvent.click(more());
    while (s.find.pending() > 0) {
      const c = s.find.take();
      expect(c.nextPage).toBe(true);
      const ids = pages[i++]!;
      await answerOk(c, ids, i < pages.length ? cursorAt(ids.at(-1)!) : null);
    }
  }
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
    it('no row that was drawn disappears between the first page and the next page\'s read; nothing is announced; Show more is busy only while the base\'s page is read', async () => {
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

      // The intermediate answer: the new first page is held, the next page is not read yet. Soft, so every red line is measured.
      expect.soft(drawnIds().length, 'the drawn rows never fall below the 60 the operator drew').toBeGreaterThanOrEqual(60);
      expect.soft(drawnIds(), 'no row that was drawn disappears (the run on top pushes one out at most)')
        .toEqual(expect.arrayContaining(before.slice(0, 60 - trigger.top.length)));
      // Fix round 3 (review 5899 K2): a press is taken or refused on the measured rows, as on the base. 60 drawn > 50 measured, so
      // the panel waits on the page its auto-load reads here, as the base does, and Show more says so; a press now does nothing.
      // Fix rounds 0 to 2 counted the carried rows here and read not busy.
      expect.soft(moreButton()?.getAttribute('aria-busy'), 'Show more waits on the auto-load\'s page, as on the base').toBe('true');
      expect.soft(said, 'nothing is announced').toEqual([]);
      expect.soft(moreSaid(), 'the status does not say a page is being read').not.toBe(READING_MORE);
      expect.soft(carriedOf(latest!), 'the runs the first page did not return are exposed as carried, after the measured ones')
        .toBe(OLD.length - (50 - trigger.top.length));

      expect(s.find.pending(), 'the next page is read by the panel\'s auto-load (60 drawn >= 50 measured), from the new page\'s own cursor').toBe(1);
      const nextRead = s.find.take();
      expect(nextRead.nextPage).toBe(true);
      expect(nextRead.q.beforeId).toBe(page1[49]);
      await answerOk(nextRead, full.slice(50), null);

      // The final answer: what the new read measured, at least the 60 drawn.
      const after = drawnIds();
      expect(after.length).toBeGreaterThanOrEqual(60);
      expect(after, 'the final rows are the new read\'s, in its order').toEqual(full.slice(0, after.length));
      expect(said, 'nothing was announced through the reread and the next page').toEqual([]);
      expect(moreSaid()).not.toBe(READING_MORE);
      expect(moreButton()?.getAttribute('aria-busy')).not.toBe('true');
      expect(low.lowest(), 'no change of the page left fewer than 60 rows').toBeGreaterThanOrEqual(60);
    }, 60_000);
  });

  describe('edge A: a focused Show more that stays is not moved', () => {
    // GREEN on the base, and it must stay green: more rows remain, so the same button is on the page through the whole reread.
    it('focus on Show more is still on it at the first page\'s answer and at the next page\'s', async () => {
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

    it('a next page that answers the end with fewer rows than before leaves exactly the rows measured; a run the read never returned is not drawn', async () => {
      const s = await startSixty(trigger);
      const said = sayings();
      const full = [...trigger.top, ...OLD];
      const page1 = full.slice(0, 50);
      const measured = full.slice(0, 55);
      const reads = s.find.nextReads().length;
      await s.reread();
      await answerOk(s.find.take(), page1, cursorAt(page1[49]!));
      // R5, the first moment: the first page proves nothing gone, so the 60 stay drawn.
      expect.soft(drawnIds().length, 'at the first page\'s answer the 60 drawn stay').toBeGreaterThanOrEqual(60);
      const nextRead = s.find.take();
      expect(nextRead.nextPage).toBe(true);
      await answerOk(nextRead, full.slice(50, 55), null);
      // The second moment: the end of the pages is measured, so exactly the measured runs are drawn.
      expect(s.find.nextReads().length - reads, 'one next-page read in all').toBe(1);
      expect(s.find.pending()).toBe(0);
      expect(carriedOf(latest!), 'no run is carried once the end is measured').toBe(0);
      expect(drawnIds(), '50 + 5 = 55 measured, fewer than the 60 drawn').toEqual(measured);
      for (const id of full.slice(55)) expect(document.querySelector(`.prc-fold-body li[data-run="${id}"]`), `run ${id} was never returned`).toBeNull();
      expect(moreButton()).toBeNull();
      expect(said).toEqual([]);
    });
  });

  describe('edge A\'\': the next page fails', () => {
    it('the rows drawn stay drawn, the failed line shows with Try again and says nothing aloud, and Try again reads that page again', async () => {
      const s = await startSixty(trigger);
      const before = drawnIds();
      const said = sayings();
      const full = [...trigger.top, ...OLD];
      const page1 = full.slice(0, 50);

      await s.reread();
      await answerOk(s.find.take(), page1, cursorAt(page1[49]!));
      expect(s.find.pending()).toBe(1);
      const nextRead = s.find.take();
      expect(nextRead.nextPage).toBe(true);
      await answerFail(nextRead);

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
      expect(s.find.pending(), 'Try again reads the next page again').toBe(1);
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

  // THE READ BUDGET (fix round 1, review 5886 F1). A reread makes no page read the base would not have made: the next page is read
  // only by the panel's auto-load, and only when the drawn rows reach the end of the MEASURED rows, exactly as on main.
  describe('read budget: a reread reads the pages the base read, no more', () => {
    it('R1: 20 drawn of 50 held, a reread answering 40 with a next page: no next-page read, the 20 stay drawn', async () => {
      const s = await start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!));
      expect(drawnIds()).toEqual(OLD.slice(0, 20));
      const page1 = rereadIds(trigger, 40);
      await s.reread();
      await answerOk(s.find.take(), page1, cursorAt(page1[39]!));
      await act(async () => {});
      expect(s.find.nextReads(), 'no next page is read: 20 drawn < 40 measured').toEqual([]);
      expect(s.find.pending()).toBe(0);
      expect(drawnIds(), 'the 20 rows stay drawn').toEqual(page1.slice(0, 20));
    });

    it('R2: with the fold closed a shrinking reread reads no page; opening the fold reads exactly one, from the 50th run', async () => {
      const s = await startSixty(trigger);
      fireEvent.click(foldToggle());
      expect(document.querySelector('.prc-fold-body'), 'the fold is closed').toBeNull();
      const reads = s.find.nextReads().length;
      const full = [...trigger.top, ...OLD];
      const page1 = full.slice(0, 50);
      await s.reread();
      await answerOk(s.find.take(), page1, cursorAt(page1[49]!));
      await act(async () => {});
      expect(s.find.pending(), 'no page is read while the fold is closed').toBe(0);
      expect(s.find.nextReads().length - reads).toBe(0);
      fireEvent.click(foldToggle());
      expect(s.find.pending(), 'opening the fold reads one page (60 drawn >= 50 measured)').toBe(1);
      const page = s.find.take();
      expect(page.nextPage).toBe(true);
      expect(page.q.beforeId, 'from the 50th run').toBe(page1[49]);
      await answerOk(page, full.slice(50), null);
      expect(s.find.nextReads().length - reads, 'exactly one read in all').toBe(1);
      expect(drawnIds()).toEqual(full.slice(0, 60));
    });

    // Fix round 2 (review 5896 F1, F2). Every page is a real `find` page (`answerAsFind`): at most 50 runs, a cursor only when more
    // remain. The 150 runs before the reread are three full pages, the third with no cursor. When a run leaves the live frame the
    // closed runs are 151, so the reread's pages are 50, 50, 50 with a cursor, and 1: the third page brings the measured runs to
    // the 150 that were exposed while the oldest drawn run (51) is still unread. Each answered boundary records the cursor read,
    // the previously drawn runs not drawn, the drawn count and the carried count, so the read sequence and the rows are measured
    // apart. The cursors are the panel's auto-load's own, identical on the base (measured there with this same case).
    it('R4: 150 drawn over three real pages, one reread: the base\'s next-page reads and cursors, and every drawn run stays drawn at each answer', async () => {
      const big = range(200, 51);
      const s = await start(trigger, big.slice(0, 50), cursorAt(big[49]!));
      await drawAll(s, [big.slice(50, 100), big.slice(100)]);
      expect(drawnIds(), 'all 150 drawn before the reread').toEqual(big);
      expect(s.find.nextReads(), 'two next-page reads drew them').toEqual([big[49], big[99]]);
      const full = [...trigger.top, ...big];
      const reads = s.find.nextReads().length;
      const present = watchPresent(big);
      const said = sayings();
      const boundaries: { read: number | undefined; missing: number[]; drawn: number; carried: number }[] = [];
      const answered = (read: number | undefined): void => {
        const here = new Set(drawnIds());
        boundaries.push({ read, missing: big.filter((id) => !here.has(id)), drawn: here.size, carried: carriedOf(latest!) });
      };
      await s.reread();
      const first = s.find.take();
      expect(first.nextPage, 'the reread reads the first page again').toBe(false);
      await answerAsFind(first, full);
      answered(undefined);
      while (s.find.pending() > 0) {
        const c = s.find.take();
        expect(c.nextPage).toBe(true);
        await answerAsFind(c, full);
        answered(c.q.beforeId);
      }
      await act(async () => {});
      expect(s.find.pending(), 'no read after the last answer').toBe(0);
      const k = trigger.top.length;
      // The read sequence alone: the cursor of each next-page read, in order.
      expect.soft(boundaries.slice(1).map((b) => b.read), 'the next-page reads, by cursor')
        .toEqual(k === 1 ? [full[49], full[99], full[149]] : [full[49], full[99]]);
      expect.soft(s.find.nextReads().length - reads, 'and no other read').toBe(k === 1 ? 3 : 2);
      // The rows alone, at every answered boundary: nothing drawn before is missing, and the carry shrinks as pages prove it.
      expect.soft(boundaries.map((b) => b.missing), 'no previously drawn run is missing at any answer').toEqual(boundaries.map(() => []));
      expect.soft(boundaries.map((b) => b.drawn), 'drawn at each answer').toEqual(k === 1 ? [151, 151, 151, 151] : [150, 150, 150]);
      expect.soft(boundaries.map((b) => b.carried), 'carried at each answer').toEqual(k === 1 ? [101, 51, 1, 0] : [100, 50, 0]);
      expect.soft(present.missing(), 'and at no DOM change between them').toEqual([]);
      // The final answer: exactly what the new read measured.
      expect(drawnIds(), 'the final rows are the measured ones').toEqual(full);
      expect(said, 'nothing is announced').toEqual([]);
    }, 60_000);

    it('R6: 120 drawn of 150 held (170 closed): the base\'s reads; on Refresh the carry ends on a page with a cursor, and a run still carried reads nothing', async () => {
      // Review 5896 F4, schedule (e), with 120 drawn rather than all: with every measured row drawn and a cursor left, the base's
      // own auto-load reads the next page, which R4's third page shows the fix making too, and no other. 170 closed; 120 drawn of
      // 150 held, the third page with a cursor. On Refresh the reread's
      // third page proves the last carried runs with 20 still unread: the carry ends there, and the measured 150 exceed the 120
      // drawn, so no page is read after it. When a run leaves the live frame the third page leaves the oldest held run (71)
      // unread: it stays carried, below the drawn rows, and justifies no read (the auto-load counts measured rows only).
      const all = range(220, 51);
      const s = await start(trigger, all.slice(0, 50), cursorAt(all[49]!));
      for (let n = 0; n < 10 && drawnIds().length < 120; n++) {
        fireEvent.click(more());
        while (s.find.pending() > 0) await answerAsFind(s.find.take(), all);
      }
      expect(drawnIds(), '120 drawn').toEqual(all.slice(0, 120));
      expect(exposedIds(latest!), '150 held').toEqual(all.slice(0, 150));
      const full = [...trigger.top, ...all];
      const reads = s.find.nextReads().length;
      const before = all.slice(0, 120 - trigger.top.length);
      const present = watchPresent(before);
      await s.reread();
      await answerAsFind(s.find.take(), full);
      const cursors: (number | undefined)[] = [];
      while (s.find.pending() > 0) {
        const c = s.find.take();
        cursors.push(c.q.beforeId);
        await answerAsFind(c, full);
      }
      await act(async () => {});
      const k = trigger.top.length;
      expect(cursors, 'the reads the base makes: the 50th and the 100th run').toEqual([full[49], full[99]]);
      expect(s.find.nextReads().length - reads, 'no read after the third page').toBe(2);
      expect(s.find.pending()).toBe(0);
      expect(latest!.closed.kind === 'ok' && latest!.closed.next !== null, 'a next page remains').toBe(true);
      expect(carriedOf(latest!), k === 1 ? 'the unread oldest run stays carried' : 'every carried run is proven: nothing is carried').toBe(k);
      expect(exposedIds(latest!), 'the measured 150, then the carried').toEqual([...full.slice(0, 150), ...all.slice(150 - k, 150)]);
      expect(present.missing(), 'no drawn run left at any DOM change').toEqual([]);
      expect(drawnIds()).toEqual(full.slice(0, 120));
    }, 60_000);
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
      // Desktop polish Task 6s: the held rows stay drawn and the failed line comes after them (it was the whole fold body before).
      expect(drawnIds(), 'the drawn rows stay').toEqual(range(200, 181));
      expect(document.querySelector('.prc-fold-body .prc-failed')?.textContent, 'the reread failed line follows the rows').toContain(CLOSED_REREAD_FAILED);
      expect(moreButton()).toBeNull();
      expect(document.activeElement, 'not the page').not.toBe(document.body);
      const retry = document.querySelector<HTMLElement>('.prc-fold-body .prc-retry');
      expect(retry).not.toBeNull();
      expect(document.activeElement).toBe(retry);
    });
  });
});

// ---------------------------------------------------------------- fix round 1 (review 5886): the hook alone, and the guards

const REFRESH = TRIGGERS[1]!;
const LIVE_LEAVES = TRIGGERS[0]!;

function HookOnly({ find }: { find: FindReader }): ReactNode {
  latest = useProgrammeRuns('prog-a', NO_LIVE, { programmes, find });
  return null;
}

describe('the hook alone (another tab)', () => {
  it('R3: with no panel mounted, a shrinking reread of 70 held runs makes no page read of its own', async () => {
    const find = fakeFind();
    render(<HookOnly find={find.read} />);
    await answerOk(find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    await act(async () => { latest!.moreClosed(); });
    const second = find.take();
    expect(second.nextPage).toBe(true);
    await answerOk(second, OLD.slice(50), null);
    expect(exposedIds(latest!)).toEqual(OLD);
    expect(find.nextReads()).toEqual([OLD[49]]);
    await act(async () => { latest!.reload(); });
    await answerOk(find.take(), OLD.slice(0, 40), cursorAt(OLD[39]!));
    await act(async () => {});
    await act(async () => {});
    expect(find.pending(), 'no read is made by the hook on its own').toBe(0);
    expect(find.nextReads(), 'only the one page read through moreClosed').toEqual([OLD[49]]);
  });
});

describe('the carry', () => {
  it('F3: a carried run the pages have not returned stays carried while a next page remains, though the count is reached; the page that answers the end drops it', async () => {
    const held = range(250, 151);
    const s = await start(REFRESH, held.slice(0, 50), cursorAt(held[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    const second = s.find.take();
    await answerOk(second, held.slice(50), cursorAt(held[99]!));
    expect(exposedIds(latest!)).toEqual(held);
    await act(async () => {}); // 60 drawn of 100 held: the panel reads no more
    expect(s.find.pending()).toBe(0);
    const reads = s.find.nextReads().length;
    // The reread's first page: the first 50 and a next page, so 50 runs are carried.
    await s.reread();
    await answerOk(s.find.take(), held.slice(0, 50), cursorAt(held[49]!));
    expect(carriedOf(latest!), '50 carried').toBe(50);
    expect(s.find.pending(), 'the panel reads one page (60 >= 50)').toBe(1);
    const page = s.find.take();
    expect(page.nextPage).toBe(true);
    expect(page.q.beforeId).toBe(held[49]);
    // 50 runs and a next page, but the run at index 50 (id 200) was removed and an older run (id 150) came in: the measured runs
    // reach the 100 exposed before, yet run 200 is not proven, so it stays carried (fix round 2: a count proves no run).
    const answered = [...held.slice(51), 150];
    await answerOk(page, answered, cursorAt(150));
    await act(async () => {});
    expect(s.find.nextReads().length - reads, 'exactly one next-page read').toBe(1);
    expect(s.find.pending(), 'and no other: 60 drawn < 100 measured, and the carried run counts for no read').toBe(0);
    expect(exposedIds(latest!), 'the measured 100, then run 200, still carried').toEqual([...held.slice(0, 50), ...answered, 200]);
    expect(carriedOf(latest!)).toBe(1);
    expect(drawnIds()).toEqual(held.slice(0, 60));
    // Two presses reach the measured 100, so the panel reads the next page; it answers the end, which proves run 200 gone.
    fireEvent.click(more());
    fireEvent.click(more());
    expect(s.find.pending(), 'the panel reads one page (100 drawn >= 100 measured)').toBe(1);
    const last = s.find.take();
    expect(last.q.beforeId).toBe(150);
    await answerOk(last, [149], null);
    expect(s.find.nextReads().length - reads, 'two next-page reads in all').toBe(2);
    expect(carriedOf(latest!), 'the end of the pages is measured: nothing is carried').toBe(0);
    expect(exposedIds(latest!), 'exactly the measured 101: the removed run is gone').toEqual([...held.slice(0, 50), ...answered, 149]);
    expect(document.querySelector('.prc-fold-body li[data-run="200"]'), 'run 200 is not drawn').toBeNull();
  });

  it('F8: a new run pushing one old run off a first page of the same length keeps that run drawn until the pages prove it', async () => {
    const s = await start(LIVE_LEAVES, OLD.slice(0, 50), null);
    fireEvent.click(more());
    fireEvent.click(more());
    expect(drawnIds(), 'all 50 drawn').toEqual(OLD.slice(0, 50));
    expect(s.find.pending()).toBe(0);
    const old = OLD.slice(0, 50);
    const reads = s.find.nextReads().length;
    const present = watchPresent(old);
    const low = watchDrawn();
    await s.reread();
    const page1 = [300, ...OLD.slice(0, 49)];
    await answerOk(s.find.take(), page1, cursorAt(OLD[48]!));
    expect(drawnIds(), 'the intermediate answer: 51 drawn, the 50th old row still there').toEqual([300, ...old]);
    expect(carriedOf(latest!)).toBe(1);
    expect(s.find.pending(), 'one page is read (60 drawn >= 50 measured)').toBe(1);
    const page = s.find.take();
    expect(page.q.beforeId).toBe(OLD[48]);
    await answerOk(page, [OLD[49]!], null);
    expect(s.find.nextReads().length - reads).toBe(1);
    expect(present.missing(), 'no old row left the drawn list at any DOM change').toEqual([]);
    expect(low.lowest()).toBeGreaterThanOrEqual(50);
    expect(drawnIds(), 'final: 51 drawn').toEqual([300, ...old]);
  });

  it('F1 with a press: 25 runs leave the live frame, a press while the second page is out waits on it as on the base, and a page that reaches the old count with a cursor takes no drawn row away', async () => {
    // Review 5896 F1, the correctness lens's variant. 100 closed, all drawn (two real pages). 25 runs leave the live frame, so
    // the closed runs are 125: the reread's first page holds the 25 new and 25 old with a cursor, and 75 old are carried. The
    // auto-load reads the second page (100 drawn >= 50 measured). Show more is focused and pressed while that page is out: the
    // panel is waiting on that page (100 drawn > 50 measured), so the press does nothing, as on the base (fix round 3, review
    // 5899 K2: a carried row never makes a press eligible). The second page brings the measured runs to 100, the count exposed
    // before, with a cursor (25 remain): no drawn row leaves until the third page proves them.
    const leaving = range(325, 301);
    const trigger: Trigger = { name: '25 runs leave', live: leaving.map(live), top: leaving };
    const old = range(200, 101);
    const s = await start(trigger, old.slice(0, 50), cursorAt(old[49]!));
    for (let n = 0; n < 10 && moreButton() !== null; n++) {
      fireEvent.click(more());
      while (s.find.pending() > 0) await answerAsFind(s.find.take(), old);
    }
    expect(drawnIds(), 'all 100 drawn').toEqual(old);
    const full = [...leaving, ...old];
    const reads = s.find.nextReads().length;
    // 100 are shown, so the 25 new runs on top push the 25 oldest below the fold, as on the base once its pages are read: the
    // first watch is of the 75 that stay within the 100 shown.
    const present = watchPresent(old.slice(0, 75));
    await s.reread();
    await answerAsFind(s.find.take(), full);
    expect.soft(drawnIds(), 'the 25 new on top and the 75 newest old: nothing within the 100 shown leaves').toEqual(full.slice(0, 100));
    expect(s.find.pending(), 'the auto-load reads the second page').toBe(1);
    const second = s.find.take();
    const said = sayings();
    more().focus();
    fireEvent.click(more());
    await act(async () => {}); // the status region's observer reports on a microtask
    expect(drawnIds(), 'the press waits on the page being read, as on the base: nothing more is drawn').toEqual(full.slice(0, 100));
    expect(said, 'and nothing is said').toEqual([]);
    expect(more().getAttribute('aria-busy'), 'Show more says it waits on that page').toBe('true');
    expect(s.find.pending(), 'the press starts no read').toBe(0);
    await answerAsFind(second, full);
    expect.soft(drawnIds(), 'at the second page\'s answer the 100 stay drawn').toEqual(full.slice(0, 100));
    expect.soft(carriedOf(latest!), 'the 25 runs the pages have not returned stay carried').toBe(25);
    expect(s.find.pending(), 'the auto-load reads the third page (100 drawn >= 100 measured)').toBe(1);
    const third = s.find.take();
    await answerAsFind(third, full);
    await act(async () => {});
    expect(s.find.pending()).toBe(0);
    expect(s.find.nextReads().slice(reads), 'the base\'s two reads, from the 50th and the 100th run').toEqual([full[49], full[99]]);
    expect(present.missing(), 'no old row within the 100 shown left the drawn list at any DOM change').toEqual([]);
    expect(drawnIds(), 'final: the measured 125, 100 drawn').toEqual(full.slice(0, 100));
    expect(carriedOf(latest!)).toBe(0);
    expect(said, 'nothing is said').toEqual([]);
    expect(document.activeElement, 'the focus stays on Show more, which stays').toBe(more());
  }, 60_000);

  it('F5 measurement: 70 drawn, a new run on top of 49 old with a next page: no old row leaves (final 71)', async () => {
    const s = await startSixty(LIVE_LEAVES);
    fireEvent.click(more());
    expect(drawnIds(), 'all 70 drawn').toEqual(OLD);
    const old = [...OLD];
    const present = watchPresent(old);
    const low = watchDrawn();
    await s.reread();
    const page1 = [300, ...OLD.slice(0, 49)];
    await answerOk(s.find.take(), page1, cursorAt(OLD[48]!));
    // Measured: Show more reads `aria-busy` true here, because the base's own auto-load reads this page at this moment (80 drawn
    // >= 50 measured): that is the base's read, not the carry's, so only the rows are asserted.
    expect(drawnIds().length, 'the exposed 50 measured + 21 carried are all drawn').toBe(71);
    expect(carriedOf(latest!)).toBe(21);
    expect(present.missing(), 'no old row left').toEqual([]);
    expect(low.lowest()).toBeGreaterThanOrEqual(70);
    await answerOk(s.find.take(), OLD.slice(49), null);
    expect(drawnIds(), 'final 71').toEqual([300, ...OLD]);
  });
});

// ---------------------------------------------------------------- review 5978 F8 (desktop polish Task 6s): a failed first-page
// reread keeps what was held

/** The two ways a first page's read fails: it rejects, or it answers without a `runs` array. */
const FAIL_FORMS = [
  { how: 'rejected', fail: (c: FindCall): Promise<void> => answerFail(c) },
  { how: 'answered without runs', fail: (c: FindCall): Promise<void> => act(async () => { c.resolve({ ok: false, error: 'unavailable' }); }) },
];
const retryEl = (): HTMLElement | null => document.querySelector<HTMLElement>('.prc-fold-body .prc-retry');
const failedLines = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.prc-fold-body .prc-failed')];
const rereadOf = (v: ProgrammeRunsView): string | undefined => (v.closed.kind === 'ok' ? v.closed.reread : undefined);
const moreOf = (v: ProgrammeRunsView): string | undefined => (v.closed.kind === 'ok' ? v.closed.more : undefined);
/** The first-page read among the calls just taken (a page read of the superseded chain can be out beside it). */
const firstPageOf = (calls: readonly FindCall[]): FindCall => {
  const c = calls.find((x) => !x.nextPage);
  if (c === undefined) throw new Error('no first-page read among the calls');
  return c;
};

describe.each(TRIGGERS)('review 5978 F8: a failed first-page reread keeps what was held: $name', (trigger) => {
  it.each(FAIL_FORMS)('H1: 70 held and 60 drawn stay (the first page $how); the hook marks the read', async ({ fail }) => {
    const s = await startSixty(trigger);
    const low = watchDrawn();
    await s.reread();
    await fail(s.find.take());
    expect(latest!.closed.kind, 'the held runs are kept, not replaced by a failure').toBe('ok');
    expect(rereadOf(latest!), 'the read says its latest reread failed').toBe('failed');
    expect(moreOf(latest!), 'a page read in flight can never land, so no page is marked reading or failed').toBe('idle');
    expect(exposedIds(latest!), 'all 70 held runs are still exposed').toEqual(OLD);
    expect(drawnIds()).toEqual(OLD.slice(0, 60));
    expect(low.lowest(), 'no change of the page left fewer than 60 rows').toBe(60);
  });

  it('H2: no page is read from the old cursor while the failed reread stands, and the stale page changes nothing', async () => {
    const s = await start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    expect(drawnIds()).toEqual(OLD.slice(0, 50));
    expect(s.find.nextReads(), 'the second press reads the page from the 50th run').toEqual([OLD[49]]);
    await s.reread();
    const calls = s.find.takeAll();
    const stale = calls.find((c) => c.nextPage)!;
    expect(stale, 'the page read is still out').toBeDefined();
    await answerFail(firstPageOf(calls));
    await act(async () => {});
    expect(s.find.nextReads(), 'no second page read from the old cursor').toEqual([OLD[49]]);
    expect(s.find.pending()).toBe(0);
    await answerOk(stale, OLD.slice(50, 70), null);
    expect(exposedIds(latest!), 'the stale page lands on nothing').toEqual(OLD.slice(0, 50));
    expect(s.find.nextReads()).toEqual([OLD[49]]);
  });

  it('D1: the rows stay drawn, one reread failed line follows them with Try again, Show more waits, and nothing is announced', async () => {
    const s = await startSixty(trigger);
    const said = sayings();
    await s.reread();
    await answerFail(s.find.take());
    expect(drawnIds()).toEqual(OLD.slice(0, 60));
    const failed = failedLines();
    expect(failed.length, 'exactly one failed line').toBe(1);
    expect(failed[0]!.textContent).toContain(CLOSED_REREAD_FAILED);
    expect(failed[0]!.textContent, 'not the page-failed sentence').not.toContain(CLOSED_FAILED);
    expect(failed[0]!.getAttribute('role')).toBe('alert');
    expect(moreButton(), 'Show more waits for a reread that lands').toBeNull();
    expect(said, 'nothing is announced').toEqual([]);
    expect(foldToggle().textContent, 'the heading counts the 70 kept runs').toBe(finishedHeading(70, false));
    expect(s.find.pending(), 'no read is made until Try again').toBe(0);
  });

  it('T1: Try again reads the first page, the mark clears, Show more is back, and the reads are the base\'s', async () => {
    const s = await startSixty(trigger);
    const full = [...trigger.top, ...OLD];
    const present = watchPresent(OLD.slice(0, 60 - trigger.top.length));
    await s.reread();
    await answerFail(s.find.take());
    expect(drawnIds(), 'the rows stay drawn while the line stands').toEqual(OLD.slice(0, 60));
    expect(failedLines()[0]?.textContent).toContain(CLOSED_REREAD_FAILED);
    fireEvent.click(retryEl()!);
    expect(s.find.pending(), 'Try again makes one read').toBe(1);
    const first = s.find.take();
    expect(first.nextPage, 'the first page, not a next page').toBe(false);
    await answerAsFind(first, full);
    expect(failedLines(), 'the failed line is gone').toEqual([]);
    expect(rereadOf(latest!), 'the mark clears with the first page').toBeUndefined();
    expect(moreButton(), 'Show more is back').not.toBeNull();
    while (s.find.pending() > 0) await answerAsFind(s.find.take(), full);
    expect(present.missing(), 'no row that was drawn left the page').toEqual([]);
    expect(drawnIds().length).toBeGreaterThanOrEqual(60);
    // MEASURED ON THE BASE (47b4b5154f) by running this schedule there: the press's page from the 50th old run (151), then, after
    // Try again's first page, the auto-load's page from that first page's 50th run (152 under the run on top, 151 on Refresh).
    expect(s.find.nextReads(), 'the reads the base makes').toEqual(trigger.top.length === 0 ? [151, 151] : [151, 152]);
  }, 60_000);

  it('P1: a press that drew nothing and waits is settled by the failed reread: the status empties, and Try again takes the focus', async () => {
    const s = await start(trigger, OLD.slice(0, 40), cursorAt(OLD[39]!));
    fireEvent.click(more());
    expect(drawnIds()).toEqual(OLD.slice(0, 40));
    expect(s.find.nextReads(), 'the auto-load reads the page from the 40th run').toEqual([OLD[39]]);
    fireEvent.click(more());
    expect(moreButton()!.getAttribute('aria-busy'), 'the second press waits on the page').toBe('true');
    expect(moreSaid()).toBe(READING_MORE);
    moreButton()!.focus();
    await s.reread();
    await answerFail(firstPageOf(s.find.takeAll()));
    expect(moreSaid(), 'the status is empty, with no count').toBe('');
    expect(moreButton(), 'Show more is gone').toBeNull();
    expect(drawnIds()).toEqual(OLD.slice(0, 40));
    expect(document.activeElement, 'the focus is on Try again').toBe(retryEl());
    expect(retryEl()).not.toBeNull();
  });

  it('P2: a press that drew held rows and waits says the rows it drew when the reread fails, and Try again takes the focus', async () => {
    const s = await start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    expect(drawnIds()).toEqual(OLD.slice(0, 40));
    moreButton()!.focus();
    fireEvent.click(more());
    expect(drawnIds(), 'the press draws the 10 rows still held').toEqual(OLD.slice(0, 50));
    expect(moreButton()!.getAttribute('aria-busy'), 'and waits on the page').toBe('true');
    await s.reread();
    await answerFail(firstPageOf(s.find.takeAll()));
    expect(drawnIds()).toEqual(OLD.slice(0, 50));
    expect(moreSaid(), 'the rows the press drew are said').toBe(moreShownWords(10));
    expect(moreButton()).toBeNull();
    expect(retryEl()).not.toBeNull();
    expect(document.activeElement, 'the focus is on Try again').toBe(retryEl());
  });

  it('NC1: a press that waited and was settled by the failed reread is not cut back: Try again\'s auto-load reads the base\'s page and draws the 60', async () => {
    const s = await start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    expect(drawnIds()).toEqual(OLD.slice(0, 50));
    expect(moreButton()!.getAttribute('aria-busy'), 'the press waits on the page from the 50th run').toBe('true');
    await s.reread();
    await answerFail(firstPageOf(s.find.takeAll()));
    expect(drawnIds()).toEqual(OLD.slice(0, 50));
    const before = s.find.nextReads().length;
    fireEvent.click(retryEl()!);
    expect(s.find.pending(), 'Try again makes one read').toBe(1);
    const first = s.find.take();
    expect(first.nextPage, 'the first page').toBe(false);
    await answerOk(first, OLD.slice(0, 50), cursorAt(OLD[49]!));
    expect(s.find.nextReads().slice(before), 'the auto-load reads the page from the 50th run, once').toEqual([OLD[49]]);
    expect(s.find.pending()).toBe(1);
    await answerOk(s.find.take(), OLD.slice(50, 70), null);
    expect(drawnIds(), 'the press\'s 60 stand: nothing was cut back to the 50 measured').toEqual(OLD.slice(0, 60));
  });

  it('CF1: a press that waited on a fold closed in the same commit as the failure is cut back as on the base: Try again\'s reads give the 50', async () => {
    const s = await start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    expect(drawnIds()).toEqual(OLD.slice(0, 50));
    expect(moreButton()!.getAttribute('aria-busy'), 'the press waits on the page from the 50th run').toBe('true');
    await s.reread();
    const first = firstPageOf(s.find.takeAll());
    // One act, the rejection first: its state update waits for the microtask and the click's is flushed with it, so the press settles
    // once, with the failure and the closed fold in the same commit (measured: with the click first, the close commits alone, settles
    // the press through the closed-fold cut-back, and the failure lands on a settled press).
    await act(async () => {
      first.reject(new TypeError('offline'));
      fireEvent.click(foldToggle());
    });
    expect(foldToggle().getAttribute('aria-expanded'), 'the fold is closed').toBe('false');
    expect(rereadOf(latest!), 'the read says its reread failed').toBe('failed');
    fireEvent.click(foldToggle());
    expect(drawnIds()).toEqual(OLD.slice(0, 50));
    expect(retryEl()).not.toBeNull();
    fireEvent.click(retryEl()!);
    expect(s.find.pending(), 'Try again makes one read').toBe(1);
    const again = s.find.take();
    expect(again.nextPage).toBe(false);
    await answerOk(again, OLD.slice(0, 50), cursorAt(OLD[49]!));
    expect(s.find.pending(), 'the auto-load reads the next page').toBe(1);
    await answerOk(s.find.take(), OLD.slice(50, 70), null);
    expect(drawnIds(), 'the closed fold cut the press back to the 50 measured, as the base does').toEqual(OLD.slice(0, 50));
    expect(moreSaid(), 'the status said no count').toBe('');
  });

  describe('a page had failed first', () => {
    /** 50 held, 50 drawn after two presses, the page from the 50th run failed: CLOSED_FAILED shows. Then the reread fails too. */
    async function pageThenReread(): Promise<Started> {
      const s = await start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!));
      fireEvent.click(more());
      fireEvent.click(more());
      expect(s.find.pending()).toBe(1);
      await answerFail(s.find.take());
      expect(failedLines().length).toBe(1);
      expect(failedLines()[0]!.textContent, 'the page-failed line first').toContain(CLOSED_FAILED);
      return s;
    }

    it('K1: one alert, the reread\'s, and its Try again makes a first-page read, not a page read', async () => {
      const s = await pageThenReread();
      await s.reread();
      await answerFail(s.find.take());
      const failed = failedLines();
      expect(failed.length, 'exactly one alert').toBe(1);
      expect(failed[0]!.textContent).toContain(CLOSED_REREAD_FAILED);
      expect(moreOf(latest!), 'the failed page is no longer marked: its Try again would read nothing').toBe('idle');
      expect(drawnIds()).toEqual(OLD.slice(0, 50));
      fireEvent.click(retryEl()!);
      expect(s.find.pending()).toBe(1);
      expect(s.find.take().nextPage, 'a first-page read').toBe(false);
    });

    it('J1: the failed line is the same node, so a focus on its Try again stays', async () => {
      const s = await pageThenReread();
      const before = retryEl()!;
      before.focus();
      expect(document.activeElement).toBe(before);
      await s.reread();
      await answerFail(s.find.take());
      expect(failedLines().length).toBe(1);
      expect(retryEl(), 'the same Try again element').toBe(before);
      expect(document.activeElement, 'still focused').toBe(before);
      expect(failedLines()[0]!.textContent).toContain(CLOSED_REREAD_FAILED);
    });
  });

  it('I1: fail, Try again, fail again: the same failed line, the rows kept, and a further Try again reads the first page', async () => {
    const s = await startSixty(trigger);
    await s.reread();
    await answerFail(s.find.take());
    const line = failedLines()[0]!;
    expect(line).toBeDefined();
    fireEvent.click(retryEl()!);
    expect(s.find.pending()).toBe(1);
    const again = s.find.take();
    expect(again.nextPage).toBe(false);
    await answerFail(again);
    expect(failedLines().length, 'exactly one failed line').toBe(1);
    expect(failedLines()[0], 'the same element').toBe(line);
    expect(rereadOf(latest!)).toBe('failed');
    expect(drawnIds()).toEqual(OLD.slice(0, 60));
    fireEvent.click(retryEl()!);
    expect(s.find.pending()).toBe(1);
    expect(s.find.take().nextPage, 'a further Try again is one first-page read').toBe(false);
  });

  it('RS1: Resume\'s target is the newest closed run held, 200', async () => {
    const s = await startSixty(trigger);
    await s.reread();
    await answerFail(s.find.take());
    render(<HeadResumeSheet open onClose={() => {}} view={latest!} sessions={[]} fleetFrameSeen title="Programme A" project="project-a" />);
    expect(document.body.textContent, 'the sheet names run 200').toContain(`claims run ${OLD[0]} `);
  });
});

describe('review 5978 F8: a carry through a failed reread', () => {
  it('C2: the carried runs stay carried through a failed Refresh and Try again, and no drawn row leaves', async () => {
    const s = await start(LIVE_LEAVES, OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    expect(s.find.pending()).toBe(1);
    await answerOk(s.find.take(), OLD.slice(50), null);
    expect(drawnIds()).toEqual(OLD.slice(0, 60));
    await s.reread();
    const page1 = [300, ...OLD.slice(0, 49)];
    await answerOk(s.find.take(), page1, cursorAt(OLD[48]!));
    expect(carriedOf(latest!), 'the 21 oldest runs are carried').toBe(21);
    expect(s.find.pending(), 'the auto-load\'s page is left pending').toBe(1);
    const present = watchPresent([300, ...OLD.slice(0, 59)]);
    await act(async () => { latest!.reload(); });
    await answerFail(firstPageOf(s.find.takeAll()));
    expect(carriedOf(latest!), 'after the failed Refresh').toBe(21);
    expect(rereadOf(latest!)).toBe('failed');
    expect(drawnIds()).toEqual([300, ...OLD.slice(0, 59)]);
    fireEvent.click(retryEl()!);
    expect(s.find.pending()).toBe(1);
    const again = s.find.take();
    expect(again.nextPage).toBe(false);
    await answerOk(again, page1, cursorAt(OLD[48]!));
    expect(carriedOf(latest!), 'after Try again\'s first page').toBe(21);
    expect(rereadOf(latest!)).toBeUndefined();
    expect(present.missing(), 'no row that was drawn left the page at any step').toEqual([]);
  });
});

describe('review 5978 F1: the carry goes into a second reread', () => {
  it('C1: a Refresh whose first page succeeds with the same ids and cursor keeps the 21 carried runs and every drawn row', async () => {
    const s = await start(LIVE_LEAVES, OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    expect(s.find.pending()).toBe(1);
    await answerOk(s.find.take(), OLD.slice(50), null);
    expect(drawnIds()).toEqual(OLD.slice(0, 60));
    await s.reread();
    const page1 = [300, ...OLD.slice(0, 49)];
    await answerOk(s.find.take(), page1, cursorAt(OLD[48]!));
    expect(carriedOf(latest!), 'the 21 oldest runs are carried').toBe(21);
    expect(s.find.pending(), 'the auto-load\'s page is left pending').toBe(1);
    const present = watchPresent([300, ...OLD.slice(0, 59)]);
    await act(async () => { latest!.reload(); });
    await answerOk(firstPageOf(s.find.takeAll()), page1, cursorAt(OLD[48]!));
    expect(carriedOf(latest!), 'after the second reread\'s first page').toBe(21);
    expect(exposedIds(latest!).slice(-21), 'the carried runs end the exposed runs').toEqual(OLD.slice(49));
    expect(drawnIds()).toEqual([300, ...OLD.slice(0, 59)]);
    expect(present.missing(), 'no row that was drawn left the page at any step').toEqual([]);
  });
});

describe('review 5978 F8: nothing to keep', () => {
  it('Z1: a read of no runs that fails on a Refresh is the failed line, as before', async () => {
    const find = fakeFind();
    render(<Harness liveRuns={NO_LIVE} find={find.read} />);
    await answerOk(find.take(), [], null);
    expect(latest!.closed.kind).toBe('ok');
    await act(async () => { latest!.reload(); });
    await answerFail(find.take());
    expect(latest!.closed.kind, 'no run to keep: the read fails').toBe('failed');
    if (foldToggle().getAttribute('aria-expanded') !== 'true') fireEvent.click(foldToggle());
    const failed = failedLines();
    expect(failed.length).toBe(1);
    expect(failed[0]!.textContent).toContain(CLOSED_FAILED);
    expect(failed[0]!.textContent).not.toContain(CLOSED_REREAD_FAILED);
  });
});

// ---------------------------------------------------------------- fix round 3 (review 5899): a press in the reread window, two
// presses on a carry, and the focus between a detach and the passive settle

/** 150 closed (ids 200 to 51), 100 held over two real pages, 80 drawn: 20, then three presses, the second reading page two. */
async function startEighty(trigger: Trigger, all: readonly number[]): Promise<Started> {
  const s = await start(trigger, all.slice(0, 50), cursorAt(all[49]!));
  for (let n = 0; n < 5 && drawnIds().length < 80; n++) {
    fireEvent.click(more());
    while (s.find.pending() > 0) await answerAsFind(s.find.take(), all);
  }
  expect(drawnIds(), '80 drawn').toEqual(all.slice(0, 80));
  expect(exposedIds(latest!), '100 held').toEqual(all.slice(0, 100));
  expect(s.find.nextReads(), 'one page read drew them, from the 50th run').toEqual([all[49]]);
  return s;
}

describe.each([
  { order: 'page reads first' as const },
  { order: 'the first page first' as const },
])('F1 (review 5899): one press in the reread window, answers with $order', ({ order }) => {
  it('the press draws what is held; no page is read from the superseded cursor; every drawn run stays; the reads are the new chain\'s', async () => {
    // 150 closed, 100 held, 80 drawn; a run leaves the live frame, so the closed runs are 151. Show more is focused and pressed
    // once before the reread's first page answers. The press draws the 20 rows still held (100 drawn) and says so. The cursor
    // held then is the superseded chain's, so no page is read from it: the reread's first page brings this chain's cursor, and
    // the auto-load reads from it then. On the reviewed tip the press read the superseded cursor under the new reread, and when
    // that read answered the end before the new chain's page it released the carry: 31 drawn runs left the page (review 5899 F1).
    const all = range(200, 51);
    const s = await startEighty(LIVE_LEAVES, all);
    const full = [300, ...all];
    const reads = s.find.nextReads().length;
    const before = watchPresent(all.slice(0, 80));
    const said = sayings();
    more().focus();
    await s.reread();
    expect(s.find.pending(), 'the reread reads its first page').toBe(1);
    fireEvent.click(more());
    await act(async () => {});
    expect(drawnIds(), 'the press draws the 20 held rows').toEqual(all.slice(0, 100));
    expect(said, 'and says so').toEqual([moreShownWords(20)]);
    expect.soft(s.find.nextReads().length - reads, 'no page is read in the reread window: the cursor held is the superseded chain\'s').toBe(0);
    // Within the 100 shown, the new run on top pushes the oldest drawn run (101) below the fold, as the base does once it has
    // read its pages; the watch is of the 99 that stay within the 100 shown.
    const stay = all.slice(0, 99);
    const present = watchPresent(stay);
    const boundaries: { read: number | undefined; missing: number[]; drawn: number }[] = [];
    // Every call out at once is answered in the case's order: the page reads before the first page, or the first page first.
    // With the fix only the first page is ever out at once, so the two orders run alike; they differ on main and on the reviewed
    // tip, where the press's superseded read is out beside it (there the first page first is the order that lost 31 runs).
    for (let n = 0; n < 10 && s.find.pending() > 0; n++) {
      const out = s.find.takeAll();
      const ordered = order === 'page reads first'
        ? [...out.filter((c) => c.nextPage), ...out.filter((c) => !c.nextPage)]
        : [...out.filter((c) => !c.nextPage), ...out.filter((c) => c.nextPage)];
      for (const c of ordered) {
        await answerAsFind(c, full);
        const here = new Set(drawnIds());
        boundaries.push({ read: c.q.beforeId, missing: stay.filter((id) => !here.has(id)), drawn: here.size });
      }
    }
    await act(async () => {});
    expect.soft(boundaries.map((b) => b.missing), 'no drawn run is missing at any answer').toEqual(boundaries.map(() => []));
    expect.soft(present.missing(), 'nor at any DOM change').toEqual([]);
    expect.soft(before.missing().filter((id) => stay.includes(id)), 'nor any run drawn before the reread').toEqual([]);
    expect(s.find.nextReads().slice(reads), 'the reads are the new chain\'s: from its 50th and its 100th run').toEqual([full[49], full[99]]);
    expect(boundaries.map((b) => b.drawn), 'drawn at each answer').toEqual([100, 100, 100]);
    expect(drawnIds(), 'final: 100 of the measured 151 drawn').toEqual(full.slice(0, 100));
    expect(carriedOf(latest!)).toBe(0);
    expect(said, 'nothing more is said').toEqual([moreShownWords(20)]);
    expect(document.activeElement, 'the focus stays on Show more').toBe(more());
  }, 60_000);
});

describe('F1 control (review 5899): a page read made before the reread is superseded by it', () => {
  it('its answer of the end, after the reread\'s first page, releases no carried run and changes nothing', async () => {
    const all = range(200, 51);
    const s = await startEighty(LIVE_LEAVES, all);
    fireEvent.click(more());
    expect(drawnIds(), '100 drawn').toEqual(all.slice(0, 100));
    expect(s.find.pending(), 'the auto-load reads page three of the old chain (100 drawn >= 100 measured)').toBe(1);
    const stale = s.find.take();
    expect(stale.q.beforeId).toBe(all[99]);
    const full = [300, ...all];
    const present = watchPresent(all.slice(0, 99));
    await s.reread();
    await answerAsFind(s.find.take(), full);
    expect(carriedOf(latest!), 'the 51 runs the first page left out are carried').toBe(51);
    expect(s.find.pending(), 'the auto-load reads the new chain\'s second page').toBe(1);
    const second = s.find.take();
    expect(second.q.beforeId).toBe(full[49]);
    await answerOk(stale, all.slice(100), null);
    expect(carriedOf(latest!), 'the superseded chain\'s end releases nothing').toBe(51);
    expect(latest!.closed.kind === 'ok' && latest!.closed.next !== null, 'and leaves this chain\'s cursor').toBe(true);
    await answerAsFind(second, full);
    expect(s.find.pending(), 'the auto-load reads the third page').toBe(1);
    await answerAsFind(s.find.take(), full);
    await act(async () => {});
    expect(s.find.pending()).toBe(0);
    expect(present.missing()).toEqual([]);
    expect(drawnIds()).toEqual(full.slice(0, 100));
    expect(carriedOf(latest!)).toBe(0);
  }, 60_000);
});

describe('K2 (review 5899): two presses on Refresh while the reread\'s second page is out', () => {
  it('a carried row makes no press eligible: both presses wait on that page, as on the base, and no third page is read', async () => {
    // 150 closed, 100 held, 60 drawn. Refresh: the first page answers 50 with a cursor, so 50 are carried, and the auto-load
    // reads the second page (60 drawn >= 50 measured). Two presses while it is out: the base ignores both (60 drawn > 50
    // measured, so it waits on that page) and reads nothing more; the reviewed tip counted the carried rows, took both presses
    // (60 to 100) and, when page two brought 100 measured, read a third page (review 5899 K2).
    const all = range(250, 101);
    const s = await start(REFRESH, all.slice(0, 50), cursorAt(all[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    await answerAsFind(s.find.take(), all);
    expect(drawnIds(), '60 drawn of 100 held').toEqual(all.slice(0, 60));
    const reads = s.find.nextReads().length;
    const present = watchPresent(all.slice(0, 60));
    await s.reread();
    await answerAsFind(s.find.take(), all);
    expect(carriedOf(latest!), '50 carried').toBe(50);
    expect(s.find.pending(), 'the auto-load reads the second page').toBe(1);
    const second = s.find.take();
    const said = sayings();
    more().focus();
    fireEvent.click(more());
    fireEvent.click(more());
    await act(async () => {});
    expect(drawnIds(), 'the presses wait on that page: nothing more is drawn').toEqual(all.slice(0, 60));
    expect(said, 'and nothing is said').toEqual([]);
    expect(more().getAttribute('aria-busy')).toBe('true');
    await answerAsFind(second, all);
    await act(async () => {});
    expect(s.find.pending(), 'no third page: 60 drawn < 100 measured').toBe(0);
    expect(s.find.nextReads().slice(reads), 'one read, the base\'s, from the 50th run').toEqual([all[49]]);
    expect(carriedOf(latest!)).toBe(0);
    expect(present.missing()).toEqual([]);
    expect(drawnIds()).toEqual(all.slice(0, 60));
    expect(said, 'nothing is said').toEqual([]);
    expect(document.activeElement, 'the focus stays on Show more').toBe(more());
  }, 60_000);

  it('after the second page fails, a press with every measured row drawn does nothing, as on the base, though carried rows are undrawn', async () => {
    // 60 drawn of 70 held. Refresh: the first page answers 50 with a cursor, 20 are carried, and the auto-load's page fails. The
    // base does nothing on a press while its next page has failed with every held row drawn (60 >= 50); the reviewed tip counted
    // the 70 exposed, so the press drew 10 carried rows and said so. Try again reads the page.
    const s = await startSixty(REFRESH);
    const reads = s.find.nextReads().length;
    await s.reread();
    await answerOk(s.find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    expect(carriedOf(latest!)).toBe(20);
    await answerFail(s.find.take());
    expect(document.querySelector('.prc-fold-body .prc-retry'), 'Try again shows').not.toBeNull();
    const said = sayings();
    fireEvent.click(more());
    await act(async () => {});
    expect(drawnIds(), 'the press draws nothing').toEqual(OLD.slice(0, 60));
    expect(said, 'and says nothing').toEqual([]);
    expect(s.find.pending(), 'and reads nothing').toBe(0);
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold-body .prc-retry')!);
    expect(s.find.pending(), 'Try again reads the page').toBe(1);
    await answerOk(s.find.take(), OLD.slice(50), null);
    expect(s.find.nextReads().slice(reads), 'the failed read and Try again\'s, both from the 50th run').toEqual([OLD[49], OLD[49]]);
    expect(carriedOf(latest!)).toBe(0);
    expect(drawnIds()).toEqual(OLD.slice(0, 60));
  });
});

describe('dropping the in-flight guard is safe (F2: characterisations, green on main too)', () => {
  it('(a) a reread while a page read is in flight: the stale page changes nothing, and current paging still works', async () => {
    const s = await startSixtyInFlight();
    const stale = s.stale;
    await s.s.reread();
    expect(s.s.find.pending(), 'the reread\'s first page').toBe(1);
    const first = s.s.find.take();
    expect(first.nextPage).toBe(false);
    await answerOk(stale, OLD.slice(50), null);
    expect(drawnIds().length, 'the stale answer changes nothing').toBe(50);
    await answerOk(first, OLD.slice(0, 50), cursorAt(OLD[49]!));
    await act(async () => {});
    expect(s.s.find.pending(), 'current paging: the next eligible read is made').toBe(1);
    const page = s.s.find.take();
    expect(page.nextPage).toBe(true);
    expect(page.q.beforeId).toBe(OLD[49]);
    await answerOk(page, OLD.slice(50), null);
    const ids = drawnIds();
    expect(new Set(ids).size, 'no duplicate row').toBe(ids.length);
    expect(ids).toEqual(OLD.slice(0, 60));
    expect(s.s.find.nextReads().length, 'the stale read and the current one').toBe(2);
  });

  it('(b) while a page read is in flight, Show more and moreClosed start no second read; Try again starts one only when the page failed', async () => {
    const { s, stale } = await startSixtyInFlight();
    expect(s.find.pending()).toBe(0);
    fireEvent.click(more());
    await act(async () => { latest!.moreClosed(); });
    expect(s.find.nextReads(), 'one read is pending').toEqual([OLD[49]]);
    await answerFail(stale);
    const retry = document.querySelector<HTMLElement>('.prc-fold-body .prc-retry');
    expect(retry, 'Try again shows on the failed page').not.toBeNull();
    fireEvent.click(retry!);
    await act(async () => { latest!.moreClosed(); });
    expect(s.find.nextReads(), 'Try again starts one read, and a second caller none').toEqual([OLD[49], OLD[49]]);
    expect(s.find.pending()).toBe(1);
  });
});

/** 60 of 70 wanted: 20 drawn, two presses; the second reaches the end of page one, so the next page is in flight (taken, not answered). */
async function startSixtyInFlight(): Promise<{ s: Started; stale: FindCall }> {
  const s = await start(REFRESH, OLD.slice(0, 50), cursorAt(OLD[49]!));
  fireEvent.click(more());
  fireEvent.click(more());
  expect(s.find.pending()).toBe(1);
  const stale = s.find.take();
  expect(stale.nextPage).toBe(true);
  return { s, stale };
}

describe('the focus hand-offs', () => {
  /** 50 held with a next page, 20 drawn; Show more pressed twice, so a page read waits for the second press (60 > 50). */
  async function pressedTwice(focus: 'more' | 'outside' | 'nothing'): Promise<{ s: Started; stale: FindCall }> {
    const s = await start(REFRESH, OLD.slice(0, 50), cursorAt(OLD[49]!));
    expect(drawnIds()).toEqual(OLD.slice(0, 20));
    if (focus !== 'nothing') more().focus();
    fireEvent.click(more());
    expect(drawnIds()).toEqual(OLD.slice(0, 40));
    fireEvent.click(more());
    expect(s.find.pending()).toBe(1);
    const stale = s.find.take();
    expect(stale.nextPage).toBe(true);
    if (focus === 'outside') document.querySelector<HTMLElement>('.outside')!.focus();
    else if (focus === 'nothing') expect(document.activeElement, 'nothing is focused').toBe(document.body);
    else expect(document.activeElement).toBe(more());
    return { s, stale };
  }

  it('F4: a settled press whose rows a measured shrink took leaves the focus on the last drawn row, with nothing counted', async () => {
    const { s, stale } = await pressedTwice('more');
    const said = sayings();
    await s.reread();
    await answerOk(s.find.take(), OLD.slice(0, 30), null);
    await act(async () => {});
    expect(drawnIds()).toEqual(OLD.slice(0, 30));
    expect(moreButton(), 'Show more left').toBeNull();
    expect(document.activeElement, 'the last drawn row\'s link, not the page').toBe(lastRowLink());
    expect(lastRowLink().getAttribute('aria-label')).toBe(`Open run ${OLD[29]}`);
    expect(moreSaid(), 'the reading status is emptied and nothing is counted').toBe('');
    expect(said).toEqual([]);
    await answerOk(stale, OLD.slice(50), null);
    expect(drawnIds(), 'the stale page changes nothing').toEqual(OLD.slice(0, 30));
    expect(s.find.nextReads(), 'one next-page read in all, the press\'s').toEqual([OLD[49]]);
  });

  it('F4 no steal: with the focus on another control the same shrink leaves it there', async () => {
    const { s } = await pressedTwice('outside');
    await s.reread();
    await answerOk(s.find.take(), OLD.slice(0, 30), null);
    await act(async () => {});
    expect(drawnIds()).toEqual(OLD.slice(0, 30));
    expect(moreButton()).toBeNull();
    expect(document.activeElement).toBe(document.querySelector('.outside'));
    expect(moreSaid()).toBe('');
  });

  it('F4 nothing focused (review 5900 F2): with nothing focused the same shrink leaves the focus on the page', async () => {
    const { s } = await pressedTwice('nothing');
    await s.reread();
    await answerOk(s.find.take(), OLD.slice(0, 30), null);
    await act(async () => {});
    expect(drawnIds()).toEqual(OLD.slice(0, 30));
    expect(moreButton()).toBeNull();
    expect(document.activeElement, 'no focus was taken from nothing').toBe(document.body);
    expect(moreSaid()).toBe('');
  });

  it('fallback no steal (review 5900 F2): a focus moved to another control between the commit that drops Show more and the press\'s settle stays there', async () => {
    // Synthetic, as the early branch's case below: the first page lands outside `act`, so its passive effects run in a later task
    // than its commit, and a mutation observer moves the focus on the microtask after the commit that removed Show more.
    const { s } = await pressedTwice('more');
    await s.reread();
    const first = s.find.take();
    expect(first.nextPage).toBe(false);
    const outside = document.querySelector<HTMLElement>('.outside')!;
    const at = { said: null as string | null, active: null as Element | null };
    const mover = new MutationObserver(() => {
      if (at.said === null && moreButton() === null) { at.said = moreSaid(); at.active = document.activeElement; outside.focus(); }
    });
    mover.observe(document.body, { childList: true, subtree: true });
    observers.push(mover);
    expect(moreSaid(), 'the press waits on its page').toBe(READING_MORE);
    await outsideAct(
      () => first.resolve({ ok: true, exact: null, runs: OLD.slice(0, 30).map(hit), reviewsOf: [], next: null }),
      () => expect(moreSaid(), 'the press is settled').toBe(''),
    );
    expect(at, 'the move fell after Show more left the focus and before the press settled').toEqual({ said: READING_MORE, active: document.body });
    expect(drawnIds()).toEqual(OLD.slice(0, 30));
    expect(document.activeElement, 'the other control keeps the focus').toBe(outside);
  });

  it('a focused Show more hidden and shown again by a suspending boundary is no removal: nothing moves the focus (review 5900 F2)', async () => {
    // A boundary that suspends again hides what it shows and detaches its refs, and attaches them when it shows them again, so the
    // button's ref sees it leave while it holds the focus and then come back.
    const find = fakeFind();
    function Gate({ wait }: { wait: Promise<void> | null }): ReactNode {
      if (wait !== null) use(wait);
      return null;
    }
    const tree = (wait: Promise<void> | null): ReactNode => (
      <Suspense fallback={<p className="waiting">Waiting</p>}><Harness liveRuns={NO_LIVE} find={find.read} /><Gate wait={wait} /></Suspense>
    );
    const view = render(tree(null));
    await answerOk(find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    const button = more();
    button.focus();
    let release: () => void = () => {};
    const wait = new Promise<void>((r) => { release = r; });
    await act(async () => { view.rerender(tree(wait)); });
    expect(document.querySelector('.waiting'), 'the boundary shows its fallback').not.toBeNull();
    await act(async () => { release(); await wait; });
    await act(async () => {});
    expect(document.querySelector('.waiting'), 'the boundary shows the panel again').toBeNull();
    expect(more(), 'the same Show more').toBe(button);
    expect(document.activeElement, 'no hand-off ran').toBe(button);
    expect(moreSaid()).toBe('');
  });

  it('early branch, nothing focused (review 5900 F2): a live run folds the list while a press waits: the focus stays on the page', async () => {
    const find = fakeFind();
    const view = render(<Harness liveRuns={NO_LIVE} find={find.read} />);
    await answerOk(find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    expect(find.pending()).toBe(1);
    find.take();
    expect(document.activeElement, 'nothing is focused').toBe(document.body);
    expect(moreSaid()).toBe(READING_MORE);
    await act(async () => { view.rerender(<Harness liveRuns={[live(300)]} find={find.read} />); });
    await act(async () => {});
    expect(document.querySelector('.prc-fold-body'), 'the fold is folded').toBeNull();
    expect(document.activeElement, 'no focus was taken from nothing').toBe(document.body);
    expect(moreSaid()).toBe('');
  });

  it('early branch: a live run folds the Finished list while a press waits on its page: the fold\'s toggle takes the focus, nothing counted', async () => {
    const find = fakeFind();
    const view = render(<Harness liveRuns={NO_LIVE} find={find.read} />);
    await answerOk(find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    more().focus();
    fireEvent.click(more());
    fireEvent.click(more());
    expect(find.pending()).toBe(1);
    const stale = find.take();
    expect(stale.nextPage).toBe(true);
    expect(document.activeElement).toBe(more());
    const said = sayings();
    await act(async () => { view.rerender(<Harness liveRuns={[live(300)]} find={find.read} />); });
    await act(async () => {});
    expect(document.querySelector('.prc-fold-body'), 'the fold is folded').toBeNull();
    expect(document.activeElement, 'the fold\'s toggle takes the focus').toBe(foldToggle());
    expect(moreSaid()).toBe('');
    expect(said).toEqual([]);
    expect(find.nextReads(), 'one next-page read, the press\'s').toEqual([OLD[49]]);
  });

  it('early branch no steal (review 5899 F4): a focus moved to another control between the fold\'s commit and the press\'s settle stays there', async () => {
    // Synthetic: a mutation observer moves the focus on the microtask after the commit that removed Show more, before the passive
    // effect settles the press. Inside `act` React runs the passive effects in the commit's own task, so the live run arrives as
    // a fleet frame does, outside `act`: a state update React's scheduler renders, with the passive effects in a later task. The
    // case waits for the settle's own sign (the reading status emptied). Real key and pointer timing in that gap is unmeasured.
    const find = fakeFind();
    let setLive: (runs: readonly RunSummary[]) => void = () => {};
    function LiveHarness(): ReactNode {
      const [runs, set] = useState<readonly RunSummary[]>(NO_LIVE);
      setLive = set;
      return <Harness liveRuns={runs} find={find.read} />;
    }
    render(<LiveHarness />);
    await answerOk(find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    more().focus();
    fireEvent.click(more());
    fireEvent.click(more());
    expect(find.pending()).toBe(1);
    find.take();
    expect(document.activeElement).toBe(more());
    const outside = document.querySelector<HTMLElement>('.outside')!;
    const at = { said: null as string | null, active: null as Element | null };
    const mover = new MutationObserver(() => {
      if (at.said === null && document.querySelector('.prc-fold-body') === null) {
        at.said = moreSaid();
        at.active = document.activeElement;
        outside.focus();
      }
    });
    mover.observe(document.body, { childList: true, subtree: true });
    observers.push(mover);
    expect(moreSaid(), 'the press waits on its page').toBe(READING_MORE);
    const said = sayings();
    // The reading status is emptied only by the press's settle (its early branch says nothing), so this waits for the settle.
    await outsideAct(() => setLive([live(300)]), () => expect(moreSaid(), 'the press is settled').toBe(''));
    // Recorded at the move, so a scheduler that ran the settle first would make this red rather than the case vacuous (review 5900).
    expect(at, 'the move fell after Show more left the focus and before the press settled').toEqual({ said: READING_MORE, active: document.body });
    expect(document.querySelector('.prc-fold-body'), 'the fold is folded').toBeNull();
    expect(document.activeElement, 'the other control keeps the focus').toBe(outside);
    expect(moreSaid()).toBe('');
    expect(said).toEqual([]);
  });
});

// REVIEW 5900 F1 AND F3: A PRESS THAT DREW CARRIED ROWS, SETTLED EARLY. 300 old closed runs, 120 drawn of 150 held; 25 runs leave
// the live frame, and the reread's three pages leave 25 old runs carried below the 150 measured. Press 1 draws to 140; press 2
// draws to 160, 10 of them carried, and waits on the page from run 276. That press then settles early, by a failed page or by
// the fold closing. The base cuts a settled press back to the rows it measured (150). The rows a press drew stay on screen here,
// but every paging decision reads the base's own count, so each action starts the read the base starts, at the same press. Each
// case records, per action, the page reads it started and Show more's busy flag (PAGING, which must be the base's, measured by
// running these cases on the base's product files) and the rows on screen and the status (SCREEN, which differ from the base's
// by the 10 carried rows kept: the base's are in the comment beside each). Fix round 3's tip read run 226's page one press
// earlier than the base in both cases.
describe('review 5900: a press that drew carried rows and settled early pages as the base does', () => {
  const OLD300 = range(400, 101);
  const LEAVING = range(525, 501);
  const LEAVE25: Trigger = { name: '25 runs leave the live frame', live: LEAVING.map(live), top: LEAVING };
  const ALL = [...LEAVING, ...OLD300];

  interface Step { readonly action: string; readonly reads: string; readonly busy: string; readonly drawn: number; readonly said: string }
  async function carried(): Promise<{ s: Started; step: (action: string) => void; trace: Step[] }> {
    const s = await start(LEAVE25, OLD300.slice(0, 50), cursorAt(OLD300[49]!));
    for (let n = 0; n < 10 && drawnIds().length < 120; n++) {
      fireEvent.click(more());
      while (s.find.pending() > 0) await answerAsFind(s.find.take(), OLD300);
    }
    expect(drawnIds()).toEqual(OLD300.slice(0, 120));
    await s.reread();
    while (s.find.pending() > 0) await answerAsFind(s.find.take(), ALL);
    expect(s.find.nextReads().slice(-2), 'the reread\'s auto-load read the pages from runs 376 and 326').toEqual([376, 326]);
    expect(carriedOf(latest!), '25 old runs are carried below the 150 measured').toBe(25);
    expect(drawnIds()).toEqual(ALL.slice(0, 120));
    const trace: Step[] = [];
    let seen = s.find.nextReads().length;
    const step = (action: string): void => {
      const reads = s.find.nextReads().slice(seen);
      seen += reads.length;
      trace.push({ action, reads: reads.length === 0 ? '-' : reads.join(','), busy: moreButton()?.getAttribute('aria-busy') ?? 'gone',
        drawn: drawnIds().length, said: moreSaid() });
    };
    return { s, step, trace };
  }
  const paging = (trace: readonly Step[]): string[] => trace.map((t) => `${t.action}: reads ${t.reads}, busy ${t.busy}`);
  const screenOf = (trace: readonly Step[]): string[] => trace.map((t) => `${t.action}: ${t.drawn} drawn, "${t.said}"`);
  async function pressAndAnswer(s: Started, step: (action: string) => void, action: string): Promise<void> {
    fireEvent.click(more());
    await act(async () => {});
    step(action);
    while (s.find.pending() > 0) {
      await answerAsFind(s.find.take(), ALL);
      step(`${action}, its page lands`);
    }
  }

  it('a failed page, then Try again: the next page is read at the press the base reads it', async () => {
    const { s, step, trace } = await carried();
    fireEvent.click(more());
    await act(async () => {});
    step('press 1');
    fireEvent.click(more());
    await act(async () => {});
    step('press 2');
    await answerFail(s.find.take());
    step('its page fails');
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold-body .prc-retry')!);
    await act(async () => {});
    step('Try again');
    await answerAsFind(s.find.take(), ALL);
    step('its page lands');
    for (const n of [3, 4, 5]) await pressAndAnswer(s, step, `press ${n}`);
    expect(paging(trace)).toEqual([
      'press 1: reads -, busy false',
      'press 2: reads 276, busy true',
      'its page fails: reads -, busy false',
      'Try again: reads 276, busy false',
      'its page lands: reads -, busy false',
      'press 3: reads -, busy false',
      'press 4: reads -, busy false',
      'press 5: reads 226, busy true',
      'press 5, its page lands: reads -, busy false',
    ]);
    expect(screenOf(trace)).toEqual([
      'press 1: 140 drawn, "20 more finished runs shown"', //                                  base: the same
      'press 2: 160 drawn, "Reading more finished runs…"', //                                  base: 150
      'its page fails: 160 drawn, "20 more finished runs shown"', //                           base: 150, "10 more"
      'Try again: 160 drawn, "20 more finished runs shown"', //                                base: 150, "10 more"
      'its page lands: 160 drawn, "20 more finished runs shown"', //                           base: 150, "10 more"
      'press 3: 170 drawn, "10 more finished runs shown"', //                                  base: 170, "20 more"
      'press 4: 190 drawn, "20 more finished runs shown"', //                                  base: the same
      'press 5: 200 drawn, "Reading more finished runs…"', //                                  base: the same
      'press 5, its page lands: 210 drawn, "20 more finished runs shown"', //                  base: the same
    ]);
  }, 60_000);

  it('the fold closed while the press waits, its page landing, the fold opened: the next page is read at the press the base reads it', async () => {
    const { s, step, trace } = await carried();
    fireEvent.click(more());
    await act(async () => {});
    step('press 1');
    fireEvent.click(more());
    await act(async () => {});
    step('press 2');
    fireEvent.click(foldToggle());
    await act(async () => {});
    step('the fold is closed');
    await answerAsFind(s.find.take(), ALL);
    step('its page lands');
    fireEvent.click(foldToggle());
    await act(async () => {});
    step('the fold is opened');
    for (const n of [3, 4, 5]) await pressAndAnswer(s, step, `press ${n}`);
    expect(paging(trace)).toEqual([
      'press 1: reads -, busy false',
      'press 2: reads 276, busy true',
      'the fold is closed: reads -, busy gone',
      'its page lands: reads -, busy gone',
      'the fold is opened: reads -, busy false',
      'press 3: reads -, busy false',
      'press 4: reads -, busy false',
      'press 5: reads 226, busy true',
      'press 5, its page lands: reads -, busy false',
    ]);
    expect(screenOf(trace)).toEqual([
      'press 1: 140 drawn, "20 more finished runs shown"', //                                  base: the same
      'press 2: 160 drawn, "Reading more finished runs…"', //                                  base: 150
      'the fold is closed: 0 drawn, ""', //                                                    base: the same
      'its page lands: 0 drawn, ""', //                                                        base: the same
      'the fold is opened: 160 drawn, ""', //                                                  base: 150
      'press 3: 170 drawn, "10 more finished runs shown"', //                                  base: 170, "20 more"
      'press 4: 190 drawn, "20 more finished runs shown"', //                                  base: the same
      'press 5: 200 drawn, "Reading more finished runs…"', //                                  base: the same
      'press 5, its page lands: 210 drawn, "20 more finished runs shown"', //                  base: the same
    ]);
  }, 60_000);
});

// REVIEW 5900: THE ROWS A CUT-BACK KEEPS. A run leaves the live frame, so the reread's first page (run 300, then 49 old runs) leaves
// the 50th old run carried. A press from 40 draws to 51, that one carried run included, and waits on the next page, which fails:
// rejected, or answered without runs. The press is cut back to the 50 measured, as the base cuts it, and the 51 drawn stay. The
// carry is kept through the failure either way. Try again's page returns that run and answers the end: every exposed run is then
// on screen, so Show more is gone (the base, holding 50 drawn, still shows it, and its next press draws that run).
describe.each([
  { how: 'rejected', fail: (c: FindCall) => answerFail(c) },
  { how: 'answered without runs', fail: (c: FindCall) => act(async () => { c.resolve({ ok: false, error: 'unavailable' }); }) },
])('review 5900: a cut-back keeps the rows its press drew (the page $how)', ({ fail }) => {
  it('the carry stays through the failure, and with every exposed row on screen Show more is gone', async () => {
    const leave = TRIGGERS[0]!;
    const s = await start(leave, OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    expect(drawnIds()).toEqual(OLD.slice(0, 40));
    await s.reread();
    await answerOk(s.find.take(), [300, ...OLD.slice(0, 49)], cursorAt(OLD[48]!));
    expect(carriedOf(latest!), 'the 50th old run is carried').toBe(1);
    fireEvent.click(more());
    await act(async () => {});
    expect(drawnIds(), 'the press draws the carried run too').toEqual([300, ...OLD.slice(0, 50)]);
    const page = s.find.take();
    expect(page.q.beforeId).toBe(OLD[48]);
    await fail(page);
    expect(carriedOf(latest!), 'a failed page keeps the carry').toBe(1);
    expect(drawnIds(), 'the rows the press drew stay').toEqual([300, ...OLD.slice(0, 50)]);
    expect(moreSaid()).toBe(moreShownWords(11));
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold-body .prc-retry')!);
    await answerOk(s.find.take(), [OLD[49]!], null);
    expect(carriedOf(latest!)).toBe(0);
    expect(drawnIds()).toEqual([300, ...OLD.slice(0, 50)]);
    expect(moreButton(), 'every exposed row is on screen and no page is left: no Show more').toBeNull();
    expect(s.find.nextReads(), 'the failed page, then Try again\'s').toEqual([OLD[48], OLD[48]]);
  });
});

// REVIEW 5900 F2 (M5): the programme changes while a page read of the old one is out. The old page's answer, before or after the
// new programme's first page, changes nothing of the new one: a page lands only on the read chain it was asked from.
describe.each(['before', 'after'] as const)('a page of another programme, answered %s the new first page', (when) => {
  it('lands on nothing', async () => {
    const find = fakeFind();
    const view = render(<Harness liveRuns={NO_LIVE} find={find.read} />);
    await answerOk(find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    fireEvent.click(more());
    fireEvent.click(more());
    const stale = find.take();
    expect(stale.nextPage).toBe(true);
    expect(stale.q.program).toBe('prog-a');
    await act(async () => { view.rerender(<Harness liveRuns={NO_LIVE} find={find.read} slug="prog-b" />); });
    const first = find.take();
    expect(first.q.program).toBe('prog-b');
    const B = range(900, 851);
    if (when === 'before') await answerOk(stale, OLD.slice(50), null);
    await answerOk(first, B, cursorAt(B[49]!));
    if (when === 'after') await answerOk(stale, OLD.slice(50), null);
    await act(async () => {});
    expect(exposedIds(latest!), 'only the new programme\'s first page').toEqual(B);
    expect(carriedOf(latest!)).toBe(0);
    expect(latest!.closed.kind === 'ok' && latest!.closed.next, 'the new chain\'s cursor').toEqual(cursorAt(B[49]!));
  });
});

// REVIEW 6143 F3 (PG1): a first page that fails for another programme keeps nothing of the one held: the held rows are prog-a's, so
// the new programme's read is the failed line, never prog-a's rows under prog-b's heading.
describe('review 6143 F3: a failed first page of another programme keeps nothing', () => {
  it('PG1: the held answer of prog-a is not kept through prog-b\'s failed first page', async () => {
    const find = fakeFind();
    const view = render(<Harness liveRuns={NO_LIVE} find={find.read} />);
    await answerOk(find.take(), OLD.slice(0, 50), cursorAt(OLD[49]!));
    expect(latest!.closed.kind).toBe('ok');
    await act(async () => { view.rerender(<Harness liveRuns={NO_LIVE} find={find.read} slug="prog-b" />); });
    const first = find.take();
    expect(first.q.program).toBe('prog-b');
    await answerFail(first);
    expect(latest!.closed.kind, 'the held rows are another programme\'s: the read fails').toBe('failed');
    expect(drawnIds(), 'no row of prog-a is drawn under prog-b').toEqual([]);
  });
});

// REVIEW 5971 F3: THE ROWS KEPT FAR ABOVE THE PRESS COUNT (the reviewer's schedules S11 and S12). 300 closed runs, 200 drawn, and the
// auto-load's read of the fifth page out. A press to 220 waits on it, then Refresh: the new first page carries the 150 runs below
// it, the stale fifth page lands on nothing, the new second page fails, and Try again's page lands. The press count is cut back to
// the 50 measured, as the base cuts it, while the 200 rows drawn stay. S12 then settles a second press early: press 3 waits on a
// page that fails, and Try again's page lands. Each case asserts two things only. The reads equal the base's at every action: the
// next page's cursor, the finds left unanswered and Show more's busy flag (PAGING, measured by running these cases on the base's
// product files; a press the base takes is taken here too, or every later read would move by a press). No drawn row leaves the page,
// since no page proves a run gone, and from the press where the base's rows catch up the rows are the base's. What a press says, and
// whether it draws a row while `kept` stands above the press count, is not asserted (review 5971 F4, a known limit).
describe('review 5971: the rows a cut-back kept stay while the reads follow the base\'s press count', () => {
  const L = range(1300, 1001);

  interface Step { readonly action: string; readonly reads: string; readonly busy: string; readonly pending: number; readonly drawn: number }
  /** Every drawn id that some DOM change left off the page from the moment this is called (the fold stays open throughout). */
  function watchLost(): { lost: () => number[] } {
    const seen = new Set(drawnIds());
    const lost = new Set<number>();
    const watch = new MutationObserver(() => {
      const here = new Set(drawnIds());
      for (const id of seen) if (!here.has(id)) lost.add(id);
      for (const id of here) seen.add(id);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    observers.push(watch);
    return { lost: () => [...lost] };
  }
  async function keptAboveShown(): Promise<{ s: Started; step: (action: string) => void; trace: Step[]; lost: () => number[] }> {
    const s = await start(REFRESH, L.slice(0, 50), cursorAt(L[49]!));
    for (let n = 0; n < 30 && drawnIds().length < 200; n++) {
      fireEvent.click(more());
      await act(async () => {});
      if (drawnIds().length >= 200) break;
      while (s.find.pending() > 0) await answerAsFind(s.find.take(), L);
    }
    expect(drawnIds()).toEqual(L.slice(0, 200));
    expect(s.find.nextReads(), 'the fifth page\'s read is out').toEqual([1251, 1201, 1151, 1101]);
    expect(s.find.pending()).toBe(1);
    const trace: Step[] = [];
    let seen = s.find.nextReads().length;
    const step = (action: string): void => {
      const reads = s.find.nextReads().slice(seen);
      seen += reads.length;
      trace.push({ action, reads: reads.length === 0 ? '-' : reads.join(','), busy: moreButton()?.getAttribute('aria-busy') ?? 'gone',
        pending: s.find.pending(), drawn: drawnIds().length });
      expect(drawnIds(), `${action}: the rows drawn are the newest, in order`).toEqual(L.slice(0, drawnIds().length));
    };
    const { lost } = watchLost();
    fireEvent.click(more());
    await act(async () => {});
    step('press to 220');
    await s.reread();
    step('Refresh');
    const stale = s.find.take();
    await answerAsFind(s.find.take(), L);
    step('the first page lands');
    expect(carriedOf(latest!), 'the 150 runs below the first page are carried').toBe(150);
    await answerAsFind(stale, L);
    step('the stale fifth page lands');
    await answerFail(s.find.take());
    step('page 2 fails');
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold-body .prc-retry')!);
    await act(async () => {});
    step('Try again');
    await answerAsFind(s.find.take(), L);
    step('its page lands');
    return { s, step, trace, lost };
  }
  async function pressAndAnswer(s: Started, step: (action: string) => void, action: string): Promise<void> {
    fireEvent.click(more());
    await act(async () => {});
    step(action);
    while (s.find.pending() > 0) {
      await answerAsFind(s.find.take(), L);
      step(`${action}, its page lands`);
    }
  }
  const paging = (trace: readonly Step[]): string[] => trace.map((t) => `${t.action}: reads ${t.reads}, busy ${t.busy}, ${t.pending} out`);
  const SETTLED_ONCE = [
    'press to 220: reads -, busy true, 1 out',
    'Refresh: reads -, busy true, 2 out',
    'the first page lands: reads 1251, busy true, 1 out',
    'the stale fifth page lands: reads -, busy true, 1 out',
    'page 2 fails: reads -, busy false, 0 out',
    'Try again: reads 1251, busy false, 1 out',
    'its page lands: reads -, busy false, 0 out',
  ];

  it('S11: presses after one early settle read the pages the base reads, at its presses, and take no row away', async () => {
    const { s, step, trace, lost } = await keptAboveShown();
    for (let n = 1; n <= 12; n++) await pressAndAnswer(s, step, `press ${n}`);
    expect(paging(trace)).toEqual([
      ...SETTLED_ONCE,
      'press 1: reads -, busy false, 0 out',
      'press 2: reads -, busy false, 0 out',
      'press 3: reads 1201, busy true, 1 out',
      'press 3, its page lands: reads -, busy false, 0 out',
      'press 4: reads -, busy false, 0 out',
      'press 5: reads 1151, busy false, 1 out',
      'press 5, its page lands: reads -, busy false, 0 out',
      'press 6: reads -, busy false, 0 out',
      'press 7: reads -, busy false, 0 out',
      'press 8: reads 1101, busy true, 1 out',
      'press 8, its page lands: reads -, busy false, 0 out',
      'press 9: reads -, busy false, 0 out',
      'press 10: reads 1051, busy false, 1 out',
      'press 10, its page lands: reads -, busy false, 0 out',
      'press 11: reads -, busy false, 0 out',
      'press 12: reads -, busy false, 0 out',
    ]);
    expect(lost(), 'no page proved a run gone, so no drawn row left the page').toEqual([]);
    // The base drops to 50 rows at the first page and draws 20 a press from there; from press 9 its rows are these.
    expect(trace.slice(-4).map((t) => t.drawn), 'press 10 to press 12: the base\'s rows').toEqual([250, 250, 270, 290]);
  }, 60_000);

  it('S12: a second early settle while the rows kept stand keeps them, and the reads stay the base\'s', async () => {
    const { s, step, trace, lost } = await keptAboveShown();
    for (const n of [1, 2]) await pressAndAnswer(s, step, `press ${n}`);
    fireEvent.click(more());
    await act(async () => {});
    step('press 3');
    await answerFail(s.find.take());
    step('its page fails');
    fireEvent.click(document.querySelector<HTMLElement>('.prc-fold-body .prc-retry')!);
    await act(async () => {});
    step('Try again');
    await answerAsFind(s.find.take(), L);
    step('its page lands');
    for (let n = 4; n <= 10; n++) await pressAndAnswer(s, step, `press ${n}`);
    expect(paging(trace)).toEqual([
      ...SETTLED_ONCE,
      'press 1: reads -, busy false, 0 out',
      'press 2: reads -, busy false, 0 out',
      'press 3: reads 1201, busy true, 1 out',
      'its page fails: reads -, busy false, 0 out',
      'Try again: reads 1201, busy false, 1 out',
      'its page lands: reads -, busy false, 0 out',
      'press 4: reads -, busy false, 0 out',
      'press 5: reads -, busy false, 0 out',
      'press 6: reads 1151, busy true, 1 out',
      'press 6, its page lands: reads -, busy false, 0 out',
      'press 7: reads -, busy false, 0 out',
      'press 8: reads 1101, busy false, 1 out',
      'press 8, its page lands: reads -, busy false, 0 out',
      'press 9: reads -, busy false, 0 out',
      'press 10: reads -, busy false, 0 out',
    ]);
    expect(lost(), 'no page proved a run gone, so no drawn row left the page').toEqual([]);
    // The base drops to 50 rows at the first page; from press 9 its rows are these.
    expect(trace.slice(-2).map((t) => t.drawn), 'press 9 and press 10: the base\'s rows').toEqual([220, 240]);
  }, 60_000);
});
