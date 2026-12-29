---
format: promise-requirement@0.1.0
id: RNCK-4
capability: renewal-checks
status: live
---
### Requirement: RNCK-4 - Count only a live check as a live one

While renewal is live for a session, the server SHALL report it verified only on a check it passed while renewal was live, SHALL report a session whose stored proof does not say how it was made as not verified, and SHALL never write a proof by turning renewal on; a check passed in a rehearsal SHALL NOT clear a not verified mark that was made while renewal was live, and MAY clear one that was made in a rehearsal.

code: `server/src/continuity/continuityStore.ts#clearShadowWalk`

#### Scenario: OVD-S232 - A session was started and checked during a rehearsal
- WHEN Renewal is turned on for it
- THEN It is not verified until a live check passes

#### Scenario: OVD-S233 - A stored proof does not say how it was made
- WHEN Renewal is live for that session
- THEN The session is not verified
