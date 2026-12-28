---
format: promise-requirement@0.1.0
id: USTAT-1
capability: update-status
status: live
---
### Requirement: USTAT-1 - Share one ordered update reading

Settings in the console SHALL use the shell update reading and refresh once on entry. The shell SHALL finish verification after departure and reject older answers.

code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsDataProvider`

#### Scenario: OVD-S58 - Reading once for both views
- GIVEN the console opens on Settings
- WHEN a minute passes and the tab returns
- THEN each event sends one request and both views agree

#### Scenario: OVD-S59 - Refreshing each visit
- GIVEN the shell has a verified reading
- WHEN Settings opens, changes sections, closes and reopens
- THEN each entry refreshes once while preserving the last good reading

#### Scenario: OVD-S60 - Finishing verification after departure
- GIVEN an update read is pending
- WHEN verification starts and Settings closes
- THEN the shell accepts the newer answer and ignores the late response
