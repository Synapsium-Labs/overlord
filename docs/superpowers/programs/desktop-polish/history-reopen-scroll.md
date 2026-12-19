# History sheet reopen scroll: desktop polish wave 274

Plan: `docs/superpowers/plans/2026-12-19-history-reopen-scroll.md`. Measured base: 2c78662d22. Ticket
`history-reopen-scroll`.

## In short

A History sheet that is opened again now opens scrolled to the newest event while its history is read again, as a first
open does, and its scrolled mark and fade agree with where it sits.

On main a reopen showed the cached rows at the OLDEST end (scrollTop 0) until the new read landed, then jumped to the
end. A read that never answered left the timeline at the oldest end for good. The cause: Radix's `Presence` and `Portal`
(under vaul's `Drawer`) mount the sheet's content after the opening commit; on a reopen it takes more than one pass
(measured in jsdom in fix round 1: the opening commit, a pass for the presence, a pass for the portal, in which the
scroller attaches, then one more render for the scroller's state). On a reopen the tab is still mounted with its last
result, so `open` and `result` have both settled before the scroller exists, and the layout effect on `[open, result]`
found no scroller. Nothing ran it again until a new `result` landed.

The cure holds the timeline's scroller element in state (set by its ref callback) and puts it in the opening effect's
dependencies, so the scroller's mount runs the opening scroll on every opening. The same effect reads the scrolled mark
after it writes. No CSS, words or other file of the app changes.

## What changed

| File | Change |
|---|---|
| `pwa/src/session/HistoryTab.tsx` | The `timeline` ref object and `timelineRef` callback are replaced by `const [scroller, setScroller] = useState<HTMLDivElement \| null>(null)` and `ref={setScroller}` on `.htl-scroll`. The opening layout effect runs on `[open, result, scroller]`: nothing while the scroller is absent; while `open`, `scrollTop = scrollHeight`; then, open or not, `setScrolled(scrollTop > 0)`. `useRef` and `useCallback` leave the import. The effect's comment and the file header's sentence say every opening, a reopen too, starts at the newest event. |
| `pwa/test/history-tab.test.tsx` | One shared scroll stand-in (`standInScroll`, 320 px per event held, recording each write's element class; since fix round 1 it takes an optional view height and then clamps a write to the scroll range, as a browser does). The opening case uses it with its assertions unchanged. The reopen case is rewritten (below). Four new cases: a reread that lands with more rows, a reopen after a failed reread, StrictMode (each opening writes once), an empty history that has rows on a reopen. Fix round 1 adds a sheet stand-in, off by default, that keeps its content mounted while `open` is false (the browser's sheet keeps it through its exit motion), and two cases: `closed and reopened during the exit motion, the held timeline keeps its place and mark, then opens at its end`, and `reopened, a reread that lands with a history that fits clears the mark`. |
| `pwa/browser/history-timeline.browser.test.ts` | `clickHistoryRow` factored out of `openHistory`; `reopenHistory` (closes, holds the history read unanswered, opens again through the same door); one case per view, `reopened with its history still being read, it opens at the newest event, its mark and fade agreeing`, with a fitting journal in a second context. Since fix round 1 the held read lands the journal with one newer event, and the case waits for the twenty-first row before it reads `the landed read takes the timeline to its new end` and `the newly landed event is in view` (it read a fixed 400 ms wait and the same journal before). |

## Why the reopen case's expectation changed

Wave 269's fix round 1 (F1) added the jsdom case `reopened, the timeline does not fade while its history is read again`.
It pinned the reopened timeline `at its top` (scrollTop 0) and `reopened at its top, it does not fade`: the stale top was
the expected state, and the cure then was to stop the mark outliving its scroller. This wave cures the stale top itself,
so that case is rewritten in the cure's commit as `reopened, the timeline opens at its end while its history is read
again, and its mark agrees with its position`. Its old checks could not stay: they asserted the defect. Its new checks
assert one write to the end, scrollTop at the end, and a mark that agrees with the position.

## Measured, before and after

Chromium over the production build, the sheet opened from the overview card, both skins, 390 and 1280. Each cell is the
scroller's `scrollTop / scroll range`, then the scrolled mark (`S`) and the top fade (`F`), then which end is in view.
Dark (Phosphor) and light are identical in every cell, before and after, so they share a column. Body overflow is 0 in
every reading.

**Before (main, 20-event journal).**

| Step | Refined 390 | Refined 1280 | Instrument 390 | Instrument 1280 |
|---|---|---|---|---|
| First open, read landed (after pending too) | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| First open, read pending or failed | status line or error, no scroller | same | same | same |
| **Reopen, read pending** | **0/398, no mark, no fade, oldest** | **0/110** | **0/394** | **0/106** |
| Reopen, the pending read lands | 398/398 SF newest | 110/110 | 394/394 | 106/106 |
| Reopen, read lands at once | 398/398 SF newest | 110/110 | 394/394 | 106/106 |
| **Reopen, read never answers (3 s)** | **0/398, oldest** | **0/110** | **0/394** | **0/106** |
| Reopen, read failed | the error line | same | same | same |
| **Closed mid-scroll, reopen pending** | **0, oldest** | **0** | **0** | **0** |
| **Error line, then reopen pending** | **0, oldest** | **0** | **0** | **0** |
| Empty history, then rows on a reopen | 398/398 SF newest | 110/110 | 394/394 | 106/106 |

**After (the tip), long journal.** Every reopen path is at the newest end with the mark and the fade.

| Step | Refined 390 | Refined 1280 | Instrument 390 | Instrument 1280 |
|---|---|---|---|---|
| First open, read pending | status line | same | same | same |
| First open, landed after pending | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| First open, read failed | error line | same | same | same |
| First open, read landed | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| Reopen, read pending | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| Reopen, the pending read lands | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| Reopen, read lands at once | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| Reopen, read failed | error line | same | same | same |
| Reopen, read never answers (3 s) | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| Mid-scroll before the close (setup) | 344/398 SF mid | 110/110 SF newest | 343/394 SF mid | 106/106 SF newest |
| Closed mid-scroll, reopen pending | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| Error line, then reopen failed | error line | same | same | same |
| Error line, then reopen pending | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |
| Empty history first | the empty-history line | same | same | same |
| Empty history, then rows on a reopen | 398/398 SF newest | 110/110 SF newest | 394/394 SF newest | 106/106 SF newest |

The mid-scroll setup row is the position the sheet was left at before it was closed; it is a set-up reading, not a
reopen one, and it is the same before and after.

**After, a 4-event journal that fits.** In all eight views and every step above, the timeline reads `0/0`, no mark, no
fade, and both ends in view, on a first open and on every reopen path. The status and error steps read as for the long
journal. Nothing scrolls, marks or fades where everything fits.

The table shows 15 rows for the run's 16 steps: the "never answers" reading taken at once is the same as the one taken
after 3 s, so the two share a row. Every one of the 256 readings (16 journal and view runs of 16 steps) has body
overflow 0. Pictures of the run are kept in
the session's temp root and are not committed.

**Where the tables come from.** Both tables, and the 256 readings, come from a measurement script the plan names
(`browser/zz-measure-reopen.browser.test.ts`) that was run in a scratch clone and never committed; they are the
author's measurements. The committed cases reproduce these rows:

- The browser case (the dark Phosphor theme only, both skins at 390 and 1280): "Reopen, read pending" (main at 0
  against a range of 398, 110, 394 and 106 in the red-first run; the tip within 1 px of the end, with mark and fade); "Reopen, the pending
  read lands" (since fix round 1 it lands one newer event and reads the timeline at its new end); and the fitting
  journal reopened with its read pending (0/0, no mark, no fade).
- The jsdom cases reproduce the same paths in outline on the scroll stand-in, not in Chromium's geometry: the reopen
  pending, a pending reread that lands more rows, a failed reread then a reopen, an empty history then rows on a reopen,
  StrictMode, and (fix round 1) a reopen before the exit motion ends and a reread that lands a history that fits.

Not reproduced by any committed case: the light column; "Reopen, read never answers (3 s)"; "Closed mid-scroll,
reopen pending" (the committed case sets the timeline to 0 before closing, but a reopen draws a fresh scroller, so the
setup cannot change the outcome; the table's row comes from the script, which set 344 of 398 first); the two error-line
rows; "Reopen, read lands at once"; and the fitting journal in all eight views.

## The same-object reread is not reachable

A probe in jsdom whose mock returned one shared object for the second read, so the landed `result` was the same object
as the cached one, showed no re-run on main: no write, mark off. The app never does this: every read is a freshly parsed
response, so a landed reread is always a new `result` and re-runs the effect. With the cure it matters to neither:
such a reopen still opens at its end by the scroller's mount write (640, mark on), and its landing adds no second write.
It is recorded here and not pinned.

## Red first, per case and view

Run in a clone of main under the session's temp root, with the new tests and `HistoryTab.tsx` at main's.

- **jsdom (the rewritten and four new cases): 4 failed, 24 passed.**
  - The rewritten reopen case, `the reopened timeline is scrolled once, to its end: expected [] to deeply equal [ [ 'htl-scroll', 640 ] ]`.
    The two checks before it, `a closing timeline is not moved` and `the closed timeline stays where it was left`, pass.
  - A reread that lands with more rows, `the opening write, then the landing write: expected [ [ 'htl-scroll', 960 ] ] to deeply equal [ [ 'htl-scroll', 640 ], …(1) ]`.
  - After a failed reread, the next reopen, `at its end: expected +0 to be 640`.
  - StrictMode, `the reopening writes the end once: expected [] to deeply equal [ [ 'htl-scroll', 640 ] ]`.
  - An empty history that has rows on a reopen is green on main: that path was never affected, and the case pins it.
- **Browser (the reopen case, four views of four): all four failed** on `the reopened timeline is at its end while its
  read is pending`: Refined 390 `expected 398 to be less than or equal to 1`, Refined 1280 `expected 110 …`, Instrument
  390 `expected 394 …`, Instrument 1280 `expected 106 …`. The fitting journal's part is asserted after the long journal's
  in one case, so on main the red shows the first failure only. That fitting arm guards a fitting history against
  regression, not the cure: by reading the code a fitting history reads the same on main (a write clamps to 0 and its
  mark was never true), and the review measured it green under M77, M78 and M79 (review 6423, F3).
- **Fix round 1's cases, against main** (the same clone, the round's test file, main's `HistoryTab.tsx`): 5 failed, 25
  passed. The four reds above, and `reopened, a reread that lands with a history that fits clears the mark`, red at
  `the held three-event history is at its end: expected +0 to be 560`. The exit-motion case is green on main: main kept
  its scroller in a ref and re-ran on `open`, so it reads no different there. Both new cases exist to kill mutants of the
  cure (O2, O5 and O6 below), and each is red against its mutant first.
- **Fix round 1's browser landing, against main:** all four views fail first at the pending read, as above (398, 110,
  394, 106).

## The cure shape, against the review's suggestion

The review suggested that the ref callback scroll when the sheet is open and a result is held. Measured in a clone, that
shape cures every reopen path, but writes the opening scroll twice on a first open (three times under StrictMode) and
reds wave 269's `only the timeline is scrolled, once, to its end`. The shape above, the element in state and in the
effect's dependencies, cures every reopen path with exactly one write per opening, plain and under StrictMode, and
reds only the reopen case's old expectation. A read that lands after the opening adds one more write by design, as on
main: with more rows it takes the timeline to the new end, and with the same rows (a landed read is always a new result
object) it writes the end once more, which moves nothing where the timeline is already there (see Limits).

## Mutants

Run in a scratch clone of the tip under the session's temp root, the clone's jsdom file and the new browser case green
first (28 of 28; 4 of 4 views). Each mutant is one exact replacement in `HistoryTab.tsx`, applied and restored one at a
time. Mutant numbers continue wave 269's M75; they are labels in this note, not deviation numbers.

| Mutant | Replacement | jsdom (`history-tab.test.tsx`) | Browser (the reopen case) |
|---|---|---|---|
| M76 | the effect's dependencies `[open, result]`, without `scroller` | Killed, 6 of 28 red: the opening case, `only the timeline is scrolled, once, to its end: expected [] to deeply equal [ [ 'htl-scroll', 640 ] ]`; the reopen case, `the reopened timeline is scrolled once, to its end` (same shape); the larger-reread case, `the opening write, then the landing write: expected [ [ 'htl-scroll', 960 ] ] to deeply equal [ [ 'htl-scroll', 640 ], …(1) ]`; the failed-reread case, `at its end: expected +0 to be 640`; StrictMode, `the first opening writes the end once: expected [] to deeply equal [ [ 'htl-scroll', 640 ] ]`; the empty-then-rows case, `one write, to the end: expected [] to deeply equal [ [ 'htl-scroll', 640 ] ]` | Killed, 4 of 4 views, `the reopened timeline is at its end while its read is pending`: expected 398, 110, 394 and 106 to be less than or equal to 1 |
| M77 | the dependencies `[open, scroller]`, without `result` | Killed, 1 of 28 red: the larger-reread case, `the opening write, then the landing write: expected [ [ 'htl-scroll', 640 ] ] to deeply equal [ [ 'htl-scroll', 640 ], …(1) ]` | not run (the brief's list reaches it by jsdom only) |
| M78 | the effect's `setScrolled(scroller.scrollTop > 0);` line removed | Killed, 5 of 28 red: wave 269's `a timeline scrolled off its top says so: expected null to be 'true'`; the reopen case, `its mark agrees with its position: expected null to be 'true'`; and `expected null to be 'true'` in the larger-reread, failed-reread and empty-then-rows cases | **Survived**, 4 of 4 green: see below |
| M79 | `if (open) ` removed, so the write is unconditional | Killed, 1 of 28 red: the reopen case, `a closing timeline is not moved: expected [ [ 'htl-scroll', 640 ] ] to deeply equal []` | not run |

**M78 is not killable in the browser, and why.** In Chromium a programmatic `scrollTop` write fires a `scroll` event on
the scroller, and the scroller's `onScroll` sets the mark from the new position, so the mark is set again even without
the effect's re-read. jsdom lays nothing out and fires no scroll event from a write, so there the effect's read is the
only thing that sets the mark, and the jsdom cases kill it. The effect's read stays for the cases where a write moves
nothing (a scroller at its top, nothing to scroll) and for the moment between the write and the event.

All four mutants are killed in the suite that can reach them; none survives overall.

**Fix round 1 (review 6423).** The review ran M77, M78 and M79 in the browser too (each survives there) and found three
mutants of its own that no case killed. Two new jsdom cases and the browser landing change answer them. Run as above, in
the scratch clone, with the round's two test files: the clone green first (30 of 30; the browser case 4 of 4 views),
each mutant applied and restored one at a time.

| Mutant | Replacement | jsdom (30 cases) | Browser (the reopen case) |
|---|---|---|---|
| M76 | as above | Killed, 8 red: the six above and both new cases | not re-run (killed above, 4 of 4) |
| M77 | as above | Killed, 2 red: the larger-reread case and `reopened, a reread that lands with a history that fits clears the mark`, `the landing write: expected [] to deeply equal [ [ 'htl-scroll', 320 ] ]` | **Killed** since the round, 4 of 4 views, `the landed read takes the timeline to its new end` (the landing is no longer written, so the timeline stops one row short: 44 or 32 px off its end) |
| M78 | as above | Killed, 7 red: the five above and both new cases | survives, as above (the scroll event sets the mark) |
| M79 | as above | Killed, 2 red: the reopen case and the exit-motion case, each `a closing timeline is not moved: expected [ [ 'htl-scroll', 640 ] ] to deeply equal []` | survives (the review's run; nothing in the case reads a closing sheet) |
| O2 | the dependencies `[result, scroller]`, without `open` | Killed, 1 red: the exit-motion case, `the reopening writes the end once: expected [] to deeply equal [ [ 'htl-scroll', 640 ] ]` (a reopen on the scroller still held is not written) | survives (the review's run: the browser case reopens after the exit motion has ended) |
| O5 | `setScrolled(open && scroller.scrollTop > 0)` (the mark only while open) | Killed, 1 red: the exit-motion case, `a closing timeline keeps its mark while it is scrolled: expected null to be 'true'` | survives (the review's run) |
| O6 | `setScrolled((s) => s \|\| scroller.scrollTop > 0)` (a mark that sticks) | Killed, 1 red: `reopened, a reread that lands with a history that fits clears the mark`, `and its mark clears: it does not outlive a scroll range: expected true to be false` | not run |

Every mutant of the cure is killed in the suite that can reach it. The exit-motion case reaches the one path where
`open` alone re-runs the effect on a scroller already held; in jsdom the real sheet removes its content in the commit
after the close, so the case uses a sheet stand-in that keeps it, as the browser's sheet does through its exit motion.
No browser case reopens inside that motion.

## Gates at the tip

All in the work tree's `pwa/`, through the fleet test wrapper.

- **`tsc --noEmit`:** clean.
- **The whole pwa jsdom suite, once:** 864 files passed of 864; 28692 tests passed, 1 expected fail, 2 skipped; no type
  errors. (The work tree has its server dependencies installed, so no file failed to load.)
- **The whole browser file** (`history-timeline.browser.test.ts`, with pictures kept in the session's temp root): 47 of
  47 passed. The characters drawn at rest read 405 in each of the eight views, where wave 269 recorded 402. The figure
  does not come from this wave's cure: the same pictures case run against main's `HistoryTab.tsx` reads 405 in all eight
  views too, at the same time of day. The browser fixture's event times and words are made relative to the clock, so the
  count moves with it; no assertion pins the figure. The plan's literal 402 is a departure, D-9976 (below). Fix round 1
  measured it again, the pictures case at the round's tests with the tip's `HistoryTab.tsx` and then with main's, back
  to back in the clone (07:01 to 07:03 UTC, 2026-12-19): 405 in all eight views both times. Review 6423 read 404 for
  both at 05:57 and 05:59 UTC.
- **The contrast gate** (`node design/contrast-check.mjs`): `ALL 15444 PASS`, 181 rules set a colour with no ground, as
  on main (15444 and 181 on main).

Fix round 1, at its tip in the work tree: `tsc --noEmit` clean; the jsdom file 30 of 30; the whole browser file with
pictures 47 of 47 (175 s; 405 characters at rest in all eight views at 07:08 UTC); the contrast gate `ALL 15444 PASS`
with 181 uncovered, as before. The round changed one comment in `HistoryTab.tsx` and no code, so the whole pwa jsdom
suite was not run again; the PR's fast run reads the round's head.

A first measurement run and a mutant's browser run were each killed by the shared test slice's memory cap (exit 143,
reported by the wrapper) and re-run, green; neither is a test result.

## Limits

- A person who scrolled up while the reread was pending is taken to the end when it lands. This is unchanged from main,
  where a new result has always re-run the scroll; it is a kept behaviour, not pinned anew.
- The sheet's exit motion is not read in a browser. The `open` guard keeps a closing sheet's scroller still, and the
  jsdom case `a closing timeline is not moved` pins it (M79). In jsdom the closing content is still attached in the
  commit where `open` turns false, and the sheet's presence removes it from a layout effect in the next commit (measured
  in fix round 1, so M79's write lands on an attached element); there is no motion, so no case sees a scroller sliding
  away in a real browser.
- A reopen during the close motion, while the old scroller is still drawn, opens at its end, because `open` turning true
  re-runs the effect on the scroller it holds. Read from the code in the build; since fix round 1 pinned in jsdom by a
  sheet stand-in that keeps its content through the close (`closed and reopened during the exit motion, …`), not in a
  browser.
- By reading the code, not measured: a reread that lands with the same rows adds one more write to the same end (a new
  result object always re-runs the effect), which moves nothing where the timeline is already at its end. So
  "exactly one write per opening" counts the opening's own write; a landing read, of the same rows or new ones, adds one.

## Deviations found

- **D-9976** (reopen-mutant-forms): the brief's scroll-before-a-result mutant is equivalent in this shape and not run;
  M77, the scroll not repeated once the new result is held, is its nearest killable form and is killed. The scroller is
  drawn only where a result is held and the result never returns to null, so a scroll without one cannot happen, and no
  test can tell the mutated code from the cure. The coordinator accepted this form.

  Also under D-9976 (fix round 1, F5): the plan's Global Constraint kept the characters drawn at rest as "402 on the
  browser fixture", and its Task 3 gate said "still 402". That literal figure is not met, and cannot be: the browser
  fixture's event times and words follow the clock, so the count moves with the time of day (402 at wave 269, 405 at
  this wave's build, 404 at review 6423, each with main reading the same at the same time). The constraint and the gate
  now read: the tip and main give equal counts at the same clock reading. No assertion pins the figure.
