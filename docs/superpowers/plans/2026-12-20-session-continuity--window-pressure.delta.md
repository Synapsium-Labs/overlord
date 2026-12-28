```promise-delta
item: none
cause: delivery
summary: Profiled sessions measure compaction pressure against the full context window.

capability: session-continuity
title: Session continuity
id prefix: CTX
workspaces: ccd
purpose: Preserve usable working context and recover exact historical facts when necessary.
manual: none - The existing operator manual covers automatic compaction and history.
### Requirements to add
- TBD-pressure - Profiled sessions apply their threshold once
  Body: The status line and supervisor SHALL use current main-thread input including cached tokens once against the full effective window. The supervisor SHALL defer automatic compaction without a fresh matching reading.
  code: `ccd/ccd#_auto_compact_check`
  Scenario: TBD-display - show current pressure
    - WHEN the current input totals 70066 tokens in a 272000 token window
    - THEN the status line displays 25 percent and preserves lifetime accounting
  Scenario: TBD-threshold - apply the role threshold once
    - WHEN an eligible idle session reaches its configured percentage of the full window
    - THEN automatic compaction becomes eligible at that token and stays suppressed below it
  Scenario: TBD-mismatch - reject an unusable reading
    - WHEN the reading is stale, malformed or from another session
    - THEN the supervisor defers automatic compaction
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The existing operator manual outside the Promise covers this setting.
```
