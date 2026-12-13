# Finished rereads: drawn rows through a refill, and the focus through a shrink (task note)

Desktop polish wave 244, run 5877, plan task 6e (`runs-claims-review-round-3-carries`) in
`docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`, as committed on `main` at `2a5cda561b`. Built on `main` at
`4e55247441`, which holds #4318 (`b831e6a90c`) and #4816 (`2a5cda561b`). No deviation number was assigned, and this wave found
no deviation from the plan.

## In short

Both reported edges reproduce on the base. A passive reread of the closed runs (a run leaves the live frame, or Refresh)
replaced every held row with the new first page, so Finished rows drawn past the first 50 vanished until the panel's
auto-load read the next page and brought them back. A reread that shrank the list, or failed, could take away a focused Show
more, and the focus fell to the page. The fix keeps the one read owner, `useClosedWaves` in `ProgrammeRuns.tsx`: it holds
the rows a reread cannot yet prove gone until its refill resolves, and drops them at once when the read measures the end.
`RunsPanel.tsx` hands the focus of a Show more that left to the nearest surviving control in the Finished section. Neither
path writes the status, so a passive reread or refill announces nothing. `StuckBand.tsx` changes one comment.

## The causes

- **The drop.** `useClosedWaves` re-reads the first page whenever its key moves (the programme's open run ids) or on Refresh,
  and the answer replaced `runs`. With 60 rows drawn from two pages, the first page's answer left 50 held, so the panel drew
  50 and marked Show more busy (`shown` 60 is past what was held). Its auto-load effect then read the next page from the new
  cursor, and the rows came back. Measured in jsdom: 60, then 50, then 60, with nothing said.
- **The focus.** Show more renders only while more rows remain. A reread that answers no more than what is drawn (or a failed
  reread, which replaces the fold body with the failed line) unmounts it. Nothing moved the focus, so a focused Show more left
  it on the page. The press path already moved focus to the first new row, but only when a press was recorded.

## The fix

- **`useClosedWaves` (`ProgrammeRuns.tsx`).** Beside the read it holds a `carry`: when a reread's first page has a next cursor
  and holds fewer runs than were exposed before, the exposed runs the page did not return are carried, with the earlier count
  as the target. The hook exposes the measured runs, then the carried ones, up to that count, so the drawn rows stay. An
  effect in the hook reads the next page through the same function `more()` uses, with no press, until the measured runs reach
  the target or the pages end; then the carry is dropped and only what the read measured is exposed. A first page that answers
  the end (`next: null`) carries nothing: the read proves the rest gone, so a genuine shrink drops at once. A refill page that
  fails keeps the carry (nothing is proven gone) and sets the existing failed line, and its Try again resumes the refill. A
  synchronous in-flight guard stops the panel's auto-load and the hook's refill from reading the same page twice in one
  commit. With no carry the exposed read is the state's own object, so row identities and render counts are as before.
- **`RunsPanel.tsx`.** Show more takes a stable callback ref. React detaches a ref before it removes the node, so when the ref
  is detached while the button is the active element, the panel records that the focus left with it. After the commit, with
  no press recorded, a layout effect moves the focus to the nearest control the Finished section still has: Try again on a
  failed line, else the last drawn row's run link, else the fold's toggle. It moves the focus only when it is on the page
  (nothing focused, or a removed node); a focus anywhere else is never moved. A recorded press still settles through
  `settle`, the one decider from task 6f, which moves focus to the first new row as before and falls back to the same helper
  when that row is not there.
- **`StuckBand.tsx`.** The `StuckRow` comment named the programme page as a caller. The Runs & claims tab's Runs panel draws a
  stuck row's Abandon itself, so the comment now names the Stuck band alone.

There is no new route, fetch, poll, timer, button, operator action, word or layout. Task 6f's press ordering, the one stable
polite region with a fresh node per saying, the partial-failure count, Try again, and cancellation are unchanged.

## Evidence

Every run is through `ccrc test` from `pwa/`, with package-local binaries and bounded workers. The real-Chrome runs used the
Playwright Chromium build (`CCRC_CHROME` pointed at it), since the default Chrome path is absent on this box.

**Red first, on the unchanged base** (`4e55247441` product code):

- `test/finished-reread.test.tsx` (new, `--maxWorkers=2`): 20 cases, 8 red and 12 green. Each edge runs once per trigger
  (a run leaves the live frame, Refresh).
  - Red: the drawn rows survive the reread (`expected 50 to be greater than or equal to 60`, and Show more read busy); a
    refill page that fails keeps the drawn rows, both at the failure and while Try again re-reads (`expected 50 …`); Show
    more removed by a shrink hands the focus to the last drawn row's link, and a failed reread hands it to Try again (both
    `expected <body> not to be <body>`).
  - Green, and they must stay green: a first page that answers the end drops to exactly what it measured; a refill that
    answers the end leaves exactly what was measured, with no obsolete row; no focus is taken from the fold toggle, from a
    control outside the panel, or when nothing is focused; a focused Show more that stays on the page keeps the focus at
    the first page's answer and at the refill's.
- `browser/programme-runs-tab.browser.test.ts`, two new cases (`--maxWorkers=1`): a passive reread sent as a runs frame on
  the fleet socket, with the refill page held until released, was red at `expected 50 to be greater than or equal to 60`.
  A shrink that removed a focused Show more was red at `the focus fell to the page`. The other 16 cases in the file were
  green.

**After the fix** (`1c47801e23`):

- `test/finished-reread.test.tsx`, `test/runs-claims-tab.test.tsx` and `test/programme-runs-answered.test.tsx`: 78 of 78.
  Every task 6e case is green, and so is every task 6f case (press ordering, status per press, partial failure,
  cancellation, keyboard focus to the first new row).
- Neighbouring files (every other `test/programme*`, `test/runs*` and `test/stuck*` file, `app-lazy`,
  `item-summary-surfaces` and `control-census`): 23 files, 697 tests, all green.
- `tsc --noEmit -p .` in `pwa/`: clean.
- `browser/programme-runs-tab.browser.test.ts`: 18 of 18 in real Chrome, both task 6e cases included. The keyboard case
  (Enter past every page boundary, the focus kept on Show more while a page reads and ending on the first new row) and the
  task 6f scripted-press case are unchanged and green.

**At the pushed tip** (after `da2af7f5b6`, which drops one focus hand-off the implementer added to `settle`'s early branch;
it had no test, and neither a failed page nor a closed fold removes a focused Show more there):

- The three focused files: 78 of 78 again.
- The pwa census files and the guards that read the browser folder (15 files, 204 tests): 202 passed. The two failures were
  `markup-census` cases that timed out at 5 s while the box's load average was about 25 on 16 cores, alone as well; with a
  60 s per-case limit the file passed 11 of 11.
- `anchors`, `citations`, `delegation-census`, `hibernate-census` (67 of 67), `topology-clean` and `deviation-refs` (100 of 100, local).
- `browser/programme-runs-tab.browser.test.ts`: 18 of 18, with the load average about 3 when the run started. Two earlier
  runs at the same tip, at load averages of about 25 and 9, failed only the two 200-run draw-budget cases. Every Show more
  press was slow there, the first ones too, which read no page: 200 to 620 ms, and 108 to 290 ms. That is the
  load-dependence task 6h measured; at that time a press cost 87 to 111 ms on a quiet box. No budget was changed.

**What a guard's red case is.** Each new guard was measured red on the unchanged base, as listed. The cases that guard against
over-retention and against stealing focus were measured green on the base, and must stay green.

## Limits

- The evidence is DOM and keyboard focus in jsdom and in headless Chrome. Nothing here measured actual speech from a screen
  reader, and nothing was tried signed in on an installed console. "Says nothing" means no node was added to the status region.
- The reread is triggered in jsdom by re-rendering with a different live list or calling the view's reload, and in Chrome by
  a runs frame on the fleet socket. Refresh in Chrome was not driven.
- While a refill is pending, the rows it has not yet measured are drawn as they were last read. A run that was really deleted
  stays drawn until the refill measures past it or reaches the end of the pages.
- The refill reads as many pages as were held before the reread, even while the Finished fold is closed. Before this change,
  a closed fold read no next page until it was opened and paged again. It is the same page read, from the same owner, as
  the auto-load would make on reopening, and it keeps the closed fold's count from dropping and coming back.
- Other browsers, human key timing and the other Runs & claims carry tickets were not in scope.
