# Readable Throne Room and guided recovery

[Reply formatting #5794](https://github.com/Synapsium-Labs/overlord/issues/5794) · [Recovery #5795](https://github.com/Synapsium-Labs/overlord/issues/5795) · [Vision #51](https://github.com/Synapsium-Labs/overlord-vision/pull/51)

## In short

Both skins render untrusted Overlord answers in Timeline, expanded evidence and decision review with semantic emphasis, lists, headings, code, quotes and tables. Preserve privacy, receipts, handling and copy. Suppress raw HTML, unsolicited image requests and actionable instructions. Render only verified reference states. Keep existing bounded parsing and a readable fallback. Use a compact activity rail with aligned times, clean previews and one disclosure for related work. Never guess where commentary ends in a single stored answer. Keep warnings and decisions visible.

Lead Overlord Settings with current effective authority, the cause and next step. Link directly from degraded status. Reuse the verified session and existing renewal eligibility, pending and result controls. Distinguish requests from success, shadow mode, holds and unavailable data. Keep rebind and clearing safeguards separate. Group configuration and records on demand without losing edits, warnings or required confirmations. Do not change authority, server writes, scheduling, telemetry or polling.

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
| OVD-S156 | recorded activity and conversation history | the operator inspects evidence and returns to live | replies display safe structured text, previews remove markup before truncation, grouped events retain source and time, older activity stays accessible and missing data differs from empty history |
| OVD-S157 | all five fleet waiting categories and verified Overlord escalations | the operator opens Waiting on you | the fleet count matches the bell and report on complete data, missing sources are identified, verified flags stay separate and each row opens its own authorised control |
| OVD-S158 | a selected decision with a current source identity | the operator asks for help or previews a decision | private payloads stay out of prompts, changed questions cannot inherit drafts, effective authority is explained and neither free text nor a preview executes a decision |
| OVD-S159 | a preview bound to a request and revision | the operator confirms and the request is checked again | only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof |
| OVD-S160 | either skin on phone, desktop or widescreen | the operator browses activity and opens the keyboard | phones expose both modes directly and a one-tap list, preserve warnings and keep the composer above the keyboard, with a desktop rail, widescreen context and a recovery path to current authority, eligible session renewal and grouped advanced settings |

## Verification

Use synthetic conversations including malformed text, repeated updates, private rows and long tokens. Inspect phone, desktop and widescreen in both skins. Show rendered screens before merging product changes. Fleet owns renewal freshness and the recovery engine.
