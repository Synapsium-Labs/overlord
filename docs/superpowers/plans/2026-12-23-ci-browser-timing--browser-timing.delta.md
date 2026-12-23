```promise-delta
item: none
cause: delivery
summary: Run every listed browser timing file alone, once, in a required step of its browser job, and refuse timing work that did not run.

capability: ci-browser-timing
title: A browser timing check runs alone
id prefix: BTIME
workspaces: server
purpose: Run the listed browser timing checks alone in their browser job without changing their limits, the tests or the selection.
out of scope:
 - The limits themselves, other browser files with time limits, and which runs require the browser jobs.
manual: none - A continuous integration change with no operator step.
### Requirements to add
- TBD-browser-isolate - Run each listed browser file alone, once
  Body: The browser job SHALL run each listed browser file that is not quarantined in one shard's Timing step, after that shard's Test step, with one worker and no file parallelism, SHALL leave every listed file out of every Test step, and SHALL give each browser file exactly one place across the shards' Test, Timing and Quarantined steps.
  code: `pwa/browser/slowFirst.ts#balancedShard`
  Scenario: TBD-browser-alone - A browser timing list, and any number of shards
    - WHEN Each shard's split is made
    - THEN Each listed file that is not quarantined is in exactly one shard's Timing step, after Test, with one worker and no file parallelism, and in no shard's Test step
  Scenario: TBD-browser-coverage - The browser suite's files, with the list
    - WHEN Every shard's steps are put together
    - THEN Each browser file has exactly one place across the Test, Timing and Quarantined steps, and the place of each listed file that is not quarantined is the Timing step; a retry is not counted
- TBD-browser-required - Fail the browser job on failed or missing timing work
  Body: The browser job SHALL be red when a listed file dealt to its shard fails, reports a skip or no result, or has a named timing case that was skipped or matches no reported case, and no retry of a listed file SHALL be planned or run.
  code: `.github/ci/retry.mjs#planShard`
  Scenario: TBD-browser-fail - A listed file reports a failure
    - WHEN The shard finishes, on a pull request or in the queue
    - THEN The browser job is red, and no retry of that file is planned or run, in the queue as well, where an ordinary failed file gets one
  Scenario: TBD-browser-skip - A shard that was dealt a listed file
    - WHEN The file reports a skip or no result, the Timing step does not run, or a named timing case is skipped or matches nothing
    - THEN The browser job is red, also when the file's other cases passed, and it is green when the file and both named cases passed
- TBD-browser-list - Keep the browser timing list complete
  Body: The check of the browser timing list SHALL fail when the list leaves out the Runs & claims file or either of its two timing cases, names a file that does not exist, or has an entry with no case.
  code: `.github/ci/retry.mjs#checkQuarantine`
  Scenario: TBD-browser-listed - The browser timing list
    - WHEN The list leaves out the Runs & claims file or either of its two timing cases, names a file that does not exist, or has an entry with no case
    - THEN The check of the list fails
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - A continuous integration change with no operator step.
```
