---
format: promise-requirement@0.1.0
id: OREC-1
capability: overlord-recovery
status: live
---
### Requirement: OREC-1 - Renew a long-lived session from the console and verify the outcome

The console SHALL offer Renew now for a session whose generation reads live, with the same substrate-fault gate as Move, send one request while one waits, say when renewal waits and why, and read Renewed only once the generation number has advanced with phase live, its generation is verified and, for the Overlord, its effective rung equals the operator's chosen rung with no binding cause; it SHALL read Renewed, not verified, with the reason, when the number has advanced with phase live and the generation is not verified, and otherwise Not restored.

code: `pwa/src/session/sessionMenu.ts#sessionMenu`

#### Scenario: OVD-S112 - Renew now is offered where the renew door accepts it
- GIVEN The Overlord's session has a live generation
- WHEN The operator opens its session card or the command palette
- THEN Renew now is offered, with the same substrate-fault gate as Move
- AND A session with no live generation is not offered it

#### Scenario: OVD-S113 - A waiting request is never sent twice
- GIVEN A Renew now request for the session waits
- WHEN The operator presses again, or the server answers renew-pending
- THEN No second request is sent and the row reads Requested, not an error

#### Scenario: OVD-S114 - The row says when renewal must wait
- GIVEN The live generation must wait, for a hold-off after a degraded renewal or a due that has not started
- WHEN The operator looks at the row
- THEN It says that renewal waits and why, and never claims a renewal is under way

#### Scenario: OVD-S115 - Renewed only when the renewal is verified
- GIVEN A request was recorded
- WHEN The generation number advances with phase live and a verified generation and, for the Overlord, its effective rung equals the operator's chosen rung with no binding cause, or the number advances with phase live and the generation is not verified, or a degraded renewal is reported instead
- THEN The row reads Renewed only in the first case, Renewed, not verified, with the reason in the second, and otherwise Not restored with the failed step
