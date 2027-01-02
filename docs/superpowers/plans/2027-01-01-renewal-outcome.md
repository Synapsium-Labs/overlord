# Show what happened to one renewal

[Issue #5985](https://github.com/Synapsium-Labs/overlord/issues/5985) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2027-01-01-renewal-outcome-design.md)

## Slices

```horkos-slices
slice: renewal-outcome
  scenarios: TBD-renew-intent, TBD-renew-receipt, TBD-renew-outcome
```

## Observed problem

At e4b66de96, eight disposable cases exercised the session screen and its real notification host. Normal Live and Shadow controls agreed with the row. An unreadable reply announced a Live renewal. A dropped reply re-enabled Renew now. After navigation, both Live and Shadow answers for the previous session announced on the new screen. After a simulated renewal ended and a second press began, a late Shadow answer or transport error for the first press announced over the newer Requested row.

### Distinguish a consumed request from a completed renewal

In a disposable run on [the Fleet candidate](https://github.com/Synapsium-Labs/overlord/commit/a34301e511250a5135517eced1321dfb9173a7bf), the request cursor had passed the only press. After switching to Shadow and back, the generation still carried an operator trigger. With no intervening Shadow pass, a new attempt reached the host after twelve simulated minutes. With one Shadow pass it took one minute. With two it never reached the host during the observation. Reopening the store produced the same results. Clearing only the carried trigger in a disposable comparison stopped both stale calls.

Check the opposite case too. A fresh press during an earlier automatic restart returned 200 and the cursor passed it, yet no call followed over 24 simulated minutes. The same press after the return to active reached the host. Verify the older press cannot claim the newer attempt and the newer press cannot inherit the earlier receipt. Keep the outcome unknown while the server cannot link the records. Neither elapsed time, a moved cursor nor a return to active proves a result. Repeat through the full cooldown with no press and a fresh press as controls. This comparison requires no live renewal.

### A request crossing the start of another renewal

Use Fleet's two `renew-underway` responses. During clearing an unseen press must be refused without creating a request. A press already accepted just before another renewal starts must retain its receipt and end exactly once. Replay both outcomes after reconnect and after a delayed earlier acceptance. Check the visible status, announcement and eligibility in both views. The earlier response must never restore a completed request to pending.

Repeat the switch to Shadow and back before first pickup, and separately after pickup. On a34301e51 the unread request still reached the simulated host on the second pass and blocked the fresh press with 409. Repeat after reopening the store. Require Fleet's confirmed outcome for the old request, no automatic resubmission, and an explicit operator choice after refresh. Compare uninterrupted Live with a genuine duplicate press.

## Order and ownership

Fleet lands the scope readers, public revision, guarded route and #5983 outcome lookup on main first. The console sender follows. Fleet then enforces the guard against older clients. Keep activation off until enforcement and both the server and host restart guards are verified. Do not make delivery of the sender depend on final activation.

1. Confirm the operator plan and Fleet's evidence contract. Coordinate #5931 for recovery words and #5884 for the shared eligibility check. Fleet owns the renewal operation, server evidence, public confirmation revision and enforcement under #5670, #6025 and #5983. Resolve rollout order with Fleet before opening the specification PR. Keep its branch after merge.
2. Require the single-session and request evidence readers on main before consuming them. Agree the scenario allocation with Fleet. Use the pinned kit on a tests branch from updated main. Exercise the console API reader, request store, menu, Settings and session flow. Demonstrate the failures without expected-failure markers. Keep the successful controls. Merge only the tests through that PR.
3. After tests merge, start the implementation branch from updated main. Bind the displayed target before the first send. Share the request state and notification decision across both entry points. Keep frame-driven reads separate from writes. Reuse Fleet's contract and the existing authority reader. Run Promise sync for this slice against updated main and pin only this delta. No new polling, server change or automatic activation.
4. Check both preflights, independent review, hosted findings and required CI on each proposed head. Present actual console renders before implementation merge. Verify mixed versions against disposable servers. Fleet must confirm rejection of unguarded requests before any Live activation.

## Evidence matrix

### A lost reply after a successful renewal

On draft #6019 at `70e587b8e`, a disposable server accepted the first request, called the simulated host and verified the new conversation. Replaying the identical request body then returned a second ID and called the host again. Reopening the database before replay gave the same result. The legacy endpoint ignores the body. These were simulated transport retries, never a reason for the console to resend.

Drop the first response before the console receives it. Let the worker finish and verify the next generation. Repeat with and without reopening the database in the fixture. Count requests, route writes and host calls **after** the first renewal. Run each path in its own fixture.

| Path | Evidence required |
| --- | --- |
| Reconnect with the first response lost | The console reads by the original key. No second POST, new request, route write or host call. |
| Deliver an identical copy of the accepted request at the guarded server | Return the first ID and its own recorded result, even after the generation changed. No new request, route write or host call. |
| Deliver a previously unseen key with the old target | Refuse it. The operator sees the changed target. No new request, route write or host call. |
| Make a fresh choice on the verified generation after resolving the first request | Accept one new ID and perform one renewal. The first receipt still identifies the first result. |

While the second renewal is draining, replay each accepted key and try an unseen key for the current target. The first key returns the original result. The second identifies the renewal in progress. Only the unseen key receives the underway refusal. Confirm exactly two stored requests across the whole sequence and no extra route writes or host calls.

Separately restart the server. Live must stay paused across startup. Read back the original result and verify that a fresh Live request is blocked. Explicitly reconfirm the session. Reconfirmation alone must produce zero new requests, route writes or restarts. Only a subsequent eligible press may start another renewal.

Use the guarded server's agreed wire format. Do not infer success from a 200 response, the session's current health or the absence of a second restart alone. A second stored request that is silently discarded also fails the check.

### Changes during a request

- Use two devices and identical timestamps. Keep one offline while the other reconfirms the same session after a server restart. Reject an unseen old press in transit. For a stored request awaiting pickup, verify its recorded end and the return of held messages. Reconcile an issued restart once and preserve any check owed. A settled replay returns its own outcome. Repeat with Off then On between frames. No confirmation revives a press.
- Count zero Live writes to older endpoints that ignore target fields, including fallback after refusal. An old client cannot start Live on the enforcing server. Count zero automatic resends. Compare confirmed failure before acceptance with missing and unreadable records. Only definitive evidence that no request can still act permits a fresh press after uncertainty.
- Compare a changed term, generation, session, missing revision and same-session reconfirmation before click, in transit and before pickup. A known key returns its original answer. An unseen stale key never creates a request.
- Pair Live and Shadow with missing mode, invalid JSON, null, empty object, missing ID, lost response and HTTP 502. Exercise refusal before commit and loss after commit. Assert the status, accessible announcement, button and exact counts of reads and writes together.
- Navigate away and back. Reverse the order of two responses and deliver a stale frame after a final response. With a second device active, ensure an old result cannot enable a duplicate or replace the newer notice. Include sign-out, reconnect, coalesced reads and unavailable lookup.
- Compare waiting, taken, cancelled, replaced, renewed and verified. Include an unrelated current generation, both clear and degraded, a second pending request, and an outstanding independent safeguard. Verify that every displayed success belongs to the correct request.
- Render both skins at 390, 1440 and 2560 pixels. Exercise touch and keyboard, wrapping, focus and one announcement per transition. Check old console with new server, new console with old server and both upgraded. No real renewal or change to another session.
