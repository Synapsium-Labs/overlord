# Prevent duplicate renewal from the console

[Issue #5884](https://github.com/Synapsium-Labs/overlord/issues/5884) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2026-12-31-renew-underway-design.md)

## Slices

```horkos-slices
slice: renew-underway
  scenarios: TBD-renew-underway, TBD-renew-recheck
```

## Delivery

1. Confirm the plan and merge the specification through GitHub. Retain the specification branch. Coordinate scenario allocation and the console boundary with Fleet. Use separate commits and PRs for tests and implementation. Do not change the server response or depend on a future refusal code.
2. After allocation, generate only this slice's scenarios with the pinned kit. Extend the session renew and recovery fixtures. Prove that an initially enabled action and a previously captured callback cannot send during a renewal. Verify the baseline failure without the expected-failure markers and retain working controls for a fresh explicit press, pending status, faults and independent sessions.
3. On updated main after the tests merge, use the same eligibility decision in `sessionMenu` and the activation path in `requestRenewal`. Check both callers in `SessionFlows` and `OverlordRecovery` for stale targets. Keep session identity and pending request handling independent of the displayed generation phase. Coordinate shared wording with #5931. Remove only the new markers and run Promise sync on the implementation branch.
4. Exercise both skins at 390, 1440 and 2560 pixels with keyboard and touch. Check focus, clipping, single announcements and network counts. Present browser renders before implementation merge. Run pinned preflight, inspect the hosted verdict and require CI on each head. Confirm delivery with Fleet before any live operation.
