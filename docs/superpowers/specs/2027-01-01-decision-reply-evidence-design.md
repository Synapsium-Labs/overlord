# Return to the answer under the decision that prompted it

[Issue #5819](https://github.com/Synapsium-Labs/overlord/issues/5819) · [Delivery plan](../plans/2027-01-01-decision-reply-evidence.md) · [Vision #56](https://github.com/Synapsium-Labs/overlord-vision/pull/56) · PD-EXPERIENCE-DECIDE

## Operator experience

A reviewer asks two questions about a blocked session. They close the phone and return after a reply to the first question. Waiting on you shows that question and its reply together. The second question keeps its own last confirmed delivery status. The decision remains open. An answer here is advice. Only the existing decision control can act on the operator's choice.

Preserve each question and the relationship to its answer across reconnects, page boundaries and a fresh visit. Use the existing private conversation readers and refresh events. Keep the selected item, draft, privacy setting, position and keyboard focus stable. If an answer arrives while the operator is reading earlier messages, announce it once and offer a keyboard-accessible jump to that answer. When the operator was already at the end, reveal the start of a long answer without stealing focus. Never jump to its last line. Respect reduced motion. Show one copy of a reply that covers several questions, with accessible references back to each. Render through the existing conversation formatter.

When there is no verified match, keep the answer available to its authorised readers in Timeline. If the available evidence is incomplete, explain that the link could not be verified and offer Timeline without claiming an answer arrived. Distinguish a partial history from a discussion with no questions. Keep a queued, delivered or picked-up question distinct from one with a verified reply. Never use a receipt, dispatch, pickup or settlement to close a decision.

## Record the question

On an explicit advice send, the server validates the signed-in operator, the designated session and term, and the decision against its authoritative source. Use a typed source, a stable identity within that source and a server-confirmed revision. The server reads the source itself. Initially only a flagged request or an open Fleet item with an explicit, reliable source revision can qualify. Parked approvals, session questions, usage limits, review caps and items without revisions stay unlinked. Neither the time an item was raised nor a review row key can substitute for a revision. A client key, list position, title, timestamp alone or matching number across sources cannot establish this identity. If the source lacks a reliable occurrence or revision, keep the draft, explain what is unavailable and offer an explicit move to ordinary chat. Never silently downgrade the send.

Recheck ownership, revision, eligibility and destination in the serialised send path before writing. Return distinct refusals for a changed or closed decision and an unreadable source. Keep the draft in both cases. A failed read must never assert closure. Keep the existing authority and privacy checks. In the private message transaction, associate the validated identity with the newly issued question ID, current session and term. A failed association leaves no orphaned message, receipt or queued delivery. A replay can acknowledge only the exact original operation under the existing access checks. Bind the key to the operator, session, term, source kind, stable ID, revision, content and privacy. Compare them all before acknowledging a retry. Refuse conflicting reuse without altering the original or revealing it. Never convert a replay of a plain message into linked advice.

Accept the question separately from the source selector. The server builds the advice context from the verified source under the existing disclosure limits. Keep secret, value and operator-only items restricted to a safe reference. Never forward form contents, hidden fields, stored answers or tool arguments. Keep an explicit boundary for the operator's question in the existing masked private record. Display only that question as the operator's words, including any paragraph breaks. Never split on a blank line or guess from a prefix. Withhold the inline projection when the boundary cannot be verified.

Use a distinct versioned advice route with a tagged operation key outside the ordinary prompt key alphabet. Accept neither key shape on the other path. No top-level plain prompt fallback, automatic retry through the old route or success on a generic response. Require a typed receipt with the question ID and confirmed identity. A downgrade after capability discovery must produce no ordinary prompt, delivery or decision action. Keep the operator's draft on uncertainty.

Reserve each advice key across destinations in the existing private database, subject to retention. Never reuse keys for new sends or automatically offer a retry when the session, term or receipt evidence changed. Match the complete masked content in the existing private record. Refuse oversized advice before insertion. When masking changes text, preserve masking and suppress automatic replay acknowledgement if original equality cannot be established. Explain uncertain recording without another send. Never save unmasked content or a second text digest to resolve the ambiguity. Keep advice separate from ordinary chat settlement commands.

## Verify each reply

Use explicit question identifiers from a complete, verified turn. Check the original session and term on every private question against both its delivery and the originating turn. Verify the decision revision separately. Treat identifiers inferred solely from message content, the last item on screen, proximity, or the legacy pickup window as unknown. The legacy privacy calculation still applies in full, including cut and carried evidence. Preserve a more restrictive privacy result on every reader.

A nudge line in a transcript supplies a candidate only. Require a server-verifiable association of the originating delivery with the actual turn independent of free text and valid at the original session and term. A copied nudge, a matching pickup time or the current identity attached to a delayed Stop report cannot supply that proof. Require the association for ordinary tool-free answers too. If the installed hook and server lack that evidence, keep the capability off until a reviewed source exists.

In the same private transaction as the reply, record every distinct verified question ID and an explicit indicator of whether the set is complete. Incomplete sets never establish attribution. Old replies have unknown completeness and stay in Timeline. A complete turn naming multiple questions for the same decision revision can link each one. Withhold inline attribution for a mixed decision, mixed term, missing or unreadable identifier, incomplete evidence or a conflict. Do not guess a subset or choose just the newest. Preserve the ordinary private reply even when attribution is unavailable. Duplicate reports and reconnects cannot attach another link, rewrite provenance or send another message.

Before showing a link, check access to the decision and both conversation records. For a shared answer, require every originally linked question to remain readable. Losing one endpoint withholds the whole inline answer. Never reduce a set after losing a record to present a formerly mixed or incomplete answer as verified. Match the exact recorded revision. When a decision changes, never copy its earlier advice to the new revision. On a later session or term, retain historical evidence only under its original identity and existing read permissions. Keep it separate from pending work for the new destination.

## Compatibility and privacy

Use a capability check before offering linked advice. Older clients keep their existing chat behaviour. An older server must not silently accept a linked send as ordinary chat. Preserve the existing Timeline and privacy semantics of `inReplyTo`. Never backfill direct links from it. Store only IDs, version information and the minimum provenance needed in the private store. No extra message text, transcript material, hidden decision payloads or public activity records. Preserve existing retention, access and off-the-record rules. This work introduces no deletion operation or retention change. Never reconstruct a missing endpoint from another index, browser storage or an event replay.

Use bounded reads for the selected revision, including authorised earlier pages. Neither a partial page nor a stale fetch can erase later evidence. Reuse the existing refresh cycle and coalesce concurrent reads. Navigation, reconnection and paging perform no sends, no decision actions and no new periodic requests. Keep Fleet's routing and resolution records under their existing owners.

## Promise change

```promise-delta
item: none
cause: delivery
per-slice
capabilities: throne-modes
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-advice-origin | A current request and an identically numbered item from another source | A verified question records or the source changes while waiting to write | Only the current exact selection records once, with its metadata in the private transaction |
| TBD-advice-replay | An uncertain send result | The same key returns with original or changed scope, body or privacy | Only a proven exact repeat returns the permitted original receipt, while conflicts add and disclose nothing |
| TBD-advice-links | Two questions for one revision and one for another | Complete, partial, mixed, duplicate and timing-only replies arrive | Only the complete verified set links once, with no authority or privacy change |
| TBD-advice-retention | Older private rows, restricted access and a linked reply | Upgrade, rollback, a missing row or a lost read occurs | Legacy links stay unknown, missing evidence stays unlinked and ordinary chat retains its protections |
| TBD-advice-return | Two pending questions, a late first answer and paged history | The operator reloads, reconnects or returns from Timeline | The first answer appears once, the second stays pending, the decision stays open and nothing resends |
| TBD-advice-focus | The operator is above the last entry on a short phone or desktop | A reply arrives and the operator chooses whether to jump | One announcement and a reachable jump preserve the reading position, focus and draft until chosen |
