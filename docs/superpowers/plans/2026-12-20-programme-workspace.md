# A scannable Programmes workspace

[Specification](../specs/2026-12-20-programme-workspace-design.md) · [Issue #5437](https://github.com/Synapsium-Labs/overlord/issues/5437)

## Slices

```horkos-slices
slice: programme-workspace
  scenarios: TBD-destination, TBD-priority, TBD-tabs, TBD-context, TBD-uncertain
```

## Delivery

1. Merge the approved specification through the normal queue. Keep its branch.
2. Allocate scenario IDs against updated main. Prove the documented failures and protect existing behavior. Merge tests separately.
3. Start implementation from updated main. Sync the Promise with the pinned kit and pin only this delta. Enable the new tests without weakening assertions.
4. Exercise both skins at 320, 360, 390, 1280 and 1440 CSS pixels with enlarged text, reduced motion, keyboard and touch. Measure tap bounds, overlap, tab visibility and page width after settling. Compare requests, warning text and actions against main. Capture all five tabs with busy, empty and unavailable fixtures.
5. Run preflight and verify hosted gates separately on every head. Merge through the normal queue. Revert through review if recovery, navigation or access changes unexpectedly.
