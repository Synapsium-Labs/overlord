# One Updates reading across the console

[Specification](../specs/2026-12-21-shared-updates-reading-design.md) · [Issue #5486](https://github.com/Synapsium-Labs/overlord/issues/5486)

## Slices

```horkos-slices
slice: shared-updates
  scenarios: TBD-shared, TBD-return, TBD-verify
```

## Delivery

1. Merge this specification against Vision revision 10. Coordinate provider changes with #5423 and #5475. Trace the live app and standalone mounts, including imports across the fleet and Settings bundles.
2. Use intercepted requests and the real providers. Land any needed passing fixture support separately. Preserve standalone entry, unmount, stale display, 501 handling, reload sequencing and cache controls. Check confirmations and zero writes on navigation.
3. Allocate IDs from refreshed main after checking pending allocations. Pin the three acceptance examples as strict expected failures. Run without markers to confirm each failure, then run Horkos preflight and merge the tests PR.
4. Reuse the existing shell reader. Preserve an independent Settings reader only outside the shell. Separate entry refresh from write verification where necessary. Avoid an extra read on direct load. Remove only the three failure markers, sync Promise and run preflight.
5. Verify Settings, fleet shell, updates, notifications, cache, action holds and polling suites, TypeScript and a production build. Replay the 24 Chrome events at both widths and in both skins. Expect 24 GETs and zero writes. Check a late response and a failed refresh.
6. Require CI and queue checks and verify release. Hold or revert by PR for missing refreshes, divergent status, lost verification or changed authority.
