---
format: promise-requirement@0.1.0
id: RNCK-5
capability: renewal-checks
status: live
---
### Requirement: RNCK-5 - Leave a session as it was when its renewal stops early

A renewal that stops before the restart SHALL return the session to what it was, verified, not verified or failed, SHALL record no failure, and SHALL leave the Overlord owing no live check for that renewal, with two exceptions: a renewal turned off while its restart call was claimed and not yet answered SHALL leave the Overlord's check owed, and a lasting refusal SHALL be Failed, as today. A check owed before the renewal SHALL stay owed, and so SHALL one opened because the old conversation may have ended.

code: `server/src/continuity/generationMachine.ts#generationStep`

#### Scenario: OVD-S234 - A session that was never verified is being renewed
- WHEN The renewal stops before the restart
- THEN The session is as it was, and no failure is recorded
