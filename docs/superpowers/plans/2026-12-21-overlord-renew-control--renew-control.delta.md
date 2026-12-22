```promise-delta
item: none
cause: delivery
summary: Offer Renew now for every session the renew door accepts, the Overlord included, and show its wait and verified outcome.

capability: overlord-recovery
title: Recover the Overlord after a failed start or renewal
id prefix: OREC
workspaces: pwa
purpose: Let the operator renew the Overlord from the console and tell whether normal operation returned.
out of scope:
 - The renewal triggers, the hold-off duration, the start lane and the launch profile check.
manual: none - The control and its words are the console's own.
### Requirements to add
- TBD-renew - Renew a long-lived session from the console and verify the outcome
  Body: The console SHALL offer Renew now for a session whose generation reads live, with the same substrate-fault gate as Move, send one request while one waits, say when renewal waits and why, and read Renewed only once the generation number has advanced with phase live and, for the Overlord, its effective rung equals the operator's chosen rung with no binding cause; otherwise Not restored.
  code: `pwa/src/session/sessionMenu.ts#sessionMenu`
  Scenario: TBD-offer - Renew now is offered where the renew door accepts it
    - GIVEN The Overlord's session has a live generation
    - WHEN The operator opens its session card or the command palette
    - THEN Renew now is offered, with the same substrate-fault gate as Move
    - AND A session with no live generation is not offered it
  Scenario: TBD-once - A waiting request is never sent twice
    - GIVEN A Renew now request for the session waits
    - WHEN The operator presses again, or the server answers renew-pending
    - THEN No second request is sent and the row reads Requested, not an error
  Scenario: TBD-wait - The row says when renewal must wait
    - GIVEN The live generation must wait, for a hold-off after a degraded renewal or a due that has not started
    - WHEN The operator looks at the row
    - THEN It says that renewal waits and why, and never claims a renewal is under way
  Scenario: TBD-outcome - Renewed only when the renewal is verified
    - GIVEN A request was recorded
    - WHEN The generation number advances with phase live and, for the Overlord, its effective rung equals the operator's chosen rung with no binding cause, or a degraded renewal is reported instead
    - THEN The row reads Renewed only in the first case, and otherwise Not restored with the failed step
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The control and its words are the console's own.
```
