---
format: promise-requirement@0.1.0
id: SDIAG-1
capability: settings-diagnostics
status: live
---
### Requirement: SDIAG-1 - Limit testbox polling to Settings Debug

Settings SHALL request testbox status only while Debug is open. It SHALL retain shared safety status and ignore results from a departed visit.

code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsDataProvider`

#### Scenario: OVD-S21 - Visiting Appearance
- GIVEN an empty cache and the Settings index
- WHEN the operator opens Appearance for sixty seconds and restores visibility
- THEN Settings makes no testbox request

#### Scenario: OVD-S22 - Opening Debug
- GIVEN a visible console with immediate successful reads
- WHEN the operator opens Debug and stays for thirty seconds
- THEN Settings reads testbox status on entry and once at thirty seconds

#### Scenario: OVD-S23 - Leaving Debug
- GIVEN a pending testbox read on Debug
- WHEN the operator returns to the index and waits sixty seconds
- THEN the pending read is cancelled and no new testbox read starts

#### Scenario: OVD-S24 - Returning to Debug
- GIVEN an earlier Debug read that ignored cancellation
- WHEN a new visit receives a newer answer before the old read completes
- THEN the newer answer remains displayed and cached

#### Scenario: OVD-S25 - Preserving safety status
- GIVEN the collector reports a safety stop and cleanup is not paused
- WHEN the operator opens the Settings index
- THEN the collector warning remains visible without a testbox read

#### Scenario: OVD-S26 - A write settles after navigation
- GIVEN a confirmed testbox result and a pending change on Debug
- WHEN the change requests a refresh on Appearance and the operator returns to Debug with the same Settings provider
- THEN the refresh evicts the cached result without reading on Appearance and the card does not present the invalidated result as current while the new read is pending or after it fails
