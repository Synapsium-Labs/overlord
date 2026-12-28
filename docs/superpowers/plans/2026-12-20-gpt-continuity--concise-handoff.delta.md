```promise-delta
item: none
cause: delivery
summary: Guide concise handoffs without changing ordinary requests.

capability: session-continuity
### Requirements to add
- TBD-guidance - Guide concise handoffs without changing ordinary requests
  Body: The bridge SHALL guide eligible summary requests once across adjacent text blocks, preserve original instructions and required evidence, and leave ambiguous requests unchanged.
  code: `ccd/codexbridge/inbound.py#_guide_handoff`
  Scenario: TBD-split - guide split text
    - WHEN the final eligible summary request spans adjacent text blocks
    - THEN the original blocks survive with one counted guidance block
  Scenario: TBD-budget - bound repeated material
    - WHEN a supported client requests a summary
    - THEN the guidance budgets file and request history but prioritises exact constraints and evidence
  Scenario: TBD-protect - leave unrelated inputs alone
    - WHEN the message mixes a summary template with ordinary text or media
    - THEN the bridge adds no guidance
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The existing pilot manual outside the Promise covers operator diagnostics.
```
