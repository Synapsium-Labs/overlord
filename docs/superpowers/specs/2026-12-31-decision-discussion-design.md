# Keep a question with its decision in Waiting on you

[Issue #5819](https://github.com/Synapsium-Labs/overlord/issues/5819) · [Delivery plan](../plans/2026-12-31-decision-discussion.md) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · PD-EXPERIENCE-DECIDE

## The operator's question

An operator starts a private question about permission 2. A late response adds flagged request 4 at the top of the list. Today the focused composer can switch to request 4 with privacy off. The first decision shown must stay selected as firmly as one the operator clicked. A refresh can change the list without changing where the question goes.

Lead with the selected decision and its owner. Keep evidence expandable. Keep the reading position, focus, draft and Off the record choice together for that source, identity and revision during the visit, including across Timeline and back. Use the existing category-specific keys in `fleetReview.ts`. Never match by position, title or bare number. If the selected row closes, changes revision or loses its evidence, pause the discussion in place. Explain why and offer Retry or an explicit choice of another decision. Retain the original draft in memory. Only the same verified selection may resume it. An explicit switch opens the other decision's own draft and privacy choice.

## What is available to review

Keep the fleet total consistent with notifications and the report. Label Overlord flags separately. Show the review position and total from the distinct selectable decisions across applicable sources. Collapse duplicates only on proven common identity. Never sum the two totals or infer a match between different categories from a shared number.

While reading, show progress. When a source fails, name it in the review itself, mark retained data as out of date and keep independently verified rows reachable. Leave the combined total unknown until complete. Show zero and an empty review only when every applicable source has confirmed it, including permissions, live sessions, runs and supported flagged requests. A skipped refresh supplies no evidence. Keep Retry beside the discussion even with the phone drawer closed. Retry rechecks unavailable data once, coalesces repeated taps and ignores superseded responses. It sends no message or decision.

## Sending and following a question

At Ask, recheck the displayed decision and revision, the destination session and term, availability and the privacy choice. Pause if the selection is stale or the Overlord is unavailable. Keep the existing limited advice context. Never include hidden payloads, credentials or saved answers. Advice cannot submit a decision. Existing authorised controls retain their own preview, checks and confirmation.

Track each attempt under its originating discussion and send key. Keep pending, refusal, uncertain delivery and privacy warnings there, including when another question succeeds or Timeline is open. Clear only the corresponding submitted draft on a confirmed recording. A late receipt cannot erase subsequent edits. Reconcile the recorded message by ID once in the original context. For two intended sends of identical text use distinct keys.

Show a separate sending status for the question on the next render after Ask. Update that same row on receipt, without waiting for a history read. Retain its privacy indicator. Until authorised message content arrives, use a short status and keep unconfirmed text out of the transcript. When the message arrives, replace the status in place with the permitted wording and its progress. The same rule applies when history wins the race with the receipt. Never attach a pending row to a different question by text, time or position.

Show each question once with its last confirmed progress in plain text. A receipt proves recording. Use the existing message evidence to distinguish a queued notification, delivery to the pane and pickup. Preserve gaps and disclose missing evidence. Repeated or older events cannot regress confirmed delivery. Neither pickup nor settlement proves an answer. A legacy `inReplyTo` can be inferred from timing. Keep unverified replies in Timeline under existing privacy rules and explain in the review why an answer cannot be confirmed.

On a lost response, explain that recording is uncertain. Offer an explicit retry only with the original question, privacy, key, session and term still valid. Otherwise explain the duplication risk before an explicit new send. Never resend on refresh, reconnect, remount or navigation. Keep private drafts out of browser storage. This slice uses existing reads and adds no polling.

## Preserving access to replies

For a reply with only a legacy link, provide a direct way from the review to read it in Timeline without implying that it answers this question. Preserve the draft and selection on return. Keep the reply visible exactly once in Timeline, with the original privacy treatment and warnings. Do not reveal a private message through a public preview, a label or a navigation target. If the destination is unknown, open Timeline without selecting a guessed reply.

Keep #5819 open. Coordinate delivery with the verified reply work so operators who can already read replies inline retain that ability for verified answers. Hold any change that would remove all inline answers from an existing deployment until the replacement attribution path is available. The selection, privacy and delivery fixes can ship independently.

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
| TBD-decision-selection | A focused private draft on the first displayed or explicitly selected decision | A new flag arrives, rows reorder or the operator returns from Timeline | The same decision, position, focus and privacy remain and Ask sends the intended context and privacy exactly once |
| TBD-decision-revision | A draft on a verified revision | The decision disappears, changes or becomes unverifiable | Sending pauses, the original draft stays separate and only the same verified revision restores it |
| TBD-decision-availability | Fleet and flagged requests arrive independently | A read stalls, fails or returns late and the operator retries repeatedly | Verified choices remain accessible, stale data is identified, one retry runs without writes and only complete data gives a distinct total or zero |
| TBD-decision-delivery | Two questions have separate recording receipts | Duplicate, delayed or incomplete delivery evidence and a timing-linked reply arrive | Each question appears once with its own proven progress, no answer is inferred and the decision stays open |
| TBD-decision-retry | A private send on A loses its response and a send on B succeeds | The operator returns to A or the destination changes | Feedback remains scoped, a valid explicit retry reuses the exact original binding and loss of that binding never silently creates another message |

## Separate follow-up

Durable decision identity, attribution after remount, server-verified reply links for one or several questions and automatic reveal of a verified answer need a separate specification. Agree that contract with Fleet before changing storage. Keep existing privacy, erasure and retention rules. Fleet owns decision reconciliation and server checks in #5982 and #5987 under #2520. This work changes no authority, renewal, server records or decision routing.
