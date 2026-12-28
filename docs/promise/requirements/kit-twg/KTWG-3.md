---
format: promise-requirement@0.1.0
id: KTWG-3
capability: kit-twg
status: live
---
### Requirement: KTWG-3 - Check each live call when it runs

After the launch, kit and role checks, the gateway SHALL refuse a live call while sessions run on the server's own host, and while no passed staging record stands for the current manifest id and run digest, and SHALL NOT refuse a call because the host is unmeasured.

code: `server/src/kit/gatewayVerdict.ts#gatewayVerdict`, `server/src/kit/twgArm.ts#twgStagingPassed`

#### Scenario: OVD-S180 - A Live row
- WHEN Sessions come to run on the server's host, then the host is unmeasured
- THEN The call refuses `twg-sessions-here`, then no call is refused for it

#### Scenario: OVD-S181 - A Live row and a pass for another manifest id or run digest
- WHEN A session calls
- THEN It refuses `twg-staging-unpassed` and nothing runs
