# Settings S3 (`settings-2b`): the Automation rows, the workers cap, the update intent and the renewal backstop

Programme effortless-install, wave 20, run 6186. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S3. Built on `ca8db85ffc`, then merged with `origin/main` at `ae9bd7ca2e`, whose second parent is #5157's merge
`6387a5005e`. This note is what the programme ledger should learn from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| 0. Roll idle's default | `shared/switches.ts` (`roll-idle-targets` reads `all`), `server/test/switches.test.ts` | Done, red first (1 failed on main's row) |
| Must close (review 6018's F5) | `server/test/single-definition/late-census.test.ts` | Done, CONTROL case red under each arm |
| 1. Characterize | `server/test/settings-automation-characterization.test.ts` (63 cases through HTTP) | Done; green on `main` (`ca8db85ffc`, 63 of 63, measured in a scratch tree holding only the test) and unchanged by every later commit |
| 2. Extract (C5) | `coord/dispatchAbandonDecide.ts`, `runCloseDecide.ts`, `delegationAdoptDecide.ts`, `coordSettingWriteDecide.ts` (L1); `coord/coordSettingActs.ts` (L4); `laneArm.ts`, `laneArmAnswer.ts`; the doors in `coord/routes.ts` | Done |
| 2. Extract (C3, C4, C2) | `coord/plainAutoMemoryDecide.ts`, `coordinatorAdvisorDecide.ts`, `scopeSweepDecide.ts`, `paneScopeStopDecide.ts`, `collectLaneSettingDecide.ts` (L1); `coord/launchSettingActs.ts`, `workspaceSettingActs.ts`, `paneScopeStopAct.ts` (L4); `collectLane.ts`; the doors in `coord/routes.ts` | Done |
| 2. Extract (C3, C7) | `continuity/renewalModeDecide.ts`, `renewalBackstopDecide.ts` (L1), `continuity/renewalSettings.ts` (L4); `update/intentBody.ts` (L1: `parseIntentBody` moved verbatim, and since fix round 1 `decideUpdateIntentWrite`), `update/updateIntentSetting.ts` (L4); `continuity/routes.ts`, `update/routes.ts` | Done |
| 3. Register, planner cases | `server/test/settings-automation-planner.test.ts`; `registerCoordRoutes` returns `settingWriters`; `server.ts`'s registration line | Done; the `server.ts` line was a held path (below), pinned in `settings-writers-census.test.ts` |
| 4. Readers | `server/src/settings/readings.ts`, `server/test/settings-automation-readers.test.ts`, `server/test/settings-route.test.ts` (one expectation) | Done |
| The default census | `late-census.test.ts`: every S3 decider and act file in the list, and each S3 write decider pinned as a caller of `documentValue`. For the update intent, the callers are its moved check `updateIntentMoved` and `updateIntentLiveOf`. A case of its own pins that `decideUpdateIntentWrite` asks them and that the act file reads no default itself (fix round 1) | Done |
| Place word (the coordinator's addition, mail 65213) | `shared/settingsCatalogue.ts` (`AT_SHADOW_LANES` reads `Settings › Debug › Shadow lanes`), the lane writer case, the door's comment | Done |

## Each door: decider, act, planner case

| Door (catalogue path) | Decider (L1) | Act (L4) | Planner / Apply case |
|---|---|---|---|
| Stall watch (`retiring.automation.stallWatch`) | `decideStallSettings`, `decideStallLevelWrite` | `applyStallSettings` | applied |
| Plain auto memory (`…plainAutoMemory`) | `decidePlainAutoMemory(Write)` | `applyPlainAutoMemory` | applied |
| Coordinator advisor (`…coordinatorAdvisor`, `…coordinatorAdvisorCap`) | `decideCoordinatorAdvisor`, `decideAdvisorChoiceWrite`, `decideAdvisorCapWrite` | `applyCoordinatorAdvisor` (writes the whole setting, only its field changed) | applied, each |
| Dispatch abandon (`…dispatchAbandon`) | `decideDispatchAbandon(Write)` | `applyDispatchAbandon` | applied |
| Run close (`…runClose.*`, three groups) | `decideRunClose`, `decideRunCloseHeld`, `decideRunCloseWrite` | `applyRunClose` | applied, each group |
| Collect lane (`…collectLane`) | `decideCollectLaneBody`/`Post` (reused), `collectLaneSignInRefusal`, `decideCollectLaneSettingWrite` | `applyCollectLane` | `off` to `live` dark: refused `sign-in-unarmed`, the door's words |
| Scope sweep (`…scopeSweep`) | `decideScopeSweep(Write)` | `applyScopeSweep` (verb-backed) | applied on a re-measured marker |
| Delegation adopt (`…delegationAdopt`) | `decideDelegationAdopt`, `…SignIn`, `…Caps`, `…Write` | `applyDelegationAdopt` (verb-backed; the writer's guard asked on the act's own listing) | applied on a re-measured marker |
| Shadow lanes rows (`retiring.lanes.<row>`) | `decideLaneArmBody`/`Post` (reused, through `laneArmVerdictOf`), `decideLaneArmWrite` | `writeLaneArm` (existing) | a row to `shadow`: applied |
| Pane scope stop (`…paneScopeStop`) | `decidePaneScopeStop(Write)`, `paneScopeStopStateOf` | `applyPaneScopeStop` (verb-backed) | `live`: unmeasured while the marker is not raised, applied once it is |
| Workers cap (`fleet.workersCap`) | `decideCaps` (reused), `decideCapsWrite` | `applyCaps`, its read-modify-write inside the caps door's own hold | up: `confirm`, class `spend`, yours alone, step-up asked; applied with it |
| Renewal mode (`retiring.continuity.renewalMode`) | `decideRenewalMode(Write)` | `applyRenewalMode` | applied |
| Renewal backstop (`…renewalBackstop`) | `decideBackstop(Write)` | `applyBackstop` (`{hour, zone}` in one call) | `{23, UTC}` applied; no `zone` refused (the document check's `bad-value` first; the writer's own `bad-request` through `planSettings`); `null` resolves to `BACKSTOP_DEFAULT` and writes hour 4, UTC |
| Update intent (`fleet.update.channel`, `.auto`, `.notify`, `.pinnedTag`) | `parseIntentBody` (reused, moved to `update/intentBody.ts`), `decideUpdateIntentWrite` and its moved check `updateIntentMoved` | `applyUpdateIntent` (its clock read right before `setIntent`) | channel to `dev`: 403 `step-up-required` without the step-up, applied with it; the other three applied |

## Readings, not deviations

- **Confirm-key doors.** The collect lane's `live`, a Shadow lanes row's `live` and a stall watch level whose effect asks
  a confirm take a key that the console's card computes from what it showed. A writer's `check` refuses
  `confirm-required`, its detail naming the card (`Settings › Debug › Shadow lanes`, `Settings › Automation`), and never
  computes or supplies a key, so Apply cannot turn on what the door asks a person to confirm.
- **Sign-in.** A writer reads the sign-in fact as `cfg.authEnabled`: Apply sits behind the account gate, so a line it
  writes is always signed in when sign-in is armed.
- **The moved check sits right before the write.** Where an act awaits a listing between the writer's read and its
  write (stall watch, run close, scope sweep, delegation adopt, the collect lane, the update intent), the act takes an
  optional guard asked on its own re-read, immediately before the write; a change in that window answers `moved`, never
  `applied`. Delegation adopt joined in fix round 1 (review 6231 F3). Pane scope stop needs no guard: its writer reads
  the marker, decides and calls the act with no `await` between, and the act lists nothing itself.
- **The update intent's stamp is taken after the sweep.** The door took `Date.now()` at `setIntent`, after its inventory
  await. The first move passed the stamp in before that await, a behaviour change. Since fix round 1 (review 6231 F4)
  the act takes a clock and reads it right before `setIntent`, so the old timing holds again.
- **Kept as is:** `update/intentBody.ts` (L1) imports the `UpdateIntentPatch` type from `coord/store.ts`; moving the
  type would edit the store, which this wave does not touch.

## Pins that moved with the code

- `collect-lane-route.test.ts`: the POST slice reads its actor once, now through `doorActorOf(req)` (named so, not
  `actorOf`, which `single-definition/ask-digest` reads as a second definition beside the accounts audit's), and the
  helper is defined once as the device actor or `flag-off`.
- `single-definition/child-reclaim.test.ts`: the door-side `setCollectLane` caller is
  `workspaceSettingActs.ts#applyCollectLane`, and the route's POST calls `applyCollectLane` once and `setCollectLane`
  never.
- `settings-route.test.ts`: with no coordination store, each Shadow lanes row is its own unreadable mark
  (`retiring.lanes.<row>`), where one unlisted collection mark stood.
- `settings-automation-writers-coord.test.ts`: the writer map holds more than the C5 paths, so its exact key check is
  `arrayContaining` over them.

CI on the first pushed head found more pins over the moved door code that no local run had read. They are fixed in two
rounds:

- **Ten pins and census rows moved to the acts and deciders that now hold the code**, in `stall-settings-route`,
  `coord-caps-route`, `lane-record-count`, `dispatch-mutex-gate`, `run-cap-derived` and
  `delegation-wave3.integration`. Their intent is unchanged: one writer for each of the stall and caps writes, and the
  caps readings still come after the coordination lock.
- **`dispatch-mutex-gate` accepts the caps act's `deps.serial` hold as a guard**, in `coordSettingActs.ts` only. A new
  case pins that the act's dependencies are built in one place, `routes.ts`'s `settingActDeps`, which binds `serial` to
  `coordMutex.run`. Its negative cases show the spelling guards nothing in another file.
- **Two source changes, not pin moves:**
  - the delegation act's dependencies pass `runCcd` straight through, as its siblings do, which the consolidation
    census expects;
  - an act's "the writer's guard stopped it" result is the one word `guarded`. As `stopped`, the hibernation census
    read it as a session lifecycle word, and as `guard-stopped` the coordination scanner in `mail-routes` read it as an
    undeclared refusal code.
- **The repointed pins are keyed on the parsed symbol** (`scan/symbols.ts`: `registerCoordRoutes.doorActorOf`,
  `registerCoordRoutes.settingActDeps`, and `applyStallSettings`'s implementation) and not on literal text in a file
  read. ARCH-06's ratchet in `single-definition/advance-switches` counts literal pins over `coord/routes.ts` and every
  other source file, and it may only shrink: the first repointing had raised `routes.ts` from 37 to 42 and given
  `coordSettingActs.ts` 4. The stall door's textual check that its handler sends the act's refusal is dropped, because
  M26's 409 already proves it through HTTP.

Fix round 1 (review 6231 F8) tightened two of those pins and kept a third as it was:

- **`dispatch-mutex-gate` finds the act's deps by their type.** It now finds every value built as `CoordSettingActDeps`
  under `server/src`, whatever it is named, and the `serial:` each one binds. It expects exactly one, in `routes.ts`,
  bound to `coordMutex.run`. A CONTROL case shows a second builder, under any name, with the serialiser it binds.
- **`coord-caps-route` drops a whole-file test of `routes.ts`.** That test only checked that `applyCaps(` appears
  somewhere in the file, which proved less than the pin on the handler's own slice above it. In its place, the one
  `setCaps` call is pinned inside the act's own symbol.
- **`stall-settings-route` keeps its `> 300` floor** (it was `> 400`). The handler is shorter now that the act holds
  the write, and the floor is only a CONTROL that the slice is the handler.

## Known limits (the Tasks 3 and 4 review)

- **`fleet.update.auto` and `.notify` cannot read unreadable.** The store folds a word this build does not know to
  `INTENT_AUTO_FALLBACK` (`off`) or `INTENT_NOTIFY_FALLBACK` (`channel`) inside `intentOfDb`, and those are the
  catalogue's defaults, so after a rollback over a newer word the export spells `null`. The reader keeps every
  distinction it receives and receives none here. The cure is in `coord/store.ts` (keep the unknown word, as `channel`
  now is), which this wave does not touch: follow-up `intent-unknown-word-1`, filed in the settings epic. `channel` itself is fixed: a present row with a channel this
  build cannot name reads unreadable (an earlier review's F8).
- **`retiring.automation.collectLane` is the stored choice.** The reader reads the collector's row through
  `measureCollectLaneRow`, not the door's control state (`collectLaneControl`, which also reads the lane's journal), so
  with `coord.db` restored alone the card reads the lane safety-stopped while the export shows the stored `live`. The
  entry is the choice a person writes, and Apply's `off` still stops it; showing the control state would need the
  journal in `SettingsReadDeps`, a `server.ts` change.
- **An export taken before this upgrade is stale after it.** Keys that read `{"unreadable":true}` before now read values,
  and the revision covers every writable key, so a pre-upgrade paste is refused `stale` and nothing is written; the
  person exports again. The same holds whenever a later wave adds a reader, and a short registry listing outage moves the
  revision through the three marker rows.
- **The backstop with no `zone` through Apply** is refused by the shared document check first (`bad-value`, 400
  `bad-document`), so the door's own words show only through `planSettings` with the writer's check; the planner test
  pins both.

## Deviations

Three numbers were issued to this wave, from D-9851 on. One is used; the two after it are unused, and are not spelled
here, so no tracked file names a number above the ledger's high-water.

- **D-9851:** three L1 files S3's file table does not name, `coord/coordSettingWriteDecide.ts` (C5),
  `update/intentBody.ts` (C7) and `collectLaneSettingDecide.ts` (C4), each so that an act and its door share one decider
  without importing each other. Defined in the plan. In fix round 1 its text was extended (review 6231 F9) to name
  `decideUpdateIntentWrite` in `intentBody.ts`, and the four files S3 edits that the plan's claim list leaves out:
  `coord/laneArm.ts`, `coord/laneArmAnswer.ts`, `collectLane.ts` and the Shadow lanes door in `coord/routes.ts`.
  No new number was taken.

## Mutation table

| Guard | Mutant | Result |
|---|---|---|
| Roll idle's default (Task 0) | `roll-idle-targets` default back to `coordinators` | killed: `switches.test.ts` arm red (main's row) |
| Default census: binding-element arm (must close) | the `{ value }` binding arm off | killed: CONTROL (6018) red |
| Default census: bracket arm (must close) | the `['value']` arm off | killed: CONTROL (6018) red |
| Default census: bound name (must close) | `isDefault` drops names bound to a default | killed: CONTROL (S2) and CONTROL (6018) red |
| C5 writers' moved check (review of `72d80036c7`) | stall watch and run close write without the guard asked after their listing | killed: the race cases answer `applied`, not `moved` |
| C5 writers' compare-and-set | a conflict retried instead of answered | killed: "a compare-and-set conflict answers moved at once and is never retried". Nothing is written under the mutant, because the mock always answers conflict. The case goes red on its `toHaveBeenCalledTimes(1)`, and on the expected `moved`: the retry throws, and `safeWrite` turns that into `unmeasured` (review 6231 F2.3) |
| Run close's held refusals | narrowed to `unmeasured` | killed: the owner's word is asserted |
| Update intent's check (review of `610d4bbbef`) | the node-list read left to reject | killed: the check rejects instead of `nodes-unreadable` |
| Update intent's precondition | `setIntent` without the synchronous precondition | killed: the race answers `applied`, not `moved` |
| Renewal and backstop store failures, an unknown stored channel | each mapped to a default | killed: each case asserts `unmeasured` |
| Collect writer, `write-failed` (review of `cd3962cb0d`) | the mapping to `unmeasured` off | killed: answers `refused write-failed` |
| Collect writer, the `marker` arm | the arm writes instead of refusing | killed: 2 of 30 red in `settings-automation-writers-launch`, "`off` while the legacy marker still controls … is refused marker-still-controls" and "the marker arm is the verdict's own: the store is never asked …" (measured in fix round 1) |
| Collect writer's race | the row read before the listing, as the extracted code did | killed: answers `applied`, not `moved` |
| Scope sweep's race | the guard always passes | killed: the verb runs and answers `applied` |
| Scope sweep's one listing | a second listing put back | killed: three listings counted, not two |
| Readers: the backstop (Task 4) | a failed read answers the default | killed: 2 of 17 red |
| Readers: the channel | a present row's null channel reads `null` | killed: same run |
| Readers: every key of the wave has one | two readers back to "no reader" | killed: 7 of 45 red (readers and planner) |
| The composition root registers S3's writers (`settings-writers-census.test.ts`) | `registerSettingWriters(settingWriters, coordRoutes.settingWriters)` removed from `buildServer` | killed: 1 of 10 red |
| Workers cap: the hold (measured by review 6231) | `deps.serial` replaced by a pass-through | killed: 4 red (`coord-caps-route`'s third-actor case and its lock scan, `dispatch-mutex-gate`'s call-site census, the writer's hold case) |
| Workers cap: the cap in force (review 6231) | read outside the hold, and used by the guard and the feed row | killed: 2 red ("holds the merge base under the lock …" and the writer's hold case) |
| Workers cap: the merge base (review 6231) | `current` read outside the hold | survived, and equivalent while the cap has one dial: `current` only supplies the fields a change does not touch. It would matter if a second dial came back |
| Update intent's decision (fix round 1, F1) | `decideUpdateIntentWrite`'s moved arm dropped | killed: 2 of 33 red in `settings-automation-writers-continuity` (the decision table and the writer's moved case) |
| Update intent's decision (F1) | its `unchanged` arm dropped, so the live value again is written | killed: 2 of 33 red (the same two cases) |
| Update intent's act (F1) | the second `updateIntentMoved`, before `setIntent`, never asked | killed: 1 of 33 red ("an auto the door wrote while the inventory sweep ran is moved") |
| Update intent's stamp (F4) | the clock read before the inventory await | killed: 1 of 33 red ("the act stamps the write after the inventory sweep, never before it") |
| Delegation adopt's guard (F3) | the guard never asked on the act's listing | killed: 2 of 38 red in `settings-automation-writers-coord` (the new race case, and the applied case's later `moved`) |
| Delegation adopt's one listing (F3) | the writer lists once more before the act | killed: 1 of 38 red ("lists the registry once before the verb and once after it") |
| The act deps' one builder (F8) | `routes.ts` binds `serial` to a pass-through | killed: 1 of 12 red in `dispatch-mutex-gate`. A second builder under another name shows in the new CONTROL case |
| Pane scope stop's reader (F10) | the owner's mapping fed the opposite marker | killed: 2 of 17 red in `settings-automation-readers` |

## The held paths

Both were held by other sessions through the wave: `server/src/server.ts` by the Overlord start-lane wave (#5157), and
the architecture spec by desktop polish wave 250 (#5121). Every other edit was done first. Then the coordinator
settled the order (mails 65339, 65344, 65348): apply both now, one commit each, under the holders' claims, since the
edits are additive and in regions the holders' wave intents do not name.

- **`server.ts`:** #5157 landed first, and this branch absorbed it in merge `ae9bd7ca2e`, keeping S3's lines after
  roll idle's as the coordinator ordered (mail 65382). The edit is the registration in `buildServer`'s
  `deps.coord` block, after roll idle's line: `coordRoutes.settingWriters`, `renewalSettingWriters`, and
  `updateIntentWriters` where the update intent's journal exists, plus their two imports.
- **The spec:** #5121 is still an open draft and parked, so S3 may land first and wave 250 absorbs the conflict; its change in the file is the C1
  row, above S3's rows. The edit is the file rows in the server column: C2 `coord/paneScopeStopDecide.ts`,
  `coord/paneScopeStopAct.ts`; C3 `coord/plainAutoMemoryDecide.ts`, `coord/coordinatorAdvisorDecide.ts`,
  `coord/launchSettingActs.ts`; C4 `collectLaneSettingDecide.ts`, `coord/scopeSweepDecide.ts`,
  `coord/workspaceSettingActs.ts`. Without the C4 row for `collectLaneSettingDecide.ts`, `rings/totality` is red.

When the first push was measured, neither holder had landed. #5157 merged after that, as `6387a5005e`, and this branch
absorbed it in merge `ae9bd7ca2e` with no conflict. Nothing from #5121 is merged into this branch.
