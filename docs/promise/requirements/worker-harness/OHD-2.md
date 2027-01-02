---
format: promise-requirement@0.1.0
id: OHD-2
capability: worker-harness
status: live
---
### Requirement: OHD-2 - Publish a prepared assignment with its brief

The server SHALL compare an inactive reservation at commit and use the existing store and mail path. The receiving host SHALL require the current transition and exact durable delivery before activation.

code: `server/src/coord/dispatch.ts#dispatchRun`

#### Scenario: OVD-S288 - Bind the current destination
- WHEN A fresh unnamed assignment has an eligible destination and a current reservation
- THEN Its session, items and intents commit before the corresponding wave brief is delivered to the recording host

#### Scenario: OVD-S289 - A reservation or publication fails
- WHEN Preparation, authority, advancement or mail evidence is missing, stale or ambiguous
- THEN No alternative activates and no reference fallback occurs
