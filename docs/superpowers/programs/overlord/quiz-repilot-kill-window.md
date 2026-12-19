# Overlord wave 401: the quiz pilot's kill windows (run 6344)

The note of run 6344 (programme `overlord`, wave 401, ticket `quiz-repilot-kill-window`), for the coordinator to fold into
the programme ledger. The issued block is 9939 to 9942; departures carry those numbers below. It covers which of PR
#3253's known limits still stand on `main`, what this wave built for the ones that do, how the two kill windows now
behave, and the mutants that hold each new guard.

## In short

- **Measured first.** Of PR #3253's limits, two still stand on `main` in their effect: the week's first pilot is counted
  only when its refusal comes back, and the runner counts a re-pilot against its own reading of the pilot key while the
  driver pins its own reading seconds later. The two kill windows changed shape when run 4809 replaced the same-directory
  re-pilot with attempts in directories of their own; one of them, (a), still let a pilot run on a key nobody counted.
  Section 1 is the table.
- **Task 2, built.** The week's first pilot is counted, and its row saved, before the driver is spawned. It is counted
  with no key, and takes the release and key its directory's pin names when the week closes, so what is counted is what
  was pinned (`countPilotOf`, `filledPilotsOf`).
- **Task 3, built.** Before every `arms` spawn on a directory that holds no pin yet, the runner passes what it counted:
  `--pilot-release`, and `--pilot-key-sha256` for a pilot counted against a key. The single-arm module compares its own
  fresh reading with each flag given, before its first pin, and refuses with the existing word **`release-moved`**,
  pinning nothing, on any difference (`countedPilotMovedOf`).
- **Task 4, built and pinned.** Window (a), a kill after the count's save and before the pin, is recovered: the directory
  holds no pin, which proves its pilot never ran, so the next tick counts it again (on the release read now, and on the
  key measured now when it was counted against a key) and runs it, unless the key moved to one another pilot of the week
  ran on; then it stays counted and spent (fail closed). A pilot counted with no key (a fresh attempt reopened with no key
  compared) whose release read now is one another pilot of the week ran on is not run either: nothing spawns and the
  attempt closes `release-moved` with its list as counted (fix round 1, review 6349 F1). And no pilot is spawned on a
  release the runner could not read: before a first pin, an unread stamp counts, saves and overwrites nothing (a keyed or
  keyless entry keeps the release it was counted on), spends none of the week's budget and closes nothing; the tick waits
  on the runner's own word `release-unread` and the next tick reads again (fix round 2, review 6354 F1). Window (b), a kill
  after the pin and before the result, cannot be proved unrun, so it stays spent, as before.
- **Task 5, done.** `quiz-pilot-checks.md` now says, at its top and in the places that described them, which of its
  sentences run 4809 and this wave superseded.
- **What held.** The week's one budget (two attempts) and never two pilots on one release or key are each pinned in every
  window below. The windows reach two pilot keys, never three: the cap of three is pinned by `reopenOf`'s table, and three
  keys are reachable only through run 4937 placements (§9; review 6392 F2, folded on the ledger pull request). A damaged
  `pilots` list still keeps a closed week closed. No gate-code file, no `ccd` verb or flag, nothing on the SAFETY list.

## 1. The measure: each limit against `main` (`3b0df90394`)

| Limit (where it was stated) | On `main` | Anchor | Built here |
|---|---|---|---|
| Window (a): a kill after the re-pilot permission's save and before the driver moved the pin closes the week on `release-moved`, the counted pilot unrun, and no later release reopens it (PR #3253, `quiz-pilot-checks.md` §7) | **Changed.** Run 4809 removed the permission and the same-directory re-pilot: a reopened week runs its fresh attempt in a directory of its own, counted at the reopening and saved before the spawn. A kill after that save and before the driver pins in the new directory is no longer lost: the next tick resumes `arms` there. But the resumed driver pins its own reading of the key, which may not be the one the reopening counted (the build moved, or the act runs on another account than the one the key was measured through), so the pilot can run on a key nobody counted | `deploy/history-quiz-unattended.mjs#reopenWeek`, `#actWeek` | Yes: tasks 3 and 4 |
| Window (b): a kill after the new pin and before the result closes the week on the pilot word; what the round spent stays; one later release reopens it once (PR #3253) | **Changed.** The resume runs in the attempt's own directory: on the same release the driver probes again (more spend from the pilot allowance, on the same ledger) and the attempt ends on its own word; on a moved release the driver refuses `release-moved`, which opens the week's one fresh attempt on the new release after a first attempt (call 3133) and keeps the week closed after a fresh one (the two-attempt cap). The pilot cannot be proved unrun, so it stays spent | `deploy/history-quiz-single.mjs#pinArmsRelease`; `deploy/history-quiz-unattended.mjs#reopenOf` | Pinned only (task 4) |
| The week's first pilot is counted when its refusal returns (PR #3253; `quiz-pilot-checks.md` §7) | **Stands.** Counted from the pin when the week closes. A kill before that save is no longer lost (the resume gets the refusal again and counts it from the pin), but the first pilot is the one pilot not counted before its spawn | `deploy/history-quiz-unattended.mjs#actWeek` (`if (!Object.hasOwn(w, 'pilots'))`) | Yes: task 2 |
| Two readings: the pilot is counted against the runner's reading, and the driver pins its own seconds later (PR #3253; `quiz-pilot-checks.md` §7) | **Stands, as keys.** The count is now a pilot key (stage B, B0). The reopening measures it through the closed attempt's account; the driver measures again through the act's own account and pins that. Nothing compares the two | `deploy/history-quiz-unattended.mjs#measuredPilotKeyOf`, `deploy/history-quiz-single.mjs#armsCommand` | Yes: task 3 |
| Review 3533: the note's window (b) sentence; "a stop that is not resumable" | **Gone.** Corrected by run 3538 (`quiz-account-room.md` §7) | — | — |
| Review 3533: the two pin readers | **Stands.** The runner's reader is now `pinnedPilotOf` (it was `pinnedReleaseOf`); the module's is `armsPinOf`. Out of this wave's scope | `deploy/history-quiz-unattended.mjs#pinnedPilotOf` | No (follow-up) |
| Review 3533: a damaged round reads as round 0 | **Stands**, pinned by run 3538; it concerns `--repilot`, which only a hand run passes now | `deploy/history-quiz-single.mjs#armsPinOf` | No |
| Review 3533: coverage left open | **Gone.** Closed by run 3538 | — | — |
| `--repilot` by hand decides nothing | **Stands**, and the runner no longer passes it (run 4809) | `deploy/history-quiz-single.mjs#repilotPrepare` | No |
| Stage B: a failure in the pilot's earlier batches ends the act on its word with no result, and the week "is never piloted again" | **Changed.** It still ends on its word with no result, but since run 4809 a week closed on any word outside `CLOSED_FOR_GOOD` reopens on a changed key | `deploy/history-quiz-unattended.mjs#reopenOf` | No |

## 2. What was built

| Piece | Where |
|---|---|
| `pilotKeySha256Of`: the one spelling of a counted key on the driver's command line (sha256 of the key's canonical bytes; null for anything that is no key) | `deploy/history-quiz-pilot.mjs` |
| `--pilot-release` and `--pilot-key-sha256` on `arms` (the key flag must be 64 lowercase hex, else `args-invalid`); `countedPilotMovedOf`, pure; the check in `armsCommand`, only while no pin stands, before `repilotPrepare` and the pin | `deploy/history-quiz-single.mjs` |
| `countPilotOf`, pure: what is counted before a spawn on a directory with no pin, and the flags; `filledPilotsOf`, pure: the key a keyless count takes from its pin when the week closes; `bindPilot`, the reads and the one save before the spawn; `weekPilotKey` given the act's account | `deploy/history-quiz-unattended.mjs` |
| Six existing cases' pins moved by task 2, in five hunks (one hunk sits in a loop that makes two cases): a first pilot's entry now names its directory, and a confirmed week carries its `pilots`; eleven new cases (the eleventh in fix round 1); the stub driver's `stateAtSpawn`, which keeps the state file as a spawn finds it on disk | `server/test/history-quiz-unattended.test.ts` |
| Fix round 2: the fixture home (`mkBox`) carries a release stamp (`v0.0.0`; `release: null` leaves none), as an installed box does, since the runner now spawns no pilot on a stamp it cannot read (without it 99 cases that reach `arms` stopped there, none of them about the stamp, and the runbook case, whose expectation names the stamp: 100 of 366 over the whole file, review 6392 F5); the first full run's case passes `--pilot-release v0.0.0` and counts its pilot on it; the pure table's unreadable and empty release rows answer `release-unread`, with two rows more, and a third row for `key-taken` on an entry counted with no release (no release flag passed, for U16); three new cases, (a), (b) and (c) of the ruling | `server/test/history-quiz-unattended.test.ts` |
| `RELEASE_UNREAD` (`release-unread`), one of the runner's `OWN_WORDS`: an `arms` act not spawned on an unread stamp, outcome `waiting`; `countPilotOf` asks it first; `bindPilot` answers `unread`, and the act stops the tick on it with the week untouched | `deploy/history-quiz-unattended.mjs` |
| `weekPilotKey` exported, for the case that pins its account arm | `deploy/history-quiz-unattended.mjs` |
| Six new cases for the driver's check | `server/test/history-quiz-single.test.ts` |

`countPilotOf`'s answers, by the row it is given (it is asked only while the directory holds no pin):

| The row | The count | Passed to `arms` |
|---|---|---|
| any row, the release read now no value (fix round 2): asked first | nothing (`release-unread`); no entry's counted release is overwritten, and the runner spawns nothing and waits on `release-unread` | nothing |
| no `pilots` key: the week's first pilot | counted now: `{ release, at_ms, out }`, no key | `--pilot-release` |
| its own entry (by `out`) with no key: a first pilot, or a reopening with no key compared (F1, call 3133) | the release refreshed to the one read now | `--pilot-release` |
| its own entry with no key, the release read now one another entry names (fix round 1) | nothing (`release-taken`); the runner closes the attempt `release-moved` without a spawn | nothing |
| its own entry with a key: a reopening that compared keys | release refreshed; the key moved to the one measured now through the act's account, unless that key is unmeasured or another entry of the week names it | both |
| its own entry with a key, the key now one another entry names | unchanged (`key-taken`) | both, as counted, so the driver refuses `release-moved` |
| no entry of its own (a run 4937 placement), a damaged list, a damaged own key | nothing | nothing (a placement is counted at its closure, as before) |

## 3. Gate-code edits

None. No hunk touches `deploy/history-gate.mjs`, `deploy/measure-history.py`, `deploy/history-replay.mjs` or
`ccd/history/lib.mjs`. The three files changed are in `PILOT_CODE_FILES`, so the pilot key moves with this change, as it
does with any change to them; the gate's code sha and its frozen-tree set do not.

## 4. The windows, as they now behave

Each row is one case in `history-quiz-unattended.test.ts` ("window (a)", "window (b)", and fix round 2's "an unread
stamp"), killed by a stand-in: the stub driver
writes what the real one has written by that point, then the quiz root turns read-only so the runner's save after the act
fails (`killedTick`). The stub then answers as the real single-arm module does at that point. All skip under root.

| Window | After | The pilot | The caps |
|---|---|---|---|
| (a), the first pilot: killed after the count's save, before the pin | the next tick counts it again on the release read then and runs it; it closes on its own word and takes its pin's key | recovered (no pin proves it unrun) | one entry; the attempt not spent; the fresh attempt still opens on a new key |
| (b), the first pilot: killed after the pin, before the result | the resume carries no binding; a moved release closes it `release-moved` with its pin's key; the next tick opens the one fresh attempt, counted on the new release before its spawn | spent (the pin stands) | two entries on two releases; no third attempt |
| (a), a fresh attempt, the key then moved to a new one | counted again in place on that key and run once; journalled | recovered | two entries, never three |
| (a), a fresh attempt, the key then back on one the week ran | stays counted as it was; the driver refuses `release-moved`; the week stays closed | spent (fail closed: running it would pilot a key twice) | two entries; no third attempt |
| (b), a fresh attempt | the resume carries no binding; a moved release closes it `release-moved` | spent | two entries; no third attempt |
| (a), a keyless fresh attempt (after `release-moved`), the box then back on the release the first attempt pinned (fix round 1) | nothing spawns; the attempt closes `release-moved`, its list as counted; journalled | spent (fail closed: running it would pilot a release twice) | two entries; no third attempt |
| (a), a keyless fresh attempt, then a stamp the runner cannot read (fix round 2, the report's case) | nothing spawns; the week row byte-for-byte as it was, still open; the tick waits `release-unread`; back on the release the first attempt pinned, the next tick closes it as the row above does | unrun, not spent until a readable release decides it | two entries; no third attempt |
| (a), a fresh attempt counted against a key, then a stamp the runner cannot read (fix round 2) | nothing spawns; the entry keeps the release it was counted on; once the stamp reads, it runs held to its count | recovered | two entries |
| the first pilot, a stamp the runner cannot read, absent then malformed (fix round 2) | nothing spawns and nothing is counted; once the stamp reads, the pilot is counted on it before its spawn and runs | not spent | none, then one entry |

## 5. Mutants

Run in a scratch worktree of the branch (`git worktree add --detach` under this session's temp root, the server's packages
linked in), never in the workspace: each mutant's text replaced exactly once, the wave's cases and their neighbours run
through `ccrc test` (`-t` over the wave's case names, the reopening, measure and placement cases), the file restored, and
the worktree removed after the round. A kill is a non-zero exit with named failed cases. Red first: against `main`'s runner
and driver (the pilot module carrying only the new helper), 14 of the first 15 new cases were red; the one green, window
(b) on a fresh attempt, pins behaviour this wave leaves unchanged on purpose. The sixteenth, added for U11, is red there
too: `main` does not export the measure.

All seventeen of the build round are killed. U11 survived the first round, because every tick case measures the key
through a stand-in; the case "given the account an arms act runs on, the real measure reads the key through it" was added
for it, and kills it.

Fix round 1 (review 6349) ran U2 again and six more, U12 to U17, the same way, on its own commit: all killed. Review 6349
F3 found the task 2 case did not check what its title said (U2 left it green). The stub driver now keeps the state file as
its spawn finds it on disk (`stateAtSpawn`), and the case asserts the count stands there.

**The counts below are fix round 2's, from whole-file runs** (review 6354 F3: the `-t` filtered runs above undercounted,
U14, U17 and U7 among them). Every mutant was run again on `c4d3f6d2d2`, the final code and tests of fix round 2 (the
commits after it change only this note and `quiz-pilot-checks.md`), each over the two whole files,
`history-quiz-unattended.test.ts` and `history-quiz-single.test.ts`, with no `-t` filter, 525 cases, all green unmutated. A
count is the failed cases of that run. The U-rows fail only in the runner's file and the S-rows and P1 only in the driver's.
These runs use the fixture home's new release stamp: `mkBox` now writes `v0.0.0` into the box's build stamp, as an installed
box has one, because since fix round 2 the runner spawns no pilot on a stamp it cannot read, and a fixture with no stamp
stopped every case that reaches `arms` before its pilot (99 red, none of them about the stamp, and the runbook case, whose
expectation names the stamp: 100 of 366 over the whole file, review 6392 F5; the coordinator ruled the default stamp in). The cases about an unread stamp ask for none by name (`release: null`).

All twenty-four live mutants are killed (25 rows, U17's retired). U17 is retired: fix round 2's guard at the top of `countPilotOf` (U18) stops an
unread release before `release-taken` is asked, so U17's null clause was dead code and was removed with its mutant. U16 first
survived the recount (its old killing row now answers `release-unread` before any flag is built); its guard still serves
`key-taken`, which passes the entry's own counted release, null for an entry an older runner counted on an unread stamp, so
the pure table gained that row, and U16 is killed. U18 reds the three new unread-stamp cases and the pure table, U19 the
three cases.

| Mutant | What it removes | Killed by (whole-file count at `c4d3f6d2d2`) |
|---|---|---|
| U1 | the first pilot's count before its spawn (`countPilotOf` returns no list) | task 2, the three first-pilot and keyless windows, the pure table, the two unread-stamp cases on a keyless or fresh count, the runbook case, the no-pin directory case and three placement cases (12 red) |
| U2 | the save of the count before the spawn | task 2 (the state file at the spawn holds no count), both first-pilot windows and the unread stamp on a fresh week (4 red) |
| U3 | the counted flags on the `arms` argv | the runbook case, task 2, task 3, the four windows that read the argv and two unread-stamp cases (9 red) |
| U4 | the `key-taken` rule (a key another pilot ran on is counted again) | window (a) back on a piloted key and the pure table (2 red) |
| U5 | the recount on a moved key | window (a) on a new key and the pure table (2 red) |
| U6 | the bind's "only while no pin stands" | the four windows past a pin and nine earlier pin-reading cases (13 red) |
| U7 | the closure's fill of the key from the pin | task 2, the three first-pilot and keyless windows, the report's unread-stamp case, the five F1 cases, three placement cases, the no-pin directory case, the roster-reader case, the release-moved reopen and the store-unreadable item (17 red) |
| U8 | the fill's "never over a counted key" | the three reopen cap cases, both window (a) cases on a fresh attempt, window (a) on the first pilot, task 3 and the closure's pure table (8 red) |
| U9 | the refreshed release on a keyless count | window (a) on the first pilot and the pure table (2 red) |
| U10 | the key measured at the spawn | both window (a) cases on a fresh attempt (2 red) |
| U11 | the measure through the act's account (`weekPilotKey`'s account arm) | the real-measure case named above (1 red) |
| U12 | the `release-taken` rule (a keyless count on a release another pilot ran on) | the keyless fresh attempt's window (a), the report's unread-stamp case and the pure table (3 red) |
| U13 | the `pilots-unreadable` arm (a damaged list) | the pure table (1 red) |
| U14 | the `not-counted-here` arm (a placement) | the pure table and five placement cases (6 red) |
| U15 | the `key-unreadable` arm (a damaged own key) | the pure table (1 red) |
| U16 | `releaseFlag`'s empty-or-null guard | the pure table's `key-taken` row on an entry counted with no release (1 red) |
| U17 | retired in fix round 2: `release-taken`'s guard on an unreadable release, dead code once U18's guard stands first | (removed with its guard; fix round 1 measured 6 red over filtered cases, and the review 8 over the whole file) |
| U18 | fix round 2's `release-unread` guard (no pilot on a release the runner could not read) | the three unread-stamp cases, (a) to (c), and the pure table (4 red) |
| U19 | the tick's stop on an unread stamp (`actWeek` ignores `bindPilot`'s `unread`) | the three unread-stamp cases (3 red) |
| S1 | the driver's refusal on a counted mismatch | the release and key mismatch cases (2 red) |
| S2 | the driver's "only while no pin stands" | the resume with a pin standing (1 red) |
| S3 | the release half of `countedPilotMovedOf` | the release mismatch case and the pure table (2 red) |
| S4 | the key half | the key mismatch case and the pure table (2 red) |
| S5 | the key flag's form check | the `args-invalid` case (1 red) |
| P1 | `pilotKeySha256Of`'s null for anything that is no key | the driver's pure table (a damaged key never matches) (1 red) |

Two guards have no row, and no mutant of them was measured (review 6392 F4): `actWeek`'s `bound.refused` branch, the
`release-moved` close with no spawn (U12 mutates only `countPilotOf`'s rule), and `filledPilotsOf`'s `Object.hasOwn` and
`Array.isArray` clauses.

## 6. Measurements

Fix round 2's, all through `ccrc test` with `--maxWorkers=2`, after a fetch of `origin/main` at `52c16e75dd` (the branch
merges with it cleanly; nothing was absorbed). The fixture home's release stamp (§5) is in every run of the runner's file.

| What ran | Result |
|---|---|
| the runner's and the driver's files, whole, at `c4d3f6d2d2` (the mutants' base) | 2 files, 525 passed |
| the eleven quiz suites (runner, driver, pilot rules and their neighbours), at `725e0538c8` | 909 passed, 1 skipped |
| the history suites that import the gate and pilot modules (cli, counters, lib, recall, replay) and the measure, at `725e0538c8` | 4473 passed, 2 skipped |
| `tsc --noEmit` for the server and for the test project, at `725e0538c8` | exit 0 |
| rings and single-definition, at `725e0538c8` | 2169 passed and 4 timed out under load (`Test timed out in 20000ms`); the 4 files run again alone, 73 passed: 2173 |
| growth-check and growth-caps armed (`env GROWTH_CHECK=1` inside the command), anchors, citations, oss-metadata, deviation-refs, ccd-contexts and topology-clean, in one batch on the docs commit | 273 passed and 1 failed: growth-check's armed end-to-end case, after 25.6 s under load; growth-check and growth-caps run again alone (`--maxWorkers=1`), 116 passed, none skipped |
| typecheck-tests, run `--local` | 12 passed |
| the ledger guard, run locally on the branch | passed by the head commit's `Ledger-Edit` trailer; layout ok |

`c4d3f6d2d2` adds one row to the runner's pure table and nothing else to code or tests, so the rows measured at
`725e0538c8` stand for it; the runner's file was run again whole there.

Fix round 1's, all through `ccrc test` with `--maxWorkers=2` on the round's code, after a fetch of `origin/main` at
`a621875428` (the branch merges with it cleanly; nothing was absorbed):

| What ran | Result |
|---|---|
| the eleven quiz suites (runner, driver, pilot rules and their neighbours) | 906 passed, 1 skipped |
| the history suites that import the gate and pilot modules (cli, counters, lib, recall, replay) and the measure | 4473 passed, 2 skipped |
| rings | 12 files, 138 passed |
| single-definition | 65 files, 2035 passed |
| growth-check and growth-caps, armed (`env GROWTH_CHECK=1` inside the command) | 116 passed, none skipped |
| anchors, citations, oss-metadata, deviation-refs, ccd-contexts | 93 passed |
| typecheck-tests, run `--local` (the test box has no browser package installed) | 12 passed |
| `tsc --noEmit` for the server and for the test project | exit 0 |
| topology-clean | 65 passed |

The build round's row for the growth guards, "armed, 168 passed", was wrong (review 6349 F2): that count was the unarmed
one, because a variable set outside `ccrc test --` does not reach the test box, so growth-check skipped its three arms. The
armed count is the row above. The build round's other counts were 905 quiz cases (one case fewer), 4473 history cases and
2173 for rings and single-definition together, on `77f5ea977c`. Its first run of a combined guard batch was killed by the
test slice's memory cap (exit 137) and is counted unmeasured. No suite named `history-gate*` exists; the history rows are
the suites that read the gate's code. The pull request's required checks (`build-pwa`, `test (agent)`, `test (pwa)`,
`test (server)`) passed on both of the build round's pushes.

## 7. Departures

- **9939, the first pilot is counted with no key.** The brief asked that the first pilot be counted before its spawn "as a
  re-pilot already is". A re-pilot is counted against a key the runner measured; the first pilot is counted with none and
  takes its pin's key when the week closes. The first pilot has no earlier key to differ from, so a key measured by the
  runner would add a second reading (the thing task 3 removes) and a new stop when the runner cannot measure it, for no
  rule it serves; the pin's own key is what the pilot ran on. Its release is counted and passed, so the driver refuses a
  move of it.
- **9940, the binding holds only while no pin stands.** A resume past the pin carries no flags: the pin's own rules
  (`pinArmsRelease`, the re-probe's re-key) govern it, and a pilot that may have run is never counted again.
- **9941, the key is measured through the act's account.** The reopening measures the key through the closed attempt's
  recorded account; the act may run on another (`weekAccountChoiceOf`). Before the spawn the runner measures it again
  through the act's own account, writing the `gh` stub under the setup's folder (the act's `--out` is the driver's to make
  and must not exist before it), and counts the pilot again when it moved. One more `--version` spawn per fresh attempt;
  it spends nothing.
- **9942, one word for both halves.** A release and a key that differ from the count refuse with the same existing word,
  `release-moved`, which the runner already reads (a fresh attempt with no key compared after a first attempt, call 3133;
  the cap after a fresh one). No new driver word was added. (Fix round 2 adds one runner word, `release-unread`, among the
  runner's own `OWN_WORDS`: a tick that spawned nothing waits on it. The driver's refusal words are unchanged.)

## 8. For the ledger fold

- Wave 401 (run 6344): every first and fresh-attempt pilot of the weekly quiz is counted, and its row saved, before its
  `arms` spawn (a run 4937 placement, and a first pilot an older runner spawned, are still counted at their closure, §9;
  review 6392 F3); the driver is
  held to the counted release and key until its first pin (`release-moved` otherwise); window (a) is recovered where no
  pin proves the pilot unrun, and stays spent (fail closed) where the key moved to one already piloted, or, for a pilot
  counted with no key, where the release read now is one already piloted (fix round 1, review 6349 F1: `release-taken`,
  no spawn); window (b) stays spent. No pilot is spawned on a release the runner could not read: before a first pin an
  unread stamp counts, saves and overwrites nothing and the tick waits on the runner's word `release-unread` (fix round 2,
  review 6354 F1). Departures 9939 to 9942.
- `quiz-pilot-checks.md`: fix round 2 adds `release-taken` and the unread-stamp stop to the superseded-windows bullet, and
  marks the unreadable-stamp bullet's wave 401 clause superseded.
- `quiz-pilot-checks.md`'s superseded sentences are marked at its top, §3 and §7 (fix round 1 marked five more: the
  re-pilot `out-refused` bullet, the unreadable stamp, A5's journal line, A7's `repilotOf` and §3's two-readers row).
- Follow-ups, unchanged by this wave: the two pin readers' consolidation (review 3533); the doctor's quiz check (ticket
  `quiz-doctor-run-age`).

## 9. Known limits

- **A placement (run 4937) is still counted at its closure**, from its pin, and its spawn carries no binding: a placement
  re-runs the same pilot on another lane and is uncounted on the same key (`placementCountsOf`). A key that moves between
  the placement's decision and its pin is counted from the pin, so it fails closed toward the cap, but the placement is not
  held to a counted key.
- **A pilot held to its count can lose its attempt to a move within seconds.** If the release or key moves between the
  runner's reading just before the spawn and the driver's reading, the driver refuses `release-moved` with nothing pinned.
  After a first attempt that opens the fresh attempt (call 3133); after a fresh attempt the week stays closed with the
  pilot counted and unrun. The directory holds no pin, so the code could prove it unrun, but the runner does not give a
  `release-moved` refusal a meaning of its own here.
- **The resume past the pin re-keys silently.** When the build moves under a resumed attempt whose pin stands on the same
  release, the driver probes again and re-keys its pin (stage B fix round 1, M2), while the row keeps the key it counted.
- **A reopening on an unread stamp still opens the fresh attempt** (`reopenWeek` decides on the key, not the release), and
  counts its entry with release null. Nothing is spawned on it: its first `arms` act waits `release-unread` until the stamp
  reads, and the entry then takes the release read. The attempt is one of the week's two either way.
- **The `release-unread` wait is quiet** (review 6392 F1). Before fix round 2 a stamp the runner could not read reached
  the driver, which refused `tree-unmeasured`; the week closed and the server mailed its coordinator. Now nothing is
  spawned and the tick posts outcome `waiting` with the word `release-unread`, which is in neither
  `QUIZ_STATUS_MAIL_WAITING_WORDS` nor `QUIZ_BLOCKED_WORDS` (`server/src/continuity/quiz.ts`), so the week it starts in
  raises no stop mail and no operator item. The operator sees the last record on the Shadow lanes card; the waiting-streak
  mail (`quizWaitingStreakOf`) comes once the waiting ticks span two ISO weeks, and its text points at account room, the
  wrong remedy for a stamp; and the doctor's quiz check warns on `refused` and `failed` only, so it reads PASS. The attempt
  cannot wait past its week: the week-end tick closes it. The mail and doctor word for `release-unread` goes to the doctor
  follow-up (`quiz-doctor-run-age`).
- **A first pilot the runner spawned before this change** (a running row with no `pilots`) is still counted at its closure.
  It meets only a week in flight across the update.
- **A damaged own entry** (a key in a wrong form on a running row) is passed no binding; reopenOf reads it as unmeasured once
  the week closes, so it keeps the week closed.
- Nothing here ran on the fleet box: no live quiz run, no real Claude Code spawn, no timer act.

## 10. Waves left

0 to 1 in this thread: the doctor's quiz check (ticket `quiz-doctor-run-age`) follows once its file is free.
