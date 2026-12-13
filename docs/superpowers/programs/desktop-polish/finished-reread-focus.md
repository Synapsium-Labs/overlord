# Finished rereads: drawn rows through a reread, and the focus through a shrink (task note)

Desktop polish wave 244, run 5877, plan task 6e (`runs-claims-review-round-3-carries`) in
`docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`, as committed on `main` at `2a5cda561b`. Built on `main` at
`4e55247441`, which holds #4318 (`b831e6a90c`) and #4816 (`2a5cda561b`). No deviation number was assigned, and this wave found
no deviation from the plan. Fix round 1 answers review 5886 (findings F1 to F8) under the coordinator's call 5355.

## In short

Both reported edges reproduce on the base. A passive reread of the closed runs (a run leaves the live frame, or Refresh)
replaced every held row with the new first page, so Finished rows drawn past the first 50 vanished until the panel's
auto-load read the next page and brought them back. A reread that shrank the list, or failed, could take away a focused Show
more, and the focus fell to the page.

The fix keeps the one read owner, `useClosedWaves` in `ProgrammeRuns.tsx`. When a reread's first page has a next cursor and
leaves out rows that were exposed before, it keeps those rows on screen, at the end of the list, until a page read proves
them or reaches the end of the pages. A first page that answers the end drops them at once. **The kept rows never read a
page.** Every next-page read is still the panel's own auto-load or Try again. The auto-load compares the drawn count with the
rows actually measured, never the kept ones, so it reads at exactly the moments the base read (fix round 1, F1).

`RunsPanel.tsx` hands the focus of a Show more that left to the nearest surviving control in the Finished section. Neither
path writes the status, so a passive reread announces nothing. `StuckBand.tsx` changes one comment.

## The causes

- **The drop.** `useClosedWaves` re-reads the first page whenever its key moves (the programme's open run ids) or on Refresh,
  and the answer replaced `runs`. With 60 rows drawn from two pages, the first page's answer left 50 held, so the panel drew
  50 and marked Show more busy (`shown` 60 is past what was held). Its auto-load effect then read the next page from the new
  cursor, and the rows came back. Measured in jsdom: 60, then 50, then 60, with nothing said.
- **The focus.** Show more renders only while more rows remain. A reread that answers no more than what is drawn (or a failed
  reread, which replaces the fold body with the failed line) unmounts it. Nothing moved the focus, so a focused Show more left
  it on the page. The press path already moved focus to the first new row, but only when a press was recorded and that row
  was there.

## The fix

- **`useClosedWaves` (`ProgrammeRuns.tsx`): a carry, on screen only.**
  - **When it is made.** A reread's first page with a next cursor, which leaves out at least one run that was exposed before,
    carries those runs, with the earlier exposed count as the target. A first page of the same length counts too: a newly
    closed run that pushes one old run off the first page carries that old run.
  - **What is exposed.** The measured runs, then the carried runs the measured ones do not hold, uncut. The `ok` read gains an
    optional `carried` count of the runs at the end that are carried, not measured. With no carry, the exposed read is the
    state's own object, so row identities and render counts are as before.
  - **How it ends.** A page read that lands with no next cursor, or that brings the measured runs to the target, resolves the
    carry. Then only what the read measured is exposed, so a run that was really removed goes. A failed page keeps the carry.
    A first page that answers the end carries nothing.
  - **What it does not do.** The hook makes no page read of its own.
- **`RunsPanel.tsx`: eligibility on the measured rows.** The auto-load's condition is the base's, with the drawn count
  compared with the rows of the measured runs (`measuredRows`). It is the same as before whenever nothing is carried, so a
  carry neither adds a read nor removes one. Everything that draws (the drawn rows, Show more, its `aria-busy`) reads the
  exposed rows.
- **`RunsPanel.tsx`: the focus.**
  - **The record.** Show more takes a stable callback ref. React detaches a ref before it removes the node, so when the ref
    is detached while the button is the active element, the panel records that the focus left with it. An attach clears the
    record.
  - **Where it is consumed.** With no press recorded, the layout effect of the commit that removed the button hands the focus
    on. With a press recorded, `settle` (task 6f's one decider) reads and clears the record when that press settles. A press's
    button stays while its page is awaited, and a fold that closes or a reread that fails settles the press in the commit that
    removed the button. In `settle`'s early branch (a closed fold or a failed page) it hands the focus on too. Otherwise, when
    the row it wanted to focus is not there, it falls back to the same hand-off.
  - **Where the focus goes.** The nearest control the Finished section still has (`focusSurvivor`): Try again on a failed
    line, else the last drawn row's run link, else the fold's toggle.
  - **No stealing.** A focus that was anywhere else when the button went never sets the record, so it is never moved.
- **`StuckBand.tsx`.** The `StuckRow` comment named the programme page as a caller. The Runs & claims tab's Runs panel draws a
  stuck row's Abandon itself, so the comment now names the Stuck band alone.

There is no new route, fetch, poll, timer, button, operator action, word or layout, and no page read in a state where the base
made none. Task 6f's press ordering, the one stable polite region with a fresh node per saying, the partial-failure count, Try
again and cancellation are unchanged.

### What fix round 1 changed, and why (review 5886)

| Finding | Ruling (call 5355) | What changed |
|---|---|---|
| F1: the hook's refill read pages the base did not (20 drawn of 50; fold closed; another tab) | No next-page request where the landed path makes none | The refill effect is deleted; the panel's auto-load counts measured rows only |
| F2: the in-flight guard and its reset had no red case | Pin them, or remove them with evidence | Removed: with the refill gone the page-read callers are the base's again, and the base's `more === 'reading'` guard governs. Two characterisations pin it: a superseding reread, and a press or Try again during a page read |
| F3: the carry's stop term had no red case | Prove it with a non-null cursor at the target | Pinned: one page read reaching the target with a next cursor, a carried run it did not return is gone, and no further read |
| F4: the press-path hand-off had no red case | Drive a real focus, a pending press and a shrink with no first new row | Pinned, with its no-steal twin |
| F5: a new run displaced the last carried row; Show more busy (advisory) | Measure; address only within F1 and task 6e | The exposure is no longer cut, so no old row leaves (measured below). Show more is busy then because the base's own auto-load reads that page at that moment |
| F6: `focusSurvivor`'s on-the-page check had no red case | Pin it, or remove it | Removed: the record is set only when the removed button held the focus, and it is consumed in that commit (or, with a press waiting, when the press settles, which a removal of its button forces at once) |
| F7: the ref comment claimed an effect no test showed | Remove or narrow | Reworded to what is true |
| F8: the carry's length term had no red case | Pin it, if it stays | Replaced by "the first page leaves out a run exposed before", pinned by a new run pushing an old run off a same-length first page |

The removed settle-early-branch hand-off of `da2af7f5b6` is back, because review 5886 found the schedule that reaches it. A
press waits on its page while Show more holds the focus, and a live run arriving folds the Finished list: the fold follows
`finishedStartsOpen` until the operator toggles it. It is now pinned by its own case.

## Evidence

Every run is through `ccrc test` from `pwa/`, with package-local binaries and bounded workers. The real-Chrome runs used the
Playwright Chromium build (`CCRC_CHROME` pointed at it), since the default Chrome path is absent on this box. "main" below is
`4e55247441`'s product code, "round 0" is the first pushed tip `47d80e8905`, and "now" is fix round 1.

**Red first, on main** (the first build):

- `test/finished-reread.test.tsx` (new, `--maxWorkers=2`): 20 cases, 8 red and 12 green. Each edge runs once per trigger
  (a run leaves the live frame, Refresh).
  - Red: the drawn rows survive the reread (`expected 50 to be greater than or equal to 60`, and Show more read busy); a
    failed page keeps the drawn rows, both at the failure and while Try again re-reads (`expected 50 …`); Show more removed by
    a shrink hands the focus to the last drawn row's link, and a failed reread hands it to Try again (both
    `expected <body> not to be <body>`).
  - Green, and they must stay green: a first page that answers the end drops to exactly what it measured; a page read that
    answers the end leaves exactly what was measured, with no obsolete row; no focus is taken from the fold toggle, from a
    control outside the panel, or when nothing is focused; a focused Show more that stays on the page keeps the focus.
- `browser/programme-runs-tab.browser.test.ts`, two new cases (`--maxWorkers=1`): a passive reread sent as a runs frame on
  the fleet socket, with the next page held until released, was red at `expected 50 to be greater than or equal to 60`.
  A shrink that removed a focused Show more was red at `the focus fell to the page`. The other 16 cases in the file were
  green.

**Fix round 1, red first.** 15 new cases, measured on main, on round 0 and now (35 cases in the file now, all green). In
each, the `find` fake records every next-page read with its cursor.

| Case | main | round 0 | now |
|---|---|---|---|
| R1: 20 drawn of 50; the reread answers 40 with a next cursor: zero next-page reads (both triggers) | green | red (reads one) | green |
| R2: the fold closed: zero reads while closed; opening it reads one page, from the 50th run (both) | green | red | green |
| R3: the hook alone (another tab), 70 held, a shrinking reread: zero reads | green | red | green |
| R4: 150 runs over three pages, all drawn, one Refresh: exactly two reads, from the 50th and 100th runs, none after; the drawn rows never fall below 150 (both) | count green, rows red (fall to 50) | green | green |
| R5: 60 drawn; the next page ends short: the 60 stay at the first answer, exactly the measured rows at the end, one read (both) | red at the first answer | red (no `carried`) | green |
| F3: 100 held, 50 carried; one page read reaches the target with a next cursor and leaves out one carried run: it is gone, `carried` is 0, no further read | red | red | green |
| F8: 50 runs all drawn; a new run pushes one old run off a same-length first page: no old row leaves, one read, 51 at the end | red | red (the 50th old row leaves) | green |
| F5: 70 runs all drawn; a new run and 49 old on the first page: no old row leaves; 71 at the end | red | red | green |
| F2 (a): a reread supersedes a page read in flight: the stale answer changes nothing, no duplicates, paging still works | green | green | green |
| F2 (b): during a page read, Show more, the read itself and Try again start no second read | green | green | green |
| F4: focused Show more, a pending press, a shrink below the press's first new row: the focus on the last drawn row, nothing counted said, one read; and its no-steal twin | red; twin green | green | green |
| Early branch: focused Show more, a pending press, a live run folds the list: the focus on the toggle, one read | red | green | green |

R4's two reads are the base's own: with every row drawn, main's auto-load refills the same two pages. F2's cases are
characterisations, green everywhere, which show the removed in-flight guard is not needed. On main, 17 of the 35 cases are red.

**F5, measured** (70 runs all drawn, a run leaves the live frame, the first page holds it and 49 old runs with a next
cursor): the drawn rows never fell below 70 and no old row left; at the first page's answer 71 rows are drawn (50 measured,
21 carried). Show more reads `aria-busy` true then. This is because 80 rows are asked for and 71 are exposed, and the panel's
auto-load reads the next page at that moment, as main's does (on main the rows also fall to 50 then). At the end, 71 are
drawn: the new run and the 70 old ones.

**Each remaining guard fails when it is deleted** (one edit at a time, `test/finished-reread.test.tsx`, restored after):

| Deleted or changed | Red |
|---|---|
| The carry's stop term (`runs.length < carry.target`) | 1 (F3) |
| The carry term back to `prev.length > answered.length` | 1 (F8) |
| `settle`'s fallback when the first new row is not there | 1 (F4) |
| `settle`'s early-branch hand-off | 1 (early branch) |
| The layout effect's hand-off | 4 (edge B's hand-off and failed-reread cases, both triggers) |
| The auto-load back to the exposed rows | 11 (edge A, A', A'', R2, F3, the focused-Show-more edge A case) |

**Real Chrome now.** In the passive-reread case, the page counts every next-page request after the reread. It waits 300 ms
after the page lands, then asserts exactly one request, from the 50th run's id. The file passes 18 of 18.

**Other checks now.** `tsc --noEmit -p .` is clean. The files matching `test/programme`, `test/runs` and `test/stuck`, plus
`finished-reread`, pass: 23 files, 761 tests. The three focused files pass 93 of 93.

**At the fix round's tip, before the push** (after renaming the tests' "refill" to the next page's read, and narrowing the
panel's comment on when the focus record is consumed):

- The three focused files: 93 of 93, with no type errors. `tsc --noEmit -p .`: clean.
- The pwa census files and the guards that read the browser folder (16 files, 216 tests, at load about 14, with a 60 s
  per-case limit).
- `anchors`, `citations`, `delegation-census` and `hibernate-census` (67 of 67), and `topology-clean` and `deviation-refs`
  (100 of 100, local).
- `browser/programme-runs-tab.browser.test.ts`: 18 of 18. Two earlier tries at this tip found no test file at all: the
  shared test slice was at its memory cap, with other runs in it, and killed the run's startup. The third, once the slice
  had drained, ran the file.

**What a guard's red case is.** Each guard was measured red on main or on round 0, as listed, and by deleting it. The cases
that guard against over-retention, against extra reads and against stealing the focus were measured green on main, and they
must stay green.

## Limits

- The evidence is DOM and keyboard focus in jsdom and in headless Chrome. Nothing here measured actual speech from a screen
  reader, and nothing was tried signed in on an installed console. "Says nothing" means no node was added to the status region.
- The reread is triggered in jsdom by re-rendering with a different live list or calling the view's reload, and in Chrome by
  a runs frame on the fleet socket. Refresh in Chrome was not driven.
- Carried rows are drawn as they were last read until a page read proves them or reaches the end of the pages. A run that
  was really removed stays drawn until then. If the drawn rows never reach the measured ones (fewer drawn, the fold closed,
  another tab), nothing is read, so the carry stays held. Rows beyond what is drawn are not on screen, but the fold's count
  includes them. The next reread or page read settles it.
- A press made while rows are carried can draw carried rows before the page that proves them lands. It is counted and said
  by the rows it drew, as any press is.
- When every row is drawn and a newly closed run joins the first page, Show more comes back busy while the next page is read,
  as it did on main.
- Other browsers, human key timing, StrictMode's double effects and the other Runs & claims carry tickets were not in scope.
