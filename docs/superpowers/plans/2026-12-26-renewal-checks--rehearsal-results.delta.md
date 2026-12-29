```promise-delta
item: none
cause: delivery
summary: A check made in a rehearsal never counts as a live one, and a renewal that stops before the restart leaves the session as it was.

capability: renewal-checks
### Requirements to add
- TBD-live-proof-only - Count only a live check as a live one
  Body: While renewal is live for a session, the server SHALL report it verified only on a check it passed while renewal was live, SHALL report a session whose stored proof does not say how it was made as not verified, and SHALL never write a proof by turning renewal on; a check passed in a rehearsal SHALL NOT clear a not verified mark that was made while renewal was live, and MAY clear one that was made in a rehearsal.
  code: `server/src/continuity/continuityStore.ts#clearShadowWalk`
  Scenario: TBD-rehearsal-not-live - A session was started and checked during a rehearsal
    - WHEN Renewal is turned on for it
    - THEN It is not verified until a live check passes
  Scenario: TBD-unknown-proof - A stored proof does not say how it was made
    - WHEN Renewal is live for that session
    - THEN The session is not verified
- TBD-stopped-changes-nothing - Leave a session as it was when its renewal stops early
  Body: A renewal that stops before the restart SHALL return the session to what it was, verified, not verified or failed, SHALL record no failure, and SHALL leave the Overlord owing no live check for that renewal, with two exceptions: a renewal turned off while its restart call was claimed and not yet answered SHALL leave the Overlord's check owed, and a lasting refusal SHALL be Failed, as today. A check owed before the renewal SHALL stay owed, and so SHALL one opened because the old conversation may have ended.
  code: `server/src/continuity/generationMachine.ts#generationStep`
  Scenario: TBD-stopped-before-restart - A session that was never verified is being renewed
    - WHEN The renewal stops before the restart
    - THEN The session is as it was, and no failure is recorded
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Turning renewal on stays the existing act of the operator, after release.
```
