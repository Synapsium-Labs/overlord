# Finished rereads keep the rows they drew: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a reread of the Finished list's first page fails, every Finished row already drawn stays on screen and the
panel says the reread failed. The carry of exposed runs into a second reread gets a case that fails without it.

**Architecture:** `useClosedWaves` (`pwa/src/ledgers/ProgrammeRuns.tsx`) stays the one owner of the closed runs. That covers the
runs it measured, the runs it carries, and now the runs it keeps through a failed reread. A failed first page that follows a held
answer of this programme with at least one run no longer replaces it with `{ kind: 'failed' }`. It keeps the held read and its
carry, marks it `reread: 'failed'`, and leaves the held chain's epoch behind, so no page is read from the old cursor. The Runs
panel draws the held rows and the new sentence with Try again (the first-page retry). It hides Show more while the mark stands,
so no press is possible where the base had none.

**Tech Stack:** React 19 with TypeScript, vitest in jsdom with Testing Library, run through `ccrc test`.

**Spec:** the completion plan `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`, section "Task 6s: Finished
rereads keep the rows they drew". Background: the task note `docs/superpowers/programs/desktop-polish/finished-reread-focus.md`
(Task 6e: the carry, its readers and its Limits) and the wave brief of run 6135.

## Global Constraints

- The operator's ruling on item 1156 (2026-12-13): "Keep press-by-press parity and revisit the design without dropping shown rows."
- A failed reread keeps every drawn Finished row on screen and says the reread failed. No press adds or removes rows the
  operator did not ask for.
- No new read, route or server field, and no layout change. The Mail panel is out of scope.
- Task 6e's focus rules, Task 6f's press ordering and the partial-failure announcement stay as they are.
- Wording lives in `runsClaimsWords.ts`; the panel draws.
- Red first. Every product change has a mutation proof: removing it turns a named case red. The red and green evidence goes in
  the task note.
- Fixtures are neutral (`prog-a`, `project-a`, `lane-a`). No picture comes from the live fleet. Nothing private goes in the repo.
- Tests and typechecks run only through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the
  foreground. Install `ui/` and then `pwa/` once (`npm ci` in each) before the first run.
- `pwa/src/ledgers/runsTable.ts` is not changed. It is held under claim 11035, and this design does not need it (the table
  orders what it is given; the change is in the read's owner and in what the panel draws).

## The design, and why it keeps parity

**Parity** has the meaning the coordinator gave it in call 5533: the page read at each press, the presses taken or ignored, and
Show more's busy flag. On the base, a failed reread replaces the fold body with the failed line. Show more is gone, no page is
read until Try again, and Try again re-reads the first page. The fix makes the same reads, as follows.

| Concern | Base (`47b4b5154f`) | This plan |
|---|---|---|
| Rows drawn after the failed first page | none: the fold body is the failed line | every row drawn before, unchanged (and the carry, if one was held) |
| What is said | `CLOSED_FAILED` as an alert, with Try again (first-page retry) | `CLOSED_REREAD_FAILED` as an alert, with Try again (first-page retry), after the rows |
| Show more | gone | hidden while the mark stands, so no press can move `shown` |
| Page reads until Try again | none | none: the held state keeps its old epoch, so `more()` refuses (the existing rule of review 5899 F1) |
| A press waiting on its page | settles: `held` is null, so `waitingOnPage` is false | settles: `waitingOnPage` is false while the mark stands. `more` is normalised to `'idle'`, so `settle` takes the base's ordinary branch and does not cut `shown` back |
| Try again's first page lands | replaces the failed read; the auto-load then reads from `shown` | the existing carry path, with the kept rows as "exposed before": rows the page leaves out are carried, and the auto-load reads from the same `shown` |
| Fold heading | `Finished · 0` | the count of the runs kept (what is drawn), with `+` while a cursor is held |
| Other readers (Claims scope, Resume target) | lose the closed runs | keep what they had, as under a carry (Task 6e, review 5896 F3) |

**One owner.** `useClosedWaves`' `Held` state is the one owner of every closed run the page exposes: measured, carried, or
kept through a failed reread. The panel's `kept` is a count of rows, not an owner of any run, and it does not change.

**When the old answer is not kept.** If the held answer belongs to another programme (`s.slug !== slug`), is not an `ok` read,
or exposes no run, a failed reread gives `{ kind: 'failed' }` as today. With no run to keep, the failure must still be drawn,
and the panel draws the Finished section only for a failed read or for at least one run. The initial read's failure is
unchanged.

**`more` is normalised to `'idle'`.** A page read in flight when the reread started can never land, because its epoch is
superseded. A failed page's own line would offer a Try again that reads nothing. `'idle'` gives one alert, and `pageFailed`
false keeps `settle` out of its cut-back branch, which the base never takes on a failed reread.

**Show more's focus.** Hiding Show more uses the hand-off Task 6e already has. With no press recorded, the layout effect hands
the focus to `focusSurvivor`, and the reread line's Try again (`.prc-retry`) comes first. With a press recorded, `settle`'s
ordinary branch focuses the first row the press added, else `focusSurvivor`. The rules are unchanged; they meet a new trigger.

**One difference of words from the base, by the ruling.** A press that drew held rows and then waited on a page that a failed
reread superseded keeps those rows. `settle` says them (`moreShownWords(n)`), as the partial-failure rule says the rows of a
press whose page failed. The base drew nothing and said nothing. The reads, the presses and the busy flag are the base's.

## Review Focus

1. A failed reread while a press waits on its page: the press settles, the status stops saying "Reading more…", and the focus
   is handed on (Task 2, cases P1 and P2).
2. A failed reread when the next page had already failed: one alert, not two, and Try again re-reads the first page, not the
   old page (Task 2, case K1).
3. A failed reread of a programme whose held answer has no runs: the failed line still shows (Task 1, case Z1).
4. A failed reread, then Try again, then the new first page leaves out drawn rows: those rows are carried, not dropped, and
   the reads are the base's (Task 2, case T1).
5. A second reread while the first one's carry stands: the carry goes forward (Task 1, cases C1 and C2; review 5978 F1).

---

### Task 1: The hook keeps the held read through a failed first page, and the carry into a second reread is pinned

**Files:**
- Modify: `pwa/src/ledgers/ProgrammeRuns.tsx` (the `ClosedRead` type and `useClosedWaves`' first-page answer)
- Test: `pwa/test/finished-reread.test.tsx` (new `describe` blocks after "the carry"; the hook-alone harness `HookOnly` exists)

**Interfaces:**
- Produces: `ClosedRead`'s `ok` variant gains `reread?: 'failed'`. It is present only when the latest reread of the first page
  failed (rejected, or answered without a `runs` array) and the runs are the ones held before it. It is absent otherwise, so an
  unchanged state keeps its object identity. Doc comment: "The latest re-read of the first page failed: the runs are the ones
  held before it, and no page is read until a re-read lands."

- [ ] **Step 1: Write the failing cases**

  Add a block `describe('review 5978 F8: a failed first-page reread keeps what was held (the hook)', …)` with the real hook
  and panel (`start`, `startSixty`), each case once per trigger (`describe.each(TRIGGERS)`). Cases H1, H2 and Z1:
  - **H1, both trigger forms of failure** (rejected through `answerFail`, and answered `{ ok: false, error: 'unavailable' }`):
    `startSixty`, then `watchDrawn()`, reread, fail the first page. Expect `latest!.closed.kind` to be `'ok'`, its `reread` to
    be `'failed'`, `exposedIds(latest!)` to equal `OLD` (all 70 held), `drawnIds()` to equal `OLD.slice(0, 60)`, and the lowest
    drawn count to be 60.
  - **H2, no page from the old cursor:** `start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!))`. Press Show more twice (60
    shown, so the auto-load reads from `OLD[49]`). Leave that page pending, reread, and fail the first page (two calls are now
    pending, so pick them with `takeAll()` by `nextPage`). Expect
    `s.find.nextReads()` to equal `[OLD[49]]` after an empty `act`, so no second page read. Then answer the stale page with
    `OLD.slice(50, 70)` and no cursor. Expect `exposedIds(latest!)` unchanged, so it lands on nothing.
  - **Z1, nothing to keep** (Refresh only, outside `describe.each`; render `Harness` with `NO_LIVE` directly, because `start`
    clicks a fold that an empty answer does not draw): the first read answers `[]` with no cursor, then `latest!.reload()`, and
    that read fails. Expect `closed.kind` `'failed'` and the fold's failed line with `CLOSED_FAILED`. Open the fold first if
    `aria-expanded` is false.

  Add `describe('review 5978 F1: the carry goes into a second reread', …)`:
  - **C1:** `start(LIVE_LEAVES, …)` with `OLD.slice(0, 50)` and a cursor. Draw 60 (two presses; answer the page with
    `OLD.slice(50)`, no cursor). Reread with the first page `[300, ...OLD.slice(0, 49)]` and cursor `cursorAt(OLD[48]!)`, so
    the carried runs are `OLD.slice(49)`. Leave the auto-load's page pending. Refresh (`latest!.reload()`) and answer the
    second first page (pick it by `nextPage` false) with the same ids and cursor. Expect `carriedOf(latest!)` to be 21,
    `exposedIds(latest!)` to end with `OLD.slice(49)`, and `drawnIds()` to equal `[300, ...OLD.slice(0, 59)]`. Run 300 on top
    pushes one old row below the 60 shown, as the Task 6e Limits say.
  - **C2, through a failure:** the same up to the carry, then a Refresh whose first page fails, then Try again (click the
    fold body's `.prc-retry`) with the same first page. Expect the same carry of 21 and the same drawn ids at every step
    (`watchPresent` over `[300, ...OLD.slice(0, 59)]` reports none missing).

- [ ] **Step 2: Run them and record the red on the base**

  Run: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx -t "review 5978"`
  Expected on `47b4b5154f`: H1 and H2 red (`closed.kind` is `'failed'`; no row is drawn). Z1 green. C1 and C2 green: they
  pin existing behaviour. Their red is the mutation in Step 5. Copy each failure line into the task note.

- [ ] **Step 3: Implement the kept read in `useClosedWaves`' first-page answer**

  In both failure arms of the first-page `read(...)`: the non-array answer inside `setState`, and the rejection, which becomes a
  functional `setState`. When `s.slug === slug`, `s.read.kind === 'ok'`, and the exposed runs (`withCarry` when `s.carry` is
  set) number at least one, return
  `{ ...s, read: { ...s.read, more: 'idle', reread: 'failed' } }`. That keeps `s.carry` and `s.epoch`. Otherwise return
  today's `{ slug, read: FAILED, carry: null, epoch: mine }`. A successful first page builds a fresh `ok` read with no `reread`
  field, so the mark clears. Update the hook's and the type's doc comments: "a failed re-read keeps what was held".

- [ ] **Step 4: Run the file and the typecheck; all green**

  Run: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx` (H1, H2, Z1, C1
  and C2 pass. Edge B's failed case goes red until Task 2, which re-pins it.)
  Run: `cd pwa && ccrc test -- npx tsc --noEmit`, expecting exit 0.

- [ ] **Step 5: Mutation proofs (record each red line in the note)**

  - M1: restore the `FAILED` return in the rejection arm. H1 (rejected) goes red.
  - M2: in the kept read, set `epoch: mine`. H2 goes red (a second page read from `OLD[49]`).
  - M3: drop the "at least one run" condition. Z1 goes red (no failed line).
  - M4: in the success arm, compute `prev` as `s.read.runs` instead of through `withCarry`. C1 and C2 go red (F1).

- [ ] **Step 6: Commit**

  `git add pwa/src/ledgers/ProgrammeRuns.tsx pwa/test/finished-reread.test.tsx`, then commit:
  `fix(programme): a failed Finished reread keeps the runs it held (desktop polish Task 6s)`

### Task 2: The panel draws the kept rows, says the reread failed, and keeps parity

**Files:**
- Modify: `pwa/src/ledgers/runsClaimsWords.ts` (beside `CLOSED_FAILED`)
- Modify: `pwa/src/ledgers/RunsPanel.tsx` (`moreToCome`, `waitingOnPage`, the fold body, the header comment's FINISHED paragraph)
- Test: `pwa/test/finished-reread.test.tsx` (edge B's failed case re-pinned; new block)

**Interfaces:**
- Consumes: `ClosedRead`'s `reread?: 'failed'` (Task 1).
- Produces: `export const CLOSED_REREAD_FAILED = 'Could not read closed waves again; these are the ones read before. Try again.';`
  (proposed wording; the coordinator may change it before go).

- [ ] **Step 1: Write the failing cases**

  New `describe.each(TRIGGERS)('review 5978 F8: the panel after a failed reread: $name', …)`:
  - **D1:** `startSixty`, `sayings()`, reread, fail. Expect `drawnIds()` to equal `OLD.slice(0, 60)`. Expect exactly one element
    in `.prc-fold-body .prc-failed`, and its text to contain `CLOSED_REREAD_FAILED`. Expect `moreButton()` to be null, the
    status sayings to be `[]`, the fold toggle to read `finishedHeading(70, false)`, and `s.find.pending()` to be 0.
  - **T1, Try again:** after D1, click `.prc-fold-body .prc-retry`. Expect one first-page read (`nextPage` false). Answer it as
    `find` over `[...trigger.top, ...OLD]` (`answerAsFind`). Expect the failed line gone, the 60 ids still drawn (`watchPresent`
    over `OLD.slice(0, 60)` reports none missing), and Show more back. Answer every next-page read as `find` until none is
    pending. Record `s.find.nextReads()` and assert it equals the sequence measured on the base (Step 2 measures it).
  - **P1, a press that drew nothing waits:** `start(trigger, OLD.slice(0, 40), cursorAt(OLD[39]!))`. Press once: 40 drawn,
    and the auto-load reads the page from `OLD[39]`. Press again: it draws nothing and waits, with Show more
    `aria-busy="true"` and the status `READING_MORE`. Focus Show more, then reread and fail the first page (pick it by
    `nextPage`). Expect the status empty with no new count, Show more gone, 40 rows drawn, and the focus on
    `.prc-fold-body .prc-retry`. Also `.prc-fold-body` shows `.prc-retry`.
  - **P2, a press that drew held rows, then waits:** `start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!))`. Press once (40
    drawn), focus Show more, and press again: it draws 10, the auto-load reads the page, and the press waits. Reread, fail. Expect
    50 rows drawn and the status `moreShownWords(10)`. Expect the focus on the run link of the row at index 40, the first row
    the press added (Task 6e's press rule).
  - **K1, the page had failed first:** `start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!))`, press twice, fail the page
    (`CLOSED_FAILED` shows). Reread, fail. Expect exactly one `.prc-failed`, containing `CLOSED_REREAD_FAILED`. Clicking its Try
    again makes one first-page read (`nextPage` false), not a page read.

  Re-pin edge B's case "a reread that fails while Show more is focused". The failed line no longer holds the whole fold body:
  expect the drawn rows `range(200, 181)` kept and the line's text to contain `CLOSED_REREAD_FAILED`. Keep its focus
  assertions unchanged (Try again takes the focus). Update the file's header with a "TASK 6s" paragraph.

- [ ] **Step 2: Run them and record the red; measure T1's reads on the base**

  Run the file. Expected red: D1, T1, P1, P2 and K1 (no `CLOSED_REREAD_FAILED` yet, and Show more shows). To measure the base's
  reads for T1, run T1's schedule with the base's two product files, `git show 47b4b5154f:<path>` into the tree for the run only,
  then restore. Assert only `nextReads()`. Write the measured sequence into T1 and the note.

- [ ] **Step 3: Implement**

  - `runsClaimsWords.ts`: add `CLOSED_REREAD_FAILED` (above) next to `CLOSED_FAILED`.
  - `RunsPanel.tsx`: `const rereadFailed = held?.reread === 'failed';`. `moreToCome` adds `&& !rereadFailed`, and
    `waitingOnPage` adds `&& !rereadFailed`. In the fold body, after the list:
    `{rereadFailed && <FailedLine text={CLOSED_REREAD_FAILED} onRetry={retryClosed} />}`, placed before the page-failed line. The
    page-failed line cannot show at the same time, because `more` is `'idle'`. The auto-load effect is unchanged: its
    `moreClosed()` call is refused by the hook's epoch rule (M2 proves that rule).
  - The header's FINISHED paragraph: "A failed re-read of the first page keeps the rows drawn and says so with its Try again;
    Show more waits for a re-read that lands."

- [ ] **Step 4: Run the file, the three Runs & claims files and the typecheck; all green**

  Run: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx test/runs-claims-tab.test.tsx test/runs-claims-carries.test.tsx test/programme-screen.test.tsx test/programme-runs-answered.test.tsx test/control-census.test.ts`
  Run: `cd pwa && ccrc test -- npx tsc --noEmit`

- [ ] **Step 5: Mutation proofs (record each in the note)**

  - M5: drop `&& !rereadFailed` from `moreToCome`. D1 goes red (Show more present).
  - M6: drop it from `waitingOnPage`. P1 goes red (the status stays `READING_MORE`, and the focus is not handed on).
  - M7: give the reread line `onRetry={moreClosed}`. T1 and K1 go red (no first-page read).
  - M8: draw the line with `CLOSED_FAILED`. D1 goes red.
  - M9: in Task 1's kept read, keep `s.read.more` instead of `'idle'`. K1 goes red (two alerts).

- [ ] **Step 6: Commit**

  `git add pwa/src/ledgers/runsClaimsWords.ts pwa/src/ledgers/RunsPanel.tsx pwa/test/finished-reread.test.tsx`, then commit:
  `fix(programme): the Runs panel keeps drawn Finished rows through a failed reread and says so (desktop polish Task 6s)`

### Task 3: Task note, whole-package run, one push, one draft PR

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/finished-reread-keeps-rows.md`

- [ ] **Step 1: Write the note:** what changed and why (the table above, measured). Then the red and green lines of Tasks 1 and
  2, the mutation table M1 to M9 with each red line, T1's base read sequence, and the readers that now keep the closed runs
  through a failed reread (heading count, Claims scope, Resume target; read from the code, not measured). Then the limits: the
  P2 words difference, no screen reader speech measured, jsdom only. Then any `D-TBD-<slug>` departure.
- [ ] **Step 2: Run the whole pwa suite once:** `cd pwa && ccrc test -- npx vitest run --maxWorkers=2`, then typecheck. Its
  first result is the wave-done `suite:` word. Run the shared guards that read `pwa/` as well
  (`cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/single-definition test/anchors.test.ts test/citations.test.ts`
  after `npm ci` in `server/`).
- [ ] **Step 3: Commit the note, push once, and open one draft PR** from `ws/polish-reread-keeps-rows-253`. The PR names the
  ticket `runs-claims-reread-follow-ups` in words and cites no issue. Then measure and send the wave-done.

## Deviations found

None yet. A departure is written in the task note as `D-TBD-<slug>` and named in the wave-done.
