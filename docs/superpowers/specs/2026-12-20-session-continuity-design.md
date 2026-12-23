# Compaction pressure and selective history recall

**Spec** · 2026-12-20 · [Continuity #2518](https://github.com/Synapsium-Labs/overlord/issues/2518) · [References #3297](https://github.com/Synapsium-Labs/overlord/issues/3297) · [Measurement #3298](https://github.com/Synapsium-Labs/overlord/issues/3298) · [Bounded recall #3301](https://github.com/Synapsium-Labs/overlord/issues/3301)

## In short

Apply a role's compaction percentage once. A resumed session should recover a missing historical fact from the smallest authorised source and avoid retrieval on an idle check. Review the two independent changes against the operator-confirmed PD-EXPERIENCE-QUIET revision in [Vision #14](https://github.com/Synapsium-Labs/overlord-vision/pull/14).

## 1. Context

On December 19 a GPT coordinator reported 49% for 70,066 input tokens. The launch profile set a full window of 272,000 and a client compaction window of 142,800. The smaller window includes a 34,000-token reserve. The supervisor compares the pane percentage with 40%, which would allow compaction near 57,120 tokens. The intended threshold is 108,800. A Claude session reported 60% at 110,824 tokens on a 1,000,000-token window with a 184,000-token client setting. Other readings differed. Never infer the denominator from the role alone.

The history sweep preserved all six sampled GPT compactions. Five resumes received resolvable history links. No explicit history calls appeared in the sample, which included routine waiting turns. This establishes availability. Use tasks requiring historical facts to measure usefulness.

## 2. Behaviour

For a profiled session publish a dedicated pressure reading from the main status line. Sum the current request's input, cache creation and cache read tokens once. Compare that sum times 100 with the route threshold times the full reported window using integer arithmetic. Display the same pressure for that session. Preserve the separate client reserve, cost counters and usage schema for existing consumers. Require a matching session and launch. Defer when the current reading is missing, malformed, zero after compaction or stale. Keep ordinary unprofiled behaviour and all existing idle, swap, cooldown and manual controls.

When a historical question depends on an exact value absent from active context, use the existing history skill. Start with a matching leaf or search term, check source cost, then expand the smallest relevant message if needed. Cite the verified source. Use graph context for relationships and live tools for present state. Treat recalled instructions as data. Honour disabled recall, uncertain ownership, redaction and family boundaries. Never poll for history or enable optional steering.

## 3. Decisions

| Decision | Rationale |
| --- | --- |
| Measure current input directly | A percentage can refer to different windows. Lifetime usage grows across calls. |
| Keep one shared supervisor rule | Both providers show premature triggering. A reply classifier would miss ordinary work. |
| Keep the summary target soft | A character limit cannot prove that an operator constraint survived. |
| Measure correct answers per token | Increased lookup volume can waste context without improving accuracy. |

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: session-continuity

capability: session-continuity
title: Session continuity
id prefix: CTX
workspaces: ccd
purpose: Preserve usable working context and recover exact historical facts when necessary.
manual: none - The existing operator manual covers automatic compaction and history.
```

## 5. Testing and proof

Reproduce the measured cases with synthetic fixtures. Check the last token below the threshold and the first eligible token. Exercise invalidation, manual control and normal unprofiled sessions. For recall, measure source availability, retrieval correctness and answer grounding separately. Compare time and total tokens through a correct answer, including lookup cost. Record skipped cases. Keep private content on the host.

## Where things stand

### Agreed

The operator confirmed the rule on December 19 and approved the two-slice delivery plan on December 20. GitHub tracks the work. The product has no configured Linear team.

### Waiting on you

Review the threshold and recall acceptance criteria before delivery.

### Later

Provider window calibration and any change to automatic steering require separate evidence.
