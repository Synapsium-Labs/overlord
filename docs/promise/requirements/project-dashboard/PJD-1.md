---
format: promise-requirement@0.1.0
id: PJD-1
capability: project-dashboard
status: live
---
### Requirement: PJD-1 - Follow work within the selected project

The dashboard SHALL scope activity to project membership, expose the leading blocker and programme progress, distinguish unavailable readings, and offer direct conversation access only for a confirmed current lead.

code: `pwa/src/ledgers/ProjectScreen.tsx#ProjectScreen`

#### Scenario: OVD-S14 - Summarise only member programmes
- WHEN projects share a repository and each has open work
- THEN the overview counts only its own programmes, open runs and requests

#### Scenario: OVD-S15 - Review a blocking item
- WHEN a blocking item arrives twice alongside another project's decision
- THEN the project shows a single lead action to the original item without answering it

#### Scenario: OVD-S16 - Resume a confirmed lead
- WHEN a live lead is replaced or the leadership reading becomes inconclusive
- THEN the shortcut follows only confirmed live ownership and programme access remains available

#### Scenario: OVD-S17 - Measure wave outcomes
- WHEN a programme has completed, working and failed waves and another has no measured waves
- THEN the overview labels the completed proportion and omits empty meters

#### Scenario: OVD-S18 - Distinguish missing input from zero
- WHEN a reading is missing or the fleet reconnects
- THEN the overview withholds unconfirmed totals and restores measured zero after recovery

#### Scenario: OVD-S19 - Inspect repository usage
- WHEN a project has tracked repositories and programme usage or only an older repository list
- THEN the operator can inspect the sources together in project details outside programme navigation

#### Scenario: OVD-S20 - Read a long programme title
- WHEN the operator opens the dashboard with long names at desk and phone widths
- THEN the programme link and details control fit the page and remain usable by keyboard
