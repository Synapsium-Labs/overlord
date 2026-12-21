# The tick reads coord.db once per tick, not once per run

## Goal

Stop the watcher's tick from reading coord.db once per run: every fleet row's run binding, every child's minting run and
the work map's evidence runs, and the per-row statements of run hydration. A tick should cost a fixed set of statements
however many runs the fleet carries.

## What was measured (one fleet's server, 2026-12-17)

- The perf summary read tick p95 6.3 s and p50 2.0 s, with about 95 sessions (42 of them children), 33 open runs and about
  2,000 work runs over 62 programmes.
- Read-only, on a copy of the code run against the live database opened read-only: the fleet assembly's run reads took
  545 ms and 600 statements a tick, the runs frame 223 ms and 622 statements, and every programme's work runs 1,147 ms and
  6,369 statements.
- The cost was `bindingRunsOf` scanning `runs` once per session (no index served the `claimedBy` arm of its OR, 4-5 ms a
  call), `run(id)` spending about nine statements per run, and run hydration spending two statements per row (the
  work-item tally and the unread-mail count).

## The change

1. `CoordStore.bindingRunsFor(ids)` and `CoordStore.runsById(ids)` read the series and the runs of many ids in one
   statement set; `bindingRunsOf(id)` and `run(id)` ask them for one id, so each read keeps one definition and each id its
   answer.
2. Run hydration (`hydrateMeasured`) reads the tally and the unread count for the whole batch (`itemTallies`,
   `unreadMailCounts`).
3. The fleet assembly (`readSessionRuns`), the runs frame (`withChildIds`, `incarnationsOfSessions`) and the work map
   (`workMapFactsOf`) read once per pass.

Measured after, the same way: the fleet assembly 95 ms and 12 statements, the runs frame 128 ms and 25 statements, every
programme's work runs 950 ms and 638 statements.

## Tests

- `coord-run-reads-characterization.test.ts`, green on `main` before the change: every per-run read's answer, value for
  value, and a row that cannot be represented failing its own reads only.
- `coord-tick-read-budget.test.ts`: the statements each read costs at 2 and at 12 runs; red on `main`.

## Deviations found

- **D-9884** (`coord-tick-batched-reads`): the tick's per-run coord.db reads are batched. D-9772's residual named it: the
  callers read runs one at a time, and hydration spent two statements per row. The series projection the run-binding
  censuses pin is now `bindingRunsFor`, which `bindingRunsOf` asks for one session. Residuals: `programmeWorkRuns` is now
  dominated by two mail statements that read every delivery of a programme's runs, and the one-session series read still
  scans `runs` for its `claimedBy` arm (both a follow-up).
