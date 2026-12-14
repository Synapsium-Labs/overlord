# Wave 376 (coordinator unattended work, wave U0): the plan view and the work map's facts, out of the route

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave U0,
Tasks U0-1 and U0-2, in that commit order. Spec: §3 and §11.1 (one reader of the plan and its work, which the route and,
from U1, the unattended-step lane share).

## What moved

- **U0-1, the characterization.** `server/test/work-map-facts-characterization.test.ts` builds seven worlds through the
  real server over a fresh `coord.db` (fixture HOME only), reads `GET /api/programmes/:slug/plan`, and compares the whole
  answer (`plan` and `work`) and every `ccrc-server:` warning the read printed with
  `server/test/fixtures/work-map-facts/characterization.json`, recorded on `main` (1793cce59a) before any source moved.
  Clock values are read as `<time>`; the done times the cases store themselves (900, 901) are kept. The cases are the
  plan's list: a phased plan with done, working, not-started and failed-run tickets, two carried tickets, an empty phase
  and a phase whose every ticket was carried out; a ticket held by a run whose last-moves read fails; the same when the
  work runs read fails; a read behind the map that throws; an evidence run that cannot be read; `{ pr }` evidence read
  through a landing line (one landed, one on no line); and the same when the landing line cannot be read. It ran green on
  `main` and was committed alone.
- **U0-2, the move.** `server/src/coord/workMapFacts.ts` is new. `planViewOf` moved into it unchanged, with the
  module-local names it reaches (`Sync`, `syncOf`, `phaseViewsOf`) and the `phaseNumbers` import they use; nothing else
  in `planRoutes.ts` used them, so nothing was left behind or copied. The `viewOf` closure's body is
  `workMapFacts.ts#readPlanView`, and the `workOf` closure's body up to the decider's input is
  `workMapFacts.ts#workMapFactsOf`, with every read, every warning line and every refusal word it had. `planRoutes.ts`
  re-exports `planViewOf`, so `hierarchyRoutes.ts`, `linear/planSync.ts` and the two plan-sync tests did not change.
  Each of the route's eleven calls of `viewOf` (ten write doors and the plan read) is now a call of `readPlanView`, and
  the plan read calls `workMapFactsOf`, then `workMapOf` on its input. One view builder stays.

## The port as built

`WorkMapFactsCoordPort = Pick<CoordStore, 'goalsFor' | 'linkingOf' | 'programmeWorkRuns' | 'itemsFor' | 'readLanding' |
'run'> & Parameters<typeof withLastMoves>[0]`, as the plan wrote it. Re-measured on `main` at 1793cce59a, after M1: the
two bodies read exactly those six members, and `withLastMoves`' own port adds `runLastMoves`; M1's edits to
`planRoutes.ts` sit in the door handlers that stay, so the moved bodies were as the plan described them. The plan store
is read through `PlanStorePort` (`planOf`, `planEndOf`, `bindingsOf`, `phasesOf`, `doneFactsOf`, `ticketOfRun`).
`readPlanView`, `WorkMapFacts` and `workMapFactsOf` have the plan's signatures, and `planViewOf` keeps its signature byte
for byte.

## Ring and context

`workMapFacts.ts` imports only values of inner rings and types, so its facts alone read L1. It declares L3 in its header,
as `planStore.ts` does (D-9148), so that it stands in the ring the plan gives it and an L1 file that loads a value from it
would be an outward edge. Its context is Coordination (C5) by the spec's `coord/**` row, so no rings data file changed.
`rings/outward-edges.test.ts` is green with `OUTWARD_EDGE_EXEMPTIONS` empty.

## Departures

- **`u0-catch-scope`.** `workMapFactsOf` returns the decider's input, as the plan's interface says, so the route now
  calls `workMapOf` outside the `try` that used to hold the whole closure, and reads `opts.now()` and
  `verdictsReadOf(opts.runVerdicts?.all())` before the gathering rather than inside it. No read that can fail moved out:
  `workMapOf` is pure and holds no `throw`, `verdictsReadOf` reads the watcher's in-memory map, and `now` is the clock.
  Only a defect that throws inside `workMapOf` would now answer the route's 500 rather than `work: { unreadable:
  'read-failed' }`. Every word and warning the characterization pins is unchanged.
- **`u0-characterization-through-the-route`.** U0-2's Step 2 says the characterization test "changes only its import".
  It reads through the plan route and imports nothing that moved, so the move left it unchanged, byte for byte.

## Tests run (all through `ccrc test`, `--maxWorkers=2`)

- The characterization, `plan-sync.test.ts`, `plan-sync-lifecycle.test.ts`, `plan-routes.test.ts`,
  `plan-phases.test.ts`, `plan-ticket-done.test.ts`, `plan-work-wiring.test.ts`, `work-map.test.ts` and `rings/*`: 20
  files, 597 tests, green after the move.
- `single-definition/*`, `anchors`, `citations`, `growth-check`, `deviation-refs` (after `git fetch origin main`),
  `hierarchy-routes`, `overlord-other-lanes-census`, `server-item-class`, `public-text`, `plan-sync-lane`,
  `plan-sync-owned` and `plan-inbound`: green. `typecheck-tests` is green with `ccrc test --local`: on the test box its
  checkout has no `pwa` install, so it fails to load `typescript` there before any case runs.
- `npx tsc --noEmit` over `tsconfig.json` and over `test/tsconfig.tests.json`: clean.

## Mutants

None, as the plan says: a move adds no guard. The characterization is the proof, and the outward-edge guard holds the
placement.

## For the ledger

- **U1 reads `workMapFacts.ts`.** U1-7 widens `WatcherCoordMember` (`coord/ports.ts`) by the members of
  `WorkMapFactsCoordPort` it lacks (`programmeWorkRuns`, `linkingOf`), and passes `verdictsReadOf(this.runVerdicts.all())`,
  as the plan's "Where U1 gets the other arguments" says.
- **No deviation number was used.**
