# Prevent duplicate renewal from the console

[Issue #5884](https://github.com/Synapsium-Labs/overlord/issues/5884) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2026-12-31-renew-underway-design.md)

## Slices

```horkos-slices
slice: renew-underway
  scenarios: TBD-renew-underway, TBD-renew-recheck
```

## Reproduction and controls

With the console code shared by `eff2054b4` and `e4b66de96`, a disposable transport received a request on a renewing generation for all three lane samples (Live, Shadow and absent). A second immediate activation was suppressed. A local pending request also correctly suppressed both attempts, including after a delayed answer to an older press. The defect occurs on the first activation when this device has no request.

For each lane sample, compare the actual transport count across two activations. Expect zero on a renewing generation, zero with a genuine local request, and exactly one for an eligible session at rest or after a stopped renewal. Keep the transport unresolved until the second activation. Confirm the no-send cases leave the request store unchanged. A valid running generation at rest has no phase. Exercise the console's decoded session rather than fabricating a phase named `active`.

Trace the status line as well as the action. In the disposable render, Shadow plus a live renewing phase showed recording-only advice alongside the progress line, while the same phase with Live showed progress. Verify progress in both, the absence of recording-only advice during a real renewal and the presence of that advice during a rehearsal alone. The existing two-failure warning stays visible.

Isolate the phase guard with a healthy session, no local request and no operator due. Retain a separate positive control for an operator due. Reconcile the earlier mid-walk press expectation in `session-renew-request.test.tsx` and both Shadow expectations in `overlord-recovery-words.test.tsx` with the new specification. Preserve the settlement check for a previously accepted request that returns to its original generation. Capture an eligible action on session A, navigate to another eligible session B and invoke the old callback. Neither session should receive a request.

### A press that arrives while an earlier restart is clearing

On [the Fleet candidate](https://github.com/Synapsium-Labs/overlord/commit/a34301e511250a5135517eced1321dfb9173a7bf), a disposable automatic renewal reached `clearing` with a full context and no registry entry at the restart check. Reduce usage to 900 tokens, restore the registry and switch to Shadow and back between checks. A fresh POST while still clearing returned 200. The reader advanced past it without calling the host for 48 half-minute passes. The same press after the session returned to active reached the host. Reopening the database gave the same results.

Replay that phase change with the menu already open and again with recovery open. No request should leave either view while clearing. After a new active reading, test a fresh press independently of the earlier callback. Fleet owns the server check for a change after the console sends. [The outcome plan](https://github.com/Synapsium-Labs/overlord/issues/5985) covers that receipt.

## Delivery

1. Confirm the plan and merge the specification through GitHub. Retain the specification branch. Coordinate scenario allocation and the console boundary with Fleet. Use separate commits and PRs for tests and implementation. Do not change the server response or depend on a future refusal code.
2. After allocation, generate only this slice's scenarios with the pinned kit. Extend the session renew and recovery fixtures. Prove that an initially enabled action and a previously captured callback cannot send during a renewal. Verify the baseline failure without the expected-failure markers and retain working controls for a fresh explicit press, pending status, faults and independent sessions.
3. On updated main after the tests merge, use the same eligibility decision in `sessionMenu` and the activation path in `requestRenewal`. Check both callers in `SessionFlows` and `OverlordRecovery` for stale targets. Keep session identity and pending request handling independent of the displayed generation phase. Coordinate shared wording with #5931. Remove only the new markers and run Promise sync on the implementation branch.
4. Exercise both skins at 390, 1440 and 2560 pixels with keyboard and touch. Check focus, clipping, single announcements and network counts. Present browser renders before implementation merge. Run pinned preflight, inspect the hosted verdict and require CI on each head. Confirm delivery with Fleet before any live operation.
