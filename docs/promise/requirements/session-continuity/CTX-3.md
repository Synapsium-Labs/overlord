---
format: promise-requirement@0.1.0
id: CTX-3
capability: session-continuity
status: live
---
### Requirement: CTX-3 - Guide concise handoffs without changing ordinary requests

The bridge SHALL guide eligible summary requests once across adjacent text blocks, preserve original instructions and required evidence, and leave ambiguous requests unchanged.

code: `ccd/codexbridge/inbound.py#_guide_handoff`

#### Scenario: OVD-S27 - guide split text
- WHEN the final eligible summary request spans adjacent text blocks
- THEN the original blocks survive with one counted guidance block

#### Scenario: OVD-S28 - bound repeated material
- WHEN a supported client requests a summary
- THEN the guidance budgets file and request history but prioritises exact constraints and evidence

#### Scenario: OVD-S29 - leave unrelated inputs alone
- WHEN the message mixes a summary template with ordinary text or media
- THEN the bridge adds no guidance
