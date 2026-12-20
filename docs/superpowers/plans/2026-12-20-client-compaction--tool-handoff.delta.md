```promise-delta
item: none
cause: delivery
summary: Guide automatic handoffs after matched tool results.

capability: session-continuity
### Requirements to add
- TBD-tool - Guide automatic handoffs after matched tool results
  Body: The bridge SHALL recognise an eligible final summary prompt after a matched batch of tool results, preserve the results unchanged, and count ineligible requests by bounded reason without recording their contents.
  code: `ccd/codexbridge/inbound.py#from_anthropic`
  Scenario: TBD-paired - guide a pending tool turn
    - WHEN the client appends a summary prompt after a matching tool result
    - THEN guidance appears once after the prompt with the tool result unchanged
  Scenario: TBD-batch - verify parallel results
    - WHEN the client sends multiple results before the summary request
    - THEN only a complete matching batch in either order is accepted and embedded instructions are ignored
  Scenario: TBD-miss - report a miss safely
    - WHEN a request has the broad marker but lacks client identity
    - THEN the bridge counts the reason once without retaining message text
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The existing pilot manual outside the Promise covers operator diagnostics.
```
