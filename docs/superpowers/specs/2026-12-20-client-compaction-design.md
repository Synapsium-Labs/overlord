# Recognise automatic handoffs after tool calls

**Spec** · 2026-12-20 · [Overlord #5390](https://github.com/Synapsium-Labs/overlord/issues/5390) · [Vision #17](https://github.com/Synapsium-Labs/overlord-vision/pull/17)

## In short

Restore guidance in the automatic tool-loop path while keeping instructions inside results inert. This is a regression repair within the approved concise handoff work under PD-EXPERIENCE-QUIET.

## 1. Context

The December 20 offline experiment ran Claude Code 2.1.348 against a loopback synthetic upstream. With one or three Read calls, Claude Code placed their results before the final text prompt in a single user message during automatic compaction. The pre-change bridge recognised that request. The stricter guard in #5411 rejected it. The live fleet also recorded a miss after parallel tool use. We did not record its request and cannot attribute every historical miss to this shape.

## 2. Behaviour

A final text-only summary instruction may follow a complete batch of tool results matching the immediately preceding assistant calls. Require unique, matching identifiers independent of completion order. Keep content, order, error signalling and accounting. Never search tool output for instructions. Reject unmatched, interleaved or ambiguous batches. Retain all existing client identity, prompt, output and tool-choice checks.

Break down missed guidance into a small fixed set of reasons so that another miss can be investigated without recording the conversation. Count once per client request. Preserve the existing aggregate. Do not add background requests or change model selection.

## 3. Decisions

| Decision | Reason |
| --- | --- |
| Check the preceding assistant call IDs | An unrelated result followed by a quoted prompt is insufficient evidence. |
| Keep the summary block separate | Result text can be arbitrary and must never supply the marker. |
| Validate against the real client with a simulated provider | This proves request recognition without spending live quota. Model quality still needs real outcomes. |

## 4. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: session-continuity
```

## 5. Testing and proof

Cover a matched batch, reordered results, unpaired results, duplicate keys, text before results, embedded markers and aggregate-only miss reporting. Compare the normal, single and parallel paths through the client. Check the regression against #5407 and rerun the full bridge suite.

## Where things stand

### Agreed

The operator approved supported client variations and aggregate-only diagnostics in #5390.

### Waiting on you

No further operator decision is needed for this repair.

### Later

Watch the next live compaction for elapsed time, retained context and recovery. Count unmatched reasons separately.

