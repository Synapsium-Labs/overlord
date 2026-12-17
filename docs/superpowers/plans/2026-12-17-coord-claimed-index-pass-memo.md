# The run series' claimant index, and one work-runs read per programme per unattended pass

## Goal

Follow D-9884's residuals: the one-session run series read still scanned `runs` for its `claimedBy` arm, and the
unattended pass read each programme's work runs twice in one reading.

## What was measured (one fleet's server, 2026-12-17, read-only)

- On an in-memory copy of the live `runs` table: 98 one-session series reads (`bindingRunsOf`, which the generations,
  renewal, coordinator-ball, card and lease lanes make per session) took 220 ms with only `runs_by_session`; the plan was
  `SCAN runs`. The tick's batched read of every session took 33-45 ms either way, dominated by the 5,300 rows it returns.
- The unattended pass judges 15 programmes holding 1,590 work runs; one `programmeWorkRuns` sweep over them took 575 ms on
  the live database, and the pass made two.
- The two mail statements that dominate `programmeWorkRuns`, on an in-memory copy of `mail`, `mail_deliveries` and `runs`
  with the live indexes: the unread-mail count 42 ms for the 15 programmes, the health counts 94 ms.

## The change

1. Migration 187: `CREATE INDEX runs_by_claimed ON runs (claimedBy)`. SQLite then plans the series' OR as a MULTI-INDEX OR,
   for one session and for many: the 98 reads take 47 ms, and the batched read is unchanged.
2. The unattended pass reads a programme's work runs once per reading (`factsOf`), and hands that read, its rows or its
   throw, to the work map (`workMapFactsOf`) and the run facts (`runsOf`). The plan route and the ready list read for
   themselves, as before.

## Tests

- `coord-run-series-index.test.ts`: the store's own series statement plans through both indexes and never scans `runs`,
  and a database at 186 gains the index; red without it.
- `unattended-wiring.test.ts`: one `programmeWorkRuns` read per programme per pass; red without the shared read.

## Deviations found

- **D-9885** (`coord-claimed-index-pass-memo`): the run series' `claimedBy` arm gets an index, and the unattended pass reads
  a programme's work runs once. Not done, measured: an index on `mail_deliveries (toId, state)` takes the unread-mail count
  from 42 ms to 18 ms with identical rows, but it also takes the coordinator-kickoff read off `mail_runless_by_subject`,
  whose plan D-9772 pins; a partial form of it (`WHERE state IN ('queued','delivered','rejected')`) is not chosen by the
  planner. A covering index on `mail_deliveries (mailId, state, replayCount, parkedAt, lastError)` takes the health counts
  from 94 ms to 63 ms, a five-column index on the most-written mail table for about 30 ms a pass; a narrower SELECT does not
  help, because the cost is the lookups, not the rows returned.
