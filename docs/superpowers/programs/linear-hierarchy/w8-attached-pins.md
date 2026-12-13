# Run 5898 (`w8-attached-pins`): the attached-issues wiring cases, made to go red

Linear hierarchy wave 8, a follow-up to Task 8.3 ("Attached issues as evidence", D-8808; Refs #3123). The attached-issues
read is wired into the team link and merged (#4844). Its second review (run 5897) found no confirmed defect and was
accepted at the review-round cutoff, with three test gaps carried here: F3, F2 and O1 (#4844's "Known limits"). This run
closes them. **Tests only**: no file under `server/src` changes, and the read behaves as it did.

All of it is in `server/test/linking-attached-wiring.test.ts`. The suite had 13 cases, and now has 18.

## The three gaps

| Gap | What could pass unseen | What the suite does now |
|---|---|---|
| F3 | The refused-read case (A5) stayed green when the refusal never took effect (the review's E1: the test's `setLinear` swap made a no-op, so the second read is measured). On the live fixture a measured read of the new URLs gave the same offer as the kept tally. | A5's second read asks three URLs (`THREE`, the first three of the live answer) whose measured answer would **link** the project. A refusal that does not take effect now reads as a link, not as the same offer. A new control case, "control for A5", runs the same second read with Linear answering and shows it does link (`ids: 3, of: 3`), so A5's "still offered" cannot hold because the second read was not decisive or never happened. |
| F2 | The "not asked" checks (F1's second pass, F2's pass before the retry, A4) waited a fixed 300 ms of real time for a read the sweep never awaits. A read later than that was not seen. | They wait for a positive signal instead: the team link's decision of the project (below). No fixed wait is left in the suite. |
| O1 | Nothing pinned that the read is not attempted while a Linear service is missing (the review's E2: the services check removed from `readAttached`'s first line). The read throws inside the reader, is caught and logged, and the decision does not change. | A passthrough spy on the reader (`readAttachedIssues`, through `vi.mock`, calling the real one) shows it is never called. Three new cases leave out one service each (`linearRate`, `linearJournal`, `linearPolicy`) and keep the fetch, so an ask would also be counted. The no-services case now pins the reader too. A control case shows the spy sees the watcher's one call, with the project's URLs, when every service is there. |

The no-services case's comment now says what it pins: the decision, and that the reader is never reached. It says why the
spy is needed: with no services there is no fetch to count an ask, and a read attempted anyway would be caught.

## The positive signal (F2)

The watcher's visibility step is one awaited chain, `measureVisibility`: the visibility tick, then `readAttached`, then
the team link's `linkTeams`. While the Linear store is listed, `linkTeams` decides every listed project on every pass
(it returns early when the store is not listed, which cannot happen in the rig). It either links the project
automatically (`linkTeamAuto`, answering `true`) or writes its candidates (`recordTeamCandidates`, which it also does for
a keyed project, with none). The rig spies on those two methods of the coord store it built. `Rig.decided()` counts the
project's decisions, and `sweep` and `pass` wait for the count to move. By then the pass's read has decided whether to
ask, and has asked, and the "not asked" check reads the count at once.

This uses only what the rig already holds (its own `CoordStore`), and no seam was added to the source.

**What it relies on, and how that is pinned.** The signal bounds the read only while `measureVisibility` awaits
`readAttached` before `linkTeams`. The mutant that stops awaiting it (`F2-unawait`) turns seven cases red: the three
live-answer cases, F1's, A4, A5 and A5's control. These are mostly the first sweep's link and offer waits, not the "not
asked" lines: F2's refused-read cadence case stays green under it. So a change that breaks that order turns the suite
red through other cases; it does not turn every "not asked" check red by itself (review 5901, F4).

**What it cannot see.** An ask from somewhere other than the read step. Two other suites cover that: the off guard
(`linking-attached-off.test.ts`) pins the callers of `readAttachedIssues`, so that `watch.ts` calls the reader once,
inside `readAttached`, and `linking-attached-capture-reach.test.ts` covers the capture door's read. A read held off by
`attachedReading` (one read at a time) cannot hide anything here, because each pass's decision comes after its own read.

**What it shows.** The `F2-late-every-due` mutant makes every project due and starts the read 500 ms late. Against the
suite as merged, only the three L1 cadence cases go red: F1's and F2's watcher cases pass, because their fixed wait ends
before the late ask. Against this suite, both go red at their "not asked" lines (`expected … length of 4 but got 8`, and
`… of 2 but got 4`).

## Mutants

Each mutant was applied by a script in the session's scratch directory. The script replaces one exact string (two, for
`F2-late-every-due`), runs the wiring suite through the fleet test slice from `server/` with `--maxWorkers=2`, restores
the file, and checks the restored bytes are equal to the original. "Before" is the suite as merged in #4844 (13 cases).
"After" is this branch (18 cases). The tree was clean against the commit after every run.

| Mutant | What it changes | Before | After | Red after |
|---|---|---|---|---|
| E1 | the test's `setLinear` is a no-op, so the "refused" read is measured | 0 failed, 13 passed | 1 failed, 17 passed | A5 |
| E2 | `readAttached`'s first line checks no Linear service | 0 failed, 13 passed | 4 failed, 14 passed | the no-services case and the three without-one-service cases |
| E2-rate | only the `linearRate` check removed | 0 failed, 13 passed | 1 failed, 17 passed | without `linearRate` |
| E2-journal | only the `linearJournal` check removed | 0 failed, 13 passed | 1 failed, 17 passed | without `linearJournal` |
| E2-policy | only the `linearPolicy` check removed | 0 failed, 13 passed | 1 failed, 17 passed | without `linearPolicy` |
| F2-late-every-due | every project due, and the read starts 500 ms late | 3 failed, 10 passed | 5 failed, 13 passed | the three L1 cadence cases, F1's case and F2's case |
| F2-unawait | `measureVisibility` does not await `readAttached` | 6 failed, 7 passed | 7 failed, 11 passed | the three live-answer cases, F1's, A4, A5, A5's control |
| R1-every-due | every project due (`at: null` in `attachedReadDue`) | 5 failed, 8 passed | 5 failed, 13 passed | the three L1 cadence cases, F1's case and F2's case |
| R1-zero-tally | the refused answer stored as a zero tally | 1 failed, 12 passed | 1 failed, 17 passed | A5 |
| R1-measured | the refused read marked `measured: true` | 1 failed, 12 passed | 1 failed, 17 passed | F2's case |
| R1-keyed | `keyed: false` at the watcher's projection | 1 failed, 12 passed | 1 failed, 17 passed | A4 |
| R1-delete | an unmeasured read deletes the kept tally | 1 failed, 12 passed | 1 failed, 17 passed | A5 |

The R1 rows are review 5894's five mutants, from `w8-capture-fixture.md`'s fix-round table. Their "before" counts match
that table. The brief asks that "M2, M5 and round 1's zero-tally mutant" stay red. The review report that numbers them
had been removed from disk by the time this run read it, so all five were measured. All five stay red, on the same cases.

## Suites run

From `server/`, through the fleet test slice (`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 …`), after the
build was complete.

| Run | Result |
|---|---|
| `linking-attached-wiring`, five times in a row | 18 of 18, five of five |
| `linking-attached-capture`, `-capture-door`, `-capture-reach`, `-issues`, `-off`, `-urls`, in one run | 6 files, 78 passed |
| every `linking-` and `watch` suite, in one run | 39 files, 1014 passed, in 216 s |
| `topology-clean`, `anchors`, `citations`, in one run, with this note in the tree | 3 files, 78 passed |
| `npx tsc --noEmit -p test/tsconfig.tests.json` | exit 0, no `error TS` line. A first try had 8 errors, all in `agent/src`, because the agent package's dependencies were not installed in this work tree. After `npm ci` in `agent/` it was clean |
| `node .github/ci/ledger-guard.mjs --base origin/main` | passes: no existing programme or plan file is edited, and the new note takes the layout |

## Departures from the brief

None from the plan. The two control cases ("control for A5", "control for O1") are the brief's own: it asks for both.
Each shows that its case's negative check can see what it says it cannot find (review 5901, F2). Beyond the brief:

- **Three single-service mutants** (E2-rate, E2-journal, E2-policy) and **two F2 mutants** (F2-late-every-due,
  F2-unawait), measured beside the named ones.
- **The review report was not on disk.** The brief names it under the reviewer's clips directory, and that directory
  was gone when this run started. The work was read from the brief, #4844's "Known limits" and `w8-capture-fixture.md`.
