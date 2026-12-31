---
format: promise-requirement@0.1.0
id: RNCK-7
capability: renewal-checks
status: live
---
### Requirement: RNCK-7 - Lose nothing when a session is renewed

A renewal that completes, and one that stops, SHALL leave in place the session's open run and its worker, its notes, its open items and its earlier conversation, which SHALL stay readable, and SHALL deliver each message held for the session once.

code: `server/src/continuity/renewalActs.ts#runRenewalActs`

#### Scenario: OVD-S266 - A session has held messages, an open run, notes and an earlier conversation
- WHEN It is renewed, or its renewal stops
- THEN All of them are still there, and the held messages are delivered once
