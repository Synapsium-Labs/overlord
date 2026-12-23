# Guide console access

[Specification](../specs/2026-12-21-console-address-design.md) · [Issue #5536](https://github.com/Synapsium-Labs/overlord/issues/5536)

## Slices

```horkos-slices
slice: console-address
  scenarios: TBD-private, TBD-public, TBD-records, TBD-check
```

## Delivery

1. After Vision revision 15, merge the spec and plan. Recheck ownership with the installer and desktop teams. Integrate into the destination flow from #5530. Keep CLI exposure behavior intact.
2. Reuse the desktop fixture or first land passing support for a simulated resolver, exposure status and HTTPS responses. Generate Promise IDs against updated main, checking open allocations. Merge separate strict expected-failure tests covering the four scenarios before implementation.
3. Model destination and verification state independently of UI and process execution. Use a local application service with narrow ports for lookups, endpoint checks and the existing exposure interface. Keep provider tokens out of the desktop process. Do not duplicate configuration or credential writers. Treat privileged actions and pending operator prompts as incomplete.
4. Verify loopback, private split DNS, a multi-label zone, mixed IPv4 and IPv6, conflicting records, negative caching, wrong origin, redirect, invalid certificate, disabled sign-in, cancellation and retry. Use synthetic credentials and disposable endpoints. Assert zero live DNS writes and no external lookup of private names by setup. Check both local and remote Server placement.
5. After tests merge, implement, remove only the relevant expected-failure markers and run Promise sync. Update usage and desktop instructions. Verify desktop keyboard navigation, accessible status text, copy actions, redaction and reconnect after interruption. Run pinned Horkos preflight for each committed PR head and require normal CI and merge queue validation.
