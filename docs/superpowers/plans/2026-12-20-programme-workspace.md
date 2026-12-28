# A scannable Programmes workspace

[Specification](../specs/2026-12-20-programme-workspace-design.md) · [Issue #5437](https://github.com/Synapsium-Labs/overlord/issues/5437)

## Slices

```horkos-slices
slice: programme-workspace
  scenarios: TBD-destination, TBD-priority, TBD-tabs, TBD-context, TBD-uncertain, TBD-spacing, TBD-actions
```

## Delivery

1. Merge the approved specification through the normal queue. Keep its branch.
2. Allocate scenario IDs against updated main. Prove the documented failures and protect existing behavior. Merge tests separately.
3. Start implementation from updated main. Sync the Promise with the pinned kit and pin only this delta. Enable the new tests without weakening assertions.
4. Exercise both skins at 320, 360, 390, 1280, 1440, 1920, 2560 and 3440 CSS pixels with enlarged text, reduced motion, keyboard and touch. Measure tap bounds, overlap, tab visibility and page width after settling. Compare requests, warning text and actions against main. At 1920 × 1080, 2560 × 1440 and 3440 × 1440 check the tree, content and current work together. Resize to half width and back with a focused action. Check that actions stay beside their subject, the page has no horizontal overflow and focus and selection survive. Capture all five tabs with busy, empty and unavailable fixtures.
5. Measure nested row bounds and both control centres against the highlight in both skins. Expect identical logical insets within half a CSS pixel for rounding, matching right edges for Other sessions and programme rows, and no text shift on hover or focus. Check folders, chevrons, empty slots, one- and two-digit counts, terminal actions and long labels. Compare the rendered centres of 1, 3, 19, tick and hollow circle against the shared column and each row midline within half a CSS pixel. Repeat with and without coordinator controls, during a live count change and on hover, keyboard focus and touch. Exercise 36 px fine-pointer rows and the 44 px touch floor independently of window width.
6. Compare resting, hovered, keyboard-focused and touch rows. Verify both destinations, pointer movement between controls, menu dismissal, focus return and the resting time after exit. Include short and clipped labels, absent time, missing coordinator, pending counts, reduced motion and a live status update.
7. Run preflight and verify hosted gates separately on every head. Merge through the normal queue. Revert through review if recovery, navigation or access changes unexpectedly.
