```promise-delta
item: none
cause: delivery
summary: Offer passkey setup when it is available and explain what to do when it is unavailable.

capability: first-sign-in
### Requirements to add
- TBD-passkey-guidance - Offer passkey setup only when it can start
  Body: Fleet and Security SHALL offer registration only with a current verified session, a supported browser and a positive server readiness check. Fleet SHALL invite only when no keys are enrolled. Security SHALL keep existing methods accessible and explain the next step when registration is unavailable.
  code: `pwa/src/fleet/PasskeyNotice.tsx#passkeyNoticeShows`, `pwa/src/screens/settings/YourSignInCard.tsx#YourSignInCard`
  Scenario: TBD-invite - An operator with a supported browser and a current status
    - WHEN Readiness or the enrolled count changes
    - THEN Fleet invites only on positive readiness and zero keys while Security can offer another key
  Scenario: TBD-guidance - An operator checks Security with setup unavailable
    - WHEN The console address prevents setup, the browser lacks support or the reading is missing
    - THEN The next step replaces registration and existing devices remain manageable
  Scenario: TBD-stale - A newer check or departure overtakes a status read
    - WHEN An older successful reply arrives
    - THEN It cannot restore registration or start a ceremony
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Update the existing passkey and console address guidance in docs/manual/README.md with the implementation.
```
