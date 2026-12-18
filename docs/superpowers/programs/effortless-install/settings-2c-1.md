# Settings S4 (`settings-2c`): accounts and projects

Programme effortless-install, wave 21, run 6250. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S4. Built on `f2dd206f96` (#5163's merge); fix round 1 (review 6268) merged `main` in. This note is what the
programme ledger should learn from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| 1. Characterize | `server/test/settings-accounts-projects-characterization.test.ts` (112 cases through HTTP: the account doors `enable`, `disable`, `set`; the two pool doors; the linking door) | Done; green on `main` (`f2dd206f96`, 112 of 112, measured in a scratch tree holding only the test) and unchanged by every later commit |
| Planner rules (D-9896) | `server/src/settings/planner.ts` (`ancestorUnreadable`, `missingInstance`), `server/test/settings-accounts-projects-planner.test.ts` | Done, red first (13 of 15) |
| 2. Extract (accounts) | `accounts/rosterFactsDecide.ts` (L1), `accounts/opOutcome.ts` (L1), `accounts/settingWriters.ts` (L4); the doors in `accounts/routes.ts`; `limits.ts` (`disabledLanesOf`) | Done |
| 2. Extract (pools) | `poolSettingDecide.ts` (L1), `poolSettingWriters.ts` (L4); the two pool doors in `server.ts` | Done |
| 2. Extract (linking) | `linking/policy.ts` (the route's `override-private-public` refusal lifted as `overridePrivatePublicVerdict`, beside `parseLinkingWrite`), `linking/settingWriters.ts` (L4); the door in `linking/routes.ts` | Done |
| 2. Register | `server.ts`: `accountSettingWriters`, `poolSettingWriters`, `linkingSettingWriters` through `registerSettingWriters`. `settings-writers-census.test.ts` checks the call text in `buildServer`; the account factory's wiring is pinned by one Check case through the real server in `settings-route.test.ts` (review 6268's F5) | Done |
| 2. Planner and Apply through the real writers | `server/test/settings-accounts-projects-writers.test.ts` (18 cases) | Done |
| 3. Readers | `server/src/settings/readings.ts` (accounts' `enabled` and `costliestClassIncluded`, the projects section through a `ProjectsSource` port), `server/test/settings-accounts-projects-readers.test.ts` | Done, red first (6 of 8) |
| Fix round 1: the projects listing's verdict (review 6268's F1, call 6401) | `server/src/settings/projectsListing.ts` (L1, `projectsListingVerdict`), which `server.ts`'s projects closure calls; three readers cases pin the verdict, and one case through the built server in `settings-route.test.ts` pins the closure's call (review 6356's F1, call 6430) | Done |
| A caller of the check (D-9690) | the readers test: names shaped like `npm_…` and `sk-…` pass `checkDocumentText(text, live)` and are refused `secret-shape` without `live` | Done; Check and Apply already pass `live` |
| Must close (review 6005's F2) | the planner test (5 ancestors, both body shapes) and the writers test (with the writers registered, both body shapes) | Done |
| The default census | `late-census.test.ts`: S4's six decider and writer files in the list; `decideAccountEnabledWrite`, `decideCostliestWrite`, `decideAgainstLive` (the pool deciders') and `decideTreatAsPublicWrite` pinned as callers of `documentValue` | Done |

## Each door: decider, act, planner case

| Door (catalogue path) | Decider (L1) | Act (L4) | Planner / Apply case |
|---|---|---|---|
| On or off (`accounts.<id>.enabled`) | `decideAccountEnabledBody`, `decideAccountEnabledWrite` | `applyAccountSwitch` (the `account` op; the writer's guard asked on the act's own registry listing, right before the op) | off: `applies`, applied on a re-listed marker; on: `confirm`, yours alone, step-up asked; a box refusal mid-run is the line's `refused` outcome in the door's word |
| Costliest class (`accounts.<id>.costliestClassIncluded`) | `decideCostliestBody`, `decideRosterFactsSet` (the `set` door's body check, lifted), `decideCostliestWrite`, `costliestClassOf` and `fableBillingOf` (`true` is `included`, `false` is `credits`) | `applyRosterFacts` (`set`, re-read from the reloaded roster) | `true`: `confirm`, step-up asked (the door's `factsChangeWidens`); back to `credits` applied |
| Account pool (`accounts.<id>.pool`) | `decideAccountId`, `decideAccountPools`, `decideAccountPoolBody`, `decideAccountPoolWrite`, `accountPoolClearRefusal` (D-9898) | `applyAccountPools` (the pool edge writer; synchronous from the moved check to the store write, so no guard) | a pool no account carries: `applies`, central edge set. A clear over a declared pool is refused `declared-pool`. No planner or Apply case covers it; three direct cases in `settings-pool-linking-writers.test.ts` do: the decider case "refuses a clear over a declared pool…", and the writer's two "null over … declared pool" cases |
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
  `accounts/opOutcome.ts`, a move-only commit, which ends the runtime import cycle between the routes file and the
  account writers (review finding 3). A type-only edge remains: `accounts/settingWriters.ts` imports
  `type AccountRouteDeps` from `./routes.js`, which emits no import at run time.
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
- **One unread project folder makes the whole projects section unreadable** (review 6268's F1, call 6401). The
  `ProjectsSource` port names no project it could not read, so while one folder cannot be listed, every project line plans
  `unmeasured`. A per-name mark would need a wider port, which the call did not take.
- **The account door's pre-op checks are spelled twice** (review 6268's F6). `doorRefusal` in `accounts/settingWriters.ts`
  restates the route's own checks in `accounts/routes.ts`: the `account-v2` cap, the `ACCOUNT_ID_RE` id grammar and the
  `laneOf` not-found. The words are identical, so no answer differs, but the rule lives in two places. A decider both call
  would consolidate them.
- **The registration pin goes through Check, not Apply** (review 6268's F5, call 6403). Apply refuses `auth-off` while
  sign-in is dark, and the real-server fixture runs dark, so the case in `settings-route.test.ts` asks Check. Check reads
  the same writer table `buildServer` fills, and plans `do-it-there` for a key with no writer. This fixture has no fleet
  link, so the line is the account door's own `refused` `unsupported` (its cap check), an answer only the registered
  writer gives. It pins the account factory only; the pool and linking factories' wiring is still pinned by text alone,
  in `settings-writers-census.test.ts`. Apply with sign-in armed is unmeasured through the built server, a follow-up.

## Deviations

Three numbers were issued to this wave, D-9896, D-9897 and D-9898. All three are used and defined in the plan.

- **D-9896:** the planner's two rules (an ancestor's mark plans `unmeasured`; a missing account or project plans "Do it
  there") in `planner.ts`, S2's file.
- **D-9897:** the files the claim list leaves out: `limits.ts`, `accounts/opOutcome.ts`, `server.ts` beyond the pool
  doors and one line, `routes.test.ts`, `settings-writers-census.test.ts` and `consolidationCensus.ts`. Fix round 1
  added `settings/projectsListing.ts` (L1, `projectsListingVerdict`), which the `server.ts` projects closure calls.
- **D-9898:** the unrostered pool warning is the project pool door's alone, and a clear of an account's pool over a
  declared pool is refused `declared-pool`. Review 6268's F3 asked whether to keep that refusal; call 6402 kept it as
  this ledgered reading.

## Mutation table

Every row was re-applied at fix round 1's tip, against the six S4 files (and the file named in a row), and restored;
fix round 2 added the row for the projects closure's call and re-measured the one-listing row. A
red count is the number of failing cases measured there; the cases are named beside it. Some counts rose since the first
round, because fix round 1's cases go red under the same mutant. The files are abbreviated: *planner*
`settings-accounts-projects-planner`, *writers* `settings-accounts-projects-writers`, *readers*
`settings-accounts-projects-readers`, *char* the characterization, *acct* `settings-account-writers`, *pool*
`settings-pool-linking-writers`.

| Guard | Mutant | Red | Cases that go red |
|---|---|---|---|
| Ancestor mark (planner, D-9896) | `ancestorUnreadable` never asked | 15 | *planner*: the ten "S4 must close" cases (one account, one project, and the accounts, boxes and projects sections unreadable, each in a changes body and a paste); *writers*: the accounts and the projects section unreadable, each body shape (4); *readers*: "reads the projects section unreadable, so a change to the unread project plans refused, unmeasured, never Do it there" |
| Ancestor mark (with the writers registered) | the same mutant, same run | 4 of the 15 | *writers*: "the accounts section unreadable (changes)", "(paste)", "the projects section unreadable (changes)", "(paste)" |
| Missing instance (planner, D-9896) | `missingInstance`'s answer ignored | 5 | *planner*: "a changes body naming a missing account or project plans do-it-there, never moved", "a paste naming a project the walk has not listed…", "a paste naming an account the roster lacks…"; *readers*: "with every folder read, the listing stands and a project it does not hold plans Do it there"; *writers*: "plans `do-it-there` with the place, and Apply reports each `skipped`…" |
| Reader: on or off | a registry that did not list reads every account on | 3 | *readers*: "a registry that could not be listed is unreadable for every account, never on"; *writers*: "a registry that cannot be listed leaves every `enabled` unreadable (changes)…" and its "(paste)" twin |
| Reader: projects | a failed project listing leaves the section empty | 4 | *readers*: "a listing that failed, or no listing at all, makes the projects section unreadable, never empty", "reads the projects section unreadable, so a change to the unread project plans refused…"; *writers*: "the projects section unreadable (changes)…" and "(paste)" |
| Projects listing verdict (fix round 1, F1) | `projectsListingVerdict` ignores `unreadable` | 2 | *readers*: "reads the projects section unreadable, so a change to the unread project plans refused, unmeasured, never Do it there", "the verdict names a count and no folder…" |
| The projects closure's call of the verdict (fix round 2, review 6356's F1, call 6430) | `buildServer`'s projects closure back to the inline `registry !== 'listed' \|\| walk !== 'measured'` check, the verdict call dropped | 1 | `settings-route.test.ts`: "review 6356's F1 (call 6430): the composition root asks projectsListingVerdict, so a project entry the walk cannot read plans refused, unmeasured, never Do it there" |
| The settings pool reader's bound | its budget `Infinity` | 1 | `routes.test.ts`: "keeps all six consumers on a callback-started ten-second aggregate deadline" |
| One reader of the default | `decideAccountEnabledWrite` spells the default inline (`from ?? true`) | 1 | `late-census`: "the resolver, the planner, the direction, the export and the roll idle writer each call it" |
| Registration, the writers test's table | the account factory never registered there | 6 | *writers*: "null over `included` writes `credits`…", "plans `applies`, and Apply's line outcome is `refused` with the box's word…", "true plans `confirm` with the step-up…", "turning an account off plans `applies`…", "turning it on over a disabled account plans `confirm`…", "turning it on without the step-up is refused by the gate…" |
| Registration in `buildServer` (fix round 1, F5) | the `accountSettingWriters` registration behind `if (false)` | 1 | `settings-route.test.ts`: "review 6268's F5 (call 6403): the composition root registers the S4 account writers, so Check answers the account door's own word, never Do it there" |
| On or off: the guard on the act's own listing | never stops the op | 4 | *acct*: "a state that changes as the act lists is moved…", "an unlistable registry is unmeasured, and no op runs", "the live state already is the requested one: unchanged…", "the live state is not the change's from: moved…" |
| On or off: the re-measure | always `applied` | 2 | *acct*: "a registry that cannot be listed after the verb ran is unmeasured, never "on"", "a verb that said ok and left the marker where it was is unmeasured, never applied" |
| On or off: an unlistable registry | read as on | 2 | *acct*: "a registry that cannot be listed after the verb ran is unmeasured…", "an unlistable registry is unmeasured, and no op runs" |
| On or off: one listing before the op (finding 4) | a second registry listing just before the act's own | 3 | *acct*: "a registry that cannot be listed after the verb ran is unmeasured…", "lists the registry twice for a write: the act's own for its guard, then the proof", "a state that changes as the act lists is moved, and the op never runs (the guard asks that listing)" |
| Account actor (finding 2) | `actor.kind === 'operator'` instead of the gate's operator | 1 | *acct*: "the console sign-in's operator is not the gate's: a device labelled `phone 1a2b3c4d` is refused…" |
| Account actor | the operator check removed | 3 | *acct*: "a non-operator actor, and a subject that is not `<label> <8 hex>`, map to nothing", "an actor that is not the account gate's operator is unmeasured…", "the console sign-in's operator is not the gate's…" |
| Costliest class: the step-up | `stepUp` always false | 1 | *acct*: "true sends `fableBilling: included`, asks the step-up, and is applied once the reloaded roster reads it" |
| Account doors: the cap | the `account-v2` cap check removed from `doorRefusal` | 3 | *acct*: "check asks nothing of the box: the cap, an off-grammar id and an id the roster lacks…", "check: the same id, roster and cap refusals…", "the write asks the cap too: a fleet without it is refused unsupported…" |
| Costliest class: the writer's re-measure (review 6268's F2) | `after === to \|\| (after === null && to === false)` | 1 | *acct*: "review 6268's F2: an op that exits 0 and leaves the fact unset is unmeasured for false, never applied as `credits`" |
| Costliest class: the writer's re-measure | `?? false` on the reloaded fact | 2 | *acct*: "a roster that does not read the requested value after the op is unmeasured, never applied", "review 6268's F2: …" |
| Project pool: the guard asked at all | never asked | 2 | *pool*: "THE GUARD IS ASKED ON THE ACT'S OWN READ: one listing before the verb, and a tag that changed before it is moved", "is moved when the live tag is not the change's from…" |
| Project pool: the guard on the act's own read | asked on an earlier read | 1 | *pool*: "THE GUARD IS ASKED ON THE ACT'S OWN READ: one listing before the verb…" |
| Project pool: `poolProof` | always `applied` | 3 | *pool*: "a re-read that does not show the requested tag is unmeasured…", "a clear whose tag is still there is unmeasured"; *writers*: "a runner that exits 0 and writes nothing gives `unmeasured`, never `applied`" |
| Project pool: `projectPoolLive` | malformed or unreadable read as none | 2 | *pool*: "a re-read that does not show the requested tag is unmeasured…", "is moved when the live tag is not the change's from…" |
| Pools: the moved check | removed from `decideAgainstLive` | 5 | *pool*: "THE GUARD IS ASKED ON THE ACT'S OWN READ…", "answers the account body refusal, unmeasured, moved, unchanged, then the write…", "answers the project body refusal…", "is moved when the live tag is not the change's from…", "is moved when the resolved pool is not the change's from…" |
| Account pool: the declared-pool refusal (D-9898) | never refuses | 3 | *pool*: "null over a declared pool with no central edge is refused the same way…", "null over an account that declares a pool is refused declared-pool in check and in write…", "refuses a clear over a declared pool, whatever the live pool…" |
| Treat as public: the guard | always null | 3 | *pool*: "THE GUARD IS ASKED ON THE ACT'S OWN READ: an override that changed after the writer's read is moved…", "THE GUARD KEEPS THE KEY…", "the guard function: asked on the act's read…" |
| Treat as public: the key comparison in `treatAsPublicGuard` | removed | 2 | *pool*: "THE GUARD KEEPS THE KEY…", "the guard function: asked on the act's read…" |
| `overridePrivatePublicVerdict` (lifted) | always null | 3 | *char*: "refuses override private on a project last measured public (409 override-private-public)…"; `linking-routes`: "refuses override private while the last reading is public…"; *pool*: "refuses private on a repository last measured public, unless private is already stored" |
| Costliest class: the decider's read of the live fact | `costliestClassOf(live) ?? false` in `decideCostliestWrite` | 0 | survives, and changes no value: `documentValue` already reads `null` as the catalogue's default, `false` |

The `overridePrivatePublicVerdict` row was measured with every `linking-*` file beside the S4 files (25 files, 575 cases): 3
red. The reviewer measured 2 in the files it ran; the third is in `linking-routes`.

## The held paths

- **`server/src/server.ts`** was held by the projects team and pool fix (#5190, claim 11234, then 11283). The brief
  settled it: edit without the claim, and leave four places alone. They are untouched, measured on the diff from
  `origin/main` after fix round 1's merge: the `workspaceCreate` import line; the workspace create handler's 409
  `repository-not-in-product`; the products projection comment in the pool-sync GET (the paragraph naming the product
  pools registry file); and `server/test/pool-accounts-route.test.ts`, with its `pools-cross-side-products` case, which
  this wave does not edit. The edits are:
  - the two pool doors' handler bodies, now the lifted decider and act. Their doc comments are kept, with three added
    lines on the project pool door and four on the account pool door, each a blank ` *` line and its sentences;
  - six import lines, one of them the account routes' import, changed to also take `type AccountRouteDeps`;
  - the account routes' op arm and lane reader, shared with the writers;
  - the readings' `ProjectsSource`, `settingsPoolsRead` and, since fix round 1, the call to `projectsListingVerdict`;
  - the three registration lines.

  In fix round 1 a new claim, 11397 (Kit W24's package store), sat on the file. The holder answered a peer packet clear
  (its three hunks are elsewhere), the coordinator ruled the same (call 6406), and the round's edit is only the import
  and the projects closure. Whichever PR reaches the queue second absorbs the other by merging `main`.
- **The architecture spec** was held by desktop polish wave 250 (claim 11246, #5121, since merged). The edit is two names
  in the C1 row's server column, `poolSettingDecide.ts` and `poolSettingWriters.ts`; nothing else in the file. #5121 added
  `screens/FleetProgrammesRead.tsx` to the same row, and fix round 1's merge of `main` keeps both sides' names there. The
  `accounts/**`, `linking/**` and `settings/**` files, `settings/projectsListing.ts` included, are covered by their
  directory rows.
- **`readings.ts` and `late-census.test.ts`** were S3's claim 11253, released before this wave edited them.
