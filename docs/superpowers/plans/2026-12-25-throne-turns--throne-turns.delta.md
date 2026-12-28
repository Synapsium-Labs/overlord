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
    - THEN replies display safe structured text, previews remove markup before truncation, grouped events retain source and time, one expandable line preserves verified work per turn while answers and warnings remain visible and uncertain turns retain their full text, older activity stays accessible and missing data differs from empty history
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
    - WHEN the operator browses activity and opens the keyboard
    - THEN phones expose both modes directly and a one-tap list, preserve warnings and keep the composer above the keyboard, with a desktop rail, widescreen context and a recovery path to current authority, eligible session renewal and grouped advanced settings
### Requirements to retire
- none

### Docs
- none - Existing installation procedures and authorisation policies remain unchanged.
```
