---
format: promise-requirement@0.1.0
id: CTX-1
capability: session-continuity
status: live
---
### Requirement: CTX-1 - Profiled sessions apply their threshold once

The status line and supervisor SHALL use current main-thread input including cached tokens once against the full effective window. The supervisor SHALL defer automatic compaction without a fresh matching reading.

code: `ccd/ccd#_auto_compact_check`

#### Scenario: OVD-S1 - show current pressure
- WHEN the current input totals 70066 tokens in a 272000 token window
- THEN the status line displays 25 percent and preserves lifetime accounting

#### Scenario: OVD-S2 - apply the role threshold once
- WHEN an eligible idle session reaches its configured percentage of the full window
- THEN automatic compaction becomes eligible at that token and stays suppressed below it

#### Scenario: OVD-S3 - reject an unusable reading
- WHEN the reading is stale, malformed or from another session
- THEN the supervisor defers automatic compaction
