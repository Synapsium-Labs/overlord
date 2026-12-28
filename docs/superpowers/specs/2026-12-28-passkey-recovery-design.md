# Keep a way back into Security after losing a passkey

[Issue #5892](https://github.com/Synapsium-Labs/overlord/issues/5892) · [Delivery plan](../plans/2026-12-28-passkey-recovery.md) · [Authenticator review #5889](https://github.com/Synapsium-Labs/overlord/issues/5889)

## The decision

Keep [Settings decision D8, section 5.5](2026-10-18-settings-redesign-design.md) and [task R2s](../plans/2026-10-18-settings-redesign.md). Adding and revoking a key require recent confirmation on the same session. The [current lost-device instructions](../../manual/README.md) ask the operator to revoke the missing key before rotating the passphrase. Someone who lost their only key would be unable to confirm that first action.

Prove a protected replacement path before enforcing D8. This draft defines what that path must guarantee. It does not authorize a host command, a change to an installation or a relaxation of any sign-in rule.

## What the operator does

1. **Use another key.** In Security, offer the ordinary confirmation with another registered key first. Show a key's label and last use when available. Avoid promises about which physical device holds a synced credential. Explain that revoking a key affects every copy and that ending an existing session is a separate action.
2. **Check this address.** If registration cannot work at the current address, explain how to check the original console address. Leave keys and network settings alone. A broken address or unsupported browser does not establish loss.
3. **Replace the only lost key.** When no other key works, explain the need for independent operator verification on the host running the console. Show which credential would be retired, what remains protected and which sessions will end. Give the operator a chance to cancel before committing. Do not ask for host credentials in the browser.
4. **Verify the replacement.** Register the new key into temporary state and require a fresh user-verified assertion from it. Confirm the exact replacement with the host operator. Retire the selected key and promote its replacement together. End existing console sessions, invalidate outstanding challenges and require ordinary sign-in. Instruct the operator to review active access and rotate a compromised passphrase separately.

For a planned removal, verify an independent remaining route first. A successful assertion with the key about to be removed cannot prove that another key works. If no independent route can be verified, guide the operator to add a second key. Never automatically remove the last key.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: passkey-recovery

capability: passkey-recovery
title: Protect passkey changes and recover a lost key
id prefix: KEYREC
workspaces: server, shared, pwa
purpose: Preserve access while confirming passkey changes and replacing a lost credential.
out of scope:
 - Changing console exposure, provider accounts, passphrase policy or authenticator app policy.
 - Disabling authentication, issuing general recovery sessions or replacing a host administrator.
manual: none - Revise the existing lost-device and passkey sections of the operator manual before release.
```

## Authority and interruption

The domain decides which transitions are legal from the current credential set, generation, purpose and proof freshness. The application coordinates confirmation, replacement and revocation. Existing WebAuthn, session and credential stores stay behind adapters. No parallel sign-in service.

- Reuse the existing five-minute window. Before the first key, use the existing passphrase confirmation only when the server measures an empty credential store. Once a key exists, retain the passkey rule. Unknown state is a refusal. Check registration at start and finish, including the issuing session and credential generation. Recheck revocation at commit. Reject changed targets, stale proofs and crossed ceremonies.
- A host approval must come from an operator boundary independent of managed workloads and browser sessions. A terminal prompt, file accessible to the service account or caller-supplied identity alone is insufficient. Require the current passphrase and any enrolled additional passphrase protection as well. Never substitute an app code or a recovery code for required passkey confirmation on ordinary operations.
- Limit replacement authority to one identified credential on one console, the initiating browser, approved origin, current generation and exact replacement. Bind final host confirmation to the verified replacement. Give the transaction a single use and a maximum lifetime of five minutes. No general step-up, account access, passphrase reset or session issuance. Reject concurrent or stale commits. A staged credential cannot sign in.
- Expiry or cancellation before commit discards staged material without changing the active set. Warn that the lost key remains valid until revocation. On uncertain completion, reconcile from durable state before attempting another change. Block privileged use during incomplete invalidation, including active sockets and artifact capabilities. Never restore a retired key on restart.
- Notify the operator independently of the initiating browser on initiation and completion. Record the outcome without credential material, transaction references or browser secrets. Review [NIST SP 800-63B, authenticator management](https://pages.nist.gov/800-63-4/sp800-63b.html) for recovery and notification considerations.

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-independent | A session, machine token or managed shell alone | It requests replacement | No replacement authority is issued |
| TBD-isolated | A staged key and a valid replacement transaction | They are presented for sign-in, step-up or another target | All are refused without changing credentials |
| TBD-replace | The selected lost key, verified replacement and final host approval | Two commits race | One replacement succeeds, old access ends and no session is issued |
| TBD-interrupt | Replacement is interrupted | The service restarts before or during commit | It preserves the original set before commit or completes reconciliation before access |
| TBD-first | A verified empty store and fresh same-session passphrase confirmation | The first key is registered | It succeeds only for the original live session and current generation |
| TBD-expire | A registration started with fresh confirmation | Its window expires or the session changes | Finish refuses without storing a key |
| TBD-last | A key is selected for removal | An independent remaining route has not been verified | Removal stops and the operator sees how to keep access |
| TBD-return | A change requires confirmation | The operator confirms or returns from interruption | No action is replayed and a new tap is required |

## Open decisions before implementation

Require security and host-owner review of operator verification, independent notification, transaction binding, durable invalidation and restore. Demonstrate failure handling on supported single-host and split installations. Resolve legacy clients and installations without an independent operator boundary. Preserve the current working path until the replacement path is verified. Loss of every proof, including the passphrase, requires separate review. No host or installer implementation is included here.
