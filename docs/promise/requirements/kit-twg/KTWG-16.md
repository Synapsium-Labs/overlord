---
format: promise-requirement@0.1.0
id: KTWG-16
capability: kit-twg
status: live
---
### Requirement: KTWG-16 - Start only what can be measured

The server SHALL start a staging run only on a step-up, with sign-in on, no session on its own host, a site name of the pinned form and a contract record, SHALL give the device address and code in the start's answer alone, and SHALL name the part that is behind; the test box SHALL refuse a start without the terminal module built for its own release.

code: `server/src/kit/twgRoutes.ts#registerKitTwgRoutes`, `agent/src/testboxOp.ts#measureTestbox`

#### Scenario: OVD-S242 - No step-up, sign-in off, sessions on the server's own host, a bad site name, or no contract record
- WHEN Staging is started
- THEN It is refused and the box is not asked

#### Scenario: OVD-S243 - A started run
- WHEN The console reads the start answer, then the state
- THEN The address and code are in the first only, and in no log, feed row or notice

#### Scenario: OVD-S244 - A box whose terminal module is missing, altered or built for another release
- WHEN Staging is started
- THEN It is refused `twg-pty-missing`, and no unit starts

#### Scenario: OVD-S245 - A box or agent without staging, or a box that has staging and has not been applied
- WHEN Staging is started
- THEN It answers `box-unsupported`, `fleet-not-ready` or `twg-box-not-applied`, and nothing is started
