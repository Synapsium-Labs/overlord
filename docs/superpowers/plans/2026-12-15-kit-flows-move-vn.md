# Kit wave 17 (Flows): Move a programme to a newer flow version

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the operator moves a running programme from the flow version it pins to a newer published version of the same
flow, after a preview of what changes. Every earlier pin stays readable, and the run is untouched. The wave also clears the
review findings and the follow-ups that wave 16 left open.

**Architecture:** the first pin stays where wave 2 writes it, in `programs.flowId`/`flowVersion`, written once by the
programme row's creator. Each later pin is one row of a new append-only table, `flow_pin_moves`, written by one store
function. The current pin is read through one SQL spelling: the newest move, else the first pin. A pure L1 module,
`server/src/flows/move.ts`, decides the preview, where the programme lands and whether the move is allowed. One
session-gated door does both acts: without `apply` it previews, and with `apply: true` it moves, behind the account gate's
step-up. The move writes no run.

**Tech Stack:** TypeScript, Fastify, `node:sqlite` (`coord.db`), React (PWA), vitest.

**Spec:** `docs/superpowers/specs/2026-11-19-flows-design.md`: §3 anti-goals, §4 Pin, §10's placement of Move to vN, and §13
Q1 (the operator's ruling of 2026-11-25). The plan builds on `plans/2026-11-19-flows-w2.md` (the pin), `plans/2026-11-20-flows-w3a.md`
(the position read) and `plans/2026-12-14-kit-flows-w4b-gates.md` (the gate item linked to a pinned version).

## Global Constraints

- **R7:** no home is edited. Every test uses fixture HOMEs; nothing goes live on the fleet.
- **Flows §3 anti-goals:** a flow edit never changes a running programme. Publishing moves no programme; only the
  operator's move does. There is no second writer of a run's state, and no new exec surface.
- **Kit spec §9 anti-goals** hold unchanged; nothing here touches a kit, a launch or a credential.
- **One writer per fact.** `flow_pin_moves` has one INSERT (`flowsStore.ts#recordFlowMoveInTx`) and no UPDATE or DELETE.
  `programs.flowId`/`flowVersion` keep their one writer (`programmeLifecycleStore.ts#mintInTx`) and are never updated. The
  current pin is read through one SQL spelling (`flowPinSql.ts#CURRENT_FLOW_VERSION_SQL`), which both
  `flowsStore.ts#readProgrammeFlowPin` and `flowProgrammes`' own SELECT use; the spelling is single, not the reader.
  The position read (`position.ts#flowPositionOf`) stays the one reader of where the run machine places a programme.
- **Decide in L1, act in L4.** `flows/move.ts` and `flows/doors.ts` are pure; `flows/routes.ts` reads, asks, writes and answers.
- **The door** is the operator's: session-gated when sign-in is armed, behind the account gate (`cap: null`), and no box
  token. A session never moves a programme.
- **Wire is additive, and absence permits:** every new field is optional on the reader.
- **A coord.db migration, positional:** take the next free slot on `origin/main` when it is written (main is at 175, and
  desktop-polish run 6033 is writing 176, so expect 177). Re-measure it at every land-sync with
  `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`.
- **Do not edit `ccd/coordinator-skill/`.** The coordinator changes its references in its own rules-only pull request.
- **Nothing private** in this public repository: fixtures use `programme-a`, `lane-a`. Every test and typecheck runs
  through `ccrc test --`, vitest with `--maxWorkers=2`.

## Decisions

### Decision 1. The pin history: the first pin, then appended moves (D-9752)

`programs.flowId` and `programs.flowVersion` remain the programme's **first** pin, written once in the row's first INSERT,
as wave 2 built it. A move appends one row:

```sql
CREATE TABLE flow_pin_moves (
  id INTEGER PRIMARY KEY, program TEXT NOT NULL, flowId INTEGER NOT NULL,
  fromVersion INTEGER NOT NULL, toVersion INTEGER NOT NULL,
  fromBlock TEXT, toBlock TEXT, picked INTEGER NOT NULL DEFAULT 0 CHECK (picked IN (0, 1)),
  byId TEXT NOT NULL, at INTEGER NOT NULL, noticeMailId INTEGER,
  CHECK (toVersion > fromVersion)
);
CREATE INDEX flow_pin_moves_by_program ON flow_pin_moves (program, id);
```

The current pin is `(programs.flowId, COALESCE(newest move's toVersion, programs.flowVersion))`. Why not update
`programs.flowVersion` on a move: the programme row's creator would then share the current pin with the move, a second
writer of one fact. Appending keeps each pin's writer single, and nothing is ever rewritten.

**What changes on purpose:** "a programme's pin is written once and never moves" becomes "a programme's first pin is
written once; only the operator's move changes the current pin, by appending". Task 1 pins what stays before Task 2
changes it, in a commit of its own.

**Rollback:** a build older than this wave ignores the table (`db.ts` rule 3), so it reads a moved programme at its first pin
until the box rolls forward. Nothing is lost, because the moves are still in the table. The task note says so.

### Decision 2. A move stays within the flow, and only goes forward

The move re-pins to a newer published version of the same flow (`to > from`); `flowId` never changes. A move to another
flow, or back to an older version, is not built. To undo a move, the operator publishes the old document again as a new
version and moves to it. Because `flowId` never changes, `flowPinnedBy`, `deleteFlow`'s refusal and `flowProgrammes`'
selection by `flowId` need no change.

### Decision 3. Where the programme is, and where it lands (D-9754)

The **current block** comes from two sources, each the owner of its fact:

1. **A reported block.** Take the newest record of this programme on this flow: its last outcome row
   (`lastFlowOutcome`, which already exists) or its last move row, whichever has the larger `at`. Use the block that record
   led to (an outcome's `nextBlock`, or a move's `toBlock`) when that block is a non-protocol block of the current
   version. The run machine cannot see such a block, so a report is the only fact about it.
2. **Otherwise, the run machine's block.** Use the position read's block (`flowPositionOf`), which may be null. A protocol
   block is the run machine's to place (spec §5), so a report that led into a protocol step defers to the position read.

**The landing** in version N:
- a **reported** non-protocol block with the same id in N **maps** to it;
- a **reported** block that N lacks: the operator **picks** any block of N before the move (`picked: 1`);
- a **run** source (or none): the landing is the position read on N (`flowPositionOf(N, facts)`). A protocol block is
  found by its **step**, because rule 3 gives every version exactly one block per step, though not the same ids. That is
  how "a programme on a protocol block always maps" holds. The block after `dispatch` is re-derived from N's own edge.

The move **enters nothing** and sends no step prompt. A brief or step already sent keeps its words; N's prompts apply
from the next block entered, which is the coordinator's next report or the run machine's next step.

### Decision 4. An open approval gate item refuses the move (D-9753)

While any approval gate item of the programme is open (`openGateItems`, wave 16's read, re-checked inside the move's
transaction), the move is refused with `409 conflict`: `item <id> waits on the approval gate <block> of version <M>:
answer or dismiss it, then move`.

**Why refuse rather than "settle on the version it was raised on":** that item's options and lines name version M's
blocks, and its tick decides the next entry from version M's document (`flowGateOfItem` reads the raising row's version).
Settling it after the move would enter a version M block, and send version M's prompt, under a version N pin. That breaks
"new prompts apply from the next block entered". Both acts are the operator's, so the refusal costs one tap and strands
nobody. In Shadow no item is ever raised, so the rule never blocks there.

### Decision 5. One door: preview, then apply behind the step-up

`POST /api/flows/:id/programmes/:slug/move` takes this body:
`{ from: number, to: number, current: string | null, block?: string, apply?: true }`.
It follows the backfill door's precedent (`POST /api/programmes/decisions` previews unless `apply`).

- **Without `apply`,** it asks the account gate with no step-up, writes nothing and answers `{ ok: true, preview }`. A
  move the decider would refuse answers that same refusal, so the console shows why before the operator confirms.
- **With `apply: true`,** it asks the gate again with the **step-up**, beside Publish and setting the default. A move
  changes which prompts a running programme is sent once the engine is Live, so it is at least the default's widening.
  The body binds what the operator saw:
  - the door refuses `superseded` when the current pin is not `from`;
  - it refuses `superseded` when the current block is no longer `current`, for example because a report arrived between
    the preview and the confirm;
  - it requires `block` exactly when the landing is a pick, and it must be a block of version N;
  - it refuses `block` when the landing maps or comes from the run machine.
- **Refusals reuse existing words**, so no `shared/refusal.ts` edit is needed:
  - `bad-request`: the body;
  - `not-found`: no such flow, the programme does not pin this flow, or version `to` is not published;
  - `conflict`: `to` is not newer, an open gate item (Decision 4), or the programme follows no flow;
  - `programme-ended` (`LEDGER_ROUTE_REFUSALS.programmeEnded`): an ended programme;
  - `superseded`: the pin or the current block changed since the preview;
  - `unavailable`: a read failed;
  - `auth-off` and `unauthenticated`: the account gate.
- The answer to apply is `{ ok: true, id, version: N, landing, notice: { mailId } | null }`.

**The preview** (`FlowMovePreview`) carries:
- the current block (id, title, source) or null;
- the landing: `maps`, `run` with N's position, or `pick` with N's blocks as options;
- every block present in both versions whose prompt text changed (`renderFlowPrompt(b, {}).text` differs), with its title
  and both texts;
- every block of the current version that N removes, with its title.

The prompt texts are the same flow text that `GET /api/flows/:id/versions/:version` already serves. The harness support
level that Q1's preview also names arrives with Flows W7 (Kit wave 20, spec §14.2) and is not built here.

### Decision 6. The move tells the coordinator (D-9755)

In the move's own transaction, the system-mail writer's body (`insertSystemMailTx`, through `FlowEntryMailPort`) queues one
notice. It goes to the programme's bound coordinator (`programmeLifecycleRow(slug).coordinator`), from `operator`, kind
`status`, subject `FLOW_MOVE_SUBJECT` (`'flow-move'`, `shared/flows.ts`, beside `FLOW_STEP_SUBJECT`), and rides no run, as
the tick mail does.

The body names:
- the move: programme, flow, version M to version N;
- the landing, as one of: `You are at step <id> (<title>).`, `Version N has no step <old>; the operator placed you at step
  <id> (<title>).`, or `Where you are is read from your runs: <why>.`;
- the rule that a step already sent keeps its words and that outcomes are reported against version N's steps from now on.

The row records the mail id in `noticeMailId`; a programme with no bound coordinator records none, and the answer says
`notice: null`.

**Ruled 2026-12-15 (coordinator, mail 63222, A):** the notice says where the programme now stands and nothing else. It
carries no step prompt, in Shadow or Live; the next block's prompt arrives by the normal entry rules when that block is
entered. A test reds if the mail is written outside the move's transaction: a failed move row leaves no mail, and a
failed mail leaves no move row.

Why a notice: the coordinator reports outcomes by block id. Without one, its next report on a block that N removed is
refused, and nobody tells it where it continues; the operator's pick would reach no one.

### Decision 7. A move is not a shadow lane of its own (D-9751)

Spec §13 Q1 says "the move is shadow-then-live, like the rest of the engine". The move is the operator's explicit act,
which is the anti-goal's own carve-out, and a shadow of an operator's act would record a re-pin nobody made. So the move
takes effect at once, and what it sends rides the existing `flows-engine` Shadow lanes row:
- in Shadow, nothing is sent from either version, and the record shows what version N would send;
- Live, version N's prompts are sent from the next block entered.

Only Decision 6's notice is mailed in both states. It reports the operator's act; it is not a flow step.

### Decision 8. Where the move shows

The Flows page's existing read, `GET /api/flows/:id/programmes`, carries each programme's pin history additively. Each row
gains `moves?: FlowMoveView[]`, oldest first, so its first pin is `moves[0].from`, or `version` when it never moved. The
page offers "Move to v<newest>" on a row whose `version` is older than the flow's newest published version.

The programme screen (`pwa/src/screens/ProgrammeCard.tsx`) shows no flow today, and its read (`usePrograms`) carries no
pin, so this plan adds nothing there. **Ruled 2026-12-15 (mail 63222, B):** the Flows page only this wave, with no new
field on the programmes read and no card line. The task note names the card's flow line as a follow-up.

## Review Focus

1. **A coordinator's report between preview and confirm** moves the current block: the confirm is `superseded` and writes
   nothing (Task 4).
2. **A move while a gate item is open, and a tick racing a move:** the move refuses inside its transaction, and the tick
   still settles on the raising version (Task 2, Task 4).
3. **A PR-state report whose PR read awaits while the operator moves the programme:** the outcome door's existing re-read
   of the pin answers `conflict` ("changed while its PR was read"). It must read the derived current pin, not
   `programs.flowVersion` (Task 2).
4. **The dispatch shadow and the outcome door after a move** read version N, not the first pin (Task 2).
5. **A version N that lacks the reported block, with the operator's pick of a protocol block or of `end`:** allowed,
   recorded `picked`, and the notice names it (Task 3).

---

## Tasks

### Task 1: characterization tests for what stays

**Files:** Test: `server/test/flows-pin.test.ts`, `server/test/flows-routes.test.ts`

- [ ] **Step 1:** add cases that pass today:
  - the first pin is written in the programme row's first INSERT, before the first run (a plan put with no run pins;
    `openRun`'s first run sees the pin);
  - publishing versions 2 and 3 of the pinned flow leaves `readProgrammeFlowPin` and the programmes read's `version` at 1;
  - re-opening a run after the default changed keeps the pin;
  - a work dispatch's `flow-brief:` shadow names the pinned version (`…@1`).
- [ ] **Step 2:** run `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/flows-pin.test.ts test/flows-routes.test.ts`;
  expect green on the unchanged code.
- [ ] **Step 3:** commit `test(flows): pin what stays when the pin becomes a history (Kit wave 17)`.

### Task 2: the pin becomes a history (the invariant's own commit)

**Files:**
- Modify: `server/src/coord/schema.ts` (the migration; the wave 2 comment saying the pin is "never updated"),
  `server/src/flows/flowPinSql.ts`, `server/src/flows/flowsStore.ts`, `server/src/coord/store.ts` (delegates),
  `server/src/coord/programmeLifecycleStore.ts` (the write-once comment), `shared/flows.ts` (`FlowMoveView`, `FLOW_MOVE_SUBJECT`)
- Test: new `server/test/flows-pin-history.test.ts`; `flows-pin.test.ts` (the case title "nothing moves it" becomes "only
  the operator's move moves it"); `coord-db.test.ts`; and whatever follows the migration count: `run-close-switch`,
  `limit-samples-store`, `writers-map*`, `secret-mask`, `overlord-autostart-store`, `overlord-consent-store`

**Interfaces:**
- Produces:
  - `CURRENT_FLOW_VERSION_SQL(alias: string): string`, the SQL expression of a programme row's current version;
  - `readProgrammeFlowPin(db, slug): FlowPin | null`, which now answers the current pin;
  - `flowProgrammes` answers `version` as the current version;
  - `readFlowMoves(db, slug): FlowMoveRow[]`, oldest first;
  - `recordFlowMoveInTx(db, mail: FlowEntryMailPort, row: FlowMoveWriteRow, notice: { toId: string; body: string } | null): FlowMoveWrite`
    and `recordFlowMove(...)`, the same wrapped in `tx`;
  - `type FlowMoveWrite = { kind: 'written'; id: number; noticeMailId: number | null } | { kind: 'superseded'; detail: string } | { kind: 'held'; itemId: number; blockId: string; version: number }`;
  - on the wire: `FlowMoveView = { from: number; to: number; fromBlock: string | null; toBlock: string | null; picked: boolean; at: number }`.

- [ ] **Step 1: failing tests** (`flows-pin-history.test.ts`, a real `CoordStore` on a fixture coord.db):
  - a move v1 to v3 makes `readProgrammeFlowPin` answer `{flowId, version: 3}`;
  - `flowProgrammes` answers `version: 3`;
  - `readFlowMoves` lists the one move;
  - `programs.flowVersion` still reads 1;
  - a second move v3 to v4 keeps both rows;
  - `flowPinnedBy` is unchanged;
  - the write refuses `superseded` when the current pin is not `fromVersion`;
  - it answers `held` when the programme has an open gate item, and writes nothing in either case;
  - a notice queues one mail and records its id;
  - a throw in the mail insert leaves no move row, and a move row the CHECK refuses leaves no mail (ruling A: red if the
    notice is written outside the move's transaction);
  - the CHECK refuses `toVersion <= fromVersion`;
  - a guard case scans `server/src` for SQL naming `flowVersion` and allows only `flowsStore.ts`, `flowPinSql.ts`,
    `schema.ts` and the row creator (`programmeLifecycleStore.ts`).

  For `coord-db.test.ts`: the new slot (found by `CREATE TABLE flow_pin_moves`), its exact statements, and an upgrade from
  the slot before that keeps existing pins.
- [ ] **Step 2:** run them; expect red.
- [ ] **Step 3:** implement. The migration's comment carries the count command. The transaction's re-checks are the
  current pin (by `CURRENT_FLOW_VERSION_SQL`) and the open gate items (the query `flowEntryFacts` uses for
  `openGateItems`, in one shared SQL constant).
- [ ] **Step 4:** green, then `test/flows-*.test.ts`, `test/run-routes.test.ts` and
  `ccrc test -- npx tsc --noEmit -p .`.
- [ ] **Step 5:** commit `feat(flows)!: the flow pin becomes a history: the first pin, then the operator's moves (Kit wave 17)`.

### Task 3: the move's deciders (L1)

**Files:**
- Create: `server/src/flows/move.ts`
- Modify: `server/src/flows/doors.ts` (`decideMoveBody`), `shared/flows.ts` (`FlowMovePreview`, `FlowMoveLanding`)
- Test: new `server/test/flows-move.test.ts`

**Interfaces:**
- Produces:
  - `type CurrentBlock = { blockId: string; source: 'report' | 'run' }`;
  - `currentFlowBlockOf(doc: FlowDoc, position: FlowPosition, led: string | null): CurrentBlock | null`;
  - `flowMovePreviewOf(i: { from: FlowDoc; to: FlowDoc; fromVersion: number; toVersion: number; current: CurrentBlock | null; positionOnTo: FlowPosition }): FlowMovePreview`;
  - `decideMove(i: { pinVersion: number | null; programmeState: string; published: readonly number[]; body: MoveBody; preview: FlowMovePreview; openGateItem: { itemId: number; blockId: string; version: number } | null }): { ok: true; toBlock: string | null; picked: boolean } | DoorRefusal`;
  - `flowMoveNoticeOf(i: { slug: string; flowId: number; from: number; to: number; preview: FlowMovePreview; toBlock: string | null; picked: boolean }): string`;
  - `decideMoveBody(body: unknown): { ok: true; from: number; to: number; current: string | null; block: string | null; apply: boolean } | DoorRefusal`;
  - on the wire:
    - `FlowMoveLanding = { kind: 'maps'; blockId: string; title: string } | { kind: 'run'; position: FlowPosition } | { kind: 'pick'; options: { blockId: string; title: string }[] }`;
    - `FlowMovePreview = { from: number; to: number; current: { blockId: string; title: string | null; source: 'report' | 'run' } | null; landing: FlowMoveLanding; changedPrompts: { blockId: string; title: string; before: string; after: string }[]; removedBlocks: { blockId: string; title: string }[] }`.

- [ ] **Step 1: failing tests**, one case per rule.
  - `currentFlowBlockOf`:
    - a led non-protocol block is `report`;
    - a led protocol block defers to the position;
    - a led id that is not in the document defers to the position;
    - with no `led`, it is the position's block as `run`;
    - with no `led` and a null position, it is null.
  - `flowMovePreviewOf`:
    - a `report` block kept by id `maps`;
    - a removed one is `pick`, with every block of N as an option;
    - `run` answers N's position, with a protocol block found by step when N renames its id;
    - a skill block whose skill changed is in `changedPrompts`;
    - an unchanged block is not;
    - a removed block is listed once.
  - `decideMove`, each refusal: `to <= from`, `to` not published, an ended programme, an open item, `from` not the pin,
    `current` not the preview's, a pick without `block`, a `block` that N lacks, a `block` on a mapped landing; then the
    pass for each landing kind.
  - `flowMoveNoticeOf` for each landing kind.
  - `decideMoveBody`: shape, integers, `apply` only `true`.
- [ ] **Step 2:** run red. **Step 3:** implement. **Step 4:** green and typecheck.
- [ ] **Step 5:** commit `feat(flows): decide a move's preview, landing and refusals in L1 (Kit wave 17)`.

### Task 4: the door, the census, and CLAUDE.md

**Files:**
- Modify: `server/src/flows/routes.ts`, `server/test/box-token-census.test.ts` (`FLOW_DOORS` gains
  `POST /api/flows/:id/programmes/:slug/move`; the describe's title and comment say ten), `server/test/auth-gate.test.ts`
  and `server/src/auth/gate.ts`'s header (the counts, re-measured), `CLAUDE.md`
- Test: new `server/test/flows-move-route.test.ts`

**Interfaces:**
- Consumes: Task 2's store functions, Task 3's deciders, `flowPositionOf`, `lastFlowOutcome`, `programmeLifecycleRow`.

- [ ] **Step 1: failing tests**, through `buildServer` and fixture homes.
  - The preview answers each landing kind and writes nothing. Apply moves:
    - the programmes read then shows `version: N` and `moves`;
    - the coordinator's notice is queued;
    - a later outcome report on a version N block is accepted, and one on a removed block is refused.
  - Each refusal from Task 3 arrives through the door with its word.
  - `superseded` when a report lands between the preview and the confirm (Review Focus 1).
  - An open gate item refuses with its id, and the tick on it still passes on its own version (Review Focus 2).
  - A dispatch after the move records `flow-brief:composed …@N` (Review Focus 4).
  - With sign-in armed: no session is 401, apply without the step-up is refused, and the preview takes no step-up. While
    sign-in is dark, both are `auth-off`. A box token alone never moves a programme.
- [ ] **Step 2:** red. **Step 3:** implement. Read in this order: the gate, the ids, the flow, the programme on this flow,
  the pin, both versions, the facts and the position, the newest records, the preview, the decision, the step-up, the one
  write. Nothing awaits between the reads and the write. Answer `superseded` and `held` from the write's re-checks.
- [ ] **Step 4:** edit `CLAUDE.md`'s Flows doors sentence:
  - name the new door; "All nine register" becomes "All ten register", and the five writes become six;
  - Publish, setting the default to a flow, and applying a move take the step-up, while a move's preview takes none.

  Then add the outcome door clause that wave 16 owed (its note §7): a PR-state gate is accepted only when the server's own PR
  read matches it, and while Live a report into an approval gate raises the operator's item. Run `box-token-census`,
  `auth-gate`, `rings/*` and `single-definition/*`; expect green.
- [ ] **Step 5:** commit `feat(flows): the operator's Move to vN door, preview then apply behind the step-up (Kit wave 17)`.

### Task 5: the Flows page

**Files:**
- Modify: `pwa/src/lib/api.ts` (`previewFlowMove`, `moveFlow`), `pwa/src/flows/FlowsScreen.tsx` (`ProgrammesOnFlow`),
  `pwa/src/flows/flowWords.ts`
- Test: `pwa/test/flows-screen.test.tsx`, `pwa/test/flow-words.test.ts`, the markup and control censuses

- [ ] **Step 1: failing tests:**
  - a row older than the newest version offers "Move to v<N>"; a row on the newest offers nothing;
  - the preview lists changed prompts (before and after) and removed blocks, and says where the programme lands;
  - a pick shows a `Select` of version N's steps, and Confirm is disabled until one is chosen;
  - Confirm sends `from`, `to`, `current`, `block` and `apply: true`;
  - a `step-up` answer shows the editor's `ConfirmItsYou` note, as Publish does;
  - a refusal shows the server's detail;
  - a moved row shows its history ("Moved from v1 to v3, at <step>").
- [ ] **Step 2:** red. **Step 3:** implement with the screen's existing `Section`, `Button`, `Select` and words.
  **Step 4:** green, then run `cd pwa && ccrc test -- npx tsc --noEmit`.
- [ ] **Step 5:** commit `feat(flows): Move to vN on the Flows page, with its preview (Kit wave 17)`.

### Task 6: the carried server fixes

**Files:**
- `server/src/coord/ledgersRoutes.ts` (M1, M8, R9)
- `server/src/flows/routes.ts` and `shared/flows.ts` (M2)
- `server/src/flows/outcomeRoute.ts` and `server/src/flows/prGateRead.ts` (M5 comments)
- `server/src/coord/overlordStartPass.ts` (A4)
- `server/src/server.ts` (R9's call site)
- Tests: `flows-gate-tick`, `flows-outcome-live`, `flows-outcome-route`, `flows-routes`, `ledgers-operator-routes`, and
  the start pass's test

The fixes:
- **M1:** a pure `gateItemNotOpenDetail(state: ItemState, id: number, verbed: string): string | null` in
  `flows/gatePass.ts`:
  - `open` answers "the operator answers it, and it settles on their answer";
  - `done` answers "the operator answered it, and it settled on their answer" (review 6027 M1: "cannot be withdrawn" read
    wrong on an answered item);
  - `withdrawn` and `dismissed` answer null, so the door says the generic sentence, because nobody answered them.

  Test cases for each of the four states, through `confirm`, `return` and `withdraw`.
- **M2:** `lastOutcome.by?: 'operator' | 'coordinator'` on the wire. It is set where the read maps the row
  (`byId === 'operator'`), its one reader. Correct the field's comment, which says "its coordinator reported", to "the
  newest outcome recorded against this flow: a coordinator's report, or the operator's tick on a gate". Tested after a gate
  tick.
- **M3:** a `flows-outcome-live` case through `buildServer` with a watcher whose `currentPrStates()` holds the session's
  phase, which passes over the registry's persisted phase (red when `routes.ts` drops `watcher?.currentPrStates()`).
  Reword the no-exec test: the recorder holds no `ccd` or `tmux` argv, and a `gh` call never reaches it, because the test
  runner's guard (`server/test/helpers.ts#guardRunner`) throws first, so a stray `gh` shows only in the answer's status.
- **M6:** the self-arrow fixture's gate is reachable from `start`, and `validateFlow` answers `[]` for it.
- **M7:** a keyed PR-state report repeated with an unchanged reading answers `repeat: true` and writes nothing.
- **Owed test:** a keyed report held `open-item <id>`, repeated, answers `repeat: true` with the held words and no second
  row.
- **M8:** `tickPlan` hands its `flowGateOfItem` read to `gatePassOf`, so a tick reads the gate once.
- **R9:** the item a tick's gate pass raises carries its push. The operator routes' deps gain the optional
  `itemBound?: (item: RaiseItemInput) => BoundOf`; `server.ts` passes the one `coord/routes.ts` builds (expose it from
  `registerCoordRoutes`' return rather than building a second one); and `gatePassOf` hands it to `recordFlowEntryInTx`.
  Test: a tick that raises a fresh item records a bound push row.
- **A4:** when the start pass's record refuses, its `acted` answer carries the writer's detail
  (`{ act: 'none', why: 'not-recorded', detail }`), so a reader of the pass sees why. The `unreadable` case is pinned.
  Ruled right (mail 63222, D); the test asserts the detail's text, so it reds under a mutant that drops it.
- **M5 (code):** the `outcomeRoute.ts` comment no longer says the facts are read once (the entry re-reads them after the
  await). `prGateRead.ts`'s `found` with no PR names only a main checkout as standing, and drops "or has not opened one": a
  workspace with no PR reads as phase `unchecked` (`fleet.ts#sessionPrOf`), which is a `measured` answer, never `standing`.

- [ ] Steps: red where a test is added, implement, green, typecheck. Commit
  `fix(flows): wave 16's review minors, the tick-raised item's push, and the start pass's detail (Kit wave 17)`.

### Task 7: the carried PWA and document fixes, and the task note

**Files:**
- `pwa/src/lib/refusalWords.ts` (M4: `LEDGER_REFUSAL_TEXT` sentences for the tick's 400 `answer one of: …` and its
  `conflict`), `pwa/src/ledgers/ItemView.tsx` (M5: the "or write their own" comment), `pwa/src/flows/FlowsScreen.tsx` and
  `flowWords.ts` (M2's console half: a `lastOutcome` with `by: 'operator'` reads "You answered <gate> → <outcome>", never
  "Last reported"; absent `by` reads as before), and their tests
- Create: `docs/superpowers/programs/kit/flows-move-vn.md`, the task note: what changed, the migration, the tests,
  D-9751 to D-9755, the rollback reading, and the programme card's flow line as a follow-up (ruling B). It also lists
  each M5 correction to wave 16's documents (file, line, what it should say), which the coordinator folds into its ledger
  pull request (**ruled 2026-12-15, mail 63222, C:** this branch edits neither
  `docs/superpowers/plans/2026-12-14-kit-flows-w4b-gates.md` nor `docs/superpowers/programs/kit/flows-w4b.md`):
  - the plan: `decideOutcome`'s signature with `prRunId`; the key as `#gate-item-<id>`; `tickWithMail`'s
    `flow?: (item: ItemRow) => void`; the D-number range D-9709 to D-9714, D-9735 and D-9740;
  - the note: "In short" states the `standing` answer's 409 beside the 503.

- [ ] Steps: red, implement, green, `cd pwa && ccrc test -- npx tsc --noEmit`. No commit carries a `Ledger-Edit` trailer.
  Commit `docs(flows): wave 17 task note (Kit wave 17)`.

## Claims and peers

Read 2026-12-15:
- **Free:** `CLAUDE.md`, `server/test/box-token-census.test.ts`, `server/src/server.ts` and
  `server/src/coord/overlordStartPass.ts`.
- **Desktop-polish run 6033** (claims 10936 and 10937, writing migration 176) holds `server/src/coord/schema.ts`,
  `server/src/coord/store.ts` and `server/test/coord-db.test.ts`. A peer packet goes to that holder before the first edit
  of each.
- **Wave 16's worker** (claim 10929, run 5990, merged) holds `server/src/flows/prGateRead.ts`; it is claimed once it
  lapses, or after a peer packet.

Every other path is claimed before its first edit.

## Deviations found

- **D-9751:** the move is the operator's act and takes effect at once. It has no Shadow lanes row of its own; what it
  sends rides the existing `flows-engine` row (Decision 7). Spec §13 Q1 says "shadow-then-live".
- **D-9752:** the pin history is the first pin, still in `programs` and written once, followed by an append-only
  `flow_pin_moves`. The current pin is read through one SQL spelling, `CURRENT_FLOW_VERSION_SQL`, and
  `programs.flowVersion` is never updated (Decision 1).
- **D-9753:** a move is refused while an approval gate item of the programme is open, rather than letting the item
  settle on the version that raised it (Decision 4).
- **D-9754:** the current block is the reported block when it is not a protocol step, and otherwise the run machine's
  position. A protocol block maps by its step, not its id, since versions may name the same step differently
  (Decision 3). Because the step has two sources (a report or the runs), an apply binds four things the preview showed:
  the step, its source, the mapping kind and its target. The plan's Decision 5 bound the step id alone (review 6058 F1).
  A second departure from §13 Q1: a non-protocol step the runs place the programme at (the step after `dispatch`) is
  derived again from the newer version's own edge, and is never mapped by id or picked, even when that version lacks
  the id (Decision 3; review 6085 A-3).
- **D-9755:** the move mails the programme's bound coordinator a notice of where it now stands (Decision 6). The spec
  names no notice. The notice is worded in one of four ways. Decision 6 named three, and the fourth, for a step the runs
  place it at, was added in this wave (review 6058 A7).
- **D-9756:** the plan named the move's mapping `landing` (type `FlowMoveLanding`). In the PWA `landing` is the
  landing line's word, held to one reader by the PWA's one-owner guard (D-7481), so the field is `mapping` and the type
  `FlowMoveMapping`, the spec's own verb (§13 Q1: the current block maps by id).
