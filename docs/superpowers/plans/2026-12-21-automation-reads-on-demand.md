# Automation reads on demand

[Specification](../specs/2026-12-21-automation-reads-on-demand-design.md) · [Issue #5475](https://github.com/Synapsium-Labs/overlord/issues/5475)

## Slices

```horkos-slices
slice: automation-poll
  scenarios: TBD-quiet, TBD-leave, TBD-reopen
```

## Delivery

1. Merge this specification under Vision revision 9. Confirm ownership of the Settings provider and coordinate sequencing with #5423 before changing it.
2. Establish passing controls for direct Automation entry, timer and foreground refresh, a manual reload, shared index status, refusal, uncertain writes and confirmed save order. Use intercepted requests. In a passing support PR, exercise cache seeding on the pages that actually consume the values. Keep the existing save assertions. Separate route entry from the synthetic visibility event used by the older visit harness so it never counts two different causes as a single refresh.
3. On refreshed main, allocate Promise IDs with the pinned kit. Add strict expected failures for the three scenarios in a tests PR. Cover all three endpoints. Prove the failures without markers, verify no ID conflicts and run preflight.
4. After tests merge, use one route decision for the three existing hooks. Preserve save ownership, cancellation, cache and explicit refresh behavior. Remove only the new expected-failure markers, sync Promise and run preflight.
5. Run Settings, Automation save-order, polling and cache suites, TypeScript and a production build. Count requests in both skins on phone and desktop. Cover direct links, repeated navigation, background and foreground, and a late response after return. Compare shared warnings and check zero extra writes.
6. Require hosted checks and normal queue validation. Verify the merged commit and release. Hold or revert through a PR for stale choices, missing warnings, changed authority or duplicate requests.
