---
format: promise-requirement@0.1.0
id: HPAIR-3
capability: host-pairing
status: live
---
### Requirement: HPAIR-3 - Compare the addresses with trusted expected values

The pairing status check SHALL compare the fleet box's server URL with the server's effective origin or an explicit server URL, and the server box's agent URL with an explicit agent URL, SHALL answer unmeasured before sending the token anywhere when that evidence is missing, and SHALL write nothing on either box.

code: `ccd/ccrc#_pair_status`

#### Scenario: OVD-S121 - Both sides complete and agreeing, with no agent URL, or no origin and no server URL
- WHEN Run the status check
- THEN It answers unmeasured (13), sends the token nowhere, and writes nothing

#### Scenario: OVD-S122 - Both sides complete, with a server URL or an agent URL differing from its expected value
- WHEN Run the status check
- THEN It answers mismatch (11) with keys naming that key, sends the token nowhere, and writes nothing
