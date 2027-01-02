---
format: promise-requirement@0.1.0
id: KDOC-2
capability: kit-document
status: live
---
### Requirement: KDOC-2 - Print the kit document in a terminal

`overlord kit show` SHALL print the same document the console reads, SHALL write nothing, and SHALL be open inside a session.

code: `ccd/ccrc#cmd_kit`, `ccd/ccrc-api`

#### Scenario: OVD-S231 - The same store, and a session in a fixture home
- WHEN It runs `overlord kit show`
- THEN The same document is printed and nothing is written; the verb is open inside a session
