# Verify lost-key recovery before enforcing passkey confirmation

[Issue #5892](https://github.com/Synapsium-Labs/overlord/issues/5892) · [Specification](../specs/2026-12-28-passkey-recovery-design.md)

## Slices

```horkos-slices
slice: replacement-authority
  scenarios: TBD-independent, TBD-isolated
slice: replacement-commit
  scenarios: TBD-replace, TBD-interrupt
slice: passkey-confirmation
  scenarios: TBD-first, TBD-expire, TBD-last, TBD-return
```

## Before work starts

Resolve the open decisions in the specification. Obtain the security and host-owner reviews before implementation. Coordinate with the installer owner before proposing any host changes. Use the existing [Settings R2s task](2026-10-18-settings-redesign.md) and its review and mutation requirements. Keep the readiness read independent. No production enrolment or recovery during development.

For each slice, refresh main after the preceding merge. Coordinate scenario allocation, generate pins with the kit and prove each strict expected failure without its marker. Keep passing controls separate. Merge the reviewed tests before creating the implementation branch. Sync the Promise from the merged slice, run its round trip, preflight every head and verify hosted checks and the normal queue.

1. **Replacement authority.** Use disposable hosts, synthetic credentials, an injected clock and an isolated operator fixture. Prove that a browser, another session, a managed shell and a machine caller cannot authorize recovery. Test cancellation, expiry, crossed origins and unavailable authority. Keep the adapter inaccessible to users until the complete flow is verified.
2. **Replacement commit.** Prove possession of the staged key. Test races, loss of durable storage, interruption on each write, restart and stale backups. Verify denial of the old key, stale sessions, outstanding challenges, sockets and capabilities. Check notifications and audit redaction. Rehearse replacement on one and two hosts before enabling enforcement.
3. **Passkey confirmation.** Reuse the shared confirmation hook and component. Run R2s cases for first enrolment, a live or expired confirmation, changed session and new user gesture. Include last-key removal, unavailable original address and operator cancellation. Test keyboard and screen-reader navigation, narrow displays, desktop and both skins. Update the manual and rehearse the instructions with the only key missing.

## Stop and rollback

Stop on any unauthorized change, silent loss of access, sign-in with a staged key or disclosure of sensitive data. Disable new replacement starts while retaining safe reconciliation. Never restore a revoked credential or roll back to an implementation that cannot enforce committed protections. Require fresh review before release.
