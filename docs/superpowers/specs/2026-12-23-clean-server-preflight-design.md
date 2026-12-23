# Check the Server to Fleet route before installation

[Issue #5692](https://github.com/Synapsium-Labs/overlord/issues/5692) · Vision revision 29 · [Delivery plan](../plans/2026-12-23-clean-server-preflight.md)

## Experience

When Server and Fleet are on different machines, Desktop may reach both while Server cannot reach Fleet. Before offering to install, setup checks the connection from Server under the account that will perform pairing. A fresh Server can do this without installing Overlord or fetching anything. The operator sees which route needs attention. No SSH check is added to an existing console connection or a combined local installation.

This extends [host pairing](2026-12-21-host-pairing-design.md) for [guided setup](2026-12-21-guided-setup-design.md). The installed CLI keeps its existing two preflight answers. The bootstrap adds a separate check that can guide an operator to a terminal before the CLI exists. Neither a failed check nor a terminal instruction authorizes installation.

## Bootstrap contract

Run `bash -s -- --pair-preflight DEST --json` on Server with the packaged `install.sh` as the script. Also support the same arguments when run as a file. Recognize this mode before checkout detection, survey, temporary files, prompts, downloads or escalation. It must work under macOS Bash 3.2. Reject extra arguments, repeated options, installation flags and malformed destinations with exit 2 before external calls. Accept a single DNS name, IPv4 address or SSH alias with an optional account prefix, at most 255 ASCII bytes in total. Use the safe host and account grammar of Desktop destinations, with no option prefixes, paths, shell syntax, whitespace or inline ports. Resolve alternate ports through Server's SSH configuration.

Emit one JSON object and a newline. Keep stderr empty for classified results. Reject unknown shapes in the caller. Never relay raw SSH output or executable text from a host into Desktop.

| Exit | Exact fields | Meaning |
| --- | --- | --- |
| 0 | `preflight: reachable`, `identity`, `account`, `hostKey` | A strict connection ran the read-only identity probe. |
| 12 | `preflight: unreachable` | The route failed, including changed or revoked keys and ambiguous authentication failures. No acceptance command. |
| 13 | `preflight: unmeasured` | Missing prerequisite, ambiguous identity, unsafe socket or unsupported path. Block here. |
| 14 | `preflight: needs-terminal`, `reason: first-contact`, `offeredKey` | This SHA256 fingerprint is untrusted. Verify it independently in the operator's terminal. |
| 14 | `preflight: needs-terminal`, `reason: locked-key`, `hostKey` | Host verification succeeded. Unlock the account key on Server and recheck. |

Use the same machine identity sources as Desktop inventory, Linux machine-id or Apple Silicon IOPlatformUUID. Return only the validated canonical identifier, effective Fleet login and verified SSH host key fingerprint (SHA256). Keep this evidence in memory. Require exactly one well-formed answer. A route to another machine or account cannot stand in for the intended Fleet even when both accept SSH. The later Desktop adapter must compare these values against independent Fleet inventory and trust evidence at preview and again before any write. A mismatch, missing evidence, expired connection, cancellation or drift blocks the plan until checked and approved again.

## Trust and terminal steps

This follow-up replaces the installed pairing step's first-match key lookup with one installer-owned policy for the installed and portable checks. Preserve the installed preflight's public answers. Resolve the actual host, port and HostKeyAlias before selecting trust evidence. Use strict host key verification, batch authentication, no SSH agent access or forwarding, no X11 or port forwarding, no local command, no host key updates and no ordinary shared connection. Set `ControlPath=none` and `ControlMaster=no` for every direct exchange, including those made under an SSH alias. Bound connection and probe time. Derive the fingerprint from the key verified for this route. A stale entry under the input alias or an arbitrary first key in a list is insufficient. Never accept a network scan as proof. If the verified key cannot be identified, refuse. The probe reads only machine and login identity. Require the returned login to match the effective user from `ssh -G`. No settings, credentials or pairing state are read by the probe. The read-only guarantee covers installer commands. The remote account's normal login hooks can still run.

For a demonstrably new host, instruct the operator to verify the fingerprint independently before accepting it from their own terminal on Server. Never offer acceptance for a changed key or a generic verification error. For a proven locked key, use the [pairing master safeguards](2026-12-22-host-pairing-control-path-design.md) including the private directory, route binding, measured byte limit, same-user warning and five-minute idle limit. Only the operator opens that connection. The rerun may use only that pairing socket to read machine and login identity.

A reused connection performs no new key exchange. Neither its path nor a successful `ssh -O check` proves a fingerprint. On each rerun make a separate, bounded, strict exchange to the same effective destination with connection sharing and all credential methods disabled. Verify the actual negotiated key against the same trust sources as the operator's command. Pin identical user and global trust sources for the direct probe and terminal commands. Require evidence of the client's actual key verification, never just a successful process exit or the key offered by the peer. Run no remote command during this exchange even if the server permits unauthenticated access. An authentication denial alone proves nothing. Require positive host verification before accepting the route fingerprint. Refuse any changed or revoked key even if the old socket still responds.

The fingerprint describes the current route. It does not attest to the master's original handshake. Trust the operator and processes under that same account to open only the instructed master. Show this limitation in the terminal guidance. Require the same route fingerprint as at handoff, plus an independent match on Fleet identity and account before proceeding. The caller (Desktop in guided setup) keeps the destination and expected fingerprint in memory across bootstrap invocations. On first contact it keeps the untrusted offeredKey solely for comparison. On a locked key it keeps the verified hostKey. Require an exact match with the next verified hostKey, including when first contact leads to a locked key. Refuse a mismatch before offering further instructions or writes. If the original evidence is unavailable, ask the operator to close the old master and repeat the handoff. The installed CLI must independently reverify the current route and compare it with the recorded fingerprint on resume. It cannot rely on Desktop memory. Explain how to close it on cancellation. Pairing closes it on completion. If it expires, repeat the check and terminal step as necessary.

The bootstrap never creates or edits files on either host, opens a persistent connection, forwards keys, asks for a secret, runs connect or installs a role. The operator's separate trust and unlock steps are explicit. Render terminal instructions from validated local data and the installer-owned command format. Never run an instruction automatically. Another successful check is mandatory after either handoff.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: host-pairing
```

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-clean-route | Fresh Linux and Apple Silicon Server accounts without ccrc | Run the packaged bootstrap as a file and over stdin against a trusted Fleet alias | Return 0 and verified machine, account and effective key evidence without installing, prompting or changing either home |
| TBD-route-refusal | A changed or revoked key, refused connection, timeout or ambiguous SSH denial | Check the route | Return 12 without an acceptance command, raw diagnostics or writes |
| TBD-route-terminal | Confirmed first contact or a locked key with a supported private socket | Check, perform the indicated terminal step and check again | Return 14 with the correct reason, then 0 only after a verified connection using the intended identity |
| TBD-route-unmeasured | Unsafe or overlong locked-key socket, unavailable tool, malformed probe reply or ambiguous key evidence | Check the route | Return 13 without a handoff, secret disclosure or writes |
| TBD-route-isolation | Invalid input, hostile SSH configuration for forwarding or an unrelated master | Invoke preflight | Reject invalid arguments before IO and keep valid checks isolated from forwarding, agents and unrelated masters |

## Where things stand

### Agreed

The route must be verified before either installation. Only the bootstrap gains new outcomes. A changed key always stops setup.

### Waiting on you

None.

### Later

Desktop rendering, comparison with both inventory snapshots and approval revalidation belong to the guided setup integration. Keep split installation unavailable until those checks and pairing are proven together.
