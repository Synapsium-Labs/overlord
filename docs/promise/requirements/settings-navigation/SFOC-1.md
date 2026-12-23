---
format: promise-requirement@0.1.0
id: SFOC-1
capability: settings-navigation
status: live
---
### Requirement: SFOC-1 - Keep the Settings focus target in view

Settings SHALL reveal the focused section heading on entry and the matching row label on in-app return. It SHALL leave visible targets in place and respect subsequent manual scrolling.

code: `pwa/src/screens/settings/SettingsFrame.tsx#SettingsScreen`

#### Scenario: OVD-S40 - Entering a section by keyboard
- GIVEN the operator has tabbed to Debug near the end of the index
- WHEN the operator presses Enter
- THEN the focused heading is visible and unobstructed

#### Scenario: OVD-S41 - Returning to the index from a direct link
- GIVEN the operator opened Debug directly
- WHEN the operator activates Back to Settings
- THEN the matching row has focus and its label is visible and unobstructed
