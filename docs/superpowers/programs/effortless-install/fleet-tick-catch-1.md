# fleet-tick-catch-1: the fleet watcher's tick catches its own errors (task note)

Run 6148, wave 19 of effortless-install. Plan: `docs/superpowers/plans/2026-12-16-fleet-tick-catch.md`.
Deviation used: D-9742 (defined in the plan, and closed in this wave: see below).

## Rulings this wave worked under

- **The three lanes join this wave** (the coordinator's ruling on D-9742): the goal is that no error inside one tick ends
  the process, and the catch at `start()` alone leaves the lanes `tick()` never awaits open. So this wave also catches
  `runLane('diskLaneStall', …)` and `testboxLane.sweep()` at their dispatch in `watch.ts`, and catches inside
  `PressureLane.sweep` (past its guarded read) and `TestboxLane.sweep` (inside its `try`/`finally`).
- **`watch.ts` was edited under its holder's consent, not under a claim of this wave's.** Another run held the file; the
  two coordinators agreed that this wave edits it in three places only: `start()` with `dispatchTick()` and its latch
  field, the stale comment above the `pushNewMail`/`pushNewRuns` guards, and the `.catch` on the two un-awaited lanes.
  Nothing else in `watch.ts` changed.
- **`SessionStream.tick` and `SessionFeed`'s `poll` stay out of this wave**: follow-up `session-stream-catch-1`.

## How the census was taken

The brief asked for a graph query. The census was taken by a text search of `server/src` instead, and no graph query
was made: every `void <call>(` not followed by `.catch` on its line or the next, and the `setInterval`, `setTimeout` and
`setImmediate` callbacks that search turned up, each then read at its target to see whether the called function
catches its own errors. Not every timer callback was read: review found one the table had missed (`io.ts`'s tail loop,
added below). Route handlers' `void reply…` and `void refuseRoute(…)` are not schedulers and are left out.

## Census: schedulers that dispatch an async function with `void`

| file#symbol | trigger | guarded? | here |
|---|---|---|---|
| `watch.ts#FleetWatcher.start` → `tick()` | `setInterval`, and once at start | **no** before this wave | **fixed**: `dispatchTick()` catches |
| `sessionws.ts#SessionStream.tick` | backstop `setInterval`, `start` rerun, `onRowChanged`, its own `finally` rerun | **no**: `try`/`finally`, no catch | follow-up `session-stream-catch-1` (four sites and a latch, not a one-line fix) |
| `token/driver.ts#BoxTokenDriver.start` → `tick()` | `setInterval`, and once at start | yes: `tick()` catches inside (it warns on every failed tick, not once per episode) | none |
| `auth/sessions.ts#SessionStore.startSweep` → `sweepAndFlush` | `setInterval` | yes: `doFlush` catches its writes, `sweep` is synchronous | none |
| `review/sweep.ts` full and pending timers | `setInterval` | yes: `.catch` and a `.then` reject arm | none |
| `coord/dispatch.ts#deferShadow` → `run()` | `setImmediate` | yes: `run` catches | none |
| `coord/overlordAuthorityExchange.ts#nudge` → `exchangeAgent()` | the watcher's lane | yes: each pass is in a try/catch | none |
| `sessionFeed.ts` `onPane` → `poll()` | the watcher's pane event, each tick | **no**: `try`/`finally`, no catch | follow-up `session-stream-catch-1` |
| `io.ts#localIO.tailFile` → `loop()` | `setInterval(trigger)`, the file watch and once at start; `trigger` runs `void loop()` | **no**: `try`/`finally`, no catch; its stat and range reads are caught, so only a throw from the caller's `onData`/`onReset` escapes | follow-up `session-stream-catch-1` (found in review) |
| `testboxLane.ts#TestboxLane.toolsSync` → `sweep(true)` | a route (not a timer) | was **no**; now yes | **fixed** by the catch inside `TestboxLane.sweep` (below) |

### Lanes `tick()` starts and never awaits

The catch at the dispatch only sees what `tick()` awaits. A lane started with `void` rejects on its own promise (D-9742).
Most lanes carry their own `.catch(() => { /* one bad sweep must not kill the poll */ })` or a runner row with a
`warnKey`. Read one by one:

| lane in `watch.ts#FleetWatcher.tick` | guarded before? | here |
|---|---|---|
| `runLane('catalogue', …)` | yes: its row's `warnKey` | none |
| `dispatchInventorySweep()` | yes: a reject arm with its own warn latch | none |
| `runLane('diskLaneStall', …)` | **no**: its row has no `warnKey`, and the call had no `.catch` | **fixed**: a `.catch` at the call that warns |
| `sweepPressure()` | partly: the io read was caught; the rest of the pass was not, and a throw there left `inflightSince` set, so no beat would ask again | **fixed**: a catch in `PressureLane.sweep` that releases the ask and warns once per episode |
| `sweepBackup()` | yes: the read is caught, and the rest cannot throw | none |
| `testboxLane.sweep()` | **no**: `try`/`finally`, no catch (`adminStatus` and `testboxBlock` ran unguarded) | **fixed** twice over: a catch inside `TestboxLane.sweep` (warns once per episode), and a `.catch` at the call in `tick()` |
| `serverCapsNow()` | yes: `writeServerCaps` never throws | none |
| `buildCaptureLane.sweep(…)` | yes: try/catch | none |
| `measureVisibility(…)` | yes: try/catch | none |
| every other `void this.sweep…()` and `void this.runLane(…)` in `tick()` | yes: `.catch` on the call | none |

The two `watch.ts` catches warn on every failure, as the lane runner does for a row with a `warnKey`. They are one
line each by the ruling, so they carry no latch field: the disk-lane stall lane runs on its own cadence, and the
test box lane's own catch now answers first, so the call's catch is reached only by a throw before its `try`.

Outside the census's definition, but seen on the way: a synchronous timer callback that throws ends the process too (an
uncaught exception). `index.ts`'s daily audit sweep and `perf/recorder.ts`'s summary are such callbacks; neither is
known to throw.

## Twin fixes made here

None of the exact shape (`void this.tick()` from a timer). `token/driver.ts`'s tick already catches, and
`SessionStream.tick`'s fix is not one line. The three lanes above are fixed by the ruling, not as twins.

## Stale comments

- `watch.ts`, above the `pushNewMail`/`pushNewRuns` guards: now says the dispatch catches, and why the guards stay.
- `coord/questions.ts`: two comments, the `hold` docstring and the `staleAsk` guard. The brief named one; the second
  said the same thing and would have read wrong after the fix.
- Left as they are: `watch.ts`'s catalogue and caps comments and `prstate.ts`'s `parsePrLines` docstring. They speak of
  un-awaited lanes or a step's own guard, which the dispatch's catch does not change. The `TestboxLane.sweep` and
  `PressureLane.sweep` docstrings already said "never rejects"; they are now true.

## Tests: red to green

`server/test/fleet-tick-catch.test.ts` drives a real watcher through `start()`. The fleet io's registry listing throws
while the rig says so; for the two lane cases, the lane's method is replaced on the instance by a plain function that
throws or rejects. Only `setInterval` is faked, and every dispatched tick's promise is recorded by a plain wrapper that
attaches no handler (a `vi.spyOn` spy settles the promises it records, which hid the defect on the first try).

`server/test/lane-catch.test.ts` drives `PressureLane` and `TestboxLane` directly with a stub io (no HOME is read): the
pressure answer's size throws when read, past the guarded ask; the test box ask throws instead of rejecting, which its
`.catch` never sees.

| case | before the fix | with the fix |
|---|---|---|
| a tick whose registry read throws: no unhandled rejection, `ticking` released | red on `main` (one unhandled rejection) | green |
| the next interval's tick still runs and succeeds | red on `main` (one unhandled rejection) | green |
| one warning for two failing ticks, one more after a success then a failure | red on `main` (no warning at all) | green |
| a dispatch that overlaps a slow failing tick does not re-arm the warning (review fix round 1) | red with `runs` forced true (mutant M10) | green |
| a throwing disk-lane stall pass rejects to no one, and is warned | red with the `.catch` removed (mutant M4, `main`'s line) | green |
| a rejecting test box pass rejects to no one, and is warned | red with the `.catch` removed (mutant M5, `main`'s line) | green |
| the pressure lane's pass resolves, warns once, and the next beat asks again | red with the catch removed (mutant M6) | green |
| the test box lane's pass resolves, warns once, releases its flight, and a later pass completes | red with the catch removed (mutant M7) | green |

The lane cases were written after their catches, so their red is measured by the mutant that removes the catch, which
restores the line `main` has (M4, M5) or the pass's behaviour without a catch (M6, M7).

## Mutants

Each was applied by hand to the source, run against its test file through the fleet test slice, and reverted (the
helper in the coordinator skill's references drives Python modules only). M4 and M5 were applied in one run: each case
injects its own lane only, so each red is that mutant's. M8 and M9 likewise.

| id | mutant | expected to go red | result |
|---|---|---|---|
| M1 | the dispatch's rejection arm rethrows (the catch removed) | the unhandled-rejection pins | killed: the three tick cases red (two with one unhandled rejection, the third with no warning) |
| M2 | the warning said on every failing tick (`changed(…) \|\| true`) | the once-per-episode pin | killed: `expected [ …(2) ] to have a length of 1` |
| M3 | `ticking = false` removed from `tick()`'s `finally` | the next-tick and `ticking` pins | killed: every case times out waiting for `ticking` to clear |
| M4 | the disk-lane stall call's `.catch` made a `.then` | the disk-lane case | killed: one unhandled rejection |
| M5 | the test box call's `.catch` made a `.then` | the test box dispatch case | killed: one unhandled rejection |
| M6 | `PressureLane.sweep`'s catch rethrows | the pressure lane case | killed: the pass rejected |
| M7 | `TestboxLane.sweep`'s catch rethrows | the test box lane case | killed: the pass rejected |
| M8 | `PressureLane.sweep`'s catch no longer releases `inflightSince` | the pressure lane case | killed: `expected 1 to be 2` (the next beat never asked) |
| M9 | `TestboxLane.sweep` warns on every failing pass | the test box lane case | killed: `expected [ …(2) ] to have a length of 1` |
| M10 | `runs` forced true in `dispatchTick` (a dispatch that found a tick in flight clears the latch) | the overlap case | killed: `expected [ …(2) ] to have a length of 1 but got 2` after the slow tick fails; the other five tick cases stay green. Measured in a scratch copy of the tree, so `watch.ts` in the work tree was never changed |

M3 is killed by every case timing out while it waits for `ticking` to clear, not by an assertion about `ticking`. It is
red, so the guard is pinned; review recorded the timeout form as a known limit (F4).
