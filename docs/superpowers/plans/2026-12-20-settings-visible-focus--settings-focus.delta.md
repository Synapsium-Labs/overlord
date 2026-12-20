```promise-delta
item: none
cause: delivery
summary: Keep Settings focus visible on section entry and in-app return.

capability: settings-navigation
title: Settings navigation
id prefix: SFOC
workspaces: pwa
purpose: Keep the active Settings destination visible when moving between sections and the index.
out of scope:
 - Routing changes, capability policy and status requests.
manual: none - Existing navigation controls and destinations stay unchanged.
### Requirements to add
- TBD-visible - Keep the Settings focus target in view
  Body: Settings SHALL reveal the focused section heading on entry and the matching row label on in-app return.
  It SHALL leave visible targets in place and respect subsequent manual scrolling.
  code: `pwa/src/screens/settings/SettingsFrame.tsx#SettingsScreen`
  Scenario: TBD-entry - Entering a section by keyboard
    - GIVEN the operator has tabbed to Debug near the end of the index
    - WHEN the operator presses Enter
    - THEN the focused heading is visible and unobstructed
  Scenario: TBD-return - Returning to the index from a direct link
    - GIVEN the operator opened Debug directly
    - WHEN the operator activates Back to Settings
    - THEN the matching row has focus and its label is visible and unobstructed
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Navigation destinations and operating instructions are unchanged.
```
