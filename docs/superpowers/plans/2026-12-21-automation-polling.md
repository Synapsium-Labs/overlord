# Automation polling on the active page

[Specification](../specs/2026-12-21-automation-polling-design.md) · [Issue #5475](https://github.com/Synapsium-Labs/overlord/issues/5475)

## Slices

```horkos-slices
slice: automation-poll
  scenarios: TBD-quiet, TBD-leave, TBD-reopen
```

## Delivery

1. Use this plan in place of [the earlier plan](2026-12-21-automation-reads-on-demand.md). Keep its approved behavior and the passing controls from [#5485](https://github.com/Synapsium-Labs/overlord/pull/5485). Verify both are on main before allocating IDs.
2. Check outstanding allocations and generate IDs against fresh main. Pin the three acceptance examples as strict expected failures. Prove each without its marker, run preflight and merge the tests PR.
3. Reuse the route matcher and polling lifecycle for all three hooks. Preserve save ownership and the shared index warnings. Remove only the three failure markers, sync Promise and run preflight.
4. Verify the Settings, polling, save-order and cache suites, TypeScript and a production build. Replay intercepted requests across both skins at phone and desktop widths. Confirm 24 remaining reads on Automation, none on the three unrelated pages, and no writes. Check re-entry, late replies and visibility changes.
5. Require hosted checks and normal queue validation. Verify the merge and release. Hold or revert by PR if status, authority or save reconciliation changes.
