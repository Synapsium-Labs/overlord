```promise-delta
item: none
cause: delivery
summary: A narrower desktop project sidebar.

capability: slim-sidebar
title: A narrower desktop project sidebar
id prefix: OSSB
workspaces: pwa
purpose: Give the active conversation more space by narrowing the desktop project sidebar by 30% in both skins. Keep the phone drawer unchanged, the hierarchy legible and actions aligned with the indicators they replace.
manual: none - No installation or settings change.
### Requirements to add
- TBD-sidebar - A narrower desktop project sidebar
  Body: The console SHALL reduce the shared desktop sidebar width by 30% while preserving navigation, centred actions and the existing phone layout.
  code: `pwa/src/app.tsx#App`
  Scenario: TBD-width - either skin at desktop width
    - WHEN the operator opens a conversation
    - THEN the sidebar occupies 17.5% of the viewport clamped to 210 through 266 CSS pixels and the detail pane gains the remaining space
  Scenario: TBD-controls - an expanded project with long programme names
    - WHEN the operator hovers and uses the keyboard
    - THEN aligned actions stay accessible inside the sidebar, the label retains its accessible name and the shell has no horizontal overflow
  Scenario: TBD-phone - a 390 pixel phone
    - WHEN the operator opens the fleet
    - THEN the existing single pane fills the available width without a permanent sidebar
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and installation procedures remain available.
```
