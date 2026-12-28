```promise-delta
item: none
cause: delivery
summary: Verify console access without requiring public DNS.

capability: console-address
title: Guide private and public console access
id prefix: OADR
workspaces: desktop
purpose: Choose and verify a console address without unnecessary DNS setup.
out of scope:
 - Router configuration, new provider writers, public Fleet endpoints and origin migration.
### Requirements to add
- TBD-access - Guide private and public console access
  Body: Setup SHALL keep local access private, guide approved public access through the existing exposure owner and verify the console before changing the saved address.
  code: `desktop/console-address.cjs#planAddress`
  Scenario: TBD-private - Local Server or existing private HTTPS address
    - WHEN Connect from Desktop
    - THEN No public lookup or exposure change is initiated by setup and Fleet placement is unchanged
  Scenario: TBD-public - An operator requests DuckDNS
    - WHEN Preview and approve public access
    - THEN The existing exposure flow owns changes and discloses pending steps without disclosing credentials
  Scenario: TBD-records - A dedicated domain and confirmed target
    - WHEN Inspect the DNS instructions
    - THEN Copyable records describe only confirmed destinations and conflicts are reported without writes
  Scenario: TBD-check - DNS, routing, certificate or sign-in checks fail
    - WHEN Retry verification
    - THEN The failing step and remedy are shown, changes are not repeated and the prior address remains usable
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- add: docs/promise/usage/console-address/access.md
```
