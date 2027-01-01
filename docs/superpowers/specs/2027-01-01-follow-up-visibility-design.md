# Show stalled requests in Waiting on you

[Issue #3784](https://github.com/Synapsium-Labs/overlord/issues/3784) · [Delivery plan](../plans/2027-01-01-follow-up-visibility.md) · [Vision #57](https://github.com/Synapsium-Labs/overlord-vision/pull/57) · PD-EXPERIENCE-DECIDE

## Find the request again

After a restart the operator sees a request that never reached an owner and another that was assigned but has no recorded acknowledgement. Both still need attention. Keep them in the Throne Room review and its Waiting on you list, even when the Overlord is limited to chat. Give each a short subject from existing masked data, an accessible state label and the last confirmed owner and change time, if available. When a subject is missing, use the request number. Keep private chat, evidence payloads and skipped inputs out of previews.

| Current server evidence | Presentation | Available actions |
| --- | --- | --- |
| Open request with a verified, unanswered Overlord escalation on this revision | Flagged by the Overlord | Keep the existing controls subject to all existing checks |
| Open request held for follow-up by the server | Follow-up with the confirmed reason, if known | Read only in this review |
| Answer recorded in the current episode with routing outstanding | Answer recorded, awaiting routing | Keep the outcome visible without offering the same answer twice |
| Confirmed open request needing attention with absent, inconsistent or unrecognised evidence | Needs attention with a short explanation of what is unknown | Read only in this review |

Show an existing authorised detail link when available and allow a read refresh. Never infer a hold from a missing owner, an old timestamp, matching prose or absence of a reply. An answer to an earlier episode must never suppress a new escalation. Require evidence bound to the displayed request and current revision. When competing evidence conflicts, withhold actions until reconciled. An older server can still supply a verified escalation. It cannot establish a specific hold or recorded answer without evidence.

## Preserve the question

Keep one review entry per request. Retire closed, withdrawn and taken-over entries and leave existing history accessible. Derive the position from the complete reviewable list. Count only verified flags as flags. Preserve the independent fleet count. Never merge records from different sources on their number alone.

Keep the discussion, focus, scroll position and any private draft with their original source, identity and revision as in #5819. When a revision changes or evidence becomes stale, suspend the old controls. Never move a draft to the next row. On read failure identify stale rows, keep unrelated verified sources usable and leave unknown totals unresolved. Reject late results after navigation, a change of designation or a newer read. Discard data when access is lost. Opening, refreshing or restoring a review sends no message and changes no request.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: throne-modes
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-follow-up-source | A server hold, an unanswered escalation and an unrelated fleet item with the same number | The operator opens review after a restart | Each appears once in its own source, only the escalation counts as a flag and only its existing request controls are available |
| TBD-follow-up-unknown | A current open request requiring attention without trustworthy attribution | A legacy or incomplete read arrives | The request remains discoverable without a guessed reason, a new action or unmasked evidence |
| TBD-follow-up-answer | A current verified flag | One answer succeeds but the request still needs attention, followed by reload and a new escalation | The request stays visible immediately without manual refresh or a second answer action, incomplete evidence shows Needs attention, reload restores the verified outcome and the new episode is reviewable |
| TBD-follow-up-change | A selected request with a private draft | The request closes, is taken over or changes revision while an earlier read returns late | The old controls cannot act, the draft stays with its question and no stale result restores a retired row |
| TBD-follow-up-unavailable | A cached review and a current independent source | A read fails, access changes and the operator returns | Stale data cannot establish an empty queue, access loss clears protected content and a fresh read restores only current authorised rows |

## Boundary

This is the console portion only. Fleet owns server records, routing and delivery in #6020. Keep #3784 open for the remaining server work. Neither a read nor a new label confers authority.
