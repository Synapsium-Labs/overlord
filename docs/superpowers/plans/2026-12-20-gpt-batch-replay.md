# Batch replay correction

**Plan** · 2026-12-20 · [Spec](../specs/2026-12-20-gpt-batch-replay-design.md) · [#5390](https://github.com/Synapsium-Labs/overlord/issues/5390)

## Slices

```horkos-slices
slice: replay-batch
  scenarios: TBD-batch, TBD-mixed, TBD-scope
```

## 1. Keep the original prefix stable during a batch

- [ ] Add regression tests in server/test/codex-bridge-server.test.ts for 44 repeated removals, mixed acceptance and prefix isolation. Verify expected failures against the current bridge.
- [ ] After the tests merge, sync the Promise and update RejectedReplay in ccd/codexbridge/server.py to distinguish the incoming prefix from the actual sent prefix. Document the accounting in docs/manual/gpt-pilot.md.
- [ ] Run all bridge tests and check both PR heads. Verify signed release installation, services and aggregate diagnostics on idle lanes. Revert by PR if compatible replay is lost.
