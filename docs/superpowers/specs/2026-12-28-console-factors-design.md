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

## Authority and refusal decisions

These are proposed enforcement points. Each row needs a positive test and a refusal test before activation.

| Operation and existing boundary | Required authority | What must fail closed |
| --- | --- | --- |
| Passphrase login in `server/src/server.ts` | Current passphrase and, when enrolled, a consumed second proof in the same transaction | Do not call `authStore.create` on partial success. Recheck both passphrase and factor generations after asynchronous work. |
| Passkey assertion in `server.ts` | Existing verified user assertion against a still-enrolled credential and current challenge | Invalidate outstanding challenges on protection changes. Never let a pending login or recovery ticket authorize this path. |
| Session use in `auth/gate.ts` and `auth/sessions.ts` | Check both generations before `verifyMeasured` updates last use and wherever `livenessOf` authorizes continued access | Expire stale cookies. An idle refresh never refreshes step-up. Logout and revocation remain available without an additional proof. |
| Artifact capabilities in `artifacts/liveness.ts` and WebSocket connections | Require current session authority on capability use and socket upgrade. Invalidate active connections when protection changes. | An unreadable generation ends capability access. Test an already connected client during rotation, including pending writes. |
| Same-session confirmation in `auth/stepup.ts` | Existing passkey rule takes priority. Only when the store is readable and empty may passphrase plus any required app proof stamp the requesting session. | Refuse a changed session, changed credential set or unreadable store before stamping. Never issue another cookie. |
| Passkey registration and deletion in `server.ts` | Require fresh same-session confirmation for every operator, including first registration and last removal. Bind registration to the initiating session, purpose and credential generation. | Recheck authority at finish. A recovery ticket cannot manage keys. Verify another usable sign-in path before removing the last key. |
| Authenticator setup, removal and code rotation | Fresh same-session confirmation and current generation, plus verified replacement and saved-code proof when replacing | Serialize commits with passkey changes. Refuse crossed transactions and invalidate prior sessions and challenges on commit. |
| Lost-device recovery | Current passphrase and atomic exchange of one unused code for replacement-only authority | No console session, step-up or passkey changes. Cancellation burns the exchanged code and leaves old protection active. |
| Host passphrase reset in `auth/secret.ts` and `ccd/ccrc` | Host authority rotates the passphrase generation only | Preserve active factor policy and passkeys. Refuse a reset that would erase protected state. No online all-methods-lost shortcut. |
| Machine credentials in `auth/gate.ts` | Existing route-specific machine authority only | No machine token, provider credential or attribution header grants console access or factor management. |
| Startup, restore and configuration changes | Verify active protection against separately held durable state before serving requests | Refuse to serve an enrolled installation with authentication disabled, incompatible binaries or stale restored state. Require host reconciliation when the state cannot be established. |

## Prerequisites for activation

**Existing credentials.** Require a separate reviewed passkey change before enabling app enrolment. Reuse the existing confirmation window and passkey priority. At activation, ask the operator to review each registered key and prove possession of each retained key. Allow explicit removal through the protected flow. Never silently discard a key. Restart review if the set changes. If the only key is lost, direct the operator to protected host recovery. Neither a session nor an app code can replace that key.

**Limited attempts.** Require the configured origin on every new proof and recovery submission, including requests without a session. Reveal no factor state before passphrase verification or authenticated access. Give a login challenge two minutes and a setup or replacement transaction ten minutes, capped by any earlier authority expiry. Persist failure budgets across challenges, clients and restarts. Count concurrent attempts before verification. After five wrong app codes, pause that method for fifteen minutes. After ten consecutive failures, require a verified independent method or host recovery to reopen it. Limit recovery attempts separately with the same thresholds. Never reset a budget on passphrase success alone. Preserve independent passkey access. Notify the operator of repeated failures after passphrase verification, factor changes and recovery use without disclosing codes. Explain how to correct a clock error or use recovery without accepting a previously used counter.

**Host boundary.** Protect key custody from workloads running under the server account. File permissions shared with those workloads cannot provide that separation. Deny session access to factor files and administrative commands and require an isolated custody mechanism before offering setup. Require an operator-only local recovery procedure outside managed sessions with explicit confirmation, audit, revocation and fresh sign-in. Never issue a browser session from that procedure. Refuse to disable console authentication while enrolled.

**Update and restore.** Require an activation format that older readers reject and prevent legacy writers from replacing enrolled state. Test explicit rollback, failed update restoration and watchdog rollback. Keep a minimal, non-sensitive liveness response available while privileged access is blocked. Retire sessions missing the required generation. Exclude factor state from ordinary coordination backups. A full disk restore cannot be detected from that disk alone. Require an independent current generation and consumption record or block activation. Restored state must be reconciled before access, including attempts, spent codes and accepted counters.

These are design requirements. The supported custody mechanism, independent state storage, host recovery procedure and compatibility interlock still require review and evidence before implementation.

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
| TBD-factor-budget | Repeated incorrect proofs across clients, restarts and new challenges | A threshold is reached | Only the exhausted method pauses or locks and the operator receives a safe notice |
| TBD-factor-inventory | An operator has reviewed the current key set | A credential changes before activation | Activation stops until every retained key is verified again |
| TBD-factor-restore | An old backup or incompatible update is presented | The service starts | Liveness remains available but no privileged access resumes from stale state |

## Review gates

Before implementation, review storage and key custody, downgrade and backup protection, session invalidation ordering, challenge lifetimes, rate limits, library choice and every alternate credential path including host recovery and the CLI. Require a separate specification revision for any unresolved contract. Before release require adversarial concurrency, interruption and restore tests using disposable data, accessible phone and desktop flows, and an independent security review.

Reference material: [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) and [NIST SP 800-63B, authenticator management and recovery](https://pages.nist.gov/800-63-4/sp800-63b.html).
