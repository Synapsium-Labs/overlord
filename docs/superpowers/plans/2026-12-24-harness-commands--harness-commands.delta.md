```promise-delta
item: none
cause: delivery
summary: Use the bound skill reader once for each mapped session and preserve its answer or failure.

capability: harness-commands
title: Session skill discovery
id prefix: OHC
workspaces: server
purpose: Show the current session's skills without probing another harness or account.
manual: none - The existing command menu and launch configuration stay unchanged.
### Requirements to add
- TBD-session-reader - Read skills only through the session's bound reader
  Body: The host SHALL call the bound reader once with the session ID, configured account directory, registry workdir and UUID of a mapped row. It SHALL preserve the built-ins and the order of skills. It SHALL make no independent terminal, live-state or transcript probe, including on empty answers and errors.
  code: `server/src/commands.ts#sessionCommands`
  Scenario: TBD-reader-scope - A mapped session with a plugin skill and a bare skill
    - WHEN The host requests the session menu
    - THEN The reader receives the exact coordinates once and the menu preserves both skills in order with the existing built-ins and no reference probes
  Scenario: TBD-reader-empty - An empty result with a readable transcript
    - WHEN The bound reader returns no skills
    - THEN The host returns the built-ins alone without a fallback read
  Scenario: TBD-reader-failure - A reader failure with a readable transcript
    - WHEN The bound reader rejects the request
    - THEN The same error reaches the caller without retry or a reference probe
  Scenario: TBD-reader-isolation - Two accounts share a session UUID
    - WHEN Their menu reads overlap
    - THEN Each request uses its own account coordinates once and returns only its own skills without a reference probe
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The existing command menu and launch configuration stay unchanged.
```
