# Full-width Throne Room and live fleet review

[Operator issue #5712](https://github.com/Synapsium-Labs/overlord/issues/5712) · [Vision #47](https://github.com/Synapsium-Labs/overlord-vision/pull/47)

## In short

The Throne Room gives the operator a full-width conversation between activity and context. Replace the old escalation-only queue rule. Use the same fleet Waiting snapshot for the report and review, including open items and parked approvals on chat-only servers. Exclude checking items. Keep verified Overlord escalations distinct and available even if fleet reads fail. Label counts by source, explain missing data and never invent recommendations. Let operators ask about an item in context, defer it, resume with the draft intact and reach the existing authorised decision control. Keep private details out of prompts. Navigation and discussion never execute actions. Keep confirmation, freshness checks and audit rules.

Match the operator’s Timeline and Waiting on you renders. Use compact tabs with icons, dated activity, a consistent speaker and composer, and a right column that follows the decision. Group repetitive notices while retaining access to individual records. Keep reports and safety controls reachable, preserve both skins and check phones, desktop and 2560 CSS pixels with long titles, populated reports, missing data and degraded chat. Do not add polling or change server capabilities.

## Promise delta

```promise-delta
item: none
cause: delivery
summary: Throne Room conversations and guided decisions.

capability: throne-modes
### Requirements to add
- none
### Requirements to modify
- OTRM-1 - Throne Room conversations and guided decisions
  Body: The console SHALL pair recorded activity with Overlord chat and open fleet items, parked approvals and verified escalations with guided operator decisions, preserving context and requiring explicit confirmation before applying actions.
  code: `pwa/src/overlord/OverlordPlace.tsx#OverlordPlace`
  Scenario: OVD-S155 - an operator with drafts in both conversations
    - WHEN the operator moves between Timeline and Waiting on you
    - THEN the rail and conversation switch together and restore drafts and reading positions without sending
  Scenario: OVD-S156 - recorded activity and conversation history
    - WHEN the operator inspects evidence and returns to live
    - THEN events preserve source and time, older activity is available on demand and unavailable data is distinguished from an empty history
  Scenario: OVD-S157 - a mixture of waiting items and open Overlord escalations
    - WHEN the operator opens Waiting on you
    - THEN the fleet count agrees with the report even without escalation capability, only verified open escalations count as Overlord flags and each source retains its decision path
  Scenario: OVD-S158 - a selected escalation
    - WHEN the operator asks for help or previews a decision
    - THEN context and evidence stay attached to the request and neither free text nor a preview executes a decision
  Scenario: OVD-S159 - a preview bound to a request and revision
    - WHEN the operator confirms and the request is checked again
    - THEN only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof
  Scenario: OVD-S160 - either skin on phone, desktop or widescreen
    - WHEN the operator opens Activity and uses keyboard or touch
    - THEN the phone drawer or desktop rail keeps both modes reachable with the workspace filling widescreen, context beside chat and the composer visible without changing Fleet elsewhere
### Requirements to retire
- none

### Docs
- none - Existing installation procedures and authorisation policies remain unchanged.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| OVD-S155 | an operator with drafts in both conversations | the operator moves between Timeline and Waiting on you | the rail and conversation switch together and restore drafts and reading positions without sending |
| OVD-S156 | recorded activity and conversation history | the operator inspects evidence and returns to live | events preserve source and time, older activity is available on demand and unavailable data is distinguished from an empty history |
| OVD-S157 | a mixture of waiting items and open Overlord escalations | the operator opens Waiting on you | the fleet count agrees with the report even without escalation capability, only verified open escalations count as Overlord flags and each source retains its decision path |
| OVD-S158 | a selected escalation | the operator asks for help or previews a decision | context and evidence stay attached to the request and neither free text nor a preview executes a decision |
| OVD-S159 | a preview bound to a request and revision | the operator confirms and the request is checked again | only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof |
| OVD-S160 | either skin on phone, desktop or widescreen | the operator opens Activity and uses keyboard or touch | the phone drawer or desktop rail keeps both modes reachable with the workspace filling widescreen, context beside chat and the composer visible without changing Fleet elsewhere |

## Where things stand

### Agreed

Update OTRM-1 in place. Existing scenario identities cover the changed queue and screen sizes. A request, item and approval can share an integer ID and must retain distinct drafts. No tool input or secrets in generated questions.

### Waiting on you

No decision pending.

### Later

The server advise capability and changing the desktop update mechanism are separate.
