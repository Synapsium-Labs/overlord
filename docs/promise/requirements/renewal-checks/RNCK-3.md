---
format: promise-requirement@0.1.0
id: RNCK-3
capability: renewal-checks
status: live
---
### Requirement: RNCK-3 - Hold an Overlord that is not verified to Chat only

An Overlord SHALL have Chat only, as a condition with no safeguard to clear, from the moment a live renewal ends its old conversation or a start opens a new one while renewal is live for it, until a fair check passes while renewal is live; turning renewal off, a restart, a new generation, a rehearsal or a move to another session SHALL NOT lift it, and an Overlord that was only rehearsed, without a failure, SHALL keep the operator's level while renewal is off.

code: `server/src/coord/overlordLadderRead.ts#ladderConditionInputs`

#### Scenario: OVD-S224 - A live start of an Overlord is not verified
- WHEN Its authority is read, also after renewal is turned off or a new generation starts
- THEN It has Chat only, with no safeguard to clear, until a fair live check passes. An Overlord that was only rehearsed, without a failure, keeps the operator's level while renewal is off
