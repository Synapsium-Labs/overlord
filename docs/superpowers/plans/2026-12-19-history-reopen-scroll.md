# History sheet reopen scroll Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reopened History sheet opens scrolled to the newest event while its history is read again, as a first open
does, and its scrolled mark agrees with where it sits.

**Architecture:** `HistoryTab` holds the timeline's scroller element in state, set by the scroller's ref callback, and the
one layout effect that takes the timeline to its end runs on `[open, result, scroller]`. The sheet's portal mounts its
content one pass after the opening commit, so on a reopen the scroller arrives after `open` and the cached `result`; with
the element in the effect's dependencies, its mount runs the opening scroll. The same effect re-reads the scrolled mark
after it writes. No CSS, words or other file of the app changes.

**Tech Stack:** React 19, vitest (jsdom, and the browser config over playwright-core and Chromium).

**Spec:** the wave brief (desktop-polish wave 274, ticket `history-reopen-scroll`; the operator's decision, item 1320, and
call 6601) and its measurement, mailed as `measured` (figures restated below). Prior plan this keeps: wave 269's
`docs/superpowers/plans/2026-12-17-history-timeline-carries.md` and its task note
`docs/superpowers/programs/desktop-polish/history-timeline-carries.md`.

## Global Constraints

- Keep what waves 230, 262 and 269 settled: the one continuous line, the characters drawn at rest (402 on the browser
  fixture), the dots' tones, the mark as a solid ringed disc, the fade only once scrolled from the top, the back-to-top
  arm, the forced-colours arm, the scroll padding, the sheet body's zero overflow, and the contrast gate's pass with its
  uncovered count not rising above main's.
- The scroll target stays the timeline's end, written at once (no animated scroll); no new words; the fade's rule is
  unchanged. No new route, server field, store, polling, colour token or package.
- Wave 269's pin stays green: opening writes the timeline's own scroll position once, and nothing else's.
- Every test and typecheck runs through `~/.local/bin/ccrc test -- <command>` from inside `pwa/` (or `ui/`), vitest with
  `--maxWorkers=2`, in the foreground. Browser runs: `TMPDIR=$HOME/.cc-tmp/r274
  CCRC_CHROME=$HOME/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome` (Chrome's socket path is too long under
  the session's temp root).
- Red-first runs on main and mutants run in a clone under the session's temp root, never in the work tree, the clone
  green before the first mutant. No picture is committed.
- Fixtures: made-up values only, neutral names (`lane-a`, `project-a`). Public repository: no private names, hosts,
  absolute paths or tracker ids in code, commits, notes or the PR.
- Existing files under `docs/superpowers/programs/` and `docs/superpowers/plans/` are not edited; this wave's account
  goes in the new task note.

## Measured on main (2c78662d22)

Chromium over the production build, the sheet opened from the overview card, both skins, dark and light, 390 and 1280.
Each cell: the scroller's scrollTop / its scroll range, the scrolled mark, the 12 px top fade, which end is in view. Dark
and light measured identical in every cell.

| Step (20-event journal) | Refined 390 | Refined 1280 | Instrument 390 | Instrument 1280 |
|---|---|---|---|---|
| First open, read landed | 398/398, mark, fade, newest | 110/110 | 394/394 | 106/106 |
| First open, read pending or failed | the status line, no scroller | same | same | same |
| **Reopen, read pending** | **0/398, no mark, no fade, oldest** | **0/110** | **0/394** | **0/106** |
| Reopen, the pending read lands | jumps to 398/398 | 110/110 | 394/394 | 106/106 |
| **Reopen, read never answers (3 s)** | **0/398, oldest** | **0/110** | **0/394** | **0/106** |
| Reopen, read failed | the error line replaces the scroller (at 0 until then) | same | same | same |
| Closed mid-scroll, reopen pending | 0, oldest | 0 | 0 | 0 |
| Error line, then reopen pending | 0, oldest | 0 | 0 | 0 |
| Empty history, then rows on a reopen | at the end (not affected) | same | same | same |

A 4-event journal fits: 0/0, no mark, no fade, every step and view. Body overflow 0 in every reading. jsdom under
StrictMode reproduces the reopen at 0 exactly as a plain mount does.

The assertion holding the wrong state: `pwa/test/history-tab.test.tsx`, case "reopened, the timeline does not fade while
its history is read again", its checks `at its top` (scrollTop 0) and `reopened at its top, it does not fade`. No browser
case reopens the sheet.

**Cause.** Radix's `Portal` (under vaul's `Drawer`) mounts its content one pass after the opening commit. The layout
effect that scrolls runs on `[open, result]`; on a reopen both settle before the portal mounts, so it finds no scroller,
and nothing runs it again until a new `result` lands.

**Cure shapes measured in a clone.** The review's suggestion (the ref callback scrolls when the sheet is open and a result
is held) cures every reopen path, but writes the opening scroll twice on a first open (three times under StrictMode) and
reds wave 269's `only the timeline is scrolled, once, to its end`. The shape below cures every reopen path with exactly
one write per opening, plain and StrictMode, and reds only the reopen case's old expectation.

## Review Focus

1. A reread that lands with more rows than the cached history: the timeline must end at the new end, not the cached one.
   Pinned in Task 1 (jsdom, a stand-in whose scroll height grows with the rows).
2. A reopen after a failed reread: the cached rows draw again and open at their end. Pinned in Task 1.
3. A session whose history fits: the cure adds no scroll, no mark and no fade on a reopen. Pinned in Task 2 (browser).
4. A person who scrolled up while the reread was pending is taken to the end when it lands: unchanged from main (a new
   result has always re-run the scroll); recorded in the note as a kept behaviour, not pinned anew.
5. The sheet's exit motion: the effect re-runs when `open` turns false while the scroller is still drawn, and must not
   scroll then. The `open` guard keeps it still; no case reads the exit motion's frames, so M79 is measured and recorded.

---

### Task 1: The reopened timeline opens at its end (jsdom cases and the cure)

**Files:**
- Modify: `pwa/src/session/HistoryTab.tsx` (the scroller ref and the opening layout effect; their comments; the header's
  "opens scrolled to the newest event" sentence names every opening)
- Test: `pwa/test/history-tab.test.tsx` (the reopen case rewritten, three new cases, one shared stand-in)

**Interfaces:**
- Produces: in `HistoryTab`, `const [scroller, setScroller] = useState<HTMLDivElement | null>(null)`; the scroller's
  `ref={setScroller}`; the `timeline` ref object and the `timelineRef` callback are removed. No exported name changes.

- [ ] **Step 1: Share the scroll stand-in.** In `history-tab.test.tsx`, add one helper used by every scroll case:

```ts
/** jsdom lays nothing out: a get/set `scrollTop` that records each write's element class, and a `scrollHeight` of 320 px
 *  per event the element holds (two events: 640), so a longer history has a further end. Returns the writes and the restore. */
function standInScroll(): { writes: [string, number][]; restore: () => void }
```

The existing opening case ("opens with the timeline, and only it, at its end, …") uses it and keeps its assertions
(`[['htl-scroll', 640]]`, the mark at open, cleared at the top).

- [ ] **Step 2: Rewrite the reopen case and add three, all red on main.** Each renders `HistoryTab` with the stub, lets
the first read land (two events), closes by rerender with `open={false}` and waits for `.htl-scroll` to go, clears
`writes`, sets the second read, reopens, and waits for the fresh scroller.

1. `reopened, the timeline opens at its end while its history is read again, and its mark agrees with its position`
   (replaces "reopened, the timeline does not fade …"). Before closing, the first scroller is set to 0 and
   `fireEvent.scroll` is sent (the sheet closed away from its end). Second read: `new Promise(() => {})`.
   - `expect(spy, 'the history is read again').toHaveBeenCalledTimes(2)`; `expect(again, 'a fresh scroller').not.toBe(first)`
   - `expect(writes, 'the reopened timeline is scrolled once, to its end').toEqual([['htl-scroll', 640]])`
   - `expect(again.scrollTop, 'at its end').toBe(640)`
   - `expect(again.getAttribute('data-scrolled'), 'its mark agrees with its position').toBe(again.scrollTop > 0 ? 'true' : null)`
     and `expect(again.getAttribute('data-scrolled')).toBe('true')`
   - A comment says why the expectation changed: wave 269 pinned the stale top as expected; this wave cures it.
2. `reopened, a reread that lands with more rows takes the timeline to its new end`. Second read: a deferred promise.
   After the reopen: `scrollTop` 640. Resolve it with three events (`uid` c added); then
   `await waitFor(() => expect(document.querySelectorAll('.htl-event')).toHaveLength(3))`,
   `expect(scroller.scrollTop, 'at the new end').toBe(960)`, mark `'true'`.
3. `after a failed reread, the next reopen opens at its end`. Second read rejects (`new Error('boom')`); wait for the
   error line (`/couldn't read the journal/i`) and no `.htl-scroll`; close; third read pending; reopen:
   `scrollTop` 640, mark `'true'`.
4. `under StrictMode, opening and reopening each write the timeline's end once`. Render inside `<StrictMode>`; the first
   open's writes `toEqual([['htl-scroll', 640]])`; the reopen (pending) writes `toEqual([['htl-scroll', 640]])` and
   `scrollTop` 640.

- [ ] **Step 3: Run them on main (in the clone) to see them red**

Run (from the clone's `pwa/`): `~/.local/bin/ccrc test -- npx vitest run --maxWorkers=2 test/history-tab.test.tsx`
Expected: FAIL in the four cases, on `the reopened timeline is scrolled once, to its end` (`[]`), `at its end`
(expected 0 to be 640), and in case 4 on the reopen's writes; every other case green. Record each message for the note.

- [ ] **Step 4: Implement the cure in `HistoryTab.tsx`**

- Replace the `timeline` ref and `timelineRef` with `scroller` state, set by `ref={setScroller}` on `.htl-scroll`.
- The opening layout effect, on `[open, result, scroller]`: when `scroller` is null, do nothing; when `open`, write
  `scroller.scrollTop = scroller.scrollHeight`; then, open or not, `setScrolled(scroller.scrollTop > 0)`. The scroller is
  drawn only with a result, so no `result !== null` test is needed; say so in the comment. The `open` guard keeps a
  closing sheet's scroller still during its exit motion.
- Comments: the effect's comment says the portal mounts the scroller one pass after the opening commit, so the element
  is a dependency and its mount runs the opening scroll on every opening (wave 274); the mark is read after the write,
  so it agrees with the position. Drop the ref comment that says a reopened sheet draws a fresh scroller at its top.
  The file header's sentence becomes "… and every opening, a reopen too, starts scrolled to the newest event."

- [ ] **Step 5: Run the jsdom file** — `~/.local/bin/ccrc test -- npx vitest run --maxWorkers=2 test/history-tab.test.tsx`:
all green, the opening case's `[['htl-scroll', 640]]` included. Then `~/.local/bin/ccrc test -- npx tsc --noEmit`: 0.

- [ ] **Step 6: Commit** (the cure and the changed expectation together) —
  `fix(pwa): a reopened History sheet opens scrolled to the newest event while its history is read again`

### Task 2: The browser reads the reopened position with the read pending

**Files:**
- Test: `pwa/browser/history-timeline.browser.test.ts` (a door helper factored out of `openHistory`, one new case per view)

**Interfaces:**
- Consumes: Task 1's cure (nothing by name).
- Produces: `async function reopenHistory(opened: { page: Page; ctx: BrowserContext }, hold: Route[]): Promise<Locator>`:
  presses Escape, waits for `.htl-scroll` to detach, routes `/api/lifecycle` on the page so each request is pushed onto
  `hold` unanswered (a later route takes precedence over the fixture's), opens the sheet again through the same door
  steps `openHistory` uses (factored into one `clickHistoryRow(page)` both call), waits for `.htl-scroll` and 400 ms of
  motion, and answers the last `.sheet-panel`.

- [ ] **Step 1: Write the case.** For each of `VIEWS`:
`it(\`${named(view)}: reopened with its history still being read, it opens at the newest event, its mark and fade agreeing\`)`

- Open with `openHistory(view)`; `scrollTo(page, 0)` (closed away from its end); `reopenHistory(opened, held)`.
- Read in one `evaluate` over the sheet: `scrollTop`, `max = scrollHeight - clientHeight`, the newest event within the
  scroller and the body, the title in view (the scroll case's `checkVisibility` read), `data-scrolled`, the computed
  `mask-image`, the body's overflow.
- `expect(held.length, 'the history is being read again').toBeGreaterThan(0)`
- `expect(seen.max, 'twenty events overflow the timeline').toBeGreaterThan(0)`
- `expect(Math.abs(seen.scrollTop - seen.max), 'the reopened timeline is at its end while its read is pending').toBeLessThanOrEqual(1)`
- `expect(seen.newest, 'the newest event is in view').toBe(true)`; title in view; body overflow `0`
- `expect(seen.mark, 'its mark agrees: scrolled').toBe('true')`; `expect(seen.mask, 'and its top edge fades').not.toBe('none')`
- Answer the held read with the fixture's journal (`route.fulfill`, 200, `journal()`); after 400 ms the timeline is still
  within 1 px of its end.
- The fitting journal: a second context with `openHistory(view, SHORT)`, `reopenHistory` with the read held:
  `{ scrollTop: 0, max: 0, mark: null, mask: 'none' }`, message `a reopened history that fits neither scrolls nor fades`.
- `expect(errors).toEqual([])`; each context closed in a `finally`.

- [ ] **Step 2: Run it against main's `HistoryTab.tsx` in the clone to see it red**

Run (the clone's `pwa/`, browser env above): `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2
--config vitest.browser.config.ts browser/history-timeline.browser.test.ts -t "reopened with its history still being read"`
Expected: FAIL in all four views on `the reopened timeline is at its end while its read is pending` (0 against 398,
110, 394, 106); the fitting part would pass. Record the messages.

- [ ] **Step 3: Run it at the tip, then the whole browser file**: the new case passes in all four views; the whole file
passes.

- [ ] **Step 4: Commit** — `test(pwa): the browser reads a reopened History sheet at its newest event while the read is pending`

### Task 3: Mutants, gates and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/history-reopen-scroll.md`

- [ ] **Step 1: Mutants**, on a clone of the tip under the session's temp root, the clone's jsdom file and the new
browser case green first, one exact replacement at a time, each run against the cases it can reach:

| Mutant | Replacement in `HistoryTab.tsx` | Expected kill |
|---|---|---|
| M76 | the effect's dependencies without `scroller` (the scroller's mount no longer runs the opening scroll: the brief's "the ref no longer scrolls") | jsdom: `the reopened timeline is scrolled once, to its end`; browser: `at its end while its read is pending` |
| M77 | the effect's dependencies without `result` (the scroll runs on the held rows only, never again once the new result is held) | jsdom: `at the new end` |
| M78 | the effect's `setScrolled(…)` removed (the mark not re-read after the scroll) | jsdom: `its mark agrees with its position` (and wave 269's `a timeline scrolled off its top says so`) |
| M79 | the `open` guard removed (the scroll runs whenever the scroller is drawn) | expected to survive: no case reads a closing sheet's exit frames; recorded as a known limit |

The brief's second mutant, "the scroll runs before a result is held", has no form in this shape: the scroller is drawn
only with a result, so a scroll without one cannot happen. M77 is the nearest form that can (the scroll not repeated
once the new result is held). Recorded as **D-TBD** (slug `reopen-mutant-forms`) in the note.

Mutant numbers continue wave 269's M75; they are labels in this wave's note, not D-numbers.

- [ ] **Step 2: Gates.** pwa `tsc --noEmit`; the whole pwa jsdom suite once (its first full run is the wave-done's
`suite:` line); the whole browser file with `CCRC_SHOTS=<a directory in the temp root>` (characters at rest still 402;
pictures kept in the temp root); the contrast gate in `ui/` (`node design/contrast-check.mjs`: ALL PASS, uncovered not
above main's, measured on main first). A known load flake is re-run alone before it is called a break.

- [ ] **Step 3: The task note**: in short; the files changed; the measured before (the table above) and after (the same
steps at the tip: reopen pending at the end with mark and fade in every view; the fitting journal 0/0); red first per
case and view; why the reopen case's expectation changed (wave 269's F1 pinned the stale top as expected); the cure
shape measured against the review's suggestion; the mutant table with measured kills; the gates; limits (a person
scrolled up during a pending reread is taken to the end when it lands, as on main; the exit motion is not read);
departures as `D-TBD` placeholders with reasons. Commit: `docs(desktop-polish): wave 274's task note, the History sheet's reopen scroll`.

## Deviations found

None yet. A departure found while building is written in the task note as a `D-TBD` placeholder and named in the
wave-done; the coordinator allocates the numbers.
