```promise-delta
item: none
cause: delivery
summary: Ignore superseded Automation replies across visits and preserve fresh reads.

capability: automation-settings
title: Automation settings
id prefix: ASET
workspaces: pwa
purpose: Keep confirmed Automation choices accurate across Settings visits.
out of scope:
 - Server write serialization, authorization and polling cadence.
manual: none - Existing controls and confirmation prompts stay unchanged.
### Requirements to add
- TBD-save-order - Preserve the latest Automation save attempt for each setting
  Body: Each Automation control SHALL ignore replies to superseded saves across visits.
  It SHALL allow a fresh status read to reconcile the latest attempt.
  code: `pwa/src/fleet/useSaveOrder.ts#useSaveOrder`
  Scenario: TBD-save-return - Preserving a newer confirmation
    - GIVEN a pending save across a visit to the Settings index
    - WHEN the second save succeeds and the first success arrives last
    - THEN the second confirmation stays selected and a new visit retains its cached reading
  Scenario: TBD-save-read - Preserving a fresh read
    - GIVEN a status read started after a newer save succeeded
    - WHEN the older save succeeds before the read finishes
    - THEN the read stays live and its result can change the selection
  Scenario: TBD-save-failure - Ignoring an earlier failure
    - GIVEN the second save succeeded
    - WHEN the earlier save fails
    - THEN the selection stays confirmed without a refresh
  Scenario: TBD-save-uncertain - Reconciling an uncertain save
    - GIVEN the newer save triggered a status read after an uncertain outcome
    - WHEN the earlier save succeeds before that read returns
    - THEN the read remains active and determines the displayed choice
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and operating instructions are unchanged.
```
