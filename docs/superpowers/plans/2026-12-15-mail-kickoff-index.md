# A partial index for the coordinator-kickoff read that every run read makes

## Goal

Stop `CoordStore.run(id)` from walking every run-less mail row on each call, which held the server's event loop for
seconds a tick.

## What was measured (one fleet's server, 2026-12-15)

- After the work map's landing fix (D-9758) the once-a-minute 23-27 s stalls were gone, but `/health` on loopback still
  stalled 22 times over 2 s in four minutes (worst 18 s), and the tick's p95 was 14.7 s.
- A 120 s CPU profile (the inspector opened on loopback for the capture, closed after it): the main thread was idle 0.3 s;
  `CoordStore.run → healthFor → runHealth` held about 30 s, reached from the fleet assembly (`readSessionRun →
  incarnationOfMark`), the runs frame (`incarnationsOfSessions`), the generations pass and the work map; SQLite's `all`
  was the largest self time (48 s).
- `runHealth` makes four reads. Three took under 1 ms on the live database. The fourth, the coordinator-kickoff read (the
  oldest outstanding kickoff mail to the run's claimant), took 46 ms: it filters run-less operator mail by subject, and its
  only usable index was `mail_by_run`, so it walked all 11,738 run-less mail rows each call.
- On an in-memory copy of the same mail rows the read took 12.8 ms; with the partial index below, 0.1 ms.

## The change

1. Migration 177: `CREATE INDEX mail_runless_by_subject ON mail (subject, fromId) WHERE runId IS NULL`.
2. The read's SQL is named, `KICKOFF_PENDING_SQL(n)` in `coord/store.ts`, so its plan can be pinned; the statement is
   unchanged.

## Tests

`coord-kickoff-index.test.ts`: the entry is its own migration; a fresh database plans the read through the index for one
and for several coordinators; a database at the version before gains the index and keeps its mail. The schema-version pins
(`coord-db.test.ts`, `limit-samples-store.test.ts`) and the four migration-undo chains gain the entry.

## Deviations found

- **D-9772** (`mail-kickoff-index`): the coordinator-kickoff read gets a partial index of its own. Build 6's run health
  (D-1143) put the read on every `run(id)` and relied on `mail_by_run`, which serves only reads keyed by a run; the kickoff
  read is run-less, so it walked every run-less mail row, and the number of `run(id)` calls a tick grew with the fleet.
  Residuals: `run(id)` still makes four health reads per call, and the callers named above still read runs one at a time;
  a per-tick batch through `runHealth`'s many-id form is the next step if the tick stays slow.
