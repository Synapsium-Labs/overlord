# Effortless install, follow-up `budget-1`: a case made of several real runs takes its bound from its count

Run 5872, wave 12 of 13 (ticket `proof-budget-1`), moved ahead of wave 11's landing by coordinator calls 5296 and 5315,
with a scope addendum (call 5318) that adds `ccrc-doctor-core-state.test.ts`. The plan is
[`docs/superpowers/plans/2026-12-13-effortless-install-install-test-budgets.md`](../../plans/2026-12-13-effortless-install-install-test-budgets.md),
bound by the plan index's Global constraints. Deviations D-9623 and D-9624 were issued to this run and are defined below and
in the plan.

## What this ticket fixes

Server test cases made of several real runs (a `ccrc install`, or a `ccrc doctor` several times) sat on vitest's 20 s per-case
default, and a loaded CI shard timed them out with no change of their own: #4809 was held red by four to six
`ccrc-install-units.test.ts` cases and four `ccrc-install-graphify.test.ts` cases (full-ci run 49076747266, job
150963588347), and `ccrc-doctor-core-state.test.ts`'s land-probe case failed on `main` itself (PR run 49075925774, server
5/12, 20,321 ms; review run 5870 measured 22,541 ms alone on the test box at `bc0656029a`). The defect is headroom, not a
hang. Every assertion is kept: a case changes only its opener (the bound and the count check), and its body does not change.

## How the scope was measured

- **Which cases install, and how many times.** A local line in `countInstallerRun` (never committed) logged each counted
  `ccrc install` with the running test's name, over one local run of the fourteen candidate files at `bc0656029a` (every file
  that imports `ccrc-installFixture.ts` and runs `runInstall` or the graphify file's copied runner, and `macos-platform`,
  `ccrc-setup`, `ccrc-sizing`, `node-pin`, `settings-defaults-census`, `slice-limits-config`). The same was done for
  `runDoctor` over `ccrc-doctor-core-state.test.ts`. A count is exact: it is what the runner spawned, not what the source
  suggests.
- **Each case's opener and bound** from a TypeScript syntax scan of the source: `it`, `itLinux`, `itDarwin`, `it.skipIf(…)`,
  `.each`, `itInstalls(…)`, and a describe block's own `{ timeout }`.
- **Hosted durations** from the green merge-queue run 49075601010 (head `7257466ad2`, its twelve server shards' logs), and
  the loaded figures from job 150963588347, where the graphify file took 830 s.
- The local run was itself loaded (the test slice's four CPUs, all three heavy slots held): 39 cases timed out at 20 s and
  four failed on this box's environment, which CI does not show. Its durations are not cited as hosted figures.

## Scope: the cases that run `ccrc install`

| file | cases | run an install (counted) | already wrapped | wrapped here | not wrapped (below) | slowest hosted, green queue (ms) | slowest loaded (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `ccrc-install-codex.test.ts` | 86 | 17 | 0 | 17 | 0 | 30834 | - |
| `ccrc-install-graphify.test.ts` | 93 | 53 | 12 | 40 | 1 | 22050 | 37457 |
| `ccrc-install-landing.test.ts` | 55 | 35 | 4 | 28 | 3 | 16016 | - |
| `ccrc-install-private-node.test.ts` | 8 | 5 | 3 | 2 | 0 | 13289 | - |
| `ccrc-install-role.test.ts` | 40 | 20 | 0 | 20 | 0 | 23680 | - |
| `ccrc-install-tree.test.ts` | 94 | 62 | 31 | 30 | 1 | 18627 | - |
| `ccrc-install-units.test.ts` | 63 | 27 | 4 | 21 | 2 | 17333 | - |
| `ccrc-install-versioned.test.ts` | 43 | 28 | 24 | 3 | 1 | 13324 | 23001 |
| `ccrc-sizing.test.ts` | 26 | 21 | 6 | 0 | 15 | 12359 | - |
| `node-pin.test.ts` | 5 | 2 | 0 | 2 | 0 | 6919 | - |
| `settings-defaults-census.test.ts` | 7 | 1 | 0 | 0 | 1 | - | - |
| `slice-limits-config.test.ts` | 32 | 2 | 0 | 2 | 0 | 7987 | - |

`ccrc-setup.test.ts` and `macos-platform.test.ts` run no counted install. "Wrapped here" opens through
`itInstalls(<count>[, <runner>[, <minimum>]])`:
- a case on the bare default takes the count's bound;
- a case that carried an explicit literal bound keeps it as the minimum (`atLeastMs`) when it is above the new formula's
  bound, and drops it when it is not, so no bound is lowered;
- a case inside a describe block with its own `{ timeout: scaled(60_000) }` keeps that block's 60 s as its minimum where
  the count's bound is lower (three graphify cases), because a case's own bound replaces its block's.

The five whole-spine cases final review F4 pinned at `}, scaled(60_000));` (or `platformDeadline(60_000)`) open through
`itInstalls` too, with their counts (codex's two at 2, landing's at 3, role's at 3 and 2). Their bound rises on both
platforms (80 or 110 s on Linux, 240 or 330 s on the Mac, against 60 s and the Mac's 180 s; codex's two take a 180 s
minimum, below), and the F4 pin now requires the wrapper with that count and no closing bound of the case's own, which would
replace the wrapper's; a minimum passed to the wrapper is allowed but not required (review 5888's A1 and F1(b), call 5366).

### Cases the wrapper cannot open, given the count's bound by hand

An `.each` table cannot open through `itInstalls`, and a case whose install runs from a parent the counter cannot see would
fail the wrapper's count. Each takes `installBudgetMs(<count>)` as its explicit timeout instead, the convention
`ccrc-install-private-node.test.ts` already used for such a case:

| file | case (stem) | installs | how | hosted (ms) |
|---|---|---:|---|---:|
| `ccrc-install-graphify` | a configured store root (set in %s) … | 1 per row | `.each` | 6607 (loaded 11086) |
| `ccrc-install-landing` | wave 181: where ccrc auth refuses … | 1 per row | `.each` | 5133 |
| `ccrc-install-landing` | wave 204: an absolute CCRC_AUTH_SECRET_PATH with %s … | 1 per row | `.each` | 5197 |
| `ccrc-install-landing` | wave 204 fix round 1, A1: a shape systemd accepts … | 1 per row | `.each` | 5108 |
| `ccrc-install-tree` | W29-I1: %s places the settings reader … | 1 per row | `.each` | 2171 |
| `ccrc-install-units` | a crash pair whose ~/.ccrc/migrating-to %s is REFUSED … | 1 per row | `.each` | 645 |
| `ccrc-install-versioned` | a version NAME that is %s is refused … | 1 per row | `.each` | 475 (loaded 820) |
| `ccrc-install-landing` | four `CCRC_UPDATE_VERIFIED is honoured / stays stripped when the parent …` cases | 1 | `ccrc install` from a parent the case writes (a legacy `ccrc … update` script, `bash -c`, `python3`), so the runner counts no `install` verb | 7031 to 7124 |

No describe block around them carries a bound of its own, so none is lowered. The count is not asserted for these: that
would need a second counter, which this ticket does not add.

### Left on their bound, and why

| file | case (stem) | installs | why left | hosted (ms) |
|---|---|---:|---|---:|
| `ccrc-install-units` | a FOREIGN ccgpt-usage@ unit pair … | 1 | its bound is `installBudgetMs(2)`, above its count's | 8597 |
| `ccrc-sizing` | fifteen cases | 1 | each is bounded `installBudgetMs(1) + scaled(30_000 or 60_000)`, the same formula plus the sizing op's measured extra | 10781 to 12359 |
| `settings-defaults-census` | T: the rows are well formed … | 0 | its two installs run in a `beforeAll` under `CENSUS_BUDGET_MS`; the measurement credited them to the next case | - |
| `ccrc-install-role` | the run this describe measures succeeded, ending with doctor at exit 0 | 1 | `runInstallTty`, the pty runner (below) | 7046 |
| `ccrc-install-units` | the run this describe measures succeeded (macOS only) | 1 | `runInstallTty` | macOS |

The pty runner holds its own guard, `platformDeadline(19_000)`, inside `runInstallTty`, so the install it runs ends at 19 s
on Linux whatever the case's bound is. Raising that guard, and counting the pty runner's install, is a follow-up: it changes
a deadline inside the runner and is not this ticket's opener-only change.

`ccrc-setup.test.ts`'s three projects-root cases and `ccrc-sizing.test.ts`'s four update cases run a real install through
`spawnSyncGroup` or `ccrc update`'s spine; each already carries an explicit bound of 120 s.

## The formula's constants (D-9623)

The brief's premise was that wrapping the bare cases is enough. Measured, it is not. On the loaded shard that timed the
cases out (job 150963588347), the slowest single-install case took 23,731 ms ("treats markers QUOTED in the operator's prose
as prose, not as markers", killed at 20 s) and the slowest two-install case 37,457 ms ("is idempotent: a second run finds
nothing left to remove", under its block's 60 s). The formula gave 30 s and 45 s, 1.26 and 1.20 times those figures, under
the family's own rule (`SLOWEST_HOSTED_MS`'s pin: each bound at least twice the slowest hosted figure for its count).

- `INSTALL_RUN_MS` 15,000 → 30,000: one more install cost 37,457 − 23,731 = 13.7 s on that shard; twice that, rounded up.
- `INSTALL_CASE_BASE_MS` 15,000 → 20,000: the single-install bound is then 50 s, at least 2 × 23,731 ms.
- `SLOWEST_HOSTED_MS` `{ 1: 14_660, 2: 21_521, 3: 20_146 }` → `{ 1: 23_731, 2: 37_457, 3: 20_146 }`.
- Bounds on Linux at scale 1: one install 50 s (was 30), two 80 s (45), three 110 s (60); on macOS three times that.
- Every reader of `installBudgetMs` gains with it: `ccrc-update-phases`' `UPDATE_SPINE_CASE_MS` (80 s), `ccrc-update-private-node`'s
  three (80, 170 and 230 s), `settings-defaults-census`' `CENSUS_BUDGET_MS` (240 s) and `ccrc-sizing`'s fifteen. Their comments
  that quoted the old seconds are corrected. A bound only waits longer for a slow case; no assertion changes.
- `LANDING_TWO_INSTALL_MS` (60 s) and `PERSONAL_TMUX_CONF_MS` (45 s) now sit under their counts' formula, so the formula
  decides those cases' bounds; their pins (at least 1.7 and 2 times their own figures) still hold.

`SUITE_CASE_MS`, the floor every derived bound keeps, moved from the install fixture to `timeScale.ts` (its one definition;
the install fixture re-exports it), so the doctor fixture's wrapper takes the same floor without importing the install
fixture, which loads node-pty for its readers. The install-tree pin reads its spelling there now.

## The doctor-run wrapper (D-9624)

Scope addendum, call 5318 (mail 61517). Review run 5870 measured the land-probe case "WARNs land-probe-unreadable for a file
that is not a v1 record, a missing main-health, a symlink and a future time" timing out at 20 s alone on the test box: 22,356
ms at the proof-1 tip and 22,541 ms at `bc0656029a`; PR run 49075925774 (server 5/12) failed it at 20,321 ms. It runs the
doctor eight times. No doctor-run budget existed beside `runDoctor`, so one was added in `ccrc-doctorFixture.ts`, on
`itInstalls`' pattern: `countDoctorRun` (called by `runDoctor` and `runDoctorBounded`; only the `doctor` verb counts),
`doctorBudgetMs(runs)` = `max(platformDeadline(DOCTOR_CASE_BASE_MS + runs × DOCTOR_RUN_MS), SUITE_CASE_MS)`, and
`itDoctors(runs, runner?, atLeastMs?)`, which asserts the count after the body. It is a second wrapper beside the install one,
legitimately different: its unit is a doctor run (about 2.3 to 2.8 s), not an install, and it counts a runner the install
fixture does not import.

- `DOCTOR_RUN_MS` 6,000: at least twice the slowest per-run cost measured (22,541 ms / 8 = 2.8 s).
- `DOCTOR_CASE_BASE_MS` 10,000: a case's fixture homes and the margin.
- `DOCTOR_SLOWEST_MS` `[8, 22_541]`: the eight-run bound, 58 s, is at least twice it; a pin holds that.

Every case of `ccrc-doctor-core-state.test.ts` that runs the doctor two or more times now opens through `itDoctors(<count>)`,
the counts measured by a run-time log as for the installs (17 cases):

| case (stem) | doctor runs | hosted, green queue (ms) | before → after (Linux) |
|---|---:|---:|---|
| WARNs land-probe-unreadable for a file that is not a v1 record … | 8 | 18158 | 20 s → 58 s |
| WARNs land-probe-stale past CCRC_LAND_PROBE_STALE_S … | 6 | 13926 | 20 s → 46 s |
| an unreadable ccd-land-probe.timer … | 5 | 11451 | 20 s → 40 s |
| F2 counts the heads that came back unmeasured … | 4 | 9197 | 20 s → 34 s |
| WARNs land-probe-unmeasured when the probe ran and could not measure … | 4 | 9187 | 20 s → 34 s |
| WARNs land-probe-not-yet inside ten minutes … | 3 | 6887 | 20 s → 28 s |
| SKIPs — no puller by configuration — … | 3 | 6240 | 20 s → 28 s |
| ten cases with two runs each | 2 | 3009 to 4620 | 20 s → 22 s |

The `.each` table "fails a remote box where %s — the server exits at boot in exactly this state" (two runs a row, about
4.4 s hosted) is left on the default: the wrapper cannot open an `.each`. A pin at the end of the file holds the wrapper's
shape, both runners' count call, the eight-run bound against `DOCTOR_SLOWEST_MS`, and the 17 converted openers.

## What keeps a wrapped case wrapped

Each wrapped case's own count check reds when its declared count is wrong (below). The tree file's census, which reds when
a listed case goes back to a bare opener, names only the cases a loaded shard or #4809's runs timed out (fourteen added
here, beside the ones it held), not every case this ticket wraps; its opener pattern takes a minimum only as a named
constant, so the three graphify cases that carry a numeric 60 s minimum are not in it. Widening it to every wrapped case is
not this ticket's (the review that read this diff raised it as minor).

## Two update cases that run the spine

`ccrc-update-phases.test.ts` bounds a case that runs a whole update spine by `UPDATE_SPINE_CASE_MS` (`installBudgetMs(2)`),
and its pin listed four. Two more measured past half of their bound on the green queue run 49075601010, and both timed out on
the test box (below): the floor's "END TO END: a real update whose gate failed and restored …" (31,099 ms against
`scaled(60_000)`) and "the same-second parent and child: the child's backup refuses …" (11,417 ms against the 20 s default).
The same-second case now takes `UPDATE_SPINE_CASE_MS` (80 s on Linux, 240 s on the Mac; 34.7 s on the test box), and the
pin lists five. The END TO END case ran 92.6 s and 94.4 s on the test box (runs 1 and 2), three times its hosted figure,
the same factor a loaded CI shard showed for the install cases, so the spine bound is not enough for it: it takes its own,
`platformDeadline(190_000)`, at least twice the slowest figure, with that reason beside it.

## Mutation checks

Both wrappers' count checks go red on a wrong count, measured locally through `ccrc test --local` on this branch's edits:

| mutant | result | restored |
|---|---|---|
| `node-pin.test.ts`, "the real _inst_tree places it byte-identical …": `itInstalls(1)` → `itInstalls(2)` | red: "the `ccrc install` runs the bound of this case is written from: expected 1 to be 2"; 1 failed, 4 passed | 5 passed |
| `ccrc-doctor-core-state.test.ts`, the land-probe-unreadable case: `itDoctors(8)` → `itDoctors(7)` (run with `-t` on it and the wrapper pin) | red twice: the case ("the `ccrc doctor` runs … expected 8 to be 7") and the file's pin ("does not open through itDoctors(8): expected [ 7 ] to deeply equal [ 8 ]") | 2 passed, 73 skipped |

The first test-box run also caught two counts of mine wrong, unprompted, which is the check doing its job. The measurement had
credited them wrong: codex's "box-token live shape …" (declared 1, ran 2: the measuring run failed it on this box's
environment after its first install) and private-node's "installs onto the private Node …" (declared 2, ran 1: the next
block's `beforeAll` install ran while this case's name was still current). Both are corrected; private-node keeps the
80 s minimum, a literal equal to today's two-install bound (before D-9623 its bound was `installBudgetMs(2)`, 45 s), with its
true count of 1 (review 5888's A3). Every other wrapped case that ran
there passed its count.

## Test runs

Every run is through `ccrc test`; the test box run is the brief's `ccrc test --` form, four workers.

**Run 1, test box, all 15 changed files, before the review fixes** (2,645.7 s wall): 25 failed, 1,038 passed, 45 skipped;
files: 9 passed, 6 failed. That box ran four install-heavy files at once, about four times slower than a hosted runner (one
install took 30 to 40 s there, 7 s hosted). The 25:

- 20 timeouts in cases this ticket had not yet given a bound: the five whole-spine cases (68.7 to 80.9 s past 60 s), the
  four forked-parent landing cases (about 30 s past 20 s), and eleven `.each` rows, nine of landing's and two of
  graphify's (20 to 22 s past 20 s). All now carry their count's bound (above).
- 2 wrong counts of mine (above), corrected.
- 2 update spine cases (timed out at 60 s and 20 s), now on `UPDATE_SPINE_CASE_MS` (above).
- role's "the run this describe measures succeeded, ending with doctor at exit 0": the pty runner's own 19 s guard cut the
  install (hosted 7,046 ms). Left, as said above: the guard is the runner's, not the case's bound.

So run 1 is red, and that is the suite word this wave reports.

**Run 2, test box, the same 15 files after those fixes** (2,640.2 s wall): 3 failed, 1,062 passed, 45 skipped; files: 12
passed, 3 failed.

- update-phases' END TO END case, 94.4 s past the spine bound's 80 s: it takes its own measured bound now (above).
- codex's "one usage timer per codex lane …", 80.7 s past the two-install bound's 80 s. This file's two-install cases are the
  family's heaviest (22 to 31 s on the green queue shard) and its own convention gives them a 180 s minimum; the four that
  had `scaled(60_000)` before this ticket ran 78 to 81 s here in both runs, so each takes `itInstalls(2, it, 180_000)` now,
  at least twice the slowest. The F4 pin takes a minimum beside the count.
- role's pty case, as in run 1.

**Run 3, test box, the files touched after run 2, each run alone:** `ccrc-install-codex.test.ts` whole, 86 passed (503.8 s
wall; its two-install cases 24.9 to 36.4 s); `ccrc-install-tree.test.ts` with `-t` on its two wrapper pins, 2 passed;
`ccrc-update-phases.test.ts` with `-t` on the END TO END case and the spine bounds pin, 8 passed (END TO END 43.5 s).

So every file this ticket changes passed in run 2 or run 3, except role's pty case, which the pty runner's 19 s guard cuts
on a loaded box and which this ticket leaves (above).

Typecheck, `ccrc test --local -- ./node_modules/.bin/tsc --noEmit -p test/tsconfig.tests.json`: no error in `server/`
(the only errors are in `../agent/src`, whose dependencies this checkout does not install).
