# Keep requests visible through follow-up

[Issue #3784](https://github.com/Synapsium-Labs/overlord/issues/3784) · [Specification](../specs/2027-01-01-follow-up-visibility-design.md) · [Vision #57](https://github.com/Synapsium-Labs/overlord-vision/pull/57)

## Slices

```horkos-slices
slice: follow-up-visibility
  scenarios: TBD-follow-up-source, TBD-follow-up-unknown, TBD-follow-up-answer, TBD-follow-up-change, TBD-follow-up-unavailable
```

## Evidence and dependencies

At 57828b893, the operator request list returned four open requests in the needs-you group after simulated restarts and follow-up passes. None matched the review filter in `pwa/src/overlord/useThroneInbox.ts`. A current Overlord escalation did. The request list in `server/src/coord/requestRoutes.ts` supplies the escalation only when the latest move on this revision is an Overlord escalation.

Confirm the server contract with Fleet in #6020 before testing attribution. Require explicit current hold evidence and answer evidence scoped to the episode, consistent with `answeredSinceNeedsYou`. Never infer an answer from the request being assigned. Keep takeover and terminal states out of this review. Coordinate with #5819 on the shared review selection and #5987 on response validation. Land against their agreed interfaces. Do not change server or shared API files in this slice.

## What a recorded answer proves

With the operator route and a reopened coordination database, three verified escalations at 57828b893 behaved alike. An answer without an owner, after an owner declined, or after the replacement owner declined left the request in needs-you. The escalation field disappeared, no notification went out and a repeated answer made no change. Reproduce these cases through the normal escalation path. Keep the initial result visible. On reload without evidence, use the read-only unknown state. With a current recorded answer, show **Answer recorded** and the remaining routing step. A new escalation needs its own review.

Keep a separate control for a server hold after an owner acknowledged a request. These holds lack escalation evidence and have no answer action here. In isolated API comparisons, no coordinator, a queued notification and a delivered notification produced identical restored request rows. A linked run already working before the answer and one started later also returned identical rows. Never use these fields alone to announce delivery, acceptance or resumed work. Exercise this with read fixtures, without adding an action for the hold or extra reads. Keep the existing authority boundaries.

## Delivery

1. Obtain product plan approval, then merge the specification and plan through a feature PR. Retain its branch. Coordinate allocation with Fleet before the separate tests PR. Pin only the scenarios in this slice.
2. Recreate the list cases with disposable data and passing controls for a verified escalation, a closed request and a confirmed empty list. Include Chat, Advise and Full. Exercise an older response with no follow-up fields. Demonstrate the failures without expected-failure markers. Include one deliberate answer through the existing control with a response still in needs-you. Exercise immediate, missing and delayed evidence and a no-op response. Assert one write, no automatic resubmission and no transient disappearance. Record reads and prove zero writes for open, refresh, reconnect and return.
3. After tests merge, implement the read model separately. In `useThroneInbox.ts` separate readable requests from actionable verified escalations. Keep the confirmation path restricted to a fresh, exact match. Replace unconditional removal after a tap with the state verified by #5987. Keep a non-actionable entry during reconciliation when the request still needs attention. Suppress actions on an uncertain response until a fresh read resolves it. In `fleetReview.ts` and `ThroneModes.tsx` preserve the shared identity and selection rules. Avoid new polling, streams, authority changes and retries of delivery. Reuse existing visibility refresh and retry controls.
4. Exercise the full review with the drawer closed and open in both skins at phone, desktop and widescreen widths. Use a keyboard, long labels, delayed reads, a failed read followed by recovery, overlapping IDs and loss of access. Check screen reader labels, visible focus and wrapping. Show actual browser renders before implementation merge.
5. Remove only the matching expected-failure markers. Run the pinned Promise sync on the implementation branch against updated main. Run focused tests, TypeScript and browser checks. Check each head locally and verify hosted Horkos and required CI independently. Record missing proofs as pending and report them to the coordinator. Use the normal GitHub queue.
