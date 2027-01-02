# Preserve the current Overlord handover through renewal

[Issue #5670](https://github.com/Synapsium-Labs/overlord/issues/5670) · [Vision #58](https://github.com/Synapsium-Labs/overlord-vision/pull/58) · [Plan](../plans/2027-01-01-current-handover.md)

## The conversation leaving the note

When an automatic renewal reaches the point where the designated Overlord can leave a note, give that conversation a short instruction to use its existing handover action. The ordinary inbox stays closed during renewal. Only the server's own request for that checkpoint may produce this instruction. Use fixed wording and a server-issued request reference. Include no operator text, mail body or verification answers.

The instruction and the handover tool together must describe an input the server accepts. Identify the request reference, the thread list and its fields, cautions, tone and optional resumption text. Leave attribution to the existing client. A successful send alone is insufficient evidence of a saved note. An incompatible client and server must refuse the handover without retrying it in an older format.

Create a durable, unique request reference when entering the checkpoint. Keep it with the designated conversation, designation term, generation and checkpoint until the attempt ends. It conveys no authority. The same generation can enter a second checkpoint after a temporary refusal. Never identify the request by generation, subject or arrival time alone.

Keep the request pending from checkpoint entry, before the first registry lookup. If that lookup fails or times out before anything was queued, a later pass can still deliver the original request. Discard late lookup results. Require a fresh check of the same request, designation, conversation and safe input conditions before delivery or retry. Never redirect a request to a replacement conversation. A changed or unmeasured target, a draft, or an expired request prevents the send.

Recheck the request at enqueue and when the sender takes its turn. Before typing or submitting, including a second Enter, require that the same checkpoint, designation term, conversation and uninterrupted Live consent for that session still apply. Stop at the original deadline. Switching renewal off and on cannot revive a cancelled instruction. Preserve the person's draft and never mark a stopped instruction as delivered.

An outstanding older delivery cannot cover, suppress or replace a new request. Recover outstanding delivery state after restart. If delivery is uncertain, reconcile it without inserting another prompt on the strength of a missing receipt. Keep the original checkpoint deadline even when the first lookup fails.

## The conversation receiving the note

Carry the reference from the instruction through the existing handover client and route. Never look up the newest reference on behalf of an old submission. Retain all current caller and note validations. Compare the reference and designation with the open request in the same transaction that saves the note. Refuse mismatches and missing evidence without consuming a current request. An exact retry for the same active request returns the original result as a duplicate. A subsequent different note cannot replace it.

Only a note matching the open request can end the wait before the deadline. Recheck its identity when sealing and when reading the replacement card. A failed write must never expose a previous attempt's note, including after a hard renewal. Distinguish a verified absence from an unreadable record. The replacement reads that same note through its existing card. Distinguish a notification, a saved note, a sealed note and evidence of resumption. Acknowledgement alone establishes none of the latter three. Preserve the existing deadline and record a missing note as missing. Never backfill a missing note from another renewal.

Hard renewal skips asking for a note. A replacement after a hard renewal must never inherit a note from the last automatic checkpoint, even if recording the absence failed. If the record cannot be read or its identity cannot be verified, report that the handover is unavailable.

Preserve coordinator and ordinary mail behaviour, the closed inbox, all restart safeguards and existing checks before authority returns. Do not enable Live, change authority or trigger a real restart. Do not add a second copy of note content or record prompt text.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: renewal-checks
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-handover-receive | A designated Overlord with a current checkpoint and a closed inbox | Its handover request is due | The intended conversation receives the fixed action and reference when safe, without disturbing a draft or opening the inbox |
| TBD-handover-current | A refusal followed by another checkpoint on the same generation | An earlier delivery remains outstanding or an earlier note arrives first | Only the current request can provide the note, including across a service restart |
| TBD-handover-resume | A valid current note or an acknowledgement alone | The renewal seals and a replacement reads its card | The replacement receives only the matching note or a clear distinction between absence and unavailable evidence, and its resumed work is verified separately |
