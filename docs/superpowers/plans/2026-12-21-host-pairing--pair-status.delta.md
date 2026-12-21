```promise-delta
item: none
cause: delivery
summary: Prove the server box's own SSH route to the fleet box, and report a pairing's state in one of five words, read-only.

capability: host-pairing
title: Pair a separate fleet box with its server box
id prefix: HPAIR
workspaces: ccd
purpose: Pair a server box with a separate fleet box in one installer step, and report the pairing's state read-only.
out of scope:
 - Rotating the token, pairing more than one fleet box with one server and network provisioning.
manual: none - The operator manual documents the pairing verbs, their status words and exit codes.
### Requirements to add
- TBD-pair-route - Prove the server box's own SSH route
  Body: The pairing preflight SHALL prove, before either box is installed, that the server box reaches the fleet box over SSH with its own identity, SHALL NOT count a forwarded or desktop SSH agent, and SHALL write nothing on either box.
  code: `ccd/ccrc#_pair_preflight`
  Scenario: TBD-pair-preflight - A server box with and without its own SSH route to the fleet box
    - WHEN Run the preflight before install
    - THEN It answers reachable or unreachable and writes nothing, and Desktop's access does not count
- TBD-pair-check - Report a pairing in one of five words
  Body: The pairing status check SHALL answer exactly one of paired, not-paired, mismatch, unreachable or unmeasured with its exit code, SHALL name the failed route of an unreachable answer, and SHALL write nothing on either box.
  code: `ccd/ccrc#_pair_status`
  Scenario: TBD-pair-status - Boxes that are paired, not paired, mismatched, unreachable or unreadable
    - WHEN Run the status check
    - THEN It answers exactly one of the five words with its exit code, and writes nothing
  Scenario: TBD-pair-agent-down - SSH works and both sides agree, but the agent does not answer, refuses the token, or answers unclassifiably
    - WHEN Run the status check
    - THEN It answers unreachable (12) naming the agent route, mismatch (11), or unmeasured (13), and writes nothing
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The operator manual documents the two read-only verbs, their words, exit codes and JSON form in the implementation pull request.
```
