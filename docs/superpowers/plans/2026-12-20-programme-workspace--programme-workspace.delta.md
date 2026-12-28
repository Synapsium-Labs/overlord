```promise-delta
item: none
cause: delivery
summary: Resume programme work and reach priority actions on phone and desktop.

capability: programme-workspace
title: A scannable Programmes workspace
id prefix: OPWS
workspaces: pwa
purpose: Resume programme work and reach priority actions on phone and desktop.
manual: none - No new installation steps or external configuration.
### Requirements to add
- TBD-experience - A scannable Programmes workspace
  Body: The console SHALL name the programme destination accurately, preserve programme context and actions, keep selected tabs visible, and align compact rows and contextual controls across screen sizes.
  code: `pwa/src/ledgers/ProgrammeScreen.tsx#ProgrammeScreen`
  Scenario: TBD-destination - Desktop or phone navigation
    - WHEN Open Programmes
    - THEN The previous landing choice works and project folders still say Projects
  Scenario: TBD-priority - A long title with stalled work
    - WHEN Open the programme
    - THEN The warning, deadline and permitted recovery action remain reachable
  Scenario: TBD-tabs - A phone opens History directly
    - WHEN Counts and fonts settle
    - THEN The whole selected tab remains visible without later scroll theft
  Scenario: TBD-context - Active work and a selected programme
    - WHEN Change tabs and return by keyboard
    - THEN Selection, hierarchy, controls and project identity remain clear
  Scenario: TBD-uncertain - Missing or disconnected readings
    - WHEN Open an unassigned programme
    - THEN No invented parent, healthy state or newly authorized action appears
  Scenario: TBD-spacing - Nested projects with counts, actions and other sessions
    - WHEN Hover, select, expand and focus sibling rows
    - THEN Equal control centre insets, aligned highlights and compact rows preserve touch targets
  Scenario: TBD-actions - A programme row with recent activity and a pending request
    - WHEN Hover, tab through the actions, then leave
    - THEN Time gives way to overview and menu controls while the pending badge stays fixed and time returns on exit
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
