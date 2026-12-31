# Recovery explanations from existing authority readings

[Issue #5931](https://github.com/Synapsium-Labs/overlord/issues/5931) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2026-12-31-recovery-evidence-design.md)

## Slices

```horkos-slices
slice: recovery-evidence
  scenarios: TBD-recovery-reading, TBD-recovery-priority
```

## Delivery

1. Confirm the plan and merge this specification via GitHub. Keep the branch. Agree the two scenario allocations with Fleet. This work can proceed with current authority readings while Fleet owns the separate server reason and single-session renewal paths. Coordinate the Waiting on you explanation in `ThroneModes.tsx` with #5819.
2. In a tests PR use the pinned kit under `overlord-recovery`. Extend the recovery wording, ladder, decision and session request suites. Pair measured with unavailable inputs and verify the actual rendered text. Check that an older response leaves a pending request intact. Keep existing positive controls and demonstrate each failure without its expected-failure marker. Assert the independent warning remains visible and pending advice wins. Do not weaken any timing bound.
3. After tests merge, branch from updated main. Share the reading-aware explanation through `ladderWords.ts`. Keep the table labels independent of a current failure. Use the shared explanation in `OverlordRecovery.tsx`, the Authority view, `generationWords.ts` and the decision summary. Retain existing request ownership and outcome logic. Remove only the new expected-failure markers and run Promise sync for the slice.
4. Run the relevant unit, type and browser checks. Inspect both skins at phone, desktop and widescreen widths. Present the browser renders before implementation merge. Run both preflights on each head, check the hosted result separately and use the required CI and normal queue. Verify the shipped explanations with Fleet without acting on any decision.
