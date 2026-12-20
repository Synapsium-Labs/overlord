# Collector safety warnings across Settings visits

[Specification](../specs/2026-12-20-collector-safety-reading-design.md) · [Issue #5423](https://github.com/Synapsium-Labs/overlord/issues/5423)

## Slices

```horkos-slices
slice: collector-safety
  scenarios: TBD-warning, TBD-recovery
```

## Delivery

1. Merge the specification against Vision revision 6. Trace dispatch, settlement, cached readings and the shared notice in the console.
2. Reuse the Settings navigation harness. If new support is necessary, land passing controls separately. Hold an Off reply across a visit to the index. Inject a journal mismatch, withhold the reply and verify the warning. Check ordinary saves, refusal, uncertainty, pause and existing confirmations.
3. Refresh main, allocate ASET IDs with the kit and add strict expected failures for both acceptance examples in a Promise tests PR. Prove each failure without its marker. Assert one POST, retained cache before reload, selection, notice and a live read signal during recovery. Restore mocks, timers and cache. Sync Promise and run preflight.
4. After tests merge, guard settlement in the shared view and pass the dispatch context from the card. Remove the two markers, sync Promise and run affected suites, TypeScript, build and Horkos preflight. Keep all server routes unchanged.
5. Use isolated Chrome responses in Refined and Instrument at 390 and 1440 pixels. Repeat with and without the delayed reply and verify a coherent recovery. Require hosted checks and queue validation. Verify the merged build and release. Revert by PR if a warning disappears early, reconciliation fails or authority changes.
