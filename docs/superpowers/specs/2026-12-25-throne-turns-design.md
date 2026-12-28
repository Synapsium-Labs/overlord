# Verified work in Overlord replies

[Issue #5810](https://github.com/Synapsium-Labs/overlord/issues/5810) · [Vision #52](https://github.com/Synapsium-Labs/overlord-vision/pull/52)

## In short

Give each verified working turn one expandable line in Timeline and decision review. Keep answers, warnings, pending questions, interruptions and privacy indicators visible. Keep full historical replies when the source cannot establish a safe boundary. Never classify text using phrases, blank lines, formatting or the last paragraph.

## Evidence and fallback

Reuse the existing turn and session identities. For a complete turn, the hook may send bounded optional offsets into the same text and a count of observed tool calls. Require explicit evidence of work and a completed answer. Keep all text blocks in the final assistant message together. Reject ambiguous boundaries, missing identifiers, partial tool chains, mixed generations and interrupted turns. Never label a tool call successful based on its presence. Never store raw tool inputs, output, hidden reasoning or an additional copy of the answer.

The server validates both shape and bounds. Never split Unicode characters. Apply existing masking to the entire reply before persistence. Discard offsets if masking changes the text, identity is uncertain or either end cuts the reply. Keep idempotent replay, off-record treatment and receipt links intact. Older reports must continue to work. On unsupported clients or servers retain full text. Missing or invalid optional evidence never removes an otherwise valid answer.

## Presentation

Render the summary as a keyboard-operable disclosure. Keep its accessible state, scroll position and the draft stable as evidence arrives. Live updates use verified events already available to the console. Stop proves completion only. Do not create timers or new polling. Reconcile by generation and turn identity across reconnects. In the absence of live evidence wait for the recorded reply. Never collapse potential warnings or requests without an explicit safe classification. Preserve full copy and review actions. No changes to renewal, authority or decision writers.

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
| OVD-S155 | an operator with drafts in both conversations | the operator moves between Timeline and Waiting on you | the rail and conversation switch together and restore drafts and reading positions without sending |
| OVD-S156 | recorded activity and conversation history | the operator inspects evidence and returns to live | replies display safe structured text, previews remove markup before truncation, grouped events retain source and time, one expandable line preserves verified work per turn while answers and warnings remain visible and uncertain turns retain their full text, older activity stays accessible and missing data differs from empty history |
| OVD-S157 | all five fleet waiting categories and verified Overlord escalations | the operator opens Waiting on you | the fleet count matches the bell and report on complete data, missing sources are identified, verified flags stay separate and each row opens its own authorised control |
| OVD-S158 | a selected decision with a current source identity | the operator asks for help or previews a decision | private payloads stay out of prompts, changed questions cannot inherit drafts, effective authority is explained and neither free text nor a preview executes a decision |
| OVD-S159 | a preview bound to a request and revision | the operator confirms and the request is checked again | only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof |
| OVD-S160 | either skin on phone, desktop or widescreen | the operator browses activity and opens the keyboard | phones expose both modes directly and a one-tap list, preserve warnings and keep the composer above the keyboard, with a desktop rail, widescreen context and a recovery path to current authority, eligible session renewal and grouped advanced settings |

## Verification

Exercise masking across boundaries, retries, duplicate and out-of-order reports, old spool bodies, cuts, multiple text blocks, failed calls and interruptions. Verify live and historical reconciliation in both skins on short phones, desktop and widescreen. Use synthetic transcripts only. Present browser renders before merging implementation.
