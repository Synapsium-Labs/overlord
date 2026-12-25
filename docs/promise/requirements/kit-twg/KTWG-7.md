---
format: promise-requirement@0.1.0
id: KTWG-7
capability: kit-twg
status: live
---
### Requirement: KTWG-7 - Count a sign-in as gone only with its whole group

A sign-in SHALL count as gone only when its whole process group is gone, and one that ended by itself and left a process in its group SHALL have that process stopped before `logout` runs.

code: `server/src/kit/twgSession.ts#makeTwgSignIn`

#### Scenario: OVD-S187 - A sign-in whose leader exited and left a child
- WHEN The operator signs out
- THEN The child is stopped before logout runs
