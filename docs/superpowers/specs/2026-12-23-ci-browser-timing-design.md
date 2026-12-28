# A browser timing check runs alone

[Issue #3589](https://github.com/Synapsium-Labs/overlord/issues/3589) · [Issue #4660](https://github.com/Synapsium-Labs/overlord/issues/4660) · [Delivery plan](../plans/2026-12-23-ci-browser-timing.md)

## In short

One browser test file holds the programme's Runs & claims tab, with 200 runs, to fixed time limits. It shares its hosted runner with up to two other browser files. When they slow it, a correct change fails, or loses its place in the merge queue.

The fix runs that file alone, once, in a Timing step after its browser shard's other files. The limits, the test, the console and the selection of tests stay as they are. The browser job fails when the file fails, when one of its two timing cases is skipped, or when it does not run. A browser job counts where it counts today: advisory on a pull request, required in the merge queue.

This extends the [server design](2026-12-23-ci-timing-isolation-design.md), which leaves the pwa suites out and covers only checks that compare one cost with another. It reuses that design's list format, reader and judge. Turning it on is a separate change, approved on its own hosted measurements.

## 1. Evidence

Read from hosted job logs on 2026-12-23. The file is `pwa/browser/programme-runs-tab.browser.test.ts`; its two timing cases open the tab at 1280 px and at 390 px. The numbers are the worse of the two.

| Where | Result | Longest task, limit 200 ms | Slowest "Show more", limit 250 ms |
|---|---|---|---|
| Main (0ec824ac8e), beside other files | failed | 209 | 222 |
| Main (3767030169), beside other files | failed | 232 | 235 |
| #5687 at f5fa86af90, first attempt | failed | 249 | 277 |
| #5687 at f5fa86af90, second attempt | failed | 208 | 217 |
| #5687 at 8a5d0d9fca | passed | 149 | 152 |
| Main (0ec824ac8e), the same file retried alone | passed | 91 | 101 |
| Main (3767030169), the same file retried alone | passed | 82 | 83 |

Two more runs on main passed beside other files, so 4 of the 7 first attempts read had failed. #5687 changes no console code.

"Alone" rests on two hosted runs. The change that turns this on must bring its own hosted numbers.

## 2. Design

The change lives in the browser job's split and in two new steps. It decides only where the file runs.

```mermaid
flowchart TD
  A[Browser job, shard i of n] --> B{Can the change reach the browser tests?}
  B -->|no| S[No browser test runs, as today]
  B -->|yes| C[Split: reads the browser timing list]
  C --> D[Test step: this shard's files, no listed file]
  D --> E{Is a listed file dealt to this shard?}
  E -->|no| H[Judged as today]
  E -->|yes| F[Timing step: that file, one worker, nothing beside it]
  F --> G{Did the file pass, with both timing cases run?}
  G -->|yes| H
  G -->|failed, skipped, no result| R[Browser job red]
```

*Figure 1. A listed file leaves every shard's Test step and runs in one shard's Timing step. The retry of ordinary files and the Quarantined step are not drawn; they stay as they are.*

### 2.1 Decisions

| Decision | Choice | Why |
|---|---|---|
| The list | `pwa/browser/timing-files.json`, separate from the server's, in the same format. It starts with this one file and its two timing cases, and records no allowed skip. | The server planners read the server list, and browser files do not belong there. |
| Which shard runs a listed file | The split deals the listed files in sorted order: file k goes to shard ((k - 1) mod n) + 1. | The browser job has no planner of its own, and this is the server design's rule for a run with no durations. |
| The Test step | Every shard leaves out every listed file, not only the one dealt to it. | Otherwise the other shards would run the file beside its neighbours as well. |
| The Timing step | After Test, with one worker and no file parallelism. It names the file and passes vitest no `--shard`. | The queue's retry of a failed file already runs this way, and both such runs passed. |
| When it runs | Under the Test step's conditions, when a file was dealt to the shard and the run was not cancelled, also when Test or its retry failed. The judge runs on the same terms. | A change that cannot reach the browser tests still skips them all, and an ordinary failure must not read as a timing file that did not run. |
| The judge | The server design's judge, given the browser list. | One set of rules for both lists. |
| Retries | A listed file is never retried. | Vision: a browser timing check that fails on its own is a real failure. |

### 2.2 What changes for the other files

vitest shards what is left after the listed file is taken out. The number of shards and their workers stay the same, but the contents move: 27 of the other 175 files would change shard, by a replay of the split at f5fa86af90. The load stays even. Another browser file with a time limit may get new neighbours.

The Timing step takes about 70 seconds, from the two runs alone, on a shard whose tests take 15 to 18 minutes of the job's 30-minute limit.

The whole file moves, all 22 cases. Its other 20 cases also lose the second attempt that the merge queue gives a failed file today.

### 2.3 What the judge decides

| Case | Verdict |
|---|---|
| No listed file is dealt to this shard, or the shard runs no browser test | No Timing step, and nothing is red for it |
| The file passes and both timing cases passed | Passes |
| The file fails, in any case | Red |
| The file reports a skip or no result, or the Timing step did not run or was cut off | Red |
| A named timing case was skipped, or no reported case matches its pattern | Red, even when the other cases passed |
| The list is there but cannot be read or parsed, or breaks its format | Red, never read as empty |
| There is no list | Every browser job does what it does today |

### 2.4 Quarantine

No browser timing file is quarantined today. If an entry for one is ever ruled in, the file runs in the Quarantined step only, once, while the entry stands. The split deals only timing files that are not quarantined, and every shard still gets the whole quarantined list, which the Quarantined step shards itself. Such an entry needs its own ruling, as for the server list.

Out of scope:
- the limits, the test file and the console;
- other browser files with time limits;
- which changes run the browser tests, and whether a browser job is required;
- the server's timing list, and the server shards;
- the retry of ordinary files.

## 3. What the operator sees

A pull request or a queue entry no longer fails this check because of the tests beside it. When the Timing step of a browser job is red, the screen was slow with nothing else running, or its check did not run.

## 4. Delivery order

The pinned kit refuses a pull request that mixes rules paths, such as `.github/**` and `server/test/ci-*.test.ts`, with any other authored path. Each step stays in one class.

| Step | Contents | Class |
|---|---|---|
| 1 | This specification and its plan | specification |
| 2 | The scenario tests, `server/test/browser-timing-isolation.test.ts`, as strict expected failures, with the slice's delta and its IDs | tests |
| 3 | The mechanism, as one update to #5687: the reader and the judge take both lists, and the browser job gets the split and the two steps. No list, so nothing is on. | rules only |
| 4 | Turning it on, held for the operator's review: add the list and remove only step 2's markers | tests |

The scenario tests read the real list, never one they inject, so they keep failing through step 3 and pass only at step 4.

Step 3 is switched off, so its own hosted run still has the file beside its neighbours, and can be red on it. Step 4 changes no console code, and a fast pull request would skip the browser tests for it. So its draft is opened, given the `full-ci` label, then closed and reopened: the reopening starts a run that carries the label and measures the file alone.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: ci-browser-timing

capability: ci-browser-timing
title: A browser timing check runs alone
id prefix: BTIME
workspaces: server
purpose: Run the listed browser timing checks alone in their browser job without changing their limits, the tests or the selection.
out of scope:
 - The limits themselves, other browser files with time limits, and which runs require the browser jobs.
manual: none - A continuous integration change with no operator step.
```

## Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-browser-alone | A browser timing list, and any number of shards | Each shard's split is made | Each listed file that is not quarantined is in exactly one shard's Timing step, after Test, with one worker and no file parallelism, and in no shard's Test step |
| TBD-browser-coverage | The browser suite's files, with the list | Every shard's steps are put together | Each browser file has exactly one place across the Test, Timing and Quarantined steps, and the place of each listed file that is not quarantined is the Timing step; a retry is not counted |
| TBD-browser-fail | A listed file reports a failure | The shard finishes, on a pull request or in the queue | The browser job is red, and no retry of that file is planned or run, in the queue as well, where an ordinary failed file gets one |
| TBD-browser-skip | A shard that was dealt a listed file | The file reports a skip or no result, the Timing step does not run, or a named timing case is skipped or matches nothing | The browser job is red, also when the file's other cases passed. It is green when the file and both named cases passed |
| TBD-browser-listed | The browser timing list | The list leaves out the Runs & claims file or either of its two timing cases, names a file that does not exist, or has an entry with no case | The check of the list fails |

## Where things stand

### Agreed

- Isolation of this one file, with every limit, test and selection unchanged.
- One update to #5687 carries the mechanism, rather than a pull request of its own for the judge.
- Activation is separate, and held for the operator's review.
- No retries and no empty pushes.
- Vision revision 30.

### Waiting on you

No product decisions are outstanding. Your rules-path approval is needed for step 3, and your approval of its hosted numbers for step 4.

### Later

- Other browser files with fixed time limits, if they fail the same way.
