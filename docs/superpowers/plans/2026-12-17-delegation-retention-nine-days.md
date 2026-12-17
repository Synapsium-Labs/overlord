# Delegation journal retention: nine days

**Spec:** [Delegation journal volume](../specs/2026-12-17-delegation-journal-volume-design.md), option C and §6 (the operator's ruling of 2026-12-17).

**Goal:** lower the delegation journal's retention floor from 10 days to 9, about a tenth off the journal, its boot replay and each update's backup copy.

**Change:** `DELEGATION_RETENTION_FLOOR_MS` in `server/src/coord/delegation-journal.ts`; its pin in `delegation-compaction.test.ts`, which also
keeps the floor above the lane's evidence horizon (192 hours plus the 20-minute margin, 8.01 days); §5.7 of the broker design.

**No act on the box.** The next daily cut takes the tenth day's records out through the existing compaction.

## Deviations found

- **D-9899** (delegation-retention-nine-days): the operator lowers D-7000's retention floor from 10 days to 9 (2026-12-17). Nine days
  still exceeds the lane's evidence horizon by almost 24 hours, so a cut removes only evidence the lane no longer reads.
