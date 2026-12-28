# Tool-loop handoff repair

**Plan** · 2026-12-20 · [Spec](../specs/2026-12-20-client-compaction-design.md) · [#5390](https://github.com/Synapsium-Labs/overlord/issues/5390)

## Slices

```horkos-slices
slice: tool-handoff
  scenarios: TBD-paired, TBD-batch, TBD-miss
```

## 1. Restore the eligible client prompt

- [ ] Add strict failures in the inbound and server suites. Reproduce the adjacent result and text sequence from the isolated 2.1.348 fixture. Check one result and parallel, reordered responses. Keep unpaired, partial, repeated and interleaved results ineligible.
- [ ] In the implementation PR validate the final result batch before guiding the text suffix in ccd/codexbridge/inbound.py. Keep the wire order. Use bounded miss categories in the bridge and document them in the pilot manual. Sync the Promise from updated main.
- [ ] Run the bridge suite and loopback client. Check both GitHub heads and verify the signed release on idle lanes. Watch guidance and recovery separately. If the repair regresses normal requests, revert it by PR.

