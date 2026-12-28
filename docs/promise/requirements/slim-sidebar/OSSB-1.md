---
format: promise-requirement@0.1.0
id: OSSB-1
capability: slim-sidebar
status: live
---
### Requirement: OSSB-1 - A narrower desktop project sidebar

The console SHALL reduce the shared desktop sidebar width by 30% while preserving navigation, centred actions and the existing phone layout.

code: `pwa/src/app.tsx#App`

#### Scenario: OVD-S98 - either skin at desktop width
- WHEN the operator opens a conversation
- THEN the sidebar occupies 17.5% of the viewport clamped to 210 through 266 CSS pixels and the detail pane gains the remaining space

#### Scenario: OVD-S99 - an expanded project with long programme names
- WHEN the operator hovers and uses the keyboard
- THEN aligned actions stay accessible inside the sidebar, the label retains its accessible name and the shell has no horizontal overflow

#### Scenario: OVD-S100 - a 390 pixel phone
- WHEN the operator opens the fleet
- THEN the existing single pane fills the available width without a permanent sidebar
