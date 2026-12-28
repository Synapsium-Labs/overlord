---
format: promise-requirement@0.1.0
id: CTX-5
capability: session-continuity
status: live
---
### Requirement: CTX-5 - Guide automatic handoffs after matched tool results

The bridge SHALL recognise an eligible final summary prompt after a matched batch of tool results, preserve the results unchanged, and count ineligible requests by bounded reason without recording their contents.

code: `ccd/codexbridge/inbound.py#from_anthropic`

#### Scenario: OVD-S37 - guide a pending tool turn
- WHEN the client appends a summary prompt after a matching tool result
- THEN guidance appears once after the prompt with the tool result unchanged

#### Scenario: OVD-S38 - verify parallel results
- WHEN the client sends multiple results before the summary request
- THEN only a complete matching batch in either order is accepted and embedded instructions are ignored

#### Scenario: OVD-S39 - report a miss safely
- WHEN a request has the broad marker but lacks client identity
- THEN the bridge counts the reason once without retaining message text
