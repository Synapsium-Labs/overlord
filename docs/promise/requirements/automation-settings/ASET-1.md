---
format: promise-requirement@0.1.0
id: ASET-1
capability: automation-settings
status: live
---
### Requirement: ASET-1 - Preserve the latest Automation save attempt for each setting

Each Automation control SHALL ignore replies to superseded saves across visits. It SHALL allow a fresh status read to reconcile the latest attempt.

code: `pwa/src/fleet/useSaveOrder.ts#useSaveOrder`

#### Scenario: OVD-S30 - Preserving a newer confirmation
- GIVEN a pending save across a visit to the Settings index
- WHEN the second save succeeds and the first success arrives last
- THEN the second confirmation stays selected and a new visit retains its cached reading

#### Scenario: OVD-S31 - Preserving a fresh read
- GIVEN a status read started after a newer save succeeded
- WHEN the older save succeeds before the read finishes
- THEN the read stays live and its result can change the selection

#### Scenario: OVD-S32 - Ignoring an earlier failure
- GIVEN the second save succeeded
- WHEN the earlier save fails
- THEN the selection stays confirmed without a refresh

#### Scenario: OVD-S33 - Reconciling an uncertain save
- GIVEN the newer save triggered a status read after an uncertain outcome
- WHEN the earlier save succeeds before that read returns
- THEN the read remains active and determines the displayed choice
