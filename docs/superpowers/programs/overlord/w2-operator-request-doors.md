# Overlord W2, the operator's request doors (run 5835, wave 365)

The task note of the operator's request doors: five session-gated taps on a request, the requests read, the three L1
deciders the plan names and one more, the facts reader, the `requests` bus topic, the console's client calls and refusal
sentences, and the census list. Plan: `docs/superpowers/plans/2026-11-16-overlord-w2/w2-operator-request-doors.md`,
Tasks 1 to 5. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md` §4, §5.1, §5.4, §10.3 and Table 11.1e. Three
deviation numbers were issued for this wave, and all three are used. This note names each one by its slug. The
coordinator's ledger pull request defines them as D-9606 (`operator-doors-wired-from-server-ts`), D-9607
(`requests-read-order-in-l1`) and D-9608 (`tap-refusal-carries-no-stored-text`), in
`docs/superpowers/plans/2026-12-13-overlord-ledger-departures-2.md`.

## Nothing changes at merge

Every request is written through the Overlord's and the coordinator's request doors, which answer `capability-missing`
until `overlord-route-v1` ships. So no request exists on a box at merge, the read answers an empty list, and every tap
answers `not-found`. A running session sees nothing new.

## Step 0: what main held, measured against the plan

Measured on `main` at `911164e871`:

| The plan says | Main holds | What this pull request did |
|---|---|---|
| OD8: request record A's move writer should clear `takenFrom` on every move out of `needs-you` | It already does (`leavesNeedsYou` in the move writer) | No store change; the resume-parent case tests it through the doors |
| OD9: add `operator-took-it` to the reason words | It is in `REQUEST_MOVE_REASON_MAP` already | Read from there; no word added |
| Request ids A: `insertSystemMailTx` gains `requestId` | It has it | The owner mail passes it |
| OD10: `CoordStore#runsForRequest` and `#programmeCoordinator` | Both exist | Read through them; no reader added to `store.ts` |
| §4: `setActOutcomeInTx` writes a raced act's outcome | It exists, with no caller. Its signature takes the act journal's port, which it discards today (`void journal;`): the append, for `overturned` only, is the act reads' PR B | Called with the server's act journal, carried into the doors through `Deps` (`operator-doors-wired-from-server-ts`) |
| §3: register beside the coordinator's doors | `CallerIdentity` is built in `server.ts` after `registerCoordRoutes` runs | `registerOperatorRequestRoutes` lives in `requestRoutes.ts` and is called from `server.ts`, after the identity, beside `registerLedgerOperatorRoutes` (`operator-doors-wired-from-server-ts`) |

## What was built

- **L0, `shared/overlordRequests.ts`:** the door table (`OPERATOR_REQUEST_DOOR_MAP`: a door to the moves it may make), each
  door's intent states, the fixed close notes, the fixed owner mail keyed by move (`OPERATOR_REQUEST_MAIL`), the request
  groups, the seven-day cut, the refusal detail (`raced` or `state`) with its runtime list, and the wire types of the
  answer and the read.
- **L1, `server/src/coord/operatorRequestTaps.ts`:** `operatorTapPlan` (Table 2, first match; a `satisfied` plan says
  whether it is row 1, a repeated tap, or row 2, the intent already held), `racedActOutcomes` (`concurred` or
  `superseded`, never `overturned`; none for a refusal or a repeated tap), `requestGroupOf` (Table 3, first match) and
  `requestListOrder` (the read's order, `requests-read-order-in-l1`).
- **L3, `server/src/coord/operatorRequestFacts.ts`:** `tapFactsOf`, which composes `movesOf` and `actById`: whether the
  owner acknowledged (through the move writer's own `ownerAcknowledgedOf`, exported from the store), the newest move, and
  the acts whose moves took the row past the tap's revision, settled and with no outcome yet, whoever's move wrote them,
  each with its newest move's state.
- **L4, `server/src/coord/requestRoutes.ts`:** `registerOperatorRequestRoutes`. Each tap asks the account gate first
  (hand back with the step-up), then parses `{revision}` and nothing else, then in one transaction reads the row and the
  facts, asks the deciders, moves through `planRequestMoveInTx` and `applyRequestMoveInTx` as `'operator'`, writes each raced
  act's outcome through `setActOutcomeInTx`, and queues the owner's fixed mail through `insertSystemMailTx`. After the
  commit it emits `requests` once when a move applied or an outcome was written. `GET /api/requests` sits behind the auth
  gate only. It lists every open request and every request ended in the last seven days, grouped and ordered in L1, with
  the news line masked.
- **The store:** one reader, `allRequests`, in `overlordRequestStore.ts` (the table's one SQL owner), and the move writer's
  acknowledge test exported as `ownerAcknowledgedOf`, which the writer itself now calls.
- **The bus:** a `requests` topic with no payload.
- **Wiring:** `Deps.actJournal`, set once in `index.ts`; the registration in `server.ts` (+4 lines).
- **pwa:** `api.requests()` and `api.requestTap(id, door, revision)`, and `requestDoorRefusalText`, with one sentence per
  refusal word and per detail.
- **Censuses:** `OVERLORD_REQUEST_DOORS` in `box-token-census.test.ts`, checked against `requestRoutes.ts` less its four
  lanes in both directions and spread into `SESSION_ONLY_ALL`; `auth-gate.test.ts`'s counts (requestRoutes 4 to 10, routes
  412 to 418, HTTP 409 to 415, gated 266 to 272) and hand back in `FLAG_AWARE`; the read's inline mask in
  `secret-mask.test.ts`; in `request-move-callers.test.ts`, `requestRoutes.ts`'s row stays `['owner']` and the taps' one
  move call is an `'operator'` carve-out of count 1 (a file now holds a list of carve-outs, one per actor), so a
  coordinator lane passing `'operator'` and a tap passing `'owner'` are both red; and the sentence in `CLAUDE.md`'s
  box-token bullet, which the census checks.

## Deviations defined

- **`operator-doors-wired-from-server-ts`** (the first issued number): the operator's request doors register from `server.ts`, through
  `registerOperatorRequestRoutes` in `requestRoutes.ts`, rather than from `registerCoordRoutes`. The reason is that
  `CallerIdentity` and the account gate are built after `registerCoordRoutes` runs. The act journal reaches them through
  `Deps.actJournal`, which `index.ts` sets once, because the outcome writer's signature takes that port
  (`ActJournalPort | 'replay'`). The writer discards the port today and appends nothing. The doors write only `concurred`
  and `superseded`, and these outcomes are row-only: act reads B appends a journal record only for `overturned`
  (`overlordActsStore.ts`'s writer header says so; see Known limits). The doors still require the port and fail closed
  without it: without a store or a journal, every tap answers `not-configured`.
- **`requests-read-order-in-l1`** (the second): the read's order (open before ended, then group order, then the newest
  news, then the newest id) is a fourth L1 decider, `requestListOrder`, with its own cases and eight mutants in
  `MUTANT_SETS` and its own floor. The plan wrote the order in prose for the route; deciding it in delivery code would
  break "decide in L1, act in L4".
- **`tap-refusal-carries-no-stored-text`** (the third): a refusal names the request by `{id, state, revision,
  takenFrom}` and its last move by `{move, actorKind, toState, at}`, the same projection the answer uses. §3 said "with
  the row and its last move". Sent whole, the row would carry the summary, the close note and the unmasked news, and the
  move row would carry its actor id. An automated security review of the first cut caught the whole row going out, and a
  case now pins the projection.

Other departures, too small for a number:

- `operatorTapPlan(door, row, facts)` takes no tap revision: the facts reader has already kept only the acts past it.
- Take's `set` is `{}`. The move writer owns `takenFrom` and sets it to the row's state on `take`.
- A state word this build lacks groups as `idle`, never `null`, so a newer server's row is never hidden.
- A repeated tap (Table 2 row 1) writes no raced-act outcome. Plan OD3's "Repeated" bullet says it "answers `satisfied`,
  writes nothing", and the coordinator read that as no outcome either (review 5862 F2). Only row 2, where the door's
  intent was reached by a real move, marks raced acts `concurred` or `superseded`. Otherwise a second device's stale tap
  would mark an act the operator's real tap had in view, and an act's first outcome stands.
- One of the plan's named mutants is equivalent: `blocked` dropped from Table 3's row 5 (the fall-through answers `idle`
  too). It was replaced by one that a case can kill: an unknown state answered as `done`. The plan's other one, rows 1 and
  2 of Table 2 swapped, was equivalent in the first cut (both answered `satisfied`); since the plan tells the two rows
  apart, it is killed as written (T15).
- The TypeScript deciders are proven through `mutation-floors.test.ts`'s text mutants, as every server decider is.
  `mutation-run.py` mutates Python only.
- `operatorRequestFacts.ts` names the database handle through `movesOf`'s parameter type. Importing `node:sqlite` would
  make it a handle holder, which `core-vocab` refuses.

## Mutation

| Guard | Mutants | Killed |
|---|---|---|
| `operatorTapPlan` | 17 | 17 (floor 1); fix round 1 added rows 1 and 2 swapped, row 1 not repeated, row 2 repeated |
| `racedActOutcomes` | 8 | 8 (floor 1); fix round 1 added a repeated tap naming outcomes |
| `requestGroupOf` | 14 | 14 (floor 1) |
| `requestListOrder` | 8 | 8 (floor 1); two survived the first cases (an unknown state counted as ended, none counted as zero) and the cases were tightened |
| `tapFactsOf`, by hand | 4: the actor-kind filter, the outcome check dropped, the revision comparison changed by one, and (fix round 1) an act named with its first move's state instead of its newest | 4 |
| The doors, by hand | `stepUp` dropped on hand back; the gate call skipped on one door; the outcome write dropped; the owner mail skipped on `answer`; the emit dropped; the refusal sending the whole row; (fix round 1) a repeated tap writing outcomes, by the two-device case | 7 |
| The read, by hand | the news mask dropped; the seven-day cut dropped; the summary added to a row; (fix round 1) the read listed in the auth gate's EXEMPT table, by the armed case | 4 |
| The census | hand back left out of `OVERLORD_REQUEST_DOORS` | red in two cases |
| `request-move-callers`, by hand (fix round 1) | a coordinator lane passing `'operator'`; the tap passing `'owner'` | 2 (beyond the carve-out; the carve-out unused) |

## Known limits

- No console screen yet: the client calls and sentences ship, and the home's Requests part is a later piece.
- The answer door takes no words (OD1): the operator's words stay in the chat.
- The outcomes the doors write, `concurred` and `superseded`, are row-only: `setActOutcomeInTx` appends no journal record
  for them, and the act reads' PR B adds an append only for `overturned`, which the doors never write.
- `GET /api/requests` reads every stored request, and each one's runs, inside one write transaction before it drops those
  that ended over seven days ago. So its cost, and how long it holds the write lock, grow with the history, and the console
  re-reads on each `requests` emit (review 5862 A4; the coordinator ruled it a known limit, not this round's).
- The read's private-store case seeds a message in a separate private store and cites its id. The read holds no handle to
  that store, so the case pins the answer's shape; no mutant of the route can reach the store's text.
- Two checks could not run on the fleet test box. `typecheck-tests.test.ts` cannot resolve `typescript` there, so I ran
  the type checks it wraps directly (server `tsconfig.json`, server `test/tsconfig.tests.json`, pwa): all clean. In
  `mutation-floors.test.ts`, the two `pwa/src/face/mood.ts` floors fail their baseline because the box cannot resolve
  `@overlord/ui`. This branch does not touch them, and the other 612 floors pass.

## What the index should change

Carried from the plan's own list, with what main already holds marked:

- **Table W2, the row "The operator's request doors":** the plan's "What it ships" text stands, adding "the read's order
  in L1 (`requestListOrder`)" and "a refusal names the row by ids, words and times only".
- **Request record A:** the `takenFrom` clearing is on main already (measured, Step 0). The `answer-recorded` exemption in
  "every move into `needs-you` carries a reason" was not measured by this pull request.
- **Request ids A:** `insertSystemMailTx`'s `requestId` and `runsForRequest` are on main already (measured, Step 0).
- **The relay:** RL6's sentence becomes "withdraw it, or take it and hand it back"; `relayWidening` treats `superseded`
  like `overturned`. Neither is built here.
- **Question 7's door table:** the taps' gate column reads "session, through the account gate; hand back behind the
  step-up", and the read's reads "session (the auth gate)". Built that way.
- **Question 5:** the plan's sentence on outcomes stands; built that way.
- **The door censuses bullet:** name `OVERLORD_REQUEST_DOORS`, `REQUEST_SRC` and the bus's `requests` topic. Done in
  `CLAUDE.md` for the door list.
- **Figure W2:** an edge from act reads A to the operator's request doors.
