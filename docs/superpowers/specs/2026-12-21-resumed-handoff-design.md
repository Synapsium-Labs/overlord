# Keep summary guidance when an interrupted turn resumes

**Spec** · 2026-12-21 · [Overlord #5390](https://github.com/Synapsium-Labs/overlord/issues/5390) · [Vision #17](https://github.com/Synapsium-Labs/overlord-vision/pull/17)

## In short

Recognise the client's automatic summary after an interrupted text turn, including the observed tool catalogue update. Keep the interrupted request intact.

## 1. Context

At 07:10 UTC a monitored lane completed compaction after a quota interruption. Two requests missed guidance on layout. The summary had 64,834 characters. We observed aggregate counters only. The live message sequence is unknown.

In isolated loopback runs Claude Code 2.1.348 and 2.1.353 received a synthetic quota error and resumed with a smaller window. Both placed the pending request and a separate 5,519-character summary template in one user message. Both missed guidance. Adding Glob and Grep also put a system notice after that message, reproducing the layout rejection. The same template appeared in all four runs.

## 2. Behaviour

Keep the existing client identity, compaction, output and tool-choice checks. Add a narrow path for exactly two user text blocks after an assistant text reply. Require nonempty pending text without a summary marker and an exact match to the complete observed template in the second block. Accept either no trailer or one final system message with the observed tool update notice and well-formed, distinct tool additions. No arbitrary system prose, other roles, results, pending calls or extra blocks qualify for this path.

Append guidance once to the translated summary request. Preserve the existing translation of all other content, order and accounting. Fail closed if the corresponding translated text cannot be identified unambiguously. Preserve the ordinary and matched tool-result paths. Do not record requests, change model or account selection, or initiate extra calls.

## 3. Decisions

| Decision | Reason |
| --- | --- |
| Pin the full synthetic template by digest | Searching later blocks for a marker would accept quoted instructions. Template changes must be reviewed. A digest recognises content and does not authenticate its author. |
| Match the notice structurally and by fixed text | The tool catalogue can change at resume. Only the reproduced trailer may follow the request. |
| Measure recovery independently | Guidance delivery alone cannot establish output quality or the cause of a particular fleet miss. |

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: session-continuity
```

## 5. Testing and proof

Use synthetic fixtures for positive and near-match cases. Verify the actual template separately with both client versions on loopback, without committing client text. Check guidance placement and preserved pending text in both catalogue states. Compare counters, summary size, duration and resumed work on natural traffic.

## Where things stand

### Agreed

The confirmed plan in #5390 covers recognition and retention across current clients.

### Waiting on you

No new operator decision is required for this client variation.

### Later

Investigate any remaining misses independently. Account routing and live pilot traffic remain outside this repair.
