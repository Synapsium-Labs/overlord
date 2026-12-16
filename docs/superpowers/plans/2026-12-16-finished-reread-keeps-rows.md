# Finished rereads keep the rows they drew: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a reread of the Finished list's first page fails, every Finished row already drawn stays on screen and the
panel says the reread failed. The carry of exposed runs into a second reread gets a case that fails without it.

**Architecture:** `useClosedWaves` (`pwa/src/ledgers/ProgrammeRuns.tsx`) stays the one owner of the closed runs. That covers the
runs it measured, the runs it carries, and now the runs it keeps through a failed reread. A failed first page that follows a held
answer of this programme with at least one run no longer replaces it with `{ kind: 'failed' }`. One pure decider, called by both
failure arms, keeps the held read and its carry, marks it `reread: 'failed'`, and leaves the held chain's epoch behind, so no page
is read from the old cursor. The Runs panel draws the held rows and the new sentence with Try again (the first-page retry). It
hides Show more while the mark stands, so no press is possible where the base had none, and `settle` gains a reread-failed arm.
The hook and the panel land in one commit, so no commit shows kept rows without the alert.

**Tech Stack:** React 19 with TypeScript, vitest in jsdom with Testing Library, run through `ccrc test`.

**Spec:** the completion plan `docs/superpowers/plans/2026-11-23-desktop-polish-completion.md`, section "Task 6s: Finished
rereads keep the rows they drew". Background: the task note `docs/superpowers/programs/desktop-polish/finished-reread-focus.md`
(Task 6e: the carry, its readers and its Limits) and the wave brief of run 6135. The coordinator's go with changes, call 5878,
amended this plan (first version `9b79b55cd7`). Review 6143's fix round (call 5920) added Task 4 and the F4 wording fixes.

## Global Constraints

- The operator's ruling on item 1156 (2026-12-13): "Keep press-by-press parity and revisit the design without dropping shown rows."
- A failed reread keeps every drawn Finished row on screen and says the reread failed. No press adds or removes rows the
  operator did not ask for.
- No new read, route or server field, and no layout change. The Mail panel is out of scope.
- Task 6e's focus rules, Task 6f's press ordering and the partial-failure announcement stay as they are.
- Wording lives in `runsClaimsWords.ts`; the panel draws.
- Red first. Every product change has a mutation proof: removing it turns a named case red. The red and green evidence goes in
  the task note.
- Every commit is green: no commit in which a failed reread shows kept rows with no alert (call 5878, C).
- Fixtures are neutral (`prog-a`, `project-a`, `lane-a`). No picture comes from the live fleet. Nothing private goes in the repo.
- Tests and typechecks run only through `ccrc test -- <command>` from inside `pwa/`, with the package-local binaries
  (`./node_modules/.bin/vitest run --maxWorkers=2 …`, `./node_modules/.bin/tsc --noEmit`), in the foreground. Install `ui/` and
  then `pwa/` once (`npm ci` in each) before the first run.
- Files changed: `ProgrammeRuns.tsx`, `RunsPanel.tsx`, `runsClaimsWords.ts`, `pwa/test/finished-reread.test.tsx` and the new
  task note. `pwa/src/ledgers/runsTable.ts` (claim 11035, another run) and `RunsClaimsTab.tsx` stay untouched.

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
| A press waiting on its page | settles through the ordinary branch: `held` is null, so `waitingOnPage` is false; `shown` is not cut back | settles through the new reread-failed arm: `waitingOnPage` is false while the mark stands; `shown` is not cut back, as on the base |
| What the settled press says | nothing (no row is drawn) | the rows it drew, `moreShownWords(n)`, as the partial-failure rule says them (D-9834) |
| Where the focus goes from a removed Show more | Try again (`focusSurvivor`) | Try again (`focusSurvivor`), from the new arm |
| Try again's first page lands | replaces the failed read; the auto-load then reads from `shown` | the existing carry path, with the kept rows as "exposed before": rows the page leaves out are carried, and the auto-load reads from the same `shown`, filling the rest silently |
| Fold heading | `Finished · 0` | the count of the runs kept, with `+` while the unread cursor is held (Limits) |
| Other readers (Claims scope, Resume target) | lose the closed runs | keep what they had, as under a carry (Task 6e, review 5896 F3) |

**One owner.** `useClosedWaves`' `Held` state is the one owner of every closed run the page exposes: measured, carried, or
kept through a failed reread. Every reader sees that one view: the panel's rows, the fold heading's count, the Claims scope and
the head's Resume target (`newestRun`: "the newest closed one read"). The panel's `kept` is a count of rows, not an owner of
any run, and it does not change.

**One decider for the keep rule (call 5878, F).** A module-level pure function in `ProgrammeRuns.tsx`,
`keptThroughFailedReread(s: Held, slug: string): Held | null`, holds the rule: when `s.slug === slug`, `s.read.kind === 'ok'`
and the exposed runs (`withCarry` when `s.carry` is set) number at least one, it answers
`{ ...s, read: { ...s.read, more: 'idle', reread: 'failed' } }`, keeping `s.carry` and `s.epoch`; otherwise `null`. Both
failure arms call it and fall back to today's `{ slug, read: FAILED, carry: null, epoch: mine }` on `null`. It sits in the L4
hook file beside `withCarry`, the carry rule it extends: that bends the rings, and the PR says so, citing Task 6e's recorded
follow-up to move the carry rule into an L1 module (`finished-reread-focus.md`).

**When the old answer is not kept.** If the held answer belongs to another programme, is not an `ok` read, or exposes no run, a
failed reread gives `{ kind: 'failed' }` as today. With no run to keep, the failure must still be drawn, and the panel draws the
Finished section only for a failed read or for at least one run. The initial read's failure is unchanged.

**`more` is normalised to `'idle'`.** A page read in flight when the reread started can never land, because its epoch is
superseded. A failed page's own line would offer a Try again that reads nothing. `'idle'` gives one alert, and `pageFailed`
false keeps `settle` out of its cut-back branch.

**One failed-line slot (call 5878, J).** The fold body draws at most one `FailedLine` below the rows, in one place: with the
reread mark, `CLOSED_REREAD_FAILED` with `retryClosed`; else with a failed page, `CLOSED_FAILED` with `moreClosed`. The text and
the retry switch on the same node, so a reread that fails while the page-failed Try again holds the focus keeps that node and its
focus, and a repeated reread failure keeps the same node too.

**`settle`'s reread-failed arm (call 5878, A).** Placed before the cut-back branch: when the mark stands, it says the rows the
press drew (`moreShownWords(drawnCount - from)`, nothing for none), sends the focus to `focusSurvivor` when Show more left holding
it and the focus is on the page (the base's failed-reread outcome: Try again comes first), and does not cut `shown` back or touch
`kept`. After Try again lands, the auto-load reads from that same `shown` and fills the rest silently, as on the base.

**The arm leaves a closed fold to the cut-back (a departure from the text above, review 6143 F2, call 5920).** The arm's condition
is `rereadFailed && isOpen`. A closed fold draws nothing and says nothing, so a press settled with the fold closed keeps the base's
cut-back, and later presses read on the base's schedule. A fold closed on its own settles its press first, so the half matters only
when the fold closes in the same commit as the failure; case CF1 builds that commit and goes red without the half.

## Review Focus

1. A failed reread while a press waits on its page: the press settles, the status stops saying "Reading more…", and the focus
   goes to Try again (cases P1 and P2).
2. A failed reread when the next page had already failed: one alert on the same node, and Try again re-reads the first page, not
   the old page (cases K1 and J1).
3. A failed reread of a programme whose held answer has no runs: the failed line still shows (case Z1).
4. A failed reread, then Try again, then the new first page leaves out drawn rows: those rows are carried, not dropped, and the
   reads are the base's (cases T1 and C2).
5. A second reread while the first one's carry stands: the carry goes forward (cases C1 and C2; review 5978 F1).

---

### Task 1: A failed reread keeps the held runs; the panel draws them, says so, and keeps parity (F8)

One commit for the hook, the words and the panel (call 5878, C). Tests are written first and run red on the base product before
any source edit; the commit lands only when green.

**Files:**
- Modify: `pwa/src/ledgers/ProgrammeRuns.tsx` (`ClosedRead`'s `ok` variant, the new decider, `useClosedWaves`' two first-page
  failure arms, doc comments)
- Modify: `pwa/src/ledgers/runsClaimsWords.ts` (beside `CLOSED_FAILED`)
- Modify: `pwa/src/ledgers/RunsPanel.tsx` (`moreToCome`, `waitingOnPage`, the failed-line slot, `settle`, the header's FINISHED
  paragraph and the focus paragraph "A SHRINK THAT REMOVES A FOCUSED SHOW MORE")
- Test: `pwa/test/finished-reread.test.tsx` (new blocks after "the carry"; edge B's failed case re-pinned; a "TASK 6s" paragraph
  in the file's header)

**Interfaces:**
- Produces: `ClosedRead`'s `ok` variant gains `readonly reread?: 'failed'`, present only when the latest reread of the first page
  failed (rejected, or answered without a `runs` array) and the runs are the ones held before it; absent otherwise. Doc comment:
  "The latest re-read of the first page failed: the runs are the ones held before it, and no page is read until a re-read lands."
- Produces: `function keptThroughFailedReread(s: Held, slug: string): Held | null` (module scope, not exported).
- Produces: `export const CLOSED_REREAD_FAILED = 'Could not load closed waves again; showing the ones loaded before. Try again.';`
  (the coordinator's wording, call 5878 decision 1).

- [ ] **Step 1: Write the failing cases**

  Block `describe.each(TRIGGERS)('review 5978 F8: a failed first-page reread keeps what was held: $name', …)`, real hook and
  panel (`start`, `startSixty`):
  - **H1, both forms of failure** (rejected through `answerFail`, and answered `{ ok: false, error: 'unavailable' }` with no
    `runs`; two cases): `startSixty`, `watchDrawn()`, reread, fail the first page. Expect `latest!.closed.kind` `'ok'`, its
    `reread` `'failed'`, `exposedIds(latest!)` equal to `OLD` (all 70 held), `drawnIds()` equal to `OLD.slice(0, 60)`, and the
    lowest drawn count 60.
  - **H2, no page from the old cursor:** `start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!))`. Press Show more twice (60
    shown, so the auto-load reads from `OLD[49]`). Leave that page pending, reread, and fail the first page (pick the two pending
    calls apart with `takeAll()` by `nextPage`). Expect `s.find.nextReads()` to equal `[OLD[49]]` after an empty `act`. Answer
    the stale page with `OLD.slice(50, 70)` and no cursor. Expect `exposedIds(latest!)` to equal `OLD.slice(0, 50)` exactly.
  - **D1:** `startSixty`, `sayings()`, reread, fail. Expect `drawnIds()` equal to `OLD.slice(0, 60)`, exactly one
    `.prc-fold-body .prc-failed` whose text contains `CLOSED_REREAD_FAILED`, `moreButton()` null, status sayings `[]`, the fold
    toggle reading `finishedHeading(70, false)`, and `s.find.pending()` 0.
  - **T1, Try again:** after D1's steps, click `.prc-fold-body .prc-retry`. Expect one first-page read (`nextPage` false). Answer
    it as `find` over `[...trigger.top, ...OLD]` (`answerAsFind`). Expect the failed line gone, `watchPresent` over
    `OLD.slice(0, 60 - trigger.top.length)` reporting none missing (run 300 on top pushes the sixtieth old row past the sixty
    shown, as edge A's case asserts), and Show more back. Answer every next-page read as `find` until none is pending, and assert
    `s.find.nextReads()` equals the base's sequence, measured in Step 2.
  - **P1, a press that drew nothing waits:** `start(trigger, OLD.slice(0, 40), cursorAt(OLD[39]!))`. Press once: 40 drawn, and
    the auto-load reads the page from `OLD[39]`. Press again: it draws nothing and waits (`aria-busy="true"`, status
    `READING_MORE`). Focus Show more, reread, fail the first page (pick it by `nextPage`). Expect the status empty with no count,
    Show more gone, 40 rows drawn, and the focus on `.prc-fold-body .prc-retry`.
  - **P2, a press that drew held rows, then waits:** `start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!))`. Press once (40
    drawn), focus Show more, press again: it draws 10, the auto-load reads the page, and the press waits. Reread, fail. Expect 50
    rows drawn, the status `moreShownWords(10)`, and the focus on `.prc-fold-body .prc-retry` (call 5878, A).
  - **K1, the page had failed first:** `start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!))`, press twice, fail the page
    (`CLOSED_FAILED` shows). Reread, fail. Expect exactly one `.prc-failed`, containing `CLOSED_REREAD_FAILED`. Its Try again makes
    one first-page read (`nextPage` false), not a page read.
  - **J1, the same node keeps the focus:** as K1, but focus the page-failed line's `.prc-retry` and hold the element before the
    reread. After the failed reread, expect the one `.prc-retry` to be that same element, still `document.activeElement`, and the
    line's text `CLOSED_REREAD_FAILED`.
  - **I1, fail, Try again, fail again:** `startSixty`, reread, fail; hold the `.prc-failed` element. Click Try again and fail that
    first page too. Expect exactly one `.prc-failed`, the same element, `drawnIds()` still `OLD.slice(0, 60)`, and a further Try
    again making one first-page read (`nextPage` false).
  - **RS1, Resume's target:** `startSixty`, reread, fail. Then render
    `<HeadResumeSheet open onClose={() => {}} view={latest!} sessions={[]} fleetFrameSeen title="Programme A" project="project-a" />`
    and expect the sheet to name run `OLD[0]` (200, the newest closed run read; the live run 300 has left the frame and no page has
    read it). On the base the target is null and no sheet opens.
  - **C2, a carry through a failed reread:** `start(LIVE_LEAVES, OLD.slice(0, 50), cursorAt(OLD[49]!))` (once, outside
    `describe.each`). Draw 60 (two presses; answer the page with `OLD.slice(50)`, no cursor). Reread with the first page
    `[300, ...OLD.slice(0, 49)]` and cursor `cursorAt(OLD[48]!)`, so the carried runs are `OLD.slice(49)`. Leave the auto-load's
    page pending. Refresh (`latest!.reload()`) and fail that first page; then click Try again and answer its first page with the
    same ids and cursor. Expect `carriedOf(latest!)` 21 after each step, and `watchPresent` over `[300, ...OLD.slice(0, 59)]`
    reporting none missing throughout.

  Outside `describe.each`:
  - **Z1, nothing to keep** (Refresh; render `Harness` with `NO_LIVE` directly, because `start` clicks a fold that an empty
    answer does not draw): the first read answers `[]` with no cursor, then `latest!.reload()`, and that read fails. Expect
    `closed.kind` `'failed'` and the fold's failed line with `CLOSED_FAILED` (open the fold first if `aria-expanded` is false).

  Re-pin edge B's case "a reread that fails while Show more is focused": the drawn rows `range(200, 181)` stay and the line's
  text contains `CLOSED_REREAD_FAILED`; its focus assertions stay (Try again takes the focus).

- [ ] **Step 2: Run them on the base product and record the red; measure T1's reads**

  Run: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx`
  Expected on the base product: H1, H2, D1, T1, P1, P2, K1, J1, I1, RS1, C2 and the re-pinned edge B case red (`closed.kind` is
  `'failed'`, no row is drawn, no `CLOSED_REREAD_FAILED`); Z1 green. C2's red is the F8 evidence of a carry lost through a failed
  reread. Copy each failure line into the task note. To measure T1's base reads, add a throwaway case that runs T1's schedule and
  prints only `s.find.nextReads()`, run it on the base product, write the sequence into T1 and the note, and delete the throwaway
  case.

- [ ] **Step 3: Implement**

  - `runsClaimsWords.ts`: `CLOSED_REREAD_FAILED` beside `CLOSED_FAILED`.
  - `ProgrammeRuns.tsx`: the `reread` field and its doc comment; `keptThroughFailedReread` as the design says; the non-array arm
    inside `setState` returns `keptThroughFailedReread(s, slug) ?? { slug, read: FAILED, carry: null, epoch: mine }`; the
    rejection arm becomes a functional `setState` doing the same. A successful first page builds a fresh `ok` read with no
    `reread`, so the mark clears. Doc comments of the hook and the type: "a failed re-read keeps what was held".
  - `RunsPanel.tsx`: `const rereadFailed = held?.reread === 'failed';`. `moreToCome` and `waitingOnPage` each add
    `&& !rereadFailed`. The failed-line slot as the design says (one conditional `FailedLine` after the list, before Show more).
    `settle`'s reread-failed arm as the design says, before the `pageFailed || !isOpen` branch. The auto-load effect is
    unchanged: the hook's epoch rule refuses its read. The header's FINISHED paragraph: "A failed re-read of the first page keeps
    the rows drawn and says so with its Try again; Show more waits for a re-read that lands." The focus paragraph "A SHRINK THAT
    REMOVES A FOCUSED SHOW MORE": a reread that fails keeps the rows and hides Show more; a recorded press settles through the
    reread-failed arm, which says the rows it drew, hands the focus to `focusSurvivor` and does not cut `shown` back.

- [ ] **Step 4: Run the file, the neighbouring files and the typecheck; all green**

  Run: `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/finished-reread.test.tsx test/runs-claims-tab.test.tsx test/runs-claims-carries.test.tsx test/programme-screen.test.tsx test/programme-runs-answered.test.tsx test/control-census.test.ts`
  Run: `cd pwa && ccrc test -- ./node_modules/.bin/tsc --noEmit`, exit 0.

- [ ] **Step 5: Mutation proofs (each red line goes in the note; restore after each)**

  | Id | Mutation | Turns red |
  |---|---|---|
  | M1 | the rejection arm returns `FAILED` without the decider | H1 (rejected) |
  | M1b | the non-array arm returns `FAILED` without the decider | H1 (answered without runs) |
  | M2 | both arms spread the decider's answer with `epoch: mine` | H2 (a second page read from `OLD[49]`) |
  | M3 | the decider drops the "at least one run" condition | Z1 (no failed line) |
  | M10 | the decider sets `carry: null` | C2 |
  | M5 | `moreToCome` without `&& !rereadFailed` | D1 (Show more present) |
  | M6 | `waitingOnPage` without `&& !rereadFailed` | P1 (status stays `READING_MORE`, focus not handed on) |
  | M7 | the reread line's retry is `moreClosed` | T1 and K1 (no first-page read) |
  | M8 | the reread line says `CLOSED_FAILED` | D1 |
  | M9 | the decider keeps `s.read.more` | K1 (`closed.more` stays `'failed'`: with one failed-line slot two alerts cannot happen, so the rule is proven at the hook's seam) |
  | M11 | delete `settle`'s reread-failed arm | P2 (focus not on Try again) |
  | M12 | two separate failed-line conditionals instead of one slot | J1 (a new node; focus lost) |

- [ ] **Step 6: Commit**

  `git add pwa/src/ledgers/ProgrammeRuns.tsx pwa/src/ledgers/runsClaimsWords.ts pwa/src/ledgers/RunsPanel.tsx pwa/test/finished-reread.test.tsx`,
  then commit: `fix(programme): a failed Finished reread keeps the rows drawn and says so (desktop polish Task 6s)`

### Task 2: The carry goes into a second reread (F1)

**Files:**
- Test: `pwa/test/finished-reread.test.tsx` (new block `describe('review 5978 F1: the carry goes into a second reread', …)`)

**Interfaces:**
- Consumes: Task 1's C2 schedule and helpers.

- [ ] **Step 1: Write C1.** `start(LIVE_LEAVES, OLD.slice(0, 50), cursorAt(OLD[49]!))`. Draw 60 (two presses; answer the page
  with `OLD.slice(50)`, no cursor). Reread with the first page `[300, ...OLD.slice(0, 49)]` and cursor `cursorAt(OLD[48]!)`, so the
  carried runs are `OLD.slice(49)`. Leave the auto-load's page pending. Refresh (`latest!.reload()`) and answer the second first
  page (pick it by `nextPage` false) with the same ids and cursor. Expect `carriedOf(latest!)` 21, `exposedIds(latest!)` to end
  with `OLD.slice(49)`, and `drawnIds()` equal to `[300, ...OLD.slice(0, 59)]` (run 300 on top pushes one old row below the 60
  shown, as the Task 6e Limits say).
- [ ] **Step 2: Run it; green** (it pins behaviour the base already has). Of the new cases, Z1 and C1 are the two green on
  the base; every other new case is red there.
- [ ] **Step 3: Mutation M4:** in the success arm compute `prev` as `s.read.runs` instead of through `withCarry`. C1 and C2 go
  red (F1). Record the red lines, and restore.
- [ ] **Step 4: Commit** `test(programme): pin the carry into a second Finished reread (desktop polish Task 6s)`.

### Task 3: Task note, whole-package run, one push, one draft PR

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/finished-reread-keeps-rows.md`

- [ ] **Step 1: Write the note:** the plan amendment commit (call 5878); what changed and why (the table above, measured); the red
  and green lines of Tasks 1 and 2; the mutation table M1 to M12 with each red line; T1's base read sequence; the readers that
  keep the closed runs through a failed reread (heading count, Claims scope, Resume target, RS1 pinning the last). Deviations:
  D-9834. Limits: below.
- [ ] **Step 2: Run the whole pwa suite once:** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2`, then
  `cd pwa && ccrc test -- ./node_modules/.bin/tsc --noEmit`. Its first result is the wave-done `suite:` word. Run the guards that
  read `pwa/` as well (`cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/single-definition test/anchors.test.ts test/citations.test.ts`
  after `npm ci` in `server/`).
- [ ] **Step 3: Commit the note, push once, and open one draft PR** from `ws/polish-reread-keeps-rows-253`. The PR names the
  ticket `runs-claims-reread-follow-ups` in words and cites no issue, and says the keep rule's decider bends the rings (design,
  "One decider"). Then measure and send the wave-done.

### Task 4: Fix round 1 (review 6143, call 5920): pin the arm's three conditions

Review 6143 found three rules with no case behind them: the reread-failed arm does not cut `shown` back (F1), the arm's `isOpen`
half (F2), and the keep rule's same-programme half (F3). Its mutants X5, X1 and X2 each left all 81 cases green. This task adds a
case for each and proves it with that mutant, red with it and green without it, recorded in the note. Cases go in the F8 block
(`describe.each(TRIGGERS)`, both triggers) unless stated.

**Files:**
- Test: `pwa/test/finished-reread.test.tsx`
- Modify, only if F2's case cannot be built: `pwa/src/ledgers/RunsPanel.tsx` (`settle`'s arm and its comment)
- Modify: the task note (`docs/superpowers/programs/desktop-polish/finished-reread-keeps-rows.md`)

- [ ] **Step 1: NC1, nothing is cut back (F1).** P2's schedule: `start(trigger, OLD.slice(0, 50), cursorAt(OLD[49]!))`, press
  once, press again (it draws 10 and waits on the page from `OLD[49]`), reread, fail the first page. Click Try again and answer
  its first page with `OLD.slice(0, 50)` and `cursorAt(OLD[49]!)`. The auto-load reads the page from `OLD[49]`; answer it with
  `OLD.slice(50, 70)` and no cursor. Expect the next-page reads made after Try again to be exactly `[OLD[49]]`, and `drawnIds()`
  to equal `OLD.slice(0, 60)` once that page lands (the press's 60 stand, uncut). Measure, do not assume, the reads and rows at
  the tip first, then write the case to them.
- [ ] **Step 2: X5 red, then green.** In the arm, before its `return`, add
  `setShown((n) => Math.min(n, Math.max(FINISHED_FOLD, measuredRows)));`. NC1 must go red (expected: 50 rows drawn, not 60).
  Restore; NC1 green.
- [ ] **Step 3: CF1, the closed fold (F2).** P2's schedule up to the waiting press; then, in one `act`, close the fold (click
  the fold toggle) and fail the first page, so the press settles with the mark standing and the fold closed in one commit.
  Reopen the fold, click Try again, answer its first page with `OLD.slice(0, 50)` and `cursorAt(OLD[49]!)`, answer the auto-load's
  page with `OLD.slice(50, 70)` and no cursor. Expect `drawnIds()` to equal `OLD.slice(0, 50)` (the closed fold cut the press
  back, as the base does) and the status to have said no count.
- [ ] **Step 4: X1 red, then green, or drop the half.** Drop `&& isOpen` from the arm. If CF1 goes red under X1 and green
  without it, keep the half: add a paragraph to this plan's design ("`settle`'s reread-failed arm") recording the closed-fold
  exclusion as a departure from the plan's text (a closed fold draws nothing and says nothing, so the press keeps the base's
  cut-back and later presses read on the base's schedule), and record CF1 and its red in the note. If no schedule separates
  them, remove `&& isOpen` from the arm and the closed-fold sentence from its comment, drop CF1, and say in the note that the
  half was dropped because no case could tell it apart (call 5920).
- [ ] **Step 5: PG1, another programme's answer is not kept (F3).** Outside `describe.each`, beside the "a page of another
  programme" block: render with `prog-a`, answer its first page with runs, rerender with another programme, fail the new
  first page. Expect `latest!.closed.kind` to be `'failed'`.
- [ ] **Step 6: X2 red, then green.** Remove the `s.slug !== slug` half of `keptThroughFailedReread`'s condition. PG1 must go
  red (measured: `expected 'loading' to be 'failed'`, because the kept state names the first programme, so the second
  programme's view reads it as loading). Restore; PG1 green.
- [ ] **Step 7: Run the file, the neighbouring files and the typecheck** (Task 1 Step 4's commands). All green.
- [ ] **Step 8: The note:** a "Fix round 1" section with NC1, PG1 and CF1 (or the drop) and their X5, X2 and X1 red lines;
  "every new case was red, except Z1 and C1"; the `isOpen` Limit rewritten to what Step 4 found. Commit the tests, any
  `RunsPanel.tsx` change and the note together:
  `test(programme): pin the reread-failed arm's conditions (desktop polish Task 6s, review 6143)`.

## Limits

- The closed fold's heading keeps its count through a failed reread, with its unread-cursor mark (`+`) while Show more is
  hidden, where the base read `Finished · 0` (call 5878, K).
- The Claims scope and the head's Resume target keep the closed runs through a failed reread, where the base lost them (decision
  3); RS1 pins Resume's target.
- A press whose page the failed reread superseded says the rows it drew, where the base said nothing
  (D-9834).
- No screen reader's speech is measured; the cases run in jsdom only.
- The keep rule's decider sits in the L4 hook file until Task 6e's follow-up moves the carry rule into an L1 module.

## Deviations found

- **D-9834 (2026-12-16)** — `reread-press-says-its-rows` (wave 253): a press that drew held rows and then waited on a page that a failed reread superseded keeps
  those rows and says them (`moreShownWords(n)`), as the partial-failure rule says the rows of a press whose page failed. The base
  drew nothing and said nothing. `shown` is not cut back, as on the base, so after Try again the auto-load fills the rest
  silently. The reads, the presses and the busy flag are the base's (call 5878, decision 2; item 1156).
