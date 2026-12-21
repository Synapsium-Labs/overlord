# Keep coordinator conversations in the owning programme

[Specification](../specs/2026-12-21-coordinator-context-design.md) · [Issue #5391](https://github.com/Synapsium-Labs/overlord/issues/5391)

## Slices

```horkos-slices
slice: coordinator-context
  scenarios: TBD-owner, TBD-waiting, TBD-unknown, TBD-handover, TBD-worker, TBD-layout
```

## Delivery

1. Keep the approved specification branch. From updated main allocate scenarios with the kit and prove the ownership and presentation gaps in a tests-only PR.
2. After tests merge, sync the Promise on a new branch. Resolve session context locally in the session screen. Keep shared run policy intact. Render the same verified destination in the header and overview.
3. Exercise both skins at 320, 390, 1280, 1440 and 3440 px. Check keyboard Back, handover during composition, offline recovery, measured waiting counts, zoom, tap targets and request counts. Preserve the terminal and interrupt controls.
4. Run pinned preflight and verify live checks on every head. Merge through GitHub. Roll back presentation without touching session data.
