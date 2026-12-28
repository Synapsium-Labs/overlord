---
format: promise-requirement@0.1.0
id: HPAIR-2
capability: host-pairing
status: live
---
### Requirement: HPAIR-2 - Report a pairing in one of five words

The pairing status check SHALL answer exactly one of paired, not-paired, mismatch, unreachable or unmeasured with its exit code, printing exactly the word and a newline or exactly the agreed JSON object with stderr empty, SHALL decide from the two boxes' files and the pairing step's pending record, the server box's private `~/.ccrc/pair.pending`, before any address or agent, and SHALL write nothing on either box.

code: `ccd/ccrc#_pair_status`

#### Scenario: OVD-S117 - Boxes that are paired, not paired, mismatched, unreachable or unreadable
- WHEN Run the status check, plain and with --json
- THEN It answers exactly one of the five words with its exit code, printing exactly the word or exactly the JSON object with stderr empty, and writes nothing

#### Scenario: OVD-S118 - SSH works and both sides agree, but the agent does not answer, refuses the token, or answers unclassifiably
- WHEN Run the status check
- THEN It answers unreachable (12) with route agent, mismatch (11) with by agent and no keys, or unmeasured (13), and writes nothing

#### Scenario: OVD-S119 - One side committed and the other absent, the server side only or the fleet side only
- WHEN Run the status check, with and without an agent URL, and with one that differs from the committed one
- THEN It answers mismatch (11) with keys naming only CCRC_AGENT_TOKEN, compares no expected address, and writes nothing

#### Scenario: OVD-S120 - The server side, the fleet side or the pending record cannot be read
- WHEN Run the status check
- THEN It answers exactly unmeasured (13) and writes nothing
