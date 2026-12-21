```promise-delta
item: none
cause: delivery
summary: Share the shell update reading across Settings visits.

capability: update-status
title: Update status
id prefix: USTAT
workspaces: pwa
purpose: Keep release and halt information consistent across the console.
out of scope:
 - Server update policy, write semantics and rollout authority.
manual: none - Existing controls and recovery steps stay unchanged.
### Requirements to add
- TBD-reading - Share one ordered update reading
  Body: Settings in the console SHALL use the shell update reading and refresh once on entry.
  The shell SHALL finish verification after departure and reject older answers.
  code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsDataProvider`
  Scenario: TBD-shared - Reading once for both views
    - GIVEN the console opens on Settings
    - WHEN a minute passes and the tab returns
    - THEN each event sends one request and both views agree
  Scenario: TBD-return - Refreshing each visit
    - GIVEN the shell has a verified reading
    - WHEN Settings opens, changes sections, closes and reopens
    - THEN each entry refreshes once while preserving the last good reading
  Scenario: TBD-verify - Finishing verification after departure
    - GIVEN an update read is pending
    - WHEN verification starts and Settings closes
    - THEN the shell accepts the newer answer and ignores the late response
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and recovery steps stay unchanged.
```
