# fleet-tick-catch-1: the fleet watcher's tick catches its own errors (task note)

Run 6148, wave 19 of effortless-install. Plan: `docs/superpowers/plans/2026-12-16-fleet-tick-catch.md`.
Deviation used: D-9742 (defined in the plan).

## How the census was taken

The brief asked for a graph query. This tree has no knowledge graph, and a session does not build one (the sweep owns
it), so the census is a text search of `server/src` instead: every `void <call>(` not followed by `.catch` on its
line or the next, and every `setInterval`, `setTimeout` and `setImmediate` callback, each then read at its target to see
whether the called function catches its own errors. Route handlers' `void reply…` and `void refuseRoute(…)` are not
schedulers and are left out.

## Census: schedulers that dispatch an async function with `void`

| file#symbol | trigger | guarded? | here |
|---|---|---|---|
| `watch.ts#FleetWatcher.start` → `tick()` | `setInterval`, and once at start | **no** before this wave | **fixed**: `dispatchTick()` catches |
| `sessionws.ts#SessionStream.tick` | backstop `setInterval`, `start` rerun, `onRowChanged`, its own `finally` rerun | **no**: `try`/`finally`, no catch | reported: same shape, but four sites and a latch, so not a one-line fix |
| `token/driver.ts#BoxTokenDriver.start` → `tick()` | `setInterval`, and once at start | yes: `tick()` catches inside (it warns on every failed tick, not once per episode) | none |
| `auth/sessions.ts#SessionStore.startSweep` → `sweepAndFlush` | `setInterval` | yes: `doFlush` catches its writes, `sweep` is synchronous | none |
| `review/sweep.ts` full and pending timers | `setInterval` | yes: `.catch` and a `.then` reject arm | none |
| `coord/dispatch.ts#deferShadow` → `run()` | `setImmediate` | yes: `run` catches | none |
| `coord/overlordAuthorityExchange.ts#nudge` → `exchangeAgent()` | the watcher's lane | yes: each pass is in a try/catch | none |
| `sessionFeed.ts` `onPane` → `poll()` | the watcher's pane event, each tick | **no**: `try`/`finally`, no catch | reported |
| `testboxLane.ts#TestboxLane.toolsSync` → `sweep(true)` | a route (not a timer) | **no**: `try`/`finally`, no catch | reported |

### Lanes `tick()` starts and never awaits

The catch at the dispatch only sees what `tick()` awaits. A lane started with `void` rejects on its own promise (D-9742).
Most lanes carry their own `.catch(() => { /* one bad sweep must not kill the poll */ })` or a runner row with a
`warnKey`. Read one by one:

| lane in `watch.ts#FleetWatcher.tick` | guarded? |
|---|---|
| `runLane('catalogue', …)` | yes: its row's `warnKey` |
| `dispatchInventorySweep()` | yes: a reject arm with its own warn latch |
| `runLane('diskLaneStall', …)` | **no**: its row has no `warnKey`, and the call has no `.catch` |
| `sweepPressure()` | partly: the io read is caught; the rest of the pass is not, and a throw there would leave `inflightSince` set |
| `sweepBackup()` | yes: the read is caught, and the rest cannot throw |
| `testboxLane.sweep()` | **no**: `try`/`finally`, no catch (`adminStatus` and `testboxBlock` run unguarded) |
| `serverCapsNow()` | yes: `writeServerCaps` never throws |
| `buildCaptureLane.sweep(…)` | yes: try/catch |
| `measureVisibility(…)` | yes: try/catch |
| every other `void this.sweep…()` and `void this.runLane(…)` in `tick()` | yes: `.catch` on the call |

Outside the census's definition, but seen on the way: a synchronous timer callback that throws ends the process too (an
uncaught exception). `index.ts`'s daily audit sweep and `perf/recorder.ts`'s summary are such callbacks; neither is
known to throw.

## Twin fixes made here

None. `token/driver.ts`'s tick already catches, and `SessionStream.tick`'s fix is not one line.

## Stale comments

- `watch.ts`, above the `pushNewMail`/`pushNewRuns` guards: now says the dispatch catches, and why the guards stay.
- `coord/questions.ts`: two comments, the `hold` docstring and the `staleAsk` guard. The brief named one; the second
  said the same thing and would have read wrong after the fix.
- Left as they are: `watch.ts`'s catalogue and caps comments and `prstate.ts`'s `parsePrLines` docstring. They speak of
  un-awaited lanes or a step's own guard, which the dispatch's catch does not change.

## Tests: red to green

`server/test/fleet-tick-catch.test.ts`. The fleet io's registry listing throws while the rig says so. Only `setInterval`
is faked, and every dispatched tick's promise is recorded by a plain wrapper that attaches no handler (a `vi.spyOn` spy
settles the promises it records, which hid the defect on the first try).

| case | on `main` | with the fix |
|---|---|---|
| a tick whose registry read throws: no unhandled rejection, `ticking` released | red (one unhandled rejection) | |
| the next interval's tick still runs and succeeds | red (one unhandled rejection) | |
| one warning for two failing ticks, one more after a success then a failure | red (no warning at all) | |

## Mutants

| mutant | expected to go red | result |
|---|---|---|
| the dispatch's catch removed (`void this.tick()` again) | the unhandled-rejection pins | |
| the warning said on every failing tick (latch not asked) | the once-per-episode pin | |
| `ticking = false` removed from `tick()`'s `finally` | the next-tick and `ticking` pins | |
