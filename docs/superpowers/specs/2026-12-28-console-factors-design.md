# Protect passphrase sign-in and recover a lost authenticator

[Issue #5889](https://github.com/Synapsium-Labs/overlord/issues/5889) · [Security delivery plan](../plans/2026-12-28-console-factors.md) · [First account setup](https://github.com/Synapsium-Labs/overlord/issues/5887)

## Decision for review

Offer an authenticator app as a second factor for the console passphrase. Keep verified passkeys and user-verifying security keys available independently. Explain that typing a code into a fraudulent site can expose it. Recommend a passkey where available. Never ask for a provider's second factor. Existing installations retain their current policy until the operator completes enrolment.

This proposal needs explicit security review before any implementation. No live settings, credentials or recovery operations are part of the proposal.

## Operator journey

In Security, show current protection and the last verified recovery preparation. Start with “Add authenticator app”. Ask for fresh same-session verification using today's strongest required method. Show a locally generated QR image and an accessible manual key in a temporary view. On one device offer manual entry without putting a secret into a browser address or clipboard automatically. Explain that the key must stay private. Confirm a code, present one set of recovery codes and require proof of saving one before enabling. Consume that code. Explain how many remain. Cancel, timeout or an interrupted handoff leaves the previous protection in force. On uncertain completion read the authoritative state instead of submitting again.

On return, passphrase users see one labelled six-digit field, with paste support and a clear way to use a passkey or start recovery. A password alone cannot create a session after activation. A working passkey does not prompt for a time code as well. For a lost phone, prefer another enrolled passkey. Otherwise require the passphrase and an unused recovery code. Recovery permits only replacing the missing authenticator and saving new recovery codes. Require a normal fresh sign-in afterwards. Never sign the user straight into the console from recovery.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: console-factors

capability: console-factors
title: Authenticator and recovery protection
id prefix: CFACTOR
workspaces: server, shared, pwa
purpose: Require a verified second factor for enrolled passphrase users and constrain lost-device recovery.
out of scope:
 - Provider sign-in, changes to network access, new administrative roles and unattended recovery.
manual: none - Update the existing console security and lost-device manual in place before exposing enrolment.
```

## Boundaries and invariants

- The domain owns factor state, permitted transitions, expiry and replay rules. The application coordinates login, same-session verification, factor changes and a separate recovery transaction. Adapters handle a reviewed TOTP library, clock, secure randomness, protected storage, local QR rendering and the existing session store. No cryptographic implementation in UI code.
- Use a unique random seed per enrolment with a reviewed RFC 6238 implementation. Require six digits, a 30-second step and at most one adjacent step either side. Atomically accept only a matching counter newer than the last consumed counter for that factor generation. The activation code is spent. Persist across restart and reject clock regression. Test boundary times with an injected clock.
- A passphrase success for an enrolled operator produces only a short-lived, single-purpose challenge. Bind it to the initiating browser, origin, factor generation and requested operation. Enforce the existing origin and request protections at each step. Use opaque single-use references, never credentials in URLs. Preserve login throttling and bound factor and recovery failures across challenge renewal. Never reset a failed-attempt budget on partial success.
- Preserve the existing passkey requirement for sensitive account changes. Where passphrase verification is permitted and an authenticator is enrolled, require both factors for that verification. Do not create another session or extend the existing freshness period. Recheck current authority at commit. A recovery ticket is neither a session cookie nor proof of step-up.
- Issue independent high-entropy recovery codes from a secure generator. Retain only salted verifiers, with a minimum of 128 random bits per code before display encoding. Verify and consume in a single durable transaction. Rotation invalidates the entire previous set. Recovery cannot change a passphrase, replace a passkey, clear a hold or access provider credentials. Expired or interrupted recovery cannot restore a spent code. Preserve a documented, operator-controlled host recovery path if all methods are lost.
- Encrypt seeds with a separately protected key. Never derive that key from a session cookie or the stored passphrase verifier. Enrolment is unavailable without protected key storage. Bind active policy and factor generation durably. A missing or unreadable store on an enrolled installation must refuse passphrase login, never silently become an unenrolled installation. Require a tested rollback interlock before activation so older binaries cannot silently accept just a passphrase.
- Invalidate outstanding challenges and prior sessions when protection changes. Preserve passkey credentials. Serialize competing updates against the current generation. On uncertain storage or revocation outcomes, refuse new privileged access and reconcile before retrying. A restored backup must not reopen spent codes or stale sessions.
- Keep secrets, QR contents, submitted codes, passphrases and transaction handles out of logs, telemetry, exports, screenshots, browser history, caches and persistent UI state. Use no-store responses and generic failure messages. Audit event type and outcome without credential material. No third-party QR service.

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-factor-stage | A recently verified operator | Setup expires before proof of saving a code | Existing protection stays effective and temporary material expires |
| TBD-factor-commit | A valid setup code and proof of saving a recovery code | The operator confirms | Both proofs are spent, protection changes atomically and old sessions stop working |
| TBD-factor-login | An enrolled account | Passphrase succeeds but the second factor has not | No session or step-up exists and protected requests remain refused |
| TBD-factor-replay | Two concurrent submissions and a restart | Both try the same valid counter | Only one succeeds, including across restart and clock rollback |
| TBD-factor-policy | A passkey requirement and an enrolled authenticator | The user tries to substitute an app code | Only the existing permitted proof can satisfy that operation |
| TBD-factor-recover | Two browsers present the same recovery code with the passphrase | One exchanges it first | Only one replacement transaction exists and neither browser has console access |
| TBD-factor-rotate | The operator replaces a lost authenticator | The replacement is verified and committed | Old codes, seed, sessions and challenges fail and normal sign-in is required |
| TBD-factor-fault | An enrolled installation with a lost key or corrupted store | Login or downgrade is attempted | Passphrase-only access stays unavailable and recovery guidance is shown |
| TBD-factor-privacy | Synthetic enrolment and recovery on phone and desktop | The user completes or cancels each step | No sensitive value appears in persistent UI state, logs, exports or external requests |

## Review gates

Before implementation, review storage and key custody, downgrade and backup protection, session invalidation ordering, challenge lifetimes, rate limits, library choice and every alternate credential path including host recovery and the CLI. Require a separate specification revision for any unresolved contract. Before release require adversarial concurrency, interruption and restore tests using disposable data, accessible phone and desktop flows, and an independent security review.

Reference material: [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) and [NIST SP 800-63B, authenticator management and recovery](https://pages.nist.gov/800-63-4/sp800-63b.html).
