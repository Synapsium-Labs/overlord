# Session continuity delivery

**Plan** · 2026-12-20 · [Spec](../specs/2026-12-20-session-continuity-design.md)

Track pressure under #2518 and recall under #3297, #3298 and #3301. Keep the spec branch. For each slice publish the delta and failing scenarios in its tests PR. After it merges, branch from current main, implement, sync the Promise against main, update the manual, run preflight and verify the live checks. Use the signed release path and verify fleet health between slices.

## Slices

Each slice defines the following scenarios in its own delta.

```horkos-slices
slice: window-pressure
  scenarios: TBD-display, TBD-threshold, TBD-mismatch
slice: selective-recall
  scenarios: TBD-resume, TBD-source, TBD-idle
```

## 1. Window pressure

- [ ] In the status line and supervisor suites reproduce 70,066 of 272,000 at 40% and 110,824 of 1,000,000 at 15%. Both must skip even when the pane reads 49% or 60%. Test 108,799 and 108,800, 149,999 and 150,000, plus a 200,000 window at 40%.
- [ ] Test missing, stale, corrupt, sidechain and previous-session readings, a swap and a new turn. Keep manual compaction, unprofiled routes and cooldown behaviour covered.
- [ ] Update ccd/statusline-command.sh and ccd/ccd. Compare the current main-thread input with the full window. Keep the client's reserve separate. Recheck earlier loop cases before deciding whether #5358 still serves a purpose.
- [ ] After deployment observe a coordinator through its next eligible interval. Revert this slice through a PR on a missed pressure event or a false trigger.

## 2. Selective recall

- [ ] In the history card, skill and coordinator suites test an amended instruction, ambiguous source, unavailable index, disabled recall, an untrusted tool result, current-state question and idle wake. Check the card budget and existing source identifiers.
- [ ] Update the existing ccd history and coordinator guidance and the compact resume cue. Prefer a targeted lookup only when an answer needs a missing historical fact. Preserve all refusal paths.
- [ ] Run the history ingestion, derivation, recall and hook suites. Compare matched scenarios with and without the cue across providers. Count verified references, wrong answers and wasted requests. Keep model evaluations separate from deterministic checks.
- [ ] Verify the installed guidance and observe real resumes. Revert this slice on a scope violation, extra idle requests or degraded answer quality. Leave the archive intact.
