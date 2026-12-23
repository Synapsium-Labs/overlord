# Deliver the fresh Server connection check

[Issue #5692](https://github.com/Synapsium-Labs/overlord/issues/5692) · [Specification](../specs/2026-12-23-clean-server-preflight-design.md)

## Slices

```horkos-slices
slice: clean-server-preflight
  scenarios: TBD-clean-route, TBD-route-refusal, TBD-route-terminal, TBD-route-unmeasured, TBD-route-isolation
```

## Delivery

1. Merge this specification and plan first. Keep the branch. Coordinate with the installer owner of #5568 and wait for the pairing and measured socket limits before touching shared SSH code. Confirm the packaged installer stays self-contained when piped into Bash 3.2.
2. On disposable hosts, prove that the client can bind the authenticated host key to the route, including when reusing the private pairing connection. Refuse ambiguous evidence. Test multiple key types in different orders, stale aliases and a live socket after a route change. Pin changed and revoked errors separately. Prove that neither an unrelated master nor an authentication denial by itself can establish trust. Use ephemeral test identities, no real accounts or keys. If the contract cannot be met, revise the spec before implementation.
3. Reuse the existing host pairing and installer fixtures. Land any additional passing fixtures separately. Check open allocations, generate Promise IDs with the pinned kit and submit strict expected-failure tests and the slice delta from main. Assert exact output, exit codes, unchanged homes, no downloaded files and no provisioning. Exercise absent and malformed input, interruption, stale keys, forwarding options, socket boundaries and a different reachable Fleet returning its own identity.
4. After the tests merge, implement the portable bootstrap mode. Keep outcome classification independent of process execution. Share the SSH policy through one source and check that packaged and installed copies agree. Replace the installed pairing fingerprint lookup in this follow-up, after #5682 and the socket limits have landed. Keep the installed preflight contract and ordinary bootstrap flows unchanged. Recheck existing pairings without changing their credentials. For a legacy pending record based on a different key type, refuse automatic migration or resumption on disagreement. Report the existing mismatch outcome and require operator reconciliation. Convert only this slice's expected failures and run Promise sync. Update operator guidance with terminal steps and recovery.
5. Verify with a disposable SSH server on Linux and Apple Silicon using actual Bash and OpenSSH, including locked keys and a fresh home. Run installer, pairing and packaging regressions. Keep workflow changes in separate rules PRs if needed. Preflight each committed PR head with the pinned kit and verify hosted checks before the normal merge queue.
6. Leave Desktop split setup disabled until a separate integration verifies the plan against both endpoints, proves no changes on refused routes and completes authenticated pairing and retry.
