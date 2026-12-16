# The fleet watcher's tick catches its own errors (fleet-tick-catch-1)

Programme effortless-install, run 6148, wave 19, ticket `fleet-tick-catch-1`. A robustness follow-up.
Task note: `docs/superpowers/programs/effortless-install/fleet-tick-catch-1.md`.

## Goal

No error inside one watcher tick ends the server process. A tick that fails is logged once for each episode of failure,
the ticks after it still run, and the re-entrancy guard (`ticking`) is released, so a failed tick never blocks the next
one.

## What was wrong

`FleetWatcher.start()` (`server/src/watch.ts#FleetWatcher.start`) ran `void this.tick()` from a bare `setInterval`, and
once at start. Nothing caught a rejection of `tick()`, and the server has no `unhandledRejection` handler, so any error
that escaped `tick()` became an unhandled rejection, which ends the process. When the input behind it is still there at
the next start, the server fails the same way again. The tree knew it: comments in `watch.ts` and
`coord/questions.ts` say so, and guard their own steps one at a time.

`tick()`'s own `finally` already sets `ticking = false` after a throw (measured, and pinned as it stands).

## The fix, and why this one

The scheduler is L4 delivery, so it owns the catch. Both of `start()`'s dispatches go through one private method,
`dispatchTick()`, which runs `void this.tick().then(success, failure)`:

- **failure** warns with `console.warn('ccrc-server: …')` when the latch says this is a new episode;
- **success** clears the latch, but only for a call that found no tick in flight: a call that found one ran nothing (the
  re-entrancy guard returned at once), so it proves no recovery.

The warn-once decision is the tree's existing kernel, `changeLatch` (`server/src/changeLatch.ts`, "warn once until it
changes", defined once), on its own field `tickFailedWarn`, beside the file's other dispatch wrapper with the same
shape (`dispatchInventorySweep` and its `inventoryRejectWarn`). The key is one constant, never the error's message: a
tick that fails on every beat with a changing message would otherwise warn every beat. A new L1 function would be a
second copy of that kernel, so none is added.

Not done, on purpose: no process-wide `unhandledRejection` handler (a second mechanism over every lane, and a policy
decision this wave does not own), and the existing per-step guards inside `tick()` stay, since they keep one bad step
from skipping the rest of the tick, which a catch at the dispatch cannot do. Comments that said no handler exists are
brought up to date without removing their history.

## Tasks

1. **Census** of every scheduler in `server/src` that dispatches an async function as `void f()` with no catch, by
   file#symbol, in the task note. A twin of this exact shape (`void this.tick()` from a timer) is fixed here only if
   its fix is one line with its own test; the rest are reported.
2. **Red tests first** (`server/test/fleet-tick-catch.test.ts`): a watcher whose fleet io throws on the registry listing,
   driven through `start()` with only `setInterval` faked. Red on `main`: the rejection is unhandled, and no warning is
   said.
3. **The fix** in `server/src/watch.ts` (`start()`, `dispatchTick()`, the `tickFailedWarn` field, and the stale comment
   above the `pushNewMail`/`pushNewRuns` guards), and the two stale comments in `server/src/coord/questions.ts`.
4. **Pins**: a throwing tick does not reject unhandled; the next interval's tick still runs and succeeds; the warning is
   said once for two failing ticks in a row and again after a success then a failure; `ticking` is false after a failed
   tick.
5. **Mutants**, recorded in the task note: the `.catch` removed; the warn said on every failing tick; `ticking = false`
   removed from `tick()`'s `finally`.

## Follow-ups

Reported with the wave-done, for the coordinator to rule on (the census in the task note has the detail):

- `server/src/sessionws.ts#SessionStream.tick`: the same `void this.tick()` shape from a timer, with four dispatch
  sites and no catch. Its fix is more than one line, so it is not made here.
- The lanes `tick()` starts and never awaits with no catch of their own (D-9742, below).

## Deviations found

- **D-9742** (tick-catch-does-not-reach-unawaited-lanes): the goal says no error inside one watcher tick ends the
  process, and the brief's fix is the catch at `start()`'s dispatch. That catch only sees what `tick()` awaits. Lanes
  `tick()` starts with `void` and never awaits reject on their own promise, which the dispatch's catch never sees. The
  census found three such lanes with no catch: `runLane('diskLaneStall', …)` (its row has no `warnKey`, so the runner
  hands the rejection back), `testboxLane.sweep()` (a `try`/`finally` with no catch) and the remainder of
  `sweepPressure()` after its guarded read. The brief limits `watch.ts` to `start()`, the catch and the stale
  comments, so they are reported, not fixed, and the coordinator rules whether they join this wave or a follow-up.
