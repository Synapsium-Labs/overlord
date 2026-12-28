---
format: promise-requirement@0.1.0
id: OPWS-1
capability: programme-workspace
status: live
---
### Requirement: OPWS-1 - A scannable Programmes workspace

The console SHALL name the programme destination accurately, preserve programme context and actions, keep selected tabs visible, and align compact rows and contextual controls across screen sizes.

code: `pwa/src/ledgers/ProgrammeScreen.tsx#ProgrammeScreen`

#### Scenario: OVD-S45 - Desktop or phone navigation
- WHEN Open Programmes
- THEN The previous landing choice works and project folders still say Projects

#### Scenario: OVD-S46 - A long title with stalled work
- WHEN Open the programme
- THEN The warning, deadline and permitted recovery action remain reachable

#### Scenario: OVD-S47 - A phone opens History directly
- WHEN Counts and fonts settle
- THEN The whole selected tab remains visible without later scroll theft

#### Scenario: OVD-S48 - Active work and a selected programme
- WHEN Change tabs and return by keyboard
- THEN Selection, hierarchy, controls and project identity remain clear

#### Scenario: OVD-S49 - Missing or disconnected readings
- WHEN Open an unassigned programme
- THEN No invented parent, healthy state or newly authorized action appears

#### Scenario: OVD-S50 - Nested projects with counts, actions and other sessions
- WHEN Hover, select, expand and focus sibling rows
- THEN Equal control centre insets, aligned highlights and compact rows preserve touch targets

#### Scenario: OVD-S51 - A programme row with recent activity and a pending request
- WHEN Hover, tab through the actions, then leave
- THEN Time gives way to overview and menu controls while the pending badge stays fixed and time returns on exit
