```promise-delta
item: none
cause: delivery
summary: Distinguish repeat losses and avoid replaying confirmed incompatible reasoning.

capability: session-continuity
### Requirements to add
- TBD-evidence - Distinguish repeat losses and avoid replaying confirmed incompatible reasoning
  Body: The bridge SHALL count first and repeat unknown removals separately in bounded diagnostics and omit only an item repeatedly rejected for the same prefix. It SHALL preserve compatible replay, original messages, and isolation across sessions and models.
  code: `ccd/codexbridge/server.py#PrefixProbe`
  Scenario: TBD-repeat - avoid repeated rejected replay
    - WHEN two completed replies reject the same item under the same history prefix
    - THEN further requests for that prefix omit the rejected item and preserve the messages
  Scenario: TBD-isolate - respect replay scope
    - WHEN repeated removal reports lack a known origin or the model or history changes
    - THEN unknown observations are distinguished from tracked losses and other prefixes retain replay
  Scenario: TBD-bound - bound diagnostic memory
    - WHEN observations exceed the bounded window or reports are missing
    - THEN evicted observations count as new and duplicate reports within one response count once
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The existing pilot manual outside the Promise covers operator diagnostics.
```
