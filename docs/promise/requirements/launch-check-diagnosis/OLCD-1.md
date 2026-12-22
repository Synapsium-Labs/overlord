---
format: promise-requirement@0.1.0
id: OLCD-1
capability: launch-check-diagnosis
status: live
---
### Requirement: OLCD-1 - Say which launch check failed and since when

The server SHALL record the failed launch checks with the account hold they place, and the console SHALL show the hold's date and those checks. The record, the console and the server log SHALL say only the check's name and a fixed reason word. A stop on a build with no measured built-in lists SHALL be named as a cause distinct from an account fault.

code: `server/src/continuity/accountHolds.ts#holdAccount`

#### Scenario: OVD-S105 - An Overlord start fails a property from the account
- WHEN The account is held
- THEN The hold records the failed checks, and the console shows its date and the checks in safe words

#### Scenario: OVD-S106 - A start's build has no measured built-in lists
- WHEN The start stops
- THEN No account is held. The stop names the build and the missing check, distinct from an account fault, and gives the existing test-box guidance: the test box's own step for a listed build, or, for a build with no entry, that it must first be listed. It names no other step, and nothing about capture or trust changes.

#### Scenario: OVD-S107 - A hold written before this change
- WHEN The console shows it
- THEN It shows the hold's date and "check not recorded", never a guessed check

#### Scenario: OVD-S108 - A finding carries a path, a hash or digest, a credential-shaped string, file contents or the names of unexpected extras
- WHEN It is recorded, shown or logged
- THEN Only the check name and a fixed reason word appear
