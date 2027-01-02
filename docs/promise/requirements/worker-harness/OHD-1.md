---
format: promise-requirement@0.1.0
id: OHD-1
capability: worker-harness
status: live
---
### Requirement: OHD-1 - Respect the trusted host choice for ordinary work

Dispatch SHALL select once after admission, preserve the existing launcher for reference work and refuse ambiguous, conflicting or unsupported choices without launching either engine.

code: `server/src/coord/dispatch.ts#dispatchRun`

#### Scenario: OVD-S286 - Choose a worker for one assignment
- WHEN The host selects a reference session, a fresh alternative or an unsupported binding
- THEN Dispatch preserves reference behavior or stages only the chosen fresh destination, withholding work on conflicting or unknown selections

#### Scenario: OVD-S287 - A request cannot pass admission
- WHEN An invalid request, held intent, pause, mail switch or concurrency cap prevents dispatch
- THEN The selector, preparer and launcher receive no work
