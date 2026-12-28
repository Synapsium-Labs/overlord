---
format: promise-requirement@0.1.0
id: KTWG-4
capability: kit-twg
status: live
---
### Requirement: KTWG-4 - Hold a pass and a contract to the pinned release

A staging pass SHALL count only while the full command the server builds for every operation and server act is the one the pass was made under, and a recorded contract SHALL count only when its version, its SHA-256 and its manifest id equal the pinned ones.

code: `server/src/kit/twgPolicy.ts#twgExecOf`, `server/src/kit/twgOutcome.ts#twgContractHolds`

#### Scenario: OVD-S182 - The live run rules, then the same rules with one variable's value changed, and with `-i` dropped
- WHEN The run digest is worked out for each
- THEN Each change gives another digest, and a pass held under the first no longer counts

#### Scenario: OVD-S183 - A contract for another version, SHA-256 or manifest id
- WHEN The arm is asked
- THEN The contract does not count
