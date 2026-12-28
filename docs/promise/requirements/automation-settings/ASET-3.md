---
format: promise-requirement@0.1.0
id: ASET-3
capability: automation-settings
status: live
---
### Requirement: ASET-3 - Limit routine reads to Automation

Settings SHALL poll dispatch abandonment, scope sweeping and delegation adoption only on Automation. It SHALL cancel routine reads on departure and refresh once per control on return.

code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsReads`

#### Scenario: OVD-S61 - Keeping the index quiet
- GIVEN the operator opens the Settings index
- WHEN two minutes pass and the tab returns
- THEN shared status stays available without polling those three choices

#### Scenario: OVD-S62 - Stopping routine reads on departure
- GIVEN the three Automation reads are pending
- WHEN the operator returns to the index
- THEN each request is aborted and routine refreshes stop

#### Scenario: OVD-S63 - Refreshing a new visit
- GIVEN earlier requests ignore cancellation
- WHEN Automation reopens before the next timer tick
- THEN each choice refreshes once and late replies cannot replace the display or cache
