# GPT continuity delivery

**Plan** · 2026-12-20 · [Spec](../specs/2026-12-20-gpt-continuity-design.md) · [#5390](https://github.com/Synapsium-Labs/overlord/issues/5390)

## Slices

```horkos-slices
slice: concise-handoff
  scenarios: TBD-split, TBD-budget, TBD-protect
slice: replay-evidence
  scenarios: TBD-repeat, TBD-isolate, TBD-bound
```

## 1. Concise handoff

- [ ] Add translation tests for adjacent blocks, single guidance with section priorities and unchanged ordinary or ambiguous input. Check counted bytes against the equivalent unguided request.
- [ ] Adjust the final message check and guidance in ccd/codexbridge/inbound.py. Keep the current eligibility gates, response streaming, overrun handling and continuation cap. Update the pilot manual.
- [ ] Run translation, server and streaming checks. Compare retained characters and verified constraints separately from response counters. Keep the current package available for rollback.

## 2. Replay evidence

- [ ] Exercise repeated unknown origins, duplicates within a response, missing reports, eviction and changes in model or cache scope. Verify known origins and compatible replays remain unchanged.
- [ ] Extend the optional probe in ccd/codexbridge/server.py with bounded, process-local counts for first and repeat unknown removals. Retain the existing response denominator. Document the interpretation and compare on both hosts where applicable.
- [ ] Verify no content or opaque IDs enter diagnostics and no replay or model setting changes. If a reproducible prefix defect surfaces, describe its minimal correction and regression cases before changing replay.

For each slice merge tests first with the slice delta. Sync the Promise on the implementation branch against updated main. Run pinned preflight and check live review on each head. Verify signed release ancestry, service health and post-release observations. Revert by reviewed PR if a regression appears.

