---
format: promise-requirement@0.1.0
id: FSIGN-2
capability: first-sign-in
status: live
---
### Requirement: FSIGN-2 - Offer passkey setup only when it can start

Fleet and Security SHALL offer registration only with a current verified session, a supported browser and a positive server readiness check. Fleet SHALL invite only when no keys are enrolled. Security SHALL keep existing methods accessible and explain the next step when registration is unavailable.

code: `pwa/src/fleet/PasskeyNotice.tsx#passkeyNoticeShows`, `pwa/src/screens/settings/YourSignInCard.tsx#YourSignInCard`

#### Scenario: OVD-S260 - An operator with a supported browser and a current status
- WHEN Readiness or the enrolled count changes
- THEN Fleet invites only on positive readiness and zero keys while Security can offer another key

#### Scenario: OVD-S261 - An operator checks Security with setup unavailable
- WHEN The console address prevents setup, the browser lacks support or the reading is missing
- THEN The next step replaces registration and existing devices remain manageable

#### Scenario: OVD-S262 - A newer check or departure overtakes a status read
- WHEN An older successful reply arrives
- THEN It cannot restore registration or start a ceremony
