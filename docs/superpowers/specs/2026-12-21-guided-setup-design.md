# Guided local and remote setup

[Issue #5530](https://github.com/Synapsium-Labs/overlord/issues/5530) · [Vision revision 13](https://github.com/Synapsium-Labs/overlord-vision/pull/26) · [Delivery plan](../plans/2026-12-21-guided-setup.md)

## Experience

Launch one setup from the desktop distribution. Offer **Connect to an existing console** or **Set up Overlord**. Connecting uses the ordinary desktop sign-in flow without probing hosts. Desktop stays on the computer running setup. Removing it never tears down services. Allow setup to be reopened after an interruption.

For a new installation, start with Server and Fleet together. Describe Server as the console and Fleet as the machine that runs work. Offer this computer only where the backend installer supports it. Otherwise explain why and offer a remote host. Selecting **Separate hosts** reveals independent destinations. Each can be local or an SSH destination with user, hostname, optional port and local authentication choice. Support an existing SSH agent or a selected local identity. Use a trusted native prompt for unlocking it. Do not ask for private key contents. Coordinators are managed after sign-in.

| Server | Fleet | Reviewed actions |
| --- | --- | --- |
| Here | Here | One local install with role both |
| A | A | One SSH install with role both |
| Here | B | Local server and remote fleet |
| A | Here | Remote server and local fleet |
| A | B | Separate remote server and remote fleet |

Resolve duplicate host identities before planning. Ask the operator to resolve ambiguous aliases or accounts. Show one row per confirmed machine with address, identity, role, verified release, current state, applicable changes, service privileges, network requirements and checks. The same verified release must be available on every destination. Require a usable protected route from Desktop to Server and, for split hosts, from Server to Fleet. An SSH login alone does not establish either route. Explain missing prerequisites and allow correction. Never silently expose a listener, open firewall ports or weaken access controls.

## Authority and recovery

- Run setup in a trusted local process isolated from all remote console content. Give the console no access to SSH, credentials, arbitrary commands or local paths. Use typed operations and fixed commands. Reject option injection, shell fragments and unsafe destinations. No agent forwarding. No secrets in arguments, logs, previews, diagnostic exports or retry records.
- Before connecting, ask permission to check the listed hosts. Check known host identities. Require confirmation of an independently verified fingerprint for a new host and stop on a changed key. Probe support, permissions, reachability, installed roles, versions and existing configuration without changing target state. Stop on role conflicts, unknown ownership, incompatible versions or ambiguous existing pairing. Never repurpose an existing installation.
- Ask for explicit approval of the resulting plan before writes. Recheck identity and inventory at apply time. Invalidate approval on drift. Show any required elevation on the affected host. On cancellation stop scheduling changes, finish or reconcile any in-flight operation and report its state.
- Delegate all role and release changes to the existing bootstrap, install and update commands. Use their verification requirements. Only the installer writes CCRC_ROLE. Pair split hosts through the supported configuration owners with a protected credential channel and authenticated encrypted transport. Preserve an existing valid pairing. Block before changes if a required configuration operation is unavailable. No second configuration writer. Optional presets must wait for the installer-owned settings interface tracked in [#4881](https://github.com/Synapsium-Labs/overlord/issues/4881).
- Report each role separately. Check version, role, doctor, client reachability and for split hosts an authenticated Fleet health check from Server. Close provisioning connections on completion, failure or cancellation. Runtime operations use the existing restricted agent protocol. On failure show completed, failed, uncertain and pending steps with a remedy. Retry rechecks actual state and previews only missing work. Preserve existing services, data and credentials. Never automatically uninstall a partially successful host.
- Only report success after all checks pass. Open the verified console address with normal sign-in. No reusable SSH credentials are retained by Overlord.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: guided-setup

capability: guided-setup
title: Set up Server and Fleet locally or over SSH
id prefix: OGST
workspaces: desktop
purpose: Place Server and Fleet together or separately through one reviewed installation.
out of scope:
 - Hosting multiple independent fleets, migrating an existing role, credential storage and public network provisioning.
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-place | Existing console or any supported placement in the table | Choose destinations | Connect performs no provisioning and new setup previews exactly one role per distinct host |
| TBD-trust | Unknown or changed identity, unsupported host, missing route, conflicting role or stale plan | Check or apply | Identify the affected machine and block writes until the issue is resolved and the plan approved |
| TBD-apply | Approved combined or split placement | Run setup | Each host receives its approved role through the existing installer and only a verified healthy console is offered for sign-in |
| TBD-resume | One host succeeded and another disconnected during setup | Cancel or retry after reconnecting | Report partial state, reconcile uncertain operations and apply only approved outstanding changes without replacing credentials |
| TBD-isolate | Untrusted console content or hostile inputs | Attempt to access provisioning or inspect diagnostics | No arbitrary commands run, credentials stay private and SSH ends with setup |

## Where things stand

### Agreed

Retain the independent Desktop path from [#5527](https://github.com/Synapsium-Labs/overlord/issues/5527). Run the same installer for local and remote roles.

### Waiting on you

No product decision is pending. Prove protected unattended pairing with the installation owners before enabling split deployment.

### Later

Consider presets after the shared installer accepts them. Role migration and provisioning network infrastructure require separate decisions.
