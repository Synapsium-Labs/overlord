---
format: promise-requirement@0.1.0
id: CTX-4
capability: session-continuity
status: live
---
### Requirement: CTX-4 - Distinguish repeat losses and avoid replaying confirmed incompatible reasoning

The bridge SHALL count first and repeat unknown removals separately in bounded diagnostics and omit only an item repeatedly rejected for the same prefix. It SHALL preserve compatible replay, original messages, and isolation across sessions and models.

code: `ccd/codexbridge/server.py#PrefixProbe`

#### Scenario: OVD-S34 - avoid repeated rejected replay
- WHEN two completed replies reject the same item under the same history prefix
- THEN further requests for that prefix omit the rejected item and preserve the messages

#### Scenario: OVD-S35 - respect replay scope
- WHEN repeated removal reports lack a known origin or the model or history changes
- THEN unknown observations are distinguished from tracked losses and other prefixes retain replay

#### Scenario: OVD-S36 - bound diagnostic memory
- WHEN observations exceed the bounded window or reports are missing
- THEN evicted observations count as new and duplicate reports within one response count once
