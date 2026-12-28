---
format: promise-requirement@0.1.0
id: OGST-1
capability: guided-setup
status: live
---
### Requirement: OGST-1 - Review and apply a host plan

The local installer SHALL preview verified roles, apply only approved changes, recheck partial work on retry and isolate provisioning from remote console content.

code: `desktop/guided-setup.cjs#planSetup`

#### Scenario: OVD-S85 - Existing console or any supported placement in the table
- WHEN Choose destinations
- THEN Connect performs no provisioning and new setup previews exactly one role per distinct host

#### Scenario: OVD-S86 - Unknown or changed identity, unsupported host, missing route, conflicting role or stale plan
- WHEN Check or apply
- THEN Identify the affected machine and block writes until the issue is resolved and the plan approved

#### Scenario: OVD-S87 - Approved combined or split placement
- WHEN Run setup
- THEN Each host receives its approved role through the existing installer and only a verified healthy console is offered for sign-in

#### Scenario: OVD-S88 - One host succeeded and another disconnected during setup
- WHEN Cancel or retry after reconnecting
- THEN Report partial state, reconcile uncertain operations and apply only approved outstanding changes without replacing credentials

#### Scenario: OVD-S89 - Untrusted console content or hostile inputs
- WHEN Attempt to access provisioning or inspect diagnostics
- THEN No arbitrary commands run, credentials stay private and SSH ends with setup
