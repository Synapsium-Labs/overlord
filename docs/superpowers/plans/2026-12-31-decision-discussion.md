# Keep the operator on the selected decision

[Issue #5819](https://github.com/Synapsium-Labs/overlord/issues/5819) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · [Specification](../specs/2026-12-31-decision-discussion-design.md)

## Slices

```horkos-slices
slice: decision-discussion
  scenarios: TBD-decision-selection, TBD-decision-revision, TBD-decision-availability, TBD-decision-delivery, TBD-decision-retry
```

## Current behaviour

On `f215274ae`, `pwa/src/overlord/ThroneModes.tsx` falls back to the first row whenever the active key is missing. It prefers a fleet count over a combined review count. Its generic receipt covers the whole discussion. `useOverlordChat.ts` shares a notice across sends and remembers the text, key, term and session without the privacy choice. `useThroneInbox.ts` exposes a queue only as ready after success. An unavailable queue must not turn into an empty one. `shared/operatorMessages.ts` permits an inferred reply link.

## Delivery

### Reproduce the delay and incorrect reply placement

In a disposable build of 421045b03 with the recorded replies from 57828b893, Chrome showed only the generic receipt for roughly ten seconds after asking on two decisions immediately after opening the room. The first history read after the second send started 9.58 to 9.76 seconds later at 390, 1440 and 2560 pixels. The second question became visible after 10.03 to 10.11 seconds. The replies were available at send time in this fixture. The ten-second spacing in `chatWords.ts` is intentional. Do not shorten it or ignore a server retry time.

For the delivery example, hold the history read open. Inspect the next render after Ask and the next render after the receipt separately. Each send gets its own status and privacy indicator even while the read is held. Verify no extra reads, no unconfirmed message text and no cross-item status. Release the read and verify one reconciled row per confirmed ID. Reverse the receipt and history order. If identity is still uncertain, do not claim a match. Include a masked or cut message and confirm the original typed content never replaces its authorised display.

Use a private first question and an ordinary second question on another decision. Reopen the private store before replay. Compare a named first reply, named second reply and two separately named replies with a reply naming neither, a missing ID and a reply naming both. The legacy reader assigns all three ambiguous cases to the second question. Even a correct-looking legacy link cannot establish delivery. Keep those replies in Timeline. Check both discussions again after reload, with no inferred association or decision write. Restoration from verified evidence belongs to the separate reply specification.

### Delivery order

1. Obtain plan approval and merge the specification and plan through GitHub. Keep the specification branch. Confirm boundaries with Fleet on #5982 and #5987. Coordinate the Promise allocation before the tests PR. Use only this slice's scenarios under throne-modes.
2. On updated main, reproduce the five examples with synthetic data in a separate tests PR. Demonstrate the failures without expected-failure markers and retain passing controls for confirmed empty, successful public and private asks, separate Timeline messages and explicit decisions. Capture outgoing destination, context, term, key and privacy. Verify zero decision writes.
3. After the tests merge, use a separate implementation PR. In `ThroneModes.tsx` and `fleetReview.ts` pin the first displayed selection, preserve the originating draft and compute the distinct review list. Reuse `SincePart.tsx` fleet evidence and the existing inbox reads. Distinguish pending, stale and missing sources. Keep retry and focus in the main panel. Leave confirmation reconciliation to Fleet.
4. Scope review sends and feedback in `useOverlordChat.ts` and the review composer. Reuse the existing chat tick evidence in `shared/overlordChat.ts`. Exercise both response orders with A and B, a privacy change, a term change, identical text and a dropped response before and after recording. Check that remounting does not send, store private text or invent a decision link. Verify ordinary chat still works.
5. In `pwa/browser/overlord-chat.browser.test.ts` exercise both skins at 390, 1440 and 2560 pixels. Include a short phone with the keyboard open and drawer closed, a keyboard-only desktop pass and a late result during navigation. Verify the selected question, privacy choice, composer and Retry stay reachable, status changes are announced and no horizontal overflow occurs. Present browser renders before implementation merge.
6. Remove only this slice's expected-failure markers. Sync Promise with the pinned kit on the implementation branch against updated main. Run focused tests, type checks and browser checks. Preflight each head and verify hosted review and required CI separately. Use the normal queue. Reserve durable attribution and server changes for a separately reviewed follow-up.
