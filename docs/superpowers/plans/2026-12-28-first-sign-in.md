# Deliver first sign-in and account setup

[Issue #5887](https://github.com/Synapsium-Labs/overlord/issues/5887) · [Specification](../specs/2026-12-28-first-sign-in-design.md)

## Slices

```horkos-slices
slice: setup-status
  scenarios: TBD-ready, TBD-config, TBD-private
slice: passkey-guidance
  scenarios: TBD-invite, TBD-guidance, TBD-stale
slice: account-defaults
  scenarios: TBD-method, TBD-defaults, TBD-conflict
slice: account-return
  scenarios: TBD-confirm, TBD-activate
```

## Delivery discipline

After the spec and plan merge, take each slice in order. Refresh main and check open allocations before using the pinned kit to assign scenario IDs. Rehearse register generation on disposable data. Keep scenario names unique and at most 120 characters. Prepare passing fixtures separately if existing mocks need additive fields. Never relax an existing assertion to obtain a passing result.

For each slice, open a tests PR with its Promise delta, pins and strict expected failures. Prove each failure independently without its marker. Keep already passing controls ordinary tests. After merge, start implementation from updated main, remove only those markers, run Promise sync with the merged slice and verify a clean round trip. Keep generated records out of manual edits. Preflight every head, review the actual hosted verdict and use normal required checks and queue validation.

## Work and evidence

1. **Setup status.** Exercise the real status route with isolated sessions, a disabled gate, passphrase lockout, malformed options, an invalid name and a mismatched origin. Compare exact response keys. Reuse the server configuration predicate and anonymous projection. Check server auth routes, gate, passkey, wire and type tests. Leave clients untouched.
2. **Passkey guidance.** Feed one shared decision into Fleet and Security. Verify the fetch path, stale result suppression, no extra list fetches, revocation and the existing cancel path. Update the manual's passkey section. Use synthetic test credentials. Check both skins, phone and desktop widths, keyboard focus and accessible status text. Verify a supported local console, private HTTPS, a proxy mismatch and an older server.
3. **Account defaults.** Keep availability and naming decisions pure. Exercise the provider matrix, default and manual names, duplicate submissions, existing configurations and no supported method. Preserve the current server's final authority. Check the connect sheet, roster parser, capability tests and manual.
4. **Account return.** Reuse the sign-in attempt, verification hook and account check. Rehearse offline return, cancellation, code expiry, unknown add outcome, identity mismatch, activation refusal and an account left off. Verify no additional sensitive material in persistent state. Check that a signed-in operator on a supported host can resume a named connection from Accounts without a first-run record. Verify guidance for disabled console sign-in, the default terminal account and unsupported host capabilities. Preserve the terminal command and checklist semantics. Document both paths in the manual.
5. **Separate security review.** Prepare a new tracked specification for authenticator and recovery enrolment, including the threat model, independent verification of the implementation and rollback for enrolled users. No secret issuance in these four slices.

## Stop and rollback

Stop on any anonymous disclosure, failed authority check, stale registration action, duplicate account, changed billing or automatic enablement. Revert by reviewed PR in reverse dependency order. Restore the client before removing the optional status field. Never remove a user's credentials to undo a presentation change.
