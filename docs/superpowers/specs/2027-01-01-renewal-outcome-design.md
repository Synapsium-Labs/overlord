# Follow a renewal request to its own outcome

[Issue #5985](https://github.com/Synapsium-Labs/overlord/issues/5985) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/blob/236aeaa1744b468249e963b5f4d2bc7f0cbd4faf/docs/superpowers/plans/2026-12-29-renew-outcome.md) · [Delivery plan](../plans/2027-01-01-renewal-outcome.md) · PD-EXPERIENCE-CONTROL

## One press, one conversation

Require a guarded route or negotiated capability that enforces the displayed target. Disable Live requests if that support is missing or unreadable. Never fall back to an endpoint that ignores the guard, even after a refusal. Keep the last request's outcome, eligibility for a new request and any outstanding live check separate.

Use the same status and action in Settings and the session overview. Apply the same eligibility check to the command palette. Keep the selected session's current health and independent restrictions visible. An ongoing renewal blocks another press on every screen, including a second device. It does not identify who requested it.

Before sending, keep one key with the displayed session, term, generation and public `confirmRevision`. Check those values against the current selection. A replaced conversation or changed setting needs a refreshed view and a new operator choice. Never fill in missing values from a later frame, expose process identifiers or include keys in notices. An explicit retry of the same intent must retain its original key and target. Never resubmit on refresh, reconnect, confirmation or a timer.

## What the status and announcement mean

| Evidence for this press | Operator experience |
| --- | --- |
| Accepted and waiting, or taken without a final answer | Show Requested or progress. Keep a second press disabled. |
| Confirmed Shadow recording | Explain that recording the request started no renewal. |
| No readable receipt, lost reply or gateway error | Say “Couldn’t confirm renewal. Checking session status.” If the lookup fails, say the result remains unknown. Keep a second press disabled. |
| Valid recording without a mode | Confirm only the recording. Never predict a restart. |
| Confirmed refusal before acceptance | Show the reason. Distinguish a changed target from unavailable evidence. Refresh a changed choice and point to reconfirmation when offered. |
| Server confirms a failed write left no request and no late delivery can act | Permit a fresh press if otherwise eligible. A missing lookup result alone keeps the press unconfirmed. |
| Ended without renewing | Explain the recorded cause, including cancellation on a setting change or interruption by another start. Offer a fresh press only when all other checks allow it. |
| Renewed | Match the stored request, session and resulting generation. Report verification and current authority separately. |

If the server refuses a new press with `renew-underway`, explain that another renewal is already underway. No new request was recorded. If a previously accepted request ends with that reason, show that it stopped because another renewal was underway. Keep the original receipt in this case. Neither outcome establishes that the other renewal succeeded.

Only a matching response may update the visible result. Leave the current row and announcements alone when a late answer belongs to a previous view or superseded press. Keep the original session's result available on return. Announce each change once. An ended request and a separate active renewal can coexist. A stopped check on a replacement session must never be presented as the outcome of the interrupted request.

Use Fleet's signed-in read path for the original session and request when the current frame cannot establish the outcome. If no request ID arrived, reconcile using the original key. Coalesce concurrent reads. Retry an inconclusive read only on a later frame or reconnect. A missing record, unrelated advance, stale frame, unavailable lookup or changed setting alone cannot prove cancellation, failure or success. Require a definitive answer before permitting a new intent. Discard private request state on sign-out. Never raise authority or clear a safeguard here.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: overlord-recovery
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-renew-intent | An operator sees a conversation and confirmation | Either changes before submission or pickup | No replacement is renewed, the operator sees the reason when confirmed and refresh sends no new request |
| TBD-renew-receipt | A request may have reached the server | Its response is lost, incomplete or late | The row and announcement agree, another press stays blocked while uncertain and the original result can be read without resubmitting |
| TBD-renew-outcome | A renewal was accepted | It ends, another start intervenes or another request appears | Only the matching outcome explains this press, the current session retains its own state and each active renewal prevents a duplicate |
