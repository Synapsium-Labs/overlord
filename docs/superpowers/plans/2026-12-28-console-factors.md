# Deliver authenticator sign-in and protected recovery

[Issue #5889](https://github.com/Synapsium-Labs/overlord/issues/5889) · [Specification](../specs/2026-12-28-console-factors-design.md)

## Slices

```horkos-slices
slice: factor-state
  scenarios: TBD-factor-stage, TBD-factor-inventory, TBD-factor-reset, TBD-factor-readiness, TBD-factor-downgrade, TBD-factor-repair
slice: factor-authentication
  scenarios: TBD-factor-commit, TBD-factor-login, TBD-factor-replay, TBD-factor-policy, TBD-factor-machine, TBD-factor-restore, TBD-factor-confirm, TBD-factor-pause, TBD-factor-access
slice: factor-recovery
  scenarios: TBD-factor-recover, TBD-factor-rotate, TBD-factor-codes, TBD-factor-budget, TBD-factor-origin, TBD-factor-key, TBD-factor-expiry, TBD-factor-remove, TBD-factor-notice
slice: factor-experience
  scenarios: TBD-factor-privacy, TBD-factor-fault
```

## Security review first

Before this sequence, review and verify passkey changes and operator-only host recovery under the [passkey recovery specification](../specs/2026-12-28-passkey-recovery-design.md). Verify that a changed session, expired confirmation or concurrent key change cannot finish a registration. Rehearse a lost sole key without granting a session or weakening confirmation. Keep the existing readiness read independent of these policy changes.

Map every session issuance, refresh, passphrase check, passkey change, CLI reset, machine credential and recovery operation to a specific authority and failure mode. Record the decision for each in the specification before marking it ready. Apply the [five approved decisions](../specs/2026-12-28-console-factors-design.md#approved-operator-decisions). Review evidence for isolation and custody, independent storage, host repair, release compatibility, simultaneous loss of phone and passkey, transaction-specific confirmation, key inventory, pause timing and expiry. Review the `node:crypto` verifier design and obtain separate approval for one local QR encoder before adding it. Require review of both enrolment and lockout recovery. Do not issue credentials as part of this review.

## Delivery

For each slice use a fresh main after the previous merge. Coordinate IDs and rehearse Promise generation. Open a tests-only PR, prove each new expected failure without its marker and preserve existing controls. Only after the tests merge, implement and sync the register with the kit on a new branch. Require exact-head preflight, technical review, hosted checks and normal queue validation throughout. Keep all issuance unreachable until all dependent controls are present.

1. Test the domain with disposable encrypted storage and an injected clock. Inject failures on each persistence boundary. Prove that an interrupted activation cannot create an unprotected account. Race host and server writers. Exercise the CLI, hash helper, missing passphrase file and authentication disable path. Test every release switch in the specification, including automatic restore and explicit downgrade flags, before enabling writes. Simulate a lapse in isolation between setup and commit. Prove that a damaged passphrase file can be repaired without resetting the generation. Include direct deployment and a restore without build metadata.
2. Exercise the real request gate, login and same-session confirmation using isolated fixtures. Run concurrent submissions, stale generations, browser swaps, replay after restart and clock changes. Check that a partial proof cannot mint a privileged cookie. Verify machine credentials retain only their existing route permissions. Replay the activation proof at login and confirmation. Verify session termination on activation, external host reset and lost-key replacement, including open terminals and pending writes. Test bounded escalating pauses with no passkeys. Use an injected notification adapter until the recovery slice verifies delivery.
3. Test restricted recovery independently against every protected route. Verify spent-code races, interruption, rotation and app recovery ticket expiry exactly five minutes from exchange, independent of the consumed challenge. Check that ordinary key changes invalidate confirmation but preserve sessions, while lost-key host replacement ends sessions. Reject a remote code exchange with any passkey enrolled or an unreadable key store. Race registration against replacement. Test wrong origins without sessions. Verify retirement on removal, pending code refusal, socket closure, pending writes, artifact revocation and independent notices. Exercise restore, loss of key material and operator recovery without changing any real session.
4. Connect the reviewed controls to Security and login. Check screen reader announcements, keyboard navigation, paste, QR and manual entry, cancellation, expiry and return on phone and desktop. Update the manual and rehearse loss of the only device on a disposable installation. Show why setup is unavailable when custody or restore evidence is missing. Exercise lost-key guidance and a corrupted store without offering a weaker sign-in method.

## Release boundary

Require independent security review and explicit release authorization. Stop if any access becomes weaker, a replay succeeds, an enrolled operator can be silently downgraded or a secret reaches an unintended surface. Disable new enrolments on failure while retaining verification for existing enrolments. Never roll back to a build that cannot enforce active protection.
