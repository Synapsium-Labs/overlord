# Recovery explanations from existing authority readings

[Issue #5931](https://github.com/Synapsium-Labs/overlord/issues/5931) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2026-12-31-recovery-evidence-design.md)

## Slices

```horkos-slices
slice: recovery-evidence
  scenarios: TBD-recovery-reading, TBD-recovery-priority
```

## Reproducing the operator's view

The 189 existing recovery checks passed on the reviewed console. In a separate disposable render, the same account threshold claim appeared for both standing and unmeasured load. An unmeasured generation produced an incomplete-check claim in the decision and session result. The authority table retained those claims on lifted rows. The affected components and authority calculation match `e4b66de96`.

Feed the result of `effectiveRung` into the console fixtures. Exercise standing, unmeasured and lifted readings with the same configured authority. Compare the binding and the condition table separately. At Chat, a condition capped at Advise can remain in the table without binding. An unmeasured isolation row must never claim that a shared user was observed. Keep the isolation measurement and ceiling with Fleet under #5841. Preserve unknown cause keys.

Exercise a local request with `beginRenew` followed by a delayed response for a different press. A live acknowledgement survives a stale Shadow frame. In contrast, a mode-less `renew-pending` response ends on Shadow under today's contract. Check both. A degraded generation can retain an old operator due. That field alone cannot stand in for a pending request. Verify the separate two-failures warning in each case. Preserve the existing successful suppression of another send while the request waits.

Reproduce the stopped phase with generation 8 and an older open notice for generation 7. Repeat with no notice. The generation row currently promises an explanatory item without reading one. Check the visible number and phase, title and accessible description in Settings and session overview. Keep the existing exact assertion that a stopped phase takes priority over an older due trigger in `session-generation-row.test.tsx`. Replace only the unsupported sentence with an exact, evidence-backed description. Preserve the renewing control. Check that no request for notices is added and no action is taken.

Use the existing `SessionGenerationView.stoppedAt` field. The current server's `fleetGenerationOf` omits the step. Fleet owns supplying it. On first load without a local request, compare a degraded frame carrying `checks-failed` with absent and unknown steps, then send the same step on a renewing frame. Assert the reported reason appears only on the matching degraded frame and only once alongside a matching local outcome. Check the pending request, hold-off and independent warning. Leave server storage, authority and transport untouched.

## Verification without a restart

On `57828b893` the same degraded frame appeared both when a fresh check had opened and when the server could not ask one. In 16 disposable cases a subsequent fair Live check restored the existing generation without a host call. Neither the stopped phase nor an absent reason establishes that a check is available. Keep this distinction in the priority scenario.

In `pwa/test/overlord-recovery-words.test.tsx` retain the stopped status, the separate safeguard and the alternative to renew. Replace the unconditional next-step expectation with exact expectations for Live, Shadow and a missing lane. Cover both binding and non-binding rows, pending work, a hold-off, no current session, a generic stop, a failed check and an unavailable conversation. Keep “renewal stopped” distinct from “session stopped”. Replay the same generation moving from degraded to active and check that the old advice clears while any independent limit remains. Confirm zero requests from reading the explanation, including after reconnect. Do not infer or display any card contents or verification answers.

## Isolation in the same Authority panel

Include the read-only explanation from [#5841](https://github.com/Synapsium-Labs/overlord/issues/5841) in the recovery reading scenario. The existing `shared-user` key covers both shared access and missing evidence. Even a measured shared-access result can arise from storage permissions rather than identical accounts. The operator response omits the cause. Keep this presentation separate from a future server diagnostic or trust decision.

On the panel code from 57828b893, a disposable render of `LadderPart` used the same shared-account sentence for standing, unmeasured and lifted conditions. After a lifted response with Full effective, a failed refresh kept “In effect: Full” with a separate last-read time. An unmeasured condition with Chat selected also claimed shared access. All 26 existing ladder component tests passed.

In `pwa/test/overlord-ladder-part.test.tsx`, render standing, unmeasured, lifted, stale after lifted, unmeasured again and standing again on one mount. Check both `data-binding` when present and `data-condition` even when a stricter limit binds. Verify the neutral name, current explanation, actual limit and effective level independently. Preserve the stale timestamp and label the retained level as last known. Include a missing row, an unknown reading, a failed initial read and an older response. Retain the raw-key fallback for unfamiliar conditions. Compare current and unavailable capabilities, and a passing renewal with isolation still unmeasured. Assert no new requests, authority writes or changes to control eligibility.

## Delivery

1. Confirm the plan and merge this specification via GitHub. Keep the branch. Agree the two scenario allocations with Fleet. This work can proceed with current authority readings while Fleet owns the separate server reason and single-session renewal paths. Coordinate the Waiting on you explanation in `ThroneModes.tsx` with #5819.
2. In a tests PR use the pinned kit under `overlord-recovery`. Extend the recovery wording, ladder, decision and session request suites. Pair measured with unavailable inputs and verify the actual rendered text. Check that an older response leaves a pending request intact. Keep existing positive controls and demonstrate each failure without its expected-failure marker. Assert the independent warning remains visible and pending advice wins. Do not weaken any timing bound.
3. After tests merge, branch from updated main. Share the reading-aware explanation through `ladderWords.ts`. Keep the table labels independent of a current failure. Use the shared explanation in `OverlordRecovery.tsx`, the Authority view, `generationWords.ts` and the decision summary. Retain existing request ownership and outcome logic. Remove only the new expected-failure markers and run Promise sync for the slice.
4. Run the relevant unit, type and browser checks. Inspect both skins at phone, desktop and widescreen widths. Present the browser renders before implementation merge. Run both preflights on each head, check the hosted result separately and use the required CI and normal queue. Verify the shipped explanations with Fleet without acting on any decision.
