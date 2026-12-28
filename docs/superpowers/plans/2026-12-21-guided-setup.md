# Deliver guided setup

[Specification](../specs/2026-12-21-guided-setup-design.md) · [Issue #5530](https://github.com/Synapsium-Labs/overlord/issues/5530)

## Slices

```horkos-slices
slice: guided-setup
  scenarios: TBD-place, TBD-trust, TBD-apply, TBD-resume, TBD-isolate
```

## Delivery

1. After Vision revision 13, merge this specification and plan. Keep the branch. Recheck the desktop and effortless-install owners and claims. Coordinate the launcher entry with #5527. Confirm supported host and release combinations against the installer matrix.
2. Map existing bootstrap, role, update, service status and pairing contracts. Confirm how the supported writers accept protected inputs without a terminal and whether reachability can be verified without public exposure. If a writer is missing, agree a separate spec with its owner and land that prerequisite before enabling the affected placement. Do not wait for optional presets or create an alternative settings path.
3. Reuse the existing clean-machine and remote-box installation tests. If necessary land a separate passing fixture PR for a disposable host adapter with recorded operations and fault injection. Use synthetic identities and secrets. Never touch the live fleet in tests.
4. Generate Promise IDs from the merged specification after verifying allocations. Merge strict expected-failure tests in a separate PR before implementation. Exercise every matrix row, existing-console bypass, aliases, unsupported local installs, changed keys, denied elevation, drift, cancellation, invalid release, timeout after commit, second-host failure, failed health checks, redaction and retry. Verify no unapproved write or console-originated provisioning can occur.
5. Keep role selection, host identity, compatibility and plan reconciliation in pure domain logic. An application service sequences inventory, preview, approval, apply and verification through narrow ports. Native UI, local execution, SSH and the installer are adapters. Keep the provisioning surface separate from the remotely loaded console. Use the existing bootstrap or ccrc install --role on each target and ccrc update --to for approved version changes. Never write role files. Any future preset must use the installer-owned --settings interface.
6. After tests merge, implement, remove only the new expected failures and run Horkos Promise sync. Document supported placements, identity verification, required connectivity and recovery in the usage manual and desktop guide. Run pinned preflight on each committed head and use normal CI and merge queue validation.
7. Exercise the actual installer on disposable supported machines via the existing Ubuntu, Debian, Fedora, macOS and remote-box legs where applicable. Verify Desktop can orchestrate remote setup when its local OS cannot host services. Disconnect SSH before proving normal operation. Simulate lost acknowledgement and retry, check role and credential continuity, remove Desktop and verify services remain. Withhold any placement that fails verification and retain standalone Desktop and existing CLI access.
