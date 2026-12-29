```promise-delta
item: none
cause: delivery
summary: Run the pinned Atlassian CLI for real on the test box, on the operator's step-up, and open sign-in and Live only by what that run measured.

capability: kit-twg
### Requirements to add
- TBD-twg-staging-orders - Take staging orders from the server alone
  Body: The test box SHALL start, answer for or cancel a staging run only on a frame signed with the server's key that names this box's own unexpired one-time value, SHALL otherwise refuse and do nothing, and SHALL name a missing or different key; the server SHALL sign and send no such frame while the operator's switch for signing stands.
  code: `agent/src/testbox/service.ts#TestboxService`, `server/src/coord/approvalsign.ts#loadOrCreateApprovalSigner`
  Scenario: TBD-staging-frames - A start, ask or cancel frame that is unsigned, altered, replayed or expired
    - WHEN It reaches the box with a valid box token
    - THEN It is refused `twg-frame-refused`, and nothing is started, told or stopped
  Scenario: TBD-staging-rotation - A box holding another public key than the server's, then none
    - WHEN Staging is started
    - THEN It answers `twg-box-key-mismatch`, then `twg-box-key-missing`, and works once the key is placed
  Scenario: TBD-staging-switch - The operator's kill switch for signing stands on the server
    - WHEN Staging is started, asked about or cancelled
    - THEN Start and cancel answer `twg-signing-off`, no frame is signed or sent, and the state read keeps the last known step
- TBD-twg-staging-start - Start only what can be measured
  Body: The server SHALL start a staging run only on a step-up, with sign-in on, no session on its own host, a site name of the pinned form and a contract record, SHALL give the device address and code in the start's answer alone, and SHALL name the part that is behind; the test box SHALL refuse a start without the terminal module built for its own release.
  code: `server/src/kit/twgRoutes.ts#registerKitTwgRoutes`, `agent/src/testboxOp.ts#measureTestbox`
  Scenario: TBD-staging-start - No step-up, sign-in off, sessions on the server's own host, a bad site name, or no contract record
    - WHEN Staging is started
    - THEN It is refused and the box is not asked
  Scenario: TBD-staging-code - A started run
    - WHEN The console reads the start answer, then the state
    - THEN The address and code are in the first only, and in no log, feed row or notice
  Scenario: TBD-staging-pty - A box whose terminal module is missing, altered or built for another release
    - WHEN Staging is started
    - THEN It is refused `twg-pty-missing`, and no unit starts
  Scenario: TBD-staging-older - A box or agent without staging, or a box that has staging and has not been applied
    - WHEN Staging is started
    - THEN It answers `box-unsupported`, `fleet-not-ready` or `twg-box-not-applied`, and nothing is started
- TBD-twg-staging-run - Hold the box for the run, and leave nothing behind
  Body: The test box SHALL run staging alone in a unit bound to its service and to half an hour, SHALL sign out of every slot still signed in however the run ends but by a kill, SHALL remove the slots and close the site's host with the unit, and SHALL answer a finished run's report after a restart; the server SHALL end a run the box no longer knows as cut off and store no pass for it.
  code: `agent/src/testbox/systemd.ts#UNIT_NAME`, `agent/src/testbox/service.ts#TestboxService`, `server/src/kit/twgSession.ts#makeTwgSignIn`
  Scenario: TBD-staging-held - A run, build capture, package check, probe, tool sync or drain in turn, then an idle box
    - WHEN Staging is started; on the idle box it runs, and meanwhile each of those and a settings edit is asked for
    - THEN It is refused beside each; while it runs only a tool sync may start, its restart waits, the edit finds a run in progress, and the drain is not answered as idle
  Scenario: TBD-staging-restart - A full run under way, with and without an earlier pass; then a finished run not yet read
    - WHEN The service is restarted, as Apply release and Repair do
    - THEN The first job ends `failed` with `box-restarted`, no pass is stored and an earlier pass stands; the finished run's report is still read and judged
  Scenario: TBD-staging-removed - A run that ends by success, refusal, timeout, cancel, a killed job or a service restart
    - WHEN The unit has stopped
    - THEN No slot is left, and the site's host is closed again
  Scenario: TBD-staging-signout - Full and limited runs that end each way, then one whose program is killed
    - WHEN The unit stops
    - THEN For all but the killed one `logout` ran on every slot still signed in; its answer is in the report where there is one, and otherwise the page says the grant may remain
  Scenario: TBD-staging-due - The first slot after its copy was renewed, and both slots after `logout`
    - WHEN `auth refresh` runs on each
    - THEN Each slot with a token was made due first, and the step reports `changed`, its error code, or `unmeasured`, never a bare success
- TBD-twg-staging-verdict - Pass only what was measured
  Body: The server SHALL store only a report that is bound to its job, manifest, binary and run digest and holds listed words alone, SHALL pass a full run only when every requirement was met and measured and otherwise name each that was not, SHALL never judge a limited run, and SHALL refuse Live until it has itself reached the hosts of a passing run.
  code: `server/src/kit/twgRecords.ts#twgRecordsOf`, `server/src/kit/twgWiring.ts#twgWiringOf`, `server/src/coord/laneArm.ts#laneArmRowRefusal`
  Scenario: TBD-staging-limited - A standing pass, then a limited run whose report is accepted
    - WHEN The server stores it
    - THEN It is kept as `staging-limited`, the pass is unchanged, and sign-in stays open
  Scenario: TBD-staging-report - A report holding any of the four values the operator entered, or an unlisted word
    - WHEN It reaches the server
    - THEN It is refused and nothing is stored
  Scenario: TBD-staging-bound - A report for another job, manifest id, binary or run digest
    - WHEN It reaches the server
    - THEN It is refused, and the standing record is unchanged
  Scenario: TBD-staging-verdict - A full report with one requirement of the verdict unmet, each in turn
    - WHEN The server judges it
    - THEN It is `failed` with that reason; with all met it is `passed`, and the sign-in door opens
  Scenario: TBD-staging-egress - A connection to an unlisted host at sign-in, in a write and at sign-out, each in turn
    - WHEN The run ends
    - THEN It was blocked, the host is named, and the verdict is `failed`
  Scenario: TBD-staging-trace - A trace that never started, ended early or cannot be read, or a missing drop count
    - WHEN The server judges the report
    - THEN It is `failed` with `trace-unmeasured` or `drops-unmeasured`, never `passed`
  Scenario: TBD-staging-refresh - An `auth refresh` that leaves the token unchanged, or a slot with no known expiry
    - WHEN The server judges the report
    - THEN It is `failed` with `refresh-unmeasured`, never `passed`
  Scenario: TBD-staging-cursor - A run in which Jira gave no page token
    - WHEN The server judges the report
    - THEN It is `failed` with `cursor-unmeasured`, and the reads that gave none are listed
  Scenario: TBD-staging-server - A pass whose hosts the server cannot reach, then a pass with no network record
    - WHEN Live is asked for
    - THEN It is refused `twg-network-unreachable`, naming the host, then `twg-network-unmeasured`
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The Kit page carries the steps in its own words.
```
