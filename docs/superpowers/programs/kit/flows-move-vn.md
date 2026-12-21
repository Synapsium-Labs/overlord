# Kit wave 17: Move a programme to a newer flow version

Plan: `docs/superpowers/plans/2026-12-15-kit-flows-move-vn.md` (Decisions 1 to 8, tasks 1 to 7).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§3 anti-goals, §4 Pin, §10, §13 Q1). It builds on wave 16's note, `flows-w4b.md`.

## In short

The operator can move a running programme to a newer published version of its flow, from the Flows page.

- The page shows "Move to v<newest>" on a programme row whose version is older than the flow's newest published version.
- The first tap is a **preview**. It writes nothing. It shows the step the programme is at, where it would land in the
  new version, each step whose prompt text changed, and each step the new version removes.
- The second tap is the **move**. It asks for the step-up first (Confirm it's you).
- The pin is now a **history**. The first pin stays where wave 2 wrote it. Each move appends one row. The run is never
  touched, and publishing a version still moves no programme.
- The move enters nothing and sends no step prompt. The new version's prompts apply from the next step entered. The
  programme's coordinator is told where it now stands, in one mail.

## 1. What changed

**The pin history.** `programs.flowId` and `programs.flowVersion` are now the programme's first pin. They are written once, by
`programmeLifecycleStore.ts#mintInTx`, and never updated. Each move is one row of the new append-only table `flow_pin_moves`,
written by one function, `flowsStore.ts#recordFlowMoveInTx`, which has the only INSERT. The current pin has one SQL
spelling, `flowPinSql.ts#CURRENT_FLOW_VERSION_SQL`: the newest move's `toVersion`, else the first pin. What is single is that
spelling, not a reader: `flowsStore.ts#readProgrammeFlowPin` reads one programme's pin through it, and `flowProgrammes` has
its own SELECT for a flow's programmes, also through it. Every reader that means the version a programme runs now goes through
it (review 6058 A9). A scan test holds the column name to those homes.

**The deciders.** `server/src/flows/move.ts` (L1, pure) decides the move: `currentFlowBlockOf` says where the programme is
(a reported block that is not a protocol step, else the run machine's position), `flowMovePreviewOf` builds the preview,
`decideMove` says whether the move may go and where it lands, and `flowMoveNoticeOf` words the notice.
`server/src/flows/doors.ts#decideMoveBody` reads the request body. A protocol step maps by its step, not its id, since
versions may name the same step differently. A reported block that the new version lacks is a **pick**: the operator
chooses any block of the new version before the move.

What a move row records as the block it landed on:
- a **maps** landing records the reported block, and a **pick** landing records the block the operator chose;
- a landing the **runs decide** records **no block** (null). A block the runs place it at is usually a non-protocol block,
  and the next move would read it back as the coordinator's own report. With null, the newer move leads with nothing, so
  the next preview reads the runs again. The history line says "where its runs place it". The door's answer says the same:
  a runs-decided landing returns `toBlock: null` (commit 11add5f807, the final review's I1). An applied pick returns the
  chosen block with `picked: true`, and a maps landing returns the mapped block.

**The door.** `POST /api/flows/:id/programmes/:slug/move`, in `server/src/flows/routes.ts`. Without `apply` it is a preview:
the account gate with no step-up, nothing written. With `apply: true` it asks the step-up. It is session-gated when sign-in
is armed, and takes no box token, so a session never moves a programme. The move is refused `superseded` when the pin is
no longer `from`, or when where the programme stands is no longer what the preview showed (below). It is refused `conflict` when the new version is not newer, when the
programme follows no flow, or while an approval gate item of the programme is open. It is refused `not-found`,
`programme-ended`, `unavailable` and `bad-request` in the cases the plan names. Every refusal uses an existing word, so
`shared/refusal.ts` is unchanged. The door has no row in `server/src/auth/gate.ts`: it is not EXEMPT, and only that file's
header count of routes changed. It is counted in `auth-gate.test.ts` (the `FLAG_AWARE` list and the route totals), described
in `CLAUDE.md`, and named by the box-token census.

**What an apply is bound to (Decision 5, as built; review 6058 F1).** The plan's Decision 5 bound the apply to the current
step's id. That was not enough. Say a programme sits on a non-protocol step B that its runs place it at, and a coordinator
report naming B arrives between the preview and Confirm. The id is unchanged, but the step is now the coordinator's report.
The apply would then land under a mapping the operator never saw: `maps` where the preview showed `run`, or a `bad-request`
asking for a pick the preview never offered. So an apply carries back four things the preview showed, from one function,
`shared/flows.ts#flowMoveSeenOf`:
- `current`, the step;
- `source`, whether a report or the runs place it;
- `mapping`, the mapping's kind;
- `target`, the step it maps to: the mapped step for `maps`, the runs' position for `run`, none for `pick`.

The console builds the body from that function, and `move.ts#decideMove` compares all four with the door's own fresh read.
Any difference answers `superseded` and writes nothing, before the pick checks. The fresh read is made in the apply request,
in the same turn of the event loop as the write: no await separates them, and the coordination store is synchronous.

**The notice mail.** In the move's own transaction, the system-mail writer queues one mail to the programme's bound
coordinator: subject `flow-move` (`shared/flows.ts#FLOW_MOVE_SUBJECT`), from `operator`, riding no run. It says where the
programme now stands and that a step already sent keeps its words. It carries no prompt text. Where it stands is said in one
of four ways. The plan's Decision 6 named three:
- `You are at step <id> (<title>).` (maps);
- `Version N has no step <old>; the operator placed you at step <id> (<title>).` (pick);
- `Where you are is read from your runs: <why>.` (the runs place it at no step).

The fourth was decided in this wave (review 6058 A7): `You are at step <id> (<title>), read from your runs: <why>.`, for the
runs placing it at a step. The row records the mail id.
A programme with no bound coordinator records none, and the answer says `notice: null`. A failed move row leaves no mail,
and a failed mail leaves no move row.

**The Flows page.** `GET /api/flows/:id/programmes` carries each programme's `moves`, oldest first. The page offers the
move, shows the preview, the pick, the confirm and each refusal, and the step-up note. Every sentence is in
`pwa/src/flows/flowWords.ts`. The line under a programme says "You answered <gate> → <outcome>" when the operator's own tick
wrote the newest outcome, and "Last reported" otherwise.

Wave 15's line "the coordinator then reported X, not where the flow led" compares the newest report with where the flow led
at the PRIOR report. A move since that prior report makes the comparison unfair: the operator placed the programme, so the
coordinator followed the operator, not the flow. The read therefore carries the prior report's time, `prior.at` (additive;
an older server omits it, and an older server sends no moves either). The page hides the line when any move is at or after
`prior.at`. A tie goes to the move, as `ledBlockOf` gives it (review 6058 F2). This also settles the final review's minor
about a strict later-than.

**Wave 16's carried fixes**, one line each:
- **M1:** `gatePass.ts#gateItemNotOpenDetail` says, on a gate item, that the operator answers it (open) or answered it (done),
  and the generic sentence for a withdrawn or dismissed one.
- **M2:** `lastOutcome.by` (`operator` or `coordinator`) is set where the read maps the row, and the field's comment is
  corrected. The console half is in this task: "You answered".
- **M3:** a test through `buildServer` pins that the watcher's PR sweep wins over the registry's persisted phase, and the
  no-exec test is reworded to say what really guards `gh`.
- **M4:** the tick's `answer one of: ...` and its `conflict` have sentences in `LEDGER_REFUSAL_TEXT` (this task).
- **M5:** the `outcomeRoute.ts` and `prGateRead.ts` comments are corrected, and so is the `ItemView.tsx` comment about "or
  write their own" (this task). The corrections owed to wave 16's own documents are in section 8.
- **M6:** the self-arrow fixture's gate is reachable from `start`, and `validateFlow` answers no problem for it.
- **M7:** a keyed PR-state report sent again with the same reading answers `repeat: true` and writes nothing.
- **M8:** the tick reads the gate once and hands that read to the gate pass.
- **A4:** the start pass's `not-recorded` answer carries the writer's detail.
- **R9:** the item a tick's gate pass raises carries its push row, through the optional `itemBound` dependency.
- **The owed test:** a keyed report held `open-item <id>`, sent again, answers `repeat: true` with the held words and one row.

## 2. The migration

One entry, `flow_pin_moves`:
- columns `id`, `program`, `flowId`, `fromVersion`, `toVersion`, `fromBlock`, `toBlock`, `picked` (0 or 1), `byId`, `at`,
  `noticeMailId`;
- `CHECK (toVersion > fromVersion)`, so a move only goes forward. That a move stays within its flow is the writer's re-check
  in `recordFlowMoveInTx`, not the DDL's (review 6058 A2);
- the index `flow_pin_moves_by_program` on `(program, id)`;
- no UPDATE and no DELETE anywhere in the tree.

Its slot is positional: **the slot after main's newest when it lands**. Several runs had a migration queued for the same
slot while this wave was built, so its number is not fixed here. Whoever lands later renumbers at its land-sync: its
entry, its count pins and the migration-rewind tests' undo chains. This wave's own test in `coord-db.test.ts` finds the
entry by its DDL and pins no slot number. The comment in `schema.ts` carries the
count command, `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`.

## 3. The tests

| Test file | What it pins |
|---|---|
| `server/test/flows-move.test.ts` (new) | the deciders: `ledBlockOf`, `currentFlowBlockOf`, `flowMovePreviewOf` (changed and removed blocks), `decideMove`'s refusal order and each landing (maps, run, pick), `flowMoveNoticeOf`, and `decideMoveBody`; an apply whose `current`, `source`, `mapping` or `target` alone differs from the fresh preview answers `superseded` (F1) |
| `server/test/flows-move-route.test.ts` (new) | the door: each landing kind previews and writes nothing; the apply; each refusal with its word; the account gate (no step-up on the preview, the step-up on the apply, dark and unauthenticated); the outcome door and the move meeting (Review Focus 3); a report naming the same step between the preview and Confirm answers `superseded` with no row and no mail, whether the newer version keeps that step or lacks it (F1, both arms red when the comparison is cut back to the id). For a run mapping the target, the step the runs place it at on the newer version, is written out literally, and an apply whose only change is that step (the pinned version places the programme nowhere both times) answers `superseded` with nothing written; all three cases were measured red when `flowMoveSeenOf` drops a run mapping's target (review 6069 F1) |
| `server/test/flows-pin-history.test.ts` (new) | the history: a move leaves the programme row at its first pin, a second move keeps both rows, a programme that never moved reads its first pin; the write's refusals write nothing; the notice rides the move's transaction in both directions; the CHECK; the scan that holds `flowVersion` to its homes, with a control |
| `server/test/flows-pin.test.ts` | what stays: the first pin is written once, before the first run; publishing versions moves no programme; the pin survives a default that changed |
| `server/test/coord-db.test.ts` | the migration's exact statements and the upgrade from the slot before |
| `server/test/dispatch-skillstate.test.ts` | a real dispatch names the first pin after newer versions publish, and the moved-to version after a move |
| `server/test/flows-routes.test.ts` | the programmes read carries `by` and the prior report's `prior.at`, and keeps a programme at its pin after versions publish; the read's `moves` is asserted in `flows-move-route.test.ts` |
| `server/test/flows-gate-tick.test.ts`, `flows-gate-pass.test.ts` | wave 16's minors: M1's four item states, R9's push row, and the tick's refusals. Through the real server (`buildServer`), a tick into an approval gate pushes the fresh item; this was measured red with `server.ts`'s `itemBound` line deleted (F3), and the programmes read then says `by: operator` (A5). No test pins M8's single gate read: it is one read by construction, checked in review |
| `server/test/overlord-autostart-from-below.test.ts` | A4: the start pass's `not-recorded` answer keeps the writer's detail word for word, for a moved consent and for an unreadable lane row; red when the detail is dropped |
| `server/test/flows-outcome-live.test.ts` | M3, M7 and the held repeat |
| `server/test/auth-gate.test.ts`, `box-token-census.test.ts` | the door's rows: session-gated, no box token |
| `pwa/test/flows-screen.test.tsx` | the Move section: the offer, the preview, the pick, the confirm, the refusals; and one row answered by the operator reads "You answered". The apply sends back `flowMoveSeenOf`'s four fields for a maps, a pick and a run preview (F1). The "not where the flow led" line is judged for a move before the prior report, and not for a move between the prior and the newest report or after the newest (F2). The step-up echo is gone once the preview is cancelled and reopened, and Cancel also takes back the page note the move set (review 6069 A-2). An older server's row, a prior with no time and no moves, is still judged (A-1); the operator's own tick is not judged, while a coordinator's report is (A-6) |
| `pwa/test/flow-words.test.ts` | the Move words, and `flowLastOutcomeWords` in its three cases: operator (title, else id), coordinator, and absent `by`; `flowMovedSince` before, after, at the same moment (a tie goes to the move), out of order, and with no moves |
| `pwa/test/refusal-words.test.ts` | the tick's `bad-request` sentence for a gate and the `conflict` sentence, each read by its code |
| `pwa/test/item-view.test.tsx` | every code the tick, dismiss and list routes name has a sentence, with `conflict` now among the generic ones |

## 4. Deviations

- **D-9751:** the move is the operator's act and takes effect at once. It has no Shadow lanes row of its own; what it sends
  rides the existing `flows-engine` row. Spec §13 Q1 says "shadow-then-live".
- **D-9752:** the pin history is the first pin, still in `programs` and written once, followed by an append-only
  `flow_pin_moves`. The current pin is read through one SQL spelling, `CURRENT_FLOW_VERSION_SQL`, and
  `programs.flowVersion` is never updated.
- **D-9753:** a move is refused while an approval gate item of the programme is open, rather than letting the item settle on
  the version that raised it.
- **D-9754:** the current block is the reported block when it is not a protocol step, and otherwise the run machine's
  position. A protocol block maps by its step, not its id, since versions may name the same step differently. Because the
  step has two sources (a report or the runs), an apply binds four things the preview showed: the step, its source, the
  mapping kind and its target. The plan's Decision 5 bound the step id alone (review 6058 F1).
  A second departure from §13 Q1: a non-protocol step the runs place the programme at (the step after `dispatch`) is
  derived again from the newer version's own edge, and is never mapped by id or picked, even when that version lacks
  the id (Decision 3; review 6085 A-3).
- **D-9755:** the move mails the programme's bound coordinator a notice of where it now stands. The spec names no notice.
  The notice is worded in one of four ways. Decision 6 named three, and the fourth, for a step the runs place it at, was
  added in this wave (review 6058 A7).
- **D-9756:** the plan named the move's mapping `landing`, with a type named for it. In the PWA `landing` is the landing
  line's word, held to one reader by the PWA's one-owner guard, so the field is `mapping` and the type `FlowMoveMapping`,
  the spec's own verb (§13 Q1: the current block maps by id).

## 5. Rollback reading

A server older than this wave never reads `flow_pin_moves`, so it reads `programs.flowVersion`, which is the **first** pin.

- A programme the operator moved is read at its first version until the server rolls forward.
- An outcome report on a block that exists only in the newer version is refused there, because `decideOutcome` finds no such
  block in the pinned document (`not a block of the pinned flow`). A report on a block both versions name is accepted against
  the first version's document. Nothing is lost either way.
- The move rows stay in the table, and the roll forward reads them again.

The migration is additive, and an older server opens the database. This was checked against the code, not assumed.
`server/src/sqliteFile.ts#openMigratedSqlite` compares the file's `user_version` with the number of migrations the build
knows. When the file is higher, it logs one warning line, reads the database as it is, migrates nothing and never writes
`user_version` downward. This is rule 3 in the header comment above `server/src/coord/db.ts#openCoordDb`. So the server starts, and the only effect is the first-pin reading above.
One limit applies. The moves live only in `coord.db`, so restoring an older copy of the database drops the moves made since
that copy was taken.

## 6. Follow-ups

- **The programme card's flow line** (ruled B, mail 63222). The programme screen, `pwa/src/screens/ProgrammeCard.tsx`, shows
  no flow today, and its read carries no pin. This wave added nothing there. A later wave adds a field to that read and a line
  to the card.
- **Minors from the final review, left for a later wave:**
  - `flowEntryFacts` drops the gate item's version, so the door reads the gate a second time, which adds a 503 path to a
    refusal the store already holds (review 6058 A10).
  - "Move to vN" is offered on an ended programme, since the programme's state is not on the page's read, and the door
    answers `programme-ended` (review 6069 A-9).
  - A programme pinned to an unreadable version cannot be moved off it (review 6058 A6).
  - `readFlowMoves` has no production caller.
  - The scan that holds `flowVersion` to its homes matches the literal column name only, and allows all of `flowsStore.ts`,
    so a reader through `PROGRAM_FLOW_PIN_COLUMNS` or `SELECT *` would pass it. No such reader exists today (review 6058 A11).
  - Missing tests: a resolved gate item, `FlowProgrammeFacts.moves` and the superseded detail; the write's `held` arm and a throwing read; the PR-race test's `r0` order.
  - The step-up note still sits in the editor's top note (the row echoes it); the success path's `onNote('')` wipes an unrelated note; a stale preview is untested; Before and After may be announced twice; one import line is long.
  - The owed held-repeat test pins existing behaviour.
  - M7's test pins existing behaviour, and one spy is not restored.
  - The shared `bad-request` sentence is keyed by code only; reading the detail prefix is the cure.
  - Any led block that is not a protocol step is marked source `report`, including an earlier move's `toBlock` and an
    operator tick's `nextBlock`, so the next preview says the coordinator's report places it there (review 6069 A-7).
  - No test ticks a gate item whose raising version differs from the pin. The move's refusal inside its write transaction,
    while an approval gate item is open, is what holds that (review 6069 A-8).
  - The "not where the flow led" line is also hidden after a move that follows the newest report, though both reports came
    before the move and were judged against one version; bounding the check by the newest report's time would keep it
    (review 6069 A-10).
  - The move's page note can stay stale. After a step-up and a second Confirm, `needStep` is false, so a second refusal
    and then Cancel leave "press Confirm the move again" on the page. Cancel also clears whichever note is showing,
    though another act may have set it. Both come from one shared note owned by a boolean that a second Confirm
    resets. Landed as a residual at the review cap (review 6085 F1 and A-1); wave 18 fixes it, with that case's test.
  - The older-server fallback's test pins `prior.at ?? last.at` from below only, and its second row is a pair no
    server sends (review 6085 A-2).

  Fixed in fix round 1 (review 6058), and so no longer follow-ups: the step-up echo now clears when the preview reopens; the
  "moved since" check is now `prior.at` with a tie to the move; the mocked apply answer is typed; the two comments are one.

  Fixed in fix round 2 (review 6069): a run mapping's target has tests that go red; the door's `source` and `mapping` checks
  derive from two lists beside `FlowMoveSeen` in `shared/flows.ts` (`FLOW_MOVE_SOURCES`, `FLOW_MOVE_MAPPING_KINDS`), the
  mapping kinds tied to `FlowMoveMapping` at compile time; Cancel takes back the page note; the operator's own tick is not
  judged as a coordinator's report; the older server's row has a test; D-9752, D-9754 and D-9755 say what was built.

## 7. Where the move is not built

A move to another flow, or back to an older version, is not built. To undo a move, the operator publishes the old document
again as a new version and moves to it. The harness support level that the spec's preview also names arrives with Flows W7.

## 8. Corrections to wave 16's documents (M5)

For the coordinator's ledger pull request. This branch edits neither file (ruled C, mail 63222). Each entry gives the file,
the line on `main`, what it says and what it should say.

**`docs/superpowers/plans/2026-12-14-kit-flows-w4b-gates.md`**

| Line on `main` | It says | It should say |
|---|---|---|
| 177 | `decideOutcome(doc, pinned, body, vars, pr?: PrGateRead)` | `decideOutcome(doc, pinned, body, vars, pr?: PrGateRead, prRunId?: number)` (`server/src/flows/outcome.ts#decideOutcome`) |
| 115, 153 and 266 | the clientKey `gate-item-<id>` | `#gate-item-<id>` (`server/src/flows/gatePass.ts#gateTickKey`) |
| 215 | `tickWithMail(…, flow?: (db) => void)` | `tickWithMail(id, answer, now, queue, renewal?, flow?: (item: ItemRow) => void)` (`server/src/coord/store.ts`). Line 205's description of the in-transaction write stands |
| 307 | "D-9709 to D-9713" | D-9709 to D-9714, D-9735 and D-9740, the numbers the wave defined |

**`docs/superpowers/programs/kit/flows-w4b.md`**

| Line on `main` | It says | It should say |
|---|---|---|
| 12 and 13 ("In short") | "A mismatch, or a programme with no current work run with a session, is a 409; an unreadable reading is a 503" | the same, with the `standing` answer added: a session with no PR (a main checkout), or one the registry does not hold, is a 409 `conflict` with that detail |
