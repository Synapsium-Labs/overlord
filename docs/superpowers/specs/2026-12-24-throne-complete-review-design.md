# Complete fleet review in the Throne Room

[Operator issue #5740](https://github.com/Synapsium-Labs/overlord/issues/5740) · [Vision #49](https://github.com/Synapsium-Labs/overlord-vision/pull/49)

## In short

A bell showing 48 requests should lead to 48 reviewable entries when the fleet data is complete. Use the same open items, parked permissions, session questions, account limits and review caps as the fleet Waiting screen. Use existing subscriptions and shared selectors. Keep verified Overlord escalations separate with their own count. Show partial coverage during a disconnect or when a source is unavailable. Never turn missing data into an all-clear.

## One decision at a time

Show the programme, reason and next action where known. For a session question, open the exact session. For an account limit or review cap, use the existing control for the affected session or run. Keep the operator's draft attached to the source and current request. If a question changes or disappears during review, retire the stale action and prevent the draft from moving to a different question. Keep private answers, credentials, terminal content and tool arguments out of discussion prompts.

## What the operator can do

Distinguish asking for advice in chat from executing a decision. Explain any effective authority limit and point to the appropriate settings or recovery surface. Leave delegation, permission changes, renewal and clearing safety holds to the existing authorised flows. Opening a conversation, following a link or moving to the next entry never submits an answer.

## Verification

Exercise the 47 plus one case, all five categories, overlapping IDs, delayed data, disappearing questions, chat-only and degraded sessions, and keyboard and touch navigation. Check both skins on phone, desktop and widescreen, including a long programme title and a narrow drawer. Verify action targets with fixtures and read-only live inspection.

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
| OVD-S156 | recorded activity and conversation history | the operator inspects evidence and returns to live | events preserve source and time, older activity is available on demand and unavailable data is distinguished from an empty history |
| OVD-S157 | all five fleet waiting categories and verified Overlord escalations | the operator opens Waiting on you | the fleet count matches the bell and report on complete data, missing sources are identified, verified flags stay separate and each row opens its own authorised control |
| OVD-S158 | a selected decision with a current source identity | the operator asks for help or previews a decision | private payloads stay out of prompts, changed questions cannot inherit drafts, effective authority is explained and neither free text nor a preview executes a decision |
| OVD-S159 | a preview bound to a request and revision | the operator confirms and the request is checked again | only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof |
| OVD-S160 | either skin on phone, desktop or widescreen | the operator opens Activity and uses keyboard or touch | the phone drawer or desktop rail keeps both modes reachable with the workspace filling widescreen, context beside chat and the composer visible without changing Fleet elsewhere |

## Where things stand

### Agreed

Update OTRM-1 in place. Extend the existing queue and decision scenarios. Use the shared fleet store and selectors without additional polling. Preserve verified escalation handling if the fleet read fails. Distinguish a degraded generation from an operator-clearable warning.

### Waiting on you

No pending console decision.

### Later

Fleet Overlord owns renewal, launch recovery and the Advise and Full capabilities. Do not change those controls or authority.
