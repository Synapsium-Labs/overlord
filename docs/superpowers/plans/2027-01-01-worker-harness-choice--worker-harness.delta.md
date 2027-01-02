```promise-delta
item: none
cause: delivery
summary: Keep admitted work on its selected harness and bind a prepared destination through the existing dispatch transaction.

capability: worker-harness
title: Worker harness selection
id prefix: OHD
workspaces: server
purpose: Bind an admitted worker to the selected harness without changing engines on failure.
manual: none - Production keeps the reference binding. No operator control or request field changes.
### Requirements to add
- TBD-wh-selection - Respect the trusted host choice for ordinary work
  Body: Dispatch SHALL select once after admission, preserve the existing launcher for reference work and refuse ambiguous, conflicting or unsupported choices without launching either engine.
  code: `server/src/coord/dispatch.ts#dispatchRun`
  Scenario: TBD-wh-choice - Choose a worker for one assignment
    - WHEN The host selects a reference session, a fresh alternative or an unsupported binding
    - THEN Dispatch preserves reference behavior or stages only the chosen fresh destination, withholding work on conflicting or unknown selections
  Scenario: TBD-wh-admit - A request cannot pass admission
    - WHEN An invalid request, held intent, pause, mail switch or concurrency cap prevents dispatch
    - THEN The selector, preparer and launcher receive no work
- TBD-wh-commit - Publish a prepared assignment with its brief
  Body: The server SHALL compare an inactive reservation at commit and use the existing store and mail path. The receiving host SHALL require the current transition and exact durable delivery before activation.
  code: `server/src/coord/dispatch.ts#dispatchRun`
  Scenario: TBD-wh-bind - Bind the current destination
    - WHEN A fresh unnamed assignment has an eligible destination and a current reservation
    - THEN Its session, items and intents commit before the corresponding wave brief is delivered to the recording host
  Scenario: TBD-wh-conflict - A reservation or publication fails
    - WHEN Preparation, authority, advancement or mail evidence is missing, stale or ambiguous
    - THEN No alternative activates and no reference fallback occurs
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - This server integration changes no production control.
```
