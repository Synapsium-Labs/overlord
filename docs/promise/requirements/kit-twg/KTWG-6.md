---
format: promise-requirement@0.1.0
id: KTWG-6
capability: kit-twg
status: live
---
### Requirement: KTWG-6 - Sign out only once every call has ended

Sign-out SHALL refuse new calls with `twg-busy`, SHALL let the calls in flight finish or stop them with their whole process group at the run bound, and only then SHALL run `logout` and remove the slot's `config` and `cache`; while a process will not end it SHALL answer `twg-busy`, run no `logout` and remove no file, and it SHALL be possible to press it again.

code: `server/src/kit/twgRoutes.ts#registerKitTwgRoutes`

#### Scenario: OVD-S185 - A call in flight
- WHEN The operator signs out
- THEN New calls refuse twg-busy, the call finishes or is stopped, logout runs, then the files are removed

#### Scenario: OVD-S186 - A process that will not end
- WHEN The operator signs out
- THEN It answers twg-busy and removes no file
