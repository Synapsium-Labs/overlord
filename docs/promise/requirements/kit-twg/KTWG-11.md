---
format: promise-requirement@0.1.0
id: KTWG-11
capability: kit-twg
status: live
---
### Requirement: KTWG-11 - Run the vendor's program alone

The test box SHALL run the checked binary only in a unit with a user of its own, no network, no way to read the service's token and a bound of five minutes.

code: `deploy/testbox/box-steps#tbs_units`, `agent/src/testbox/systemd.ts#UNIT_NAME`

#### Scenario: OVD-S204 - The capture unit as installed
- WHEN Its rules are read
- THEN It runs as its own user with no network, and cannot read the service's token
