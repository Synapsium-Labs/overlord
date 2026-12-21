# Passkey details on demand

[Specification](../specs/2026-12-21-passkey-details-on-demand-design.md) · [Issue #5490](https://github.com/Synapsium-Labs/overlord/issues/5490)

## Slices

```horkos-slices
slice: passkey-list
  scenarios: TBD-count, TBD-entry, TBD-depart
```

## Delivery

1. Merge this specification against Vision revision 11. Coordinate provider ownership with #5475 and #5486. Inspect status, the list reader, enrollment and revocation refresh, and cache eviction.
2. Use synthetic fixtures only. In a passing support PR, exercise list-specific cache and cancellation assertions on Security. Preserve tests for stale status, locked-out mode, disabled sign-in, failed reads, registration, revocation and warnings. Confirm direct entry and navigation never write.
3. Refresh main and check open allocations. Generate IDs with the pinned kit. Add strict expected failures for the three examples and prove each failure without its marker. Run preflight and merge the tests PR.
4. Separate the lifetime of the list request from shared status. Use the existing route matcher and gate predicate. Ensure a cached status cannot authorize a list request. Preserve refresh after mutations and cancellation on departure. Remove only the new failure markers and sync Promise.
5. Verify Settings, sign-in and cache suites, TypeScript, production build and Horkos preflight. Replay the sixteen visits in both skins at phone and desktop widths. Expect four list GETs, all on Security. Verify failed and late responses and zero writes.
6. Require hosted checks and queue validation. Verify the merged commit and release. Hold or revert by PR for changed authority, a missing warning, a stale entry after revocation or a failed refresh.
