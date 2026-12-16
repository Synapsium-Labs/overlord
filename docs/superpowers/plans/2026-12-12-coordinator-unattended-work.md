# Coordinator unattended work: the plan

Spec: [`docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md`](../specs/2026-12-12-coordinator-unattended-work-design.md),
revision 2. Its "Waiting on you" box holds Q1 to Q6. Each wave below says which answer it needs and what it does until
then. Revision 2 adds the momentum waves (M1, M2), compaction first (C1, C2), the ready-list carriers (R1) and the
resumption measure (A1), and folds U3 into M2. U0, U1 and U4 to U6 keep their tasks. Its review round 1 settled one
reader of "ready" (`readyStepsOf`), the ready-step move as the only act counted, the resumption baseline at the mint,
and Q3's byte for byte neutral rewording (option C); the waves below follow it. Its review round 2 settled one
predicate for which stored suspension words still count as ready (`standsReady`), R1 bounded by the next start, a move
record the plan doors write, every phase reader keyed on "no current phase", the mint gated and keyed per programme,
the routing row's second home, the compact-point oracle split by role, and the measure-first step for the
`operator-typed` hold; M1 now carries the plan act record, so it runs in order 1 and U0 follows in order 2. Its review
round 3 split the suspension words by side: only a step-side word stops a step standing ready, and the lane keeps it
as a history with its time, so every count is taken at its own time; every reader of a coordinator's programmes names
`activeBoundProgrammesOf` filtered by session; `no-current-phase` is written only while a candidate is left; a move
counts only on a ticket the span started with; and what round 2 called the move record is renamed the plan act record
(`coord_plan_acts`, `planActStore.ts`), apart from the Linear migration's `linear_migration_moves`. Its review round 4
stores each span's scope once, at its start, in a start scope record M2 writes at the mint and at a compaction end
and A1 writes at a turn's start (`coord_start_scopes`), which R1, M2's wake and A1 read and never recompute, so R1 now follows M2 in order 5; moves
`limit` to the coordinator side (the step-side words are `moving`, `cap-full` and `block`); takes R2's scope at the
turn's start; bounds a row recorded late both ways; and stores no coordinator-side word. Its review round 5 keys
R2's turn end on a new `stopAt` of a `done` or `failed` line, its start on that line's `turnAt` and its scope on the
row written when a pass first reads the turn's `working` line, and derives the scope key once (`startKeyOf`, M2-3).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. File text goes through the Edit and Write tools only.

**Goal:** a coordinator never ends a turn while an authorised, ready, unowned step of its programme waits unexplained,
and every start hands it momentum, not only memory.
- **Momentum** is the card's next-steps block, the handover note's `resume` field and reworded ask, the coordinator's
  continuing first prompt, and the post-probe and failed-walk wakes (spec §10).
- **Compaction first** for the coordinator role: the PreCompact arm allows it, its compact point moves below its hard
  cap, and its soft renewals wait, bounded, while ready work is unheld (spec §9).
- **Layer 1** is skill references, clauses 7 and 19 reworded in the same number of bytes (if Q3 is answered C, the
  recommendation), and resume surfaces.
- **Layer 2** is the unattended-step lane behind the `stall-unattended` Shadow lanes row. The stall pass records, then
  nudges, then reports every such step it measures. It also owns the ready list (`readyStepsOf`) that the card and the
  measure read.

**Architecture:**
- **L0 vocabulary:** `shared/unattended.ts`, and a row with its floor in `shared/lane-arm.ts`.
- **L1 decider:** `server/src/coord/unattended.ts`.
- **L4 lane:** `server/src/coord/unattendedLane.ts`, called from `server/src/watch.ts#stallPass` after the judges.
- **Seam:** the lane reads the judges' own inputs through `UnattendedJudged`, keyed by run id, with the stall pass's
  fill for bound coordinators (spec §6.1).
- **Store:** the lane's three new tables (episodes, programmes and the step-side history), each with one writer, and
  one L3 `laneRecordCount(lane)` for the floor.
- **Work map:** its view and facts come through one reader file moved out of `server/src/coord/planRoutes.ts`
  (`readPlanView`, `workMapFactsOf`), never copied. The existing pure `planViewOf` keeps its name and callers.

- **Momentum (C3):** `checkpoint.ts`, `cardFacts.ts` and `card.ts` for the next-steps block; `shared/continuity.ts`
  for `resume`; the renewal acts for the ask, the first prompt and the wake (after #4799).
- **Compaction first (C3):** `precompact.ts#precompactField` takes the role; `fleetRoles.ts` splits the long-lived
  compaction step by role; `renewalDue.ts#RENEWAL_ROWS.coordinator` loses two rows; `softRenewal.ts#softRenewalMay`
  gains `readyUnheld`.

No `StallArm` is added (spec D6).

**The renewal files wait for #4799.** `server/src/continuity/renewalFeed.ts`, `renewalActs.ts` and the renewal test
files (`continuity-renewal-*.test.ts`, and the simulator sets `server/test/sim/renewalDeciderSets.ts` and
`renewalActSets.ts`, whose decider set holds the coordinator's rows) are claimed by the run of #4799. No task of this
plan edits them before #4799 lands: M2, C1 and C2 wait for it. C1 waits because of the shared simulator set:
`renewalDeciderSets.ts` holds the coordinator's rows and mutant D5, which C1-1 moves. #4799's file list (read
2026-12-13) does not hold `server/test/sim/launchProfileSets.ts`, `fleet-roles.test.ts` or
`sim/mutation-floors.json`, which C1-1 also moves; they are C1's own. A task that needs one sooner sends its peer
packet to the claim's holder first.

## Global constraints for every task

- **Public repository.** No private names, hosts, lane names, session ids or home paths in code, fixtures, docs,
  commits or PRs. Fixtures use neutral names (`project-a`, `lane-a`, `prog-a`).
- **File tools only.** File text goes through the Edit and Write tools: no `sed -i`, no script rewriting a tracked
  file.
- **Tests through `ccrc test`.** Every test and typecheck runs through `ccrc test -- <command>` from its package, in
  fixture HOMEs only, with `--maxWorkers=2`. Never bare `npx vitest`.
- **Red first.** Every new test is run and seen to fail before the code it pins is written. A new guard ships with a
  mutation that goes red when the guard is removed or weakened. Each wave's PR body lists its mutants and their
  results, and a survivor gets a test or a recorded equivalence argument.
- **How a mutant runs** (the programme's recorded practice for TypeScript, D-7400, as the 2026-11-09 history plan's
  "How a mutant runs" states it). `ccd/coordinator-skill/references/mutation-run.py` mutates Python only, so it is not
  used for this plan's `.ts` and `.mjs` mutants. Run one mutant at a time:
  1. Save a copy of the file under the session's temp root, and record its sha256.
  2. Make one in-place edit.
  3. Run the named vitest case through `ccrc test --`, and record it red.
  4. Restore from the saved copy, never with `git checkout`. Check the result byte for byte against the copy with
     `cmp`, and its sha256 against the recorded one.
  Each task's "Mutants" list names the edit and the case that kills it. A mutant is never committed.
- **Pinned skill text changes only as Q3 rules.** No existing stall-watch rung changes. Under Q3's option C (spec
  §5.3, recommended), U2 rewrites clauses 7 and 19 byte for byte neutral, so exactly three pinned texts of
  `coordinator-skill.test.ts` move: clause 7's literal and clause 19's literal in `CONTRACT`, and the third clause-19
  pin, the `toContain` on "never holds its turn open on anything that waits for its own children: …". The routing
  matrix's coordinator sentence follows, unpinned, in both its homes: `references/routing-matrix.md` and the
  coordinator row of `docs/superpowers/specs/2026-09-14-effort-model-routing-design.md`, which
  `routing-references.test.ts` requires to stay byte for byte identical. The installer's hand-kept `REQUIRED_REFS`
  (`ccd/install-coordinator-skill.sh`) gains the new `turn-close.md`, as `wrapper-roster-fixture.test.ts`'s I8 case
  requires. That lands one of D-8807's four deferred rewrites (clause 19) in the
  narrow part this design needs; clauses 4, 11 and 20 stay deferred. Under answer A no pinned skill text changes.
  Under answer B, the fallback, the same clauses change with +47 bytes and U2 also moves the ratchet (U2's B paragraph).
  M2-2 (was U3-1) changes two code surfaces, the renewal first prompt and the coordinator's compact text, whose pins
  move with them; the revive kickoff (`programResumeKickoff`) is not changed.
- **Exact list pins.** A new row in an exact list pin, or a count that moves with the row it lists, is not "raised":
  the `stall-produced` precedent. Each task names the pins that move with its row and any that are re-keyed. No ratchet
  is raised under answers A and C; under answer B only as U2's B paragraph says, by the operator's decision.
- **Source pins are keyed on a symbol.** Every pin of what a function reads goes through
  `server/test/scan/symbols.ts#sourceOfSymbol`, never a line number or a whole-file text match.
- **Capped and watched files.**
  - `shared/api.ts` has an absolute cap (`growth-caps/shared-api-ts.json`).
  - `server/src/watch.ts`, `server/src/server.ts`, `server/src/coord/store.ts`, `server/src/coord/schema.ts` and
    `server/src/coord/routes.ts` are listed in `growthCheck.ts#GROWTH_FILES`: at most 40 net code lines each per PR.
  - A new store file (`planActStore.ts`, `unattendedStore.ts`) declares L3 in its header, as `planStore.ts` does
    (D-9148): its only `node:sqlite` import is a type, so `rings/ring.ts` would otherwise read it L1, and an L1 file
    that loads a value from it would then pass the outward-edge guard unseen.
  - `server/src/coord/stall.ts` stands 10 code lines under its cap (1,503 of 1,513, D-8635, measured 2026-12-12).
  - `server/src/watch.ts` is also the `METHOD_COUNT_FILE` for `FleetWatcher`: a new helper there is a module-level
    function, never a method, so the method count does not move.
  - Each task that edits one of these says whether the edit replaces lines or fits measured headroom. The build
    re-measures with `growth-caps.test.ts` and `growth-check.test.ts` before its push.
- **One push per wave** (or fix round), with code, tests and notes together. Each PR opens as a draft.
- **Waves left.** Every wave states the waves left as a range in its PR body (coordinator clause 24).
- **Known limits carried from #4804 (M2, R1 and A1; the operator's approval, item 1143).** Review 5860's F1 and A1 to
  A6 are in the task note `docs/superpowers/programs/overlord/uw-design-rev2.md`, section "Review round 6". Each of
  those waves reads that section before its first commit and closes the parts that touch its tasks.
  - **F1, under call 5273's rule.** Wherever this plan passes `startKeyOf` a mint source (`{ by: 'mint', outcome,
    startReportedAt }`: M2-3's `wakeFactsOf` and the mint's writer, R1's `leadMoveOf`, A1's `resumptionRowsOf` and
    later passes), `outcome` is the one stored on the generation the minted row replaced, found by place in the line
    as `continuityStore.ts#handoverBefore` does, never the live row's own `outcome`, which is null while the row is
    live. A first mint (no predecessor) reads `unmeasured`. The mint's writer keys its row from that same stored
    predecessor after the mint's transaction, not from `MintInput.outcome`. `startReportedAt` is the live row's own
    column. M2's pass-driven mint-then-wake case gains a first mint and a renewal, each read back through the live row.
  - **A1 to A6.** A1 (a turn end unique on its `turnAt`, `turnAt <= stopAt`, the raw marker, provider failures apart),
    A2 (the fallback strictly before the `turnAt`, and the named R2 mutants), A3 (`scopeReadAt` is the pass's time),
    A4 (the start kinds enumerated once in `moveScope.ts`), A5 (the fold's smaller gaps) and A6 (R2 read as an
    estimate, not a bound) are folded by the wave whose tasks they touch: A3, A4 and A5's part (b) (the compaction
    wake's key) by M2; A1, A2, A6 and A5's other parts by A1; R1 reads F1's rule.

## Waves

| Order | Wave | One PR | Needs | Builds |
|---|---|---|---|---|
| 1 | M1 | the next-steps block, the handover note's `resume`, and the plan act record | nothing (touches no renewal file and no lane) | spec §10.1, §10.2's field: momentum that needs no phases; §13's plan act record (`coord_plan_acts`), written by the plan doors and read by `firstMoveSince`; it takes the next `coord.db` migration slot |
| 1 | U2 | layer 1's references, and clauses 7 and 19 if Q3 is C (or B) | Q3 | the turn-close check (spec §5), the reworded clauses, byte for byte neutral under C |
| 2 | U0 | move the plan view and the work map's facts out of the route | M1 merged (both edit `coord/planRoutes.ts`) | one reader the route and the lane share |
| 3 | U1 | the shadow lane, red-first gate first | U0 | layer 2 in shadow, with `readyStepsOf`, `standsReady` and the wiring's ready list split out (spec §3, §11.1); no mail; the migration slot after M1's |
| 4 | M2 (absorbs U3) | the renewal acts: the coordinator's ask, its continuing first prompt, the wakes (post-probe, late proof, failed walk, ccd's compaction, the phase wake), the compact text, and the start scope record written at the mint and at a compaction end | #4799 merged, M1, U1 and U2 | spec §10.2 to §10.4, §11.4, Table 7's code rows, §13's start scope record (`coord_start_scopes`); the migration slot after U1's |
| 5 | R1 | the ready list on the card, the anchors and the inbox, and the no-current-phase line | U1, M1 and M2 (the lead rule reads M2's start scope record) | spec §10.1 items 3 and 4, §11.1 to §11.3 |
| 5 | C1 | compaction first for coordinators, with the Overlord spec's amendment | Q4 (and Q5) ruled, M2 merged (it shares `shared/fleetRoles.ts` and `generationsLane.ts`), and #4799 merged (its simulator set holds the coordinator's rows) | spec §9.1, §9.4, §9.5 |
| 5 | U4 | step-scoped blocks | Q2 answered "a block names a ticket", and U1 and U2 merged | the call record's optional ticket, read by the decider and the reference, and the plan act record's `block-ticket` kind; the migration slot after M2's |
| 6 | C2 | soft renewals wait while ready work is unheld | U1 and #4799 merged, and C1 unless Q4 keeps C39 | spec §9.2 |
| 6 | U5 | live delivery | U1 and U2 merged, and Q2 answered (U4 merged, or "carry only" ruled) | the row's gate lifted; r1 and r2 digest mail, r3 push, behind the row's Live |
| 7 | A1 | the resumption measure, in shadow | U1, M1, M2, U4 (or Q2 ruled "carry only"), C2 and U5 merged | spec §13; the next free migration slot (after U4's, or after M2's if Q2 drops U4) |
| 8 | U6 | rollout, the shadow observation and the resumption reading | U5 and A1 merged | the four facts, R1 to R4, and the switch item |

**Each order waits for the previous order to merge.** A wave of order N is dispatched only once every wave of order
N−1 it does not drop has merged, whatever its own "Needs" column says; "Needs" names the waves whose code it builds
on, and the order is the gate. Waves of one order can run side by side, and no two of one order claim the same file:
- **Order 1.** M1 goes first because it carries momentum with no plan, no lane and no renewal file. It also adds the
  plan act record (spec §13), because the plan act record's writers are the plan doors' own (`planStore.ts`), and M1's two
  call sites in `coord/planRoutes.ts` pass the caller's session to them. U2 edits only the skill, its references, the
  installer's `REQUIRED_REFS`, the 2026-09-14 routing spec's coordinator row and their tests, so it shares no file
  with M1.
- **Order 2.** U0 moves the plan route's closures out of `coord/planRoutes.ts`, which M1 edits, so it follows M1
  (review round 2's F1: the plan act record had to land in order 1, and two waves in one file of one order conflict).
- **Order 4.** M2 is alone. It edits the renewal files, `shared/fleetRoles.ts` (the compact text),
  `generationsLane.ts` (the wakes, the start scope writes and one optional deps field), `watch.ts` (that field's
  binding in the generations pass), the injected prompts, `coord/ports.ts` (the members `GenerationsCoord`'s widening
  needs), `coord/schema.ts` (the start scope record's migration), `coord/unattendedStore.ts` and `coord/store.ts` (its
  writer and reader and their delegates), and `server/test/stall-unattended-census.test.ts` (its rows, U1-8 Step 1b).
  Review round 4 moved R1 out of this order, because R1's lead rule reads the scope M2 stores; so no file is shared
  within it.
- **Order 5.** R1, C1 and U4 share no file. R1 edits `cardFacts.ts`, `card.ts`, `anchor.ts`, `coord/routes.ts`,
  `server.ts` (one card-facts closure), `coord/moveScope.ts` (it removes `UNSCOPED`), `ccd/ccrc-api` and
  `stall-unattended-census.test.ts`, which is an append-only file: each wave adds its own rows to its tables, and M2's
  rows have merged before R1 starts. R1 binds U1's `unattendedWiring.ts#readyListFor` and does not edit that file. C1
  also edits `shared/fleetRoles.ts` (`LONG_LIVED_COMPACTION`) and `generationsLane.ts` (`precompactField`'s caller),
  so it follows M2 rather than sharing order 4 with it (review round 1's ruling 10). C1 holds
  `sim/mutation-floors.json` in that order; R1 and U4 add no floor entry, or send C1's holder a peer packet.
- **Order 6.** C2 edits `softRenewal.ts`, `generationsLane.ts` and `renewalDeciderSets.ts`. U5 edits the lane and its
  mail, and the lane-arm test its gate re-keys. They share no file.
- **Order 7.** A1 is alone: it edits `generationsLane.ts` (the mint and compaction-end writes) as C2 does,
  `unattendedLane.ts` as U5 does, `unattended.ts`, `unattendedStore.ts`, `watch.ts`, `store.ts`, `coord/ports.ts`,
  `stall-unattended-census.test.ts`, and `schema.ts` in the next free migration slot.
- **Migration slots.** Five new `coord.db` migrations, each in its own order, so no slot is taken twice: M1's plan act
  record (order 1), U1's episode tables (order 3), M2's start scope record (order 4), U4's `ticketKey` (order 5) and
  A1's resumption table (order 7).
  Each wave takes the next free slot when it is built and re-reads `migration-slots.test.ts` first; a slot another
  programme took meanwhile moves it up one, never two waves onto one.
- **#4799.** M2, C1 and C2 wait for it. It merged on 2026-12-13.
- **The operator's rulings of 2026-12-13** (spec "Where things stand"): revision 2 approved; Q1 every plan fully phased;
  Q2 a block that names a ticket; Q3 option C; Q4 compaction first; Q6 as recommended. Q5 is under discussion, and only
  C1 waits on it.
- **Q2 (ruled: a block names a ticket).** U4 stays. It edits `unattended.ts` (U1), `references/turn-close.md` (U2) and
  `coord/planActStore.ts` (M1), so it waits for all three.
- **Q1 (ruled: every plan fully phased).** No wave is added or dropped, and no door changes. U1-4's classes are as
  written: the current phase's tickets are ready, and a candidate in no live phase reads `unsequenced`. The gap is said
  by readers keyed on the programme row's `unsequenced` count above 0, with or without a current phase (spec §3.2):
  R1's item 4 line also names the count and `plan phase-ref` (op `add`) while a current phase stands; M2's phase wake
  fires, at most once a generation on one key, whenever no ready step stands and `unsequenced` is above 0, with or
  without a current phase (`unsequencedActiveEpic` is a diagnostic subtotal, no wake keys on it);
  A1's R4 also counts starts with that gap, which stay measured in R1 and R2; U2's turn-close step 3 says "phase every
  unsequenced ticket, and declare the current phase if none stands", and a ticket filed for next work is phased in the
  same turn. Each programme's coordinator phases its own standing plan once, before U6 reads the shadow record.
- **Q4 (ruled: compaction first).** C1 stays, and waits for Q5 as well.
- **Waves left after this design:** 12, in eight orders: both C1 and U4 stay. With M1 dispatched on 2026-12-13 (run
  5889), 11 are left after it.

## Wave U0: the plan view and the work map's facts, out of the route

**Builds:** one reader that builds the `PlanView` and gathers `WorkMapInput` for one programme, used by the plan route
and, from U1, by the lane.
**Depends on:** M1 merged (order 2): M1 edits two call sites in `coord/planRoutes.ts`, and U0 moves that file's
closures out. U0 carries M1's two edits along unchanged; its characterization tests are taken on M1's `main`.

### Task U0-1: characterization tests on today's `plan` and `work`

**Files:** Test create `server/test/work-map-facts-characterization.test.ts`.

- [ ] **Step 1:** Through the plan read route, pin today's `plan` view and `work` answer for each of these:
  - a phased plan with done, working, not-started and failed-run tickets;
  - a carried ticket;
  - an empty phase, and a phase whose every ticket was carried out;
  - a ticket held by a run whose read fails;
  - an evidence run that cannot be read;
  - a `{ pr }` evidence read through a landing line.
- [ ] **Step 2:** Run green on `main` against the route as it is. A characterization test is green first.
- [ ] **Step 3:** Commit `test(plan): pin the plan view and the work map's gathered facts before the move`.

**Pins that move:** none; the file is new.

### Task U0-2: the move

**Files:**
- Create `server/src/coord/workMapFacts.ts` (L3 read over the plan store and a `CoordStore` port, context C5).
- Modify `server/src/coord/planRoutes.ts`: it calls the new reader, the `viewOf` and `workOf` closures leave it
  together, and `planViewOf` leaves it too, re-exported from `workMapFacts.ts`.

**What exists, and moves.** `planRoutes.ts` exports a pure `planViewOf(stored, doneWhen, bindings, teamKeyOf, phases):
PlanView`, imported by `hierarchyRoutes.ts`, `linear/planSync.ts`, `plan-sync.test.ts` and
`plan-sync-lifecycle.test.ts`. The `viewOf` closure is a two-line call of it. `planViewOf` moves into
`workMapFacts.ts` unchanged (no rename, no copy), together with its module-local helpers (`Sync`, `syncOf`,
`phaseViewsOf`) and the `phaseNumbers` import they use; the build re-reads `planRoutes.ts` at the move and takes every
other module-local name `planViewOf` reaches, so nothing is left behind or copied. `planRoutes.ts` re-exports it
(`export { planViewOf } from './workMapFacts.js'`), so its four callers and two tests do not change. The move is
forced by the rings: `planRoutes.ts` imports fastify, so it is L4 (`test/rings/ring.ts`), and an L3 `workMapFacts.ts`
importing a value from it would be a new outward edge (and a cycle, since the route imports the reader back).
`rings/outward-edges.test.ts` refuses that edge, and `OUTWARD_EDGE_EXEMPTIONS` is empty and may only shrink. With the
move, that guard stays green with the exemptions still empty; the build runs it in Step 2.

**Interfaces:**

```ts
/** The consumer's port: exactly the CoordStore members the two bodies read (measured on main, 2026-12-12), plus the
 *  members of the port `withLastMoves` itself declares, which `workOf` passes `coord` to. */
export type WorkMapFactsCoordPort = Pick<CoordStore, 'goalsFor' | 'linkingOf' | 'programmeWorkRuns' | 'itemsFor'
  | 'readLanding' | 'run'> & Parameters<typeof withLastMoves>[0];
/** Moved here unchanged from `planRoutes.ts`, which re-exports it. */
export function planViewOf(stored: StoredPlan, doneWhen: readonly string[], bindings: readonly BindingRow[],
  teamKeyOf?: (project: string) => string | null, phases?: readonly PhaseRow[]): PlanView;
/** The body of `viewOf`: reads the stores, then calls `planViewOf`. */
export function readPlanView(plan: PlanStorePort, coord: WorkMapFactsCoordPort, slug: string): PlanView;
export type WorkMapFacts = { ok: true; input: WorkMapInput } | { ok: false; unreadable: WorkUnreadable };
/** The body of `workOf`. `verdicts` is what `verdictsReadOf(runVerdicts.all())` answers today. */
export function workMapFactsOf(plan: PlanStorePort, coord: WorkMapFactsCoordPort, slug: string, view: PlanView,
  now: number, verdicts: WorkMapInput['verdicts'], warn: (line: string) => void): WorkMapFacts;
```

The plan store reads of the two bodies are `planOf`, `planEndOf`, `bindingsOf`, `phasesOf`, `doneFactsOf` and
`ticketOfRun`, all on `PlanStorePort` (`workOf` calls `planEndOf`). `planViewOf` keeps its signature byte for byte
(measured on `main`, 2026-12-12; `phases` defaults to `[]`). The build re-reads both bodies at the move, and the port names no member they do not read.

- [ ] **Step 1:** Move the body of the `viewOf` closure into `readPlanView`, and the body of `workOf` into
  `workMapFactsOf`. Keep every read and every refusal word. `readPlanView` reads `planOf`, `goalsFor`, `bindingsOf`,
  `linkingOf` and `phasesOf`, then calls `planViewOf`. Each route call becomes a call of the moved function, so one view
  builder stays. The route passes its `CoordStore`, which satisfies the port, and its `opts.runVerdicts` reading as
  `verdicts`.
- [ ] **Step 2:** The characterization test changes only its import, and stays green. Run it with the two plan-sync
  tests (unchanged, through the re-export) and `rings/outward-edges.test.ts`, which stays green with
  `OUTWARD_EDGE_EXEMPTIONS` empty.
- [ ] **Step 3:** Commit `refactor(plan): the plan view and the work map's facts leave the route`.

**Where U1 gets the other arguments** (stated here so U1-7 needs no guess):
- the plan store: the watcher's existing `deps.plan` (`WatcherDeps` inherits `plan?: PlanStorePort` from `Deps`);
- the coord port: `deps.coord`, a `WatcherCoordPort`, which lacks `programmeWorkRuns` and `linkingOf` today. U1-7 adds
  to `WatcherCoordMember` in `server/src/coord/ports.ts` exactly the members of `WorkMapFactsCoordPort` it lacks;
- the verdicts: `server.ts` wires the route's `runVerdicts` to the watcher's own `runVerdicts`, so the lane passes
  `verdictsReadOf(this.runVerdicts.all())`, the same object the route reads.

**Mutants:** none, because a move adds no guard; the characterization test is the proof, and the outward-edge guard
holds the placement.

## Wave U1: the unattended-step lane, in shadow

**Builds:** spec §3, §4, §6.1, §6.4 to §6.7, and the Shadow column of §6.2. No mail, no push.
**Depends on:** U0.
**Revision 2:** U1-4's decider exports the ticket half of Figure 1 as its own pure function, `readyStepsOf` (spec §3's
opening, §11.1), declared in U1-4's interface block. It is the one reader of "ready": the lane's readiness calls it
inside Figure 1 and opens an episode only for a step it answers ready, and R1's card, M2's wake, C2's soft wait, R1's
inbox count and A1's measure read it or those episodes, never a filter of their own; which stored episodes still
count as ready is decided once, by `standsReady`, from the step-side word only (review rounds 2 and 3). A plan with no current phase (no phases, or
every phase finished or empty) answers no ready step: its candidates come back `unsequenced` (those in an active epic with the `active-epic` sub-word) and are counted on the
programme row (`unsequenced`, with the diagnostic subtotal `unsequencedActiveEpic`), with no episode. Its cases are U1-4's ticket cases, run against it directly;
one more mutant makes the lane's reading and `readyStepsOf` disagree, and both red. The episode table also gains
`stepWord`, the step-side word, written by the lane beside `suspendedMs` on the same pass and read only by that
writer's change check; and a history table, `coord_unattended_step_words`, one row per change of an episode's
step-side word with its time, so a count is taken at its own time (U1-5, review round 3). The coordinator-side word is
read live by each pass and stored nowhere (spec Table 9, review round 4's A6).

**Watched files in this wave:**
- `watch.ts`: about 30 net lines: the seam's maps, one fill line per judge, the bound-coordinator read, the fill's
  one call (the `registrySessionInput` function is `judgeStallOrphan`'s existing `si` literal moved, so mostly
  replaced lines), one import, the call to the wiring file with its closures and the two count-only calls. Everything
  else the lane's wiring needs (the fill's read block with its `catch`, the cap read armed or unarmed and its
  `capRefusalOf` answer with the unmeasured branch, the `verdictsReadOf` read, the lane's two entries) goes in a new
  file in `watch.ts`'s own context, `server/src/unattendedWiring.ts` (U1-7), whose header declares L4, about 80 lines.
  The build measures `watch.ts` with `growth-check.test.ts` before the push (U1-7 Step 5), against its 40, with no
  exemption and no waiver; over 40, the next block moves into the wiring file. It also measures, and puts in the PR
  body, two costs per pass: the fill's extra agent live reads (one per bound idle coordinator), and the armed cap
  read's `workerReadings` (one `workerFactsFor` per counted session, awaited inside `stallPass` and bounded by
  `WORKER_READINGS_DEADLINE_MS`, taken only on a pass whose unarmed count reads full while the row is Live).
- `store.ts`: about 20 net lines: one-line delegates (`runTipSeenAt`, `liveProgrammeBlocksOf` and the others of U1-3
  and U1-5), and `laneRecordCount(lane)`, about 6 lines. The consent arm's thunk is not changed.
- `schema.ts`: one migration entry under 40 net lines, columns grouped several to a line.
- `routes.ts`: one replaced argument, 0 net.
- `stall.ts`: one reader of about 3 lines, inside its 10.

### Task U1-1: the release gate, red by behaviour

**Files:** Test create `server/test/stall-unattended-gate.test.ts`.

The operator's gate (spec §8, Table 12) runs on the real path:
- a fixture `coord.db` opened by the real `CoordStore`;
- the programme made `active` with its coordinator bound through `programmeLifecycleStore.ts#startOwnedInTx`, inside a
  store transaction (it mints the row `active` and binds the session), as the first run or a plan put on a new slug
  does. C3a to C3e then move the stored state or the binding through the lifecycle's own writers (`decideInTx`,
  `bindCoordinatorInTx` with no session);
- a plan put through the real plan store;
- runs opened and moved through the store;
- mail and notes written through their real writers: the system-mail writer for the renewal handover ask, the
  continuity notes writer for the handover note and the thread note, and the mail ack's store call for the acks;
- then the stall pass's public entry, `FleetWatcher.sweepStalls`, as `stall-sweep.test.ts` builds and drives it, with
  a fake clock and fake session readings.

The test imports nothing that does not exist on `main`, and its assertions read only the feed archive (`hasNotice` on
the lane's dedupe key) and the mail store. So on `main` the sweep runs, records nothing, and each case that expects a
record fails on its assertion, not on a missing module.

- [ ] **Step 1:** Write case F exactly as Table 12 states it. Assert one "would nudge" feed line on B's key at +30, at
  the `startedAt` of the first pass, and no mail.
- [ ] **Step 2:** Write the controls C1 to C6, each a case of its own. C5 and C6 assert the line is still written. C6
  runs its own sweep, passes every minute from +0 to about +340, so r3's time (about +5 hours 30 minutes) falls inside
  it, and asserts no "would tell the operator" line after r3's time. C4's third arm drives two sweeps, once with the
  candidate read throwing and once answering not ok. C3a to C3e are siblings of C3, one per state and one for the lost
  coordinator.
- [ ] **Step 3:** Write C7 to C13, C15 to C29, C29a and C29b with feed and mail assertions. Every fixture's passes are
  one minute apart, under `STALL_CLOCK_GAP_MS` (150 s), unless the case is about a gap (C4's third arm, C9's restart
  variants, C13 and C26): a pass spaced wider is a gap pass and does no rung, so a coarser cadence would hold every
  rung by accident.
  - C7 moving sibling, C8 coordinator busy, C9 blocking suspension and its grace (a programme condition block
    recorded at +5 with `expiresAt` +120 and woken after the +42 pass, before the +43 pass; F's passes every minute:
    the last pass that reads the block is +42, so `lastBlockedAt` is +42, no rung before +52, r1 at the +52 pass,
    where a grace from the block's end would give +53 and one from its `expiresAt` +130; restart variants: no pass
    from +44 to +47 makes the +48 pass a gap pass and still gives r1 at +52 from the stored stamp (a grace kept in
    memory gives +49), and no pass from +49 to +51 makes the +52 pass a gap pass, so the restart costs one pass and r1
    comes at +53);
  - C10 progress and "moved anyway", C11 same-session rebind, C12 empty and carried phases (phase 1 holds only a
    dropped ticket), C13 unobserved gap;
  - C15 worker reply, C16 r1 floor and re-advance, C17 failed retry, C18 suspension ceiling (passes every minute for
    25 hours, about 1,500 sweeps on the real store: the case gets its own named timeout; the implementation wave
    measures the case's wall time under `ccrc test --` and sets that timeout from the measurement, keeping the
    one-minute cadence), C19 digest, and C19's variant where only one of the two programmes has a run in a turn past
    the ceiling and only the other has a run in review (each programme's `rungsInLongTurn` and `contextAtR1` its
    own);
  - C20 tip first consult and C21 producing reply, three ways, the third a probe-answering turn that ends `failed`
    (each red against the old "end `held:moving`" rule as well as on `main`), C22 no open run (the fill), C23 one worker
    with two runs, C24 in-place run, C25 not ready, C26 long gap;
  - C27 long turn (A's worker inside one turn from +5: its marker `working` with `turnAt` at +5, its live word busy, no
    `producedAt` since; B's episode is suspended `moving`, never ended or reset, and gets no r1 while the turn holds),
    C28 a turn started 2 hours 10 minutes before the first pass, still firing hook events under a busy live word (A
    reads still at every pass, B's r1 at +30 as in F), C29 the same marker under an idle live word whose `since` is
    null, so `stallMarkView` keeps the view `working` and only the live-word half fails (A reads still; an idle word
    stamped after the marker's `at` would turn the view `done` by itself and let the live-word mutant survive), C29a a
    dead worker whose registry row stays (lifecycle `orphan`, no pane pid; the live read
    `{ ok: false, reason: 'no-pane' }`, its marker `done`, its facts stale: A reads still, never unmeasured, B's r1 at
    +30; with the row removed no marker reads, `absent` after a purge or `foreign` if the marker outlives the row, so A
    reads unmeasured either way, by design, and the case could not go green), C29b a crashed worker (as C29a, but its
    marker still `working` with `turnAt` 2 hours 10 minutes before the first pass and the live read
    `{ ok: false, reason: 'no-pane' }`: the ceiling decides before the
    live word, A reads still, never unmeasured, B's r1 at +30);
  - C18 asserts r1 10 minutes after the last `lastBlockedAt` stamp, with no stamp after the ceiling;
  - C9 asserts the grace from the episode's `lastBlockedAt` once U1-5's table exists (Step 4 of U1-5), and its two
    restart variants rebuild the sweep in the spaces named above.
- [ ] **Step 4:** Write C14, Live delivery, with the row seeded Live through the store's setting writer (the floor and
  the gate guard the doors only). Mark it vitest's `it.fails`, which passes while any of its assertions fails. On
  `main` it fails because nothing is mailed, and through U1 because the row is gated and the lane has no delivery.
  The marker pins nothing about what U1 does with the row stored Live: any failing assertion keeps it green. U5-1
  removes the marker.
- [ ] **Step 4a:** Write C31, gated Live, as its own ordinary case (not `it.fails`): the row stored Live through the
  same setting writer while its gate stands, then F's passes. Assert that B's r1 is marked (so the case holds a rung
  to read), that every rung marked reads `delivery = 'shadow'`, and that no mail is queued (the mail store holds no `unattended:` subject). On `main` it fails on its feed assertion
  like F; from U1-7 it is green. It kills the mutant "a rung recorded `live` while the row is gated" (U1-8).
- [ ] **Step 5:** Run: `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/stall-unattended-gate.test.ts`.
  Every case that expects a line fails on its assertion. Every case that expects no line passes, and that is recorded:
  those become live controls once the lane exists. C14 passes as an expected failure. Paste the output in the PR body.
- [ ] **Step 6:** Write the fill's characterisation case in `server/test/stall-orphan-fill-characterization.test.ts`,
  through `sweepStalls` as `stall-sweep.test.ts` drives it: a bound coordinator of an `active` programme with no open
  run, as a registry row, (a) no orphan candidate: no feed line, no mail, no run event; (b) an orphan-D candidate: the
  orphan arm's verdict, notice and mail exactly as today. It is green on `main`, and must stay green, unchanged, after
  U1-7's fill.
- [ ] **Step 7:** Commit `test(stall): the unattended-step gate, red by behaviour (D-9588)`.

**Pins that move:** none; both files are new. The episode and programme row assertions join the gate in Task U1-5,
Step 4.

### Task U1-2: vocabulary, the row and its floor

**Files:**
- Create `shared/unattended.ts` (L0): class words (`failed-retry`, `unsequenced`, `sequenced`, `deferred`,
  `not-candidate`) and the `unsequenced` sub-word `active-epic` (spec §3.2, revision 2's review round 1: not a source
  word, because an unphased plan's tickets are never ready); end words (`progress:<what>`, `held:<word>` with Table 3's
  words, `coordinator-changed`, `not-ready:<class>`, `gap`); the nine suspension words as one table of word to kind
  and side (`SUSPENSIONS`), with `StepSuspension` (`moving`, `cap-full`, `block`) and `CoordSuspension` (`busy`,
  `dialog`, `queued-mail`, `coordinator-unmeasured`, `limit`, `renewing`) derived from it, each list in its side's
  order (the precedence U1-5 stores the step side by, and the order the pass names the live coordinator-side word
  by). `limit` is coordinator-side: its one source is the coordinator's own account (`stall.ts#stallLimited` through
  the judged session input), and no dispatch refuses on an account limit (spec Table 5a, review round 4's F2). The
  unmeasured reasons (`in-place-run`, `no-judged-input`, `no-plan-store`, and for the start's measure
  `no-current-phase`, `no-recent-pass`, `compaction-unread`, `stall-watch-disabled`, `stall-watch-unread` and
  `scope-unread`, spec §13); rung numbers 1 to 3;
  the mail prefix `unattended:`. No source words: an episode keeps the ticket's own source (spec Table 9).
- Modify `shared/lane-arm.ts`:
  - `STALL_UNATTENDED_LANE = 'stall-unattended'` appended to `LANE_ARM_LANES`;
  - its `LANE_ARM_SHADOW_LOGS` entry `null`, its legend, shadow note and live note;
  - its `gate` words in `LANE_ARM_TEXT`, so `laneArmGate` refuses Live `lane-gated` until U5 lifts them (spec §6.6),
    for example "This lane goes live once its delivery wave lands; until then it records in shadow.";
  - its `LANE_ARM_RECORD_MIN` entry of 20, in this same change, so Live is refused from this wave's merge (spec §6.6).

- [ ] **Step 1:** Failing test (`server/test/stall-unattended-lane-arm.test.ts`, beside
  `stall-produced-lane-arm.test.ts`):
  - the row is listed, reads shadow with no stored choice, and its `LANE_ARM_RECORD_MIN` entry is 20;
  - the row is gated: `laneArmGate` answers its words, Live through the lane-arm door is refused `lane-gated`, and a
    stored `live` choice reads not Live through `laneArmRowViewOf`;
  - the vocabulary's words are each defined once.
  The floor's refusal itself is pinned in Task U1-6, with the count it reads. No commit in this wave reaches `main`
  before U1-6, because the wave is one PR.
- [ ] **Step 2:** Red. **Step 3:** Implement the vocabulary and the row.
- [ ] **Step 4:** Run the suites that read these files, and fix each one that the new key reds by adding the row it
  asks for, never by loosening a census.
- [ ] **Step 5:** Commit `feat(stall): the unattended-step vocabulary, its Shadow lanes row and its floor (D-9590)`.

**Pins that move with the row:**
- moved: the exact `LANE_ARM_LANES` lists in `continuity-generations-store.test.ts` (the list and the lanes view);
- moved: the row list in `lane-arm-route.test.ts`;
- moved: the census suites over `shared/` (single-definition, kebab tokens), each by one row;
- **re-keyed:** `lane-arm-record-floor.test.ts`'s case "LANE_ARM_RECORD_MIN names flows-engine at 3 and no other row"
  (`expect(LANE_ARM_RECORD_MIN).toEqual({ [LANE]: FLOOR })`) is red the moment this task adds a second entry. Its
  name and its expected map change to both rows, flows-engine at 3 and stall-unattended at 20, in this commit.

**Mutants** (by the global practice):
- the row's `LANE_ARM_RECORD_MIN` entry removed: reds the floor case of Step 1 and U1-6's refusal;
- the gate words removed: reds the gate case;
- a second definition of one vocabulary word (for example `'not-ready'` spelled again in `unattended.ts`): reds the
  "defined once" case.

### Task U1-3: readers beside their owners

**Files:**
- `server/src/coord/coordCallsStore.ts`: `liveProgrammeBlocksOf(db, program, now)`, beside `liveBlocksOf`. It uses
  the same live predicate, with `program = ? AND runId IS NULL`. A one-line delegate on `CoordStore`,
  `liveProgrammeBlocksOf(program, now)`, beside the existing `liveBlocksOf` delegate, and the member is named in
  `WatcherCoordMember` (`coord/ports.ts`) in U1-7. The lane reads blocks only through that delegate, so it never
  imports `coordCallsStore.ts`, the call-record writer module its census forbids (U1-8).
- `server/src/coord/programmeLifecycleStore.ts`: `activeBoundProgrammesOf(db)`, the programmes whose stored `state` is
  `active`, whose `placeholder` is null and whose `coordinator` is not null, with that coordinator, beside
  `programmeRowOf`. The stall pass reads it once per pass for the fill (U1-7), and the lane for its subjects. It is
  not the existing `programmeLifecycleStore.ts#programmeOf(db, session, uuid)`: that reader keys on one incarnation's
  `coordinatorUuid`, answers one row, and admits paused and placeholder rows, while every reader here needs the
  active, non-placeholder programmes with a bound coordinator, plural, and the same list the stall pass reads for its
  fill, so the stall pass and every lane read one list (review round 4's A4). Each answered row carries `program`, the
  `coordinator` session id and its `coordinatorUuid`; the lanes filter by session id only, as the other session-keyed
  readers do, so an older incarnation's row that is still active counts with the new one.
- `server/src/coord/stall.ts`: `stallSelfNoticeAt(input: StallSessionInput): number | null`, the newest watch notice
  (`isWatchNotice`) addressed to the session, beside `stallSelfMail`. It is about 3 lines, inside the file's 10.
- `server/src/coord/runTipStore.ts`: a read-only `runTipSeenAt(db, runId)` beside `noteRunTip`, answering the stored
  `seenAt` or none, and never writing. Its header today says `noteRunTip` is the one door and the produced lane its only
  caller; the header gains one sentence naming the new read and its one caller, the unattended lane, and keeps "one
  writer". A one-line delegate on `CoordStore`, beside `noteRunTip`'s.

- [ ] **Step 1:** Failing tests, one per reader:
  - a programme block is read whoever made it, and a run-scoped block is not;
  - a programme in `paused`, a placeholder, or one with no coordinator is not listed;
  - a `stall:` and a `stall-check:` notice both count, and a coordinator's own mail does not;
  - the tip reader answers the stored first-seen time, or none, and writes nothing (the row and its `seenAt` are
    unchanged after a read).
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green.
- [ ] **Step 5:** Commit `feat(coord): the readers the unattended lane needs, beside their owners`.

**Pins that move:** `stall.ts`'s growth cap reading moves by the reader's lines, inside the cap; it is not raised.
`single-definition/writers-map.test.ts` keeps `run_tip_seen`'s one writer, `runTipStore.ts#noteRunTip`: the new read
writes nothing, so no entry moves.

**Mutants:** the lister's `placeholder` or `coordinator` filter dropped; the block reader's `runId IS NULL` dropped;
`stallSelfNoticeAt` matching one subject only; `runTipSeenAt` written as a call of `noteRunTip` (a read that writes).

### Task U1-4: the decider

**Files:** Create `server/src/coord/unattended.ts` (L1, C5). Test create `server/test/stall-unattended-decide.test.ts`.
`turnFactOf` names `TurnMarkState` and `LiveWordRead`, both exported by `stall.ts` (L1), so the decider's imports stay
inward.

**Interfaces:**

```ts
export type ProgrammeHold = 'paused' | 'programme-paused' | 'programme-done' | 'programme-abandoned' | 'plan-ended';
// `Suspension`, `StepSuspension` and `CoordSuspension` are L0's (`shared/unattended.ts`, U1-2), derived from one table
// of word to kind (deferring, blocking) and side (spec Table 5a):
//   step side:        'moving' (deferring), 'cap-full' | 'block' (blocking)
//   coordinator side: 'busy' | 'dialog' | 'queued-mail' | 'coordinator-unmeasured' (deferring), 'limit' | 'renewing' (blocking)
/** Spec §3.5: no stall-watch constant bounds a working turn's age (FROZEN_NO_EVENT_MS bounds the time since the
 *  newest hook event). READINESS_LONG_TURN_MS (10 minutes, too short) and TURN_STALL_MS (90 minutes, the live word's
 *  age, another clock) were considered and not reused. 2 hours rests on TURN_STALL_MS's measured turn distribution
 *  (p97.5 about 102 minutes, p99 about 271): 1 to 2.5 percent of turns pass it, a false positive the record counts.
 *  Past it the fact lapses and the run reads still. */
export const UNATTENDED_TURN_CEILING_MS = 2 * 60 * 60_000;
/** Table 2, per run. A worker run's facts come from its `UnattendedJudged.runs` entry (the worker's marker, its live
 *  word, its own `StallRunRow.dispatchedAt` and state) and the primary's tip row; an in-place run's from the claimant's
 *  session input, with turn, tip and dispatch `unmeasured` (no source, or not a worker's turn). */
export type RunFacts = { state: RunState; producedAt: Fact; turn: Fact; tipSeenAt: Fact; dispatchedAt: Fact;
  longTurn: boolean };  // `turnFactOf`'s flag, carried so `readinessOf` can set `Readiness.longTurn` (C28)
/** For `turn`, the answer of `turnFactOf` below, never built anywhere else. */
export type Fact = { kind: 'at'; at: number } | { kind: 'none' } | { kind: 'unmeasured'; why: string };
/** The one decider of the turn fact (spec §3.5): it alone holds `UNATTENDED_TURN_CEILING_MS` and the order marker,
 *  ceiling, live word. `view` is `stallMarkView`'s state of the judged marker, or null when no marker reads (`absent`
 *  after a purge, `foreign` if the marker outlives its registry row, or unreadable): null is `unmeasured`. A view that
 *  is not `working` is `none` whatever the live word says; a `working` view with no `turnAt` (an older hook's line) is
 *  `unmeasured`; a `working` view whose `turnAt` is past the ceiling is `none` whatever the live word says (a crashed
 *  worker's stale `working` marker under `{ ok: false, reason: 'no-pane' }` included), with `longTurn` set only when
 *  the live word reads busy; a `working` view under the ceiling whose live word reads `idle`, `shell` or the raw `ok`
 *  word `waiting` is `none`, under a busy word is `at` (the marker's `turnAt`), and under any other word that
 *  `turnWordOf` maps to `unknown`, or a live read that does not read (`live.ok` false), is `unmeasured`. It reads the
 *  raw live word, because `turnWordOf` maps `waiting` to `unknown`. Pure. Its caller is `unattendedLane.ts`, which
 *  hands it the judged `StallInput`'s halves, with no new read, and decides nothing itself. */
export function turnFactOf(view: TurnMarkState | null, turnAt: number | null, live: LiveWordRead, now: number):
  { fact: Fact; longTurn: boolean };
/** The cap as the lane receives it (spec §6.1): the stall pass's wiring reads `capsMeasured` unarmed, and armed only
 *  when that reads full while the `cap-counts-working` row is Live, and asks `capRefusalOf` (a freed slot read as not
 *  admitted), so the lane never names a dispatch-module type. The armed read never changes `full` into `room`: it
 *  measures `freedSlot`, the armed reading's `freedSlotPending`, the counted known limit of spec §3.6 (an upper
 *  bound). `unmeasured`: the read threw. */
export type UnattendedCap =
  | { kind: 'full'; freedSlot: boolean } | { kind: 'room' } | { kind: 'unmeasured'; why: string };
export type Readiness =
  | { kind: 'unmeasured'; why: string }
  | { kind: 'held'; hold: ProgrammeHold }
  | { kind: 'read'; moving: boolean; ready: readonly ReadyStep[]; notReady: ReadonlyMap<string, NotReadyClass>;
      counts: { skippedEmpty: number; unsequenced: number; unsequencedActiveEpic: number; failedRetry: number };
      longTurn: boolean };  // some run's `RunFacts.longTurn`: a `working` view past the ceiling under a busy word,
                            // the counted false positive (a frozen turn included, so an upper bound)
export function movingOf(run: RunFacts, now: number): 'moving' | 'still' | 'unmeasured';
/** Spec §3 and §11.1 (revision 2): the one reader of "ready", the ticket half of Figure 1 (candidate, sequence,
 *  independence) under the programme-wide holds. It reads no moving run and no suspension. A plan with no current
 *  phase (no phases, or every phase finished or empty: the work map's current phase, read through `workMapFactsOf`,
 *  never "the plan has phases") answers `hasCurrentPhase: false` and no ready step: its candidates are `unsequenced`,
 *  and those in an active epic are also counted in `unsequencedActiveEpic`. A plan whose phases are all finished and
 *  that has no candidate left answers `hasCurrentPhase: false` with every count 0: it has no work, and nothing asks for
 *  a phase. `TicketFacts` is the plan, work-map and hold half of `UnattendedFacts`. `readinessOf` calls it; the card
 *  (R1) and the wake's facts (M2) call it; nothing else decides "ready". */
export type ReadyList =
  | { kind: 'unmeasured'; why: string }
  | { kind: 'held'; hold: ProgrammeHold }
  | { kind: 'read'; ready: readonly ReadyStep[]; notReady: ReadonlyMap<string, NotReadyClass>;
      counts: { skippedEmpty: number; unsequenced: number; unsequencedActiveEpic: number; failedRetry: number };
      hasCurrentPhase: boolean };
export function readyStepsOf(f: TicketFacts): ReadyList;
/** Spec §3, review round 3's F1: the one predicate of which stored episodes still count as ready. It takes the
 *  step-side word only and answers true for null. A coordinator-side word (`busy`, `dialog`, `queued-mail`,
 *  `coordinator-unmeasured`, `limit`, `renewing`) never reaches it: it defers delivery and never changes a count. The soft
 *  wait (C2), the inbox count (R1), the wake (M2), R2 and the start's count (A1) call it or the count below; none of
 *  them reads `stepWord` itself (U1-8's source census pins that). */
export function standsReady(stepWord: StepSuspension | null): boolean;
/** The count every count-reader uses: the rows whose step-side word `standsReady`. Pure; the store reader
 *  (`unattendedStore.ts#stepWordsAt`) answers the stored words in force at a time and decides nothing. */
export function openUnsuspendedCountOf(rows: readonly { stepWord: StepSuspension | null }[]): number;
/** The pass's words when several suspensions hold: per side, the first in that side's order (Table 5a), so no
 *  coordinator-side word masks a step-side one. `episodeSteps` calls it: the step word goes to the writer, and the
 *  coordinator word only defers this pass's rungs and is stored nowhere (review round 4's A6). */
export function suspensionsOf(held: readonly Suspension[]):
  { step: StepSuspension | null; coord: CoordSuspension | null };
export function readinessOf(f: UnattendedFacts, now: number): Readiness;
/** Opens, suspends and ends episodes: §4.1's ends (progress, a hold, a changed coordinator, not-ready on a `read`
 *  reading, a gap past 24 hours), never on `unmeasured`; opens none while `moving`. A step it suspends with a blocking
 *  suspension carries `lastBlockedAt: now` for the writer, per episode and only while the block still suspends that
 *  episode: one past its 24-hour block ceiling carries none, so its rung comes 10 minutes after its last stamp. */
export function episodeSteps(open: readonly EpisodeRow[], r: Readiness, coordinator: string | null,
  lastJudgedAt: number | null, now: number): readonly EpisodeStep[];
/** What a rung reads beyond the episode row. */
export type RungFacts = {
  coordinator: StallSessionInput | null;  // the `sessions` entry, the fill included; none reads coordinator-unmeasured
  suspensions: { step: StepSuspension | null; coord: CoordSuspension | null };
                                          // this pass's reading for this episode, both sides (a block past its
                                          // ceiling: none); any word holds the rung, each by its own kind's grace
  lastBlockedAt: number | null;           // the episode's stored column, as this pass wrote it (spec Table 9)
  watchNoticeAt: number | null;           // `stallSelfNoticeAt` of the coordinator's session input
  gapPass: boolean;                       // this is the first judged pass after a gap (§4.1)
  operatorOwes: boolean;                  // §3.8, read for r3 only
  escalate: boolean;                      // r3's push gate (`stall-watch-escalate`, or a level that sets it)
};
/** The blocking grace counts from `s.lastBlockedAt`: no rung while `now - lastBlockedAt < 10 minutes`. */
export function unattendedRung(e: EpisodeRow, s: RungFacts, now: number): UnattendedVerdict;
/** Spec Table 9's `contextAtR1`, one programme's reading at r1. `carryAfter` is written later, by the after-r1 write. */
export type UnattendedContext = { runsInReviewOrMerging: number; openItems: number; asks: number };
/** One episode's due rung, with its per-programme readings: `viaCeiling` from its own `unattendedRung` verdict,
 *  `longTurn` from its own programme's readiness reading, and `contextAtR1` (at r1: its own programme's runs in review
 *  or merging, open items and asks; null on r2 and r3). A digest can span programmes (C19), so all three travel per
 *  key, never one per digest or per call (spec §6.4). The lane (U1-7 Step 2) builds them; no L1 builder exists. */
export type DueRung = {
  key: { program: string; ticketId: string; startedAt: number };
  coordinator: string;
  rung: 1 | 2 | 3;
  viaCeiling: boolean;
  longTurn: boolean;
  contextAtR1: UnattendedContext | null;
};
export function unattendedDigest(due: readonly DueRung[]): readonly DigestMail[];
export function unattendedMailHold(v: UnattendedVerdict, mailDisabled: boolean, live: boolean): UnattendedVerdict;
```

- [ ] **Step 1:** Failing tests, one per row:
  - every branch of spec Figure 1;
  - every §3.1 eligibility filter: automatic ticket, follow-up, source, started with no run, failed retry (counted),
    epic state, upkeep and fleet;
  - the current phase: an empty phase skipped and counted, and a carried-only phase read as finished and not counted;
  - no current phase: a plan with no phases and an active-epic candidate answers `hasCurrentPhase: false`, no ready
    step and `unsequencedActiveEpic` 1; a plan whose phases are all finished, with a candidate left, answers the same;
    one whose phases are all finished, with no candidate left, answers `hasCurrentPhase: false` and every count 0; a
    plan with phases and a current one answers `hasCurrentPhase: true`;
  - `standsReady`: null answers true, each of the three step-side words false, and the type admits no
    coordinator-side word, `limit` included; `openUnsuspendedCountOf` over rows whose step words are null, null,
    `cap-full` and `moving` answers 2; `suspensionsOf` of `busy` with `cap-full` answers
    `{ step: 'cap-full', coord: 'busy' }`, of `renewing` with `moving` answers `{ step: 'moving', coord: 'renewing' }`,
    of `busy` alone `{ step: null, coord: 'busy' }`, of `coordinator-unmeasured` alone
    `{ step: null, coord: 'coordinator-unmeasured' }`, of `limit` alone `{ step: null, coord: 'limit' }` and of
    `limit` with `block` `{ step: 'block', coord: 'limit' }` (review round 4's F2), of none both null, and each side
    takes its first word in its own order;
  - Table 2's moving rule, per run kind. `producedAt`, a tip first-seen or the run's own dispatch inside 30 minutes is
    moving. A turn in progress is moving while `now - turnAt` is under `UNATTENDED_TURN_CEILING_MS`, asked of
    `turnFactOf`: a `working` view under a busy word at 1:59:59 answers `at` (moving), at 2:00:00 and past it `none`
    with `longTurn` set (the ceiling's value is pinned both ways). The turn fact's table, all on `turnFactOf`, in the
    order marker, ceiling, live word, one case per row: a `done` (or `failed`, `clear`) view with
    `{ ok: false, reason: 'no-pane' }` is `none`, never unmeasured; a null view (no marker reads: `absent` or
    `foreign`) is unmeasured; a `working` view with `turnAt` null is unmeasured; a `working` view past the ceiling under
    `{ ok: false, reason: 'no-pane' }` is `none` with `longTurn` false, never unmeasured, and past the ceiling under a
    busy word is `none` with `longTurn` set; under the ceiling, a `working` view under `idle`, `shell` or the raw `ok`
    word `waiting` is `none`, under a busy word is `at`, under another `ok` word that `turnWordOf` maps to `unknown`
    is unmeasured, and with `live.ok` false is unmeasured. `readinessOf` reads `longTurn` from a run's `RunFacts`:
    one run with it set gives `Readiness.longTurn`, none gives false. A re-advance, the r1 floor
    and mail as such are not. `merging` and `closing` are moving. Every fact measured
    and stale is still; otherwise unmeasured. A worker run with no `runs` entry is unmeasured. An in-place run not at
    `merging` or `closing` is unmeasured (tip and dispatch have no source). Two runs of one worker each read their own
    dispatch time, and share the marker and the primary's tip row;
  - every row of Table 3, the programme state rows and the lost coordinator included, with the state read before the
    coordinator;
  - the cap fact: `full` is `cap-full` (and with `freedSlot` set the pass reports it for `capFullFreedSlot`), `room`
    is no suspension, and `unmeasured` makes the programme unmeasured, never `room`;
  - the due rungs: `unattendedDigest` over two `DueRung`s of two programmes, one with `longTurn`, `viaCeiling` and a
    `contextAtR1` and one with neither flag and another context, answers one digest whose keys keep each `DueRung`
    whole (the decider's output shape; the lane builds the `DueRung`s, U1-7 Step 2), and an episode through its block
    ceiling has an `unattendedRung` verdict with `viaCeiling` while its sibling's has none;
  - Table 5a's nine suspensions: each deferring one (busy, dialog, queued mail, coordinator unmeasured, moving) acts at
    once when cleared, and each blocking one waits 10 minutes from `RungFacts.lastBlockedAt`: 9:59 after it gives none,
    10:00 gives the rung, and a null `lastBlockedAt` gives no grace;
  - a moving run suspends an open episode, keeps its `startedAt`, adds to `suspendedMs` and never to
    `blockSuspendedMs`, and opens no new episode;
  - the 24-hour block ceiling, with `viaCeiling`;
  - every row of Table 5, and §4.1's two further ends: `not-ready:<class>` on a `read` reading for each class, never on
    `unmeasured`; and `gap` when `lastJudgedAt` is more than 24 hours old;
  - Table 8's thresholds at their boundaries: 29:59 gives none, 30:00 gives r1;
  - the 30-minute clearance from any watch notice (`stallSelfNoticeAt`);
  - the digest: one per coordinator per pass, programmes ordered by their oldest episode, each programme's oldest
    episode named with the count of the others, every covered episode marked;
  - §3.8's operator-owed hold on r3;
  - unmeasured never opening or ending an episode;
  - the mail hold: held only while `mail-disabled` stands and the row is Live; shadow and r3 pass. The hold's word is
    `shared/switches.ts#MAIL_DISABLED_MARKER`, imported as `sleep.ts` does.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement.
  - `unattendedRung` calls `stallSessionHolds` and the keystroke reading as `coordBall.ts` does, and wraps its answer
    in `unattendedMailHold`, never `stallMailDisabledHold`.
  - `movingOf` reads only the four facts of Table 2 and the `merging` and `closing` states. It never calls
    `producedStart`, `stallReactivatedAt` or `producedLastCheckAt`, and never reads the run's `working` state.
  - The `mail-disabled` hold word is never a new quoted literal in `unattended.ts` or `shared/unattended.ts`: the
    decider imports `MAIL_DISABLED_MARKER` from `shared/switches.ts`, as `sleep.ts` does.
  - The coordinator's suspension reads its `sessions` entry: none, or an unmeasured live word, is
    `coordinator-unmeasured`.
- [ ] **Step 4:** Run green.
- [ ] **Step 5:** Commit `feat(stall): the unattended-step decider (D-9588)`.

**Pins that move:** none. `single-definition/vocabularies.test.ts` pins the exact list of files holding the quoted
literal `'mail-disabled'`; the decider holds it by the constant, so that list does not move.

**Mutants** (listed in full in U1-8): among them, `episodeSteps` ending an episode `held:moving` again (C20 and C21 red
it), the turn fact dropped (C27), its ceiling dropped (C28) or moved off 2 hours (the boundary cases), its live-word
half dropped (C29), the live word read before the marker (C29a), the live word read before the ceiling (C29b and the
decider's past-ceiling `no-pane` row), a `working` view with `turnAt` null read as moving and `unknown` mapped to busy
(the decider's turn table reds both), a decider that folds cap `unmeasured` into `room` (the decider's cap case reds),
the ceiling or the order decided outside `turnFactOf` (its boundary cases and turn table, asked of `turnFactOf`, red),
`longTurn` never carried from `RunFacts` to `Readiness` (the `readinessOf` case and C28 red), `longTurn`,
`viaCeiling` or `contextAtR1` carried per digest instead of per key (the due-rung case and C19's variant red), the grace
counted from anything but `lastBlockedAt` (C9), the not-ready ending dropped (C25), the gap ending dropped (C26),
`not-ready` applied on an `unmeasured` reading, `hasCurrentPhase` keyed on "the plan has phases" (the all-finished case
reds), `standsReady` widened to a coordinator-side word (its case and the count case red), `openUnsuspendedCountOf`
counting a row with a step word (the count case reds), `suspensionsOf` putting a coordinator-side word on the step side
(the `busy` with `cap-full` and the `coordinator-unmeasured` alone cases red), `limit` classed step-side in L0's table
(the `limit` alone case reds, and A1's limited-swap mint case), and either side's order reversed (the first-word cases
red).

### Task U1-5: the three tables and their one writer

**Files:**
- Modify `server/src/coord/schema.ts`. The next migration entry holds:
  - `coord_unattended_episodes` (spec Table 9, unique on `(program, ticketId, startedAt)`);
  - `coord_unattended_programmes` (spec Table 9b, keyed on `program`);
  - `coord_unattended_step_words` (spec Table 9c, unique on `(program, ticketId, startedAt, at)`), the step-side
    history (review round 3);
  - the seed row `('stall-unattended', 'shadow')` of `lane_arm_settings`, as the produced clock's entry did.
- Create the store methods in a new `server/src/coord/unattendedStore.ts`, with one-line delegates on `CoordStore`.
  Together they are the one writer of the three tables:
  - `openUnattended(row)`: `startedAt`, `coordinator`, `source` (the ticket's own), `parkedRuns`, its first
    `stepWord`, and its first history row (at `startedAt`), in one transaction.
  - `judgeUnattendedProgramme(program, pass)`, one transaction per programme per judged pass:
    - the programme row's `lastJudgedAt`, `skippedEmpty`, `unsequenced`, `unsequencedActiveEpic` and `failedRetry`;
    - the programme row's `lastReading` (spec Table 9b): `read`, `held`, `unmeasured` or `no-current-phase`, the last
      only for a `read` whose `hasCurrentPhase` is false **and** whose `unsequenced` count is above 0; a `read` with no
      current phase and no candidate left writes `read` (counts 0, no unmeasured word: it has no work, spec §3.2,
      review round 3's F3). A1's mint asks it through `unattended.ts#resumptionUnmeasured`;
    - each open episode's step-side word, chosen by `unattended.ts#suspensionsOf` (the first in that side's order,
      spec Table 5a): its change check reads the stored `stepWord`, the column's one reader, and only when the pass's
      word differs writes `stepWord` and one history row at the pass's `now` (spec Tables 9 and 9c), beside its
      `suspendedMs`. The coordinator-side word `suspensionsOf` answers is not written: it defers the pass's rungs and
      is stored nowhere (review round 4's A6);
    - `unmeasured` plus one and `lastUnmeasuredWhy` on an unmeasured reading;
    - `capFullFreedSlot` plus one when the pass suspended an episode `cap-full` under a `full` cap fact with
      `freedSlot` set (spec §3.6's known limit, Table 9b);
    - each open episode's `suspendedMs` and `blockSuspendedMs`, from the time since the previous stamp;
    - each open episode's `lastBlockedAt`, set to the pass's `now`, per episode, while a blocking suspension still
      suspends that episode (never one past its 24-hour block ceiling; spec Table 9), so the 10-minute grace survives
      a restart.
  - `countUnmeasured(program, why)`: the count-only pass. It writes `unmeasured`, `lastUnmeasuredWhy` and
    `lastReading = 'unmeasured'`, and stamps no `lastJudgedAt`.
  - `markUnattendedRungs(due: readonly DueRung[], delivery, mailKey)`: a compare-and-set on each due episode's
    `rNAt`, in the caller's transaction. Every per-programme reading is read per key from that episode's own
    `DueRung`: it writes that episode's `viaCeiling`, adds one to its `rungsInLongTurn` when that `DueRung`'s
    `longTurn` (its own programme's readiness flag) is set, and at r1 writes that `DueRung`'s `contextAtR1`. At r1 it
    writes `r1Mail`, the digest key, on every covered episode. No context is passed for the whole call.
  - `noteCarryAfter(key, carried)`: the after-r1 write.
  - `endUnattended(key, endedBy)`.
  - `openUnattendedOf(program)`, `openUnattendedPrograms()` (the programmes holding an open episode, the second half of
    the lane's subjects), `unattendedProgrammeOf(program)` and `unattendedFloorRecord()`: the floor's reader. It
    answers `{ digests, programmes, days }`: the number of **distinct** `r1Mail` keys among shadow r1 rungs, always,
    and as separate facts the programmes and calendar days those digests span. It never answers 0 for a short span.
  - `laneRecordCount(lane)` on `CoordStore` (U1-6) calls `unattendedFloorRecord` for `stall-unattended`.
- The migration entry also gives `coord_unattended_episodes` its nullable `lastBlockedAt` and `stepWord` columns (no
  `stepWordAt`, whose time is the history row's, and no `coordWord`, which nothing in production would read; review
  round 4's A6) and its `rungsInLongTurn` count, default 0 (spec Table 9), and `coord_unattended_programmes`
  its `capFullFreedSlot` and `unsequencedActiveEpic` counts, default 0, and its nullable `lastReading` (spec Table 9b).
- `stepWordsAt(programs, at)`: the one store reader C2's soft wait, R1's inbox field, M2's wake facts, A1's mint and
  compaction-end counts and R2 share. For the named programmes it answers each episode open at `at` (`startedAt` at or
  before `at`, `endedAt` null or after it) as `{ program, ticketId, stepWord }`, `stepWord` the history's newest
  row at or before `at` (a current read passes `now`), and decides nothing: every caller counts through
  `unattended.ts#openUnsuspendedCountOf` (U1-4), so which words count as ready is decided once, in L1. It answers only
  step-side words: no coordinator-side word is stored.
- The file's header declares ring L3 (D-9148): its only `node:sqlite` import is a type, so `rings/ring.ts` would read
  it L1 without the declaration.

- [ ] **Step 1:** Failing tests:
  - open is idempotent on the key, and end only ends an open row;
  - a rung mark is once-only: a second mark returns `changed: false`;
  - a row survives a store reopen with its `startedAt`;
  - the programme pass writes its counts and stamp, and the count-only pass adds one to `unmeasured` and stamps
    nothing;
  - `openUnattendedPrograms` lists a programme with an open episode, and not one whose episodes all ended;
  - the floor reader answers the real digest count with its span below 3 programmes or 3 days (never 0 for a short
    span), and the same shape once both are met;
  - one digest covering seven episodes counts one, never seven;
  - `lastBlockedAt` is null until a pass reads a blocking suspension, then that pass's `now`, and it survives a store
    reopen;
  - one r1 mark of two `DueRung`s of two programmes, one with `longTurn`, `viaCeiling` and one context and one with
    neither flag and another context: the first episode's `rungsInLongTurn` is 1, `viaCeiling` set and `contextAtR1`
    its own, the second's 0, unset and its own;
  - a programme pass with a `full` cap fact and `freedSlot` set adds one to `capFullFreedSlot`, and one without it
    adds nothing;
  - each of Table 5a's nine words lands on its own side: a step-side word in `stepWord` and the history, cleared to
    null on the first pass none holds, surviving a store reopen; a coordinator-side one (`limit` among them) in no
    column and no history row; a pass that reads `busy` and `cap-full` together stores `stepWord = 'cap-full'`, and one
    that reads `limit` alone stores null and no history row past the open's;
  - the history: an open writes one row; three passes reading null, `moving`, `moving` write one more row (at the
    second pass's `now`), and a fourth reading null a third; `stepWord` follows the newest row;
  - `stepWordsAt` answers, for the named programmes only, the word in force at the asked time: asked between the
    second and fourth passes it answers `moving`, asked before the second null, asked after an episode's end nothing
    for it; an episode opened after the asked time is not answered;
  - `lastReading` is written by each pass: `read`, `held`, `unmeasured` by the count-only pass, `no-current-phase` for
    a pass over a plan with no current phase and a candidate left, and `read` (counts 0) for a plan whose phases are
    all finished with no candidate left;
  - a pass over a plan with no current phase writes `unsequencedActiveEpic` and opens no episode.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, including the migration census.
  - The gate file gains its table assertions: C4's `unmeasured` count, C12's `skippedEmpty`, C17's `failedRetry`,
    C18's `viaCeiling`, C19's three `r1At` marks and exactly one distinct `r1Mail` key across the episode rows (never a
    floor count, which reads a short span in C19), C19's variant's `rungsInLongTurn` on each programme's rows (1 for
    the programme with the long turn, 0 for the other) and each programme's own `contextAtR1` (the run in review on
    the other programme's rows only), C9's `lastBlockedAt` (+42) and its r1 at +52 (+52 and +53 in
    the two restart variants), C18's last `lastBlockedAt` and no stamp after the ceiling, C20, C21 and C27's unchanged
    `startedAt` with `suspendedMs` grown by the moving time and `blockSuspendedMs` still 0, C28's `rungsInLongTurn` of
    1, C31's marked r1 and `delivery = 'shadow'` on every marked
    rung, C24's `in-place-run` reason, C25's `not-ready:unsequenced`, C26's `gap`, C3a to C3c's `held:…` words, C3d's
    episode still open with its first `startedAt` and the programme's `unmeasured` count risen, C3e's
    `coordinator-changed`, and F's unchanged `startedAt`. C3d and C3e are what kill the mutant that drops the subjects'
    open-episode half for the unmeasured state and the lost coordinator.
  - Run them red against the lane-less tree, then leave them for U1-7.
- [ ] **Step 5:** Commit `feat(coord): the unattended episode and programme records, one writer (D-9589)`.

**Pins that move with the migration and the new store file** (the set the `stall-produced` commit, 78b78492fe, moved
for one table, read from its stat; each moved, none re-keyed):
- moved: `coord-db.test.ts`, the schema version and the `lane_arm_settings` row list;
- moved: the newest-first migration undo chains in `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`,
  `overlord-consent-store.test.ts` and `run-close-switch.test.ts`. Each gains the new entry where it undoes past it;
  read each before the edit;
- moved: `migration-slots.test.ts`, whose `NEWEST_SLOTS` gains the new slot with a fragment of each `CREATE TABLE`;
- moved: `single-definition/writers-map.test.ts`, its table-name list gains the three tables, and its writer map one
  entry per table naming the `unattendedStore.ts` methods that write it;
- moved: `single-definition/core-vocab.test.ts`, whose store-file allow-list gains `'unattendedStore.ts'` with its
  reason, as `runTipStore.ts` joined it.

**Mutants:** the rung mark's compare-and-set dropped; the floor reader counting marks instead of distinct `r1Mail`
keys (the seven-episode case reds it); the span's programmes or days dropped from the answer; the count-only pass
stamping `lastJudgedAt`; `lastBlockedAt` never written (C9 reds); `lastBlockedAt` re-stamped past the block ceiling
(C18 reds); `rungsInLongTurn` never incremented (C28 and the store case red); one `longTurn`, `viaCeiling` or
`contextAtR1` applied to every key of a mark instead of each key's own (the two-`DueRung` store case and C19's variant
red);
`capFullFreedSlot` never incremented (the store case reds); `stepWord` left set after its suspension ends, or never
written (the sides case reds); `busy` or `limit` stored as the step word (the sides case reds); the change check
reading the history's newest row instead of `stepWord`, or skipped (the history case's row count reds); a history row written on every
pass instead of on a change, or never (the history case reds); `stepWordsAt` answering the current word for a past
time (the history case asked between passes reds); `stepWordsAt` filtering words itself (its case reds);
`lastReading` never written (its case reds); `no-current-phase` written for a finished plan with no candidate (the
all-finished, no-candidate case reds); an active-epic candidate opened as an episode (the no-current-phase case
reds).

**The fixture for C19.** Two programmes of one coordinator are built under two uuids of one session id, because the
unique index and `ownedLiveProgrammeOf` key on the pair. In production one incarnation owns one programme, so the
digest's multi-programme branch is defensive and almost unreachable; the floor's span counts programmes across
coordinators.

`schema.ts` grows by one entry under 40 net lines.

### Task U1-6: the per-lane floor count

`laneArm.ts` is L1, "pure and clock-free, no I/O and no store", so it gains no count reader. `recorded` stays data
(`LaneArmRecordCount`), and the per-lane dispatch is one L3 method on the store.

**Files:**
- Modify `server/src/coord/store.ts`: `laneRecordCount(lane: LaneArmLane): LaneArmRecordCount`, about 6 lines.
  - `flows-engine` answers `flowShadowSends()` (`flowsStore.ts#countShadowSends`);
  - `stall-unattended` answers `unattendedFloorRecord()` as `{ ok: true, value: digests, digests: { spanShort } }`,
    `spanShort` being `'<p> programmes over <d> days'` when the span is short and null once it is met;
  - a lane with no reader answers `{ ok: false, detail: 'no record reader for <lane>' }`, never a 0;
  - a throw in either reader answers `{ ok: false, detail }`, as `flowShadowSends` does today.
- Modify `server/src/coord/laneArm.ts`, additively:
  - `LaneArmRecordCount`'s `ok` arm gains `readonly digests?: { readonly spanShort: string | null }`: present on a floor
    counted in digests, absent on one counted in sends (the Flows engine's), so the two meanings never share a value;
  - `laneArmRowRefusal` refuses `shadow-record-short` when `recorded.value < min` or `recorded.digests?.spanShort` is
    set. The refusal keeps the real `count` and `min`, and, for a digest floor, gains
    `detail: LANE_ARM_TEXT.recordShortDigests(count, min, spanShort)`, spread only then;
  - the `shadow-record-short` arm of `laneArmRowRefusal`'s answer, of `LaneArmPostVerdict` and of
    `LaneArmCoordLiveVerdict` each gain `readonly detail?: string`, carried through by the deciders that forward the
    row's refusal (no body changes beyond the carry);
  - every existing caller passes no `digests`, so each answers exactly as today (an existing `toStrictEqual` stays
    green, because the field is absent, not `undefined`).
- Modify `shared/lane-arm.ts`: `LANE_ARM_TEXT` gains `recordShortDigests(count, min, spanShort)`, in the digest's words,
  for example "This lane goes live only after its shadow record holds 20 would-be digests from at least 3 programmes
  over at least 3 days; it holds 25, over 2 programmes and 1 day." `recordShort`, the Flows engine's words, does not
  change.
- Modify `server/src/coord/laneArmAnswer.ts`: `sendLaneArmRefusal`'s `shadow-record-short` case answers
  `{ detail: verdict.detail ?? LANE_ARM_TEXT.recordShort(verdict.count, verdict.min) }`, so a digest floor's refusal
  reaches the operator in its own words, never "holds 25 of 20".
- Modify the two doors that can arm `stall-unattended`, to pass `coord.laneRecordCount(<the lane they arm>)` in place
  of `coord.flowShadowSends()`:
  - the lane-arm route (`routes.ts`), into `laneArm.ts#decideLaneArmPost`'s `recorded`: a replaced argument, 0 net;
  - the switch-item act (`ledgersRoutes.ts`), into `switchItem.ts#decideSwitchItemAct`'s `recorded`: a replaced
    argument.
- Not changed, and out of the census, because none can arm the new row:
  - the quiz door (`continuity/quizRoutes.ts`, `decideLaneArmCoordLive`), which refuses every row off the W1a rows
    (`bad-request`);
  - the Overlord start pass (`overlordStartPass.ts`), which computes one `recorded` per pass for every lane of
    `DESIGNATE_LANES`, and whose `StartPassDeps.coord` `Pick` keeps `flowShadowSends`;
  - the store's consent arm (`CoordStore.armLaneUnderConsent`), whose `recorded: () => this.flowShadowSends()` thunk
    serves the same lanes.
  Each keeps the Flows count. Passing `laneRecordCount('flows-engine')` there would pass a census and check nothing.
- No other decider changes its signature: `decideLaneArmPost`, `decideLaneArmCoordLive`, `decideSwitchItemAct`,
  `decideLaneArmStartLane` and `armLaneUnderConsentInTx` keep them, and their bodies change only where a verdict
  carries the row refusal's optional `detail` on.

`routes.ts` is 0 net. `store.ts` grows by `laneRecordCount` (about 6 lines); the U1 budget above counts it.
`laneArm.ts` grows by about 6 lines, `laneArmAnswer.ts` by about 1 and `shared/lane-arm.ts` by about 3.

- [ ] **Step 1:** Failing tests (`server/test/lane-record-count.test.ts`):
  - `laneRecordCount('flows-engine')` answers the Flows count; `laneRecordCount('stall-unattended')` answers the
    episode table's digest count, with `digests.spanShort` set while the span is short and null once it is met; a lane
    with no reader answers `{ ok: false, detail: 'no record reader for <lane>' }`; a throwing reader answers `ok: false`;
  - `laneArmRowRefusal` for `stall-unattended`, fed `coord.laneRecordCount('stall-unattended')` from a real store,
    answers `shadow-record-short` with the real count and the digest words while the table holds fewer than 20
    digests, and with the span in its `detail` when 20 or more digests span fewer than 3 programmes or 3 days, whatever
    the Flows count;
  - a route-level case in this task: `sendLaneArmRefusal` given a `shadow-record-short` verdict with a `detail` answers
    409 with that `detail`, in digest words naming the span (never "holds 25 of 20"), and given one without a `detail`
    answers `recordShort`'s words, byte for byte as today. Through the lane-arm door itself the gate answers
    `lane-gated` first until U5; U5-2 adds the door case once the gate is lifted;
  - `flows-engine` keeps its own count and floor at every door, and its refusal carries no `detail`;
  - a census over the two doors: each enclosing function's source, read through `sourceOfSymbol`, names
    `laneRecordCount` and does not name `flowShadowSends`.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, with U1-2's floor entry now enforced.
- [ ] **Step 5:** Commit `feat(lane-arm): the record floor reads a count per lane, with its span`.

**Tests that change:** none of the thirteen files that pass `recorded` to a decider today (`lane-arm-record-floor`,
`lane-arm-start-lane`, `continuity-quiz-unattended`, `switch-item`, `lane-arm-parity`, `lane-arm-route`,
`single-definition/overlord-autostart-census`, `overlord-research-lane-arm`, `overlord-autostart-shadow`,
`single-definition/overlord-consent-census`, `overlord-autostart-from-below`, `overlord-autostart-verdict`,
`overlordAutoStartCases.ts`) changes for this task: the deciders keep `recorded` as data, and the new field is optional.
The build greps for a test that stubs `flowShadowSends` on a fake store at the lane-arm route or the switch-item act;
each such stub becomes a `laneRecordCount` stub, moved and listed in the PR body. The build also runs every suite that
reads `LANE_ARM_TEXT` or `laneArmAnswer.ts`; an exact list of the text's keys, where one exists, moves by the new entry
and is listed. The one re-key of this wave is U1-2's `lane-arm-record-floor` case.

**Mutants:** a `flowShadowSends()` call put back at one of the two doors (the census reds it); `laneRecordCount`
answering the Flows count for `stall-unattended` (the second case reds it); a lane with no reader answered
`{ ok: true, value: 0 }` (the first case reds it); `laneArmRowRefusal` ignoring `spanShort` (the span case reds it);
`sendLaneArmRefusal` ignoring the verdict's `detail` (the route-level case reds it).

### Task U1-7: the lane, the seam and the wiring

**Files:**
- Create `server/src/coord/unattendedLane.ts` (L4, C5).
- Create `server/src/unattendedWiring.ts` in context K, `watch.ts`'s own, about 80 lines. Its header declares L4: by
  its imports alone (no fastify, no stored timer, no I/O module) `rings/ring.ts#serverRing` would read it L1, and it is
  delivery code. Step 5 adds its name to the K row of the architecture spec's context table. It holds what `stallPass`
  would otherwise grow by, as module-level functions, never `FleetWatcher` methods, and imports nothing from
  `watch.ts`:
  - `unattendedFillRow(row, reads, build)`: the fill's read block (spec §6.1), moved out of `stallPass`'s
    registry-row loop. `reads` are the values and private reads the caller (`stallPass`) binds and passes in, since
    the file imports nothing from `watch.ts`: `measuredIdentity`; the `sessions` lookup (`judgeStallOrphan` uses
    `sessions.find`); the tick's pane pids, for the pane-pid check and `stallLiveRead`; `readTurnMarkMeasured`;
    `stallLiveRead`; `stallWorkerFor`, bound with `STALL_HOOK_ASK_UNREAD` and the watcher's `questions`; the mail read
    and its `ok` check; and the pass's `now`. `build` is `registrySessionInput`. It answers the row's
    `StallSessionInput`, or none for a row with no live pane, no readable identity or no readable mail, with its own
    `catch`;
  - `unattendedCapOf(coord, hostMachine, adaptiveLanePass, workerFacts): Promise<UnattendedCap>`: first today's count,
    `capsMeasured(coord, hostMachine, null, false, adaptiveLanePass)`. When that reads `room` it answers `room` and
    reads nothing more. When it reads full and `capCountsWorkingArmed(coord)` (the `cap-counts-working` row Live), it
    takes the armed reading, `capsMeasured(coord, hostMachine, await workerReadings(coord, workerFacts), true,
    adaptiveLanePass)`, as `dispatch.ts#dispatchRun` re-reads it. Then `capRefusalOf(reading, false)` (a freed slot
    read as not admitted), answering `full` with `freedSlot: freedSlotPending(reading)`, and `unmeasured` when a read
    throws. The armed reading never turns `full` into `room` (spec §3.6): it sets only `freedSlot`, so all it buys is
    the `capFullFreedSlot` count. It never calls `admitFreedSlot`, which records into the freed-slot window, and takes
    no read of the window (spec §3.6's known limit). It is the one importer of `coord/dispatch.ts` and
    `coord/dispatchDecide.ts` on the lane's path;
  - `unattendedStep(deps, store, judged, args)`: builds `verdicts` (`verdictsReadOf`) and `cap`, then calls
    `unattendedPass`;
  - `unattendedCountOnlyStep(store, why, now)`: calls `unattendedCountOnly`;
  - `readyListFor(coord, workMapDeps, program, now): ReadyList`: the one composition of a programme's ready list for
    a caller outside the lane: it gathers the `TicketFacts` through U0's `workMapFactsOf` and the store's holds, and
    calls `readyStepsOf`. M2's wake facts (bound in `watch.ts`'s generations pass) and R1's card facts (bound in
    `server.ts`) bind it, so neither of them edits this file and neither composes the facts again. About 12 lines,
    inside the file's 80.
- Modify `server/src/coord/ports.ts`: `WatcherCoordMember` gains exactly the `WorkMapFactsCoordPort` members it lacks
  (`programmeWorkRuns`, `linkingOf`, and any other U0-2 named), the `CoordStore` delegates of U1-3
  (`liveProgrammeBlocksOf`, `runTipSeenAt`, `activeBoundProgrammesOf`) and U1-5 the lane calls, the readers the
  later waves' bindings call through the watcher's `coord` (`stepWordsAt` of U1-5, and `firstMoveSince`, M1's
  delegate: M2's wake facts and A1's mint call them through `coord`, `GenerationsCoord` widened by M2), and the members `capsMeasured`'s `coord` parameter reads
  that it lacks (`caps`, `capMode`, `capsCountedRuns`, `adaptiveCapRead`, `laneArmSetting`; the build adds only the
  missing ones). A port census that lists the members moves with them. M2's start scope members (`noteStartScope`,
  `startScopeOf`, `newestCompactionScopeAt`) join it in M2, and the writers A1 adds (`openResumption`,
  `noteResumptionUnmeasured`, `noteFirstMove`, `noteTurnEnd`, with `turnScopeFallbackOf`) join it in A1; each names
  `ports.ts` in its Files.
- Modify `server/src/watch.ts`:
  - `stallPass` creates one `UnattendedJudged` per pass:
    - `runs`: run id to `{ input: StallInput; row: StallRunRow }`. `judgeStall` sets one entry per run of its
      subject's `runs` list, `primary` included, each with the worker's one `input` and that run's own `row`;
    - `sessions`: session id to `StallSessionInput`;
  - each judge fills them after building its input: `judgeStall` with its `input` (after `producedPass`) and its `si`,
    `judgeStallCoordinator` and `judgeStallOrphan` with their `si`;
  - **the fill** (spec §6.1): `judgeStallOrphan`'s inline `si` literal moves into one module-level function,
    `registrySessionInput(…)`, never a `FleetWatcher` method, and `judgeStallOrphan` calls it. Before the registry-row
    loop, the pass reads the bound coordinators once (`activeBoundProgrammesOf`). In the loop, for a row that is one of
    them with no `sessions` entry, it makes one call, `unattendedFillRow(row, reads, registrySessionInput)` (identity,
    live pane, marker, live read, mail read, each read as `judgeStallOrphan` reads them, through the closures), and
    records the answer, then calls `judgeStallOrphan` as today. The fill applies no verdict and calls nothing of the
    orphan arm; a row with no live pane, no readable identity or no readable mail gets no entry;
  - `registrySessionInput` takes values, never reads. The fill's reads run in the wiring file through the closures,
    and `judgeStallOrphan` keeps its own reads, as today;
  - **the cap, read by the stall pass through the wiring file.** `stallPass` (L4), which owns `this.hostMachine()`,
    `this.adaptiveLanePass()` and the turn reads, hands them to `unattendedStep`, with `workerFacts: (sid) =>
    workerFactsFor(turnReadDeps(this.deps, this), sid)` as `sweepAdmissionWake` builds it. `unattendedCapOf` reads the
    cap once per pass, armed only when today's count reads full while the `cap-counts-working` row is Live, with the
    port shapes dispatch's
    `ports.hostMachine` and `ports.adaptiveLanePass` take (the build matches them at the call), and answers it through
    `capRefusalOf` as the lane's `UnattendedCap`. No second cap decider is built, and the lane never names
    `CapsReading`;
  - after the three loops, one call to `unattendedStep(deps, store, judged, { paused, arming, now, gapMs:
    STALL_CLOCK_GAP_MS, runVerdicts: this.runVerdicts, hostMachine, adaptiveLanePass, workerFacts })` in its own
    `catch`, which
    calls `unattendedPass(deps, store, judged, { paused, arming, now, gapMs, verdicts, cap })`.
    `STALL_CLOCK_GAP_MS` stays module-local and is handed over as an argument; `verdicts` is
    `verdictsReadOf(runVerdicts.all())`; `cap` is the `UnattendedCap` (`unmeasured` when the read throws, and every
    subject then reads unmeasured);
  - before each of the two candidate returns, the `catch` of a throwing `stallCandidates()` and the `!candidates.ok`
    return, one call to `unattendedCountOnlyStep(store, why, now)`. The `arming.disabled` return makes no call.

- [ ] **Step 1:** The lane's subjects are the union of `activeBoundProgrammesOf` and `openUnattendedPrograms()` (spec
  §3.6). Per subject it reads:
  - the programme row (`programmeRowOf`), for Table 3's state rows and the coordinator, the state first;
  - the plan view and facts (`readPlanView`, `workMapFactsOf`), with `deps.plan` (none: unmeasured `no-plan-store`);
  - each open run's facts by Table 2: a worker run from `judged.runs` (its `row` for state and dispatch time, its
    `input.w2.mark` for `producedAt`, and for the turn fact one call of U1-4's `turnFactOf(view, turnAt, live, now)`,
    which alone holds the ceiling and the order: `view` is `stallMarkView`'s state of `input.w2.mark` and the input's
    live read (null when no marker reads), `turnAt` the marker's, and `live` the input's raw live read, not only
    `turnWordOf(live.word)`, because `turnWordOf` maps `waiting` to `unknown`; the lane puts the answer's `fact` and
    `longTurn` on the run's `RunFacts` and decides nothing) and its
    worker's primary run's tip through `runTipSeenAt`; an in-place run (`actsOnClaimant`) from the claimant's
    `judged.sessions` entry, with turn, tip and dispatch unmeasured;
  - the coordinator's judged input from `judged.sessions` (none: `coordinator-unmeasured`);
  - the programme's blocks through the `CoordStore` delegate `liveProgrammeBlocksOf`, the cap from the `cap`
    argument, an `UnattendedCap` (never a call of `capsMeasured` or `capRefusalOf` in the lane), the generation machine's renewal reading, what the operator
    owes (spec §3.8), and the row's reading (`laneArmRowViewOf` with its gate).
  Any read that fails answers `unmeasured` for that programme, warned once per pass. A `dispatched` or `working` worker
  run with no `runs` entry is unmeasured (`no-judged-input`).
- [ ] **Step 2:** It applies `episodeSteps` and `judgeUnattendedProgramme` through the store. Then it builds the due
  rungs: the lane builds one `DueRung` per due episode, with its own `viaCeiling` (from its `unattendedRung`
  verdict), its own `longTurn` (from its own programme's readiness reading) and, at r1, its own `contextAtR1` (its own
  programme's runs in review or merging, open items and asks, read in this pass), then `unattendedDigest` per
  coordinator, and in one transaction per digest calls `markUnattendedRungs` with those `DueRung`s, so each covered
  episode is marked by its own readings (C19's variant). It also hands the store, on the programme pass, whether the
  pass suspended an episode `cap-full` under a `full` fact with `freedSlot` set, for `capFullFreedSlot`.
  - In shadow it then writes one record-only feed line per digest, `notify(…, 'record-only', { dedupeKey:
    '<the digest subject>', lane: 'stall unattended' })`, guarded by `hasNotice`, as `producedLane.ts` does.
  - An episode ended by progress within 30 minutes of a shadow r1 writes the "moved anyway" line.
  - While the row's gate stands (all of U1), every rung records `delivery: shadow`, whatever the stored choice reads.
- [ ] **Step 3:** The gap rule. For a programme whose stored `lastJudgedAt` is more than 24 hours old, the pass ends
  its open episodes `gap` first. For one whose `lastJudgedAt` is null or older than `gapMs`, the pass judges and stamps
  but does no rung.
- [ ] **Step 3a:** The wiring's own cases (`server/test/unattended-wiring.test.ts`, written red first): over a fake
  coord port, `unattendedCapOf` answers `full` at the cap, `room` under it, and `unmeasured` when `capsMeasured`
  throws. Under the cap it answers `room` with no armed reading (a spy on `workerFacts` reads no call). With the
  `cap-counts-working` row Live, the unarmed count full and one counted run's worker reading `waiting`, it takes the
  armed reading: the waiting worker leaves the count, which turns the refusal into a freed slot, so it answers `full`
  with `freedSlot: true`, never `room`. With the row not Live at the same count it answers `full` with
  `freedSlot: false`. In both it never calls `admitFreedSlot` (a spy on it reads no call). `unattendedFillRow`
  answers the row's input from its closures, and none for a row whose identity, pane or mail read fails.
  `unattendedStep` hands the lane the cap fact and `verdictsReadOf`'s reading. One wiring-level case runs `unattendedStep` over
  a real store, with the cap read by `unattendedCapOf` over the armed `waiting` case's fake coord port (row Live,
  count full, one worker `waiting`) and an episode the pass suspends `cap-full`: the programme row's
  `capFullFreedSlot` is 1 after the pass, so a lane that never passes the flag to the store, or a wiring that reads the
  unarmed count while Live, reds.
- [ ] **Step 4:** The gate of U1-1 goes green, every case and every table assertion, C27 to C29, C29a, C29b and C31
  included; C14 still passes as an expected failure. The fill's characterisation case stays green, unchanged.
- [ ] **Step 5:** Add `unattendedWiring.ts` to the K row of the architecture spec's context table
  (`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`, between the `ring-context-map` markers), which
  `rings/totality.test.ts` requires of every file. Run `rings/totality.test.ts` and `growth-check.test.ts` through
  `ccrc test --`, both green: `watch.ts` within its 40 net lines. If it measures over, move the next block of the
  addition (the bound-coordinator read, then the count-only calls' arguments) into the wiring file, never a waiver.
- [ ] **Step 6:** Commit `feat(stall): the unattended lane records in shadow (D-9589, D-9590)`.

**Pins that move:** the watcher port's member list, where a census lists it; the architecture spec's K row, by the
wiring file's name (Step 5; `rings/totality.test.ts` reds without it). `watch.ts` grows about 30 net lines: the two
maps, the judges' fills, the bound-coordinator read, the fill call, `registrySessionInput`'s move, the wiring call
and the two count-only calls. That is measured before the push by `growth-check.test.ts` against its 40, with no
exemption and no waiver. Its `FleetWatcher` method count does not move; the build reads the method count
(`METHOD_COUNT_FILE`, the CI job summary's figure) before the push. The wiring file is new and under every listing
threshold, so no growth entry names it.

**Mutants:** the fill removed (C22 reds); the runs map keyed by session, each run reading the primary's `row` (C23
reds); the count-only call removed from either candidate return (C4's third arm reds, once per return); a count-only
call added before the `arming.disabled` return (the disabled case of U1-8 reds); the subjects' open-episode half
dropped (C3a to C3e red); `unattendedCapOf` answering `room` when the read throws (the wiring case with a throwing
read reds it); `unattendedCapOf` answering `room` at the cap (the wiring case at the cap reds it); `unattendedCapOf`
reading the unarmed count while the row is Live (the armed `waiting` case's `freedSlot: true` assertion and the
wiring-level `capFullFreedSlot` case red it); the armed reading taken under the cap (the `room` case's spy reds it);
`freedSlot` dropped from the `full` fact (the armed `waiting` case reds it); the lane or wiring calling
`admitFreedSlot` (the spy reds it); the lane never passing `freedSlot` to the store (the wiring-level
`capFullFreedSlot` case reds it); the fill's read block answering an entry for a row whose mail read fails (the fill
case reds it). On the unarmed read, `capsMeasured` with `armed` false hands no freed slot, so
`capRefusalOf(reading, false)` and `capRefusalOf(reading, true)` answer the same there, the expression of
`dispatch.ts#sendBackCapCheck`'s `today`, and the PR records that equivalence for the unarmed read only. On the armed
read the two differ, and the lane passing `false` is spec §3.6's counted known limit, not an equivalence.

### Task U1-8: the negatives' guards and the mutations

**Files:** Test create `server/test/stall-unattended-census.test.ts`.

- [ ] **Step 1:** An import census on `unattendedLane.ts` and `unattended.ts`, module-level, read through the scan
  parser's import list. Neither imports a dispatch module (`coord/dispatch.ts`, `coord/dispatchDecide.ts`), exec, tmux,
  `sendPrompt`, plan-write or call-record-write module (`coord/coordCallsStore.ts`), nor a scheduler. Neither file's
  source calls `setTimeout` or `setInterval`. The list counts type-only edges too (`ImportEdge.typeOnly` is not
  filtered out), so neither file may name a type declared in a forbidden module. The designed lane passes it: the cap
  arrives as the lane's own `UnattendedCap`, built in the wiring file (U1-7), and the blocks through the `CoordStore`
  delegate, so the census is never loosened to fit. The wiring file is not in the census: it is the stall pass's side
  of the seam.
- [ ] **Step 1b:** One source census for the one-reader rules (review round 3's A7), in the same file: a table
  `READY_COUNT_CONSUMERS` of `{ file, symbol }`, each read through `server/test/scan/symbols.ts#sourceOfSymbol`. Each
  consumer's source names `openUnsuspendedCountOf` (or `standsReady`) and `stepWordsAt`, and none names `stepWord`
  outside those calls, so no consumer reads a stored word itself. A second table, `MOVE_CONSUMERS`, holds each
  consumer of moves, whose source names `firstMoveSince` and `startScopeOf` (the stored scope, M2) and never
  `moveScopeOf`, so no consumer rebuilds a scope. A third, `SCOPE_WRITERS`, holds the scope writers, three once A1
  lands (the mint's and the compaction end's, M2; the turn start's, A1): the scan checks that each listed writer's
  source names `moveScope.ts#moveScopeOf` and `noteStartScope`, and that no listed consumer's source names either.
  A fourth list, `START_KEY_USERS`, holds every function that turns a start into the scope key: the two writers'
  (`startScopesOf`, `turnStartsOf`) and the readers' (`wakeFactsOf`, `leadMoveOf`, `resumptionRowsOf`, `turnEndsOf`);
  each listed source names `moveScope.ts#startKeyOf` (M2-3), so none builds the pair itself. `fillFirstMoves` reads
  the pair off its own resumption row, which `resumptionRowsOf` wrote through `startKeyOf`, and builds none. A row names the nearest keyed function (`sourceOfSymbol` keys named
  functions only, so an anonymous route handler or a deps-literal property gets a named helper of its own), and a
  consumer names only the readers it calls: a row sits in a table only for the readers its function calls. U1 lands
  the four lists with the rows that exist in its tree (none yet; the census asserts each row's symbol resolves, so a
  row is never a dead name), and each later wave adds its own rows in the same commit as its consumer:
  - M2: `continuity/generationsLane.ts#wakeFactsOf` (the wake's facts) in `READY_COUNT_CONSUMERS` and
    `MOVE_CONSUMERS`, and `continuity/generationsLane.ts#startScopesOf` (the mint's and a compaction end's scope rows)
    in `SCOPE_WRITERS`, both in `START_KEY_USERS`. The `readyListOf` binding in `watch.ts` answers the ready list only
    and names no store reader, so it has no row;
  - R1: `coord/routes.ts#inboxReadyStepsOf`, the helper R1 adds for the inbox's count (the route's handler is an
    anonymous arrow), in `READY_COUNT_CONSUMERS`, and `continuity/cardFacts.ts#leadMoveOf` (M1-2's lead-rule helper,
    which R1 scopes) in `MOVE_CONSUMERS` and `START_KEY_USERS`;
  - C2: `continuity/generationsLane.ts#softInputsOf` in `READY_COUNT_CONSUMERS`;
  - A1: `continuity/generationsLane.ts#resumptionRowsOf` (the mint's and a compaction end's counted rows) in
    `READY_COUNT_CONSUMERS` only, since it reads the stored scope by key and calls no move reader;
    `coord/unattended.ts#turnEndCounts`, which takes its readers injected (`stepWordsAt`, `firstMoveSince`,
    `startScopeOf` and `turnScopeFallbackOf` as parameters, so its source names them and it stays L1), in both
    `READY_COUNT_CONSUMERS` and `MOVE_CONSUMERS`; `coord/unattendedLane.ts#fillFirstMoves` in `MOVE_CONSUMERS`;
    `coord/unattendedLane.ts#turnStartsOf` (the turn scope rows) in `SCOPE_WRITERS`; and `resumptionRowsOf`,
    `turnStartsOf` and `coord/unattendedLane.ts#turnEndsOf` in `START_KEY_USERS`. `turnEndsOf` writes no scope row,
    so it has no `SCOPE_WRITERS` row.
  Each wave's mutants include "inline `stepWord === null` in this consumer", which this census reds.
- [ ] **Step 2:** A behavioural case: with `stall-watch-disabled` standing, a sweep writes no programme row and no line,
  and no count rises.
- [ ] **Step 3:** Run the mutants, one at a time, by the global "How a mutant runs" practice (never `mutation-run.py`,
  which mutates Python only), over `unattended.ts`, `unattendedLane.ts`, `unattendedStore.ts`, `unattendedWiring.ts`,
  the four readers of U1-3 (`liveProgrammeBlocksOf`, `activeBoundProgrammesOf`, `stallSelfNoticeAt`, `runTipSeenAt`),
  `laneRecordCount`, `laneArmAnswer.ts`, `shared/lane-arm.ts`, the fill and the vocabulary rows. Required kills:
  - **the census guards:** a forbidden import (a dispatch module) added to `unattendedLane.ts` reds Step 1; a
    `setTimeout` call added reds Step 1;
  - **holds:** each programme-wide hold removed, the programme state rows included;
  - **suspensions:** each of the nine removed: busy, dialog, queued mail, coordinator unmeasured, moving, cap-full,
    limit, renewing, block; and each moved to the other side in L0's table (a coordinator-side word on the step side
    reds the count cases whose coordinator reads `busy`, `coordinator-unmeasured` or `limit`; a step-side word on the
    coordinator side reds the `moving` and `cap-full` count cases);
  - **the moving suspension:** made to end the episode `held:moving` again (C20 and C21 red); made to add to
    `blockSuspendedMs` (the ceiling case reds);
  - **the grace:** a deferring suspension given it, and a blocking one losing it; the grace counted from the pass's
    `now` or the block's `expiresAt` instead of `lastBlockedAt` (C9 reds); `lastBlockedAt` never written (C9 reds);
  - **the ceiling:** removed, and moved off 24 hours;
  - **§4.1's ends:** the not-ready ending dropped (C25), applied on an `unmeasured` reading, and the gap ending dropped
    (C26);
  - **moving terms:** a run read as moving by its state word, by a reply, by a re-advance and by the r1 floor, each a
    mutant of its own; an in-place run read as `still` instead of unmeasured (C24);
  - **the turn in progress:** the fact dropped (C27 reds); `UNATTENDED_TURN_CEILING_MS` dropped, so any old `working`
    marker reads moving (C28 reds); the constant moved off 2 hours, up and down (U1-4's boundary cases red both, and
    C28 reds any raise past 2 hours 10 minutes, because A's turn then reads in progress and B's r1 misses +30); the
    live-word half dropped,
    so a `working` marker alone is moving (C29 reds); the live word read before the marker, so a dead worker's run
    reads unmeasured (C29a reds); the live word read before the ceiling, so a crashed worker's run reads unmeasured
    (C29b and U1-4's past-ceiling `no-pane` row red); a `working` view with `turnAt` null read as moving, and
    `unknown` mapped to busy (U1-4's turn table reds both); the raw `waiting` word read only through `turnWordOf`, so
    it reads unmeasured (U1-4's `waiting` row reds); `longTurn` never carried from `RunFacts` to `Readiness` (U1-4's
    `readinessOf` case and C28 red); `rungsInLongTurn` never incremented (C28 reds); `longTurn`, `viaCeiling` or
    `contextAtR1` carried per digest instead of per `DueRung` (C19's variant and U1-5's two-`DueRung` case red);
  - **the cap fact:** a decider that folds cap `unmeasured` into `room` (U1-4's cap case reds); a throwing read
    answered `room`, the armed reading taken under the cap, and `freedSlot` dropped (U1-7's wiring cases red); the
    unarmed count read while the `cap-counts-working` row is Live (the armed `waiting` case's `freedSlot: true` and
    U1-7's wiring-level `capFullFreedSlot` case red); the lane or wiring calling `admitFreedSlot` (U1-7's spy reds);
    `freedSlot` never passed to the store (U1-7's wiring-level `capFullFreedSlot` case reds); `capFullFreedSlot` never
    incremented (U1-5's store case reds);
  - **scope:** a `wait:`, an item and a run-scoped block each read as programme-wide;
  - **a programme block made to end the episode;**
  - **never-counts events:** each made to end or restart an episode: handover note, ack, renewal ask, thread note,
    timer, same-session rebind, another run's event;
  - **phases:** the carried-out check dropped; the empty-phase skip dropped; a carried-only phase counted as empty;
  - **eligibility:** each filter dropped, failed retry included;
  - **rungs:** the rung mark's compare-and-set dropped; the 30-minute threshold moved; the notice clearance dropped;
  - **the digest:** its order reversed, its count off by one, and a covered episode left unmarked;
  - **unmeasured:** folded to "not ready", and the count-only pass made to open or end an episode;
  - **the switch:** the row read as Live under doubt; the row's gate words dropped (U1-2's gate case reds); the lane
    recording a rung `live` while the row is gated (C31 reds); `laneRecordCount` handing the Flows count to the new
    row; a lane with no reader answered 0; the floor counting marks, not digests; `spanShort` ignored by the refusal;
    the refusal's `detail` dropped by `sendLaneArmRefusal` (U1-6's route-level case reds);
  - **the seam:** the fill removed (C22); the runs map keyed by session (C23); the subjects' open-episode half dropped
    (C3a to C3e);
  - **placement:** the lane's call moved before the `stall-watch-disabled` return; a count-only call removed from
    either candidate return; the gap rule dropped.
  The mutants U1-2, U1-3, U1-4, U1-5, U1-6 and U1-7 name are run here too. List every mutant and its result in the PR body. A
  survivor gets a test or a recorded equivalence argument.
- [ ] **Step 4:** Commit `test(stall): the unattended lane's negatives and mutants`.

## Wave U2: layer 1's references

**Builds:** spec §5.1, §5.2 and Table 7's reference rows, plus, with Q3 answered C (the recommendation), Table 6b's
two clause rewordings, byte for byte neutral.
**Depends on:** Q3 (order 1, beside M1; it shares no file with M1).
**Files:** `ccd/coordinator-skill/SKILL.md` (with C or B), `ccd/coordinator-skill/references/turn-close.md` (new),
`references/decision-procedure.md`, `references/wave-steps.md`, `references/resume.md`,
`references/routing-matrix.md` and its second home `docs/superpowers/specs/2026-09-14-effort-model-routing-design.md`
(the coordinator row only, with C or B), `ccd/install-coordinator-skill.sh` (`REQUIRED_REFS`),
`server/test/coordinator-skill.test.ts` (with C or B) and the new `server/test/coordinator-turn-close.test.ts`.
- **With answer C** this wave rewrites clause 7 to "This session never polls. It ends a turn once no ready step waits
  on it; mail wakes it." (review round 2's A4: "waits on it", so a step handed to the operator, or held by its own
  children, lets the turn end when the contract is read alone after a compaction) and clause 19's part "it dispatches, ends its turn, and wakes on mail" to "it dispatches each
  ready step and wakes on mail", +0 bytes each (measured on `main` 911164e871: 87 and 47 bytes before and after).
  These move: the two literals in `coordinator-skill.test.ts#CONTRACT` (clauses 7 and 19), and the third clause-19
  pin, `expect(CLAUSE_19).toContain('never holds its turn open on anything that waits for its own children: it
  dispatches, ends its turn, and wakes on mail')`, which becomes the new part. The reference sentence
  `references/routing-matrix.md`'s coordinator row, "the coordinator dispatches, ends its turn and wakes on mail",
  becomes "the coordinator dispatches each ready step and wakes on mail" (no test quotes the sentence, measured). The
  same edit goes, in the same commit, into that row's second home: the coordinator row of
  `docs/superpowers/specs/2026-09-14-effort-model-routing-design.md` (its line 104 at `main` 911164e871, byte for byte
  the matrix's line 37, measured with `diff`). `routing-references.test.ts` requires every matrix row whole in that
  spec ("one table, two homes"), so it stays green with no edit only because both homes change together. A historical
  plan's quotation of clause 19 (`plans/2026-11-10-linear-hierarchy/w6-skills.md`) is a snapshot and is not edited.
  `skill-size-ratchet.test.ts`, `skill-size-caps.json` and `CONTRACT_BUDGET_BYTES` are not edited: SKILL.md stays
  25,825 bytes and the contract still ends at byte offset 16,945.
- **With answer B (the fallback only)**, the same clauses take the +47-byte wording of revision 2. Then this wave also
  raises `CONTRACT_BUDGET_BYTES` from 16,950 to 16,992 (42 bytes: the contract ends at 16,945, plus 47) and SKILL.md's
  file cap by 47 bytes. It adds a hand-kept `REWORDED_CLAUSES` list (clause 7 +30, clause 19 +17) that
  `clauseAllowance` adds, which widens R4 and R5 as well as R6, by the operator's ruling. The next pull request empties
  that list, because once the merge base holds the new text the measured growth is 0 and every entry reds. The same
  third pin and routing-matrix sentence move.
- **With answer A** it edits no pinned text.
The reference text follows revision 2's Figure 3: only the operator's stop skips the check, and the handover note is
written after it.

### Task U2-1: pins first

**Files:** Test create `server/test/coordinator-turn-close.test.ts`.

- [ ] **Step 1:** Failing pins:
  - `references/turn-close.md` exists and carries the check's five steps, the six outcomes of spec Table 6 with their
    evidence, the operator's-stop sentence and the handover-after-the-check sentence (spec Figure 3, revision 2), the
    no-current-phase step and the next-work-is-a-ticket rule (spec §12.1), and how to answer an `unattended:` mail;
  - with Q3 answered C: clauses 7 and 19 read Table 6b's option C wording, the third clause-19 pin reads the new part,
    and the routing matrix's coordinator row reads "the coordinator dispatches each ready step and wakes on mail" and
    no longer "dispatches, ends its turn and wakes on mail" (with answer B: the same, the budget at 16,992 and
    `REWORDED_CLAUSES` naming clauses 7 and 19 with their measured growth);
  - the appended sections of `decision-procedure.md`, `wave-steps.md` and `resume.md` point at it;
  - the installer ships the new file: `ccd/install-coordinator-skill.sh`'s hand-kept `REQUIRED_REFS` gains
    `turn-close.md`, which `wrapper-roster-fixture.test.ts`'s I8 case reads against `references/` in both directions,
    so the new file alone reds I8 until the entry lands (`coordinator-skill.test.ts`'s `REFERENCE_NAMES` is read from
    the directory and needs no edit);
  - with answer C or B, the 2026-09-14 routing spec's coordinator row reads the matrix's new row byte for byte.
- [ ] **Step 2:** Red. **Step 3:** Write the text: spec §5, in the skill's voice.
- [ ] **Step 4:** Green, and these stay unchanged:
  - `coordinator-skill.test.ts`, `coordinator-skill-autonomy.test.ts`, `skill-size-ratchet.test.ts`,
    `routing-references.test.ts` and `wrapper-roster-fixture.test.ts` green;
  - no pinned line changed but, with answer C or B, the two clause literals and the third clause-19 pin;
  - SKILL.md's size the same (25,825 bytes) with answer C, or 47 bytes larger and inside the raised caps with answer B.
- [ ] **Step 5:** Commit `docs(coordinator): the turn-close check, and clauses 7 and 19 reworded in the same bytes`.

**Pins that move:** the reference census suites read the new file and gain nothing by count. With answer A no pinned
line moves. With answer C the two clause literals and the third clause-19 pin move, and nothing is raised. With answer
B the same three move, and the two caps and the new list move by the operator's decision.
**Mutants** (by the global practice): each new pin, by deleting the sentence it pins and seeing it red; clause 7's old
wording put back reds its literal; clause 19's old part put back reds the third pin; the routing matrix's old sentence
put back reds the new reference pin; the routing spec's row left unedited reds `routing-references.test.ts`; the
`REQUIRED_REFS` entry removed reds I8; with answer C, one byte added to either clause reds the ratchet's R5 (the file
grew with no appended clause); with answer B, a `REWORDED_CLAUSES` figure off by one byte reds the ratchet, and a third
clause grown without an entry reds R5.

## Wave M2 (absorbs U3): the renewal acts carry momentum

**Builds:** spec §10.2's reworded ask, §10.3's continuing first prompt, §10.4's two wakes, §11.4's compact text,
Table 7's two code rows (spec §5.3), and §13's start scope record (`coord_start_scopes`), written at the mint and at a
compaction end, which M2's wake, R1's lead rule and A1 read (review round 4's F1). The revive kickoff (`programResumeKickoff`) is not changed: it is pinned byte for
byte by `resume-reclaim-l0.test.ts` and `coord-kickoff.test.ts`, and `references/resume.md` §4 calls its last two
sentences "the load-bearing half".
**Depends on:** #4799 merged (it holds `renewalFeed.ts`, `renewalActs.ts` and the renewal tests), M1 (the card's next
steps the prompt and the wake point at), U1 (`readyStepsOf`, `activeBoundProgrammesOf` and `stepWordsAt`, which the
wake reads) and U2.

### Task M2-0: the momentum release gate, red by behaviour

**Files:** Test create `server/test/continuity-renewal-momentum.test.ts`.

- [ ] **Step 1:** Drive the renewal lane's public pass with a fixture store, a fake host and a fake clock only. A
  coordinator with a ready ticket in its current phase and one live note renews soft. Assert: the typed ask is the
  coordinator's body; the fresh conversation's typed first prompt is `coordinator-renewal-first-prompt`; once the
  probes pass and the session reads idle with no queued delivery, one `renewal-continue-nudge` is typed and a second
  pass types none. A variant fails the walk after the ask (`host-failed` before the first half): a proven `back()`
  types one nudge, and an unproven one (`degrade()`) types none. A late proof (`degraded` to `active`) types one.
  Variants that type none: an empty next-steps block, only ready steps with a step-side word and no carried act, a queued
  delivery, an open ask, the coordinator-paused marker, the idle nudge's kill switch (written through
  `shared/switches.ts#IDLE_NUDGE_DISABLED_MARKER`, `idle-compact-nudge-disabled`, never a literal), a ready-step move
  already made in the probe turn (a dispatch of a run holding the ticket), and a restart of the lane after the wake
  (the durable notice). Variants that still type one: a `wait:` mail, a call record, an item and a follow-up filed
  for a parked run (a `ref-added` on another ticket) in the probe turn (none is a move, spec §2), and a programme whose
  block holds no ready step and whose `unsequenced` count is above 0 (the phase wake, once a generation, keyed
  `wake:<genId>:phase`), once with no phases, once with every phase finished and a candidate left, and once with no
  current phase and its only unsequenced candidate outside any active epic (`unsequencedActiveEpic` 0). In the main case (pass-driven: the lane's
  pass runs in the fixture) the coordinator's live word reads `renewing` while the probes run and a pass during the
  probe turn reads `busy`, with the ready ticket's step-side word null, so a wake that took a coordinator-side word
  for one of its holds types nothing and the gate reds; the wake defers only through its own live holds (spec §10.4).
  The ready programme has no open run, so a wake that took its programmes from the open-run claims instead of
  `activeBoundProgrammesOf` types nothing and the gate reds too. Two scope variants type none, each because the
  stored scope finds the move (review round 4's F1): a phase declared in the probe turn after a mint with no current
  phase and a candidate left, and a step that stood in the ready list at the mint with no episode (another run of the
  programme was moving), dispatched in the probe turn.
- [ ] **Step 2:** Red on `main` by behaviour (nothing of it is typed). **Step 4:** Green at the end of M2-3.

### Task M2-1: the coordinator's handover ask

**Files:** `server/src/continuity/renewalFeed.ts#RENEWAL_MAIL_OF_ROLE`: the coordinator's `handover` gets its own
constant (spec §10.2's words); `RENEWAL_HANDOVER_BODY` and `OVERLORD_HANDOVER_BODY` are unchanged.

- [ ] **Step 1:** Failing test: the mailed body for a coordinator's `ask-handover` names the turn-close check and
  `resume`; every other role's body is byte for byte `main`'s.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, and `continuity-renewal-acts.test.ts`'s coordinator
  ask assertions move with the row. **Step 5:** Commit `feat(continuity): a coordinator's handover ask names the check`.
**Mutants:** the coordinator row pointed back at the shared body; the shared body edited instead.

### Task M2-2 (was U3-1): the renewal first prompt and the compact text

**Files:**
- `shared/injected-prompts.mjs`: a new `exact` row, `coordinator-renewal-first-prompt`. The shared
  `renewal-first-prompt` row is unchanged.
- `shared/injected-prompts.d.mts`: the new key appended to the hand-written `INJECTED_PROMPT_KEYS` tuple. Without it,
  `Extract<InjectedPromptKey, …>` in `sessionHost.ts#RenewalPrompt` is `never` for the new key.
- `server/src/continuity/sessionHost.ts`: `RenewalPrompt` widened to the new key.
- `server/src/continuity/renewalWiring.ts`: `send` types the new row's text for that key.
- `server/src/continuity/renewalFeed.ts#FIRST_PROMPT_OF_ROLE`: the coordinator entry points at the new row.
- `server/src/continuity/renewalActs.ts`: the shared `case 'first-prompt': case 'renudge-card'` is split, so
  `renudge-card` keeps `renewal-first-prompt` for every role (spec §10.3).
- `shared/fleetRoles.ts`: the clause is appended inside the coordinator's own argument,
  `compactText('coordinator', `${COORDINATOR_KEEPS}, and every mail you have not answered, …`)`, written as a thing to
  keep, inside its 600-character cap. Never in the constant `COORDINATOR_KEEPS`: it is also the Overlord's keep-list
  (`compactText('overlord', …)` builds from it), whose projected text is 568 of 600 characters on `main`, so the
  clause there (77 characters) would make it 645, which the hook's one-line check refuses. The Overlord's
  projected text stays unchanged, under 600 characters; `sim/compactionSets.ts`'s "total: every role answers a text,
  one line of printable ASCII, at most 600 characters" case holds it, and stays green unmoved.
- `ccd/lib/launch-profiles.json`: its projection, the coordinator's `compactText` entry.

- [ ] **Step 1:** Failing tests:
  - Drive `renewalWiring`'s `send` with a fake tmux. For the coordinator's key the typed text is the new row's text
    (spec §10.3: card, probes, then the card's next steps in the same turn, and the turn-close check before it ends).
    For a worker's key the typed text is the shared row's, unchanged. The test reads the typed text, never the table.
  - The coordinator's compact text keeps "the act you were about to take and every ready step, and take that act
    next" (spec §11.4), stays at most 600 characters (573 measured), and has no quote character; the Overlord's compact
    text is byte for byte what it is on `main`.
- [ ] **Step 2:** Red. **Step 3:** Implement.
- [ ] **Step 4:** Green, with these pins in the same commit, each **moved** with its row (none re-keyed):
  - `single-definition/injected-prompts.test.ts` and `injected-prompts-characterization.test.ts`: one row each;
  - `continuity-ccd-session-host.test.ts`: one case for the new key;
  - `continuity-renewal-acts.test.ts`: its assertions that the coordinator's first prompt is `renewal-first-prompt`
    (about ten lines) read the new key for the coordinator; the other roles' assertions are unchanged;
  - `sim/firstPromptSets.ts`: its expected key by role gains the coordinator's (today
    `role === 'overlord' ? 'overlord-first-prompt' : 'renewal-first-prompt'`), and its mutants with it;
  - `sim/vocabularySets.ts`: its exact key list gains `coordinator-renewal-first-prompt`;
  - `launch-profiles-file.test.ts`: the projection's `compactText` for the coordinator;
  - `lane-draft-never-blocks.test.ts`: its `CALL_SITES` list classifies every `sendPrompt(` call in `server/src` and
    asserts the count exactly (`found.length` equals `CALL_SITES.length`, 8 on `main`). `renewalWiring.ts` types each
    `RenewalPrompt` row with its own call, so the new row adds a third call there: the list gains one
    `{ file: 'continuity/renewalWiring.ts', fn: 'renewalHostOf', policy: 'stash' }` row for
    `coordinator-renewal-first-prompt`, and the count becomes 9.
  Not moved: `resume-reclaim-l0.test.ts`, `coord-kickoff.test.ts` and `references/resume.md` §4, because the revive
  kickoff does not change.
- [ ] **Step 5:** Commit `feat(continuity): a resumed coordinator owes the turn-close check`.

**Mutants** (by the global practice):
- the sentence removed from the new row, and from the compact text: each reds its pin;
- the clause moved into `COORDINATOR_KEEPS`: the Overlord's byte-for-byte case reds, and `sim/compactionSets.ts`'s
  600-character case with it;
- `send` typing the shared row for the coordinator reds the typed-text case;
- the sentence added to a worker's prompt reds the worker case;
- the new key dropped from `INJECTED_PROMPT_KEYS` reds the typecheck (`ccrc test -- npx tsc --noEmit`), recorded as
  the kill.

### Task M2-3: the wakes: after the probes, a late proof, a failed walk and ccd's compaction

**Files:**
- `server/src/continuity/generationMachine.ts`: `GenAction` gains `wake-if-work`, on `probing` to `active` (passed),
  on `degraded` to `active` (`late-proof`), and in `back()` of a proven generation. `degrade()` and every other edge
  are unchanged.
- `server/src/continuity/renewalFeed.ts`: a pure `wakeOwed(facts)` (L1) answering `wake` or a hold word, beside
  `actsOfStep`, where `wake-if-work` maps to an act `wake`.
- `server/src/continuity/generationsLane.ts` (L4): `wakeFactsOf`, a named function, gathers `wakeOwed`'s facts: the generation's liveness,
  `renewalDrain.ts#drainVerdict` for idle, the idle nudge's holds through `idlenudge.ts`'s own reader (an open ask, a
  dialog, a turn open, a background task, and for the compaction wake `operator-typed`) and its kill switch, the
  marker `shared/switches.ts#IDLE_NUDGE_DISABLED_MARKER` names (`idle-compact-nudge-disabled`), a queued delivery to
  the session, `readyStepsOf`'s `held` word and `hasCurrentPhase` with `unsequenced` (the phase wake fires
  on no ready step with `unsequenced` above 0, never on "no phases" and never on `unsequencedActiveEpic`), the first ready-step move since the start
  (`firstMoveSince({ session, program, from: startAt, until: null, scope })`, M1-3's reader, with `scope` the one
  stored for this start, `coord.startScopeOf(session, program, startKind, startAt)` with the pair from
  `startKeyOf({ by: 'mint', outcome, startReportedAt })` of the live generation, never rebuilt from the current
  ready list (review round 4's F1): a run opened holding a scoped ticket or its dispatch, a plan act on a scoped
  ticket from the plan act record, a phase declared when the stored scope reads no current phase; never mail, another
  call, an item or an act on another ticket; a start with no stored scope counts no move), whether the block holds
  `resume`, a thread or a ready step that stands ready (`unattended.ts#openUnsuspendedCountOf` over
  `stepWordsAt(programs, now)`), and the durable notices keyed `wake:<genId>:<edge>` and `wake:<genId>:phase`
  (`coord.hasNotice`). It reads no coordinator-side word: the wake defers only through the live holds above (spec
  §10.4, review round 4's A7). It also plans the compaction wake (spec §11.4): a new `manual` end in the compaction
  journal (`compactions.ts`) of a coordinator's live generation, keyed `wake:compact:<the line's time>`, with the move
  read since that end with the scope stored for it, and the `operator-typed` hold read for it as Step 0 found.
- `server/src/coord/moveScope.ts` (L1, M1-3's file), the scope key, named once (spec §13, review round 5's A1):
  `startKeyOf(source)` answers `{ startKind, at }` from what a writer or reader has. `source` is
  `{ by: 'mint', outcome, startReportedAt }` (the mint's `MintInput`, or the live generation row's `outcome` and
  `startReportedAt`), `{ by: 'compaction', lineAt }` or `{ by: 'turn', turnAt }`. `at` is the start's time as its
  writer reads it: the generation's start (`startReportedAt`), the journal line's time, or the marker's `turnAt`. The
  start kind is `compaction` or `turn`, or for a mint from the outcome of the generation the start ends: `renewed`
  `renewal`, `swapped` `swap`, `crashed` `restart`, `woken` and `woken-elsewhere` `wake`, `cleared` `clear`, and any
  other word (`unmeasured`, `retired`) `unmeasured`, a word R1 reports apart. Every writer (`startScopesOf`, A1's
  `turnStartsOf`) and every reader (`wakeFactsOf`, R1's `leadMoveOf`, A1's `resumptionRowsOf` and `turnEndsOf`) calls
  it and never builds the pair; `START_KEY_USERS` holds them (U1-8 Step 1b). About 12 lines, with a table case per
  outcome word.
- `server/src/continuity/generationsLane.ts` (L4), the start scope record's writes (spec §13, review round 4's F1):
  `startScopesOf`, a named function, builds each row with `moveScope.ts#moveScopeOf`, keys it with `startKeyOf`, and
  writes it through `coord.noteStartScope`:
  - **at the mint**, at `coord.mintGeneration`'s two call sites (the batch mint and a first mint), only when the
    answer is ok, for a coordinator, once per bound programme (`activeBoundProgrammesOf` filtered to the session): the
    union of the ready list at the mint (`readyListOf(session, program, at)`) and the episodes open at the mint
    (`coord.stepWordsAt([program], at)`, every step-side word), `noCurrentPhase` from the same ready-list reading
    (`hasCurrentPhase` false with `unsequenced` above 0), `scopeReadAt = at`;
  - **at a compaction end**, when the pass first reads a journal line of a coordinator's generation (the pass's own
    `GenReadings.compactions`; new means later than the session's newest compaction row in the record, or with none
    the generation's start, so the record is the cursor): the episodes open at the line's time from the history
    (`stepWordsAt([program], lineAt)`) and the ready list as read at this pass, `scopeReadAt` the pass's time, so the
    row names the gap between the line and the read (spec §13's approximation, compaction and turn rows only).
    Every manual and automatic end gets a row, whatever the stall watch reads, so the cursor never skips a line;
  - a ready list that reads unmeasured writes the episode half with `readyRead` naming its word.
- `server/src/coord/schema.ts`: the next free migration entry (one slot, after U1's): `coord_start_scopes`
  (`session`, `program`, `startKind` (`startKeyOf`'s words: renewal, swap, restart, wake, clear, unmeasured,
  compaction, turn), `at`, `tickets` (JSON),
  `noCurrentPhase`, `readyRead` nullable, `scopeReadAt`), unique on (`session`, `program`, `startKind`, `at`), with an
  index on (`session`, `program`, `at`). About 12 lines, under its 40.
- `server/src/coord/unattendedStore.ts` (U1-5's file, its one writer module): `noteStartScope(row)`, idempotent on the
  key, and the reader `startScopeOf(session, program, startKind, at)` answering the stored scope or none, plus
  `newestCompactionScopeAt(session)` for the cursor. `server/src/coord/store.ts`: three one-line delegates, inside its
  40-line budget.
- `server/src/watch.ts`: the generations pass's deps literal (the first argument of `generationsPass({ coord, clock,
  … })`, not `gatherGenerationReadings`' readings, where `compactions` is bound) binds the new optional field, about
  3 lines.
- `server/src/continuity/generationsLane.ts`'s `GenerationsCoord` (a `Pick` of `CoordStore`) gains
  `activeBoundProgrammesOf`, `stepWordsAt`, `firstMoveSince`, `noteStartScope`, `startScopeOf` and
  `newestCompactionScopeAt`, the members the wake's gather and the scope writes call through `coord`.
- `server/src/coord/ports.ts`: `WatcherCoordMember` holds the first three from U1-7 and gains the three scope members;
  M2 adds any other member `GenerationsCoord`'s widening needs that it lacks (the watcher's `coord` is passed as
  `GenerationsCoord`), and the build checks the list rather than assuming it.
- `server/test/stall-unattended-census.test.ts`: its rows for `wakeFactsOf` and `startScopesOf` (U1-8 Step 1b),
  appended in this commit.
- The pins of a new table: `coord-db.test.ts`'s schema version, the newest-first migration undo chains (the four files
  U1-5 lists), `migration-slots.test.ts`'s `NEWEST_SLOTS`, and `single-definition/writers-map.test.ts`'s table and its
  writer `noteStartScope`, each moved, none re-keyed.

**Where it gets its arguments** (review round 2's F10). `GenerationsDeps` (`generationsLane.ts`) carries `coord`,
`clock`, `entropy`, `proc`, `log`, `observe`, `decide`, `gate`, `retried`, `emptyTries`, `latch` and `holdsSettled`
today: no plan store, no work map and no run verdicts. So M2-3 adds one optional field, `readyListOf?: (session:
string, program: string, now: number) => ReadyListAnswer`, answering the ready list only (`readyStepsOf`'s answer:
the steps, `held`, `hasCurrentPhase` and `unsequencedActiveEpic`, or unmeasured), the one reading the lane cannot get
through its store. `watch.ts` binds it in the generations pass's deps literal (`generationsPass`'s first argument),
with a closure over U1-7's `unattendedWiring.ts#readyListFor` (the work map's facts through U0's `workMapFactsOf`,
with the watcher's `runVerdicts`). One route per reader (review round 4's A9): every store reader (`stepWordsAt`,
`firstMoveSince`, `activeBoundProgrammesOf`, `startScopeOf`, and the writer `noteStartScope`) is called through
`coord` (`GenerationsCoord`), never through the field. The bound programmes come from U1-3's
`activeBoundProgrammesOf` (the active programmes with a bound coordinator, read through `coord`), filtered to this
session. The lane file's own `coordinatorProgrammes` is a different question and is not reused: it answers the
programmes where the session holds an open run's claim, which is empty for an active programme with ready tickets and
no open run, the very case the wake exists for (review round 3's F2). M2 edits neither `unattendedWiring.ts` nor the
lane. An absent field reads as no work, so an older wiring wakes nobody, and its scope rows carry only the episode
half with `readyRead: 'no-ready-list'`. Growth: `watch.ts` is in `GROWTH_FILES` (40 net code lines a PR) and gains
about 3; `store.ts` and `schema.ts` are listed too and gain about 3 and 12; `generationsLane.ts` is not listed and
gains the field, its gather, the scope writes and the compaction wake's plan.
- `server/src/continuity/renewalActs.ts`: the `wake` act types only: `deps.host.deliver(id, 'renewal-continue-nudge')`,
  with the renewal sends' options (`holdIfAutoContinueArmed`, `refuseIfTurnRunning`), and records the notice.
- `shared/injected-prompts.mjs` and `.d.mts`: the new `exact` row `renewal-continue-nudge` (spec §10.4's words).
- `server/src/continuity/sessionHost.ts` and `renewalWiring.ts`: `RenewalPrompt` widened, and `send`'s new call.

- [ ] **Step 0: measure first** (review round 2's A3). The `operator-typed` hold has never run on a `manual`
  compaction (`idlenudge.ts#isIdleCompaction` rejects `manual` before any hold is read). Before this task relies on
  it, read one real transcript tail of a ccd `/compact` on the fleet box (a read of a transcript file only, never a
  session's pane or registry), from the compaction boundary to the next entry, and record in the PR body where ccd's
  own `/compact` echo sits: before the boundary, after it as a user entry, or not at all. If it sits before the
  boundary or is no user entry, the hold is used as it is. If it sits after, the compaction wake's facts set aside
  exactly one user entry, the echo of the `/compact` ccd typed at the journal line's time, and read `operator-typed`
  from the entries after it, and a test pins that one echo is set aside and a second user entry still holds. Spec
  §11.4 and D23 carry both answers. No wave relies on the hold for a `manual` end before this step is recorded.
- [ ] **Step 1:** Failing tests, in `server/test/continuity-renewal-wake.test.ts` (new) and M2-0's gate: the machine's
  three edges carry `wake-if-work` and no other edge does (`generationMachine`'s exhaustive table, which moves with the
  action); `wakeOwed`'s table, one case per condition of spec §10.4, the phase wake and its once-a-generation key
  included; a `wait:` mail, a call record, an item and an act on an unscoped ticket never count as the move; a ready
  step whose coordinator reads a coordinator-side word (`renewing`, `busy`, `coordinator-unmeasured`, `limit`; each
  pass-driven, the lane's pass reading the word live) still counts as ready; a programme with no open run still wakes
  (its programmes are `activeBoundProgrammesOf`'s); the start scope record (review round 4's F1): a mint writes one
  row per bound programme, only for an ok answer, holding the union of the ready list and the episodes (a step in the
  ready list with no episode is in it, and an episode's step that the ready list no longer names is in it); a
  compaction line read late writes its row with `scopeReadAt` the pass's time, once (a second pass writes none); the
  wake reads that stored row, so (a) after a mint with no current phase and a candidate left, a phase declared in the
  probe turn counts as the move, though the current reading now has a phase, and (b) a step that stood ready at the
  mint with no episode and was dispatched since counts as the move, though it has left the ready list; a start with
  no stored row counts no move; `startKeyOf`'s table (review round 5's A1), one case per outcome word and one each
  for `compaction` and `turn`, and a pass-driven case where the writer and the reader meet: a renewal mint writes
  its scope row, the next pass's wake reads it by the pair `startKeyOf` derives from the live generation and counts a
  scoped dispatch as the move (a writer keyed on `now` instead of `startReportedAt` reds it); a move by the same
  session after its next start never cancels this generation's wake (the
  `until` bound); the phase wake fires on a plan whose phases are all finished with a candidate left, on a plan with no current
  phase whose only unsequenced candidate sits outside any active epic (`unsequencedActiveEpic` 0, `unsequenced` 1), and
  on a plan with a current phase, no ready step and an unsequenced candidate, and not on one with no candidate; the act types once, and types nothing on a second pass or after a restart (the notice); the
  compaction wake once per journal line, and none after a user entry (`operator-typed`), with ccd's own echo handled as
  Step 0 found; an absent `readyListOf` field types nothing.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, with the pins that move with the row:
  `single-definition/injected-prompts.test.ts`, `injected-prompts-characterization.test.ts`, `sim/vocabularySets.ts`,
  `sim/renewalActSets.ts` (the new act) and `lane-draft-never-blocks.test.ts`'s `CALL_SITES` (9 to 10). **Step 5:**
  Commit `feat(continuity): a proven or returned generation with work is woken`.
**Mutants:** each condition of `wakeOwed` dropped in turn (idle, the idle nudge's holds, the kill switch, the queued
delivery, `held`, the move made, the block's content, the notice, the phase key, `operator-typed`); the move reader
widened to count a `wait:` mail or an unscoped act (the follow-up variant reds); the live coordinator-side word added
to the wake's holds (M2-0's main case, pass-driven, reds); the programmes taken from `coordinatorProgrammes` (M2-0's
main case reds); `stepWord === null` inlined in `wakeFactsOf` (U1-8's source census reds); the wake's scope rebuilt
from the current ready list instead of read from the record (cases (a) and (b) red, and U1-8's `MOVE_CONSUMERS` row
reds on `moveScopeOf`); the mint's scope taken from the episodes alone (case (b) reds) or from the ready list alone
(the episode-only step's case reds); a scope row written for a `superseded` mint (its case reds); a compaction row
written on every pass (the once case reds); the phase wake keyed on "no phases" (the
all-finished case reds); the phase wake keyed on `unsequencedActiveEpic` instead of `unsequenced` (the case with the
candidate outside any active epic reds); the kill switch spelled as a literal other than the
constant (the kill-switch case reds); `wake-if-work` removed from `back()` or the late proof; it added to `degrade()`
(the exhaustive table reds).

## Wave M1: the next-steps block, `resume` and the plan act record

**Builds:** spec §10.1 (items 1 and 2; items 3 and 4 join in R1, because item 4 reads the current phase through U0's
reader), §10.2's field and §13's plan act record. Touches no renewal file and no lane, so it does not wait for #4799.
**Depends on:** nothing (order 1). It runs beside U2, with which it shares no file, and before U0, which moves the
closures of `coord/planRoutes.ts` that M1-3 edits.

### Task M1-1: `resume` on the handover note

**Files:**
- `shared/continuity.ts` (`HandoverNote.resume?`);
- one reader of a stored note, shared by the handover route (`server/src/continuity/routes.ts`), the door's verdict
  (`notes.ts#handoverVerdict`: at most `NOTES_CAP.chars`, status words dropped) and the store's read-back
  (`continuityStore.ts#handoverNoteOf`), each of which rebuilds the note from three fields today;
- `server/src/continuity/checkpoint.ts` (carried into the stored checkpoint);
- `shared/continuity-card.ts` (`CardHandover.resume?`) and its mapping in `cardFacts.ts`.
The client (`ccrc-api note handover`) passes the body through and does not change.

- [ ] **Step 1:** Failing tests, in `server/test/continuity-handover-resume.test.ts` (new): a note with `resume` over
  500 characters is refused `note-too-long`; its status words
  are dropped with the visible marker; a note without it is accepted unchanged (absence permits); `resume` survives the
  route, the verdict and the store's read-back (a test per path, through the door); the checkpoint carries it; a hard
  trigger's checkpoint still holds no note; a note at every cap with a full `resume` stays inside
  `HANDOVER_MAX_BYTES`.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green. **Step 5:** Commit
  `feat(continuity): the handover note carries resume, through one reader`.
**Mutants:** the cap dropped; the status-word drop skipped for `resume`; `resume` made required; any one of the three
paths rebuilding the note without the shared reader (its path's case reds).

### Task M1-2: the next-steps block on the card

**Files:** `server/src/continuity/cardFacts.ts` (gathers `resume`, the threads and the live notes, and the first
ready-step move since the start), `server/src/continuity/card.ts` (renders Next steps last, after the history line),
`CardFacts`'s new optional field and its reader in `card.ts#snapshotFactsOf`. It reads the first move through M1-3's
`firstMoveSince`, in one named helper, `cardFacts.ts#leadMoveOf`, never a reader of its own. M1's card has no stored
scope yet (M2 adds the start scope record in order 4), so its lead rule passes `moveScope.ts#UNSCOPED` (any act of
the session in the card ledger's programmes counts, the round-2 reading); R1, in order 5, replaces it with the scope stored for the card's start
(`startScopeOf`), and R1's mutant "the lead rule left unscoped" reds its follow-up case. R1 then removes `UNSCOPED`
from `moveScope.ts`, its one caller gone, so no census has to watch for a second (review round 4's A9).

- [ ] **Step 1:** Failing tests, in `server/test/continuity-card-next-steps.test.ts` (new): the block's order; it renders with no plan and no phases; untrusted text fenced; never
  trimmed by rank (listed by ids with a count past the budget); present on a card served after a compaction start and
  after a swap's mint, not only a renewal's; `resume` and the checkpoint's threads leave Next steps after the
  generation's first ready-step move or its first compaction, and stay under the checkpoint line; a `wait:` mail, a
  call record or an item leaves them in Next steps; a ticket closed by `plan ticket-done` takes them out; a stored
  snapshot from before the field still renders.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, and the card's existing pins that list its sections
  move with the new section. **Step 5:** Commit `feat(continuity): the card ends with next steps`.
**Mutants:** the block moved before the history line; the trim-by-rank applied to it; the fence dropped; `resume` kept
in Next steps after the first move.

### Task M1-3: the plan act record, and the one reader of moves

M1-2 is built on this task, so M1-3's commits come first in the PR.

**Files:**
- `server/src/coord/schema.ts`: the next `coord.db` migration slot (order 1, spec §13; re-read
  `migration-slots.test.ts` before taking it), adding `coord_plan_acts` (`at`, `session`, `program`, `kind`,
  `ticketId` nullable, `epicId` nullable), indexed on (`session`, `at`), and its undo step. The name keeps it apart from
  the Linear migration's `linear_migration_moves` and `insertMove` in the same store (review round 3's A6);
- `server/src/coord/planStore.ts`: the act written inside each writer's own transaction, never by a second writer, and
  only when the statement it records changed a row (`changes > 0`): `markTicketDone`'s update is guarded (`state =
  'open' AND runId IS NULL`) and the reference inserts are `ON CONFLICT DO NOTHING`, so a raced or repeated call writes
  no act. `applyPlanChangesInTx` writes `phase-declared` for a phase inserted, `ref-added` for each reference it adds,
  `ticket-dropped` and `epic-dropped` for its drops, with `by` as the session and the programme it already holds;
  `writePhaseRef` gains a `by: string` parameter and writes `ref-added`, `ref-removed` or `carry`, its programme read
  in the same transaction from the phase's `plan_phases.program` (by `phaseId`, `fromPhaseId`, or for a delete the
  deleted reference's phase, read before the delete), since `PhaseRefWrite` carries no programme; `markTicketDone`
  gains `by: string` and writes `ticket-done` with the ticket's own programme. A writer whose caller is not a session
  (a sync, a migration map, the put-back) passes its own word, which no session id equals, so no session's reader
  finds it;
- `server/src/coord/planRoutes.ts`: its two call sites of `writePhaseRef` and `markTicketDone` pass the owner-checked
  `caller`, as `applyPlanChanges`' call sites already do; nothing else in the file changes, so U0 (order 2) carries the
  two edits along;
- `server/test/plan-routes.test.ts` (its seven direct calls of `writePhaseRef` and `markTicketDone`) and
  `server/test/plan-ticket-done.test.ts` (its one direct call of `markTicketDone`): each passes a `by`, since the
  parameter is required;
- `store.ts`: no plan facade with delegates exists to extend. `PlanStorePort` is built from `planStore.ts`'s
  `PORT_FUNCTIONS`, so the new `by` parameter reaches the port by type with no edit there. `store.ts` gains only the
  reader's one-line delegate, `firstMoveSince`, measured at one line of its 40 before the push;
- new `server/src/coord/moveScope.ts` (L1, C5, pure): `MoveScope` and `moveScopeOf(readyTickets, openEpisodeTickets,
  hasCurrentPhase)`, the set a span starts with (spec §13): the union of the ready list's tickets and the tickets of
  the episodes open at the span's start, and `noCurrentPhase`. Its callers are the scope writers (M2's
  `startScopesOf`, A1's `turnStartsOf`), which store the scope once at the start; every reader of moves reads the stored
  row (spec §13, review round 4's F1). It also exports `UNSCOPED`, which only M1-2's lead rule passes until R1 scopes
  it with the stored scope and removes it (below);
- new `server/src/coord/planActStore.ts` (L3 by its header, D-9148, in `runTipStore.ts`'s idiom): the act kinds as one
  list, the one writer function the three plan writers call (`notePlanActInTx`), and the one reader,
  `firstMoveSince({ session, program, from, until, scope })`: the earliest of the session's runs opened holding a
  ticket of the scope (`runs.claimedBy` the session, `openedAt`), their dispatches (`dispatchedAt`), and its acts in
  `coord_plan_acts` on a ticket of the scope (an `epic-dropped` act when a scoped ticket's own `epicId` is that epic;
  `phase-declared` only when `scope.noCurrentPhase`), strictly after `from` and before `until` (null reads no upper
  bound), in the named programme. No mail, no call record, no item (spec §2, Table 19). M2's wake, M1-2's lead rule,
  and A1's measure and turn-end check (R2) call it, each with the scope stored for its span's start.
- Test create `server/test/coord-plan-act-record.test.ts`.

- [ ] **Step 1:** Failing tests: each plan door writes its act in the same transaction (a throw after the plan write
  leaves neither row); each kind is written by its door and by no other; a reference removed leaves a `ref-removed` row
  although its `plan_phase_refs` row is deleted; a carry names its session and the phase's programme; a sync's write
  names no session; a second `markTicketDone` of a done ticket and a repeated reference insert write no second act;
  `firstMoveSince` answers the earliest of a run opened, a dispatch and each act kind on a scoped ticket, never one at
  or before `from`, never one at or after `until`, only the named programme's, and null when none stands; a
  follow-up filed (a `ref-added` on a new ticket) for a parked run, with ready step B untouched, is no move for a scope
  of B; a `phase-declared` counts for a scope with `noCurrentPhase` and not for one without; a mail, a call record and
  an item are never answered.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, and the schema pins move: `coord-db`'s schema
  version, the migration undo chain, `migration-slots.test.ts`, `writers-map.test.ts` (the new table's one writer,
  `planActStore.ts#notePlanActInTx`, called from the plan writers' transactions) and `single-definition/core-vocab.test.ts`'s
  store-file allow-list, which gains `'planActStore.ts'` with its reason, as `runTipStore.ts` joined it.
  **Step 5:** Commit `feat(coord): the plan doors record each act, and one reader finds the first move`.
**Mutants:** the act written outside the writer's transaction; the act written when the statement changed no row (the
repeat case reds); a kind dropped from a writer (its case reds); the session parameter ignored (every act under the
sync word); `writePhaseRef`'s programme taken from anything but the phase row (the carry case reds); the upper bound
ignored (the `until` case reds); the programme filter ignored; the scope filter dropped (the follow-up case reds);
`phase-declared` counted in a scope with a current phase; `firstMoveSince` counting a mail row, a call record or an
item.

The block arm of the move, a call record of kind `block` that names a ticket, is U4's: it needs U4's `ticketKey`
column, so U4 adds the `block-ticket` kind and writes it from the call record's writer.

## Wave C1: compaction first for coordinators

**Builds:** spec §9.1, §9.4 and §9.5.
**Depends on:** Q4 answered B (and Q5), M1, M2 merged, and #4799 merged:
- **#4799**, because of the shared simulator set: `server/test/sim/renewalDeciderSets.ts` holds the coordinator's rows
  (`ROWS_WRITTEN`) and mutant D5, whose old text spans `'two-compactions'` in that row, and #4799 holds that file.
- **M2**, because both waves edit `shared/fleetRoles.ts` (M2-2 the coordinator's compact text, C1-1
  `LONG_LIVED_COMPACTION`) and `server/src/continuity/generationsLane.ts` (M2-3 the wakes, C1-1 `precompactField`'s
  caller). A claim is per file, so they cannot share an order (review round 1's ruling 10).
Dropped if Q4 keeps C39.

### Task C1-1: the field, the point and the rows

**Files:**
- `server/src/continuity/precompact.ts#precompactField`: takes the role; `refuse` only for a role whose
  `RENEWAL_ROWS` hold `compaction-refused` (the Overlord, after this task), so no second list of roles.
- `server/src/continuity/generationsLane.ts`: its one caller passes the generation's role.
- `shared/fleetRoles.ts`: `LONG_LIVED_COMPACTION` split, the coordinator's `aboveHardCapPts: -10`, the Overlord's `+10`.
  `aboveHardCapPts` stays server-side, so `ccd/lib/launch-profiles.json` does not move for it.
- `server/src/continuity/launchProfile.ts#compactThresholdFor`: null below 10 percent (ccd's `_route_valid` floor),
  and its header's band restated per role.
- `server/src/continuity/renewalDue.ts#RENEWAL_ROWS.coordinator`: `two-compactions` and `compaction-refused` removed.
- `server/test/sim/renewalDeciderSets.ts`: `ROWS_WRITTEN.coordinator` and mutant D5's old text move with the row.
- `server/test/sim/launchProfileSets.ts`, the compact-point oracle (C1's own; #4799 does not hold it). Its fixture is
  the coordinator's profile (`COORDINATOR`, and `STEEP` spreads it), so under `-10` every case of the oracle moves,
  not only the examples: the `+10` formula over `WINDOWS` (2,000,000 and 6,900,000 become null), the 333,333 and
  750,000 examples, the sweep that expects null exactly outside 85,000 to 6,900,000, the `OUTSIDE` list (84,999 is no
  longer null) and the check that Claude Code fires above the hard cap (`firesAt > cap(w)`, C39 itself, inverted for a
  coordinator on purpose). So C1:
  - points the oracle's fixture at the Overlord's profile (`FLEET_ROLES.overlord.launchProfile`), which keeps `+10`,
    so every existing case stays as written, the 1,000,000 example's 35 and 384,000, the 200,000 example's 60 and
    154,000, and the 400,000 example's 60 and 274,000 included;
  - adds a coordinator case set with its own band, its own examples and the inverted check. Every figure below was
    measured on `main` 911164e871 by running the real `compactThresholdFor` over a `-10` profile with the 10 percent
    floor applied, and the builder re-measures them the same way, never copies them: the band is 56,667 to 1,315,789
    tokens with no gap and the percent falling monotonically; 84,999 and 85,000 give 40 and 100,000; 200,000 gives 40
    and 114,000; 333,333 gives 40 and 167,334; 400,000 gives 40 and 194,000; 750,000 gives 24 and 214,000; 1,000,000
    gives 15 and 184,000; 1,250,000 gives 10 and 159,000; 1,315,789 gives 10 and 165,579; 1,315,790, 2,000,000 and
    6,900,000 give null. The inverted check: Claude Code fires at or below the hard cap for every window of the band
    but 67,001 to 132,999, where the variable's 100,000-token floor lifts it above the cap (the hard cap then renews
    first, as C39 does today), and it fires at or after the compact point everywhere in the band;
  - splits the one `COMPACT_AT` map, which serves both long-lived roles (`LONG_LIVED`), by role, and the exhaustive
    readings case reads the role's own map.
- `server/test/continuity-profile-lane.test.ts` (review round 2's F8): its two cases that pin a coordinator on a
  200,000-token window at `compact=60` and `compactwindow=154000` read `compact=40` and `compactwindow=114000`. The
  figures are re-measured through the real route, not copied.
- `server/test/continuity-precompact-field.test.ts` (review round 2's F9): its lane fixture mints a generation of role
  `coordinator` and expects `refuse` planned with budget left, and nothing planned when the registry already reads
  `refuse`, and it calls `precompactField(count)` with no role. The fixture's generation moves to role `overlord`, so
  every existing case keeps its meaning; the direct calls pass the role; and a coordinator case set is added:
  `allow` planned at any budget count, a registry already reading `allow` planning nothing, and a registry reading
  `refuse` (written by an older build) planned back to `allow`.
- `server/test/fleet-roles.test.ts`: its assertion that both `overlord` and `coordinator` carry
  `{ settings: { idleCompaction: false }, aboveHardCapPts: 10 }` splits into the Overlord's `10` and the
  coordinator's `-10`.
- `server/test/sim/mutation-floors.json`: the floor of `launchProfile.ts#compactThresholdFor` (1 today) moves if the
  new floor branch adds mutants that the sets kill, and `precompact.ts#precompactField`, which has no entry today
  (only `precompactDecision` and `precompactRetractions` do), gains one if its role branch is mutated by the sets.
  Re-measure and write the new figure, never lower one.
- `docs/superpowers/specs/2026-11-09-overlord-design.md`: C39, C50, Table 3.3.11b and M13 amended as spec §9.5 says,
  with an "Amended" note naming this spec.

- [ ] **Step 0:** Record the spec modification on the programme's ledger (spec §9.5) before the push.
- [ ] **Step 1:** Failing tests, in `server/test/continuity-compaction-first.test.ts` (new), and as the moved cases of
  `launchProfileSets.ts` and `fleet-roles.test.ts` above: `precompactField` answers `allow` for a coordinator at any
  budget count and `refuse` for the Overlord under its budget, as before; `compactThresholdFor` places the
  coordinator's point below its hard cap on 200,000, 400,000 and 1,000,000-token windows (40, 40 and 15 percent) and
  the Overlord's above; the coordinator's point null on a 2,000,000-token window (3 percent) and on 1,315,790, and
  present on 1,315,789 and 1,250,000 (10 percent); the coordinator's rows lack the two; the precompact retraction is
  unchanged.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, with the pins that move: `renewalDue`'s exhaustive
  table, `sim/renewalDeciderSets.ts`, `sim/launchProfileSets.ts`, `fleet-roles.test.ts`,
  `continuity-profile-lane.test.ts`, `continuity-precompact-field.test.ts`, the floors in
  `sim/mutation-floors.json` as re-measured, and the PreCompact parity table of
  `session-hook-precompact-refuse.test.ts` if it reads the field by role. `launch-profiles-file.test.ts` does not move
  for this task. **Step 5:** Commit `feat(continuity): coordinators compact first, below their hard cap (D-9614)`.
**Mutants:** the role ignored (the coordinator refuses again); the coordinator's step back to `+10`; a removed row
restored; the floor dropped (the 1,315,790 case reds); the floor moved by one (the 1,315,789 case reds); one
`COMPACT_AT` map put back for both roles (the exhaustive readings case reds); the oracle's fixture put back on the
coordinator (the Overlord's unchanged cases red); the coordinator set's inverted check put back to `firesAt > cap(w)`
(its band cases red outside 67,001 to 132,999).

## Wave R1: the ready list on every wake

**Builds:** spec §11.1 to §11.3, and §10.1's items 3 and 4.
**Depends on:** U1 (`readyStepsOf`, `standsReady`, `stepWordsAt`, `activeBoundProgrammesOf` and `readyListFor`), M1
(`firstMoveSince` and `moveScope.ts`) and M2 (the start scope record and `startScopeOf`, which the lead rule reads)
(order 5; review round 4 moved it from order 4, beside M2, to after M2).

### Task R1-1: the card, the anchors and the inbox

**Files:**
- `cardFacts.ts`: the ready list and the current phase through U1-7's `unattendedWiring.ts#readyListFor` (which
  calls `workMapFacts.ts#workMapFactsOf` and `readyStepsOf` with the same programme-wide hold inputs the lane passes:
  the pause marker, the plan's end), and each step's step-side word from `stepWordsAt`; no time-derived field, so the
  card's hash stays stable. `CardFacts` gains an optional field, read by `card.ts#snapshotFactsOf`. The lead rule of
  M1-2 (`cardFacts.ts#leadMoveOf`) is scoped here: it passes the scope M2 stored for the card's start
  (`startScopeOf(session, program, startKind, startAt)`, the pair from `startKeyOf` over the card's generation,
  never rebuilt from the current ready list, review round 4's F1 and round 5's A1) in place of M1's `UNSCOPED`, so a follow-up filed for a parked run no longer takes `resume` out of Next steps;
  a start with no stored row counts no move, so the items keep the lead.
- `server/src/coord/moveScope.ts`: `UNSCOPED` removed, its one caller scoped (review round 4's A9).
- `server/src/server.ts`: one closure in the card-facts deps (`continuityCardRegistry`'s), binding `readyListFor`
  and the store's `stepWordsAt`, `activeBoundProgrammesOf` and `startScopeOf`, about 3 lines.
- `card.ts`: items 3 and 4 of Next steps.
- `server/test/stall-unattended-census.test.ts`: `READY_COUNT_CONSUMERS` gains `coord/routes.ts#inboxReadyStepsOf`,
  and `MOVE_CONSUMERS` and `START_KEY_USERS` `cardFacts.ts#leadMoveOf` (U1-8 Step 1b), appended after M2's rows.
- `anchor.ts`: `ready N` in a coordinator-only part after the start form's counts line and a new coordinator-only part
  of the prompt form; never inside `counts()`, which the Overlord's delta form spreads.
- The inbox: `GET /api/mail/inbox` (`server/src/coord/routes.ts`) answers an additive `readySteps` for a coordinator,
  computed in one named helper the handler calls, `inboxReadyStepsOf(store, session, now)` (the handler is an
  anonymous arrow, which the source census cannot key): the standing-ready count (spec §3), the store's
  `stepWordsAt(programs, now)` for the caller's bound programmes (`activeBoundProgrammesOf` filtered to the caller,
  never the open-run claims), counted by U1-4's `unattended.ts#openUnsuspendedCountOf` (so a step whose coordinator
  reads `busy`, `renewing` or `limit` is counted, and no second filter is written); `cmd_inbox` in `ccd/ccrc-api`
  prints the footer only when the field is present, worded as the spec's Table 17 row: "N steps stand ready; your
  card's ready list can name more while a run moves or the cap or a block holds", so the footer never claims to be
  the card's number (review round 3's A9).

**Where it gets its arguments** (review round 2's F10). `CardFactsDeps` (`cardFacts.ts`) is built from closures in
`server.ts`'s card registry, not from the watcher, and has no plan store, no work map and no episode reader. So R1
adds one optional member, `readyWork?: (session: string, now: number) => ReadyWork`, and `server.ts` binds it there to
`readyListFor` (U1-7, over the server's own `CoordStore` and the work-map deps the plan route already builds), to
`stepWordsAt` and to `startScopeOf` (M2), the lead rule's scope. The bound programmes are the store's `activeBoundProgrammesOf` filtered to the session: not the stored
programme row, which holds counts only and cannot answer the hold word or `hasCurrentPhase`, and not the open-run
claims (`generationsLane.ts`'s `coordinatorProgrammes`), which read empty for an active programme with ready tickets
and no open run (review round 3's F2). The inbox route reads the store it
already holds in `coord/routes.ts`. An absent member renders no items 3 and 4. Growth: `server.ts` and `coord/routes.ts`
are in `GROWTH_FILES` (40 net code lines a PR): about 3 lines in `server.ts` and about 8 in `routes.ts`.

- [ ] **Step 1:** Failing tests, in `server/test/continuity-card-ready-list.test.ts` and
  `server/test/mail-inbox-ready-steps.test.ts` (both new), plus the moved anchor cases: the card lists exactly
  `readyStepsOf`'s answer, suspended steps with their word; `unmeasured` and `held` render as words, never as an empty
  list; the no-current-phase line from `hasCurrentPhase`, naming `unmeasured: no current phase`, for a plan with no
  phases and for one whose phases are all finished with a candidate left, and absent both for a plan with no phases
  and no candidate and for one whose phases are all finished with no candidate left (no work, review round 4's A8);
  such a plan lists no ready step and no unsequenced ticket (active-epic or not) as ready; the inbox count, each case pass-driven (the
  lane's pass runs over a fixture whose coordinator's live word reads the word, then the inbox is asked), includes a
  step whose coordinator reads `busy`, one whose coordinator reads `coordinator-unmeasured` and one whose coordinator
  reads `limit` (each the ready steps' number, review rounds 3 and 4), and excludes one whose step word is
  `cap-full`; it counts a bound programme with no open run; the footer's words; the card's lead rule keeps `resume`
  in Next steps after a follow-up filed for a parked run, and takes it out after a dispatch of the ready step; with
  the scope stored at the mint (seeded through M2's `noteStartScope`) it also takes it out (a) after a phase declared
  following a start with no current phase and a candidate left, and (b) after a dispatch of a step that stood in the
  ready list at the start with no episode and has left the list since; with no stored scope for the start it keeps
  `resume`; where the writer and the reader meet (review round 5's A1, pass-driven): a renewal mint through the
  generations pass writes M2's scope row, then the card built for that generation finds it by `startKeyOf`'s pair and
  a scoped dispatch takes `resume` out (a card keyed on the card's own time or on start kind `restart` finds no row,
  keeps `resume`, and reds); the anchors' `ready N` equals the ready list's length; the anchors stay inside `ANCHOR_CARD_MAX_CHARS` and `ANCHOR_PROMPT_MAX_CHARS` with the canaries whole and
  the prompt form's pinned worst case moved; the Overlord's delta byte for byte unchanged; the inbox's field and footer
  only for a coordinator with a step; an older client ignores the field; the typed `mail-nudge` row unchanged.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, with the anchor and inbox pins that move.
  **Step 5:** Commit `feat(continuity): every wake carries the ready list`.
**Mutants:** the list computed by a second filter instead of `readyStepsOf`; an active-epic ticket listed as ready (the
unphased case reds); the line keyed on "no phases", or shown with no candidate left (the all-finished cases red);
`busy` or `limit` classed step-side in L0's table, so the pass stores it as the step word (the `busy` and `limit`
inbox cases red; the writer-side wrong build U1-5's sides case also kills); the inbox's programmes taken from the
open-run claims (the no-open-run case reds); `stepWord === null` inlined in `inboxReadyStepsOf` (U1-8's source census
reds); the lead rule left `UNSCOPED` (the follow-up case reds); the lead rule's scope rebuilt from the current ready
list (cases (a) and (b) red, and U1-8's `MOVE_CONSUMERS` row reds on `moveScopeOf`); `unmeasured` rendered as zero;
the footer for every role; `ready N` put inside `counts()` (the delta case reds).

## Wave C2: soft renewals wait while ready work is unheld

**Builds:** spec §9.2.
**Depends on:** U1 (the episode table, `stepWordsAt` and `activeBoundProgrammesOf`), M2 (`GenerationsCoord`'s
widening, through which it calls both readers) and #4799 merged, and C1 unless Q4 keeps C39.

### Task C2-1: `readyUnheld`

**Files:**
- `server/src/continuity/softRenewal.ts#softRenewalMay`: the input `readyUnheld`, the wait word `ready-unheld`, and
  `READY_WAIT_MAX_MS`, read before the on-schedule early start; the module header records the stated departure (an
  unmeasured read does not wait).
- `server/src/continuity/generationsLane.ts#softInputsOf` (L4): the reading, through U1-5's store reader
  `stepWordsAt(programs, now)` for the coordinator's bound programmes, counted by U1-4's
  `unattended.ts#openUnsuspendedCountOf` (open episodes whose step-side word is null; so steps `readyStepsOf`
  answered ready and nothing else), and `not-applicable` unless the role is the coordinator and `g.dueWhy` is
  `wave-boundary` or `new-install`. The programmes are `activeBoundProgrammesOf` (through `GenerationsCoord`, which M2
  widened) filtered to the generation's session. The file's own `coordinatorProgrammes` (open-run claims), which
  `softInputsOf` already calls for the operator-quiet reading, is not reused for this input: it reads empty for an
  active programme with ready tickets and no open run, the case the wait exists for (review round 3's F2). The soft
  wait records no difference of its own from the other readers (spec §9.2): a coordinator-side word (`busy`,
  `renewing`, `limit`) never lowers the count, and still defers the wait's nudge. `renewalFeed.ts` stays pure. It calls
  the store reader through `coord` (`GenerationsCoord`, which M2 widened with `stepWordsAt` and
  `activeBoundProgrammesOf`), one route per reader, so C2 adds no wiring of its own.
- `server/test/stall-unattended-census.test.ts`: `READY_COUNT_CONSUMERS` gains `softInputsOf` (U1-8 Step 1b).
- `server/test/sim/renewalDeciderSets.ts`: its `expectedSoft` oracle gains the input.

- [ ] **Step 1:** Failing tests, in `server/test/continuity-soft-ready-wait.test.ts` (new) and the oracle: a
  coordinator's `wave-boundary` and `new-install` wait while an episode that stands ready is open (one whose
  coordinator reads `busy`, `renewing` or `limit` included, each pass-driven: the lane's pass reads the word live
  over the fixture, then the soft reading is taken), and not while every open episode carries a step-side word, nor for
  a plan with no current phase (no episode); a bound programme with no open run still waits; they go on past `READY_WAIT_MAX_MS` from `dueSince`; the
  on-schedule mode's 30-minute start waits for it too; `probe-failed` and every hard row never wait; an unmeasured
  read never waits; every other role reads `not-applicable`.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green. **Step 5:** Commit
  `feat(continuity): a coordinator's soft renewal waits while ready work is unheld`.
**Mutants:** the ceiling dropped; `probe-failed` made to wait; unmeasured read as waiting; an episode with a step-side
word read as unheld; `busy` or `limit` classed step-side in L0's table, so the pass stores it as the step word (the
`busy` and `limit` cases red); `stepWord === null` inlined (U1-8's source census reds); the programmes taken from
`coordinatorProgrammes` (the no-open-run case reds); the input read after the on-schedule start.

## Wave A1: the resumption measure, in shadow

**Builds:** spec §13 (R1 to R4).
**Depends on:** U1 (the episode rows, `stepWordsAt`, `activeBoundProgrammesOf` and the programme row's `lastReading`),
M1 (the plan act record, `firstMoveSince` and `moveScope.ts`), M2 (the phase wake's notices, the start scope record
and `GenerationsCoord`'s widening) and, for the files below, C2
(`generationsLane.ts`), U5 (`unattendedLane.ts`) and U4's migration (or Q2 ruled "carry only") merged. So it runs alone
in order 7.

### Task A1-1: the resumption record, R1 to R4

**Files:**
- `server/src/coord/schema.ts`: the next free migration entry (one slot, never shared): the table
  `coord_unattended_resumption` (`id`, `session`, `program`, `kind` `start` or `turn-end`, `startKind` (a start's,
  from `startKeyOf`: renewal, swap, restart, wake, clear, unmeasured, compaction), `at`, `untilAt` nullable (the session's next start), `readyCount` nullable (null on a
  bound-only row), `firstMoveAt` nullable, `unmeasuredWhy` nullable, `counted` (a turn end's verdict)), unique on
  (`session`, `program`, `startKind`, `at`) for a start and on (`session`, `program`, `at`) for a turn end, with an
  index on (`session`, `at`). No scope column: each row reads its scope from M2's start scope record by its own key
  (review round 4's F1). Under its 40 net lines.
- `server/src/coord/unattendedStore.ts` (U1-5's file), the table's one writer module (it also writes M2's start
  scope record):
  - `openResumption(row)`: one `start` row per bound programme, counted or bound-only, idempotent on its key. In the
    same transaction it keeps the bounds true whatever the order of recording (spec §13, review round 4's A1): the new
    row's `untilAt` is the smallest later `at` among the session's start rows (null when none is later); every earlier
    row (by `at`, never by insertion) whose `untilAt` is null or later than the new `at` has it lowered to the new
    `at`; and a `firstMoveAt` at or past a row's new bound is cleared, so the lane fills it again inside the new span.
    Bound-only rows take part, so a gated start bounds its neighbours (review round 3's A2). Its internal half that
    lowers the earlier rows keeps the name `boundEarlierRows`, private to the module;
  - `noteFirstMove(id, at)`: a compare-and-set of `firstMoveAt` from null, refused when `at` is not before the row's
    `untilAt` (null reads no bound) and when the row carries an `unmeasuredWhy`;
  - `noteResumptionUnmeasured(id, why)`: a compare-and-set of `unmeasuredWhy` from null, for a span found blind
    after its start: an in-place run opened, a §3.9 cause, or `compaction-unread` (the journal read unmeasured, or a
    line whose time cannot be read, either of which may hide an end that bounds the row);
  - `noteTurnEnd(row)`: one `turn-end` row per coordinator, programme and turn end, its `at` the `stopAt` of a
    `done` or `failed` marker line (review round 5's F1), idempotent on its key, with `counted` as `turnEndCounts`
    answered;
  - `resumptionOf(session, since)`: the reader U6 reports from, and `turnScopeFallbackOf(session, program, at)`: the
    key of the newest start scope row of the session and programme with `at` at or before the given time whose start
    kind is `turn` or a mint's, or none (R2's fallback scope when no pass read the turn's `working` line, so a mint
    after the previous turn wins over that turn).
- `server/src/coord/store.ts`: five one-line delegates (`openResumption`, `noteFirstMove`, `noteResumptionUnmeasured`,
  `noteTurnEnd`, `turnScopeFallbackOf`; `resumptionOf` is read by U6 through the same file), five code lines, inside
  the file's 40-line `GROWTH_FILES` budget for this PR; the builder measures the headroom with `growth-check.test.ts`
  before the push.
- `server/src/coord/ports.ts`: `WatcherCoordMember` gains the four writers, `turnScopeFallbackOf` and `resumptionOf`
  (the lane and the generations pass call them through the watcher's `coord`), and `GenerationsCoord`
  (`generationsLane.ts`) gains `openResumption`, `noteResumptionUnmeasured` and `unattendedProgrammeOf` (review round
  3's A5).
- `server/src/continuity/generationsLane.ts` (L4), `resumptionRowsOf`, a named function, called beside M2's
  `startScopesOf` in the same pass:
  - **at the mint**, at `coord.mintGeneration`'s two call sites (the batch mint and a first mint), for a coordinator,
    only when that answer is ok (a `superseded` answer minted nothing and writes no row): `openResumption` once per
    bound programme (`activeBoundProgrammesOf` filtered to the session, never `coordinatorProgrammes`) keyed by
    `startKeyOf({ by: 'mint', outcome, startReportedAt })`, the pair M2's scope row carries, the count of that programme's episodes that stood ready at the start (`unattended.ts#openUnsuspendedCountOf`
    over `stepWordsAt([program], at)`, so a coordinator-side word, `renewing`, `busy` or `limit`, never lowers it),
    and the start's unmeasured word from `unattended.ts#resumptionUnmeasured`, or `scope-unread` when the scope M2
    stored for this start (`startScopeOf`, the union of the ready list and the episodes, never the episodes alone)
    reads its ready half unmeasured. The row stores no scope of its own;
  - **at a compaction end**, moved here from the unattended lane, because this pass already reads every session's
    journal (`GenReadings.compactions`) and writes the end's scope row (M2): for each new line (new as M2's cursor
    defines it), `openResumption` keyed by `startKeyOf({ by: 'compaction', lineAt })` and the count over `stepWordsAt([program], lineAt)`,
    the step-side history at the line's time, in the same transaction as M2's scope row. So the unattended lane reads
    no journal, and `unattendedWiring.ts` gains no journal read;
  - **the journal unread**: a pass whose `compactions` reads `unreadable` for a coordinator marks that session's open
    rows (no `untilAt`) `compaction-unread` through `noteResumptionUnmeasured`, and the lane then fills no
    `firstMoveAt` for them; a line whose time cannot be read does the same;
  - **the gate** (spec §13, review rounds 3 and 4): while the stall watch is disabled (`disabled` as the one stall
    settings resolver answers it, `FleetWatcher.stallResolveNow`'s arming: the `stall-watch-disabled` marker or a level
    of Off chosen in Settings) the mint and each compaction line first read then write a bound-only row (no count,
    `unmeasuredWhy: stall-watch-disabled`), never a counted one, so a row recorded later still finds its bound and no
    count is taken from episode rows the lane stopped keeping; a line from the disabled span read after it is the
    same, since it was first read while disabled or its time falls in the programme row's `lastJudgedAt` gap past
    `gapMs`. A pass handed no registry listing (below) writes bound-only rows with `stall-watch-unread`.
  It decides nothing itself: the count, the scope and the word are L1, and the scope is M2's stored row.
- `server/src/coord/unattended.ts` (L1):
  - `resumptionUnmeasured(row: { lastReading; lastUnmeasuredWhy; lastJudgedAt } | null, gapMs: number, now)`: the
    programme row's `lastUnmeasuredWhy` when its `lastReading` is `unmeasured` (§3.9's `in-place-run`,
    `no-judged-input`, `no-plan-store` or a failed read's name, so each cause reaches the row by word, never as count
    0, and the in-place run needs no argument of its own: the lane recorded it as the row's word); `no-current-phase`
    when `lastReading` is `no-current-phase`; `no-recent-pass` when there is no row or `lastJudgedAt` is older than
    `gapMs`; otherwise null. `gapMs` is the stall pass's `STALL_CLOCK_GAP_MS`, module-local in `watch.ts` and handed
    over as an argument, as the stall pass hands it to the lane (review round 3's A4);
  - `turnEndCounts(turn, readers)`, the small L1 rule R2 uses (review round 2's A5 names its file; review round 4's
    F3 and round 5's F1 fix its start and scope). It takes its readers injected (`readers.stepWordsAt`,
    `readers.firstMoveSince`, `readers.startScopeOf` and `readers.turnScopeFallbackOf`, passed by the lane), so it
    stays L1 and its source names them for the census (A5). `turn` is `{ session, program, key, stopAt }`: `key` the
    pair `turnEndsOf` took from `startKeyOf({ by: 'turn', turnAt })` over the ending line's own `turnAt`, and `stopAt`
    the line's. Its scope is `startScopeOf(session, program, key)`, or only when that answers none,
    `turnScopeFallbackOf(session, program, key.at)`'s row. With no `turnAt` on the line (an older hook's) or no scope
    at all it answers `not-counted`, a lower bound. A scope whose ready half read unmeasured (`readyRead` set) answers
    `scope-unread`, never counted (spec §13, review round 5's A9a). Otherwise a turn end counts when at least one step
    of the scope stood ready at the turn's start (`openUnsuspendedCountOf` over `stepWordsAt([program], key.at)`
    restricted to the scope's tickets, at least 1), the programme read no unmeasured word, and
    `firstMoveSince({ session, program, from: key.at, until: stopAt, scope })` found no move. A turn that closed ready
    step B while C stood ready is therefore a turn that moved: B is in the scope taken at the start, though its
    episode ended by the `stopAt`. A step made ready while the coordinator was idle is in the scope, because the scope
    is read when the turn starts.
- `server/src/coord/unattendedLane.ts` (L4): on each pass, for each bound coordinator and programme:
  `fillFirstMoves` fills `firstMoveAt` from `firstMoveSince({ session, program, from: at, until: untilAt, scope })`,
  with the scope read from the start scope record by the row's key (`startScopeOf`), only for rows that carry no
  `unmeasuredWhy`; it writes `noteResumptionUnmeasured` when a later pass reads the programme unmeasured inside the
  row's span. On the coordinator's marker as the stall pass read it (`TurnMark`: `state`, `turnAt`, `stopAt`), keyed
  on the line's kind, never on the marker's `at`, which every line but `loop` rewrites (review round 5's F1):
  `turnStartsOf`, on a `working` line whose `turnAt` has no `turn` scope row yet, writes the turn's scope through
  M2's `noteStartScope`, keyed by `startKeyOf({ by: 'turn', turnAt })` (the episodes open at the `turnAt` from the
  step-side history and the ready list as read at this pass, built with `moveScopeOf`, `scopeReadAt` the pass's
  time); and `turnEndsOf`, on a `done` or `failed` line whose `stopAt` is non-null and has no turn-end row yet (at most
  one a pass), asks `turnEndCounts` with the key `startKeyOf` derives from the line's `turnAt`, and writes the turn
  end through `noteTurnEnd` with its `counted`. `turnEndsOf` writes no scope row, and a `working`, `restart`, `clear`
  or `loop` line writes no turn-end row. A start with no move whose `untilAt` is set is "no move before the
  next start": U6 reports it as its own share of R1, counted as a failure and never dropped.
- `server/test/stall-unattended-census.test.ts`: `READY_COUNT_CONSUMERS` gains `generationsLane.ts#resumptionRowsOf`
  and `unattended.ts#turnEndCounts`; `MOVE_CONSUMERS` gains `unattended.ts#turnEndCounts` and
  `unattendedLane.ts#fillFirstMoves`; `SCOPE_WRITERS` gains `unattendedLane.ts#turnStartsOf`; `START_KEY_USERS`
  gains `resumptionRowsOf`, `turnStartsOf` and `turnEndsOf` (U1-8 Step 1b). The mint's
  row is not in `MOVE_CONSUMERS`: it reads the stored scope by key and calls no move reader (review round 4's A5).
- `server/src/watch.ts`: see "Where it gets its arguments". `unattendedWiring.ts` is not edited.
- No hook path writes the table, and no module but `unattendedStore.ts` does.

**Where it gets its arguments** (review round 2's F10). The mint and the compaction ends run in the generations pass.
A1 calls every store reader and writer through `coord` (`GenerationsCoord`, which M2 widened with `stepWordsAt`,
`startScopeOf` and `activeBoundProgrammesOf`, and A1 with the members above), one route per reader; M2's
`readyListOf` field carries only the ready list, which A1 does not read. The compaction lines are the pass's own
`GenReadings.compactions`, already read asynchronously over `FleetIO` (`readCompactionsMeasured`) before the
synchronous pass, so no second journal read exists. The pass gains three readings, bound in `watch.ts`'s
`generationsPass` deps literal (its first argument, not `gatherGenerationReadings`' readings): `stallDisabled`,
`gapMs` (`STALL_CLOCK_GAP_MS`, as the stall pass hands it to the lane) and the programme row (`unattendedProgrammeOf`,
U1-5, through `GenerationsCoord`) for `resumptionUnmeasured`. The turn functions (`turnStartsOf`, `turnEndsOf`) run
in the unattended lane's pass instead, on the coordinator's marker as the stall pass read it that pass (its `state`,
`turnAt` and `stopAt`; spec §13), with the ready list through U1-7's `readyListFor` and every store call through the
watcher's `coord`.

**Binding the gate** (review round 4's A3). `stallResolveNow(store, names, mailDisabled)` reads the marker from
`names`, the tick's registry listing, and `sweepGenerations(records, listedAt)` receives none today (only
`sweepStalls` gets `registryRead.names`). So `sweepGenerations` gains an optional third parameter, `names?: readonly
string[]`, and the poll's one call site passes `registryRead.names` beside `records` and `listedAt`. The existing
callers (`sweepGenerations([], …)`: one each in `continuity-generations-lane.test.ts`,
`continuity-generations-org.test.ts` and `overlord-autostart-watcher-reach.test.ts`, and two in
`overlord-lane-wiring.test.ts`, measured on `main` at 911164e871) are unchanged: with no listing, `stallDisabled` reads `unread`
and the mint writes bound-only rows (`stall-watch-unread`), never a counted row from an unread gate. With a listing,
`stallDisabled` is `this.stallResolveNow(coord, names, names.includes(MAIL_DISABLED_MARKER)).arming.disabled`, so a
level of Off chosen in Settings stops the mint as the marker does. A second `stallResolveNow` per tick is harmless:
the stall pass and the mail sweep already call it, and its latches are idempotent. **Growth, re-measured:**
`watch.ts` has no absolute cap file (`server/test/growth-caps/` holds none for it); it is in `GROWTH_FILES`, 40 net
code lines a PR, and stood at 13,179 lines on `main` at 911164e871. A1's edits are the parameter (the signature line
replaced, 0 net), the call site (its line replaced, 0 net), the `stallDisabled` reading (1 line), and the deps
literal's three readings (3 lines): about 4 net, inside the 40, so no lines need replacing; the builder re-measures
with `growth-check.test.ts` before the push, and if another PR has spent the budget meanwhile, it replaces lines
rather than adding them. `sweepGenerations` stays a method (its signature changes, the method count does not).

The in-place-run fact is the lane's own verdict, and it reaches the mint
only as the programme row's `lastUnmeasuredWhy`, so no `inPlaceRun` argument exists. The programme row
itself holds counts and the last reading only, so the hold word and `hasCurrentPhase` come from the reading the pass
stored in `lastReading`, never re-derived.

- [ ] **Step 1:** Failing tests, in `server/test/stall-unattended-resumption.test.ts` (new):
  Each case says how its words arise: **pass-driven** (the lane's pass runs over the fixture and reads the word live,
  then the mint or the lane acts) or **seeded** (rows written through the store's writers before the act).
  - R1: a start row per bound programme from each start kind, recorded at the mint, so a dispatch before the lane's
    next pass still leaves a non-zero count and a `firstMoveAt` (pass-driven); the mint case is a renewal start whose
    coordinator's live word reads `renewing` (pass-driven), and its count is the ready steps' number, not 0; a second
    mint case whose coordinator's pass read `busy`, and a third whose coordinator read `coordinator-unmeasured`, each
    count the ready steps (pass-driven, review round 3's F1); a swap landing whose coordinator's pass reads `limit`
    with a ready step counts at least 1 (pass-driven, review round 4's F2); a `superseded` mint answer writes no row; a
    programme with no open run writes its row (`activeBoundProgrammesOf`); a compaction end's count read from the
    step-side history at its time (a step that read `moving` then and null since counts 0; seeded history), not from
    the pass, recorded by the generations pass in the same transaction as its scope row; no R1 when the count is 0;
    two programmes of one coordinator write two rows, neither colliding with the other on its key;
  - the stored scope (review round 4's F1, seeded scope rows): the mint's row reads the scope M2 stored, the union of
    the ready list and the episodes; (a) after a start with no current phase and a candidate left, a phase declared
    later fills `firstMoveAt`, though the programme has a current phase by then; (b) a step in the ready list at the
    start with no episode (another run of the programme was moving), dispatched afterwards, fills `firstMoveAt`, though
    it has left the ready list; a scope whose ready half read unmeasured writes `scope-unread` and counts toward
    neither R1 nor R2;
  - the bound (review round 4's A1): a second start of the session sets the first row's `untilAt`, and so does a gated
    second start, which writes a bound-only row; a row recorded late gets its own bound: start S1 at 10, mint S2 at 50
    (S1's `untilAt` 50), then compaction C at line time 20 recorded at 70 leaves S1's `untilAt` 20, C's 50 and S2's
    null, and a `firstMoveAt` S1 held at 30 is cleared and filled again only inside its new span; the order S1 at 10,
    S3 at 70, S2 at 50 ends with `untilAt` 50, null and 70; a move after the bound never fills the first row's
    `firstMoveAt` (the later generation's move), and fills the second's; a start with count at least 1 and no move
    before the next start reads as "no move before the next start", its own share of R1, counted as a failure; a row
    with no next start and no move 24 hours on is reported censored with its age, never as a pass;
  - the journal (review round 4's A1): a pass whose journal read is `unreadable` marks the session's open rows
    `compaction-unread`, and a later pass fills no `firstMoveAt` for them; a compaction line whose time cannot be read
    does the same; a line already recorded writes nothing on the next pass (the cursor); a line first read while the
    stall watch is disabled writes a bound-only row that bounds the row before it, and no counted row;
  - the move: a `wait:` mail, an item, a routine call record, an ack, a note, a probe and a card read never fill
    `firstMoveAt`; a dispatch, a carry, a reference added or removed, a ticket closed or dropped and an epic dropped on
    a scoped ticket, a phase declared in a span that started with no current phase, and (with U4) a block naming a
    scoped ticket each do; a follow-up filed for a parked run, with ready step B untouched, does not (review round 3's
    A1);
  - R2 (review round 4's F3, round 5's F1), each case named so a mutant can cite it:
    - (R2-kinds, pass-driven) a pass reading a `working` line writes no turn-end row and writes the turn's scope row
      once; a `restart` line writes none, a `clear` line none and a `loop` line none; a `done` and a `failed` line
      with a new `stopAt` each write one, and a second pass over the same `stopAt` writes none;
    - (R2-meet, pass-driven, where the writer and the reader meet) a pass reads the `working` line, a later pass the
      `done` line carrying the same `turnAt`, and the turn end finds the scope row by `startKeyOf`'s pair;
    - (R2-between, pass-driven, the review's trace) the previous turn ends at 100 with B ready; C becomes ready at
      1000; mail wakes the coordinator at 1010 (`working`, `turnAt` 1010), which a pass reads before C's dispatch
      at 1020; the `done` line at 1100: the scope holds B and C, so the turn moved and is not counted;
    - (R2-B-while-C, seeded scope) the turn's scope at its `turnAt` holds B and C, and B's `ticket-done` falls between
      the `turnAt` and the `stopAt`: moved, not counted;
    - (R2-later) turn T1 (`turnAt` 100, `stopAt` 200) with B ready and no move, then B dispatched at 300 inside T2
      (`turnAt` 250, `stopAt` 400): T1 counted, T2 not, so a move after T1's `stopAt` never resolves T1;
    - (R2-renewal) the previous turn's scope row holds B; a renewal mint at 500 stores the scope C; no pass reads the
      next turn's `working` line (a turn shorter than a pass), its `done` line carries `turnAt` 520 and `stopAt` 540,
      and C is dispatched at 530: judged on the mint's scope, moved, not counted;
    - (R2-ready) an episode whose step word is `moving` at the turn's start counts nothing; one whose coordinator
      reads `busy` counts (pass-driven); a turn that closed the only ready step is not counted;
    - (R2-none) a `done` line with no `turnAt` (an older hook's) counts nothing, and so does a turn with no scope row
      and no fallback;
    - (R2-unread) a turn scope whose ready half read unmeasured answers `scope-unread` and is never counted;
    - (R2-no-scope-at-end) a `done` line adds no row to the start scope record;
  - the mint gate: while `stall-watch-disabled` stands the mint writes a bound-only row, never a counted one, and while
    a level of Off is chosen in Settings the same (the resolver's `disabled`); a pass handed no listing writes a
    bound-only row with `stall-watch-unread`; `resumptionOf` reports the span from the `lastJudgedAt` gap as
    `stall-watch-disabled`, never as zero;
  - the unmeasured words: a programme row reading `unmeasured` with `no-plan-store` writes that word on the start, as
    does `no-judged-input`, `in-place-run` and a failed read's name; `lastReading` `no-current-phase` writes
    `no-current-phase`; no row, or a `lastJudgedAt` older than the `gapMs` passed in, writes `no-recent-pass`; a
    programme that turns unmeasured after the mint gets its word through `noteResumptionUnmeasured`, once; none of these
    counts toward R1 or R2;
  - R4: a programme with no current phase and a candidate left writes `unmeasuredWhy: no-current-phase`, a plan whose
    phases are all finished with a candidate left included; a plan whose phases are all finished with no candidate left
    writes no word and a count of 0 (it has no work, review round 3's F3); its time to the first phase declared reads
    the plan act record's first `phase-declared` row; the phase wakes it reads from M2's notices;
  - R3 reads `steered` and `served` from the compaction journal;
  - a census: no writer of `coord_unattended_resumption` outside `unattendedStore.ts`, through the writers map.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, with the pins below. **Step 5:** Commit
  `feat(coord): the resumption record, counted at the mint, in shadow`.

**Pins that move with the migration and the new table** (each moved, none re-keyed; U1-5's set):
- `coord-db.test.ts`: the schema version;
- the newest-first migration undo chains in `limit-samples-store.test.ts`, `overlord-autostart-store.test.ts`,
  `overlord-consent-store.test.ts` and `run-close-switch.test.ts`, each by one entry where it undoes past it;
- `migration-slots.test.ts`: `NEWEST_SLOTS` gains the slot with a fragment of the `CREATE TABLE`;
- `single-definition/writers-map.test.ts`: the table name, and its writer entry naming `openResumption`,
  `noteFirstMove`, `noteResumptionUnmeasured` and `noteTurnEnd`, and the start scope record's entry gaining A1's
  caller of `noteStartScope`;
- the watcher port's member list, where a census lists it (the four writers, `turnScopeFallbackOf` and
  `resumptionOf`);
- `single-definition/core-vocab.test.ts`: nothing new (`unattendedStore.ts` is on its allow-list since U1-5).

**Mutants** (by the global practice): an ack, a `wait:` mail or an item counted as the move; a turn end counted twice
for one `stopAt` (R2-kinds reds); the zero-count start counted; a turn with a move counted; an episode whose step word is `moving`
counted as ready; a coordinator-side word classed step-side in L0's table, so the pass stores it (the `renewing`,
`busy` and `coordinator-unmeasured` mint cases red, and with `limit` classed step-side the limited-swap case reds:
its count reads 0); `stepWord === null` inlined in `resumptionRowsOf` or `turnEndCounts` (U1-8's source census
reds); the mint's scope taken from the episodes alone, or the stored scope rebuilt from the current ready list (cases
(a) and (b) red); R2 (each with the case that kills it, review round 5's A8): a turn-end row written on a `working`
line, or on a `restart` or `clear` line, or keyed on the marker's `at` instead of the `stopAt` (R2-kinds reds); the
turn's scope taken at the `stopAt` instead of the `turnAt` (R2-B-while-C reds: B has left by then and C did not
move); the turn's start taken from the previous turn end instead of the line's `turnAt`, or the fallback used though
the `turn` row exists (R2-between reds: the scope holds B only and C's dispatch is not seen); `from` set to the
`stopAt` (R2-B-while-C reds: the window is empty); `until` dropped (R2-later reds: B's dispatch inside T2 resolves
T1); the fallback preferring the previous turn over a newer mint (R2-renewal reds); a line with no `turnAt` counted
(R2-none reds); a `scope-unread` scope counted (R2-unread reds); `turnEndsOf` writes a scope row (R2-no-scope-at-end
reds); a writer or reader building the scope key's pair itself instead of calling `startKeyOf` (U1-8's
`START_KEY_USERS` census reds), or the turn scope keyed on the pass's time (R2-meet reds); `openResumption` leaving the new row's `untilAt` null when a later row
exists, or not lowering an earlier row's (the S1, S2, C case reds), or keeping a fill past the new bound (the
cleared-fill half reds); `compaction-unread` never written on an unreadable journal, or a fill made for a row that
carries it (the journal case reds); a recorded line counted again (the cursor case reds); a disabled-span line
written as a counted row (its case reds); the
programmes taken from `coordinatorProgrammes` (the no-open-run case reds); a row written for a `superseded` mint (its
case reds); the count taken on the lane's pass instead of at the mint (the early-dispatch case reds); a compaction end
counted from the live pass, or from the current step word instead of the history (its case reds); the programme with
no current phase counted in R1 (the R4 case reds); `no-current-phase` written for a finished plan with no candidate
(its R4 case reds); a disabled span reported as zero; the mint's gate dropped, or reading the marker only (the
Settings-Off case reds), or reading an absent listing as enabled (the no-listing case reds); `untilAt` never set, the
gated start writing no bound-only row (the gated-start case reds), bounds set by insertion order (the out-of-order
cases red), or `noteFirstMove` ignoring `untilAt` (the bound case reds); the "no move before
the next start" share dropped from the report (its case reds); an open row past 24 hours reported as a pass (the
censored case reds); `program` left out of the start key (the two-programme case reds); `resumptionUnmeasured`
dropping a §3.9 word, or comparing against a constant instead of `gapMs` (their cases red);
`noteResumptionUnmeasured` never called (the later-unmeasured case reds); the scope dropped from `firstMoveSince`'s
call (the follow-up case reds); a ticket closed not counted as a move (the close case reds).

## Wave U4: a block that names a ticket (only if Q2 is answered so)

**Builds:** spec §3.3's second bullet, and the end word Table 5's caption names for a live block that names the
ticket (`not-ready:deferred`).
**Depends on:** Q2, and U1, U2 and M1 merged (order 5).

### Task U4-1: the call record's optional ticket

**Files:**
- `server/src/coord/schema.ts`: a nullable `ticketKey` on `coordinator_calls`, one migration entry.
- `coordCalls.ts`: the call body's optional `ticket`, checked against the programme's plan at the door.
- `coordCallsStore.ts`: live blocks carry it, and the call record's writer records a plan act of kind `block-ticket`
  (M1-3's `planActStore.ts#notePlanActInTx`, in the call record's own transaction) for a block that names a ticket,
  with the caller's session; no other call kind records a plan act. The record stores the kind; a move is only what
  `firstMoveSince` derives from it on a scoped ticket.
- `server/src/coord/planActStore.ts`: the kind list gains `block-ticket`, and `firstMoveSince` answers it.
- Test modify `server/test/coord-plan-act-record.test.ts` (M1-3's file): the `block-ticket` case, on a scoped ticket
  and on an unscoped one (no move).
- `unattended.ts`: a live block naming the ticket makes it not ready, and ends an open episode `not-ready:deferred`
  (spec §4.1, Table 5 and Table 9 use the same word; it is not progress).
- The client's `calls record` help text, and `references/turn-close.md`.

- [ ] **Step 1:** Failing tests, in `server/test/coord-calls-ticket-block.test.ts` (new), the decider's case in
  `stall-unattended-decide.test.ts` and a gate case:
  - a block naming a ticket of another programme is refused;
  - one naming a ticket defers only that ticket;
  - an open episode on that ticket ends with the end word exactly `not-ready:deferred`, asserted on the episode row's
    `endedBy` in the decider's case and in a gate case driven through `sweepStalls`, with no rung;
  - it lapses like any block, and the ticket reads ready again with a new episode;
  - a block naming a ticket writes one `block-ticket` plan act in the call's transaction and `firstMoveSince` answers
    it as a move on a scoped ticket;
    a block naming no ticket and every other call kind write none.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green. **Step 5:** Commit
  `feat(coord): a block can name a ticket, the one record besides a carry that says it waits`.

**Pins that move:** `coord-db.test.ts`'s schema version, the migration undo chains of U1-5 and `migration-slots.test.ts`'s
`NEWEST_SLOTS`, each by one entry. U4 takes the next free migration slot in order 5 (after M2's); A1 takes the next free one
in order 7.
**Mutants** (by the global practice): the programme check at the door; the defer applied to every ticket; the lapse
ignored; the end word changed (for example to `progress:deferred`), which the `endedBy` assertions red; the
`block-ticket` plan act written for a block that names no ticket, or outside the call's transaction.

## Wave U5: live delivery

**Builds:** spec §6.2's Live column and §6.3.
**Depends on:** U1 and U2 merged (the mail points at `references/turn-close.md`), and Q2 answered.

### Task U5-1: C14, red first

**Files:** Test modify `server/test/stall-unattended-gate.test.ts`.

- [ ] **Step 1:** Remove C14's `it.fails` marker (U1-1 wrote the case). Add Live cases for C19's digest, mailed as one.
- [ ] **Step 2:** Run them red against U1's shadow-only lane: by behaviour, since the lane exists, the row is gated and
  nothing is sent.
- [ ] **Step 3:** Commit `test(stall): live delivery of the unattended digest, red first`.

### Task U5-2: the gate lifted; r1 and r2 digest mail, r3 push

**Files:**
- `shared/lane-arm.ts`: the `stall-unattended` row's gate words removed, in the same commit as delivery, so the row
  can be stored Live (behind its floor) only once delivery exists.
- `server/src/coord/unattended.ts` and `server/src/coord/unattendedLane.ts`.
- `server/src/watch.ts`: `pushNewMail`'s record-only predicates gain the `unattended:` prefix, about 2 net lines.
- `server/test/stall-vocabulary.test.ts`: the prefix joins its rule that no class prefix starts another. It moves with
  the prefix, not re-keyed.
- Test create `server/test/stall-unattended-delivery.test.ts` (the failing tests of Step 1 but the door case), and
  test modify `server/test/stall-unattended-lane-arm.test.ts` (U1-2's file: its gate case re-keyed to "not gated",
  and the door case below) and `server/test/stall-unattended-gate.test.ts` (C31 retired).

- [ ] **Step 1:** Failing tests, with the row Live, in `stall-unattended-delivery.test.ts` and the two modified files:
  - the door: with the gate lifted, storing the row Live through the lane-arm door is refused `shadow-record-short`
    below the floor (with the span's `detail` when the span is short) and accepted at it; U1-2's gate case is re-keyed
    to "not gated" in this commit, and C31 (gated Live records shadow) is retired with the gate it pinned, listed in
    the PR body;
  - per coordinator per pass, exactly one system mail covers every due r1 and r2. Programmes are ordered by their oldest
    episode, each names its oldest episode with the count of the others, and every covered episode's `rNAt` is marked
    in the mail's transaction;
  - the subject is the oldest named episode's key, the sender is `operator`, and the mail is written by
    `queueRunlessNoticeTx` inside the lane's transaction with the marks;
  - the ticket titles sit inside the untrusted block;
  - the mail is never pushed, and a second pass sends nothing;
  - `mail-disabled` holds both rungs through `unattendedMailHold`;
  - r3 pushes only when the row is Live, escalation is effective and the operator owes nothing;
  - the unsequenced tickets of a plan with no current phase (active-epic ones included) never mail: they are `unsequenced` and open no episode
    (spec §3.2), unless Q1 was ruled a default order, which changes `readyStepsOf` alone.
- [ ] **Step 2:** Red. **Step 3:** Implement. **Step 4:** Green, C14 included. **Step 5:** Commit
  `feat(stall): the unattended lane delivers, r1 and r2 as one digest mail and r3 as a push`.

**Mutants** (by the global practice):
- the row's Live reading;
- the gate left in place (C14 reds);
- the record-only push predicate;
- the escalate and operator-owed gates on r3;
- the once-only subject;
- the digest's order and count;
- an unphased plan's ticket opened as an episode;
- the marks and the mail split across two transactions;
- `unattendedMailHold` dropped.

## Wave U6: rollout and the shadow observation

**Builds:** the release gate's four facts, and the resumption reading (spec §13).
**Depends on:** U5 and A1 merged.

- [ ] **Merged:** each wave's PR read MERGED, with its merge commit.
- [ ] **Released:** the release tag that contains U5's merge commit (`gh release list`, then the tag's commit).
- [ ] **Rolled out:** each box's measured version (`ccrc version` on each, or `GET /api/updates`).
- [ ] **Shadow observation**, read from both tables over at least seven days:
  - episodes opened and closed;
  - r1 rungs against the floor (count, programmes, days), and the `viaCeiling` rungs;
  - "moved anyway" lines and their share, and the context at r1 with `carryAfter`;
  - the programme counts: `unmeasured`, `skippedEmpty`, `unsequenced` (with its diagnostic subtotal `unsequencedActiveEpic`) and
    `failedRetry`;
  - suspended time, by suspension word.
- [ ] **Resumption**, read from A1's record over the same window: R1 by start kind (renewal against compaction first),
  with "no move before the next start" as its own share, counted as a failure and inside Q6's "no worse", its censored
  rows (no next start and no move 24 hours on) with their ages, never as passes, and its rows whose next start came
  within 2 minutes shown apart, R2 per coordinator and programme per day (the turn-end rows with `counted`, a lower
  bound), R3's health shares, R4's programmes with no current phase while a candidate is left, with their phase wakes
  and their time to the first phase declared (from the plan act record), the other spans read unmeasured and their
  words (bound-only rows by their `stall-watch-disabled` or `stall-watch-unread` word, never as zero), the compaction
  rows' scope gaps (`at` against `scopeReadAt`) as a distribution, and the share of renewals among starts, against
  Q6's targets.
- [ ] Report the four as four lines in the coordinator's ledger PR, never as one. When the record holds the floor,
  raise the switch item for the `stall-unattended` row with the shadow numbers, so the Overlord or the operator turns it
  Live.

## Deviations found

- **D-9588 (2026-12-12):** the unattended-step lane treats no operator item and no `wait:` mail as a programme-wide hold
  for its coordinator rungs.
  - **Against:** the coordinator-autonomy spec's §8.3, where a blocking operator item and a `wait:` the coordinator sent
    hold the coordinator-idle detector (`coord-ball`).
  - **Why:** coordinator clause 21 says a parked thread never parks the programme, and the operator's request for this
    work says a scoped wait or item is never read as a programme-wide hold.
  - **Meanwhile:** `coord-ball` keeps its §8.3 holds unchanged. The new lane reads holds by scope (spec §3.7), and its
    operator rung holds while the operator owes the programme anything (spec §3.8).
- **D-9589 (2026-12-12):** the new lane records shadow in tables of its own, `coord_unattended_episodes` and
  `coord_unattended_programmes` (and, since revision 2's review round 3, the step-side history
  `coord_unattended_step_words`, so three), plus record-only feed lines.
  - **Against:** the stall-watch design, which records shadow as `run_events` observation rows, and A6's run-less
    coord-ball rung, which records it as a once-per-key log line (A6 notes R10).
  - **Why:** the lane is run-less, and a log line is not countable for a Live decision. An episode needs a stored start,
    a closed state and a durable gap stamp, and the programme's counts must stand with no episode open. Feed rows hold
    none of these.
  - **Meanwhile:** every existing arm keeps its own record.
- **D-9590 (2026-12-12):** the new lane is armed by a Shadow lanes row of its own, `stall-unattended`, with its floor
  from the first merge and its gate until the delivery wave, and it is not a `StallArm`.
  - **Against:** the stall watch's level ladder and `stall-watch-w2-live`, which arm `coord-ball`'s mail rungs
    (coordinator-autonomy spec §8.3).
  - **Why:** it must stay shadow even where the existing rungs are already live, and the Shadow lanes card is the
    existing owner of one switch per shadow lane (`stall-produced` is the precedent). An arm would ripple through
    `stall.ts`'s total records, the arm census and the practice triggers.
  - **Meanwhile:** the ladder and the markers keep their meaning for every other arm, and r3's operator push still needs
    effective escalation.
- **D-9612 (2026-12-12):** revision 2's brief recalled three facts that read otherwise on `main`, and the spec follows
  `main`.
  - **Against:** the brief's "notes are `waitsOn` plus a `next` of about 350 characters"; its list of hard renewal
    triggers ("hard cap, failed probe, new install or rules version, role change"); and its count of 239 not-started
    tickets in the largest plan.
  - **What `main` says:** each note field is capped at 500 characters (`shared/continuity.ts#NOTES_CAP`);
    `probe-failed` and `new-install` are soft rows, and no rules-version or role-change row exists for a coordinator
    (`renewalDue.ts#RENEWAL_ROWS`); and `plan show` read 238 not-started on 2026-12-12 (the count moves).
  - **Meanwhile:** `resume` takes the 500-character cap (spec §10.2), the coordinator's trigger classes are kept and no
    row is added (spec §9.1), and the spec quotes the measured count.
- **D-9613 (2026-12-12):** the spec does not gate compaction on the history store and the graph card being healthy.
  - **Against:** the brief's wording, "allow a proactive compaction while the history store and graph card are
    healthy".
  - **Why:** no server reading of either exists (`cardFacts.ts#CARD_HISTORY`'s node is a constant null; the hook's
    journal records `steered` and `served` only after a compaction). Measured on the fleet box over seven days, history
    W3 steering wrote 0 of 706 compactions and the graph card served 45, so the gate would be shut nearly everywhere.
    A compaction never loses more than a renewal, and both reach the same history.
  - **Meanwhile:** both facts are recorded on every compaction and reported by resumption's R3 (spec §9.4, §13), and Q5
    asks the operator to confirm.
- **D-9614 (2026-12-12):** compaction first needs the coordinator's compact point moved below its hard cap, not only
  the PreCompact refusal lifted.
  - **Against:** the brief's framing that allowing a proactive compaction restores it, and the Overlord design's C39,
    which sets every long-lived role's compact point ten points of the window above its hard cap
    (`launchProfile.ts#compactThresholdFor`, `fleetRoles.ts`'s `LONG_LIVED_COMPACTION`).
  - **Why:** with the point above the cap, the hard cap renews a coordinator before any compaction can fire. And the
    coordinator's profile turns idle compaction off, so `idle-compact-nudge` (D-5373) reaches a coordinator only after
    a context-trigger `auto` compaction whose turn had already finished, under its holds
    (`idlenudge.ts#isIdleCompaction`), and never after a `manual` one, ccd's `/compact` included.
  - **Meanwhile:** C1 splits the step by role (the coordinator at `-10`, the Overlord at `+10`) and amends the Overlord
    spec with its ledger record (spec §9.1, §9.5).
- **D-9632 (2026-12-13):** M1-1's "a note at every cap with a full `resume` stays inside `HANDOVER_MAX_BYTES`" cannot
  hold, so its case pins the byte cap instead.
  - **Against:** Task M1-1 Step 1's last case, and spec §10.2's "a test pins a note at its caps with a full `resume`".
  - **What `main` says:** the field caps are not reachable together. `NOTES_CAP` allows 200 threads and 200 cautions of
    500 characters each, so a note at every field cap measured 311,536 bytes without `resume` and 312,048 with a full
    one, far over `HANDOVER_MAX_BYTES` (16,384), which already refuses such a note `note-too-long`.
  - **Meanwhile:** `continuity-handover-resume.test.ts` pins that a note carrying a full 500-character `resume` and
    sized to exactly 16,384 bytes is accepted, and one at 16,385 is refused, so `resume` adds no way past the byte cap.
- **D-9633 (2026-12-13):** M1-2's `CardFacts` field carries the lead only, and the block draws its items from the facts
  the card already holds.
  - **Against:** Task M1-2's "`cardFacts.ts` gathers `resume`, the threads and the live notes, and the first ready-step
    move since the start" into the new field.
  - **Why:** `resume` and the threads are already on the card's `checkpoint` fact (M1-1 maps `resume` there) and the
    live notes on its `notes` fact, so copying them into a second field would give each fact two homes on the card and
    store them twice in every coordinator snapshot. The new field, `nextSteps` (`CardNextSteps`), holds the generation's
    start and the lead's end: `null` while the handover's items lead, or the time and kind (`move` or `compaction`) of
    the first one. `card.ts#nextStepsSections` (L1) decides the placement from it.
  - **What M1 reads:** the first move through `planActStore.ts#firstMoveSince` with `moveScope.ts#UNSCOPED` (any act
    of the session in the card ledger's programmes, until R1 stores a scope), over the programmes on the card's ledger,
    from the `receivedAt` of the live generation's start row (the server's clock, read by the generation's `startId`;
    never the hook's `startReportedAt`); the first compaction is the session's first `continuity_starts` row of source
    `compact` received after that time, found by its own query (`continuityStore.ts#firstStartSince`). An act in a
    programme outside the card's ledger does not end the lead. A read that fails makes the field `unmeasured`, and the
    handover's items then stay in Next steps. The block is gathered and drawn for the coordinator renderer only, so no
    other role's snapshot moves.
  - **Meanwhile:** the checkpoint section now always opens its handover block with the `resume` line, so after the lead
    ends the resume and threads sit under the "Checkpoint from" line, as spec §10.1 says.
- **D-9634 (2026-12-13):** M1-3 departs from its file list in two places, both from review 5906's round.
  - **Against:** Task M1-3's `planStore.ts` bullet, which guards only `markTicketDone`'s update and the reference
    inserts, and its `store.ts` bullet, "`store.ts` gains only the reader's one-line delegate, `firstMoveSince`".
  - **The drops and the carry change state only:** the epic drop and the ticket drop now update only a row not yet
    `dropped` (`state <> 'dropped'`), and the carry upsert only a reference whose `carriedTo` differs (`WHERE
    plan_phase_refs.carriedTo IS NOT excluded.carriedTo`), so a repeated or raced call changes no row and writes no act
    (review 5906 F3). The behaviour moved with it: a repeated drop no longer overwrites the stored `droppedWhy`, and a
    repeated carry no longer re-stamps `carriedAt`.
  - **A second delegate:** `store.ts` also gains `firstStartSince` (and its `StartSource` type import), the one-line
    delegate of `continuityStore.ts#firstStartSince`, the unbounded read of a session's first start of one source after
    a time, which finds the lead's first compaction with no window (review 5906 F4).
- **D-9677 (2026-12-14):** `activeBoundProgrammesOf` lists a programme whose stored `state` reads `unknown` as well as
  `active`.
  - **Against:** Task U1-3's bullet, "the programmes whose stored `state` is `active`".
  - **Why:** Table 12's C4 has a programme whose state reads unknown counted `unmeasured` (spec §6.4). With `active`
    only, that programme is never a subject, so nothing counts it and the undecidable state folds into "not active".
  - **Meanwhile:** the fill and the lane both read this one list. A programme in `unknown` is judged, and
    `readyStepsOf` answers it unmeasured (`programme-state-unknown`), so it opens no episode.
- **D-9678 (2026-12-14):** `WatcherCoordMember` gains only the members wave U1 reaches. It does not gain `stepWordsAt`
  or `firstMoveSince`.
  - **Against:** Task U1-7's `ports.ts` bullet, which also adds "the readers the later waves' bindings call through the
    watcher's `coord` (`stepWordsAt` of U1-5, and `firstMoveSince`, M1's verdict)".
  - **Why:** `rings/watcher-store-port.test.ts` fails a port member that no file in its scope reaches ("in the port but
    reached by nothing in scope"). Both readers stay on `CoordStore`.
  - **Meanwhile:** the wave whose binding first calls either reader adds it to the port in the same change.
- **D-9679 (2026-12-14):** `shared/unattended.ts#UNMEASURED_REASONS` holds five words beyond U1-2's three
  (`in-place-run`, `no-judged-input`, `no-plan-store`). Each is a value the ticket half read but cannot decide, not a
  read that failed:
  - `pause-unread`: the fleet's `coordinator-paused` marker could not be read, so whether the fleet is paused is unknown.
  - `programme-state-unknown`: the programme's stored lifecycle state reads `unknown` (D-9677 makes it a subject).
  - `ticket-state-unknown`: the work map answers a ticket `state-unknown`, so whether it is done is unknown.
  - `evidence-unread`: a ticket of the current phase reads done but unverified because its evidence could not be read,
    so whether it is done is unknown.
  - `ticket-id-unread`: a ready ticket's numeric `plan_tickets.id`, the episode's key, was not in the stored plan.
  - **Against:** Task U1-2's list of three words, and §3.9's "a failed read … no new cause word".
  - **Why:** in each case the value reached the decider and cannot be decided; no call threw at that point. A failed read's
    name would say a call threw when none did, and the spec's three words name other causes. A run's unmeasured fact
    is not one of these: `readinessOf` answers that fact's own reason (its marker, turn, tip, dispatch time or live
    word unread, as the lane or `turnFactOf` names it), so Table 9b's `lastUnmeasuredWhy` holds the failed read's name.
    The word `run-fact-unread`, which folded those reasons into one, is gone (U1 review F3).
  - **Meanwhile:** the five words reach the programme row's `lastUnmeasuredWhy` like a read's name, and A1's start
    measure copies them as it copies the three.
- **D-9724 (2026-12-15):** the wake's notice is keyed by its stay in `active`. The coordinator ruled this (mail of
  2026-12-15, recorded as a big call on the programme). Spec §10.4 and Task M2-3 key the post-probe wake's durable
  notice `wake:<genId>:<edge>`. The build keys it `wake:<genId>:<enteredAt>`, the time the generation's current stay
  in `active` began.
  - **Why:** the pass that steps `probing` to `active` usually runs while the coordinator is still in its probe turn,
    so the session reads busy and the wake must wait. `GenRow` does not store which edge entered `active`, so a wake
    planned only at the step's pass is lost. Every edge into `active` is one of the three wake edges (passed probes, a
    late proof, a proven `back()`), so the stay's entry time names the edge exactly. A per-pass check of a live
    coordinator generation in `active` then finds the wake still owed. The other option, a stored edge column, needs a
    second migration in capped files another programme holds.
  - **Pinned:** a case over the machine's exhaustive table asserts that every edge whose target is `active` carries
    `wake-if-work` and that no other edge does. A mutant that adds an edge into `active` with no wake reds it.
  - **Effects that differ from spec §10.4's literal reading:**
    - A stay in `active` that began with a mint made before continuity went Live gets at most one wake, under every
      other hold.
    - A `back()` from `draining`, before any ask, types nothing while the session is busy, as §10.4 says. It may type
      once later, when the session reads idle with no move since the generation's start and work in the block.
  - **Against:** spec §10.4's key `wake:<genId>:<edge>` and Task M2-3's "and the durable notices keyed
    `wake:<genId>:<edge>`".
- **D-9774 (2026-12-15):** C1-1 changes two rows of the Overlord spec's Table 3.3.11b, and amends only what lands with it.
  - **The rows:** "Two compactions in one generation" and "A proactive compaction the PreCompact arm refused" lose
    `coordinator` from their roles (`renewalDue.ts#RENEWAL_ROWS`), and keep `overlord`. C39 becomes the Overlord's, C50's
    row list and its triggers bullet drop the two, and M13 gains resumption (spec §9.5; modification 210).
  - **Against:** the Overlord spec's Table 3.3.11b, C39 and C50 as approved, and Task C1-1's "C39, C50, Table 3.3.11b and
    M13 amended as spec §9.5 says".
  - **Why only those:** spec §9.5 also has the `new-install` and `wave-boundary` rows gain the coordinator's wait (§9.2),
    which wave C2 builds. Written here, the approved document would disagree with `main` until C2 lands, which §9.5's
    own "never disagrees with `main`" forbids. So C1-1's Amended note says the wait is written by the wave that builds
    it, and M13 names the resumption measure as reported in shadow from wave A1.
  - **Meanwhile:** C2 amends the two wait rows in its own pull request, with an Amended note naming this spec.
- **D-9795 (2026-12-15):** C2-1 changes two more rows of the Overlord spec's Table 3.3.11b, the ones D-9774 left to it.
  - **The rows:** "A new ccrc install" and "A wave boundary" gain the coordinator's wait: a soft renewal waits while a step
    of a programme bound to the coordinator stands ready and nobody holds it, at most two hours from the due
    (`softRenewal.ts#READY_WAIT_MAX_MS`), and an unmeasured reading never waits (spec §9.2, Table 14). The table's caption
    gains a second Amended note, and C50's triggers bullet names §9.2 beside §9.1.
  - **Against:** the Overlord spec's Table 3.3.11b and C50 as approved and as D-9774 amended them.
  - **Unchanged:** the failed-probe row and every hard row, which never wait, and the Overlord's rows.
