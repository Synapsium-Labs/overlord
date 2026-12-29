---
format: promise-requirement@0.1.0
id: KTWG-17
capability: kit-twg
status: live
---
### Requirement: KTWG-17 - Hold the box for the run, and leave nothing behind

The test box SHALL run staging alone in a unit bound to its service and to half an hour, SHALL sign out of every slot still signed in however the run ends but by a kill, SHALL remove the slots and close the site's host with the unit, and SHALL answer a finished run's report after a restart; the server SHALL end a run the box no longer knows as cut off and store no pass for it.

code: `agent/src/testbox/systemd.ts#UNIT_NAME`, `agent/src/testbox/service.ts#TestboxService`, `server/src/kit/twgSession.ts#makeTwgSignIn`

#### Scenario: OVD-S246 - A run, build capture, package check, probe, tool sync or drain in turn, then an idle box
- WHEN Staging is started; on the idle box it runs, and meanwhile each of those and a settings edit is asked for
- THEN It is refused beside each; while it runs only a tool sync may start, its restart waits, the edit finds a run in progress, and the drain is not answered as idle

#### Scenario: OVD-S247 - A full run under way, with and without an earlier pass; then a finished run not yet read
- WHEN The service is restarted, as Apply release and Repair do
- THEN The first job ends `failed` with `box-restarted`, no pass is stored and an earlier pass stands; the finished run's report is still read and judged

#### Scenario: OVD-S248 - A run that ends by success, refusal, timeout, cancel, a killed job or a service restart
- WHEN The unit has stopped
- THEN No slot is left, and the site's host is closed again

#### Scenario: OVD-S249 - Full and limited runs that end each way, then one whose program is killed
- WHEN The unit stops
- THEN For all but the killed one `logout` ran on every slot still signed in; its answer is in the report where there is one, and otherwise the page says the grant may remain

#### Scenario: OVD-S250 - The first slot after its copy was renewed, and both slots after `logout`
- WHEN `auth refresh` runs on each
- THEN Each slot with a token was made due first, and the step reports `changed`, its error code, or `unmeasured`, never a bare success
