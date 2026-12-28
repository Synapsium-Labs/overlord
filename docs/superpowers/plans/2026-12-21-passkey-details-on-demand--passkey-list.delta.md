```promise-delta
item: none
cause: delivery
summary: Read individual passkeys only during an eligible Security visit.

capability: settings-sign-in
title: Sign-in information in Settings
id prefix: SSIGN
workspaces: pwa
purpose: Keep shared sign-in status visible and load passkey details only when needed.
out of scope:
 - Authentication policy, registration, revocation authority and server behavior.
manual: none - Existing Security controls and confirmation steps stay unchanged.
### Requirements to add
- TBD-details - Limit passkey details to Security
  Body: Settings SHALL keep sign-in status and the enrolled count available across sections.
  It SHALL request individual entries only on Security after an eligible status check and reject replies from a previous visit.
  code: `pwa/src/screens/settings/SettingsDataProvider.tsx#SettingsReads`
  Scenario: TBD-count - Reading the count without the list
    - GIVEN sign-in status reports an enrolled count
    - WHEN the operator opens the index and other non-Security sections
    - THEN the count remains available without a request for individual entries
  Scenario: TBD-entry - Reading entries on each eligible visit
    - GIVEN sign-in status permits reading the list
    - WHEN Security opens from another section and reopens after a successful visit
    - THEN each entry reads the list once and displays the answer
  Scenario: TBD-depart - Rejecting a reply from an earlier visit
    - GIVEN a list read is pending
    - WHEN Security closes and reopens before that reply arrives
    - THEN the first request is aborted and its late reply leaves the new reading and cache intact
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing Security controls and confirmation steps stay unchanged.
```
