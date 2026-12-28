---
format: promise-requirement@0.1.0
id: OSLG-1
capability: sidebar-legibility
status: live
---
### Requirement: OSLG-1 - More room for project names

The console SHALL provide legible project names and thin scrolling without widening the desktop sidebar or shrinking phone controls.

code: `pwa/src/ledgers/ProjectTreePanel.tsx#ProjectTreePanel`

#### Scenario: OVD-S128 - a desktop with many projects
- WHEN the operator scrolls
- THEN the desktop tree scrolls with a thin scrollbar and no extra reserved gutter

#### Scenario: OVD-S129 - a programme with a long name
- WHEN the operator reads the sidebar with a mouse
- THEN compact text starts within 44 CSS pixels of the pane edge while controls and project hierarchy remain legible

#### Scenario: OVD-S130 - a phone
- WHEN the operator opens projects
- THEN the existing mobile typography and touch controls remain in place
