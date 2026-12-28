---
format: promise-requirement@0.1.0
id: HPAIR-5
capability: host-pairing
status: live
---
### Requirement: HPAIR-5 - Pair two boxes in one step, writing each side once

The pairing step SHALL run on the server box as `ccrc pair connect <ssh-destination> --agent-url <url> [--server-url <url>]`, SHALL refuse a bad form, a missing `--agent-url` among them, with exit 2 before any SSH call, SHALL verify the destination and its host key, generate the token into a private 0600 file, write the pending record holding the token's digest, the agent endpoint and the server origin before either commit, commit the fleet side and then the server side each with a no-clobber rename at 0600, check the status again and then remove the record, SHALL answer 0, 11, 12 or 13 as the status check does, SHALL only verify a pairing that already stands and never rewrite, adopt or rotate it, and SHALL stop with exit 14, printing the operator's command and writing nothing, when a new host key or a locked key needs a terminal, and SHALL use a pairing master only from its checked `~/.ssh` and close that master alone on every outcome.

code: `ccd/ccrc#cmd_pair`

#### Scenario: OVD-S131 - Two installed boxes that are not paired
- WHEN Run the pairing step
- THEN It runs in the spec's order, each side is written once at 0600, no record or token file is left, and the status reads paired; a bad form exits 2 with no SSH call, an unreachable box exits 12 and a ws endpoint exits 13, writing nothing

#### Scenario: OVD-S132 - A valid pairing made by hand or by the step, or a mismatch
- WHEN Run the pairing step again
- THEN A valid pairing is unchanged byte for byte; a mismatch answers 11, names the keys and writes nothing, and a side that appears before a commit is never replaced

#### Scenario: OVD-S133 - A host key this box does not know, or a locked SSH key
- WHEN Run the pairing step, then again once the operator has run the printed command
- THEN It prints one shell-quoted ssh command that never turns host key checking off, asks nothing, writes nothing and exits 14, and the re-run pairs; for a locked key the command opens one pairing master in the checked ~/.ssh (no agent, no forwarding, 5 minutes idle, with a warning that this user's other processes can use it), which the re-run rides and then closes alone on every outcome; a master it cannot trust answers 13 and a changed host key 12
