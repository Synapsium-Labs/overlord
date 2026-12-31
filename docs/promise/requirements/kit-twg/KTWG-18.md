---
format: promise-requirement@0.1.0
id: KTWG-18
capability: kit-twg
status: live
---
### Requirement: KTWG-18 - Pass only what was measured

The server SHALL store only a report that is bound to its job, manifest, binary and run digest and holds listed words alone, SHALL pass a full run only when every requirement was met and measured and otherwise name each that was not, SHALL never judge a limited run, and SHALL refuse Live until it has itself reached the hosts of a passing run.

code: `server/src/kit/twgRecords.ts#twgRecordsOf`, `server/src/kit/twgWiring.ts#twgWiringOf`, `server/src/coord/laneArm.ts#laneArmRowRefusal`

#### Scenario: OVD-S251 - A standing pass, then a limited run whose report is accepted
- WHEN The server stores it
- THEN It is kept as `staging-limited`, the pass is unchanged, and sign-in stays open

#### Scenario: OVD-S252 - A report holding any of the four values the operator entered, or an unlisted word
- WHEN It reaches the server
- THEN It is refused and nothing is stored

#### Scenario: OVD-S253 - A report for another job, manifest id, binary or run digest
- WHEN It reaches the server
- THEN It is refused, and the standing record is unchanged

#### Scenario: OVD-S254 - A full report with one requirement of the verdict unmet, each in turn
- WHEN The server judges it
- THEN It is `failed` with that reason; with all met it is `passed`, and the sign-in door opens

#### Scenario: OVD-S255 - A connection to an unlisted host at sign-in, in a write and at sign-out, each in turn
- WHEN The run ends
- THEN It was blocked, the host is named, and the verdict is `failed`

#### Scenario: OVD-S256 - A trace that never started, ended early or cannot be read, or a missing drop count
- WHEN The server judges the report
- THEN It is `failed` with `trace-unmeasured` or `drops-unmeasured`, never `passed`

#### Scenario: OVD-S257 - An `auth refresh` that leaves the token unchanged, or a slot with no known expiry
- WHEN The server judges the report
- THEN It is `failed` with `refresh-unmeasured`, never `passed`

#### Scenario: OVD-S258 - A run in which Jira gave no page token
- WHEN The server judges the report
- THEN It is `failed` with `cursor-unmeasured`, and the reads that gave none are listed

#### Scenario: OVD-S259 - A pass whose hosts the server cannot reach, then a pass with no network record
- WHEN Live is asked for
- THEN It is refused `twg-network-unreachable`, naming the host, then `twg-network-unmeasured`
