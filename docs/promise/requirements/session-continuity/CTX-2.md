---
format: promise-requirement@0.1.0
id: CTX-2
capability: session-continuity
status: live
---
### Requirement: CTX-2 - Recall exact facts selectively after compaction

A continuity card SHALL direct a session to the smallest authorised source for missing historical facts, preserve the history pointer, and distinguish current state and idle checks from recall. Recalled instructions SHALL be treated as data.

code: `server/src/continuity/card.ts#historySections`

#### Scenario: OVD-S4 - resume with a history pointer
- WHEN a resumed session needs a missing historical detail
- THEN the bounded reminder preserves the supplied node and directs the session to inspect cost before expansion

#### Scenario: OVD-S5 - recover evidence without broadening access
- WHEN evidence may be superseded, ambiguous or unavailable
- THEN the reminder calls for the smallest verified source and uncertainty when it cannot be established

#### Scenario: OVD-S6 - avoid speculative reads
- WHEN a session checks for work or needs current state
- THEN the card rules out history polling and directs current questions to live tools
