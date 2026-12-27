```promise-delta
item: none
cause: delivery
summary: A renewal check asks only what the session's card showed, and a check with nothing fair to ask is reported as not measured, never as passed.

capability: renewal-checks
title: Fair renewal checks
id prefix: RNCK
workspaces: pwa, server, shared
purpose: Check a renewed session only on what it was shown, report an unmeasured check as unmeasured, and let live renewal start with one named session.
out of scope:
 - Turning renewal on, renewing or restarting a live session, and clearing safeguards, account holds or past failures.
manual: none - Turning renewal on stays the existing act of the operator, after release.
### Requirements to add
- TBD-ask-only-shown - Ask only about what the session was shown
  Body: Every check of a renewed session SHALL compose its questions, and the answers it expects, only from the rows its card showed on the read the check rests on, SHALL ask nothing when that read has no record of the sections it showed, and SHALL count a kind of question that nothing composes neither as passed nor as failed.
  code: `server/src/continuity/probes.ts#probeRound`
  Scenario: TBD-asks-only-shown - An Overlord has sent four messages and its card shows none of them
    - WHEN Its start check is composed
    - THEN No question asks about those messages
  Scenario: TBD-listed-still-asked - A coordinator's card shows four sent messages
    - WHEN Its start check is composed
    - THEN A question about the last one may be asked
  Scenario: TBD-trimmed-summary - A coordinator's card was trimmed and dropped its newest sent message
    - WHEN A check is composed
    - THEN The dropped message is neither asked about nor expected as an answer
  Scenario: TBD-no-shown-record - A card read has no record of the sections it showed
    - WHEN A check is composed from it
    - THEN The result is not measured
  Scenario: TBD-unasked-not-counted - A kind of question that nothing composes yet is named for the session
    - WHEN Its check is graded
    - THEN That kind counts neither as passed nor as failed
- TBD-unmeasured-not-passed - Report an unmeasured check as not measured
  Body: A start check with nothing fair to ask, or with an answer that cannot be judged, SHALL be recorded as not measured with its reason and SHALL return the session to work as not verified, with no failure item and no safeguard, SHALL never erase an earlier fair failure, and only a later fair check that passes SHALL verify the session.
  code: `server/src/continuity/generationsLane.ts#generationsPass`
  Scenario: TBD-nothing-fair - A renewed session's card holds nothing that can be asked fairly
    - WHEN Its start check runs
    - THEN The result is not measured with its reason, the session returns to work as not verified, and no failure or safeguard is raised
  Scenario: TBD-unjudged-answer - A session answered a fair question and the answer cannot be judged
    - WHEN The round is graded
    - THEN The result is not measured and does not count as passed
  Scenario: TBD-fair-failure-stands - A session answered a fair question wrongly
    - WHEN The next round has nothing fair to ask
    - THEN The renewal fails, as it does today
  Scenario: TBD-later-verified - A session is running and not verified
    - WHEN A later fair live check passes
    - THEN The session is verified
  Scenario: TBD-not-verified-words - A renewal ended and its session is not verified
    - WHEN The operator opens the renewal result
    - THEN It reads Renewed, not verified, with the reason, and neither Renewed nor Not restored
- TBD-unverified-overlord - Hold an Overlord that is not verified to Chat only
  Body: An Overlord SHALL have Chat only, as a condition with no safeguard to clear, from the moment a live renewal ends its old conversation or a start opens a new one while renewal is live for it, until a fair check passes while renewal is live; turning renewal off, a restart, a new generation, a rehearsal or a move to another session SHALL NOT lift it, and an Overlord that was only rehearsed, without a failure, SHALL keep the operator's level while renewal is off.
  code: `server/src/coord/overlordLadderRead.ts#ladderConditionInputs`
  Scenario: TBD-overlord-chat-only - A live start of an Overlord is not verified
    - WHEN Its authority is read, also after renewal is turned off or a new generation starts
    - THEN It has Chat only, with no safeguard to clear, until a fair live check passes. An Overlord that was only rehearsed, without a failure, keeps the operator's level while renewal is off
### Requirements to modify
- none
### Requirements to retire
- none

capability: overlord-recovery
### Requirements to add
- none
### Requirements to modify
- OREC-1 - Renew a long-lived session from the console and verify the outcome
  Body: The console SHALL offer Renew now for a session whose generation reads live, with the same substrate-fault gate as Move, send one request while one waits, say when renewal waits and why, and read Renewed only once the generation number has advanced with phase live, its generation is verified and, for the Overlord, its effective rung equals the operator's chosen rung with no binding cause; it SHALL read Renewed, not verified, with the reason, when the number has advanced with phase live and the generation is not verified, and otherwise Not restored.
  code: `pwa/src/session/sessionMenu.ts#sessionMenu`
  Scenario: OVD-S112 - Renew now is offered where the renew door accepts it
    - GIVEN The Overlord's session has a live generation
    - WHEN The operator opens its session card or the command palette
    - THEN Renew now is offered, with the same substrate-fault gate as Move
    - AND A session with no live generation is not offered it
  Scenario: OVD-S113 - A waiting request is never sent twice
    - GIVEN A Renew now request for the session waits
    - WHEN The operator presses again, or the server answers renew-pending
    - THEN No second request is sent and the row reads Requested, not an error
  Scenario: OVD-S114 - The row says when renewal must wait
    - GIVEN The live generation must wait, for a hold-off after a degraded renewal or a due that has not started
    - WHEN The operator looks at the row
    - THEN It says that renewal waits and why, and never claims a renewal is under way
  Scenario: OVD-S115 - Renewed only when the renewal is verified
    - GIVEN A request was recorded
    - WHEN The generation number advances with phase live and a verified generation and, for the Overlord, its effective rung equals the operator's chosen rung with no binding cause, or the number advances with phase live and the generation is not verified, or a degraded renewal is reported instead
    - THEN The row reads Renewed only in the first case, Renewed, not verified, with the reason in the second, and otherwise Not restored with the failed step
### Requirements to retire
- none

### Docs
- none - Turning renewal on stays the existing act of the operator, after release.
```
