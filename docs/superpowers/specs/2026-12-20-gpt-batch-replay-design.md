# Preserve rejection evidence across a reasoning batch

**Spec** · 2026-12-20 · [Overlord #5390](https://github.com/Synapsium-Labs/overlord/issues/5390) · [Vision #17](https://github.com/Synapsium-Labs/overlord-vision/pull/17)

## In short

Apply CTX-4 to every explicitly rejected item in the same original request. Keep all visible history and compatible reasoning.

## 1. Context

After the fleet update GPT reported 131 removals across three responses, including 44 first observations and 87 repeats with unknown origins. A synthetic sequence of 44 rejected items sent 44, 44, 43, 43 and 42 items. Skipping the first changed the prefix used to look up the second. The experiment reproduces the count pattern without identifying the contents of any live request.

## 2. Behaviour

Use the unchanged incoming prefix to look up prior rejection evidence for the whole batch. Track the actual sent prefix separately when attributing new provider decisions. Two explicit rejections under the same prefix are required for each omission. An accepted item clears its rejection count for that prefix. Preserve the existing bounds, ambiguity checks, account, session, model, tool, compaction and input isolation. Never use missing origin telemetry as rejection evidence.

## 3. Decisions

Keep both ordered digests transient and retain only bounded opaque evidence. A later request with a genuine edit before an item must remain eligible for replay. Preserve visible messages, tool results and their order. Leave model selection, recording and session settings unchanged.

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: session-continuity
```

## 5. Testing and proof

Reproduce the batch and verify zero rejections sent on the third identical request when all 44 items have twice been rejected. Check mixed batches, intervening edits, changed settings and new evidence after partial omission. Compare the deployed counters by response and cause using natural traffic only.

## Where things stand

### Agreed

The approved replay slice covers reproducible mismatches and aggregate diagnostics.

### Waiting on you

No additional model or data access is requested.

### Later

Measure residual losses with and without compaction. A lower count alone cannot establish answer quality.
