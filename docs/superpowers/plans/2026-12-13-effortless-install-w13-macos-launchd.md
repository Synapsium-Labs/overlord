# Effortless install wave 13: launchd on a Mac reached over ssh (`proof-launchd-1`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). This wave's deviations are
defined in its own "Deviations found" section below.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** the Apple silicon leg of `install-e2e.yml` is green end to end: the one command, run by a fresh user reached
over an ssh login, ends with the console's service running and a doctor with no FAIL, and its time is recorded. The leg
gates again.

**Why:** wave 11 (#4785) left it red. Done-when 1 names macOS (current, Apple silicon), so the programme cannot close
until it is green. The wave 11 plan's entries D-9600 (the bootstrap fails), D-9618 (the domain is recomputed on every
call) and D-9602 (the macOS legs are advisory until this wave) are this wave's brief.

**Run:** 5902, wave 13 of 14. Task note:
[`docs/superpowers/programs/effortless-install/launchd-1.md`](../programs/effortless-install/launchd-1.md).

## The cause (measured, task 1)

_To be filled from the first dispatch's probe lines._

## Files

- Modify:
  - `ccd/ccrc` and `ccd/ccd`: `_svc_domain` and the launchd arm of the service functions, and every plist writer
    (`_svc_write_session_plist` in both, `_inst_plist_server`, the expose job). The two copies of each shared function
    stay identical, and `server/test/ccrc-svc-domain.test.ts` pins that.
  - `server/test/ccrc-svc-domain.test.ts`: the red-first cases.
  - `.github/workflows/install-e2e.yml`: the `macos` job gates on Apple silicon again
    (`continue-on-error: ${{ matrix.arch == 'intel' }}`), and its comment says so.
  - `server/test/ci-pipeline.test.ts`: the pin that holds the advisory follows it (D-9602).
- Temporary, removed before review: `.github/e2e/macos-launchd-probe.sh` and its two steps in `install-e2e.yml`, and
  the Intel leg's removal from the matrix for the diagnostic dispatches.

## Tasks

### Task 1: measure the cause on Apple silicon

- [ ] A temporary probe (`.github/e2e/macos-launchd-probe.sh`) bootstraps throwaway jobs that differ by one key each
  into `user/<uid>` and `gui/<uid>`, as the fresh user over the driver's ssh login, then as root for launchd's richer
  errors and its own log lines. One dispatch of `install-e2e.yml` on this branch, Intel left out for that run.
- [ ] Record the run id and what each variant answered in the task note, and the cause in this plan's "The cause".

### Task 2: the job file says which session it is for (red first)

_Filled from task 1._

### Task 3: the domain a job was started in is recorded (D-9618, red first)

_Filled from task 1; the choice and its argument are below under "Recording against booting out in both"._

### Task 4: the Apple silicon leg gates again (D-9602)

- [ ] `install-e2e.yml`'s `macos` job: `continue-on-error: ${{ matrix.arch == 'intel' }}`, and its comment names
  D-9601 as the reason Intel stays advisory.
- [ ] The pin in `server/test/ci-pipeline.test.ts` that held `continue-on-error: true` now holds that exact expression
  and still refuses the advisory in a step, in `release` or in `linux`.

### Task 5: the proof

- [ ] Remove the probe, restore the Intel leg, and dispatch `install-e2e.yml` with `macos=true` on the final tip. The
  Apple silicon leg is green end to end, with its timed run (done-when 4). Cite the run in the task note and the PR.
- [ ] Local: every changed test file, plus `ccrc-install-tree.test.ts`, `ci-pipeline.test.ts`, `macos-platform.test.ts`
  and `deviation-refs.test.ts` (after `git fetch origin main`), through `ccrc test`. Record the counts in the task note.

## Deviations found

_None yet. Block issued: D-9638 to D-9641._
