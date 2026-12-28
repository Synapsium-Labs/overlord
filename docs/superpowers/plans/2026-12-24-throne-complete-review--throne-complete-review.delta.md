```promise-delta
item: none
cause: delivery
summary: Throne Room conversations and guided decisions.

capability: throne-modes
### Requirements to add
- none
### Requirements to modify
- OTRM-1 - Throne Room conversations and guided decisions
  Body: The console SHALL pair recorded activity with Overlord chat and open fleet items, parked approvals, session questions, usage limits, review caps and separately verified escalations with guided operator decisions, preserving context and requiring explicit confirmation before applying actions.
  code: `pwa/src/overlord/OverlordPlace.tsx#OverlordPlace`
  Scenario: OVD-S155 - an operator with drafts in both conversations
    - WHEN the operator moves between Timeline and Waiting on you
    - THEN the rail and conversation switch together and restore drafts and reading positions without sending
  Scenario: OVD-S156 - recorded activity and conversation history
    - WHEN the operator inspects evidence and returns to live
    - THEN events preserve source and time, older activity is available on demand and unavailable data is distinguished from an empty history
  Scenario: OVD-S157 - all five fleet waiting categories and verified Overlord escalations
    - WHEN the operator opens Waiting on you
    - THEN the fleet count matches the bell and report on complete data, missing sources are identified, verified flags stay separate and each row opens its own authorised control
  Scenario: OVD-S158 - a selected decision with a current source identity
    - WHEN the operator asks for help or previews a decision
    - THEN private payloads stay out of prompts, changed questions cannot inherit drafts, effective authority is explained and neither free text nor a preview executes a decision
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
