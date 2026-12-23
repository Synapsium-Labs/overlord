```promise-delta
item: none
cause: delivery
summary: Check the Server account's route to Fleet before either install, including on a fresh Server.

capability: host-pairing
### Requirements to add
- TBD-route-check - Check the Server to Fleet connection before installation
  Body: The packaged bootstrap SHALL check the intended Fleet from the Server account without installing or changing either home. It SHALL accept only a single safe destination and JSON mode, verify the current route independently of any connection master, and report identity, account and the negotiated verified host key only on a successful read. A terminal step SHALL authorize neither an installation nor a change in trust.
  code: `install.sh#pair_preflight`
  Scenario: TBD-clean-route - A clean Server and a trusted Fleet alias
    - WHEN The bootstrap checks the route as a file or over stdin
    - THEN It returns 0 with the actual Fleet identity, login and verified host key without changing either home
  Scenario: TBD-route-refusal - A changed or revoked key, refused connection, timeout or ambiguous denial
    - WHEN The bootstrap checks the route
    - THEN It returns 12 without offering acceptance or disclosing diagnostics
  Scenario: TBD-route-terminal - First contact or a proven locked identity with a supported private socket
    - WHEN The operator follows the terminal instructions and checks again
    - THEN The first check returns 14 with the reason and key evidence and the next returns 0 only on a verified route
  Scenario: TBD-route-unmeasured - An unavailable tool, unsafe socket, malformed probe response or ambiguous key evidence
    - WHEN The bootstrap checks the route
    - THEN It returns 13 without offering a handoff or writing anything
  Scenario: TBD-route-isolation - Invalid input, forwarding configuration or an unrelated master
    - WHEN The bootstrap receives the preflight arguments
    - THEN It rejects invalid arguments before external calls and isolates valid checks from forwarding, agents and unrelated masters
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The implementation pull request will document the preflight command and terminal steps in the operator manual.
```
