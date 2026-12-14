# Wave 377 (coordinator unattended work, wave U1): the unattended-step lane, in shadow

Plan: [`2026-12-12-coordinator-unattended-work.md`](../../plans/2026-12-12-coordinator-unattended-work.md), wave U1,
Tasks U1-1 to U1-8, after step 0, the follow-ups of U0's review. Spec:
[`2026-12-12-coordinator-unattended-work-design.md`](../../specs/2026-12-12-coordinator-unattended-work-design.md),
revision 2, §3, §4.1 and §6.1 to §6.7, with Table 12's cases.

The lane only records. It sends no mail and no push. Each rung it would send is stored as `delivery: 'shadow'`, with
one record-only feed line per digest. The Shadow lanes row `stall-unattended` is seeded `shadow`, and its gate stands
until the delivery wave (U5).

## Step 0: the follow-ups of U0's review

- **F1** (`a1f3832eb9`, a behaviour change in a commit of its own): the plan read puts `workMapFactsOf`, `opts.now()`,
  the verdicts read and `workMapOf` inside one `try`. A throw prints the old warning,
  `workMapFacts.ts#workMapThrewLine`, which is now the one place that line is written. It answers
  `work: { unreadable: 'read-failed' }` and still serves the plan. The stale "F15" comment is reworded.
  `work-map-facts-followups.test.ts` has the case with the decider throwing.
- **F2** and **F3** (`b82ce92213`, tests only):
  - **F2:** the route's clock reaches `itemsFor`. An item held until a later time is absent from the answer, and one
    held until a passed time is present.
  - **F3:** the goals' done-when reaches the view. Marking a checkpoint met moves `proved` from false to true.
  - **Mutants, all three killed:** a constant clock of 0, a constant far ahead, and `doneWhen ?? []` read as `[]`.
- **F4** was not done, because U0's note was not touched otherwise.

## What was built, by task

- **U1-1** (`668029384e`): the gate, `stall-unattended-gate.test.ts`, with its fixture
  `helpers/unattendedGateFixture.ts`. It drives `sweepStalls` over a real `coord.db` in a fixture HOME. It was red by
  behaviour: 34 failed, 12 passed (the cases where no line is expected) and 1 expected failure (C14, the Live delivery
  this wave does not build). The orphan arm's characterization, `stall-orphan-fill-characterization.test.ts`, is
  green, and it stayed unchanged through U1-7.
- **U1-2** (`0ff0033286`): the vocabulary in `shared/unattended.ts`, and the `stall-unattended` Shadow lanes row with
  its text and its floor of 20.
- **U1-3** (`6417cb617a`): the lane's readers, each placed beside its owner:
  - `coordCallsStore.ts#liveProgrammeBlocksOf`;
  - `programmeLifecycleStore.ts#activeBoundProgrammesOf`;
  - `runTipStore.ts#runTipSeenAt`;
  - `stall.ts#stallSelfNoticeAt` (`stall.ts` measured 1503 lines before and 1506 after, against its cap of 1513).
- **U1-4** (`9838c78eaa`): the decider, `coord/unattended.ts` (L1). An episode is keyed on the plan ticket's numeric
  `plan_tickets.id`, taken from the `ticketIds` map the lane builds from the stored plan. A ready ticket with no id
  reads unmeasured (`ticket-id-unread`). Every unmeasured reason the programme row stores is an L0 word.
- **U1-5** (`254a8b4b05`): migration 174 adds the three tables and the shadow seed. `coord/unattendedStore.ts` (L3) is
  the one writer of the three tables.
- **U1-6** (`742e0da015`): `CoordStore.laneRecordCount(lane)`, the span words a digest floor uses, and the two doors
  that can arm the row.
- **U1-7** (`14651b63e1`):
  - The lane, `coord/unattendedLane.ts` (L4, C5).
  - The wiring, `unattendedWiring.ts` (K, L4).
  - The seam in `watch.ts#stallPass`. The judges fill a runs map keyed by run id and a sessions map. Bound coordinators
    are read once a pass and filled before the orphan arm. There is one wiring call in its own `catch`, and a
    count-only call at each of the two candidate returns, not before the `arming.disabled` return.
  - The K row of the architecture spec names `unattendedWiring.ts`.
  - The gate is green.
- **U1-8** (`90e31b300d`):
  - `stall-unattended-census.test.ts`: the import census, the four one-reader tables (empty, with their checks), and
    the disabled sweep.
  - `stall-unattended-mutants.test.ts`: six cases that kill the mutants which first survived.

**Migration slot.** Slot 172 holds M1's plan act record, and slot 173 was taken by another programme's wave
(`claude_builds`). By the plan's rule this wave moved up one, to slot 174 (`user_version` 173 to 174).
`migration-slots.test.ts` pins `[173, 'CREATE TABLE coord_unattended_episodes']`.

**Order.** U1-2 and U1-3 were committed before U1-1 because they were built in parallel. The gate's first run came
after both and was still red by behaviour, because no lane code existed yet.

## Watched files

| File | Net code lines (cap) | Note |
|---|---|---|
| `watch.ts` | +19 (40) | the growth check's own count; no new `FleetWatcher` method |
| `store.ts` | +30 (40) | one-line delegates, `laneRecordCount`, `programmeReviewRuns` (fix round 1) and imports |
| `schema.ts` | +16 (40) | one migration entry, several columns to a line |
| `routes.ts` | 0 (40) | one replaced argument |
| `stall.ts` | +3 | 1506 lines against its cap of 1513 |

`OUTWARD_EDGE_EXEMPTIONS` stays empty.

## The two per-pass costs U1-7 names

- **The fill:** 2 extra agent reads per bound idle coordinator per pass (its turn marker and its live-state file), plus
  one SQLite mail read. A coordinator in the stall pass's `judged` set costs nothing extra. A ball-only coordinator
  is outside that set: the coord-ball judge fills its entry, and the fill reads it again (one more live and marker
  read a pass) and overwrites it with the orphan-shaped input. That is harmless to the record (review F6c).
- **The armed cap read:** one `workerFactsFor` call per counted session, only on a pass where the unarmed count reads
  full while `cap-counts-working` is Live. The wiring test counts 2 calls for 2 counted sessions, and 0 when there is
  room or the row is not Live. `admitFreedSlot` is never called.

## Departures, by slug

- **`active-bound-lists-unknown`** (D-9677): `activeBoundProgrammesOf` also lists a stored state of `unknown`, so C4's
  undecidable state is counted unmeasured, never folded into "not active".
- **`watcher-port-reach-only`** (D-9678): `WatcherCoordMember` does not gain `stepWordsAt` or `firstMoveSince`.
  `rings/watcher-store-port.test.ts` fails any port member that nothing in its scope reaches. This was measured: adding
  the two members reds it.
- **`store-times-explicit`**: `markUnattendedRungs(due, at, delivery, mailKey)` and `endUnattended(key, endedBy, now)`
  take the time as an argument, because the plan's signatures carried none.
- **`judge-applies-steps`**: `judgeUnattendedProgramme` also applies the decider's open, end and keep steps, so one
  programme's pass is one transaction. `openUnattended` and `endUnattended` stay callable on their own.
- **`rungs-own-transaction`**: `markUnattendedRungs` opens the transaction for its digest itself. The lane may not name
  the store's database handle (`core-vocab`). It is still one transaction per digest, and the store is still its one
  writer.
- **`via-ceiling-sticky`**: `viaCeiling` keeps the larger of the old and new values, while `delivery` is overwritten by
  each rung. The floor counts shadow r1 digest keys by UTC calendar day.
- **`count-only-word`**: the count-only pass stores the existing word `no-judged-input`. Why it ran appears only in its
  warning line.
- **`asks-through-currentFor`**: the lane reads asks through `questions.ts#currentFor`, because a direct `currentAsksFor`
  call fails the `ask-digest` census, a file held by another session and not edited here.
- **`span-plural`**: `spanShort` reads `'<p> programmes over <d> days'`, as the spec words it, with no singular form.
- **`gate-assertions-to-spec`**: U1-7 corrected three gate assertions to Table 12:
  - **C22:** with no run, ticket A is ready too, so the digest line is keyed by the oldest episode, ties broken by
    ticket id.
  - **C10:** the "moved anyway" count counted one event twice, and now counts it once.
  - **C23:** Y's tip row is set back two hours, so the dispatch time is the only fact that differs.
- **`wiring-test-after-code`**: `unattended-wiring.test.ts` was written after the wiring, not red first. U1-8's
  mutants 81 to 87 and 139 show its cases red against the wiring they pin.
- **`unmeasured-words-beyond-three`** (D-9679): five reasons beyond U1-2's three, each a value the decider cannot
  decide; a run's unmeasured fact rides by its own name, and `run-fact-unread` is gone.
- **Known limit `unattended-plan-read-pick`** (review F4): the lane's `plan` dependency is still the whole
  `PlanStorePort` type, writers included, and the census reads imports, not calls. Narrowing it to a read-only `Pick`
  needs U0's `readPlanView` and `workMapFactsOf` to take that `Pick` too, which reaches outside the lane's own files,
  so this round stops at the comment fix. Follow-up: `unattended-plan-read-pick`.

## Fix round 1 (review of the first wave-done)

- **F1:** `CoordStore.programmeReviewRuns` reads a programme's active review runs from stored columns, and `runsOf`
  pairs each with its judged input. One the judges skipped answers `no-judged-input`, so the programme reads
  unmeasured. Gate case "F1" (a dispatched review run whose mail read fails) shows no episode and no rung; mutant 141
  kills it.
- **F2:** each programme-level call in `judgeProgramme` throws by its own name, and the pass's catch counts it with
  `countUnmeasured` inside its own `try`. Gate case "F2"; mutant 142.
- **F3:** D-9679; decide case "named by that fact"; mutant 145.
- **F4:** the census comment and the lane's header now say the scan is of imports; the known limit above.
- **F5:** the gate's r3 case (C6's control) asserts the stored `delivery` is `shadow`; mutant 143. O4 is E6.
- **F6:** `unattendedCountOnly`'s doc and C4d name `ACTIVE_RUN_STATES` with its `unknown` arm (mutant 144); the
  count-only comment says a gap is read only after two or more missed sweeps; the fill's comment and the cost note
  are corrected; the `watch.ts` row gives the growth check's +19.

## Process slips

- In step 0, the import lines of `planRoutes.ts` were edited with `sed -i`, not with the file tools.
- In U1-4, a subagent rewrote the decide test's imports with a Python script and appended to `unattended.ts` with a
  shell heredoc. The content was reviewed afterwards.
- The run/session census (`run-session-census.test.ts`) was not among the guards run before the first push, and the
  PR's first fast run was red on it: the lane added three mail-recipient tests (one more `m.toId === input.sessionId`
  in `stall.ts`, for `stallSelfNoticeAt`, and two `d.toId === c.sessionId` in `coord/unattended.ts`). None reads a run.
  The fix names them in `NOT_BINDING_SITES` with their reasons, as the census's other mail-recipient rows are; the
  file's holder agreed to the hunk before it was made.

## Mutants

Each mutant was made by the plan's practice:

1. save a copy and its sha256;
2. make one in-place edit;
3. run the named case red;
4. restore by `cp`;
5. check `cmp` and the sha256.

At the end, every source file matched its committed state.

**Before U1-8 (all killed):**
- **Step 0:** the three listed above.
- **U1-4:**
  - the turn ceiling dropped;
  - `waiting` read only through `turnWordOf`;
  - the live-word half dropped;
  - an unmeasured cap folded to room;
  - `longTurn` never carried;
  - `episodeSteps` ending `held:moving`;
  - `hasCurrentPhase` keyed on phases;
  - the coordinator word on the step side;
  - the grace counted from the wrong base;
  - the watch-notice clearance dropped;
  - the block ceiling removed;
  - the digest count off by one;
  - not-ready on an unmeasured reading;
  - the mail hold holding r3;
  - the 30-minute moving boundary;
  - the rung-due boundary.
- **U1-5:**
  - the compare-and-set dropped;
  - the floor counting marks;
  - the count-only pass stamping `lastJudgedAt`;
  - one `longTurn` for every key;
  - the history change check skipped;
  - `stepWordsAt` answering the current word.
- **U1-6:**
  - `flowShadowSends` put back at the route;
  - `flowShadowSends` put back at the switch-item act;
  - the Flows count answered for `stall-unattended`;
  - a lane with no reader answered 0;
  - `spanShort` ignored;
  - `detail` dropped.

**U1-8's ledger:**
- **Totals:** 140 rows. 128 killed, 4 equivalent and 1 invalid run. Seven survived at first; each was killed by a
  new case, and its rerun is its own row. Fix round 1 adds rows 141 to 145, all killed, and E6 (stated, not run).
- **Required kills:** all of them are in the table.
- **C14:** it stays an expected failure, because the Live delivery belongs to U5.

| # | file | edit | killing case | result |
|---|---|---|---|---|
| 1 | unattendedLane.ts | `import { capsMeasured } from './dispatch.js'` added | census: lane import census | killed |
| 2 | unattendedLane.ts | a top-level `setTimeout(...)` call added | census: lane calls neither setTimeout nor setInterval | killed |
| 3 | watch.ts | count-only call placed before the arming.disabled return | stall-unattended-census.test.ts -t "Step 2" | killed |
| 4 | test/stall-unattended-census.test.ts | Step 1b: a READY_COUNT_CONSUMERS row naming a symbol that does not resolve | stall-unattended-census.test.ts -t "Step 1b" | killed |
| 5 | test/stall-unattended-census.test.ts | Step 1b: a READY_COUNT_CONSUMERS row whose function reads neither reader (inline-style consumer) | stall-unattended-census.test.ts -t "Step 1b" | killed |
| 6 | test/stall-unattended-census.test.ts | Step 1b: a START_KEY_USERS row whose function does not name startKeyOf | stall-unattended-census.test.ts -t "Step 1b" | killed |
| 7 | coord/unattended.ts | hold removed: fleet pause (heldOf) | the U1 unit files | killed |
| 8 | coord/unattended.ts | hold removed: programme state paused (heldOf) | the U1 unit files -t "readyStepsOf\|readinessOf" | killed |
| 9 | coord/unattended.ts | hold removed: programme state done (heldOf) | the U1 unit files | killed |
| 10 | coord/unattended.ts | hold removed: programme state abandoned (heldOf) | the U1 unit files | killed |
| 11 | coord/unattended.ts | hold removed: plan ended (heldOf) | the U1 unit files | killed |
| 12 | coord/unattended.ts | doubt removed: pause unmeasured -> unmeasured (readyStepsOf) | the U1 unit files | killed |
| 13 | coord/unattended.ts | doubt removed: state unknown -> unmeasured (readyStepsOf) | the U1 unit files | killed |
| 14 | coord/unattended.ts | suspension removed: moving (readinessOf) | the U1 unit files | killed |
| 15 | coord/unattended.ts | suspension removed: cap-full (readinessOf) | the U1 unit files | killed |
| 16 | coord/unattended.ts | suspension removed: block (readinessOf) | the U1 unit files | killed |
| 17 | coord/unattended.ts | suspension removed: busy (coordinatorWordsOf) | the U1 unit files | killed |
| 18 | coord/unattended.ts | suspension removed: dialog (mapped to coordinator-unmeasured) | the U1 unit files | killed |
| 19 | coord/unattended.ts | suspension removed: limit (mapped to coordinator-unmeasured) | the U1 unit files | killed |
| 20 | coord/unattended.ts | suspension removed: queued mail (coordinatorWordsOf) | the U1 unit files | killed |
| 21 | coord/unattended.ts | suspension removed: renewing (coordinatorWordsOf) | the U1 unit files | killed |
| 22 | coord/unattended.ts | suspension removed: coordinator-unmeasured for a null coordinator input | the U1 unit files | killed |
| 23 | coord/unattended.ts | suspension removed: coordinator-unmeasured for an unreadable live word | the U1 unit files | equivalent (E1) |
| 24 | shared/unattended.ts | L0 table: busy moved to the step side | the U1 unit files | killed |
| 25 | shared/unattended.ts | L0 table: coordinator-unmeasured moved to the step side | the U1 unit files | killed |
| 26 | shared/unattended.ts | L0 table: limit moved to the step side | the U1 unit files | killed |
| 27 | shared/unattended.ts | L0 table: moving moved to the coordinator side | the U1 unit files | killed |
| 28 | shared/unattended.ts | L0 table: cap-full moved to the coordinator side | the U1 unit files | killed |
| 29 | coord/unattended.ts | moving suspension ends the episode held:moving again (episodeSteps) | stall-unattended-gate.test.ts -t "C20\|C21\|C15\|C16\|C7:" | killed |
| 30 | coord/unattended.ts | moving suspension adds to blockSuspendedMs | the U1 unit files | killed |
| 31 | coord/unattended.ts | grace given to a deferring suspension (lastBlockedAt stamped for any held word) | the U1 unit files | killed |
| 32 | coord/unattended.ts | a blocking suspension (block) loses the grace stamp | the U1 unit files | killed |
| 33 | coord/unattended.ts | grace counted from the pass's now (now - now) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C9\|grace" | killed |
| 34 | coord/unattended.ts | grace counted from a later base standing in for the block's expiresAt (lastBlockedAt + 2h) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C9\|grace" | killed |
| 35 | coord/unattendedLane.ts | grace counted from the block's expiresAt (lane stamps lastBlockedAt with it) | stall-unattended-gate.test.ts -t "C9" | killed |
| 36 | coord/unattendedStore.ts | lastBlockedAt never written (keepInTx) | stall-unattended-gate.test.ts stall-unattended-store.test.ts -t "C9\|lastBlockedAt\|block" | killed |
| 37 | coord/unattended.ts | lastBlockedAt re-stamped past the block ceiling (stamp from r.suspensions, not the per-episode held) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C18\|ceiling" | killed |
| 38 | coord/unattendedStore.ts | rungsInLongTurn never incremented (markUnattendedRungs) | stall-unattended-gate.test.ts stall-unattended-store.test.ts -t "C28\|LongTurn\|longTurn" | killed |
| 39 | coord/unattendedStore.ts | capFullFreedSlot never incremented | the U1 unit files | killed |
| 40 | coord/unattendedStore.ts | stepWord left set after its suspension ends (null never written) | stall-unattended-store.test.ts stall-unattended-gate.test.ts -t "side\|word\|Word\|C8\|C9" | killed |
| 41 | coord/unattendedStore.ts | stepWord never written on a keep (keepInTx returns before the update and the history row) | the U1 unit files | killed |
| 42 | coord/unattended.ts | busy stored as the step word (keep step carries the coordinator word) | stall-unattended-store.test.ts stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "side\|word\|Word\|C8\|busy" | killed |
| 43 | coord/unattended.ts | limit stored as the step word (keep step carries the coordinator word) | stall-unattended-store.test.ts stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "side\|word\|Word\|C8\|limit" | killed |
| 44 | coord/unattendedStore.ts | change check reads the history's newest row instead of the stored stepWord | the U1 unit files | killed |
| 45 | coord/unattendedStore.ts | history row written on every pass, not on a change | the U1 unit files | killed |
| 46 | coord/unattendedStore.ts | history row never written on a change (keepInTx) | the U1 unit files | killed |
| 47 | coord/unattendedStore.ts | stepWordsAt filters words itself (drops episodes with a word) | the U1 unit files | killed |
| 48 | coord/unattendedStore.ts | lastReading never written on a read pass | the U1 unit files | killed |
| 49 | coord/unattendedStore.ts | no-current-phase written for a finished plan with no candidate | the U1 unit files | killed |
| 50 | coord/unattended.ts | an active-epic candidate of an unphased plan opened as a ready step | stall-unattended-decide.test.ts stall-unattended-store.test.ts | killed |
| 51 | coord/unattended.ts | block ceiling moved to 23 hours | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "ceiling\|C18" | killed |
| 52 | coord/unattended.ts | block ceiling moved to 25 hours | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "ceiling\|C18" | killed |
| 53 | coord/unattended.ts | block ceiling removed from episodeSteps (held = r.suspensions) | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "ceiling\|C18" | killed |
| 54 | coord/unattended.ts | viaCeiling never set by unattendedRung | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "viaCeiling\|C18" | killed |
| 55 | coord/unattended.ts | not-ready ending dropped (only progress ends a vanished ticket's episode) | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "C25\|not-ready\|ends" | killed |
| 56 | coord/unattended.ts | not-ready ending applied on an unmeasured reading | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "unmeasured\|C4\|C24\|C3d\|C25" | killed |
| 57 | coord/unattended.ts | gap ending dropped | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "C26\|gap" | killed |
| 58 | coord/unattended.ts | gap end constant moved 24h -> 25h | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "C26\|gap" | killed |
| 59 | coord/unattendedLane.ts | the gap rule dropped (gapPass always false) | stall-unattended-gate.test.ts -t "C4\|C9\|C13" | killed |
| 60 | coord/unattended.ts | a run read as moving by its state word (working) | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "movingOf\|state word\|F:\|C7\|C15" | killed |
| 61 | coord/unattendedLane.ts | a run read as moving by a reply (worker mail read as produced) | stall-unattended-gate.test.ts -t "C15\|C16\|C7\|F:" | killed |
| 62 | coord/unattendedLane.ts | a run read as moving by a re-advance (activation time read as the dispatch time) | stall-unattended-gate.test.ts -t "C15\|C16\|C7\|F:" | survived, then killed by C16b |
| 63 | coord/unattendedLane.ts | a run read as moving by the r1 floor (a stall notice's time read as produced) | stall-unattended-gate.test.ts -t "C15\|C16\|C7\|F:" | killed |
| 64 | coord/unattendedLane.ts | re-advance mutant again, against the new case C16b (stall-unattended-mutants) | stall-unattended-mutants.test.ts | killed |
| 65 | coord/unattendedLane.ts | an in-place run read as still instead of unmeasured | stall-unattended-gate.test.ts -t "C24" | killed |
| 66 | coord/unattended.ts | turn fact dropped (a busy working marker yields none) | stall-unattended-gate.test.ts -t "C27" | killed |
| 67 | coord/unattended.ts | UNATTENDED_TURN_CEILING_MS check dropped (any old working marker reads moving) | stall-unattended-gate.test.ts -t "C28\|C29b" | killed |
| 68 | coord/unattended.ts | turn ceiling raised to 2h15m (past 2h10m) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C28\|C29b\|ceiling" | killed |
| 69 | coord/unattended.ts | turn ceiling lowered to 1h55m | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C27\|C28\|C29b\|ceiling" | killed |
| 70 | coord/unattended.ts | live-word half dropped (a working marker alone is moving) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C29\|turnFactOf" | killed |
| 71 | coord/unattended.ts | live word read before the marker (turnFactOf) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C29a\|turnFactOf" | killed |
| 72 | coord/unattended.ts | live word read before the ceiling (turnFactOf) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts -t "C29b\|turnFactOf" | killed |
| 73 | coord/unattended.ts | a working view with turnAt null read as moving | the U1 unit files | killed |
| 74 | coord/unattended.ts | an unknown live word mapped to busy (a turn in progress) | the U1 unit files | killed |
| 75 | coord/unattended.ts | raw waiting word read only through turnWordOf (rerun of a U1-4 mutant) | the U1 unit files | killed |
| 76 | coord/unattended.ts | longTurn never carried from RunFacts to Readiness (rerun of a U1-4 mutant, with C28) | stall-unattended-decide.test.ts stall-unattended-gate.test.ts -t "longTurn\|C28" | killed |
| 77 | coord/unattendedLane.ts | longTurn on the DueRung always false (rungsInLongTurn never incremented through the lane) | stall-unattended-gate.test.ts -t "C28\|C19" | killed |
| 78 | coord/unattendedStore.ts | one viaCeiling (first DueRung's) applied to every key of a mark | stall-unattended-store.test.ts stall-unattended-gate.test.ts -t "C19\|DueRung\|longTurn\|per" | killed |
| 79 | coord/unattendedStore.ts | one contextAtR1 (first DueRung's) applied to every key of a mark | stall-unattended-store.test.ts stall-unattended-gate.test.ts -t "C19\|DueRung\|longTurn\|per" | killed |
| 80 | coord/unattendedStore.ts | one longTurn (first DueRung's) applied to every key of a mark (rerun of U1-5 mutant with C19 variant) | stall-unattended-store.test.ts stall-unattended-gate.test.ts -t "C19\|DueRung\|longTurn\|per" | killed |
| 81 | unattendedWiring.ts | unattendedCapOf answers room when the read throws | unattended-wiring.test.ts | killed |
| 82 | unattendedWiring.ts | unattendedCapOf answers room at the cap | unattended-wiring.test.ts | killed |
| 83 | unattendedWiring.ts | unarmed count read while the cap-counts-working row is Live (armed read skipped) | unattended-wiring.test.ts | killed |
| 84 | unattendedWiring.ts | freedSlot dropped from the full fact (always false) | unattended-wiring.test.ts | killed |
| 85 | watch.ts | the stall pass calls admitFreedSlot after the unattended step | unattended-wiring.test.ts | killed |
| 86 | coord/unattendedLane.ts | freedSlot never passed to the store (capFullFreedSlot: false) | unattended-wiring.test.ts | killed |
| 87 | unattendedWiring.ts | the fill answers an entry for a row whose mail read fails | unattended-wiring.test.ts stall-orphan-fill-characterization.test.ts | killed |
| 88 | watch.ts | the fill removed (filled row never stored in uj.sessions) | stall-unattended-gate.test.ts -t "C22" | killed |
| 89 | watch.ts | the runs map keyed by session: each run reads the primary's row | stall-unattended-gate.test.ts -t "C23" | killed |
| 90 | watch.ts | count-only call removed from the candidate read's catch return | stall-unattended-gate.test.ts -t "C4" | survived, then killed by C4 (throw) |
| 91 | watch.ts | count-only call removed from the candidate read's catch return (rerun vs new case C4 throw) | stall-unattended-mutants.test.ts | killed |
| 92 | watch.ts | count-only call removed from the !candidates.ok return | stall-unattended-gate.test.ts -t "C4" | killed |
| 93 | coord/unattendedLane.ts | subjects' open-episode half dropped (subjectsOf) | stall-unattended-gate.test.ts -t "C3" | killed |
| 94 | coord/unattendedLane.ts | count-only subjects: open-episode half dropped | stall-unattended-gate.test.ts stall-unattended-mutants.test.ts unattended-wiring.test.ts stall-unattended-store.test.ts -t "C4\|count\|THROW" | survived, then killed by C4c |
| 95 | coord/unattendedLane.ts | count-only subjects: open-episode half dropped (rerun vs new case C4c) | stall-unattended-mutants.test.ts -t "C4c" | killed |
| 96 | coord/unattendedLane.ts | count-only pass counts a programme with no active run (active-run filter dropped) | stall-unattended-gate.test.ts stall-unattended-mutants.test.ts unattended-wiring.test.ts stall-unattended-store.test.ts -t "C4\|C22\|count\|THROW\|C3\|C1" | survived, then killed by C4d |
| 97 | coord/unattendedLane.ts | count-only active-run filter dropped (rerun vs new case C4d) | stall-unattended-mutants.test.ts -t "C4d" | killed |
| 98 | coord/unattended.ts | phases: finished-phase check dropped (a finished phase can be current) | the U1 unit files | killed |
| 99 | coord/unattended.ts | phases: empty-phase skip dropped | the U1 unit files | killed |
| 100 | coord/unattended.ts | phases: carried-only phase counted as empty (carried dropped from phaseIsEmpty) | the U1 unit files | equivalent (E2) |
| 101 | coord/unattended.ts | candidate filter: follow-up kind dropped | the U1 unit files | killed |
| 102 | coord/unattended.ts | candidate filter: isAutoTicketKey dropped | the U1 unit files | killed |
| 103 | coord/unattended.ts | candidate filter: started with no run dropped | the U1 unit files | killed |
| 104 | coord/unattended.ts | candidate filter: epic state dropped | the U1 unit files | killed |
| 105 | coord/unattended.ts | candidate filter: upkeep epic dropped | the U1 unit files | killed |
| 106 | coord/unattended.ts | candidate filter: fleet ticket key dropped | the U1 unit files | killed |
| 107 | coord/unattended.ts | failed-retry class dropped (a failed ticket included as ready) | the U1 unit files | killed |
| 108 | coord/unattended.ts | rung threshold r1 30 -> 31 min | the U1 unit files | killed |
| 109 | coord/unattended.ts | rung threshold r2 60 -> 59 min | the U1 unit files | killed |
| 110 | coord/unattended.ts | rung threshold r3 4h -> 5h | the U1 unit files | killed |
| 111 | coord/unattended.ts | digest order: oldest episode first reversed (newest first) | the U1 unit files | killed |
| 112 | coord/unattended.ts | digest order: ticket id tiebreak reversed | the U1 unit files | survived, then killed by the tie case |
| 113 | coord/unattended.ts | digest order: ticket id tiebreak reversed (rerun vs new tie case) | stall-unattended-mutants.test.ts -t "tie" | killed |
| 114 | coord/unattended.ts | digest order: programme name tiebreak reversed | the U1 unit files | survived, then killed by the tie case |
| 115 | coord/unattended.ts | digest order: programme name tiebreak reversed (rerun vs new tie case) | stall-unattended-mutants.test.ts -t "tie" | killed |
| 116 | coord/unattendedLane.ts | switch row read as Live when its read throws | stall-unattended-gate.test.ts stall-unattended-mutants.test.ts unattended-wiring.test.ts stall-unattended-store.test.ts | survived, then killed by C31b |
| 117 | coord/unattendedLane.ts | switch row read as Live when its read throws (rerun vs new C31b) | stall-unattended-mutants.test.ts -t "C31b" | killed |
| 118 | coord/unattendedLane.ts | rung's live fact always true (row gated read ignored) | stall-unattended-gate.test.ts stall-unattended-mutants.test.ts unattended-wiring.test.ts stall-unattended-store.test.ts | killed |
| 119 | coord/unattendedLane.ts | lane marks digest rungs delivery 'live' while the row is gated | stall-unattended-gate.test.ts -t "C31\|C14\|C19" | killed |
| 120 | coord/unattendedLane.ts | digest line never raised after a changed mark | stall-unattended-gate.test.ts | killed |
| 121 | coord/unattendedLane.ts | digest line raised even when the mark changed nothing (covered episode / repeat) | stall-unattended-gate.test.ts | equivalent (E3) |
| 122 | coord/programmeLifecycleStore.ts | lister: placeholder filter dropped | the U1 unit files | killed |
| 123 | coord/programmeLifecycleStore.ts | lister: coordinator-bound filter dropped | the U1 unit files | killed |
| 124 | coord/coordCallsStore.ts | block reader: runId IS NULL dropped (a run-scoped block read as programme-wide) | stall-unattended-readers.test.ts stall-unattended-gate.test.ts | killed |
| 125 | coord/coordCallsStore.ts | block reader: woken block still read | stall-unattended-readers.test.ts stall-unattended-gate.test.ts | equivalent (E4) |
| 126 | coord/stall.ts | stallSelfNoticeAt counts only stall-check subjects | stall-unattended-readers.test.ts stall-unattended-gate.test.ts stall-unattended-decide.test.ts | killed |
| 127 | coord/stall.ts | stallSelfNoticeAt: addressee filter (toId) dropped | stall-unattended-readers.test.ts stall-unattended-gate.test.ts stall-unattended-decide.test.ts | killed |
| 128 | coord/runTipStore.ts | runTipSeenAt writes a row when none exists (a read that is a writer) | stall-unattended-readers.test.ts stall-unattended-gate.test.ts stall-orphan-fill-characterization.test.ts | killed |
| 129 | shared/lane-arm.ts | stall-unattended row's gate words removed | stall-unattended-lane-arm.test.ts lane-arm-record-floor.test.ts lane-record-count.test.ts stall-unattended-gate.test.ts lane-arm-parity.test.ts | killed |
| 130 | shared/lane-arm.ts | stall-unattended LANE_ARM_RECORD_MIN entry removed | stall-unattended-lane-arm.test.ts lane-arm-record-floor.test.ts lane-record-count.test.ts lane-arm-parity.test.ts | killed |
| 131 | shared/unattended.ts | a vocabulary word ('not-candidate') spelled a second time in the L0 file | stall-unattended-lane-arm.test.ts | killed |
| 132 | coord/unattended.ts | a programme block made to end the episode | the U1 unit files | killed |
| 133 | coord/unattended.ts | a full-cap suspension made to end the episode | the U1 unit files | killed |
| 134 | coord/unattended.ts | no episode opens while any suspension stands | the U1 unit files | killed |
| 135 | coord/unattendedLane.ts | a same-session rebind (new uuid) made to end the episode | stall-unattended-gate.test.ts -t "C11\|C3\|rebind" | killed |
| 136 | coord/unattended.ts | an acked delivery (any state) held as queued mail | the U1 unit files | invalid run (the edit did not apply); its two real forms follow, killed |
| 137 | coord/unattended.ts | an acked delivery (any state) holds the coordinator side as queued mail (coordinatorWordsOf) | stall-unattended-gate.test.ts stall-unattended-decide.test.ts | killed |
| 138 | coord/unattended.ts | an acked delivery (any state) held as queued mail in the rung's own hold | stall-unattended-gate.test.ts stall-unattended-decide.test.ts | killed |
| 139 | unattendedWiring.ts | armed worker reading taken even under the cap | unattended-wiring.test.ts | killed |
| 140 | coord/unattended.ts | capFreedSlot set by any full cap (freedSlot flag ignored) | the U1 unit files | killed |
| 141 | coord/store.ts | `programmeReviewRuns`' rows dropped (review F1) | stall-unattended-gate.test.ts -t "F1: an active review run" | killed (B's episode opened) |
| 142 | coord/unattendedLane.ts | the per-programme catch's `countUnmeasured` removed (review F2) | stall-unattended-gate.test.ts -t "F2: a programme-level read" | killed |
| 143 | coord/unattendedLane.ts | `markOperatorRung` marks r3 with delivery `live` (review F5, the review's O7) | stall-unattended-gate.test.ts -t "control: with nothing owed" | killed (`live` read for `shadow`) |
| 144 | coord/unattendedLane.ts | the count-only filter takes `dispatched` and `working` only, not `unknown` (review F6a) | stall-unattended-mutants.test.ts -t "C4d" | killed |
| 145 | coord/unattended.ts | `readinessOf` answers one fixed word for every unmeasured run fact (review F3) | stall-unattended-decide.test.ts -t "named by that fact" | killed |

"The U1 unit files" means the decide, store, readers, wiring, lane-arm and lane-record-count test files together.
Paths are under `server/src/` unless they start with `test/` (under `server/`) or `shared/`.

**Equivalences:**
- **E1:** `coordinatorWordsOf`'s `live === null` arm. A null live reading needs an absent worker, a refused read or a
  missing stamp. `stallSessionHolds` already answers each of those as a hold, which maps to `coordinator-unmeasured`
  before this arm is reached. So the second site adds the same word.
- **E2:** `phaseIsEmpty` without `carried === 0`. The work map gives every phase that has no tickets of its own but
  has carried tickets a non-null `finish`. `readyStepsOf` skips finished phases before it asks `phaseIsEmpty`. The
  carried-only phase is pinned by mutant 98 and its decider case.
- **E3:** the digest line raised without the `marked.changed` guard. The line is deduped on the digest's key
  (`hasNotice`). A mark that changes nothing names rungs already marked, and the pass that marked them raised that
  key's line.
- **E4:** `liveProgrammeBlocksOf` without its `wokenAt IS NULL` or `expiresAt > ?` predicate. The rows then pass
  through `isLiveBlock`, which repeats both checks, so the answer is the same.
- **E5** (the plan's stated equivalence, not run): on the unarmed read, `capRefusalOf(reading, false)` and
  `capRefusalOf(reading, true)` answer the same, because the unarmed reading carries no freed-slot facts. The armed
  read never goes through `capRefusalOf`.
- **E6** (the review's O4, equivalent in effect, not pinned by a test): the feed line's notice mode `record-only`
  changed to `push`. `raise` hands the notice funnel only `{ notifyLog, coord }`, with no push service, so no push can
  be reached. Two changes together would make it live: a push service added to the funnel deps the lane passes, and a
  mode other than `record-only`. The live wave (U5) makes that change on purpose and pins its delivery then.

## Waves left after U1

Eight waves remain, in five orders: M2; R1, C1, U4; C2, U5; A1; U6. C1 waits on Q5.
