---
format: promise-requirement@0.1.0
id: SSIGN-1
capability: settings-sign-in
status: live
---
### Requirement: SSIGN-1 - Limit passkey details to Security

Settings SHALL keep sign-in status and the enrolled count available across sections. It SHALL request individual entries only on Security after an eligible status check and reject replies from a previous visit.

code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsReads`

#### Scenario: OVD-S64 - Reading the count without the list
- GIVEN sign-in status reports an enrolled count
- WHEN the operator opens the index and other non-Security sections
- THEN the count remains available without a request for individual entries

#### Scenario: OVD-S65 - Reading entries on each eligible visit
- GIVEN sign-in status permits reading the list
- WHEN Security opens from another section and reopens after a successful visit
- THEN each entry reads the list once and displays the answer

#### Scenario: OVD-S66 - Rejecting a reply from an earlier visit
- GIVEN a list read is pending
- WHEN Security closes and reopens before that reply arrives
- THEN the first request is aborted and its late reply leaves the new reading and cache intact
