# Verify Automation save order across visits

[Specification](../specs/2026-12-20-automation-save-order-design.md) · [Issue #5385](https://github.com/Synapsium-Labs/overlord/issues/5385)

## Slices

```horkos-slices
slice: save-order
  scenarios: TBD-save-return, TBD-save-read, TBD-save-failure, TBD-save-uncertain
```

## Delivery

1. Confirm each reproduction against the current base using simulated API replies. Recheck ownership of the three controls. Keep the server, planner and unrelated Settings subscriptions untouched.
2. Establish passing controls in a test-support PR. Use the real provider and Settings navigation, hold the first write response, visit the index, return and read the applied choice. Confirm Keeping worktrees through its dialog. Exercise independent saves, cancellation, single-save acceptance, refusal messages and focus restoration. Restore mocks, location, timers and cache.
3. After support merges, allocate Promise IDs against refreshed main. Add strict expected failures for the four scenarios in the save-order delta and tests PR. Parameterize by control and direction. Check the selected option, number of GETs and POSTs, pending signal and final cache where present. Prove each failure without its marker. Revalidate IDs before queue entry.
4. After the tests merge, introduce one per-setting save ordering rule. Wire it through SettingsDataProvider and the dispatch abandon, scope sweep and delegation adopt views. Check attempt identity before processing asynchronous results. Preserve existing timeout and refusal behavior for current attempts. Remove only the new expected-failure markers, sync Promise and run Horkos preflight.
5. Run the affected card, provider, polling and cache suites, TypeScript, production build and browser checks. Use both skins and widths of 390 and 1440 pixels. Hold a fresh read across the late response and return an authoritative value different from the latest confirmation. Check that it lands without another write.
6. Require hosted checks and queue validation. Verify release evidence separately. Hold delivery on stale confirmation, a lost refresh, a cross-control cancellation or changed permissions. Revert the console change through a PR if a regression ships. No data migration is required.
