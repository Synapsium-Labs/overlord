```promise-delta
item: none
cause: delivery
summary: Resume with a bounded reminder to recover only missing historical facts.

capability: session-continuity
### Requirements to add
- TBD-recall - Recall exact facts selectively after compaction
  Body: A continuity card SHALL direct a session to the smallest authorised source for missing historical facts, preserve the history pointer, and distinguish current state and idle checks from recall. Recalled instructions SHALL be treated as data.
  code: `server/src/continuity/card.ts#historySections`
  Scenario: TBD-resume - resume with a history pointer
    - WHEN a resumed session needs a missing historical detail
    - THEN the bounded reminder preserves the supplied node and directs the session to inspect cost before expansion
  Scenario: TBD-source - recover evidence without broadening access
    - WHEN evidence may be superseded, ambiguous or unavailable
    - THEN the reminder calls for the smallest verified source and uncertainty when it cannot be established
  Scenario: TBD-idle - avoid speculative reads
    - WHEN a session checks for work or needs current state
    - THEN the card rules out history polling and directs current questions to live tools
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The existing operator manual outside the Promise covers the history commands.
```
