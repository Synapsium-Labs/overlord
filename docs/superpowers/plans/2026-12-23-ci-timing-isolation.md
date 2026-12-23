# Timing checks run alone

[Specification](../specs/2026-12-23-ci-timing-isolation-design.md) · [Issue #3589](https://github.com/Synapsium-Labs/overlord/issues/3589)

## Slices

```horkos-slices
slice: timing-isolation
  scenarios: TBD-alone, TBD-selection, TBD-fail, TBD-skip, TBD-quarantine, TBD-census
```

## Delivery

Four PRs, each in one path class (specification section 4), so the pinned kit never reads one as `rules-mixed`.

1. **PR 1, specification.** Merge this specification and plan under Vision revision 26.
2. **Controls.** Establish passing controls first:
   - Record each planner mode's output today: packed with durations, and with none (`vitestShard`).
   - Record the quarantine split, `planShards`'s solo charge and the retry plan.
   - Measure the census of server tests whose cases read processor or wall time against a ratio or doubling bound. Name every file it finds and its timing cases.
   - Record the skips those timing cases already have on main, and their conditions. Only these may become allowed skips.
   - Confirm `test (server)` refuses a failed or cancelled shard.
3. **PR 2, tests.**
   - On refreshed main, allocate Promise IDs with the pinned kit.
   - Add `server/test/timing-isolation.test.ts`, with strict expected failures (`it.fails`) for the six scenarios. The tests read the real timing list and the real planners.
   - Prove each fails for its own reason without its marker, verify no ID conflicts, sync Promise (this adds the slice's change-log entry) and run preflight.
   - No `.github` file and no `ci-*` test in this PR.
4. **PR 3, rules only.** After PR 2 merges, make every `.github` change:
   - the timing split in `retry.mjs`, reading `server/test/timing-files.json` (absent means none; unreadable or malformed is red);
   - the explicit assignment of timing and active-quarantine files in both planner modes, and the solo charge;
   - the reporter's per-case states for the Timing step's files;
   - the Timing step after Test, with one worker and no file parallelism;
   - the judge subcommand, and the exclusion of timing files from the retry plan.

   Add the `ci-*` guard tests that pin the wiring, against fixtures. Make no Promise sync and no marker edit. Show that, while the list is absent, every matrix, step and verdict is unchanged, except that the no-durations mode now assigns each active-quarantine file to one shard explicitly. Show also that PR 2's tests still fail.
5. **PR 4, turn it on.** After PR 3 merges:
   - add `server/test/timing-files.json` with the census's files, their timing cases and the measured allowed skips;
   - remove only PR 2's `it.fails` markers;
   - sync Promise (generated register files only, no change-log entry) and run preflight.

   Show a full run in which each timing file ran once in its shard's Timing step, the gate-equivalence 64 KB row's reading there, and the gate-removal mutant failing in that step.
6. **Checks for every PR.** Run the CI guard suites (`ci-*`, `oss-metadata`, `ci-pipeline`, `ci-merge-queue`) and the selection and planner tests through the test slice. Then require the hosted checks and the merge queue.
7. **After PR 4 merges,** #5657 runs again with no other change.

Change no timing test file, no bound and no selection in any PR.
