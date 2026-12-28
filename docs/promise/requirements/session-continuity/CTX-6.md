---
format: promise-requirement@0.1.0
id: CTX-6
capability: session-continuity
status: live
---
### Requirement: CTX-6 - Apply rejection evidence across a batch

The bridge SHALL apply repeated explicit rejections to all matching items in an unchanged incoming batch, preserve compatible items and visible messages, and attribute new evidence to the actual sent prefix.

code: `ccd/codexbridge/server.py#RejectedReplay`

#### Scenario: OVD-S42 - suppress a repeatedly rejected batch
- WHEN all 44 items are explicitly rejected twice for identical input
- THEN the next identical requests send no rejected items and retain visible messages

#### Scenario: OVD-S43 - keep compatible items and attribute new reports
- WHEN only part of a batch is rejected twice and a remaining item is subsequently rejected
- THEN compatible items survive and new reports apply to the prefix actually sent

#### Scenario: OVD-S44 - respect incoming history and settings
- WHEN an edit precedes a rejected item or a request changes account, model, tools, session or compaction mode
- THEN evidence applies only to the unchanged prefixes within the original scope
