```promise-delta
item: none
cause: delivery
summary: Guide recognised automatic summaries on interrupted text turns.

capability: session-continuity
### Requirements to add
- TBD-interrupted - Preserve interrupted text during automatic handoff
  Body: The bridge SHALL guide a recognised resumed summary once while preserving the pending text and rejecting ambiguous layouts.
  code: `ccd/codexbridge/inbound.py#from_anthropic`
  Scenario: TBD-resume - Pending text before the client summary
    - WHEN the eligible client appends its exact summary template in a second text block after interrupted text
    - THEN guidance follows the template once and the pending text is unchanged
  Scenario: TBD-notice - Tool additions at resume
    - WHEN the same eligible request ends with a recognised system tool addition notice
    - THEN the bridge guides the summary and preserves the existing translation of the notice
  Scenario: TBD-guard - Unrecognised text or trailer
    - WHEN a pending turn has a quoted or altered summary template or an unrelated system trailer
    - THEN the resumed handoff path adds no guidance
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - Existing guidance and aggregate counters remain unchanged.
```
