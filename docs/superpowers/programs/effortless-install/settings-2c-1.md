# Settings S4 (`settings-2c`): accounts and projects

Programme effortless-install, wave 21, run 6250. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S4. Built on `f2dd206f96` (#5163's merge). This note is what the programme ledger should learn from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| 1. Characterize | `server/test/settings-accounts-projects-characterization.test.ts` (112 cases through HTTP: the account doors `enable`, `disable`, `set`; the two pool doors; the linking door) | Done; green on `main` (`f2dd206f96`, 112 of 112, measured in a scratch tree holding only the test) and unchanged by every later commit |
| Planner rules (D-9896) | `server/src/settings/planner.ts` (`ancestorUnreadable`, `missingInstance`), `server/test/settings-accounts-projects-planner.test.ts` | Done, red first (13 of 15) |
| 2. Extract (accounts) | `accounts/rosterFactsDecide.ts` (L1), `accounts/opOutcome.ts` (L1), `accounts/settingWriters.ts` (L4); the doors in `accounts/routes.ts`; `limits.ts` (`disabledLanesOf`) | Done |
| 2. Extract (pools) | `poolSettingDecide.ts` (L1), `poolSettingWriters.ts` (L4); the two pool doors in `server.ts` | Done |
| 2. Extract (linking) | `linking/policy.ts` (the route's `override-private-public` refusal lifted as `overridePrivatePublicVerdict`, beside `parseLinkingWrite`), `linking/settingWriters.ts` (L4); the door in `linking/routes.ts` | Done |
| 2. Register | `server.ts`: `accountSettingWriters`, `poolSettingWriters`, `linkingSettingWriters` through `registerSettingWriters`; pinned in `settings-writers-census.test.ts` | Done |
| 2. Planner and Apply through the real writers | `server/test/settings-accounts-projects-writers.test.ts` (18 cases) | Done |
| 3. Readers | `server/src/settings/readings.ts` (accounts' `enabled` and `costliestClassIncluded`, the projects section through a `ProjectsSource` port), `server/test/settings-accounts-projects-readers.test.ts` | Done, red first (6 of 8) |
| A caller of the check (D-9690) | the readers test: names shaped like `npm_…` and `sk-…` pass `checkDocumentText(text, live)` and are refused `secret-shape` without `live` | Done; Check and Apply already pass `live` |
| Must close (review 6005's F2) | the planner test (5 ancestors, both body shapes) and the writers test (with the writers registered, both body shapes) | Done |
| The default census | `late-census.test.ts`: S4's six decider and writer files in the list; `decideAccountEnabledWrite`, `decideCostliestWrite`, `decideAgainstLive` (the pool deciders') and `decideTreatAsPublicWrite` pinned as callers of `documentValue` | Done |

## Each door: decider, act, planner case

| Door (catalogue path) | Decider (L1) | Act (L4) | Planner / Apply case |
|---|---|---|---|
| On or off (`accounts.<id>.enabled`) | `decideAccountEnabledBody`, `decideAccountEnabledWrite` | `applyAccountSwitch` (the `account` op; the writer's guard asked on the act's own registry listing, right before the op) | off: `applies`, applied on a re-listed marker; on: `confirm`, yours alone, step-up asked; a box refusal mid-run is the line's `refused` outcome in the door's word |
| Costliest class (`accounts.<id>.costliestClassIncluded`) | `decideCostliestBody`, `decideRosterFactsSet` (the `set` door's body check, lifted), `decideCostliestWrite`, `costliestClassOf` and `fableBillingOf` (`true` is `included`, `false` is `credits`) | `applyRosterFacts` (`set`, re-read from the reloaded roster) | `true`: `confirm`, step-up asked (the door's `factsChangeWidens`); back to `credits` applied |
| Account pool (`accounts.<id>.pool`) | `decideAccountId`, `decideAccountPools`, `decideAccountPoolBody`, `decideAccountPoolWrite`, `accountPoolClearRefusal` (D-9898) | `applyAccountPools` (the pool edge writer; synchronous from the moved check to the store write, so no guard) | a pool no account carries: `applies`, central edge set; a clear over a declared pool: refused `declared-pool` |
| Project pool (`projects.<name>.pool`) | `decideProjectPoolBody`, `decideProjectPoolWrite`, `projectPoolLive`, `poolProof` | `applyProjectPool` (the ccd verb; with a guard it reads the tag once before the verb and asks the guard on that read) | `pool-a`: `applies`, applied on the re-read tag, with the door's `unknown-pool` warning for a name no account carries; a verb that writes nothing: `unmeasured` |
| Treat as public (`projects.<name>.treatAsPublic`) | `parseLinkingWrite` (reused), `overridePrivatePublicVerdict`, `treatAsPublicBody`, `decideTreatAsPublicWrite`, `treatAsPublicGuard`, `treatAsPublicOf` | `applyLinkingWrite` (the door's write, its stamp read inside the write as before) | `true`: `confirm` (fixed widening), override `public` stored; `false`: the override cleared to none |

An account or a project the live document does not hold plans "Do it there" ("add it in Accounts", "Add project") in
both body shapes, and Apply reports it skipped and writes nothing (D-9896).

## Readings, not deviations

- **The account audit's actor.** Apply hands a writer a `RecordedActor`; the account door's audit row needs an
  `AccountActor`. `accountActorOf` re-mints it with `actorOf` from the subject `<label> <8 hex>`, and only for the
  account gate's operator (`isAccountGateOperator`), so a console sign-in actor whose device label ends in eight hex
  digits is never read as an account actor (review finding 2).
- **The op's outcome is L1.** `routeOutcomeOf`, `RouteOutcome` and `answerOf` moved from `accounts/routes.ts` to
  `accounts/opOutcome.ts`, a move-only commit, which ends the import cycle between the routes file and the account
  writers (review finding 3).
- **One listing before the op.** The on-or-off writer lists the registry once, inside the act, and asks the guard on
  that listing; the re-measure is the second listing (review finding 4).
- **Turning an account off over a lone enabled home** is refused on the box (`last-enabled-home`), a write-time outcome;
  the writer's `check` asks nothing the door does not.
- **The pool parsers.** Each writer reads its own path's variable segment, as S3's `laneOfPath` does:
  `accountIdOfPath` (account writers), `accountOfPoolPath` and `projectOfPoolPath` (pool writers),
  `projectOfTreatAsPublicPath` (linking).
- **The project pool reader.** The export and the project pool writer read the tags through one bounded reader in
  `server.ts`, `settingsPoolsRead`, on the routes' budget; `routes.test.ts`'s pool-reader census counts it as a sixth
  consumer and pins its callback and budget.

## Pins that moved with the code

- `routes.test.ts`' pool-reader census: `settingsPoolsRead` is a sixth consumer, pinned on the routes' callback and
  budget, and set aside from the route slices it sits between.
- `consolidationCensus.ts`' `RAN_TABLE`: the project pool door's `runCcd` site (`server.ts`'s second on `main`) moved
  to `applyProjectPool` in `poolSettingWriters.ts`, still `ok-only`; `server.ts`'s last row is its third site now.
- `settings-writers-census.test.ts`: the three S4 factories reach the table through `registerSettingWriters`.
- `account-routes-check.test.ts` and `account-routes-write.test.ts` import `routeOutcomeOf` from `accounts/opOutcome.ts`.

The first pushed head's fast run found two more guards over the moved code that no local batch had run. Both are fixed in
source, not by moving a pin:

- **`refusal-status.test.ts`.** The two pool doors' 400s had become inline sends of a computed word, which the inline-send
  ratchet counts as net-new, and `bad-pool-name` was no longer seen as a sent word. The doors now answer
  `refuseRoute(reply, body.word)`, the table's status (400 for each of the three words, as before), and the decider spells
  each word as `refused('<word>', <its detail table>)`, the shape the census reads (`DECIDER_WORD`).
- **`fleetio-contract.test.ts`' plain `io.readdir` ratchet (D-5969, ceiling 39).** `settingsPoolsRead` lists the registry
  through `readdirMeasured`, folded to the `null` a root reader takes, so it adds no plain site.

## Known limits

- **A killed project pool verb is `refused`.** A `runCcd` answer that ran but was killed or timed out maps to `refused`
  with the verb's stripped words, though the verb may have written the tag. S3's verb-backed writers answer the same
  way; a re-read through `poolProof` would answer `unmeasured` or `applied` instead (review finding 5, a nit).
- **The linking row's `setBy`** records the actor's subject (`<label> <8 hex>`) where the door records `device:<label>`.
  Nothing decides on it; it is the same person spelled two ways in one column (review finding 6, a nit).
- **`private` has no spelling in the document.** Treat as public `false` over a stored `private` reads `false` and
  plans no line, so an export-then-paste never drops the operator's explicit override.
- **An account in several central pools** reads `{"unreadable":true}` (F18, carried), and its writer answers
  `unmeasured`, never a write.
- **An export taken before this upgrade is stale after it**: the accounts' and projects' keys read values where they
  read unreadable, so a pre-upgrade paste is refused `stale` and the person exports again.

## Deviations

Three numbers were issued to this wave, D-9896, D-9897 and D-9898. All three are used and defined in the plan.

- **D-9896:** the planner's two rules (an ancestor's mark plans `unmeasured`; a missing account or project plans "Do it
  there") in `planner.ts`, S2's file.
- **D-9897:** the files the claim list leaves out: `limits.ts`, `accounts/opOutcome.ts`, `server.ts` beyond the pool
  doors and one line, `routes.test.ts`, `settings-writers-census.test.ts` and `consolidationCensus.ts`.
- **D-9898:** the unrostered pool warning is the project pool door's alone, and a clear of an account's pool over a
  declared pool is refused `declared-pool`.

## Mutation table

| Guard | Mutant | Result |
|---|---|---|
| Ancestor mark (planner, D-9896) | `ancestorUnreadable` never asked | killed: 10 of 15 red in the planner test (5 ancestors × 2 bodies) |
| Ancestor mark (with the writers registered) | the same mutant | killed: 4 of 18 red in the writers test (projects and accounts unreadable, each body shape) |
| Missing instance (planner, D-9896) | `missingInstance`'s answer ignored | killed: 3 of 15 red |
| Reader: on or off | a registry that did not list reads every account on | killed: 1 of 8 red |
| Reader: projects | a failed project listing leaves the section empty | killed: 1 of 8 red |
| The settings pool reader's bound | its budget unbounded | killed: 1 red in `routes.test.ts`'s pool-reader census |
| One reader of the default | `decideAccountEnabledWrite` spells the default inline | killed: 2 of 95 red in `late-census` |
| Registration | the account factory dropped from the writers table | killed: 6 of 18 red in the writers test |
| On or off: the guard on the act's own listing | never stops the op | killed: 4 of 37 red (the race, moved, unchanged and unlistable cases; measured at the tip) |
| On or off: the re-measure | always `applied` | killed: 2 of 37 red (measured at the tip) |
| On or off: an unlistable registry | read as on | killed: 2 of 37 red (measured at the tip) |
| On or off: one listing before the op (finding 4) | a second listing put back | killed: 3 of 37 red |
| Account actor (finding 2) | `actor.kind === 'operator'` instead of the gate's operator | killed: 1 red |
| Account actor | the operator check removed | killed: 2 red |
| Costliest class: the step-up | `stepUp` for `included` forced false | killed: 1 red |
| Account doors: the cap | the `account-v2` cap check removed | killed: 3 red |
| Project pool: the guard asked at all | never asked | killed: 2 red |
| Project pool: the guard on the act's own read | asked on an earlier read | killed: 1 red |
| Project pool: `poolProof` | always applied | killed: 3 red |
| Project pool: `projectPoolLive` | malformed or unreadable read as none | killed: 2 red |
| Pools: the moved check | removed | killed: 5 red |
| Account pool: the declared-pool refusal (finding 1, D-9898) | disabled | killed: 3 red |
| Treat as public: the guard | always null | killed: 2 red (the override race, the key race) |
| Treat as public: the key comparison in `treatAsPublicGuard` | removed | killed: 2 red |
| `overridePrivatePublicVerdict` (lifted) | always null | killed: 3 red (its table test, `linking-routes`, the characterization) |
| Costliest class: the strict re-measure | unset read as false | survived, and equivalent: the decider answers `unchanged` before any write for that input |

## The held paths

- **`server/src/server.ts`** is held by the projects team and pool fix (#5190, then claim 11234, now 11283). The brief
  settled it: edit now without the claim, and leave four places alone. They are untouched, measured on the diff from
  `f2dd206f96`: the `workspaceCreate` import line; the workspace create handler's 409 `repository-not-in-product`; the
  products projection comment in the pool-sync GET (the paragraph naming the product pools registry file); and
  `server/test/pool-accounts-route.test.ts`, with its `pools-cross-side-products` case, which this wave does not edit.
  The edits are the two pool doors' handler bodies (now the lifted decider and act; their doc comments kept, with three
  added lines each), two import lines, the account routes' op arm and lane reader shared with the writers, the
  readings' `ProjectsSource` and `settingsPoolsRead`, and the three registration lines. Whichever PR reaches the queue
  second absorbs the other by merging `main`.
- **The architecture spec** is held by desktop polish wave 250 (claim 11246). The edit is two names in the C1 row's
  server column, `poolSettingDecide.ts` and `poolSettingWriters.ts`; nothing else in the file. The `accounts/**` and
  `linking/**` files are covered by their directory rows.
- **`readings.ts` and `late-census.test.ts`** were S3's claim 11253, released before this wave edited them.
