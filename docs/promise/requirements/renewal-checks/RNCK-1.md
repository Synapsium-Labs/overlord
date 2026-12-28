---
format: promise-requirement@0.1.0
id: RNCK-1
capability: renewal-checks
status: live
---
### Requirement: RNCK-1 - Ask only about what the session was shown

Every check of a renewed session SHALL compose its questions, and the answers it expects, only from the rows its card showed on the read the check rests on, SHALL ask nothing when that read has no record of the sections it showed, and SHALL count a kind of question that nothing composes neither as passed nor as failed.

code: `server/src/continuity/probes.ts#probeRound`

#### Scenario: OVD-S214 - An Overlord has sent four messages and its card shows none of them
- WHEN Its start check is composed
- THEN No question asks about those messages

#### Scenario: OVD-S215 - A coordinator's card shows four sent messages
- WHEN Its start check is composed
- THEN A question about the last one may be asked

#### Scenario: OVD-S216 - A coordinator's card was trimmed and dropped its newest sent message
- WHEN A check is composed
- THEN The dropped message is neither asked about nor expected as an answer

#### Scenario: OVD-S217 - A card read has no record of the sections it showed
- WHEN A check is composed from it
- THEN The result is not measured

#### Scenario: OVD-S218 - A kind of question that nothing composes yet is named for the session
- WHEN Its check is graded
- THEN That kind counts neither as passed nor as failed
