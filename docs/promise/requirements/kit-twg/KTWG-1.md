---
format: promise-requirement@0.1.0
id: KTWG-1
capability: kit-twg
status: live
---
### Requirement: KTWG-1 - Place only the pinned release

The server SHALL place the Atlassian CLI only through a door that asks for a recent sign-in, only from the pinned address and only when the bytes match the pinned SHA-256, SHALL otherwise place nothing and name the reason, and SHALL check the file again before the first run after a placement.

code: `server/src/kit/twgBinary.ts#placeTwgBinary`, `server/src/kit/twgRoutes.ts#registerKitTwgRoutes`, `server/src/kit/twgRunner.ts#makeTwgRunner`

#### Scenario: OVD-S176 - The pinned address serves other bytes, redirects to another origin, or serves the pinned bytes
- WHEN The operator places the binary with a step-up
- THEN Only the pinned bytes are placed; otherwise nothing is, and the reason is named

#### Scenario: OVD-S177 - A binary check is under way
- WHEN A placement finishes before that check does
- THEN The next run checks the file again, and the older answer is never used
