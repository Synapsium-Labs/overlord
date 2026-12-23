```promise-delta
item: none
cause: delivery
summary: Run every selected timing check alone, once, in a required step after its shard's other tests, and refuse timing work that did not run.

capability: ci-timing-isolation
title: Timing checks run alone
id prefix: CTIME
workspaces: server
purpose: Run the timing checks alone in a required step without changing their rows, method, bounds or the test selection.
out of scope:
 - The order inside a check's pairs, the macOS and perf legs, and the bounds themselves.
manual: none - A continuous integration change with no operator step.
### Requirements to add
- TBD-isolate - Run each selected timing file alone, once
  Body: Each server shard SHALL run its assigned timing files in a Timing step after its Test step, with one worker and no file parallelism, and the planners SHALL keep the selected files unchanged and assign each one exactly once across the shards' Test, Timing and active Quarantine steps.
  code: `.github/ci/shards.mjs#planShards`
  Scenario: TBD-alone - A selection that holds a listed timing file and other files
    - WHEN The plan is built and the shard runs
    - THEN The timing file is in its shard's Timing step after Test, run with one worker and no file parallelism, and in no Test step
  Scenario: TBD-selection - A pull request's fast plan, or a full or merge-queue run, with durations and with none, and an active quarantine entry
    - WHEN The plan is built with the timing list
    - THEN The initial assignments across all shards' Test, Timing and active Quarantine steps equal the selection, each file exactly once, ordinary retries not counted, and timing files are charged solo while the shard count and order may change
  Scenario: TBD-quarantine - `session-hook-atcmd-linear` is on both lists
    - WHEN The plan is built on or before 2026-12-28, then on a later day
    - THEN Through that date it runs once, in the Quarantine step only, and after it once, in the Timing step, where it counts towards the required result
- TBD-required - Fail the required result on failed or missing timing work
  Body: The shard's judge SHALL fail the shard, and so the required server result, when an assigned timing file fails, reports a skip or no result, or has a named timing case that was skipped or matches no reported case, unless that case's reported skip is an allowed skip recorded in the list whose condition holds, and no retry of a timing file SHALL be planned or run.
  code: `.github/ci/retry.mjs#planShard`
  Scenario: TBD-fail - An assigned timing file reports a failure
    - WHEN The shard finishes, on a pull request or in the queue
    - THEN The shard and the required server result are red, and no retry of that file is planned or run
  Scenario: TBD-skip - A shard with an assigned timing file, or a timing-only shard
    - WHEN The file reports a skip or no result, the Timing step does not run, or a named timing case is skipped or matches nothing while other cases pass
    - THEN The shard and the required server result are red, unless the case's reported skip is an allowed skip whose recorded condition holds, and a run that selects no timing file has no Timing step and is not red for it
- TBD-listed - Keep the timing list complete
  Body: The census SHALL fail when a server test that holds processor or wall time to a ratio or doubling bound is missing from the timing list, when the list names a file that does not exist, or when an entry names no timing case.
  code: `.github/ci/retry.mjs#checkQuarantine`
  Scenario: TBD-census - A server test reads processor or wall time against a ratio or doubling bound
    - WHEN It is missing from the timing list, the list names a file that does not exist, or an entry names no timing case
    - THEN The census fails
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - A continuous integration change with no operator step.
```
