# Timing checks run alone

[Specification](../specs/2026-12-23-ci-timing-isolation-design.md) · [Issue #3589](https://github.com/Synapsium-Labs/overlord/issues/3589)

## Slices

```horkos-slices
slice: timing-isolation
  scenarios: TBD-alone, TBD-selection, TBD-fail, TBD-skip, TBD-census
```

## Delivery

1. Merge this specification under Vision revision 26.
2. Establish passing controls first:
   - Record each server shard's split today: the quarantine list, `planShards`'s solo charge, and the retry plan.
   - Measure the census of server tests whose cases read processor or wall time against a ratio or doubling bound. Name every file it finds.
   - Confirm `test (server)` already refuses a failed or cancelled shard.
3. On refreshed main, allocate Promise IDs with the pinned kit. In a tests PR, add strict expected failures for the five scenarios. Prove they fail without the markers, verify no ID conflicts, and run preflight.
4. After the tests merge:
   - add the timing list beside the quarantine list, read by the same split;
   - add the Timing step after Test, with its judge;
   - have the planners charge timing files as solo;
   - keep timing files out of `retry.mjs`'s plan.

   Change no timing test file, no bound and no selection. Remove only the new expected-failure markers, sync Promise and run preflight.
5. Run the CI guard suites (`ci-*`, `oss-metadata`, `ci-pipeline`, `ci-merge-queue`) and the selection and planner tests, through the test slice. On the implementation PR, show:
   - a full run where each timing file ran in its shard's Timing step;
   - the gate-equivalence 64 KB row's reading there;
   - the gate-removal mutant still failing in that step.
6. Require the hosted checks and the merge queue. After it merges, #5657 runs again with no other change.
