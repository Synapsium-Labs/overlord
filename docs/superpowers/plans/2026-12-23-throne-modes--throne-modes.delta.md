```promise-delta
item: none
cause: delivery
summary: Throne Room conversations and guided decisions.

capability: throne-modes
title: Throne Room conversations and guided decisions
id prefix: OTRM
workspaces: pwa, server
purpose: Connect recorded Overlord work and confirmed operator decisions to one conversation workspace.
manual: none - No installation or configuration change.
### Requirements to add
- TBD-modes - Throne Room conversations and guided decisions
  Body: The console SHALL pair recorded activity with Overlord chat and verified escalations with guided operator decisions, preserving context and requiring explicit confirmation before applying actions.
  code: `pwa/src/overlord/OverlordPlace.tsx#OverlordPlace`
  Scenario: TBD-switch - an operator with drafts in both conversations
    - WHEN the operator moves between Timeline and Waiting on you
    - THEN the rail and conversation switch together and restore drafts and reading positions without sending
  Scenario: TBD-activity - recorded activity and conversation history
    - WHEN the operator inspects evidence and returns to live
    - THEN events preserve source and time, older activity is available on demand and unavailable data is distinguished from an empty history
  Scenario: TBD-queue - a mixture of waiting items and open Overlord escalations
    - WHEN the operator opens Waiting on you
    - THEN only verified open escalations are counted and the operator can defer, resume and reach the complete Waiting view
  Scenario: TBD-review - a selected escalation
    - WHEN the operator asks for help or previews a decision
    - THEN context and evidence stay attached to the request and neither free text nor a preview executes a decision
  Scenario: TBD-confirm - a preview bound to a request and revision
    - WHEN the operator confirms and the request is checked again
    - THEN only a current authorised action can apply and changed, failed or accepted requests never claim completion without proof
  Scenario: TBD-fit - either skin on phone, desktop or widescreen
    - WHEN the operator opens Activity and uses keyboard or touch
    - THEN the phone drawer or desktop rail keeps both modes reachable without covering the composer or changing Fleet elsewhere
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing installation procedures and authorisation policies remain unchanged.
```
