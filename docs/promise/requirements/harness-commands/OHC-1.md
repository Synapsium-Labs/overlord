---
format: promise-requirement@0.1.0
id: OHC-1
capability: harness-commands
status: live
---
### Requirement: OHC-1 - Read skills only through the session's bound reader

The host SHALL call the bound reader once with the session ID, configured account directory, registry workdir and UUID of a mapped row. It SHALL preserve the built-ins and the order of skills. It SHALL make no independent terminal, live-state or transcript probe, including on empty answers and errors.

code: `server/src/commands.ts#sessionCommands`

#### Scenario: OVD-S194 - A mapped session with a plugin skill and a bare skill
- WHEN The host requests the session menu
- THEN The reader receives the exact coordinates once and the menu preserves both skills in order with the existing built-ins and no reference probes

#### Scenario: OVD-S195 - An empty result with a readable transcript
- WHEN The bound reader returns no skills
- THEN The host returns the built-ins alone without a fallback read

#### Scenario: OVD-S196 - A reader failure with a readable transcript
- WHEN The bound reader rejects the request
- THEN The same error reaches the caller without retry or a reference probe

#### Scenario: OVD-S197 - Two accounts share a session UUID
- WHEN Their menu reads overlap
- THEN Each request uses its own account coordinates once and returns only its own skills without a reference probe
