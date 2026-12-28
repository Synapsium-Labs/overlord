---
format: promise-requirement@0.1.0
id: OADR-1
capability: console-address
status: live
---
### Requirement: OADR-1 - Guide private and public console access

Setup SHALL keep local access private, guide approved public access through the existing exposure owner and verify the console before changing the saved address.

code: `desktop/console-address.cjs#planAddress`

#### Scenario: OVD-S90 - Local Server or existing private HTTPS address
- WHEN Connect from Desktop
- THEN No public lookup or exposure change is initiated by setup and Fleet placement is unchanged

#### Scenario: OVD-S91 - An operator requests DuckDNS
- WHEN Preview and approve public access
- THEN The existing exposure flow owns changes and discloses pending steps without disclosing credentials

#### Scenario: OVD-S92 - A dedicated domain and confirmed target
- WHEN Inspect the DNS instructions
- THEN Copyable records describe only confirmed destinations and conflicts are reported without writes

#### Scenario: OVD-S93 - DNS, routing, certificate or sign-in checks fail
- WHEN Retry verification
- THEN The failing step and remedy are shown, changes are not repeated and the prior address remains usable
