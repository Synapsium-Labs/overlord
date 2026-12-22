---
format: promise-requirement@0.1.0
id: HPAIR-1
capability: host-pairing
status: live
---
### Requirement: HPAIR-1 - Prove the server box's own SSH route

The pairing preflight SHALL prove, before either box is installed, that the server box reaches the fleet box over SSH with its own identity, SHALL put strict host-key checking against the server box's own known hosts, batch mode and agent forwarding off on its own SSH command line so that no SSH configuration can relax them, SHALL answer unreachable to an unknown or a changed host key with no prompt and no change to the known hosts, SHALL NOT count a forwarded or desktop SSH agent, and SHALL write nothing on either box.

code: `ccd/ccrc#_pair_preflight`

#### Scenario: OVD-S116 - A server box with and without its own SSH route to the fleet box
- WHEN Run the preflight before install, with a permissive SSH configuration, a host key the server box has never seen and one that has changed
- THEN It answers reachable or unreachable and writes nothing, its SSH command line carries strict host-key checking, batch mode and agent forwarding off, an unknown or changed host key answers unreachable with no prompt and known_hosts unchanged, and Desktop's access does not count
