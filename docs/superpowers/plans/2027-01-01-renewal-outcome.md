# Show what happened to one renewal

[Issue #5985](https://github.com/Synapsium-Labs/overlord/issues/5985) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2027-01-01-renewal-outcome-design.md)

## Slices

```horkos-slices
slice: renewal-outcome
  scenarios: TBD-renew-intent, TBD-renew-receipt, TBD-renew-outcome
```

## Observed problem

At e4b66de96, eight disposable cases exercised the session screen and its real notification host. Normal Live and Shadow controls agreed with the row. An unreadable reply announced a Live renewal. A dropped reply re-enabled Renew now. After navigation, both Live and Shadow answers for the previous session announced on the new screen. After a simulated renewal ended and a second press began, a late Shadow answer or transport error for the first press announced over the newer Requested row.

## Order and ownership

1. Confirm the operator plan and Fleet's evidence contract. Coordinate #5931 for recovery words and #5884 for the shared eligibility check. Fleet owns the renewal operation, server evidence, public confirmation revision and enforcement under #5670, #6025 and #5983. Resolve rollout order with Fleet before opening the specification PR. Keep its branch after merge.
2. Require the single-session and request evidence readers on main before consuming them. Agree the scenario allocation with Fleet. Use the pinned kit on a tests branch from updated main. Exercise the console API reader, request store, menu, Settings and session flow. Demonstrate the failures without expected-failure markers. Keep the successful controls. Merge only the tests through that PR.
3. After tests merge, start the implementation branch from updated main. Bind the displayed target before the first send. Share the request state and notification decision across both entry points. Keep frame-driven reads separate from writes. Reuse Fleet's contract and the existing authority reader. Run Promise sync for this slice against updated main and pin only this delta. No new polling, server change or automatic activation.
4. Check both preflights, independent review, hosted findings and required CI on each proposed head. Present actual console renders before implementation merge. Verify mixed versions against disposable servers. Fleet must confirm rejection of unguarded requests before any Live activation.

## Evidence matrix

- Compare a changed term, generation, session, missing revision and same-session reconfirmation before click, in transit and before pickup. A known key returns its original answer. An unseen stale key never creates a request.
- Pair Live and Shadow with missing mode, invalid JSON, null, empty object, missing ID, lost response and HTTP 502. Exercise refusal before commit and loss after commit. Assert the status, accessible announcement, button and exact counts of reads and writes together.
- Navigate away and back. Reverse the order of two responses and deliver a stale frame after a final response. With a second device active, ensure an old result cannot enable a duplicate or replace the newer notice. Include sign-out, reconnect, coalesced reads and unavailable lookup.
- Compare waiting, taken, cancelled, replaced, renewed and verified. Include an unrelated current generation, both clear and degraded, a second pending request, and an outstanding independent safeguard. Verify that every displayed success belongs to the correct request.
- Render both skins at 390, 1440 and 2560 pixels. Exercise touch and keyboard, wrapping, focus and one announcement per transition. Check old console with new server, new console with old server and both upgraded. No real renewal or change to another session.
