# Timing checks run alone

[Issue #3589](https://github.com/Synapsium-Labs/overlord/issues/3589) · [Delivery plan](../plans/2026-12-23-ci-timing-isolation.md)

## In short

A timing check compares the processor time two versions of the same work take, against a fixed bound. Today a server shard runs its timing checks beside other test files, and on the hosted runner a heavy neighbour slows one version more than the other. A correct change then fails: #5657 is blocked this way. Run each shard's timing checks alone, in a required step after its other tests. Keep every row, its input, its method and its bound, and keep the test selection on pull requests and in the merge queue. The required `test (server)` result depends on that step. It fails when the step fails, and when selected timing work is unexpectedly skipped. No retries are added. Vision revision 26 records this.

## 1. Evidence

This section records what was measured and how. Every number below is a ratio against the same check's bound of 1.15.

| Where | Arrangement | Reading of the 64 KB row | Footing |
|---|---|---|---|
| #5657, three attempts | shard 4/24, beside `session-hook-inert-mask` | 1.744, 1.159, 1.340 | Measured: hosted job logs |
| A merge-queue run | the same shard and neighbour | 1.596, then 1.000 on the queue's solo retry | Measured: hosted job logs |
| Six hosted runs | beside other files | at most 1.020 | Measured: hosted job logs |
| Hosted, alone | the file on its own | 1.000 | Measured: hosted job logs |
| Local probe, four processors | beside `session-hook-inert-mask` | 1.007; both versions slowed about 1.65 times | Measured: 2026-12-23 |
| Local probe | the check's gate removed | 1.22 to 1.35 in every arrangement | Measured: 2026-12-23 |

The probe could not reproduce the lopsided slowdown, so it belongs to the hosted runner. The queue's solo retry and the solo runs both read 1.000. A file run alone on the same runner is therefore measured correctly. The gate-removal mutant still fails when the row is read this way.

The probe also found that the version measured second runs about 5% cheaper. That is deferred (Where things stand, Later).

## 2. Design

The change is inside each server shard. Its file list, the selection that produced it and the matrix stay as they are. The shard splits its list in two: the timing files run in a new required step, alone, after its other tests.

```mermaid
flowchart TD
  A[Selection: fast plan or full run] -->|same matrix as today| B[Server shard]
  B --> C{Split the shard's list}
  C -->|other files| D[Test step: workers in parallel]
  C -->|timing files| E[Timing step: one file at a time, nothing beside it]
  D --> F[Plan the retry, as today]
  E --> G{Every listed file ran and passed?}
  G -->|yes| H[Shard green]
  G -->|failed, skipped or no result| I[Shard red]
  F --> H
  H --> J[test server: required result]
  I --> J
```

*Figure 1. A shard's files split into a parallel Test step and an isolated Timing step. Both feed the same required result.*

| Decision | Choice | Why |
|---|---|---|
| Where timing files run | In the same shard job, in a Timing step after Test. One vitest run with one worker and no file parallelism, so each file runs with nothing else beside it. | The queue's solo retry already measures this way and read 1.000. It reuses the shard's runner and its existing pattern of a step after Test, the quarantine's. No new job and no new runner. |
| Selection | Unchanged. The split happens inside the shard after selection, so the matrix and every file in it stay the same on a pull request and in the queue. | Vision PD-EXPERIENCE-PRESERVE r5: the existing test selection is kept. |
| Packing | The planners charge a timing file as solo, by its duration times the shard's workers, as they already charge a quarantined file (`planShards`'s `solo`). | A file that holds the runner alone costs that much. Without this, a shard holding one would overrun. |
| Which files | One list, kept beside the quarantine list and read by the same split. It starts with the server tests whose cases read processor or wall time against a ratio or doubling bound. A census fails when a test that reads such a cost is missing from the list, or when the list names a file that does not exist. | One owner for the fact. A new timing check cannot slip back into a shared run unnoticed. |
| Failure | The Timing step can fail its job. A failed timing file fails its shard and `test (server)`. It is never retried: not in the step, and not by `retry.mjs`. | Vision: a timing check that fails on its own is a real failure. No retries are added. |
| Skipped work | The step's judge fails the shard when its list is not empty and the step did not run or was cancelled, or when a listed file reports no result. `test (server)` already refuses a failed or cancelled shard. | Operator ruling: the required result fails when selected timing work is unexpectedly skipped. |
| Method, rows and bounds | Unchanged. The implementation changes no timing test file. | Vision PD-EXPERIENCE-PRESERVE r5. |
| A file on the quarantine list too | The quarantine keeps precedence until its entry expires. Until then the file runs in the quarantine step, which cannot fail the job. | The quarantine is an existing, time-bounded ruling with its own issue. |

Out of scope:
- the order inside a check's pairs;
- the macOS legs, the perf legs and the pwa and agent suites;
- the bounds themselves;
- the quarantine mechanism.

The change touches files under `.github/`, so its pull requests run the full suite and fall in the rules path class.

## 3. What the operator sees

A pull request or a queue entry fails a timing check only when that check fails with nothing beside it. The job's step name says so: a red Timing step is a timing failure, and a red Test step is an ordinary one. The summary of `test (server)` names the shard as it does today.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: ci-timing-isolation

capability: ci-timing-isolation
title: Timing checks run alone
id prefix: CTIME
workspaces: server
purpose: Run the timing checks alone in a required step without changing their rows, method, bounds or the test selection.
out of scope:
 - The order inside a check's pairs, the macOS and perf legs, and the bounds themselves.
manual: none - A continuous integration change with no operator step.
```

## Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-alone | A shard's list holds a timing file and other files | The shard runs | The timing file runs in the Timing step after Test, one file at a time, and is not in Test's list |
| TBD-selection | A pull request's fast plan, or a full or merge-queue run | The plan is built with the timing list present | Every run's matrix and file lists equal those built without it, and the planners charge each timing file as solo |
| TBD-fail | A timing file fails in the Timing step | The shard finishes, on a pull request or in the queue | The shard and `test (server)` are red, and no retry of that file is planned or run |
| TBD-skip | A shard's timing list is not empty | The Timing step does not run, is cancelled, or a listed file reports no result | The shard is red and so is `test (server)` |
| TBD-census | A server test reads processor or wall time against a ratio or doubling bound | It is missing from the timing list, or the list names a file that does not exist | The census fails |

## Where things stand

### Agreed

- Isolation alone, with selection, method, rows and bounds unchanged.
- The required result depends on the isolated step, including when selected work is skipped.
- No retries are added.
- Vision revision 26.

### Waiting on you

No product decisions are outstanding.

### Later

- The 5% order bias, revisited only if the isolated results call for it.
- Whether to drop `session-hook-atcmd-linear`'s quarantine entry (#4947) once its file runs in the Timing step.
