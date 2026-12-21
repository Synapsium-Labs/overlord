# Kit wave 16 (Flows W4b): the approval and PR-state gates, in shadow under `flows-engine`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the two gates that still refuse in `decideOutcome` work. A `pr-state` gate passes when the coordinator reports it
and the PR phase ccrc already measured for the programme's current work run matches the gate. An `approval` gate raises one
Waiting on you item when a reported outcome leads into it (Live only), and passes when the operator ticks that item with one
of the gate's outcomes. Both record in the existing `flow_outcomes` record under the `flows-engine` Shadow lanes row.

**Architecture:** L1 decides, L4 acts, one writer per fact. `outcome.ts` (L1) gains the PR-state verdict, fed a measured PR
read the door hands in. `entry.ts` (L1) gains the approval entry (`shadow`, `raise`, or `held`). A new pure
`flows/gatePass.ts` (L1) decides an operator's tick on a gate item. The outcome door (L4) reads the PR phase through the one
reader `fleet.ts#sessionPrOf`, never `ccd pr-state`. The store raises the item through `raiseItemCheckedInTx` (the one writer
of `operator_items`) and records the row through `recordFlowOutcome` (the one writer of `flow_outcomes`) in one transaction.
The tick door (`ledgersRoutes.ts`, L4) records the gate's pass inside `tickWithMail`'s own transaction. No run is written.

**Tech Stack:** TypeScript, Fastify, `node:sqlite`, React, vitest.

**Spec:** `docs/superpowers/specs/2026-11-19-flows-design.md` §5 (a gate is measured by the server: `approval` raises a
Waiting-on-you item and passes when the operator ticks it; `pr-state` reads the PR phase ccrc already measures), §10 item 4,
§3 anti-goals. Builds on `plans/2026-11-20-flows-w4a.md` (Decision 1, D-8897: 4b is approval and PR state) and
`plans/2026-12-03-kit-flows-engine-live.md` (the entry decider, the `flows-engine` row, `recordFlowEntry`, D-9303, D-9304).

## Global Constraints

- **R7:** no home is edited. Nothing goes live on the fleet: the row stays as the operator set it, and every test uses
  fixture HOMEs through the harness.
- **Kit spec §9 anti-goals and Flows §3 anti-goals:** no new exec surface, no second writer of a run's state, a flow edit
  never changes a running programme. The live arm refuses `home-instructions-dropped` only on a lane whose home holds its own
  different instructions file (unchanged by this wave; no file of that refusal is touched).
- **One writer per fact.** `recordFlowOutcome` stays the only writer of `flow_outcomes`; `raiseItemCheckedInTx` the only
  raiser this wave uses; `insertSystemMailTx` the body of every mail; the run routes the only writers of runs; the PR sweep
  (`watch.ts`) and the registry the only measurers of a PR's phase. Nothing under `server/src/flows/` imports a run writer
  or `queueSystemMail` (wave 15's boundary guard keeps holding).
- **Decide in L1, act in L4.** `outcome.ts`, `entry.ts`, `gatePass.ts` are pure; doors read, ask, write.
- **No new refusal word and no `shared/refusal.ts` edit** (held by claim 10898): the gates refuse with `conflict` and
  `bad-request`, which exist. No `server/src/server.ts`, `CLAUDE.md` or `box-token-census.test.ts` edit (held by claim
  10896): no door is added, and the PR read is wired in `coord/routes.ts`, which already holds the watcher.
- **No new `shared/api.ts` code line.** New words live in `shared/flows.ts`.
- **A coord.db migration, positional**, the next free slot on `origin/main` when written, re-measured at every land-sync.
- **Nothing private** in this public repository. Every test and typecheck runs through `ccrc test --`, vitest with
  `--maxWorkers=2`.

## Decisions

### Decision 1. The PR-state gate is a measured check on the coordinator's report

A `pr-state` gate is reached in `ccrc@1` from a protocol step (`review → clean → merged`), which nobody reports. So the
gate passes the way `attested` does, by the coordinator reporting the gate's outcome through the outcome door; but instead
of evidence the server reads the PR phase it already measured and accepts the report only when it matches.

- **The read:** the programme's current work run (`position.ts#currentWorkRun` over `flowEntryFacts`' works), its
  `sessionId`, then that session's `PrState` through `fleet.ts#sessionPrOf(record, watcher.currentPrStates())`: the PR
  sweep's in-memory reading, else the registry's persisted phase. ccrc never measures it a second time (no `ccd pr-state`,
  no `gh`).
- **The match** (`gatePrPasses`, `shared/flows.ts`): `merged` passes on measured `merged`; `open` passes on `open` or
  `draft` (GitHub's draft is an open PR). Deviation **D-9711**.
- **Four answers, never folded** (`PrGateRead`; the plan said three, and D-9740 records the fourth): `{ kind: 'measured', phase,
  number }`, `{ kind: 'no-run' }` (no current work run, or it has no session), `{ kind: 'standing', detail }` (the session is
  read and has no PR to measure: a main checkout, a registry row that is absent, or an id the registry cannot hold; a state a
  retry does not change), `{ kind: 'unreadable', detail }` (the registry row cannot be read). `unchecked` and `unknown` phases
  are measured words and fail the match with their own detail.
- **Refusal:** `409 conflict` with the measured detail (`the PR of run 12 is open (#40); the gate wants merged`,
  `programme x has no current work run with a session`, a `standing` reason); an unreadable read is `503 unavailable`. Nothing is
  written. A report the verdict would refuse anyway (a bad key, an unknown outcome, an outcome with no edge) is refused before
  the PR is read.
- **Shadow and Live alike** (D-9709): the check is a read, not an act, and today every PR-state report is refused, so
  accepting a matching one in shadow adds only a record. Shadow still governs every act: the entry into the gate's next block
  is `decideEntry`'s as for any report.
- **The record:** the row's `evidence` column carries the server's measurement (`pr #40 merged`), so the record says what the
  gate passed on. The answer and refusal details may name the PR number and phase (they are the server's own words, not a
  session's evidence).

### Decision 2. The approval gate: raised on entry while Live, passed on the operator's tick

**Raise.** When an accepted report's `next` is an `approval` gate, `decideEntry` answers:
- Shadow: `{ entry: 'shadow', entered: 'shadow' }`, and the shadow verdict (`wouldSendOf`) reads
  `raise approval <block> options=<o1>,<o2>`, so the Flows page shows what Live would ask.
- Live with an open item already raised for that programme and gate: `held open-item <id>` (D-9713). One open item per
  programme and gate block.
- Live otherwise, with a key: `{ entry: 'raise', item: RaiseItemInput }`. Without a key: `key-required`, as a send (D-9304).
- `pr-state` and `attested` as `next` stay `measure <gate>`: the coordinator reports them later.

**The item** (`approvalItemOf`, `flows/gatePass.ts`): `program` the slug, `runId` the current work run's id or null,
`raisedBy: 'ccrc'`, `kind: 'decide'`, `options` the gate's outcomes in the flow's order, `title`
`<gate title> (<programme>)`, `why` naming the flow, version and the step, `how` one line per outcome naming the block it
leads to plus `ccrc records your choice on the Flows page and tells the coordinator.`, `neededBy: 'soon'`, no action (an
action blocks the tick), `operatorClass: 'O8'` (the operator kept this call for themselves by writing the gate into the flow) with
`classProof` `flow <id> v<version> step <block>`. A decide item must carry a recommendation (`recommendationOf`):
`recommended: 0`, `recommendedWhy: 'Listed first in the flow; ccrc does not judge this step, you do.'` (ruling 1 of mail
62719). The `classProof` follows the server-raise precedent (`linear/rolloutPolicy.ts#rolloutSummaryInput`: O8 with a
sentence naming where the operator reserved the choice): `The operator reserved this choice by writing the approval gate
"<title>" into flow <id> version <version> (step <block>).`

**The gate's outcome count** (ruling 2 of mail 62719; the validator, `shared/flows.ts#validateFlow`, gives a gate at least
one outcome and no upper bound, so both branches below are reachable and both are built):
- **Two to `ITEM_OPTIONS_MAX` (6) outcomes:** the decide item above (D-9712).
- **One outcome:** a `do` item with no options and no recommendation, class O8 with the same proof; its `how` names the one
  block the gate leads to. Its tick passes the one outcome; the tick's optional note is the operator's note, never an
  outcome (D-9712).
- **More than 6:** nothing is raised. Live answers `held too-many-outcomes <n>`; the shadow verdict reads
  `hold approval <block> outcomes=<n>`. No decide row the item door would refuse is ever stored (D-9714).
- **The raise check:** `ledgersStore.ts#checkRaise` gains the item door's rule (a decide item carries 2 to
  `ITEM_OPTIONS_MAX` options), so `raiseItemCheckedInTx` refuses any server raise the door would refuse. Pinned in Task 2.

**Store.** `recordFlowEntry`'s input gains `{ kind: 'raise'; item: RaiseItemInput }`. Inside its one transaction, after the
key check: `raiseItemCheckedInTx(db, item, at, 'ccrc')`, then `recordFlowOutcome` with `entry` `raised approval item <id>`
and the new column `gateItemId` set to the item id. The entered words are made by `enteredRaised(itemId)`.

**Pass.** The tick door (`ledgersRoutes.ts#tickItem`), after its existing checks and before `tickNow`, asks
`coord.flowGateOfItem(id)`: null leaves the tick exactly as it is. Otherwise it reads the pinned version that raised it,
asks `decideGatePass({ doc, blockId, answer })` (L1): the answer must be one of the gate's outcomes, else `400 bad-request`
(`answer one of: approved, changes`), and nothing is ticked. On a pass it decides the next block's entry with
`decideEntry` (key `gate-item-<id>`, byId `operator`, facts read only when Live and the next block is entered), and
`tickWithMail` gains an optional `flow` argument whose in-transaction write is `recordFlowEntryInTx` (the body of
`recordFlowEntry` without its own `tx`), called from the same callback the renewal rebind uses. So the tick, its mail to the
coordinator, the gate's row and any `flow-step` mail are one transaction; a refused tick writes none of them.

A withdrawn or dismissed item never passes its gate. A tick while the row has since gone back to Shadow records the pass
with the next block's entry `shadow`.

**The tick is the operator's act** (note c of mail 62719): a coordinator never reports an approval gate (the door keeps
refusing it, red-first in Task 1), and the Overlord does not settle an O8 item.

**In Shadow an approval gate never passes in the record** (note a of mail 62719): nothing raises an item, so nothing is
ticked. The coordinator reports the block after the gate, which the outcome door accepts (it has no position check). The
task note and the Flows page's shadow words say so, so nobody reads a stalled shadow gate as a fault (Task 5).

### Decision 3. Gates reached from a protocol step

As D-9303 for instruction blocks: an approval gate whose only way in is a protocol step is never raised by the engine (no
report leads into it); the coordinator asks the operator by hand as today. A PR-state gate needs no entry, since the
coordinator reports it (Decision 1). Deviation **D-9710**.

### Decision 4. The shadow record's floor

`countShadowSends` counts distinct shadow `send` verdicts toward `LANE_ARM_RECORD_MIN['flows-engine']` (3). It is NOT
widened to `raise` verdicts in this plan (open choice 3), so the gate's meaning does not move under an operator who read it.

### Decision 5. One migration

The next free slot on `origin/main`: `ALTER TABLE flow_outcomes ADD COLUMN gateItemId INTEGER;` and
`CREATE UNIQUE INDEX flow_outcomes_gate_item ON flow_outcomes (gateItemId) WHERE gateItemId IS NOT NULL;`. The two
`schema.ts` comments naming `recordFlowOutcome` as the writer gain the column. An older build ignores the column (`db.ts`
rule 3). Why a column and not the `entry` text: the item-to-gate link is read by the tick door, and parsing it out of a
words column would make `entry` an overloaded seam.

## Review Focus

1. **A tick on a gate item whose pinned version cannot be read** (`readFlowVersion` unreadable): the tick must refuse 503
   and tick nothing, not tick and lose the pass. Test in Task 4.
2. **A double tap**: the second tick is `not-open` as today, and writes no second gate row (the `gate-item-<id>` key and the
   item's own state both stop it). Test in Task 4.
3. **A PR read on a programme whose current work run has no session yet** (`planned`): `409` with `no current work run`,
   never `merged` read off another run. Test in Task 3.
4. **A Live raise racing a repeat of the same keyed report**: one item, the repeat answers `repeat: true`. Test in Task 3.
5. **The PWA's answer on a decide item is the option text**: if the Waiting on you row sends anything else, every gate tick
   would be refused; pin what it sends. Test in Task 5.

---

## Tasks

### Task 1: L0 and L1 deciders

**Files:**
- Modify: `shared/flows.ts` (`gatePrPasses`, `PrGateRead`, `enteredRaised`, the approval `wouldSend` words)
- Modify: `server/src/flows/outcome.ts`, `server/src/flows/entry.ts`
- Create: `server/src/flows/gatePass.ts`
- Test: `server/test/flows-outcome-route.test.ts` (existing decider cases), `server/test/flows-entry.test.ts`,
  new `server/test/flows-gate-pass.test.ts`

**Interfaces:**
- Produces: `gatePrPasses(want: GatePrState, phase: PrPhase): boolean`;
  `type PrGateRead = { kind: 'measured'; phase: PrPhase; number: number | null } | { kind: 'no-run' } | { kind: 'standing'; detail: string } | { kind: 'unreadable'; detail: string }` (D-9740);
  `decideOutcome(doc, pinned, body, vars, pr?: PrGateRead)` (the door passes `pr` only for a `pr-state` block; absent →
  refused as before, `the server measures it`); verdict `evidence` = `pr #<n> <phase>` on a pass;
  `FlowEntryDecision` gains `{ entry: 'raise'; item: RaiseItemInput }`; `FlowEntryFacts` gains
  `openGateItems: readonly { blockId: string; itemId: number }[]`; `FlowEntryInput` is unchanged in shape (the raise builds
  its item from `doc`, `facts`, `flowId`, `version` and `slug`, which it already carries), and an approval `next` reads the
  facts while Live as an instruction `next` does (`entersStep` widens to an approval gate);
  `approvalItemOf(i: { doc: FlowDoc; block: FlowBlock; flowId: number; version: number; slug: string; runId: number | null }): RaiseItemInput`;
  `decideGatePass(i: { doc: FlowDoc; blockId: string; answer: string | null }): { ok: true; outcome: string; next: string } | { ok: false; detail: string }`.

- [ ] **Step 1: failing tests.** `flows-gate-pass.test.ts` also: a one-outcome gate passes its outcome on a null answer
  and on a note; `approvalItemOf` gives a `do` item for one outcome, a decide item for 2 to 6, and `decideEntry` holds
  `too-many-outcomes 7` for 7 (Live) and `wouldSendOf` reads `hold approval <block> outcomes=7` (Shadow).
  `flows-outcome-route.test.ts`: a pr-state report passes with `measured merged` and records
  `evidence 'pr #40 merged'`; refused 409 with the phase in the detail for `open`, `unchecked`, `unknown`, `no-run`; an
  `open` gate passes on `draft`; `approval` reported by the coordinator is still refused (`the operator answers it`).
  `flows-entry.test.ts`: approval `next` in Shadow is `shadow`; Live with an open item is `held open-item 7`; Live with no key
  is `key-required`; Live with a key is `raise` whose item has `options` = the gate's outcomes, `operatorClass 'O8'`,
  `kind 'decide'`, `recommended 0`; pr-state `next` stays `measure pr-state`. `flows-gate-pass.test.ts`: an outcome of the
  gate passes with its edge's `next`; any other answer, null, or a block that is not an approval gate refuses.
- [ ] **Step 2:** run, see them fail: `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/flows-outcome-route.test.ts test/flows-entry.test.ts test/flows-gate-pass.test.ts`
- [ ] **Step 3:** implement. `wouldSendOf` for an approval gate answers `raise approval <block> options=<list>`.
- [ ] **Step 4:** run, see them pass; `ccrc test -- npx tsc --noEmit -p .`
- [ ] **Step 5:** commit `feat(flows): decide the PR-state and approval gates in L1 (Kit wave 16)`.

### Task 2: the migration and the store

**Files:**
- Modify: `server/src/coord/schema.ts` (Decision 5), `server/src/flows/flowsStore.ts`, `server/src/coord/store.ts`
  (delegates), `server/src/coord/ledgersStore.ts` (`tickWithMail`'s optional in-tx `flow` write)
- Test: `server/test/coord-db.test.ts`, `server/test/run-close-switch.test.ts`, `server/test/limit-samples-store.test.ts`,
  `server/test/writers-map*.test.ts` (whatever follows the count), new `server/test/flows-gate-store.test.ts`

**Interfaces:**
- Consumes: Task 1's `FlowEntryDecision`, `RaiseItemInput`.
- Produces: `FlowEntryWriteInput` gains `{ kind: 'raise'; item: RaiseItemInput }`; `FlowOutcomeRow.gateItemId: number | null`;
  `recordFlowEntryInTx(db, mail, row, entry): FlowEntryWrite` (no `tx` of its own; `recordFlowEntry` wraps it);
  `flowGateOfItem(db, itemId): FlowsRead<{ program: string; flowId: number; version: number; blockId: string } | null>`;
  `flowEntryFacts` fills `openGateItems` (rows with `gateItemId` whose item is `open` or `checking`);
  `CoordStore#tickWithMail(id, answer, now, queue, renewal?, flow?: (db) => void)`.

- [ ] **Step 1: failing tests.** `ledgers-store` (the existing raise tests' file): `raiseItemCheckedInTx` and `raiseItem`
  throw on a decide item with 1 option and with 7, and store one with 2 and 6.
  `flows-gate-store.test.ts`: a `raise` write makes one `operator_items` row (kind decide, class
  O8) and one `flow_outcomes` row with `gateItemId` = the item and entry `raised approval item <id>`, in one transaction (a
  forced throw in the item insert leaves neither); a keyed repeat answers `repeat` and raises nothing; `flowGateOfItem`
  answers the gate for that item and null for another item; `openGateItems` lists it while open, not once dismissed.
  `coord-db.test.ts`: the new migration's slot (found by `ADD COLUMN gateItemId`, one `toBe` on the measured slot), its exact
  statements, and an upgrade from the slot before with existing `flow_outcomes` rows (they read `gateItemId` NULL).
- [ ] **Step 2:** run them red.
- [ ] **Step 3:** implement; follow the count in the tests the count moves.
- [ ] **Step 4:** run green, typecheck.
- [ ] **Step 5:** commit `feat(flows): the gate item link and the raise in one transaction (Kit wave 16)`.

### Task 3: the outcome door

**Files:**
- Modify: `server/src/flows/outcomeRoute.ts` (deps gain `prOf: (sessionId: string) => PrGateRead`; the raise),
  `server/src/coord/routes.ts` (wires `prOf` from the registry row and `watcher.currentPrStates()` through
  `sessionPrOf`)
- Test: `server/test/flows-outcome-route.test.ts`, `server/test/flows-outcome-live.test.ts`

**Interfaces:**
- Consumes: Task 1's `decideOutcome(..., pr)`, Task 2's `recordFlowEntry` raise.
- Produces: door answer unchanged in shape (`{ ok, id, next, wouldSend, entered, repeat? }`); `entered`
  `raised approval item <id>`.

- [ ] **Step 1: failing tests.** A pr-state report: the door reads the current work run's session and asks `prOf` once;
  `merged` records the row; `open` answers 409 and writes nothing; a planned run with no session answers 409
  `no current work run` (Review Focus 3); `unreadable` answers 503. The `prOf` stub counts calls, and a test asserts no
  `ccd`/`gh` exec ran. Live: a report into an approval gate with a key raises one item and the answer's `entered` names it; the
  same keyed report again answers `repeat: true` and the item table still holds one (Review Focus 4); a second report with
  another key answers `held open-item <id>`; Shadow raises nothing and records `shadow`.
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green, typecheck.
- [ ] **Step 5:** commit `feat(flows): the outcome door measures a PR-state gate and raises an approval item (Kit wave 16)`.

### Task 4: the tick passes the gate

**Files:**
- Modify: `server/src/coord/ledgersRoutes.ts` (`tickItem`, `tickNow`), and the prefix/PR deps it needs from
  `registerLedgerOperatorRoutes`'s caller in `coord/routes.ts` if not already reachable (no `server.ts` edit: if the
  registration lives there, mail the holder of claim 10896 a peer packet first and tell the coordinator; note b of mail
  62719: reach the flow store through the coord store the routes already get)
- Test: new `server/test/flows-gate-tick.test.ts`

**Interfaces:**
- Consumes: Task 1's `decideGatePass`, `decideEntry`; Task 2's `flowGateOfItem`, `recordFlowEntryInTx`, `tickWithMail(…, flow)`.

- [ ] **Step 1: failing tests.** Ticking a gate item with `approved` settles it (`done`, in the tick's own transaction, D-9735)
  and mails the coordinator the gate form of the tick mail (the item is settled, there is nothing to confirm or return), and
  writes one `flow_outcomes` row (block the gate, outcome `approved`, byId `operator`, clientKey `gate-item-<id>`);
  Live with `next` an instruction block also queues one `flow-step` mail; an answer not among the outcomes is 400 and the item
  stays open; a double tap is `not-open` and writes no second row (Review Focus 2); an unreadable pinned version refuses 503
  and ticks nothing (Review Focus 1); an ordinary item's tick is unchanged (the existing ledgers tick tests stay green); the
  call-order pin in `ledgers-operator-routes.test.ts` stays green (no await added).
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green, typecheck.
- [ ] **Step 5:** commit `feat(flows): the operator's tick passes an approval gate (Kit wave 16)`.

### Task 5: the PWA's words

**Files:**
- Modify: `pwa/src/flows/flowWords.ts` (`raised approval item <id>` → `asked you (item <id>)`; the shadow verdict
  `raise approval …` says Live would ask you and that in Shadow nothing is raised, so the coordinator reports the step
  after the gate; `hold approval … outcomes=<n>` says the gate has more outcomes than an item offers)
- Test: `pwa/test/flow-words*.test.ts` (the existing one), and a Waiting on you test pinning that a decide item's tap sends
  the option text as `answer` (Review Focus 5; if it does not, stop and mail the coordinator)

- [ ] Steps: red, implement, green, `cd pwa && ccrc test -- npx tsc --noEmit`, commit
  `feat(flows): the Flows page says when the engine asked you (Kit wave 16)`.

### Task 6: the carried review fixes

**Files:**
- `server/test/coord-db.test.ts` (5184 A2): the Kit wave 15 `flows-engine` migration's seed-found slot pin (found by
  `VALUES ('flows-engine', 'shadow', 0)`), its exact-statement pin, and an upgrade case from the slot before with existing
  `flow_outcomes` rows (they read `entry 'shadow'`, `clientKey` NULL), beside the `ask-class` and `overlord-research` blocks.
- `pwa/test/shadow-lanes-section.test.tsx` (5184 A3): retitle the cases that say "listed last" but are not; add one case like
  ask-class's: the flows-engine row draws its legend and notes, its Live confirm sheet carries its extra line, and a 409
  `shadow-record-short` is said in the card's words.
- `server/test/run-close-switch.test.ts` (5215 A2): reword the comment so no slot reads as kept on a rewind.
- 5184 A4 (`overlordStartPass.ts`): NOT touched. This wave's gates do not touch that pass, and claim 10892 holds the file;
  the wave-done says so.

- [ ] Steps: each test red first where it adds a pin (mutate the migration text in memory to see the exact-statement pin
  fail), green, commit `test(flows): pin the engine migration and the flows-engine row; carried review fixes (Kit wave 16)`.

### Task 7: the coordinator reference and the task note

**Files:**
- Modify: `ccd/coordinator-skill/references/` (the file wave 15 taught `key` in): reporting a PR-state gate (no evidence;
  the server reads the PR), and that an approval gate is the operator's tick, never a report. No pinned SKILL.md clause changes.
- Create: `docs/superpowers/programs/kit/flows-w4b.md` (what the ledger learns: the gates, D-9709 to D-9713, A4 left,
  CLAUDE.md's outcome-door sentence owed a "PR-state gate" clause by the holder of claim 10896 or the ledger PR).

- [ ] Commit `docs(flows): the coordinator reference for the two gates; wave 16 task note`.

## The coordinator's rulings (mail 62719, 2026-12-14)

1. **PR-state in Shadow and Live alike (D-9709):** yes, as written.
2. **The approval item:** a decide item, O8, recommended 0, for 2 or more outcomes; a `do` item for one outcome; a hold for
   more than `ITEM_OPTIONS_MAX`; `checkRaise` enforces the door's option count (Decision 2).
3. **The shadow floor stays sends-only (Decision 4):** yes.

Notes a to d are folded in above: the shadow words (Decision 2, Task 5), the tick door's dependencies (Task 4), the tick
as the operator's act (Decision 2, Task 1), and one push when the build is complete.

## Claims and peers

Read 2026-12-14: `server/src/coord/overlordStartPass.ts` (10892, run 5974) is held and not touched. `server/src/server.ts`,
`CLAUDE.md`, `server/test/box-token-census.test.ts` (10896) and `shared/refusal.ts` (10898), held by run 5963, are not
touched by this plan. Every other path above is claimed before its first edit.

## Deviations found

- **D-9709:** the PR-state gate's check runs in Shadow and Live alike; it is a read of a measured phase, not an act. Shadow
  governs only acts (an approval item's raise, the next step's mail).
- **D-9710:** an approval gate reached only from a protocol step is never raised by the engine; a PR-state gate is passed by
  the coordinator reporting it, checked against the measured phase. Spec §5 does not say how a gate is reached.
- **D-9711:** a PR-state gate naming `open` passes on a measured `open` or `draft`; `merged` passes on `merged` only.
- **D-9712:** the approval item is a decide item of class O8 (the operator kept the call), its options the gate's
  outcomes in the flow's order, its recommendation the first outcome with the reason that ccrc does not judge the step; a
  gate with one outcome raises a `do` item of class O8 instead, whose tick passes that outcome.
- **D-9713:** one open approval item per programme and gate; a second report into the gate while one is open or checking is
  held (`held open-item <id>`).
- **D-9714:** an approval gate with more outcomes than an item offers (`ITEM_OPTIONS_MAX`, 6) raises nothing: Live holds it
  `held too-many-outcomes <n>`, and the server's raise check refuses a decide item outside 2 to 6 options, as the item door
  does.
- **D-9735:** the operator's answer to an approval gate is final (the controller's ruling R11, from the final whole-branch
  review). The tick settles the gate's item in its own transaction, through the item move's one writer (`settle`, actor
  ccrc, `checking` to `done`), so a coordinator `return` or `confirm` on it answers `not-open` and nothing is left for the
  coordinator to confirm. The settle comes BEFORE the next entry's row is recorded, and the next entry is decided against the
  engine as it stands once the item is settled (`entry.ts#engineAfterSettling`), so a gate whose chosen outcome leads back to
  itself raises a fresh item (review 6019 F1; it first held `open-item` on the very item being answered and left the flow with
  no item to answer). Why: left in `checking`, a `return` reopened the item and a re-tick
  with another answer hit the gate row's key and answered 503 for good, and `checking` counted as an open item for D-9713,
  so a flow that loops back to the gate (the default flow does) held `open-item` until a confirm no skill step asked for.
  Scoped to gate items: every other item keeps open, checking, confirm or return. The settle sends no mail of its own; the
  tick's mail already tells the coordinator. The tick's gate row is keyed `#gate-item-<id>`, outside the coordinator's key
  grammar, so no report can take it first.
- **D-9740:** the PR-state gate's read has a fourth answer, `standing` (the worker's final review, "M1"; review 6019 F3). A
  session that is read and has no PR to measure (a main checkout, a registry row that is absent, or an id the registry cannot
  hold) answers `409 conflict` with the reason, because a retry does not change it; an unreadable registry stays `503
  unavailable`. An absent row, a bad id and a session with no PR therefore moved from 503 to 409, while `found`, `absent` and
  `bad-id` stay distinct in `flows/prGateRead.ts#prGateReadOf` and nothing folds them. Decision 1's earlier "Three answers" is
  superseded.
