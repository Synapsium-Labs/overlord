# Session verification in the overview

[Issue #5865](https://github.com/Synapsium-Labs/overlord/issues/5865) · [Vision #55](https://github.com/Synapsium-Labs/overlord-vision/pull/55)

[Specification](../specs/2026-12-28-session-verification-design.md)

## Slices

```horkos-slices
slice: session-verification
  scenarios: TBD-session-verification
```

## Delivery

1. Merge the approved specification and plan through GitHub. Keep the specification branch.
2. Coordinate with Fleet after its rehearsal-results tests merge. Use the pinned kit to allocate one new scenario under overlord-recovery. Add strict expected failures for the overview and prove the missing behaviour without the markers. Keep existing manual renewal coverage. Submit the tests separately.
3. From updated main after the tests merge, derive the explanation in the existing session header view and generation wording. Reuse current Fleet evidence. Make the overview readable across widths. Remove only this change's expected-failure markers. Sync Promise on the implementation branch.
4. Run the focused unit and Chrome suites, inspect both skins at phone, desktop and widescreen sizes and present renders. Run preflight on each head and verify hosted checks and required CI separately. Coordinate completion with Fleet before any live renewal.
