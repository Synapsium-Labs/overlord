# History export: a membership bound per segment, and a killed pass counts as an attempt

## Goal

The history sweep's hourly export pass must finish inside the sweep unit's 10-minute deadline on a store that holds transcripts
kept in many lane homes, and a pass the deadline kills must not be run again on every following tick.

## What was measured (fleet box, 2026-12-15)

- From 02:57 UTC every `ccd-history-sweep` run ended at the unit's `TimeoutStartSec` ("start operation timed out"), and the
  export's due count stood still at 408,904 blobs. The last pass that completed was at 01:57.
- A read-only timing of the shipped selection against the live store: the file clock 3.4 s, the due-transcript prefilter 7.8 s,
  the selection 9.8 s. It took 105,079 rows, all of ONE transcript kept in 141 lane homes, well inside the 256 MiB byte bound.
- Those rows have 12,417,992 memberships (one per row per copy). The writer's one scan of the memberships table (55.7 million
  rows) took 86 s; writing 12.4 million membership rows into the segment is what ran the pass past the deadline.
- The unit kills the process, so the pass records no attempt; the next tick ran the same pass into the same deadline.

## The change

1. `EXPORT_SEGMENT_MAX_MEMBERSHIPS` (lib, 2,000,000): `planSegment` takes `boundMemberships` beside `boundBytes`, and a
   candidate carries `memberships`, its transcript's copy count (an unlinked sidecar carries none). Rows are taken in order
   while both bounds hold; the pass's first row is taken whatever its copies, so every pass still moves the export. The
   selection counts what is left of the bound across its pages. In-process tests set `ctx.deps.exportMaxMemberships`.
2. A running mark, `export_pass_running_ms`, brackets the pass in `exportStep`. One left behind at the next step is a pass the
   run ended inside: its start becomes the attempt clock, the mark is deleted, `export_pass_killed` is counted, one stderr
   line says so, and the cadence waits its interval.

## Deviations found

- **D-9739** (`history-export-membership-bound`): a segment is bounded by its memberships as well as its bytes, and a pass the
  run ended inside counts as an attempt. Spec §9.15 bounds a segment by bytes only and records an attempt only for a pass that
  returns; on a store with a transcript kept in 141 homes the byte bound admitted 12.4 million memberships and the deadline
  killed every pass, each tick. Residuals: the writer still scans the whole memberships table once per segment (86 s on this
  store), which an index led by `memberships.entry_id` would remove (a schema migration, not made here); a running mark whose
  delete meets busy reads as a killed pass, a one-interval wait and no loss.
