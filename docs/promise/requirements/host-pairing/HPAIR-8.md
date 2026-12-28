---
format: promise-requirement@0.1.0
id: HPAIR-8
capability: host-pairing
status: live
---
### Requirement: HPAIR-8 - Install a fleet box unpaired

A first `--role fleet` install SHALL ask for no token and write none, SHALL place an agent unit that starts without one, and an agent with no committed pairing SHALL stay up and answer no fleet frame to any connection until a pairing is committed.

code: `ccd/ccrc#_inst_agent_env`

#### Scenario: OVD-S141 - A first --role fleet install with no terminal
- WHEN Install, then run the pairing step on the server box
- THEN No token is asked for or written, the fleet box reads not-paired until the step writes it, then paired

#### Scenario: OVD-S142 - A fleet box installed with no pairing committed
- WHEN Connect to its agent with no token, a wrong one or an empty one, then start it with the committed pairing
- THEN The unpaired agent stays up and answers no fleet frame, and once paired it answers the committed token ready
