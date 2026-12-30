# Protect passphrase sign-in and recover a lost authenticator

[Issue #5889](https://github.com/Synapsium-Labs/overlord/issues/5889) · [Security delivery plan](../plans/2026-12-28-console-factors.md) · [First account setup](https://github.com/Synapsium-Labs/overlord/issues/5887)

## Decision for review

Offer an authenticator app as a second factor for the console passphrase. Keep verified passkeys and user-verifying security keys available independently. Explain that typing a code into a fraudulent site can expose it. Recommend a passkey where available. Never ask for a provider's second factor. Existing installations retain their current policy until the operator completes enrolment.

This proposal needs explicit security review before any implementation. No live settings, credentials or recovery operations are part of the proposal.

## Operator journey

In Security, show current protection and the last verified recovery preparation. Start with “Add authenticator app”. Ask for fresh same-session verification using today's strongest required method. Show a locally generated QR image and an accessible manual key in a temporary view. On one device offer manual entry without putting a secret into a browser address or clipboard automatically. Explain that the key must stay private. Confirm a code, present one set of recovery codes and require proof of saving one before enabling. Consume that code. Explain how many remain. Cancel, timeout or an interrupted handoff leaves the previous protection in force. On uncertain completion read the authoritative state instead of submitting again. Never redisplay a QR image, manual key or unsaved codes after interruption. If no commit occurred, discard the pending material and start again with fresh verification.

On return, passphrase users see one labelled six-digit field, with paste support and a clear way to use a passkey or start recovery. A password alone cannot create a session after activation. A working passkey does not prompt for a time code as well. For a lost phone, prefer another enrolled passkey. Where recovery is permitted, require the passphrase and an unused recovery code. The lost sole passkey case remains open below. Recovery permits only replacing the missing authenticator and saving new recovery codes. Require a normal fresh sign-in afterwards. Never sign the user straight into the console from recovery.

## Threat model and scope

A stolen passphrase must be insufficient for sign-in after activation. An anonymous caller must not exhaust recovery codes or their failure budget. A stolen live session retains its existing access until expiry or revocation, but possession of the cookie alone cannot change factors. Protect against an old backup reviving a spent proof. A time code can be relayed by a phishing site. A process able to change the server executable can change enforcement, even if the seed is held elsewhere.

The [passkey recovery specification](2026-12-28-passkey-recovery-design.md) governs key changes and host replacement, including its five-minute limit and independent operator confirmation. This design governs the authenticator. Neither recovery path grants authority over the other. Loss of both the only key and the app must have a reviewed resolution before enrolment is offered.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: console-factors

capability: console-factors
title: Authenticator and recovery protection
id prefix: CFACTOR
workspaces: server, shared, pwa, ccd, deploy
purpose: Require a verified second factor for enrolled passphrase users and constrain lost-device recovery.
out of scope:
 - Provider sign-in, changes to network access, new administrative roles and unattended recovery.
manual: none - Update the existing console security and lost-device manual in place before exposing enrolment.
```

## Boundaries and invariants

- The domain owns factor state, permitted transitions, expiry and replay rules. The application coordinates login, same-session verification, factor changes and a separate app recovery ticket. Adapters handle reviewed TOTP verification, clock, secure randomness, protected storage, local QR rendering and the existing session store. No cryptographic implementation in UI code.
- Use a unique random seed per enrolment with a reviewed RFC 6238 implementation. Require six digits, a 30-second step and at most one adjacent step either side. Atomically accept only a matching counter newer than the last consumed counter for that seed. The pending seed keeps its identity at activation. Commit its highest consumed counter with the seed, so neither activation nor a policy change can reset replay protection for that seed. Persist across restart and reject clock regression. Test boundary times with an injected clock.
- A passphrase success for an enrolled operator produces only a short-lived, single-purpose challenge. Bind it to the initiating browser, origin, all three revisions and requested operation. Enforce the existing origin and request protections at each step. Use opaque single-use references, never credentials in URLs. Preserve login throttling and bound factor and recovery failures across challenge renewal. Never reset a failed-attempt budget on partial success.
- Preserve the existing passkey requirement for sensitive account changes. Where passphrase verification is permitted and an authenticator is enrolled, require both factors for that verification. Do not create another session or extend the existing freshness period. Recheck current authority at commit. An app recovery ticket is neither a session cookie nor proof of step-up.
- Issue independent high-entropy recovery codes from a secure generator. Retain only salted verifiers, with a minimum of 128 random bits per code before display encoding. Verify and consume in a single durable transaction. For setup, replacement and code rotation, require proof of saving one new code and consume it at commit. Until then the new set is unusable. Commit retires every older set. Removal by any path retires all codes and pending replacements. Recovery cannot change a passphrase, replace a passkey, clear a hold or access provider credentials. An expired or interrupted app recovery ticket cannot restore a spent code. Preserve a documented, operator-controlled host recovery path if all methods are lost.
- Encrypt seeds with a separately protected key. Never derive that key from a session cookie or the stored passphrase verifier. Enrolment is unavailable without protected key storage. Bind active policy and factor generation durably. A missing or unreadable store on an enrolled installation must refuse passphrase login, never silently become an unenrolled installation. Require a tested rollback interlock before activation so older binaries cannot silently accept just a passphrase.
- Invalidate outstanding challenges on any revision change. End prior sessions on passphrase or factor generation changes and on host replacement of a lost passkey. Preserve passkey credentials. Serialize competing updates against all three revisions. On uncertain storage or revocation outcomes, refuse new privileged access and reconcile before retrying. A restored backup must not reopen spent codes or stale sessions.
- Keep secrets, QR contents, submitted codes, passphrases and transaction handles out of logs, telemetry, exports, screenshots, browser history, caches, persistent UI state and resumable state. Use no-store responses and generic failure messages. Audit event type and outcome without credential material. No third-party QR service.

## Ordering and authority

Distinguish the passphrase generation (host secret rotation), the passkey set revision (the credential generation in the passkey recovery specification, advanced on addition, removal or replacement) and the factor generation (authenticator or recovery set changes). Keep the replay counter with its seed even when only the recovery set changes. Bind sessions to the passphrase and factor generations. Bind transactions and confirmation stamps to all three revisions and recheck them at commit. Advance the affected revision and invalidate earlier transactions and stamps atomically. An ordinary passkey addition or removal leaves existing sessions intact. Host replacement of a lost key must revoke those sessions even when the two session generations are unchanged.

Host writers and server requests must share a commit order. Compare the expected revisions and consumption state under the same exclusive transaction before accepting a proof or writing credentials. A stale writer refuses and reads again. The storage mechanism and crash reconciliation still require review.

The remote exchange spends a recovery code and creates one app recovery ticket. It expires five minutes after exchange or when the issuing authority expires, whichever comes first. No refresh extends it. Bind the ticket to one active authenticator, one console, the initiating browser, the approved origin and all three revisions. Consume the ticket once, only for the specified replacement. Expiry, cancellation or a conflicting change ends that authority. A new attempt needs a different unused code.

## Authority and refusal decisions

These are proposed enforcement points. Each row needs a positive test and a refusal test before activation.

| Operation and existing boundary | Required authority | What must fail closed |
| --- | --- | --- |
| Passphrase login in `server/src/server.ts` | Current passphrase and, when enrolled, a consumed second proof in the same transaction | Do not call `authStore.create` on partial success. Recheck all three revisions after asynchronous work. |
| Passkey assertion in `server.ts` | Existing verified user assertion against a still-enrolled credential and current challenge | Invalidate outstanding challenges on protection changes. Never let a pending login or app recovery ticket authorize this path. |
| Session use in `auth/gate.ts` and `auth/sessions.ts` | Check revocation and both session generations before `verifyMeasured` updates last use and wherever `livenessOf` authorizes continued access | Expire stale cookies. An idle refresh never refreshes step-up. Logout and revocation remain available without an additional proof. |
| Artifact capabilities in `artifacts/liveness.ts` and WebSocket connections | Require current session authority on capability use and socket upgrade. End active connections and artifact access when the underlying session ends. | Unreadable session generations or revocation state end access. Test an already connected client during rotation, including pending writes. |
| Same-session confirmation in `auth/stepup.ts` | Existing passkey rule takes priority. Only when the store is readable and empty may passphrase plus any required app proof stamp the requesting session. | Refuse a changed session, changed credential set or unreadable store before stamping. Never issue another cookie. |
| Passkey registration and deletion in `server.ts` | Require fresh same-session confirmation for every operator, including first registration and last removal. Bind registration to the initiating session, purpose and credential generation. | Recheck authority at finish. An app recovery ticket cannot manage keys. Before every planned removal verify a remaining sign-in path independently of the key being removed. |
| Session-authorised setup, replacement, removal and code rotation | Fresh same-session confirmation and current revisions. Verify each new seed and require saved-code proof for each new set. | Serialize commits with passkey changes. Refuse crossed transactions and invalidate prior sessions and challenges on commit. |
| Lost-device recovery | Active authenticator, permitted recovery policy, current passphrase and atomic exchange of one unused code for an app recovery ticket | No console session, step-up or passkey changes. Cancellation burns the exchanged code and leaves old protection active. |
| Host passphrase reset in `auth/secret.ts`, `ccd/ccrc` and `deploy/gen-auth-hash.mjs` | Host authority rotates the passphrase generation only | Preserve active factor policy and passkeys. Read protection independently of the passphrase file. Refuse reinitialisation after moving a damaged file aside if it could erase protection or reuse a passphrase generation. No online all-methods-lost shortcut. |
| Machine credentials in `auth/gate.ts` | Existing route-specific machine authority only | No machine token, provider credential or attribution header grants console access or factor management. |
| Startup, restore and configuration changes | Verify active protection against separately held durable state before serving requests | Refuse to serve an enrolled installation with authentication disabled, incompatible binaries or stale restored state. Require host reconciliation when the state cannot be established. |

## Prerequisites for activation

**Existing credentials.** Require a separate reviewed passkey change before enabling app enrolment. Reuse the existing confirmation window and passkey priority. At activation, ask the operator to review each registered key and prove possession of each retained key. Allow explicit removal through the protected flow. Never silently discard a key. Restart review if the set changes. If the only key is lost, direct the operator to protected host recovery. Neither a session nor an app code can replace that key.

**Limited attempts.** Require the configured origin on every new proof and recovery submission, including requests without a session. Reveal no factor state before passphrase verification or authenticated access. Give a login challenge two minutes and a session-authorised setup or replacement ten minutes, capped by any earlier authority expiry. Persist failure budgets across challenges, clients and restarts. Check recovery passphrases under the same installation-wide login limiter as sign-in. A wrong passphrase never spends the recovery budget. After passphrase verification reserve attempts before concurrent code checks and charge only failed attempts. A host passphrase rotation cannot clear a hold. Proposed thresholds pending review follow. After five wrong app codes, pause that method for fifteen minutes. After ten consecutive failures, require a verified independent method or host recovery to reopen it. Limit recovery attempts separately with the same thresholds. Never reset a budget on passphrase success alone. Preserve independent passkey access. Notify the operator independently of the initiating browser on repeated failures after passphrase verification, every factor change and recovery initiation and completion. Omit credentials and transaction references. Explain how to correct a clock error or use recovery without accepting a previously used counter.

**Host boundary.** Protect key custody from workloads running under the server account. File permissions shared with those workloads cannot provide that separation. Deny session access to factor files and administrative commands and require an isolated custody mechanism before offering setup. Require an operator-only local recovery procedure outside managed sessions with explicit confirmation, audit, revocation and fresh sign-in. Never issue a browser session from that procedure. Refuse to disable console authentication while enrolled.

**Update and restore.** Require an activation format that older readers reject and prevent legacy writers from replacing enrolled state. Record the minimum compatible release at activation. Before switching, check the console rollback target in `shared/api.ts` and independently enforce compatibility in `ccd/ccrc` for host rollback, watchdog rollback, failed-update restore, update and rollout. Reject unknown and incompatible targets even on automatic restore. Neither `--below-cap` nor `--downgrade` can waive factor protection. A warning alone is insufficient. Keep a minimal, non-sensitive liveness response available while privileged access is blocked. Retire sessions missing either session generation. Exclude factor state from ordinary coordination backups. A full disk restore cannot be detected from that disk alone. Require an independent current generation and consumption record or block activation. Restored state must be reconciled before access, including attempts, spent codes and accepted counters.

These are design requirements. The supported custody mechanism, independent state storage, host recovery procedure and compatibility interlock still require review and evidence before implementation.

## Pending operator decisions

Keep this proposal in draft until these questions are settled and reviewed.

- Which measured isolation permits setup, including split hosts, and what happens if that evidence lapses?
- Can a code replace an app while a passkey remains enrolled? Resolve simultaneous loss without weakening passkey confirmation. Specify the independent host proofs to reopen a locked method and whether a recovery code ever substitutes for a missing app at the host. No such substitution is authorised by this draft.
- Where is the independent restore record held? Keep activation blocked without it.
- Should installations without passkeys use escalating pauses instead of a hard lock? Review the separate recovery budget and prove a way back.
- Which TOTP implementation and local QR encoder are approved? Review dependencies before adoption.

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-factor-stage | A recently verified operator | Setup expires before proof of saving a code | Existing protection stays effective and temporary material expires |
| TBD-factor-commit | A valid setup code and proof of saving a recovery code | The operator confirms | Both proofs are spent, protection changes atomically and old sessions stop working |
| TBD-factor-login | An enrolled account | Passphrase succeeds but the second factor has not | No session or step-up exists and protected requests remain refused |
| TBD-factor-replay | A spent activation counter and a fresh counter | Login and confirmation replay the first and race on the second | Reject the first and earlier counters, accept the second once across restart and clock rollback |
| TBD-factor-policy | A passkey requirement and an enrolled authenticator | The user tries to substitute an app code | Only the existing permitted proof can satisfy that operation |
| TBD-factor-recover | Two browsers present the same recovery code with the passphrase | One exchanges it first | Only one app recovery ticket exists and neither browser has console access |
| TBD-factor-rotate | The operator replaces a lost authenticator | The replacement is verified and committed | Old codes, seed, sessions, challenges and artifact access expire, connected sockets close, pending writes fail and normal sign-in is required |
| TBD-factor-fault | An enrolled installation with a lost seed encryption key or corrupted factor store | Login or downgrade is attempted | Passphrase-only access stays unavailable and recovery guidance is shown |
| TBD-factor-privacy | Synthetic enrolment and recovery on phone and desktop | The user completes, cancels or returns after interruption | No sensitive value appears in resumed views, persistent UI state, logs, exports or external requests |
| TBD-factor-budget | Repeated incorrect proofs across clients, restarts and new challenges | A threshold is reached | Only the exhausted method pauses or locks and the operator receives a safe notice |
| TBD-factor-inventory | An operator has reviewed the current key set | A credential changes before activation | Activation stops until every retained key is verified again |
| TBD-factor-restore | An old backup or incompatible update is presented | The service starts | Liveness remains available but no privileged access resumes from stale state |
| TBD-factor-reset | An enrolled host | The operator rotates the passphrase, tries to recreate a moved secret or runs `ccrc auth off` | Rotation preserves factors and passkeys, unsafe reinitialisation and disabling authentication are refused |
| TBD-factor-machine | A machine token, provider credential or attribution header | A caller attempts session issuance, confirmation or factor management | All three are refused while authorised machine operations remain available |
| TBD-factor-codes | A staged rotation or a removed authenticator | A browser presents a pending or retired code | Only a committed active set can authorise replacement and its saved-code proof is already spent |

## Review gates

Before implementation, review independent notification, storage and key custody, downgrade and backup protection, session invalidation ordering, challenge lifetimes, rate limits, library choice and every alternate credential path including host recovery and the CLI. Require a separate specification revision for any unresolved contract. Before release require adversarial concurrency, interruption and restore tests using disposable data, accessible phone and desktop flows, and an independent security review.

Reference material: [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) and [NIST SP 800-63B, authenticator management and recovery](https://pages.nist.gov/800-63-4/sp800-63b.html).
