---
format: promise-requirement@0.1.0
id: KTWG-2
capability: kit-twg
status: live
---
### Requirement: KTWG-2 - Read the update policy once a day

While the pinned binary is placed, the server SHALL read the release's update policy at most once a day, and one hour after a failed read, SHALL raise one notice for each new minimum version, and SHALL refuse each live call only while a policy it has read refuses the pinned version.

code: `server/src/kit/twgWiring.ts#twgWiringOf`, `server/src/kit/twgOutcome.ts#twgPolicyOf`

#### Scenario: OVD-S178 - A placed binary, then none
- WHEN A day of watcher ticks passes
- THEN One read is made, one notice is raised per new minimum, and with no binary nothing is read

#### Scenario: OVD-S179 - A Live row
- WHEN The policy enforces a minimum above the pin, then becomes unreadable
- THEN Each call refuses `twg-upgrade-required`, then no call is refused for it
