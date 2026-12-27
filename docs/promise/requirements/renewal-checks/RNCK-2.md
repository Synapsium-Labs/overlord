---
format: promise-requirement@0.1.0
id: RNCK-2
capability: renewal-checks
status: live
---
### Requirement: RNCK-2 - Report an unmeasured check as not measured

A start check with nothing fair to ask, or with an answer that cannot be judged, SHALL be recorded as not measured with its reason and SHALL return the session to work as not verified, with no failure item and no safeguard, SHALL never erase an earlier fair failure, and only a later fair check that passes SHALL verify the session.

code: `server/src/continuity/generationsLane.ts#generationsPass`

#### Scenario: OVD-S219 - A renewed session's card holds nothing that can be asked fairly
- WHEN Its start check runs
- THEN The result is not measured with its reason, the session returns to work as not verified, and no failure or safeguard is raised

#### Scenario: OVD-S220 - A session answered a fair question and the answer cannot be judged
- WHEN The round is graded
- THEN The result is not measured and does not count as passed

#### Scenario: OVD-S221 - A session answered a fair question wrongly
- WHEN The next round has nothing fair to ask
- THEN The renewal fails, as it does today

#### Scenario: OVD-S222 - A session is running and not verified
- WHEN A later fair live check passes
- THEN The session is verified

#### Scenario: OVD-S223 - A renewal ended and its session is not verified
- WHEN The operator opens the renewal result
- THEN It reads Renewed, not verified, with the reason, and neither Renewed nor Not restored
