```promise-delta
item: none
cause: delivery
summary: Preserve rejection evidence for the entire incoming reasoning batch.

capability: session-continuity
### Requirements to add
- TBD-replay - Apply rejection evidence across a batch
  Body: The bridge SHALL apply repeated explicit rejections to all matching items in an unchanged incoming batch, preserve compatible items and visible messages, and attribute new evidence to the actual sent prefix.
  code: `ccd/codexbridge/server.py#RejectedReplay`
  Scenario: TBD-batch - suppress a repeatedly rejected batch
    - WHEN all 44 items are explicitly rejected twice for identical input
    - THEN the next identical requests send no rejected items and retain visible messages
  Scenario: TBD-mixed - keep compatible items and attribute new reports
    - WHEN only part of a batch is rejected twice and a remaining item is subsequently rejected
    - THEN compatible items survive and new reports apply to the prefix actually sent
  Scenario: TBD-scope - respect incoming history and settings
    - WHEN an edit precedes a rejected item or a request changes account, model, tools, session or compaction mode
    - THEN evidence applies only to the unchanged prefixes within the original scope
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The existing GPT pilot manual outside the Promise describes replay behaviour.
```
