# Concise GPT handoffs and replay evidence

**Spec** · 2026-12-20 · [Overlord #5390](https://github.com/Synapsium-Labs/overlord/issues/5390) · [Vision #17](https://github.com/Synapsium-Labs/overlord-vision/pull/17)

## In short

Help long sessions retain the information needed to resume. Let operators tell repeated losses of old reasoning from new losses without recording conversation content. Preserve model selection and user instructions.

## 1. Context

On December 20 the two direct lanes had the same model catalogue. Their active histories differed. One Sol session saw 110 prefix removals across five requests without a probe. The other lane ran Astra. Its 21 retained summaries had a median length of 64,687 characters including client framing. All 20 guided responses exceeded 28,000 emitted characters. One request did not match guidance. These measurements cannot identify its exact prompt or imply 110 distinct lost steps.

## 2. Behaviour

For an otherwise eligible Claude Code compaction, recognise the precise standalone no-tools line and summary contract even when separated across adjacent text blocks in the final user message. Preserve original blocks and count one added instruction. Reject quoted, mixed-media, tool-forced and structured lookalikes. Give files and user requests explicit space budgets within the soft total, prioritising corrections, current evidence, exact constraints and the next safe action. Keep required verbatim content and allow overruns. Do not truncate, retry for length or add background calls.

When the optional prefix probe observes repeated reported removals without a known origin, separate first observations from repeats of the same scoped item. Losing the original fingerprint after restart or eviction is not evidence of an instruction change. Keep known-origin counters, request counts, compaction grouping and unknown classification intact. Bound memory and retain no raw identifiers or content. Do not change wire inputs based on missing evidence. Only change replay itself after a reproducible mismatch identifies a safe correction.

## 3. Decisions

| Choice | Reason |
| --- | --- |
| Compare a narrow adjacent text variant | A marker inside ordinary content is insufficient. Existing safeguards must still hold. |
| Retain the soft target | Some handoffs need exact task details that exceed it. |
| Observe before changing replay | The same removal can recur on every tool call. Restoring incompatible reasoning can corrupt a later answer. |

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: session-continuity
```

## 5. Testing and proof

Use synthetic request translation and in-memory probe fixtures. Verify unchanged request content, compatible replay, duplicate observations, bounded eviction and isolation by model and cache key. Keep the client and server suites green. On the fleet compare aggregate counts, retained sizes, resumption and latency with pre-release evidence. Record no sample when idle. Use no production prompts as fixtures.

## Where things stand

### Agreed

The operator confirmed PD-EXPERIENCE-QUIET and approved both slices on December 20. GitHub tracks #5390.

### Waiting on you

No operator decision is outstanding.

### Later

Use the new evidence to assess any replay correction. A changed model assignment or recording policy is outside this delivery.

