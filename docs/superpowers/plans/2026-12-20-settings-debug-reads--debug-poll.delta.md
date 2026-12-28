```promise-delta
item: none
cause: delivery
summary: Limit Settings testbox reads to Debug and preserve shared safety status.

capability: settings-diagnostics
title: Settings diagnostics
id prefix: SDIAG
workspaces: pwa
purpose: Read diagnostic status when the operator visits the relevant Settings page.
out of scope:
 - Server polling, configuration writes and fleet safety decisions.
manual: none - This changes background reads without adding a user action.
### Requirements to add
- TBD-debug-poll - Limit testbox polling to Settings Debug
  Body: Settings SHALL request testbox status only while Debug is open.
  It SHALL retain shared safety status and ignore results from a departed visit.
  code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsDataProvider`
  Scenario: TBD-other-settings - Visiting Appearance
    - GIVEN an empty cache and the Settings index
    - WHEN the operator opens Appearance for sixty seconds and restores visibility
    - THEN Settings makes no testbox request
  Scenario: TBD-debug-entry - Opening Debug
    - GIVEN a visible console with immediate successful reads
    - WHEN the operator opens Debug and stays for thirty seconds
    - THEN Settings reads testbox status on entry and once at thirty seconds
  Scenario: TBD-debug-exit - Leaving Debug
    - GIVEN a pending testbox read on Debug
    - WHEN the operator returns to the index and waits sixty seconds
    - THEN the pending read is cancelled and no new testbox read starts
  Scenario: TBD-debug-return - Returning to Debug
    - GIVEN an earlier Debug read that ignored cancellation
    - WHEN a new visit receives a newer answer before the old read completes
    - THEN the newer answer remains displayed and cached
  Scenario: TBD-collector-alert - Preserving safety status
    - GIVEN the collector reports a safety stop and cleanup is not paused
    - WHEN the operator opens the Settings index
    - THEN the collector warning remains visible without a testbox read
  Scenario: TBD-debug-reload - A write settles after navigation
    - GIVEN a confirmed testbox result and a pending change on Debug
    - WHEN the change requests a refresh on Appearance and the operator returns to Debug with the same Settings provider
    - THEN the refresh evicts the cached result without reading on Appearance and the card does not present the invalidated result as current while the new read is pending or after it fails
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing controls and operating instructions are unchanged.
```
