# Doctor compares the Codex lanes' request markers

**Goal:** a request marker set on one Codex lane and not another is a doctor WARN naming the marker and both sides.

**Why.** The bridge's request markers (`bridge-reasoning-all-turns`, `bridge-verbosity`, `bridge-turn-state`,
`bridge-service-tier-fast`; D-8622, D-8632) are existence-only files in a lane directory that an operator touches by
hand and no ccrc code writes. Measured on one fleet, 2026-12-14: one of two Codex lanes had carried the all-turns
reasoning and Fast-mode markers for a month and the other had not, so the same model lost its earlier reasoning at
every new turn on one lane and answered about half as fast. Nothing said so.

**The change.**
- `ccd/ccrc`: `CODEX_REQUEST_MARKERS`, the four names of `ccd/codexbridge/backend.py`'s `MARKERS` in its order, held
  equal by a test.
- `ccd/ccrc-doctor-checks`: `_dr_cx_marker_drift`, called by `_check_codex` after the per-lane rows with every lane that
  passed the row checks. With two or more lanes, it WARNs once per marker that some lanes carry and others lack, naming
  both sides, with the hand remedy. A lane directory that cannot be listed is said as unmeasured, never read as lacking a
  marker. One lane, or lanes that agree, add nothing.

**Tests.** `server/test/ccrc-doctor-codex-markers.test.ts` (Linux): the parity of the two lists; two agreeing lanes
pass; a marker on one lane WARNs with both sides and the remedy; an unlistable lane directory is unmeasured. Three of
the four are red on main.

## Deviations found

- **D-9717** (`codex-marker-drift`): the Codex lanes' request markers could drift apart with nothing saying so; doctor
  now WARNs on each marker some lanes carry and others lack.
