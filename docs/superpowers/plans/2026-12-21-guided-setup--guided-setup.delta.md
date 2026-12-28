```promise-delta
item: none
cause: delivery
summary: Guide setup across supported local and remote hosts.

capability: guided-setup
title: Set up Server and Fleet locally or over SSH
id prefix: OGST
workspaces: desktop
purpose: Place Server and Fleet together or separately through one reviewed installation.
out of scope:
 - Hosting multiple independent fleets, migrating an existing role, credential storage and public network provisioning.
### Requirements to add
- TBD-setup - Review and apply a host plan
  Body: The local installer SHALL preview verified roles, apply only approved changes, recheck partial work on retry and isolate provisioning from remote console content.
  code: `desktop/guided-setup.cjs#planSetup`
  Scenario: TBD-place - Existing console or any supported placement in the table
    - WHEN Choose destinations
    - THEN Connect performs no provisioning and new setup previews exactly one role per distinct host
  Scenario: TBD-trust - Unknown or changed identity, unsupported host, missing route, conflicting role or stale plan
    - WHEN Check or apply
    - THEN Identify the affected machine and block writes until the issue is resolved and the plan approved
  Scenario: TBD-apply - Approved combined or split placement
    - WHEN Run setup
    - THEN Each host receives its approved role through the existing installer and only a verified healthy console is offered for sign-in
  Scenario: TBD-resume - One host succeeded and another disconnected during setup
    - WHEN Cancel or retry after reconnecting
    - THEN Report partial state, reconcile uncertain operations and apply only approved outstanding changes without replacing credentials
  Scenario: TBD-isolate - Untrusted console content or hostile inputs
    - WHEN Attempt to access provisioning or inspect diagnostics
    - THEN No arbitrary commands run, credentials stay private and SSH ends with setup
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- add: docs/promise/usage/guided-setup/setup.md
```
