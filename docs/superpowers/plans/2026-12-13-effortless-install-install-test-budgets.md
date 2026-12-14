# Effortless install follow-up `budget-1`: every case that runs a real install takes its bound from its install count

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). The spec is the
coordinator's brief for run 5872 (wave 12 of 13, ticket `proof-budget-1`, moved ahead of wave 11's landing by coordinator
calls 5296 and 5315). What was measured and built is in the task note,
[`docs/superpowers/programs/effortless-install/budget-1.md`](../programs/effortless-install/budget-1.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this task by task. File text goes through the Edit and Write tools only.

**Goal:** a server test case that runs a real `ccrc install` no longer sits on the suite's 20 s per-case default. Each one
opens through the install family's one wrapper, `itInstalls(<its exact install count>)` (`server/test/ccrc-installFixture.ts`),
whose bound comes from the count and whose closing check fails the case when the count it measured differs. The formula's
two constants are re-measured against the loaded shard that timed the cases out (D-9623), so the bound is again at least twice
the slowest hosted figure for each install count, which is the rule its pin in `ccrc-install-tree.test.ts` states.

**Why (measured, from CI logs):** on a loaded shard, cases that run one real install took 21 to 24 s and timed out at 20 s,
and the cases that run two took up to 37.5 s (full-ci run 49076747266, job 150963588347, server 2/12, where the graphify
file took 830 s). The defect is headroom, not a hang: the same cases took about 7 s on the green merge-queue run 49075601010.
Another programme's pull request (#4809) was held red by these timeouts through no change of its own.

**Architecture:** no new mechanism. The wrapper, its count and its formula exist (#3408, follow-up bundles-3); this ticket
extends their adoption and re-measures the two constants. No shipped code changes: test files and docs only.

## Global constraints for every task

- The repository is public: no private names, hosts, lane names or home paths in code, fixtures, docs, commits or the PR.
- File text goes through the Edit and Write tools only (no `sed -i`, no script rewriting a tracked file).
- Every test runs through `ccrc test -- <command>` from `server/`, in fixture HOMEs only. Never bare `npx vitest`.
- Every assertion is kept. A case changes only its opener (the bound and the count check); its body does not change.
- Out of scope at first: `server/test/ccrc-doctor-core-state.test.ts` (review run 5870 measured it; the coordinator's
  addendum later brought its land-probe case in, as Task 4b and D-9624), `vitest.config.*` (no global
  timeout change), anything under `.github/`, `quarantine.json`, and the paths wave 11's worker holds (`ccd/ccd`, `ccd/ccrc`,
  `ccd/ccd-account-health`, `server/test/ccrc-svc-domain.test.ts`, `server/test/ccrc-doctor-credentials-login.test.ts`,
  `server/test/ci-pipeline.test.ts`, `.github/workflows/install-e2e.yml`, the wave 11 plan and `proof-1.md`).
- No CI workflow is dispatched; the coordinator runs the one full run after review (D-8266).

## Task 1: this plan and the task note

**Files:** create this plan and `docs/superpowers/programs/effortless-install/budget-1.md`.

- [x] Commit both.

## Task 2: measure the scope

- [x] Every server test file whose cases run `ccrc install` through `runInstall` or the graphify file's copied runner,
  counted at run time: a local, uncommitted line in `countInstallerRun` logged each counted run with the test's name, over one
  local run of the fourteen candidate files (method and figures in the task note).
- [x] Each case's opener and bound from the source (a TypeScript syntax scan of every `it`, `itLinux`, `itDarwin`,
  `it.skipIf`, `.each` and `itInstalls` opener).
- [x] Each case's hosted duration from the green merge-queue run 49075601010 (head `7257466ad2`, its twelve server shards),
  and the loaded figures from job 150963588347.

## Task 3: the formula's constants (D-9623)

**Files:** `server/test/ccrc-installFixture.ts`, `server/test/ccrc-install-tree.test.ts`, and the comments that quote the
formula's seconds in `ccrc-update-phases.test.ts`, `ccrc-update-private-node.test.ts` and `settings-defaults-census.test.ts`.

- [x] `SLOWEST_HOSTED_MS` takes the loaded shard's figures for one and two installs; `INSTALL_RUN_MS` and
  `INSTALL_CASE_BASE_MS` are re-derived so each bound is at least twice its figure; the derivation comment says how.
- [x] The pin in `ccrc-install-tree.test.ts` already holds each bound at twice `SLOWEST_HOSTED_MS`; it is re-run, and the
  comments elsewhere that quote the old seconds are corrected.

## Task 4: wrap every case that runs a real install

**Files:** the test files the scope names (task note, "Scope").

- [x] Each case that runs `runInstall`'s or the graphify runner's `install` verb opens through `itInstalls(<count>)`, with its
  platform runner (`itLinux`, `itDarwin`, `it.skipIf(…)`) passed as the second argument where it had one. A case that carried
  an explicit literal bound above the new formula's keeps it as the minimum (`atLeastMs`), and one inside a describe block
  with its own bound keeps the block's where the count's is lower, so no bound is lowered. `itInstalls` takes an async body
  too (the codex lane's cases), measuring the count once its promise settles.
- [x] The five whole-spine cases final review F4 pinned at `scaled(60_000)` open through `itInstalls` with their counts too,
  and the F4 pin now requires that form. The `.each` tables and the cases whose install runs from a parent
  `countInstallerRun` cannot see take `installBudgetMs(<count>)` as their explicit timeout. The cases with a
  formula-derived bound of their own, and the pty runner's, are left as listed in the task note, with their measured
  durations and why.
- [x] The census in `ccrc-install-tree.test.ts` names the cases the loaded shard and #4809's runs timed out, so each one
  reverting to a bare opener reds there.

## Task 4b: the doctor-run cases (scope addendum, call 5318; D-9624)

**Files:** `server/test/ccrc-doctorFixture.ts`, `server/test/ccrc-doctor-core-state.test.ts`, `server/test/timeScale.ts`.

- [x] No doctor-run budget existed beside `runDoctor`, so one is added on `itInstalls`' pattern: `countDoctorRun` (called by
  `runDoctor` and `runDoctorBounded`), `doctorBudgetMs(runs)` and `itDoctors(runs, runner?, atLeastMs?)`, its constants written
  from the slowest measured case (`DOCTOR_SLOWEST_MS`). The suite-default floor both wrappers keep moves to `timeScale.ts`.
- [x] Every case of `ccrc-doctor-core-state.test.ts` that runs the doctor two or more times, by a run-time count, opens through
  `itDoctors(<count>)`; the `.each` table is left, as in the task note.
- [x] A pin at the end of that file holds the wrapper's shape, both runners' count call, the size of the bound and the
  converted openers.

## Task 5: the mutation check and the local runs

- [x] One wrapped case's declared count is set wrong and its file run: red with the count message; restored: green. Done for
  both wrappers (an install case and the eight-run doctor case), recorded in the task note.
- [x] Every changed file and `ccrc-install-tree.test.ts` run through `ccrc test`; pass counts in the task note. The first run
  also found two counts the measurement had credited wrong and two update spine cases with too little headroom: the same-second case
  takes `UPDATE_SPINE_CASE_MS`, and END TO END takes `platformDeadline(190_000)` (review 5888's A3); all are in the task note.

## Deviations found

- **D-9623** — `install-constants-remeasured`: the brief's premise was that wrapping the bare cases is enough. Measured, it is not: on the loaded shard
  that timed the cases out, the slowest one-install case took 23,731 ms and the slowest two-install case 37,457 ms, against
  the formula's 30 s and 45 s (1.26 and 1.20 times the figure), under the family's own rule of twice the slowest hosted
  figure. The formula's two constants are re-measured from those figures (Task 3), which raises every bound that takes
  them, including the update suites' `installBudgetMs(n)` bounds. A bound only waits longer for a slow case; it changes no
  assertion.
- **D-9624** — `doctor-run-wrapper`: the brief left `ccrc-doctor-core-state.test.ts` out of scope; the coordinator's addendum (call 5318, mail 61517)
  brought it in after review run 5870 measured its land-probe case timing out at 20 s on `main` (eight doctor runs, 22,541 ms on
  the test box). No owner of a doctor-run budget existed, so a second counted-run wrapper, `itDoctors`, is added beside
  `runDoctor` in `ccrc-doctorFixture.ts`, legitimately different from `itInstalls`: another unit (a doctor run, about 2.8 s)
  and another runner, in a fixture that does not import the install fixture. Both take one floor, `SUITE_CASE_MS`, now
  defined in `timeScale.ts`.
