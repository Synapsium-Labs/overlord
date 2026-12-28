---
format: promise-requirement@0.1.0
id: HPAIR-4
capability: host-pairing
status: live
---
### Requirement: HPAIR-4 - Present the token only over a verified wss link

The pairing status check and the pairing step SHALL present the token only over wss verified on that connection's own TLS handshake, SHALL follow no redirect and use no proxy, and SHALL answer unmeasured with nothing sent for any ws endpoint or unproven channel.

code: `ccd/ccrc#_pair_status`

#### Scenario: OVD-S123 - A complete, agreeing pair whose agent endpoint is plaintext ws on another host
- WHEN Run the status check, then the pairing step
- THEN Each answers unmeasured (13) with no name lookup, connect or network tool call observed by the fixture, the step generates no token, and nothing is written

#### Scenario: OVD-S124 - An agent endpoint that answers the upgrade with a redirect, with a proxy set
- WHEN Run the status check
- THEN It answers unmeasured (13), and the redirect's target and the proxy see no connection

#### Scenario: OVD-S125 - A wss agent whose certificate the store does not trust, or that names another host
- WHEN Run the status check, then the pairing step on an empty install
- THEN Each answers unmeasured (13), no token is made or sent, and nothing is written

#### Scenario: OVD-S126 - A ws agent endpoint on 127.0.0.1, standing for an SSH local forward made by hand
- WHEN Run the status check
- THEN It answers unmeasured (13), the endpoint sees no hello frame, and both boxes' files are byte-identical

#### Scenario: OVD-S127 - A pairing over wss with a certificate the trust store holds
- WHEN Run the status check
- THEN It answers exactly paired (0), and both boxes' files are byte-identical
