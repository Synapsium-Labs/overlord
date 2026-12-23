# Timing checks run alone

[Issue #3589](https://github.com/Synapsium-Labs/overlord/issues/3589) · [Delivery plan](../plans/2026-12-23-ci-timing-isolation.md)

## In short

A timing check compares the processor time two versions of the same work take, against a fixed bound. Today a server shard runs its timing checks beside other test files, and on the hosted runner a heavy neighbour slows one version more than the other. A correct change then fails: #5657 is blocked this way.

The fix runs every selected timing check alone, once, in a required step after its shard's other tests. Each run keeps the same selected files, each assigned exactly once to a Test, Timing or active Quarantine step, though the planner may repack them into different shards. Every row, its input, its method and its bound stay the same. The required `test (server)` result depends on that step. It fails when the step fails, and when selected timing work is unexpectedly skipped. No retries are added. Vision revision 26 records this.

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

The change lives in the shard planners and in each server shard. Selection is untouched: it decides which files run, and the planners decide only where each one runs.

```mermaid
flowchart TD
  A[Selection: fast plan or full run] -->|the same selected files| B[Planner: packs, timing files charged solo]
  B --> C[Server shard: its Test files and its timing files]
  C --> D[Test step: workers in parallel, no timing file]
  C --> E[Timing step: its timing files, one at a time, nothing beside it]
  D --> F[Plan the retry, as today]
  E --> G{Every assigned timing file passed at least one case?}
  G -->|yes| H[Shard green]
  G -->|failed, skipped only, no result or step not run| I[Shard red]
  F --> H
  H --> J[test server: required result]
  I --> J
```

*Figure 1. The planner assigns each selected file once, to a shard's Test step, its Timing step or, for an active quarantine entry, its Quarantine step (not drawn; unchanged, and it cannot fail the job). Test and Timing feed the required result.*

### 2.1 Decisions

| Decision | Choice | Why |
|---|---|---|
| Where timing files run | In their shard's job, in a Timing step after Test. One vitest run, with one worker and no file parallelism, over that shard's assigned timing files only. | The queue's solo retry already measures this way and read 1.000. It reuses the shard's runner and the existing pattern of a step after Test, the quarantine's. No new job or runner. |
| Selection | The planners receive the same selected files as today. | Vision PD-EXPERIENCE-PRESERVE r5: the existing test selection is kept. |
| Packing | The planners charge a timing file as solo, by its duration times the shard's workers, as `planShards` already charges a quarantined file. This can change the shard count and the order files are packed in, which is allowed. | A file that holds the runner alone costs that much. A shard holding one would otherwise overrun. |
| What stays the same | The multiset of selected files across all shards. Each selected file has exactly one initial assignment in a run: one shard's Test step, one shard's Timing step, or one shard's Quarantine step while its entry is active. An ordinary retry of a failed Test file, as `retry.mjs` plans it today, is not counted as an assignment. | Coverage is preserved as a whole, while the packing is free to change. |
| Which files and cases | One list, `server/test/timing-files.json`, read by the same split as the quarantine list. Each entry names a file and the timing cases in it, as test-name patterns, and may record an allowed skip for a named case with its reason. It starts with the server tests whose cases read processor or wall time against a ratio or doubling bound. Allowed skips are only the skips such cases already have on main, measured before the list is written. A new one needs its own ruling. A census fails when a test that reads such a cost is missing from the list, when the list names a file that does not exist, or when an entry names no case. | One owner for the fact. It sits in the tests tree, beside the files it names, so the PR that turns the behaviour on stays outside the rules path class (section 4). |
| Failure | The Timing step can fail its job. A failed timing file fails its shard and `test (server)`. It is never retried: not in the step, and not by `retry.mjs`'s plan, which reads the Test step only. | Vision: a timing check that fails on its own is a real failure. No retries are added. |
| The judge | A new `retry.mjs` subcommand. It always runs when the shard's timing assignment is not empty and the run was not cancelled. | `retry.mjs` already owns the shard's split, its retry plan and its verdicts. |

### 2.2 How each shard gets its timing and quarantined files

The planners have two modes today. Each assigns timing files and active-quarantine files explicitly, so that every one runs exactly once.

| Planner mode | Test step | Timing step |
|---|---|---|
| Packed, with durations | The shard's packed files, less its timing and active-quarantine files | The timing files packed into this shard (its active-quarantine files go to its Quarantine step, as today) |
| No durations: every shard gets the full list and vitest's `--shard=i/n` | The full list less every timing file and every active-quarantine file, with `--shard=i/n` as today | An explicit assignment: the selected timing and active-quarantine files together, in sorted order, file k to shard ((k - 1) mod n) + 1. Each goes to that shard's Timing step or, while its entry is active, its Quarantine step. Neither step uses `--shard`, so no such file runs on two shards or on none. |

### 2.3 What the judge reads

The judge reads the file-times reporter's per-file `state` (`pass`, `fail` or `skip`) for the shard's assigned timing files. It also reads each named timing case's own state, which the reporter records for the Timing step's files.

| Case | Verdict |
|---|---|
| Zero timing files selected in the run, or none assigned to this shard | No Timing step runs, and the judge passes. Nothing timing-related was due. |
| A timing-only shard: every file in it is a timing file | The Test step runs nothing and passes, as an empty list does today. The Timing step and the judge decide the shard. |
| An assigned file reports `pass` and every named timing case passed | Passes. Its other cases may be skipped, as today. |
| An assigned file reports `pass`, but a named timing case was skipped or no reported case matches its pattern | Red, unless the skip is an allowed skip recorded for that case. Passing cases elsewhere in the file cannot mask a timing case that did not run. |
| An assigned file reports `fail` | Red. |
| An assigned file reports `skip`: every case was skipped | Red. Selected timing work did not run. |
| An assigned file reports no result, or the Timing step did not run or was cut off | Red. |

`test (server)` already refuses a failed or cancelled shard, so each red here makes the required result red. That holds on a pull request and in the merge queue.

### 2.4 The one existing quarantine exception

`server/test/session-hook-atcmd-linear.test.ts` is on the quarantine list until its entry expires on 2026-12-28 (#4947). It will also be on the timing list.

- **While its entry stands:** it runs in the quarantine step, which cannot fail the job, and not in the Timing step. It runs once per run and is charged solo once.
- **From the first run after its expiry date:** `quarantine.mjs` already ignores an expired entry, so the file goes to the Timing step with no edit. It becomes a required timing check automatically.

This exception is scoped to that one entry. A new quarantine entry for a timing file needs its own ruling.

Out of scope:
- the order inside a check's pairs;
- the macOS legs, the perf legs and the pwa and agent suites;
- the bounds themselves;
- the quarantine list, its entries and their expiry, and the rule that the Quarantine step cannot fail the job. Only how the no-durations mode assigns quarantined files changes (section 2.2).

## 3. What the operator sees

A pull request or a queue entry fails a timing check only when that check fails with nothing beside it. The step name says which kind of failure it is: a red Timing step is a timing failure, and a red Test step is an ordinary one. The summary of `test (server)` names the shard as it does today.

## 4. Delivery order and the rules path class

The pinned kit refuses a pull request that mixes rules paths, such as `.github/**` and `server/test/ci-*.test.ts`, with any other authored path (`rules-mixed`). A PR that adds a Promise change-log entry is never rules-only. Four PRs keep each one in a single class.

| PR | Contents | Class |
|---|---|---|
| 1 | This specification and its plan | specification |
| 2 | The scenario tests, `server/test/timing-isolation.test.ts`, as strict expected failures (`it.fails`), plus the Promise sync that adds the slice's change-log entry. No `.github` file and no `ci-*` test. | tests |
| 3 | Every `.github` change: the split, the explicit assignment (timing and quarantined files), the solo charge, the reporter's per-case states for the Timing step, the Timing step and its judge, and the retry exclusion. Any `ci-*` guard tests that pin that wiring. No Promise sync and no marker edit. With no timing list yet, the split finds no timing file. Every matrix, step and verdict is unchanged, except that the no-durations mode now assigns each active-quarantine file to one shard explicitly. | rules only |
| 4 | Turning it on: add `server/test/timing-files.json`, remove only PR 2's `it.fails` markers, and run the Promise sync. That sync changes only generated register files and adds no change-log entry. | tests |

An absent list means no timing files, which is PR 3's dormant state. A list that cannot be read or parsed fails the shard, and is never read as empty. Once PR 4 has landed, deleting the list fails the census.

The scenario tests read the real timing list, never a list they inject. So they stay failing through PR 3, which ships the mechanism with no list, and pass only once PR 4 adds the list.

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
| TBD-alone | A selection that holds a listed timing file and other files | The plan is built and the shard runs | The timing file is in its shard's Timing step after Test, run with one worker and no file parallelism, and in no Test step |
| TBD-selection | A pull request's fast plan, or a full or merge-queue run, with durations and with none, and an active quarantine entry | The plan is built with the timing list | The multiset of initial assignments across all shards' Test, Timing and active Quarantine steps equals the selection, each file exactly once; ordinary retries are not counted. Timing files are charged solo; the shard count and order may change. |
| TBD-fail | An assigned timing file reports `fail` | The shard finishes, on a pull request or in the queue | The shard and `test (server)` are red, and no retry of that file is planned or run |
| TBD-skip | A shard with an assigned timing file, or a timing-only shard | The file reports `skip` or no result, the Timing step does not run, or a named timing case is skipped or matches nothing while other cases pass | The shard and `test (server)` are red, unless the case's skip is an allowed skip. A run that selects no timing file has no Timing step and is not red for it. |
| TBD-quarantine | `session-hook-atcmd-linear` is on both lists | The plan is built on or before 2026-12-28, then on a later day | Before or on that date it runs once, in the quarantine step only. After it, it runs once, in the Timing step, and counts towards the required result. |
| TBD-census | A server test reads processor or wall time against a ratio or doubling bound | It is missing from the timing list, the list names a file that does not exist, or an entry names no timing case | The census fails |

## Where things stand

### Agreed

- Isolation alone, with the selected files, method, rows and bounds unchanged.
- Repacking is allowed.
- The required result depends on the isolated step, including when selected work is skipped.
- No retries are added.
- Vision revision 26.

### Waiting on you

No product decisions are outstanding. Your rules-path approval is needed for PR 3, as for any rules PR.

### Later

- The 5% order bias, revisited only if the isolated results call for it.
- Whether to drop `session-hook-atcmd-linear`'s quarantine entry before it expires (#4947).
