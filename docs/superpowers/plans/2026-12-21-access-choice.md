# Guide console access choices

[Specification](../specs/2026-12-21-access-choice-design.md) · [Issue #5540](https://github.com/Synapsium-Labs/overlord/issues/5540)

## Slices

```horkos-slices
slice: access-choice
  scenarios: TBD-choose, TBD-private, TBD-public, TBD-resume
```

## Delivery

1. Follow Vision revision 17. Merge the specification and plan, retain the branch and coordinate with #5536. Recheck claims before changes. Keep the existing CLI exposure owner and avoid changes to the installer or Tailscale policy.
2. Reuse console address fixtures. Generate Promise IDs after checking open allocations. Merge strict tests separately before implementation. Cover local fast path, remote loopback rejection, private and public choices, route changes, cancellation, stale checks, authentication failures and resume without secrets.
3. Extend the existing address flow after its verification ports land. Keep recommendation logic pure, manual guidance in the presentation layer and verification in the existing application service. Use fixed official links. No CLI execution, extra provider settings or background polling.
4. Verify keyboard and screen-reader navigation and both desktop themes. Test with simulated hosts and no Tailscale installation. Confirm zero public lookups for private paths and zero writes on navigation or failed verification. Use no live credentials or provider changes.
5. Sync Promise after tests merge, update usage and desktop guidance and remove only the relevant expected failures. Run pinned preflight on each committed head and require normal CI and queue validation.
