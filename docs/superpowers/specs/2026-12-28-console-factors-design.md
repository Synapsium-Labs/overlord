# Protect passphrase sign-in and recover a lost authenticator

[Issue #5889](https://github.com/Synapsium-Labs/overlord/issues/5889) · [Security delivery plan](../plans/2026-12-28-console-factors.md) · [First account setup](https://github.com/Synapsium-Labs/overlord/issues/5887)

## Design scope

Offer an authenticator app as a second factor for the console passphrase. Keep verified passkeys and user-verifying security keys available independently. Explain that typing a code into a fraudulent site can expose it. Recommend a passkey where available. Never ask for a provider's second factor. Existing installations retain their current policy until the operator completes enrolment.

The operator approved the five policy decisions below. Implementation still requires explicit security, host recovery and downgrade review. The remaining details are proposals for those reviews.

## Operator journey

In Security, show current protection and the last verified recovery preparation. Start with “Add authenticator app”. Explain any unmet setup prerequisite before requesting proof. Ask for a new confirmation for this change using the strongest required method. Show a locally generated QR image and an accessible manual key in a temporary view. On one device offer manual entry without putting a secret into a browser address or clipboard automatically. Explain that the key must stay private. Confirm a code, present one set of recovery codes and require proof of saving one before enabling. Consume that code. Explain how many remain. Cancel, timeout or an interrupted handoff leaves the previous protection in force. On uncertain completion read the authoritative state instead of submitting again. Never redisplay a QR image, manual key or unsaved codes after interruption. If no commit occurred, discard the pending material and start again with fresh verification.

On return, passphrase users see one labelled six-digit field, with paste support and a clear way to use a passkey or start recovery. A password alone cannot create a session after activation. A working passkey does not prompt for a time code as well. If a passkey is registered, use it to replace the missing app. If none of the registered keys works, direct the operator to verified host recovery. Only when the console verifies that no passkeys are enrolled can the operator exchange the passphrase and an unused recovery code. That exchange permits only replacing the missing authenticator and saving new recovery codes. Require a normal fresh sign-in afterwards. Never sign the user straight into the console from recovery.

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
- Use a unique random seed per enrolment with a reviewed RFC 6238 implementation using `node:crypto`. Require six digits, a 30-second step and at most one adjacent step either side. Atomically accept only a matching counter newer than the last consumed counter for that seed. The pending seed keeps its identity at activation. Commit its highest consumed counter with the seed, so neither activation nor a policy change can reset replay protection for that seed. Persist across restart and reject clock regression. Test boundary times with an injected clock.
- A passphrase success for an enrolled operator produces only a short-lived, single-purpose challenge. Bind it to the initiating browser, origin, all three revisions and requested operation. Enforce the existing origin and request protections at each step. Use opaque single-use references, never credentials in URLs. Preserve login throttling and bound factor and recovery failures across challenge renewal. Never reset a failed-attempt budget on partial success.
- Preserve the existing passkey requirement for sensitive account changes. Where passphrase verification is permitted and an authenticator is enrolled, require both factors for that verification. Do not create another session or extend the existing freshness period. Recheck current authority at commit. An app recovery ticket is neither a session cookie nor proof of step-up.
- Issue independent high-entropy recovery codes from a secure generator. Retain only salted verifiers, with a minimum of 128 random bits per code before display encoding. Verify and consume in a single durable transaction. For setup, replacement and code rotation, require proof of saving one new code and consume it at commit. Until then the new set is unusable. Commit retires every older set. Removal by any path retires all codes and pending replacements. Recovery cannot change a passphrase, replace a passkey, clear a hold or access provider credentials. An expired or interrupted app recovery ticket cannot restore a spent code. Preserve a documented, operator-controlled host recovery path if all methods are lost.
- Encrypt seeds with a separately protected key. Never derive that key from a session cookie or the stored passphrase verifier. Enrolment is unavailable without protected key storage. Bind active policy and factor generation durably. A missing or unreadable store on an enrolled installation must refuse passphrase login, never silently become an unenrolled installation. Require a tested rollback interlock before activation so older binaries cannot silently accept just a passphrase.
- Invalidate outstanding challenges on any revision change. End prior sessions on passphrase or factor generation changes and on host replacement of a lost passkey. Changes to the authenticator or its recovery codes preserve passkeys. Host replacement retires only the specified lost key. Serialize competing updates against all three revisions. On uncertain storage or revocation outcomes, refuse new privileged access and reconcile before retrying. A restored backup must not reopen spent codes or stale sessions.
- Keep secrets, QR contents, submitted codes, passphrases and transaction handles out of logs, telemetry, exports, screenshots, browser history, caches, persistent UI state and resumable state. Use no-store responses and generic failure messages. Audit event type and outcome without credential material. No third-party QR service.

## Ordering and authority

Distinguish the passphrase generation (host secret rotation), the passkey set revision (the credential generation in the passkey recovery specification, advanced on addition, removal or replacement) and the factor generation (authenticator or recovery set changes). Keep the replay counter with its seed even when only the recovery set changes. Bind sessions to the passphrase and factor generations. Bind transactions and confirmation stamps to all three revisions and recheck them at commit. Advance the affected revision and invalidate earlier transactions and stamps atomically. An ordinary passkey addition or removal leaves existing sessions intact. Host replacement of a lost key must revoke those sessions even when the two session generations are unchanged.

Host writers and server requests must share a commit order. Compare the expected revisions and consumption state under the same exclusive transaction before accepting a proof or writing credentials. A stale writer refuses and reads again. The storage mechanism and crash reconciliation still require review.

For remote app recovery, verify that the passkey store is readable and empty before issuing a challenge, at exchange and at commit. A passphrase challenge for this purpose lasts two minutes. The exchange consumes the challenge and one recovery code atomically. It starts a separate five-minute app recovery ticket at exchange, even if the challenge was about to expire. No refresh extends it. Bind the ticket to one active authenticator, one console, the initiating browser, the approved origin and all three revisions. Consume it once for that replacement. Expiry, cancellation or a conflicting change ends the ticket. A new attempt needs a different unused code.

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
| Session-authorised setup, replacement, removal and code rotation | New single-use confirmation bound to this session, operation, target, transaction and current revisions. Consume it at commit. Reject an unrelated recent confirmation. Verify each new seed and require saved-code proof for each new set. | Serialize commits with passkey changes. Refuse crossed transactions and invalidate prior sessions and challenges on commit. |
| Lost-device recovery | Active authenticator, verified empty passkey store, current passphrase and atomic exchange of one unused code for an app recovery ticket | No console session, step-up or passkey changes. Cancellation burns the exchanged code and leaves old protection active. |
| Host recovery when a passkey is enrolled | Independent operator verification under the passkey recovery specification and a reviewed procedure for the exact loss | Never exchange an app recovery code for passkey authority. Refuse unsupported combinations of lost proofs. |
| Host passphrase reset in `auth/secret.ts`, `ccd/ccrc` and `deploy/gen-auth-hash.mjs` | Host authority rotates the passphrase generation only | Preserve active factor policy and passkeys. Read protection independently of the passphrase file. Refuse reinitialisation after moving a damaged file aside if it could erase protection or reuse a passphrase generation. No online all-methods-lost shortcut. |
| Machine credentials in `auth/gate.ts` | Existing route-specific machine authority only | No machine token, provider credential or attribution header grants console access or factor management. |
| Startup, restore and configuration changes | Verify active protection against separately held durable state before serving requests | Refuse to serve an enrolled installation with authentication disabled, incompatible binaries or stale restored state. Require host reconciliation when the state cannot be established. |

## Prerequisites for activation

**Existing credentials.** Verify the passkey change and host recovery procedures before offering enrolment. Require fresh proof from the authorising passkey if any is registered. Review the remaining keys by label and last use, including keys held on other devices. Require explicit acknowledgement of the inventory and restart if it changes. Acknowledgement never counts as proof of possession. Offer protected removal separately. Never silently discard a key or require deletion to finish setup. Security review must confirm this inventory rule before implementation.

**Limited attempts.** Require the configured origin on every new proof and recovery submission, including requests without a session. Reveal no factor state before passphrase verification or authenticated access. Give a login challenge two minutes and a session-authorised setup or replacement ten minutes, capped by any earlier authority expiry. Persist failure budgets across challenges, clients and restarts. Check recovery passphrases under the same installation-wide login limiter as sign-in. A wrong passphrase never spends the recovery budget. After passphrase verification reserve attempts before concurrent code checks and charge only failed attempts. A host passphrase rotation cannot clear a hold. Keep separate app and recovery budgets. Proposed timing for review starts with a fifteen-minute pause after five wrong codes. With no passkey, increase subsequent pauses up to a finite cap. A paused method reopens automatically. Refused requests during a pause cannot extend it. Where a passkey is enrolled, the proposed ten-failure app hold requires verified independent proof or host recovery. Review the backoff schedule, cap and hold release before implementation. Never reset a budget on passphrase success alone. Preserve independent passkey access. Notify the operator independently of the initiating browser on repeated failures after passphrase verification, every factor change and recovery initiation and completion. Omit credentials and transaction references. Explain how to correct a clock error or use recovery without accepting a previously used counter.

**Host boundary.** Protect key custody from workloads running under the server account. File permissions shared with those workloads cannot provide that separation. Deny session access to factor files and administrative commands and require an isolated custody mechanism before offering setup. Require an operator-only local recovery procedure outside managed sessions with explicit confirmation, audit, revocation and fresh sign-in. Never issue a browser session from that procedure. Refuse to disable console authentication while enrolled.

**Update and restore.** Require an activation format that older readers reject and prevent legacy writers from replacing enrolled state. Record the minimum compatible release at activation. Before switching, check the console rollback target in `shared/api.ts` and independently enforce compatibility in `ccd/ccrc` for host rollback, watchdog rollback, failed-update restore, update and rollout. Check `deploy/deploy.sh` before copying files. Record the prior build identity and compatibility before updating so even a backup without build metadata can be verified against that record. On refusal keep the last compatible build if available, otherwise block privileged service and report the repair needed to the host operator. Reject unknown and incompatible targets even on automatic restore. Neither `--below-cap` nor `--downgrade` can waive factor protection. A warning alone is insufficient. Keep a minimal, non-sensitive liveness response available while privileged access is blocked. Retire sessions missing either session generation. Exclude factor state from ordinary coordination backups. A full disk restore cannot be detected from that disk alone. Reconcile all three revisions, session revocations, spent codes, accepted counters, failure budgets and holds against the independent record before allowing access. A damaged or missing passphrase file requires a verified host repair. Advance beyond the independently recorded highest passphrase generation and preserve all other protection. If continuity cannot be established, refuse repair.

These are design requirements. The supported custody mechanism, independent state storage, host recovery procedure and compatibility interlock still require review and evidence before implementation.

## Approved operator decisions

These rules apply across installations. They introduce no per-installation policy switches.

- **Key custody.** Offer enrolment only with measured isolation from managed workloads and verified protection of key material. Require `separate-user` or proven `separate-host` and verify custody independently. A declared split or `unmeasured` reading is insufficient. Recheck at commit. If evidence lapses, stop new setups, keep existing protection and never fall back to a passphrase alone.
- **Lost authenticator.** While any passkey is enrolled, require a verified passkey or verified host recovery. A passphrase and recovery code cannot replace the app in that state.
- **Restore.** Block activation without a current record independent of the restored disk that prevents reuse of spent proofs. The storage mechanism still needs review.
- **Lockout.** Use escalating temporary pauses on installations without passkeys. Failed attempts must never permanently close the only remaining way in.
- **Libraries.** Use Node’s built-in `node:crypto` for code verification. Select one vetted local QR encoder through separate dependency approval. No package is approved by this decision.

## Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-factor-stage | A recently verified operator | Setup expires before proof of saving a code | Existing protection stays effective and temporary material expires |
| TBD-factor-commit | A valid setup code and proof of saving a recovery code | The operator confirms | Both proofs are spent, protection changes atomically and old sessions stop working |
| TBD-factor-login | An enrolled account | Passphrase succeeds but the second factor has not | No session or step-up exists and protected requests remain refused |
| TBD-factor-replay | A spent activation counter and a fresh counter | Login and confirmation replay the first and race on the second | Reject the first and earlier counters, accept the second once across restart and clock rollback |
| TBD-factor-policy | A passkey requirement and an enrolled authenticator | The user tries to substitute an app code | Only the existing permitted proof can satisfy that operation |
| TBD-factor-recover | With no passkeys, two browsers present the same recovery code with the passphrase | One exchanges it first | Only one app recovery ticket exists and neither browser has console access |
| TBD-factor-rotate | The operator replaces a lost authenticator | The replacement is verified and committed | Old codes, seed, sessions, challenges and artifact access expire, connected sockets close, pending writes fail and normal sign-in is required |
| TBD-factor-fault | An enrolled installation with a lost seed encryption key or corrupted factor store | Login or downgrade is attempted | Passphrase-only access stays unavailable and recovery guidance is shown |
| TBD-factor-privacy | Synthetic enrolment and recovery on phone and desktop | The user completes, cancels or returns after interruption | No sensitive value appears in resumed views, persistent UI state, logs, exports or external requests |
| TBD-factor-budget | Repeated incorrect proofs across clients, restarts and new challenges | A threshold is reached | Only the exhausted method pauses or locks and the operator receives a safe notice |
| TBD-factor-inventory | An operator has reviewed the current key set | A credential changes before activation | Activation stops until the updated inventory is reviewed and the change is confirmed again |
| TBD-factor-restore | An old backup or incompatible update is presented | The service starts | Liveness remains available but no privileged access resumes from stale state |
| TBD-factor-reset | An enrolled host | The operator rotates the passphrase, tries to recreate a moved secret or runs `ccrc auth off` | Rotation preserves factors and passkeys, unsafe reinitialisation and disabling authentication are refused |
| TBD-factor-machine | A machine token, provider credential or attribution header | A caller attempts session issuance, confirmation or factor management | All three are refused while authorised machine operations remain available |
| TBD-factor-codes | A staged rotation or a removed authenticator | A browser presents a pending or retired code | Only a committed active set can authorise replacement and its saved-code proof is already spent |
| TBD-factor-readiness | A new or enrolled host | Isolation or custody evidence lapses, or the independent record is absent | Setup cannot start or commit and existing policy remains in force |
| TBD-factor-downgrade | Each supported release switch, including direct deployment and automatic restore | A target is unknown or too old, with or without override flags | No incompatible files are installed or started and a verified compatible restore remains possible |
| TBD-factor-repair | A damaged passphrase file and a verified host operator | Repair uses an independent current record | The passphrase generation advances beyond its prior maximum without losing factors, passkeys or holds |
| TBD-factor-confirm | A session with recent unrelated confirmation | An operator changes an app or code set | Only a new confirmation for this transaction works, exactly once |
| TBD-factor-pause | No enrolled passkeys | Repeated failures cross successive thresholds and the host restarts | Pauses increase to the cap, do not extend on refused requests and expire without intervention |
| TBD-factor-origin | A caller without a session | It submits a proof or recovery request from the wrong origin | No challenge, code or ticket is consumed and no authority is issued |
| TBD-factor-key | A registered passkey or unreadable key store | A passphrase and unused recovery code are offered, or a key appears during recovery | No remote replacement can commit, and a working registered key still permits the protected change |
| TBD-factor-expiry | A challenge exchanged just before expiry | A replacement finishes just before or at the five-minute ticket deadline | Only the earlier commit succeeds and expiry never restores the code |
| TBD-factor-remove | An enrolled operator with a verified remaining sign-in path | The operator confirms removal for this transaction | The app and all recovery codes retire together and the remaining path still works |
| TBD-factor-notice | A factor change or recovery | The change commits or recovery starts or completes | The operator receives an independent notice without secrets or ticket references |
| TBD-factor-access | Live sockets including a terminal, pending writes and artifact access | Activation, a host passphrase reset or lost-key host replacement ends the session | Connections close and pending writes and artifact reads are refused |

## Review gates

Before implementation, review independent notification, storage and key custody, downgrade and backup protection, session invalidation ordering, challenge lifetimes, rate limits, library choice and every alternate credential path including host recovery and the CLI. Require a separate specification revision for any unresolved contract. Before release require adversarial concurrency, interruption and restore tests using disposable data, accessible phone and desktop flows, and an independent security review.

Reference material: [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) and [NIST SP 800-63B, authenticator management and recovery](https://pages.nist.gov/800-63-4/sp800-63b.html).
