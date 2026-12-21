# Run notice provenance, the remaining notices

**Spec** · 2026-12-16 · Status: Edits after design review 6281, then approval · Owner: Desktop Polish · Related: [Run notice provenance, second slice](2026-12-15-run-notice-provenance-design.md) (the first half, landed in PR 5153); [Admission wake notice provenance](2026-12-13-admission-wake-provenance-design.md) (the pilot, landed as Task 6n); [completion plan, Task 6g](../plans/2026-11-23-desktop-polish-completion.md#task-6g-add-the-separate-programme-mail-panel-programme-screen-mail-panel)

## In short

This design binds the run notices that the first half left out: fifteen notices from thirteen producers. None of them writes, inside the mail's own transaction, an observation row that is certain to exist, and most send in states no observation arm admits. So this half adds no observation rows. Inside the transaction that inserts the mail, it re-reads the bound run and checks the recipient against it. It then records the run's newest transition row, which shows the state the run was in when the mail was sent. That row becomes the evidence's anchor. No reader of run events changes, and no existing dedupe changes.

A recipient that changed is handled two ways. Two producers that try again on their next pass hold the notice: the review kept ask and the landing sweep. Every other producer sends as it does today, with no evidence. That now includes the close refused ask, which held in the second draft: call 5940 moves it, and only it, from a hold to `send-unbound`. Its trade-off: a claimant that changed during the close lane's pass stays untold, as it is today. The flow step stays out. The Programme Mail read plan stays parked until both halves have landed.

## 1. Where this half starts

On 2026-12-16 the operator approved the first half for build (item 1269): "Approve this design for build; the remaining notices follow in their own design". This is that design. The first half has landed on main (PR 5153, commit `eaf06d013d`). It added a notice column to the pilot's evidence table, one store writer (`CoordStore.insertRunNoticeMail`, `store.ts`), one transaction helper (`bindRunNoticeMailTx`, `rundefsTx.ts`), the notice vocabulary (`RUN_NOTICE_WORDS`, `rundefs.ts`), the `recipient-changed` word in `STALL_WRITE_MISSES` (`stall.ts`), and a recipient check on the `active` and `episode` observation arms (`ObservedRunExpect`, `store.ts`). This half reuses all of it and adds nothing beside it. Where it needs more, section 4 states the change to the first half's helper or vocabulary. It also states two changes this half makes in its own producers.

An independent review of the first half's first draft measured these producers. Its findings were first re-measured on main at `b9ec0ed384`, before the first half landed. This version re-checks every citation, the landed names included, on main at commit `bf4dd6f8dd`, which contains the first half, and cites by function name. Review 6156 read the first draft of this design, review 6163 the second and review 6281 the third. This version answers all three; the operator chose that review 6281's findings be made as edits with no further review (item 1306).

## 2. The producers

Every producer below inserts its mail through `insertSystemMailTx` (`server/src/coord/rundefsTx.ts`), either directly or through `queueSystemMail` or `queueRunlessNoticeTx`. Each of the three refusal doors has two subjects (`closeDecide.ts`): the refusal (`-rejected`) and the radar-timing answer (`-unmeasured`). Both subjects share the door's notice word.

| Notice | Producer | Sends through | Mail's own run field |
|---|---|---|---|
| Wave brief | `dispatchRun` (`dispatch.ts`) | `queueSystemMail`, after the dispatch has committed and after several awaits | the run |
| Work-close refusal | `stopped` (`close.ts`) | `queueSystemMail`, after `await verifyDone` | the run |
| Review-close refusal | `closeReviewRun` (`close.ts`) | `queueSystemMail`, after `await verifyReviewDone` | the review run |
| Advance refusal | `advanceAct` (`routes.ts`) | `queueSystemMail`, after `await verifyDone` | the run |
| Dispatch abandoned | `abandonDeadDispatches` (`abandonDeadDispatch.ts`) | `queueSystemMail`, after the abandon has committed | the run |
| `merged:#` | `sweepLanding` (`watch.ts`), decided by `landingVerdict` (`landing.ts`) | `queueSystemMail`, in a synchronous loop | the run |
| `dequeued:#` | `sweepLanding` | as above; with no open run or no claimant it writes a feed record only | the run |
| Stale child reclaimed | `childReclaimStaleTold` (`childReclaimStale.ts`) | `queueSystemMail`, after the reclaim | none |
| Landing withdrawn | `queueLandingDoorNoticesTx` (`landingDoorsTx.ts`) | `queueRunlessNoticeTx`, inside the landing authority writer's transaction | none |
| Landing held (one per direct dependant) | `queueLandingDoorNoticesTx` | as above | none |
| End request ask | `endRequestRun` (`endRequest.ts`) | `raiseItemWithMail`, the item's own transaction | none |
| Review kept ask | `routeReviewReleases` (`reviewRelease.ts`) | `raiseItemWithMail` | none |
| Close refused ask | `routeRefusals` (`runCloseRefusals.ts`) | `raiseItemWithMail` | none |
| End request withdrawn | the coordinator's withdraw door (`ledgersRoutes.ts`) | `moveItemWithMail`, the item's own transaction | none |
| End request declined | `POST /api/items/:id/decline` (`ledgersRoutes.ts`) | `moveItemWithMail` | none |
| Flow step | `recordFlowEntry` (`flows/flowsStore.ts`) | `insertSystemMailTx`, inside the flow outcome's transaction | the work run, the review run, or none |

The first fifteen are bound by this design. The flow step stays out (section 7).

## 3. Why no observation rows

The first half binds each notice to the observation row its producer already writes. A first draft tried the same for these producers, adding a new observation row for each send. The review found three problems, all still true on `bf4dd6f8dd`:

- **No arm admits the states.** The observation writer has three arms: `active`, `episode` and `admission`. Anything else is `run-gone` (D-3584). The abandon notice is sent on a `failed` run. The refusals and asks fire on idle runs, such as a run at `awaiting-review`. A new arm would have to admit idle and terminal runs.
- **A new row would become a dedupe.** An observation row lasts forever, and its `(runId, detail)` key refuses a second insert. The refusal subjects are fixed: two per door. A row keyed on them would allow only one refusal of each kind per run, ever. Today a refusal is mailed again once the previous one has been acked.
- **Readers would move.** A new row on a run changes three readers that count every row. `childStaleActivity` would see a notice as activity and delay a stale child's reclaim. The idle nudge's open-run read, `idleNudgeOpenRunOf` in the coordinator ball lane, takes the newest event time of every claimed open run. That time would rise, so the nudge's `tasks-stale` hold would fire later. `historyOf` would add a line to the programme story for every notice.

So this half writes no row to `run_events`. It anchors each notice on a row that already exists.

**Why not the producer's own row.** The evidence's `eventId` names a `run_events` row and is `NOT NULL`, as the approved first half keeps it. One sentence per producer's own row:

- **The item** (the three asks and the two item moves) is an `operator_items` row, not a run event, so it cannot fill `eventId`.
- **The rejection record** that `recordRejection` writes for a work-close or advance refusal is an audit row of its own, not a run event.
- **The landing record** of a withdrawal is a landing journal record and its table row, not a run event.
- **The abandon's journal row** is a `run_events` observation, but `recordRunEvent` writes it after the abandon has committed, inside a `try` that only warns. So it can be absent while the mail is sent, and it is written outside the mail's transaction.
- **The flow outcome** row belongs to the flow step, which stays out (section 7).

## 4. The writer

**The anchor: the run's newest transition.** `advanceInner` (`server/src/coord/store.ts`) is the only writer of state moves. Every move writes one `run_events` row whose `fromState` differs from its `toState`, in the same transaction as the move. Every other insert into `run_events` writes the same state on both sides. The bound run's newest transition row, read inside the sending transaction, names the move that put the run in the state the transaction saw. This half stores that row's id in the evidence's `eventId`, and the column keeps its type.

The anchor proves the run's state when the transaction ran, and nothing more. It does not prove that the move admitted the notice or came before what the notice is about. The run may have moved after the producer decided to send. For example, a work-close refusal on a `dispatched` run can be anchored on the move into `working` when the brief is taken during `await verifyDone`. Many mails can share one transition row.

**Two anchor kinds, and a reader rule.** For the first half's notices the anchor is a new observation row, unique to the notice and written about the event the notice reports. For this half's notices it is the newest transition, shared by every mail sent while the run stayed in that state. One table in the coordination policy gives each notice word its anchor kind. A reader looks a mail's word up in that table first. An observation anchor may be read as the notice's event. A transition anchor places the mail on the run's timeline only, and is never read as the notice's cause.

**No transition row, no anchor.** A run that has no transition row has no anchor. `openRun` writes no `run_events` row, and no move leads back to `planned`, so every run at `planned` has none. A run built by `CoordStore.reconstruct`, which only tests call, has none either: it inserts runs at `working`, `done` or `failed` without a row. The helper then answers `no-witness` and sends the mail with no evidence. This holds in both refusal modes. Six producers can meet it:

- The end request ask, because its decider (`endRequestDecide`, `endRequest.ts`) refuses only terminal runs.
- The end request's withdraw and decline doors. The run's own moves settle an ask only when the run leaves `planned` or ends (`settleEndRequests`, `store.ts`), so an ask raised on a `planned` run can still be open while the run is there. A withdraw or decline of that item binds the item's run, which is still at `planned`.
- `dequeued:#` for a wave N+1 run still at `planned`. The sweep's survivor is the highest-id open sibling, and wave N+1's run is opened at `planned` before wave N closes.
- The close refused ask. It mails only on the close lane's tell-and-hold route (`refusalRoute`, `runClose.ts`), which is taken only for an unreadable child marker under a living coordinator. The only close-lane rows that can carry a living coordinator are `never-started` and `review-orphaned` (`runCloseLane.ts`), and both cover only runs at `planned`. A planned run can still carry a bound session. So on main the close lane measures every run it raises this ask for at `planned`, and the close refused ask is almost always unbound.
- The stale child notice, when the run the child's marker names is at `planned`. `childReclaimSweepVerdict` (`childReclaimSweep.ts`) answers its hold and its terminal refusal before it reads that run's state, and `childReclaimStaleTold` mails the run's `claimedBy` whatever its state. It is rare: the child must have been idle for seven days.

`merged:#` cannot meet it, because it mails only a run at `merging`.

**The check.** Inside the sending transaction, the helper reads the bound run once: its state, programme, `claimedBy`, `sessionId` and newest transition id. If the run is gone, or its programme differs from the expected one, the reason is `run-gone`. When the recipient is a column of the run, it also compares the expected recipient with that column, and a difference is `recipient-changed`. Each producer's expected recipient comes from a read made before the transaction (section 5). A producer passes an expected programme only when it reads it from a source other than the run row the helper then reads. Only the two end request answers do: their expected programme is the item's own programme, from the `operator_items` row. Every other producer passes none, because its programme would come from the bound run itself, and comparing a run's programme with itself would prove nothing. With no expected programme, the compare checks only that the run exists. `claimedBy` has several writers: the programme hand-over, a release and a reclaim. A close does not clear it. The helper checks no state. Each producer's own guards have already decided to send, and this half changes none of them. So every producer still sends in every state it sends in today, including on terminal runs. D-3584 is not touched, because no row is written to `run_events`.

**Two refusal modes.** The caller names one:

- **`hold`**: on a mismatch the helper writes nothing and answers the reason. The first half's lanes behave this way. Here it is only for a producer that tries again on its next pass and whose caller is changed to read the answer (changes 7 and 8).
- **`send-unbound`**: on a mismatch the helper still inserts the mail and its delivery, exactly as today, but writes no evidence. It answers that the mail was sent, and the reason it is unbound. This is for every other producer.

**The helper's order in the anchor form.** One transaction, in this order:

1. The caller's dedupe, where it runs inside the transaction.
2. The read and the compare.
3. The mail and delivery insert. In this form the helper owns the insert, through `insertSystemMailTx`.
4. The evidence.

A duplicate stops at step 1 and writes nothing. A hold stops at step 2 and writes nothing. A `send-unbound` or `no-witness` answer skips step 4 only.

**The answers.** Sent and bound keeps today's `queued: true`, and adds the evidence. `send-unbound` and `no-witness` also keep `queued: true`, and add an `unbound` field with the reason. A hold answers `queued: false`, with a `held` field and the reason. So a caller can never mistake "sent without evidence" for "not sent". `queueLandingDoorNoticesTx`, which throws when `queued` is false, still sees an unbound notice as sent.

**The words.** The reasons are `run-gone` and `recipient-changed`, which are in `STALL_WRITE_MISSES` (`stall.ts`) on main (the first half added `recipient-changed`), and one new word, `no-witness`. `no-witness` is not added to that list, because every answer type spread from it would widen. It is defined once, beside that list, in one list of unbound reasons derived from it: the list's members less `duplicate`, plus `no-witness`.

**Dedupe, unchanged and first.** Each producer keeps its own dedupe: `queueSystemMail`'s outstanding-mail check, `queueRunlessNoticeTx`'s subject check, the landing sweep's subject check and the end request deciders. The first two run inside the sending transaction. For `queueSystemMail` that means its outstanding-mail read moves inside its transaction. That narrows the gap between the read and the insert, and changes one answer (D-9969, found by the review of the build's first pull request): a duplicate sent from inside a caller's open transaction now reaches the transaction's `BEGIN` and throws a nested-transaction error, where it used to answer `{queued: false}` without one. No caller sends from inside an open transaction, and every other answer is unchanged. The other two run before the transaction, synchronously, with no await between them and the send, and they are unchanged. A duplicate sends nothing and writes no evidence. Older mail without evidence stays without it.

**The per-send anchor is the mail row.** Each evidence row's primary key is the id of the mail it binds, and a mail is inserted once. This half adds no new keyed row, so no existing dedupe can become a one-time send.

**The evidence.** Only a new mail gets an evidence row. That row records the mail's id, the bound run, its programme, the transition row and the notice word. It goes through the first half's one store writer, `CoordStore.insertRunNoticeMail`, called by the helper (change 1). If the evidence insert does not write exactly one row, the transaction fails, as in the first half.

**What this half asks of the first half.** These are changes to the first half's helper and vocabulary, not a second mechanism:

1. The helper gains a second anchor form. The landed helper, `bindRunNoticeMailTx` (`rundefsTx.ts`), is the observation form: it runs after the caller's `insertSystemMailTx`, returns nothing, and throws when the writer writes no row. Its four call sites sit in the three files that `HELPER_CALLERS` (`server/test/single-definition/admission-wake-mail.test.ts`) pins. That form is unchanged. The anchor form, "the bound run's newest transition, read here", is a sibling over the same writer. In that form the helper does the read itself, and owns the mail insert.
2. One new store read returns a run's state, programme, `claimedBy`, `sessionId` and newest transition id. It writes nothing.
3. The recipient compare becomes one pure decider, which the observation arms and this read both call. On main, `ObservedRunExpect` (`store.ts`) requires the column, the id and the programme together, and the observation writer answers a mismatch `recipient-changed` on the `active` and `episode` arms and `run-gone` on the admission arm. The shared decider returns which part differed, and each caller keeps its own word. Both the column and the expected programme become optional: the two item moves compare no column, and most producers pass no programme.
4. The helper takes the refusal mode, and its answer gains the `unbound` and `held` fields and the `no-witness` word.
5. The notice vocabulary, `RUN_NOTICE_WORDS` (`rundefs.ts`), gains this half's fifteen words: `wave-brief`, `work-close-refused`, `review-close-refused`, `advance-refused`, `dispatch-abandoned`, `landing-merged`, `landing-dequeued`, `child-stale-reclaimed`, `landing-withdrawn`, `landing-held`, `end-request-ask`, `review-kept-ask`, `close-refused-ask`, `end-request-withdrawn` and `end-request-declined`. None is one of its four landed words, `admission-wake`, `stall`, `landing` and `turn-report`. In particular `landing` stays the checks lane's word, so the landing sweep's and the landing doors' notices take words of their own. Four of the fifteen already spell the same notice on main, so the vocabulary takes them from that one definition rather than spelling them again: `wave-brief` from `WAVE_BRIEF_SUBJECT` (`briefwatch.ts`), `dispatch-abandoned` from `DISPATCH_ABANDON_SUBJECT` (`shared/dispatch-abandon.ts`), and `landing-withdrawn` and `landing-held` from `LandingWithdrawNotice`'s word (`landingWrites.ts`). The table of anchor kinds is keyed by every word in the vocabulary.
6. `queueSystemMail` and `queueRunlessNoticeTx` each take an optional binding. Without one, they behave exactly as today. The binding carries its own narrow handle, the run read and the evidence writer, so `queueRunlessNoticeTx`'s four-member port is not widened, and a caller with no binding, such as `mailUnattendedDigest` (`unattendedStore.ts`), stays as narrow as today. With a binding, `queueSystemMail` runs its dedupe and the helper in one transaction of its own, and returns the helper's answer. `queueRunlessNoticeTx` opens no transaction, because its caller holds one: with a binding it runs its dedupe and the helper inside the caller's transaction, and returns the helper's answer.

**What this half changes in its own producers.**

7. **The landing decider reads the mail's answer.** Today `sweepLanding`'s `deliver` step calls `queueSystemMail`, ignores the answer, then pushes the feed record and always sets the latch. The decision moves to `landingVerdict` (`landing.ts`), which owns every landing decision. The mail is sent first, as its own step, and its answer becomes a fact. On a hold the verdict ends without the feed record and without the latch, so the next sweep reads everything again. On a sent or unbound answer it goes on to the record and the latch, as today. The sweep only carries the answer into the facts. A held `dequeued:#` therefore writes no feed record. Today its record's "told" proof is the mail, so without this change it would be pushed again on every pass.
8. **The item callback that holds throws.** `raiseItemWithMail` commits whatever its callback returns, and rolls back only on a throw. So in `routeReviewReleases`, a held answer is thrown as one typed error, defined beside the unbound reasons. The item and the mail roll back. The lane's existing per-raise catch logs it. No route sees it, and no route word is added.

**Logging an unbound item notice.** `CoordStore.raiseItemWithMail` returns only the item's id, not what its callback answered. So each item callback that sends unbound keeps the helper's answer in a local of its producer, set inside the callback, and the producer logs an unbound answer after the call returns.

**The census.** The store writer's callers are the helper's two forms. The anchor form's callers are `queueSystemMail`, `queueRunlessNoticeTx` and the item callbacks in `endRequest.ts`, `reviewRelease.ts`, `runCloseRefusals.ts` and `ledgersRoutes.ts`. The single-definition census's two pins, `CALLER` for the writer and `HELPER_CALLERS` for the helper, record this widening and list every calling file.

**Unchanged.** No migration: this half uses the first half's table and column as they are. No `run_events` row. Every producer's selection, dedupe, pause, mail-disabled and capacity checks. Each mail's subject, body, run field and request field, so the eight notices sent with no run field still have none. The delivery schema. No route, route word, projection, UI, setting or access grant. A missing evidence row still means unknown, never another producer.

## 5. Each producer

"Cannot fire" means the expected values and the helper's read come from one synchronous stretch, so a mismatch cannot arise inside one server process. The outcome is still named. For a hold, "rolls back" means the throw, the catch that rolls it back, and what the caller then sees.

**What each notice binds.**

An expected programme read from the bound run itself is not passed (section 4), so the programme column names "none" for every producer but the two end request answers, and says where the programme would have come from.

| Notice | Bound run | Expected programme | Recipient source |
|---|---|---|---|
| Wave brief | the dispatched run | none: it would be the run row `dispatchRun` read | `sessionId`, which the dispatch commit wrote |
| Work-close refusal | the run | none: it would be the run row read before `await verifyDone` | `sessionId`, read before `await verifyDone` |
| Review-close refusal | the review run | none: it would be the review run row | the review run's `sessionId`, read before `await verifyReviewDone` |
| Advance refusal | the run | none: it would be the run row | `sessionId`, read before `await verifyDone` |
| Dispatch abandoned | the abandoned run | none: it would be the run row | `claimedBy`, which the abandon compared inside its close |
| `merged:#` | the open sibling run the sweep found | none: it would be that sibling row | `claimedBy`, through `readCoordinatorOfRun` |
| `dequeued:#` | as above, in any state but terminal | as above | as above |
| Stale child reclaimed | the run the child's marker names | none: the request carries only the session and run ids | that run's `claimedBy`, read just before the send |
| Landing withdrawn | the withdrawn entry's run | none: the run is read inside the same transaction | `claimedBy`, decided inside the authority transaction |
| Landing held | each dependant entry's own run | none, as above | that run's `claimedBy`, as above |
| End request ask | the item's run | none: it would be the run row `endRequestRun` read | `claimedBy`, read synchronously before the item transaction |
| Review kept ask | the reviewed run, which the item names | none: it would be the reviewed run row | the reviewed run's coordinator, through `readCoordinatorOfRun`, read synchronously before the raise |
| Close refused ask | the refused run, which the item names | none: it would be the run the close lane measured | the claimant the close lane measured before its awaits |
| End request withdrawn | the item's run | the item's own programme, from its `operator_items` row | the asker: the item's `raisedBy`, read by `ownedItem` before the transaction. Not a run column, so it is not compared |
| End request declined | the item's run | the item's own programme, as above | the asker: the moved item's `raisedBy`. Not a run column, so it is not compared |

**What a mismatch does.**

| Notice | Mode | Outcome | Anchor |
|---|---|---|---|
| Wave brief | `send-unbound` | Sent as today, logged. A mismatch needs the run's session to change between the dispatch's commit and the send, during its awaits. No run is dispatched twice: a dispatch refuses any run not at `planned`, and nothing returns there | newest transition, usually the move into `dispatched` |
| Work-close refusal | `send-unbound` | Sent as today, logged. `recordRejection` still writes its audit row, and the route still answers the refusal | newest transition |
| Review-close refusal | `send-unbound` | as above | the review run's own newest transition |
| Advance refusal | `send-unbound` | as above; the route still answers 409 with the refusal | newest transition |
| Dispatch abandoned | `send-unbound` | Sent as today, logged | newest transition, the move into `failed` |
| `merged:#` | `hold` | Rolls back: nothing is thrown. The helper writes nothing, and the verdict ends with no feed record and no latch (change 7). The sweep logs the hold, and the next sweep reads the recipient again. Cannot fire, because the sweep loop is synchronous | newest transition, usually the move into `merging` |
| `dequeued:#` | `hold` | As above, and the held notice writes no feed record. With no open run or no claimant, the notice is a feed record only and binds nothing. A `planned` survivor answers `no-witness` and sends | newest transition |
| Stale child reclaimed | `send-unbound` | Sent as today, logged. The programme is not compared. Cannot fire | newest transition; often a terminal run; `no-witness` at `planned` |
| Landing withdrawn | `send-unbound` | Sent as today. The programme is not compared. Cannot fire. A refusal adds no way for the authority write to fail. A fault in the new read or the evidence insert does: see the fault row in section 9. An entry with no run binds nothing | newest transition |
| Landing held | `send-unbound` | as above; a dependant with no run binds nothing | the dependant run's newest transition |
| End request ask | `send-unbound` | The item and the mail are kept as today, with no evidence, and the mismatch is logged. Cannot fire | newest transition; `no-witness` at `planned` |
| Review kept ask | `hold` | Rolls back: the callback throws the held answer (change 8). `raiseItemWithMail`'s transaction rolls the item and the mail back. The lane's per-raise catch logs "raised again next pass". Its next pass plans the raise again, because no item for that review run exists. Cannot fire on main, because the coordinator is read synchronously before the raise, so the hold is a guard | the reviewed run's newest transition |
| Close refused ask | `send-unbound` | The item and the mail are kept as today, with no evidence, and the mismatch is logged. The recipient is the claimant the close lane measured before its awaits, so a mismatch is not ruled out. The notice still reaches that claimant, as it does today | newest transition; `no-witness` at `planned`, which on main is almost always (section 4) |
| End request withdrawn | `send-unbound` | The move and the mail are kept as today, with no evidence, and the mismatch is logged. Only the programme is compared, so the one reason that can arise is `run-gone`. Cannot fire: the item's programme and the run's never change | newest transition; `no-witness` at `planned` |
| End request declined | `send-unbound` | as above | newest transition; `no-witness` at `planned` |

**Why the end request notices send unbound.** A hold there would have to throw out of the item's transaction. `endRequestRun` has no catch, and its outcome has no member for a hold. The withdraw and decline doors map only a refused move. So a hold would need a new typed error, catches at three routes, and a new route word. None of the three can fire, so the coordinator ruled (call 5931) that they send unbound and that no route word is added. The operator may overturn that ruling (decision 4).

Several producers mail only in some cases, and this half keeps those cases as they are. The end request ask mails only when the item is held and the run has a claimant. The review kept ask mails only when the reviewed run has a coordinator. The close refused ask mails only on the close lane's tell-and-hold route. The withdraw door mails only when the asker is not the one withdrawing. The review kept and close refused asks keep their `wake: 'never'`. Where no mail is sent, no evidence is written.

The two item moves need a word. The asker may be a review run's worker, which is not a column of the item's run. That is fine, because the notice is about the request, and the request names its asker.

## 6. States and dedupe

| Notice | Run states it sends in today | Its dedupe, unchanged | Where the dedupe runs, under this design |
|---|---|---|---|
| Wave brief | `dispatched`, or later if the run moved during the awaits | outstanding identical mail; the key includes the run, so wave N+1's brief on a resumed session is its own mail | inside the transaction |
| Work-close refusal | `dispatched`, `working`, `awaiting-review`, `merging` | outstanding identical mail; two subjects per door, so one refusal and one unmeasured answer may both be outstanding | inside the transaction |
| Review-close refusal | `working` | as above | inside the transaction |
| Advance refusal | `working`, `awaiting-review` | as above | inside the transaction |
| Dispatch abandoned | `failed` (terminal) | outstanding identical mail; once per run, because a failed run is never a candidate again | inside the transaction |
| `merged:#` | `merging` | a mail with the same sender, run, recipient and subject, ever, then the outstanding-mail check; the subject names the PR | the first before the transaction, synchronously; the second inside it |
| `dequeued:#` | any but terminal (the open sibling run), `planned` included | as above; the subject names the PR and the removal time | as above |
| Stale child reclaimed | any, often terminal | outstanding identical mail; sent once, after the reclaim | inside the transaction |
| Landing withdrawn and held | any | a mail with the same subject, ever; the subject hashes the journal record | inside the transaction |
| End request ask | any but terminal | the item deciders: already asked, recently asked | before the item transaction, synchronously |
| Review kept ask | the reviewed run open | one item per review run | before the raise |
| Close refused ask | the runs the close lane refused | the run-close anchor, written after the item and its mail, so a failed raise is tried again; an open item whose doors have changed is raised again | before the raise |
| End request withdrawn and declined | any | the item's state machine | inside the move |

"Inside the transaction" for `queueSystemMail` is this design's one move: today its outstanding-mail read runs just before its transaction (section 4). None of these states is checked by the helper. The table records what the proof must show still sends.

## 7. The flow step stays out

Kit wave 15's Decision 2 says the flows engine writes no run. Its live arm adds a fixed set of writes: the flow outcome row and the mail with its delivery, and, since Kit wave 16, an item for an approval gate (`server/test/flows-engine-boundary.test.ts`). Review 4899 narrowed the entry's mail port, `FlowEntryMailPort`, to the three mail members. This half writes no run row, so "writes no run" would still hold. But an evidence row would be one more write, and binding the flow step would widen that port with the evidence writer and a run read. It would also bind a notice whose recipient comes from a role. For the coordinator role, that recipient is the session that reported, not a column of the run, and the work run may be absent. The flow step is a prompt for the flow's next block, not a notice about a run.

The recommendation is to leave it out. If the operator wants it in, the amendment would be: "Decision 2 gains one more write, the evidence row, and the flow entry's mail port gains the evidence helper. The engine still writes no run. It binds the worker role against the work run, whose session is the recipient, and the reviewer role against the review run, which is that mail's run field and whose session is the recipient; each only when that run exists. The coordinator role is not bound." That amendment needs the Kit programme's agreement as well.

## 8. What a reader may make of a runless mail

Eight of the fifteen notices carry no run in the mail's own run field, by design. Those are the stale child notice, the two landing door notices, the three asks, and the two end request notices. The pilot's rule, which the parked read plan repeats, tells a reader to exclude a mail with an absent or conflicting run link. Read literally, that rule would discard these eight even with evidence.

The recommendation is to amend the read plan's rule when it is rewritten. The evidence row is the run link. A mail whose own run field is set must agree with it, or it is excluded. A mail whose own run field is empty takes the evidence's run. A mail with no evidence is excluded, as before. The evidence says which run the notice was bound to, and that the run was in its anchor's state when the mail was sent. It does not say that the anchor's move caused the notice (section 4).

This half does not set the mail's run field. Setting it would cost these eight notices three things:

- **A close would cancel them.** A run's close cancels its outstanding deliveries. That is harmless for the three asks. Every move that ends a run, or takes it out of `planned`, runs `settleEndRequests` (`store.ts`) in the move's own transaction, except a move made by the operator's abandon act, whose detail starts `abandon:requested:` or `abandon:refused:`. That act closes only its own item, and any other open action item of the closed run settles on the next read of the waiting list (`settleEndRequestsOfClosedRuns`, `ledgersStore.ts`, called from `waitingViewOf` in `ledgersRoutes.ts`). Otherwise the move settles each open item of the run that carries an action (`openActionItemsOf`, `ledgersStore.ts`, keeps only items whose `action` is set). The end request ask, the review kept ask and the close refused ask each carry an action and name the run, so each item settles when its run ends. It is a real loss for four notices: the two landing door notices and the two end request answers, when the run closes before their recipient reads them. It is moot for a stale child notice sent after its run closed.
- **The envelope would change.** Each mail would gain the run, programme and wave lines that a mail with a run carries.
- **The dedupe would change.** `queueSystemMail`'s dedupe key includes the run, so the stale child notice would dedupe per run instead of across runs. `queueRunlessNoticeTx` dedupes on a null run, so the landing notices would need their dedupe rewritten. The asks and the two answers insert with no dedupe of their own, so they are not affected.

## 9. Proof required before landing

| Case | Required observation |
|---|---|
| New notice, each word | Mail, delivery and transition rows get deliberately different ids. Exactly one evidence row joins the new mail, with the measured run, programme, transition row and notice word. |
| Every state it sends in | Each producer sends, and binds, in every state section 6 lists and in every case section 5 says it mails, and sends nothing in the cases it does not, terminal ones included: the abandon notice on a `failed` run, and the stale child notice on a `done` and a `failed` run. |
| The anchor is the newest move | After two moves of the run, the evidence names the second transition row, not an observation row written after it, such as the abandon's journal row. |
| Moved after the decision | A work-close refusal on a `dispatched` run whose brief is taken during `await verifyDone`: the mail sends, and the evidence names the move into `working`. |
| Review-close anchor | A review-close refusal's evidence names the review run and that run's own newest transition, never the reviewed run's. |
| No witness, through real producers | `dequeued:#` driven through the sweep for a wave N+1 survivor at `planned`, and the end request ask on a `planned` run. Then the two end request answers: a run opened at `planned` with its session bound, whose worker raises an end request through the route. The coordinator withdraws it through its withdraw door, which mails the asker. A second request on another `planned` run, raised by its coordinator so the item is not held, is declined through the operator's decline door, which mails its asker. The close refused ask, driven by the close lane: a run at `planned` with a bound session, an unreadable child marker and a living coordinator. If the build can construct one, a stale child reclaim whose minting run is at `planned`; if it cannot, the build plan says why. Each mail sends as today, there is no evidence, and the answer is `no-witness`, in its producer's mode. |
| Landing sweep, hold | The sweep itself, with the store read wrapped to report another claimant. For `merged:#` and for `dequeued:#`: no mail, no evidence, no feed record and no latch. The next sweep, unwrapped, mails once and, for `dequeued:#`, records once. |
| Review kept, hold | The lane itself, with the store read wrapped to report another coordinator. No item, no mail and no evidence, and the lane logs. The next pass raises one item and mails once. |
| Changed recipient, `send-unbound` | For each `send-unbound` producer, through the producer, with the read wrapped where no real path changes it: mail and delivery exactly as today, with no evidence. The answer says sent and unbound with its reason, and the producer logs it. The landing door notices still answer `queued: true`, so the authority write completes. The item moves can only give `run-gone`. No route answers a new word. |
| Dedupe unchanged | For each refusal door, and for each of its two subjects: a first notice is acked, then a new one is mailed again with its own evidence. While an identical one is outstanding: no mail and no evidence. A refusal and an unmeasured answer for one run can both be outstanding. The same for an abandon, and a second removal's `dequeued:#`. Wave N+1's run dispatched into the resumed session of wave N: both briefs send, each bound to its own run. |
| Runless mail | The eight notices with an empty run field each get an evidence row that names the run, and their run field stays empty. |
| Nothing binds without a run | A `dequeued:#` feed record with no open run or no claimant, a landing entry with no run, an item with no run, and the flow step: no evidence. |
| Readers unchanged | The `run_events` row count is the same after each send as before. `childStaleActivity`, `idleNudgeOpenRunOf`'s newest event time and the programme story answer exactly as they did. |
| Fault | A throwing helper read, evidence insert and later write, injected through a wrapped port. Nothing from the transaction survives. Lanes send once on the next pass. Routes answer an error with nothing kept. One-shot producers log and do not resend, exactly as they do today for a failed mail insert. For the landing doors, the failure comes after the journal append, so it fences the landing line, and replay never re-queues notices. That is what a failed notice insert does today. The new read and the evidence insert are two more statements that can fail this way. So "no new way to fail" holds for a refusal only, not for a fault. |
| Census | One writer of the evidence table, one helper, and the helper's callers exactly as listed in section 4. A deletion-sensitive test for each recipient compare, the programme compare of each of the two end request answers, each binding, change 7's hold end, and change 8's throw. |
| Flow step | Unchanged: no evidence, and the boundary test passes untouched. |

Independent design review before build, and an exact-head review before landing. Test success does not establish installation or reader acceptance.

## Decisions for you

1. **Runless mail takes its run from the evidence** (recommended). Amend the read plan's rule as section 8 says, when the plan is rewritten. Why: the evidence was always meant to be the proof of the run; the mail's run field never was. The other options both lose something. Setting the run field would let a close cancel four of the eight notices before they are read: the two landing door notices and the two end request answers. The three asks' items settle when their run ends (`settleEndRequests`), and the stale child notice is often sent after its run closed. It would also change every one's envelope, and the dedupe of the stale child and landing notices (section 8). Leaving the eight out would drop the asks and landing notices from the Mail panel.
2. **The flow step stays out** (recommended). Why: binding it would widen a port another programme narrowed on review, for a notice that is a flow prompt rather than a run notice. The other option is section 7's amendment, which would need the Kit programme's agreement.
3. **Every notice that does not hold is sent without evidence on a mismatch** (recommended), rather than dropped. These are:
   - the wave brief, the three refusals and the abandon notice, which are sent once by a step that does not run again;
   - the stale child notice, which is told once and has no retry;
   - the two landing door notices, where a hold would fail the authority write after its journal append;
   - the close refused ask (the coordinator's ruling, call 5940);
   - the end request ask and its two answers (decision 4).

   That is twelve notices. Call 5940 changes only the close refused ask, from a hold to `send-unbound`. The other three, `merged:#`, `dequeued:#` and the review kept ask, keep their holds (section 5).

   Why: provenance should not change whether a notice is sent. For all of these but the close refused ask, dropping the notice would be a behaviour change that no retry can repair. The close refused ask does retry (section 6), so that is not its reason: it sends unbound by the coordinator's ruling (call 5940). The trade-off of that ruling is that a claimant that changed during the close lane's pass stays untold, as it is today. The notice is still sent, and a reader treats it as unknown.
4. **The end request ask and its two answers send unbound** (recommended; the coordinator's ruling, call 5931, open to your overturn). Why: none of the three can fire, and a hold would need a new typed error, catches at three routes and a new route word. The other option is that hold: a mismatch would roll the item back and the route would answer 409 `recipient-changed`.

## Where things stand

### Agreed

- The operator answered item 1260 on 2026-12-15: a second writer slice for the remaining run notices, with its own design, review and approval, then the rewrite of the read plan.
- Call 5797 split that slice in two. The first half was approved for build on 2026-12-16 (item 1269), and wave 254 built it: it landed in PR 5153 (commit `eaf06d013d`). This is the second half.
- Section 5's out-of-scope list in the first half stays out of scope here, unchanged.
- Review 6156 read the first draft. Its findings are answered here: the landing decider's change (change 7), the review kept hold's throw (change 8), no re-dispatch, and `no-witness` defined by the transition row. The coordinator ruled the end request notices unbound (call 5931).
- Review 6163 read the second draft. The coordinator ruled the close refused ask unbound, so its hold is gone (call 5940), and dropped every programme compare whose expected programme came from the bound run itself (call 5941). This version also answers the review's two other important findings: the three asks settle with their run (section 8, decision 1), and the two end request answers can meet `no-witness` (section 4).
- Review 6281 read the third draft. The operator chose that its findings be made as edits with no further review (item 1306). This version lists six producers that can meet `no-witness`, restates the first half as landed with its landed names, adds the abandon act's exception to the settle sentence, names the trade-off of call 5940, keeps the narrow port of `queueRunlessNoticeTx`, and adds the builder clarifications in section 4.

### Waiting on you

- Approve this design for build, with the four decisions above.
- Agree the six changes to the first half's helper and vocabulary in section 4. They extend the first half and add no second mechanism. The first half has landed (PR 5153), so they are built on it. Changes 7 and 8 are this half's own producer edits.

### Later

- Build this half on the landed first half, review it and land it from its reviewed head.
- Rewrite the Programme Mail read plan against both halves, with section 8's rule if decision 1 is taken, then its separate access review.
- Two answers on main that this design reads but does not change. The dispatch route's `briefQueued` reports a gate, not whether the brief was queued. The abandon's `mailed` is true even when the mail was deduped. Either could be made to report the helper's answer later.
- If a reader ever needs the producer's own row (the item, the rejection record, the landing journal record), a nullable reference column could be added then. Nothing needs it now.

```promise-delta
none - a design spec that ships no behaviour; its build pull requests carry any Promise change
```
