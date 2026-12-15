# Kit wave 16: the Flows engine's two gates (Flows W4b)

Plan: `docs/superpowers/plans/2026-12-14-kit-flows-w4b-gates.md` (Decisions 1 to 5, tasks 1 to 7).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§5, the engine). It builds on wave 15's note, `flows-engine-live.md`.

## In short

Two gates that the outcome door used to refuse now do something.

- **A PR-state gate** is passed by the coordinator reporting it, with no evidence. The server reads the PR phase ccrc
  already measured for the programme's current work run and accepts the report only when it matches the gate (`open` passes on
  open or draft, `merged` on merged). The row records `pr #<n> <phase>`. A mismatch, or a programme with no current work run
  with a session, is a 409; an unreadable reading is a 503. This holds in Shadow and Live alike, because it reads a measured
  phase and acts on nothing.
- **An approval gate** is the operator's. The door still refuses a coordinator's report of it. While the `flows-engine` row is
  Live, a report that leads into an approval gate raises one Waiting on you item (a decide item for 2 to 6 outcomes, a do item
  for one), and the operator's tick passes the gate, records it, enters the next step and settles the gate's item, all in the
  tick's own transaction (D-9735, R11): the answer is final, so the item is neither confirmed nor returned by the coordinator
  (both answer `not-open`), and a flow that loops back to the gate, a gate whose outcome leads to itself included, raises a
  fresh item (the item is settled first and the next entry is decided against the engine as it stands after the settle). A gate
  with more than 6 outcomes raises nothing and is held `too-many-outcomes <n>`.

Nothing here writes a run. In Shadow nothing is raised and nothing is sent. Because nothing is raised in Shadow, **an approval
gate never passes in the record while the row is Shadow**: the coordinator reports the block after the gate itself once the
operator has answered by hand. A shadow gate that stays where it is is not a fault. The Flows page says what Live would ask.

## 1. What changed

| Where | What |
|---|---|
| `shared/flows.ts` | `gatePrPasses` (the match: `merged` wants merged, `open` wants open or draft), `PrGateRead` (`measured`, `no-run`, `standing`, `unreadable`, never folded), `enteredRaised` (`raised approval item <id>`) |
| `shared/ledgers.ts` | `ANSWER_NOTE_JOIN` and `answerChoiceOf`: the one grammar for a decide answer that carries a note. The PWA writes it, the gate reads the choice before the note join. `ItemView.approvalGate` (additive, `true` on a gate's item, absent elsewhere, from an older server and when the link cannot be read) and its one reader `isApprovalGateItem` (review 6019 A3) |
| `server/src/flows/outcome.ts` | `decideOutcome` takes the server's PR read and the run it was read for: an approval gate is refused (409, the operator answers it); a PR-state gate with a read is matched, with `unavailable` for an unreadable one, and a mismatch names the run (`the PR of run 12 is open (#40); the gate wants merged`); `refusedBeforePrRead` runs the verdict's own checks up to the match, so the door reads no PR for a report that is refused anyway; `wouldSendOf` says `raise approval <block> options=...` or `hold approval <block> outcomes=<n>` |
| `server/src/flows/entry.ts` (L1) | `decideEntry` for an approval gate as `next`: Shadow `shadow`; Live `held too-many-outcomes <n>`, `held open-item <id>`, `key-required`, or a `raise`. `entersStep` now counts an approval gate. The facts carry `openGateItems`. `engineAfterSettling` drops the item being ticked from them, so the tick decides its next entry as the engine stands once that item is settled |
| `server/src/flows/gatePass.ts` (new, L1) | `approvalItemOf` builds the operator's item (class O8, first outcome recommended, no action); `decideGatePass` reads the operator's answer against the gate's outcomes |
| `server/src/flows/flowsStore.ts` | `recordFlowOutcome` writes `gateItemId`; `recordFlowEntry` takes a `raise` (the item and the row in one transaction, the push reach in it when given); `recordFlowEntryInTx` is its body for a caller holding the transaction; `flowGateOfItem`; `flowEntryFacts` reads the open gate items; a gate with an item still waiting is held inside the write |
| `server/src/flows/outcomeRoute.ts` | for a PR-state gate, screens the report (`refusedBeforePrRead`), reads the facts, then calls `prOf` once for the current work run's session, then re-reads the facts after the await for the entry; a throw from `prOf` is a 503; a raise carries the push `itemBound` |
| `server/src/flows/engineRead.ts` (new, L4), `entry.ts#entryWriteOf`, `prGateRead.ts` (new, L1) | the one engine-state reader and the one decision-to-write mapping both doors call (the outcome door and the tick door, which had drifted on a programme not found); the PR read's four answers. The outcome door asks ownership and the pin again after the PR read's await. The tick settles the gate item (D-9735) and keys its row `#gate-item-<id>` |
| `server/src/coord/schema.ts` | the migration below |
| `server/src/coord/store.ts` | `recordFlowEntry` takes the outbox's bound write; `recordFlowEntryInTx`; `flowGateOfItem`; `tickWithMail` takes an optional flow write that runs after its mail inside its transaction |
| `server/src/coord/ledgersStore.ts` | `raiseItemCheckedInTx` refuses a decide item outside 2 to `ITEM_OPTIONS_MAX` options, as the item door does |
| `server/src/coord/ledgersRoutes.ts` | the tick door asks `flowGateOfItem`; for a gate item it reads the pinned version (unreadable or missing is 503, nothing ticked), decides the pass (an answer that is no outcome is 400), decides the next entry against the engine as it stands after the settle, and hands `tickWithMail` the write, which settles the item first and then records the entry. A coordinator's confirm or return on a gate item is refused `not-open` with a detail true of an answered and of a still-open item (review 6019 A2). `viewOfItem`, the one builder of an item's view, sets `approvalGate` from the one gate read `flowGateOfItem` (review 6019 A3) |
| `server/src/coord/routes.ts` | builds `prOf` over the one reader `fleet.ts#sessionPrOf`, and `itemBound` for the raise |
| `pwa/src/flows/flowWords.ts`, `FlowsScreen.tsx` | `asked you (item <id>)`; `flowWouldWords` says a raise verdict as an ask that Shadow does not make, and a hold verdict as a gate with too many outcomes |
| `pwa/src/ledgers/ItemView.tsx` | the decide answer is the option text, and with a note the option, `ANSWER_NOTE_JOIN` and the note (the shared constant); a gate's item (`isApprovalGateItem`) offers its outcomes and no "Your own answer", since its tick refuses any other text |
| `ccd/coordinator-skill/references/api.md` | NOT in this PR. The reference is a rules file, and the review judge's `rules-mixed` rule lets a PR that changes one change nothing else. Its sentences (how to report a PR-state gate, that an approval gate is the operator's and its item settles on the tick, what Shadow does to it) follow in a separate rules-only PR the coordinator lands after this one (no number yet), so their absence here is not a gap. `SKILL.md` is untouched |

## 2. The migration

One entry: `ALTER TABLE flow_outcomes ADD COLUMN gateItemId INTEGER`, and the partial unique index `flow_outcomes_gate_item`
on it where set. It was written as slot 174; `origin/main` then took 174 (the unattended-step lane, #4943), so the absorb
before the push moved it to 175. The slot is **the next free slot at land time (re-measured)**: whoever lands later
renumbers its own entry, its pins and the undo chains. The comment in `schema.ts` carries the count command. An older build ignores the column (`db.ts` rule 3). The link is a
column, not words in `entry`, so no reader parses a words column.

## 3. Tests and what they pin

| Test file | What it pins |
|---|---|
| `server/test/flows-gate-pass.test.ts` (new) | `approvalItemOf` for 1, 2, 6 outcomes (do item, decide item, the most an item holds), and a throw for 7 or none; `decideGatePass` passes an outcome, refuses any other answer and names the outcomes, passes a choice with a note, passes a one-outcome gate on any note; the outcome count at entry (R1) |
| `server/test/flows-gate-store.test.ts` (new) | the raise: one decide item and one row linked by `gateItemId`; a forced throw leaves neither; a keyed repeat raises nothing; `recordFlowEntryInTx` joins the caller's transaction and refuses without one; `flowGateOfItem`; `openGateItems` while open; `tickWithMail`'s flow write rolls the tick back on a throw; a raise into a gate with an item waiting is held inside the write |
| `server/test/flows-gate-tick.test.ts` (new) | the tick on a gate item: Live passes, mails the coordinator and sends the next step; Shadow records `shadow` and sends nothing; an answer that is no outcome is 400; a double tap is `not-open` with no second row; an unreadable or missing pinned version is 503 with nothing written; a one-outcome gate passes on a note; a protocol step is observed; an ordinary item's tick is unchanged |
| `server/test/flows-gate-tick.test.ts` (final review) | the settle (D-9735): after a gate tick the item is `done`, a coordinator `return` and `confirm` answer `not-open`, a second tick answers `not-open` (never 503), a flow looping back to the gate sees no open gate item, a forced gate-row conflict answers 503 and writes nothing (item open, no row, no mail), a refused tick (the programme ended) writes no gate row, and an ordinary item still goes open, checking, confirm or return |
| `server/test/flows-gate-tick.test.ts` (fix round 1) | a gate whose chosen outcome is an arrow back to itself raises exactly one fresh item, the tick row records it (`gateItemId`, `raised approval item <id>`) and the fresh item can be ticked on (F1); the same in Shadow records `shadow` and raises nothing; a coordinator's confirm or return on a still-open gate item and on an answered one answers `not-open` with a detail true of both (A2); a gate item's view carries `approvalGate: true`, an ordinary item's no such key, in `GET /api/items/:id` and `GET /api/waiting` (A3) |
| `server/test/flows-pr-gate-read.test.ts` (new, final review) | `prGateReadOf`: a found row with a PR is measured, a main checkout, an absent row and a bad id are `standing` (409 with the reason), an unlistable or unmeasurable registry is `unreadable` (503); `decideOutcome` answers each |
| `server/test/flows-entry.test.ts` (final review) | `entryWriteOf`, each arm: the one mapping from a decided entry to the store's write input, shared by both doors |
| `server/test/flows-entry.test.ts` (fix round 1) | `engineAfterSettling`: the ticked item leaves the open gate items (so the gate raises afresh), every other item stays (so it still holds), Shadow is untouched (F1) |
| `server/test/flows-gate-pass.test.ts` (final review) | the item title is cut by code points (an emoji at the cut); the tick's key `#gate-item-<id>` is outside the coordinator key grammar |
| `server/test/flows-outcome-live.test.ts` (final review) | ownership lost and the pin moved during the PR read each refuse and write nothing; Shadow's raise verdict adds nothing to the shadow floor |
| `server/test/flows-outcome-live.test.ts` (fix round 1) | through the real `buildServer` with the `recorder()` rig: a PR-state report passes on the registry's persisted phase and the recorder holds no argv from it (no ccd, tmux or gh; red when the wiring runs a ccd verb), a mismatch names the run, and a keyed retry after the PR changed phase is 409 (phase, or the key naming another report), not `repeat`, and sends nothing a second time (F2, A5, A11) |
| `server/test/flows-outcome-route.test.ts` | a PR-state report: merged passes and records `pr #40 merged`; open for a merged gate is 409 naming the run, the phase and the PR; draft passes an open gate; no run, a planned run with no session and a working run with no session yet are 409 and never ask `prOf`; an older run whose PR merged beside a current planned run with no session does not pass (Review Focus 3); a bad outcome or key is refused before `prOf` is asked (A1); an unreadable read and a throw are 503; a report into another block never asks `prOf` |
| `server/test/flows-outcome-live.test.ts` | a report into an approval gate while Live raises one item and the row links it; the keyed repeat raises nothing and reaches the outbox once; no outbox means no reach; a second key is held `open-item`; no key is 400; Shadow raises nothing; two reports across a slow PR read raise one item; a throw in the insert is 503 with no row and no item |
| `server/test/flows-entry.test.ts` | an approval gate as `next`: Shadow, held `open-item`, another block's item does not hold it, `key-required`, the raise, and a null run id; a PR-state gate stays `measure` |
| `server/test/ledgers-store.test.ts` | `raiseItem` and `raiseItemCheckedInTx` refuse a decide item of 1 and 7 options and store 2 and 6 |
| `server/test/coord-db.test.ts` | the gate migration (one column, one partial unique index; an upgrade leaves old rows NULL; two rows cannot share an item), and the wave 15 migration's pin (5184 A2) |
| `server/test/server-item-class.test.ts` | the census of server-raised item classes names the gate item's raise and where its class comes from |
| `pwa/test/item-view.test.tsx` | a decide tap sends the option text exactly, and with a note the option, `ANSWER_NOTE_JOIN` and the note; a gate's item offers its outcomes and no "Your own answer", an ordinary decide item and one from a server that sends no `approvalGate` keep it (A3) |
| `server/test/overlord-reader-doors.test.ts` | the Overlord item door's field table and full fixture carry `approvalGate` as a closed word (A3) |
| `pwa/test/flow-words.test.ts`, `pwa/test/flows-screen.test.tsx` | `asked you (item <id>)`; the raise and hold verdict words; the page says what an approval gate would ask |
| `pwa/test/shadow-lanes-section.test.tsx` | the `flows-engine` row's case (listed after the ask-class row, which is what it asserts), and the four "listed last" titles corrected (5184 A3) |
| the migration pins (`limit-samples-store`, `overlord-autostart-store`, `overlord-consent-store`, `run-close-switch`) | the current slot and the rewind fixtures after the new entry |
| the row fixtures (`lane-arm-record-floor`, `secret-mask`, `flows-routes`) | each only adds `gateItemId: null` to the `flow_outcomes` rows it writes, so they still match the table's columns |

## 4. Deviations

- **D-9709:** the PR-state gate's check runs in Shadow and Live alike; it is a read of a measured phase, not an act. Shadow
  governs only acts (an approval item's raise, the next step's mail).
- **D-9710:** an approval gate reached only from a protocol step is never raised by the engine; a PR-state gate is passed by
  the coordinator reporting it, checked against the measured phase. Spec §5 does not say how a gate is reached.
- **D-9711:** a PR-state gate naming `open` passes on a measured `open` or `draft`; `merged` passes on `merged` only.
- **D-9712:** the approval item is a decide item of class O8 (the operator kept the call), its options the gate's outcomes in
  the flow's order, its recommendation the first outcome with the reason that ccrc does not judge the step; a gate with one
  outcome raises a `do` item of class O8 instead, whose tick passes that outcome.
- **D-9713:** one open approval item per programme and gate; a second report into the gate while one is open or checking is
  held (`held open-item <id>`).
- **D-9714:** an approval gate with more outcomes than an item offers (`ITEM_OPTIONS_MAX`, 6) raises nothing: Live holds it
  `held too-many-outcomes <n>`, and the server's raise check refuses a decide item outside 2 to 6 options, as the item door does.
- **D-9735:** the operator's answer to an approval gate is final (R11). The tick settles the gate's item in its own transaction
  through the item move's one writer, before the next entry's row is recorded, so a coordinator `return` or `confirm` answers
  `not-open` and a gate that loops back to itself raises a fresh item (review 6019 F1: the next entry is decided against the
  engine as it stands after the settle). Scoped to gate items; the settle sends no mail; the tick's row is keyed
  `#gate-item-<id>`, outside the coordinator's key grammar.
- **D-9740:** the PR-state gate's read has a fourth answer, `standing` (a session read with no PR to measure: a main checkout,
  an absent registry row, an id the registry cannot hold). It answers 409 with its reason, where an unreadable registry stays
  503, so those three cases moved from 503 to 409 while `found`, `absent` and `bad-id` stay distinct. The plan's "Three
  answers" is superseded (review 6019 F3).

## 5. Controller rulings the ledger should learn

- **R1:** the outcome count picks the item: 1 is a do item, 2 to 6 a decide item, more than 6 is `held too-many-outcomes`.
- **R2:** a one-outcome gate passes whatever the tick's note says.
- **R6:** the raise reaches the operator through the push outbox, as the coordinator's raise does.
- **R7:** the PR read is an async port (`prOf`) over the one reader, `fleet.ts#sessionPrOf`. ccrc measures nothing a second time.
- **R8:** the one-open-item rule (D-9713) is enforced inside the store's write transaction, and the door re-reads the facts after the PR read.
- **R9:** a raise reached from a tick carries no push. The operator routes hold no outbox, and wiring one needs the `server.ts` call site, which another session's claim holds. It is a follow-up.
- **R10:** the PWA appends a note to a decide answer, so the one answer grammar moved to `shared/ledgers.ts` and the gate reads the choice before the note join.
- **R11 (D-9735):** the operator's answer to an approval gate is final. The tick settles the gate's item in its own transaction through the item move's one writer, so a coordinator `return` or `confirm` answers `not-open`, a re-tick answers `not-open` instead of wedging on the gate row's key, and a flow that loops back to the gate raises a fresh item. Only gate items: every other item keeps open, checking, confirm or return. The settle sends no mail of its own.

## 6. Carried fixes

- **5184 A2 (done):** `coord-db.test.ts` pins the wave 15 `flows-engine` migration: its seed-found slot, its exact statements, and an upgrade from the slot before with existing outcome rows.
- **5184 A3 (done):** `shadow-lanes-section.test.tsx` retitles the four cases that said "listed last" but only assert "after the previous row", and adds a case for the `flows-engine` row, listed after the ask-class row (the two stall lanes follow it in `LANE_ARM_LANES`, so it is not last).
- **5215 A2 (done):** `run-close-switch.test.ts` rewords a comment so no slot reads as kept on a rewind. Slots are positional, and a later lander renumbers them.
- **6019 A3 (done):** the console offers no "Your own answer" on an approval gate's item, since the tick refuses any answer that is no outcome (400 `answer one of: ...`). The item's view carries an additive optional `approvalGate: true`, set by `viewOfItem` (the one builder) from the one gate read, `flowGateOfItem`, and absent on every other item, from an older server and when the link cannot be read; `isApprovalGateItem` (`shared/ledgers.ts`) is its one reader and `ItemView.tsx` its one caller, so an older server's item draws as before. The Overlord reader door's field table and fixture gain the field (a closed word, never text).
- **5184 A4 (not done):** it is in `overlordStartPass.ts`. The gates do not touch that pass, and another run's claim holds the file.

## 7. Owed elsewhere

`CLAUDE.md`'s sentence on the flow outcome door says it mails an instruction or skill step while Live. It is owed a clause
for the PR-state check and for the approval raise. `CLAUDE.md` is held by another session's claim, so the ledger PR or that
holder adds the clause.

## 8. Follow-ups

- The tick-raised item's push (R9).
- A test for a keyed repeat of a held report (the PR-state gate's keyed retry after the phase changed is pinned in fix round 1, review 6019 A11; the held-report repeat is not).
- None open from review 6019. A3, which was held for a ruling on a file this wave did not claim, is done (see §6).

## 9. Where things stand

The two gates are built and tested. The `flows-engine` row still ships Shadow, and turning it Live is the operator's tap.
The branch is pushed and has absorbed `origin/main`; review fix round 1 (review 6019) is the work after that. The migration slot
and the rewind fixtures are re-measured at each absorb.
