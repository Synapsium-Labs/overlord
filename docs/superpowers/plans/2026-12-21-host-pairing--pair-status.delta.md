```promise-delta
item: none
cause: delivery
summary: Prove the server box's own SSH route to the fleet box, and report a pairing's state in one of five words, read-only, presenting the token only over a verified wss link.

capability: host-pairing
title: Pair a separate fleet box with its server box
id prefix: HPAIR
workspaces: ccd
purpose: Pair a server box with a separate fleet box in one installer step, and report the pairing's state read-only.
out of scope:
 - Rotating the token, pairing more than one fleet box with one server and network provisioning.
 - Network isolation in the tests. The plaintext-ws fixture observes node's dns, socket and TLS calls in processes that load its hook, and a listed set of network tools. It does not observe bash's /dev/tcp or a node started by absolute path with NODE_OPTIONS removed.
 - Owed before the implementation lands, not by the tests: verify actual transport coverage on a disposable Linux host, child processes included, with independent network observation (a network namespace, or a packet or connection log outside the process), with no live probe and no credential. Confirm that an unsupported ws URL exits before any transport is reached, and that the implementation has no unobserved network path.
manual: none - The operator manual documents the pairing verbs, their status words and exit codes.
### Requirements to add
- TBD-pair-route - Prove the server box's own SSH route
  Body: The pairing preflight SHALL prove, before either box is installed, that the server box reaches the fleet box over SSH with its own identity, SHALL NOT count a forwarded or desktop SSH agent, and SHALL write nothing on either box.
  code: `ccd/ccrc#_pair_preflight`
  Scenario: TBD-pair-preflight - A server box with and without its own SSH route to the fleet box
    - WHEN Run the preflight before install
    - THEN It answers reachable or unreachable and writes nothing, and Desktop's access does not count
- TBD-pair-check - Report a pairing in one of five words
  Body: The pairing status check SHALL answer exactly one of paired, not-paired, mismatch, unreachable or unmeasured with its exit code, printing exactly the word and a newline or exactly the agreed JSON object with stderr empty, SHALL decide from the two boxes' files and the pairing step's pending record, the server box's private `~/.ccrc/pair.pending`, before any address or agent, and SHALL write nothing on either box.
  code: `ccd/ccrc#_pair_status`
  Scenario: TBD-pair-status - Boxes that are paired, not paired, mismatched, unreachable or unreadable
    - WHEN Run the status check, plain and with --json
    - THEN It answers exactly one of the five words with its exit code, printing exactly the word or exactly the JSON object with stderr empty, and writes nothing
  Scenario: TBD-pair-agent-down - SSH works and both sides agree, but the agent does not answer, refuses the token, or answers unclassifiably
    - WHEN Run the status check
    - THEN It answers unreachable (12) with route agent, mismatch (11) with by agent and no keys, or unmeasured (13), and writes nothing
  Scenario: TBD-pair-status-half - One side committed and the other absent, the server side only or the fleet side only
    - WHEN Run the status check, with and without an agent URL, and with one that differs from the committed one
    - THEN It answers mismatch (11) with keys naming only CCRC_AGENT_TOKEN, compares no expected address, and writes nothing
  Scenario: TBD-pair-status-unreadable - The server side, the fleet side or the pending record cannot be read
    - WHEN Run the status check
    - THEN It answers exactly unmeasured (13) and writes nothing
- TBD-pair-addresses - Compare the addresses with trusted expected values
  Body: The pairing status check SHALL compare the fleet box's server URL with the server's effective origin or an explicit server URL, and the server box's agent URL with an explicit agent URL, SHALL answer unmeasured before sending the token anywhere when that evidence is missing, and SHALL write nothing on either box.
  code: `ccd/ccrc#_pair_status`
  Scenario: TBD-pair-status-evidence - Both sides complete and agreeing, with no agent URL, or no origin and no server URL
    - WHEN Run the status check
    - THEN It answers unmeasured (13), sends the token nowhere, and writes nothing
  Scenario: TBD-pair-status-address - Both sides complete, with a server URL or an agent URL differing from its expected value
    - WHEN Run the status check
    - THEN It answers mismatch (11) with keys naming that key, sends the token nowhere, and writes nothing
- TBD-pair-transport - Present the token only over a verified wss link
  Body: The pairing status check and the pairing step SHALL present the token only over wss verified on that connection's own TLS handshake, SHALL follow no redirect and use no proxy, and SHALL answer unmeasured with nothing sent for any ws endpoint or unproven channel.
  code: `ccd/ccrc#_pair_status`
  Scenario: TBD-pair-transport-plain - A complete, agreeing pair whose agent endpoint is plaintext ws on another host
    - WHEN Run the status check, then the pairing step
    - THEN Each answers unmeasured (13) with no name lookup, connect or network tool call observed by the fixture, the step generates no token, and nothing is written
  Scenario: TBD-pair-transport-redirect - An agent endpoint that answers the upgrade with a redirect, with a proxy set
    - WHEN Run the status check
    - THEN It answers unmeasured (13), and the redirect's target and the proxy see no connection
  Scenario: TBD-pair-transport-unproven - A wss agent whose certificate the store does not trust, or that names another host
    - WHEN Run the status check, then the pairing step on an empty install
    - THEN Each answers unmeasured (13), no token is made or sent, and nothing is written
  Scenario: TBD-pair-transport-loopback - A ws agent endpoint on 127.0.0.1, standing for an SSH local forward made by hand
    - WHEN Run the status check
    - THEN It answers unmeasured (13), the endpoint sees no hello frame, and both boxes' files are byte-identical
  Scenario: TBD-pair-transport-kept - A pairing over wss with a certificate the trust store holds
    - WHEN Run the status check
    - THEN It answers exactly paired (0), and both boxes' files are byte-identical
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The operator manual documents the two read-only verbs, their words, exit codes and JSON form in the implementation pull request.
```
