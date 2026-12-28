# Visible focus in Settings navigation

[Specification](../specs/2026-12-20-settings-visible-focus-design.md) · [Issue #5417](https://github.com/Synapsium-Labs/overlord/issues/5417)

## Slices

```horkos-slices
slice: settings-focus
  scenarios: TBD-entry, TBD-return
```

## Delivery

1. Merge this specification under Vision revision 7. Verify current ownership of SettingsFrame and SettingsIndex. Reproduce the two paths using intercepted responses.
2. Establish passing controls for an already visible target, manual scrolling after focus, browser history, tab order and late status updates. If fixtures need extending, ship them separately. Measure visible bounds and hit-test the label in a real browser.
3. Allocate Promise IDs against current main with the kit. Add strict expected failures for entry and direct-link return. Verify failures without markers, sync Promise and run preflight. Merge tests before implementation.
4. Connect the shared visibility calculation to the existing focus transitions. Test clipped containers, fixed controls and oversized rows. Remove only the new markers, sync Promise and run Settings tests, TypeScript, build and preflight.
5. Check first and last available sections by keyboard and touch in Refined and Instrument at 320 × 640, 390 × 844 and 1440 × 900. Repeat with enlarged text and both capability states. Compare in-app return with browser Back. Verify warnings, focus after updates and request counts.
6. Require hosted checks and queue validation. Verify the merged build and release. Hold or revert through a PR on obscured targets, stolen focus, scroll jumps or changed authority.
