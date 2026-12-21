# Overlord waves 364 and 365: their departures

Two Overlord W2 waves that landed on 2026-12-13 named their departures by slug only, because each was issued its numbers
above the plans' defined high-water, which `deviation-refs.test.ts` refuses in any tracked file until a plan defines them.
The coordinator defines them here, on the programme's ledger pull request, as the first departures file did for waves 361,
363 and 366 (`docs/superpowers/plans/2026-12-13-overlord-ledger-departures.md`).

- Wave 364 (run 5834, ticket `w2-label-queue-b`) shipped in #4805, merged 2026-12-13 at 06:50:17 UTC as `7257466ad2`. Its
  task note, `docs/superpowers/programs/overlord/w2-label-queue-b.md`, names three slugged departures and says they take the
  three numbers issued to the run in the order they are listed: D-9603 to D-9605.
- Wave 365 (run 5835, ticket `w2-operator-request-doors`) shipped in #4807, merged 2026-12-13 at 08:59:25 UTC as
  `4e55247441`. Its task note, `docs/superpowers/programs/overlord/w2-operator-request-doors.md`, names its three issued
  numbers by order, "the first issued number", "the second" and "the third": D-9606 to D-9608.

## Deviations found

- **D-9603 (2026-12-13)** — `programme-any-no-off-shortlist` (wave 364; the coordinator's ruling C on its question): the
  plan's Task 8 says `programme.any` labels `yes` when an owner accepted the request. As built, it labels `yes` only when the
  accepting owner is on the record's shortlist, and `no` when it is not (`server/src/coord/labelQueue.ts#routedToLabel`), so
  `programme.pick` and `programme.any` never disagree about one request.
- **D-9604 (2026-12-13)** — `routed-to-owner-arm-only` (wave 364, ruling B): H6's `routed-to` is "the owner that accepted
  the read-back and did not decline, or the owner after the operator's own re-route". Only the first arm is built
  (`server/src/coord/labelQueue.ts#acceptedOwner`: the newest owner-setting move, followed by an acknowledge with no later
  decline). No request move lets the operator set an owner on `main`, so the second arm has nothing to read. The owner arm
  derives its moves from `REQUEST_MOVE_FIELDS` (`OWNER_SETTING_MOVES`), so a later operator move that sets `owner` is read at
  once; whether a re-route alone labels is that piece's call.
- **D-9605 (2026-12-13)** — `routed-to-built-before-its-producer` (wave 364, ruling A): the plan's Task 8 reads the
  `open-request` act's checks in the shape the act rows plan states, and on `main` no code writes them. The reader is built
  to that shape (canonical JSON of `DecisionCheck[]`, joined by the act row's `requestId`) and tested on fixtures; it reads
  nothing in production until request record B's open door writes those rows. That door must write `requestId` on the act
  it opens (the coordinator's call 5289), or the reader reads nothing, with no error. The task note's Known limits give the
  shape the producer must meet.
- **D-9606 (2026-12-13)** — `operator-doors-wired-from-server-ts` (wave 365): the operator's request doors register from
  `server.ts`, through `registerOperatorRequestRoutes` in `server/src/coord/requestRoutes.ts`, rather than from
  `registerCoordRoutes`, because `CallerIdentity` and the account gate are built after `registerCoordRoutes` runs. The act
  journal reaches the doors through `Deps.actJournal`, which `index.ts` sets once, because the outcome writer's signature
  takes that port (`server/src/coord/overlordActsStore.ts#setActOutcomeInTx`, `ActJournalPort | 'replay'`). The writer
  discards the port today and appends nothing. The doors write only `concurred` and `superseded`, and these outcomes are
  row-only: act reads B appends a journal record only for `overturned` (the writer's header says so). The doors still require
  the port and fail closed without it: without a store or a journal, every tap answers `not-configured`.
- **D-9607 (2026-12-13)** — `requests-read-order-in-l1` (wave 365): the requests read's order (open before ended, then group
  order, then the newest news, then the newest id) is a fourth L1 decider,
  `server/src/coord/operatorRequestTaps.ts#requestListOrder`, with its own cases, eight mutants in `MUTANT_SETS` and its own
  floor. The plan wrote the order in prose for the route; deciding it in delivery code would break "decide in L1, act in L4".
- **D-9608 (2026-12-13)** — `tap-refusal-carries-no-stored-text` (wave 365): a refusal names the request by `{id, state,
  revision, takenFrom}` and its last move by `{move, actorKind, toState, at}`, the same projection the answer uses. The plan's
  §3 said "with the row and its last move"; sent whole, the row would carry the summary, the close note and the unmasked news,
  and the move row its actor id. An automated security review of the first cut caught the whole row going out, and a case now
  pins the projection.
