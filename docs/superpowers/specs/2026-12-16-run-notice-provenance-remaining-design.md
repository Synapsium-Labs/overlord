# Run notice provenance, the remaining notices

**Spec** · 2026-12-16 · Status: For independent design review, then approval · Owner: Desktop Polish · Related: [Run notice provenance, second slice](2026-12-15-run-notice-provenance-design.md) (the first half, approved for build 2026-12-16); [Admission wake notice provenance](2026-12-13-admission-wake-provenance-design.md) (the pilot, landed as Task 6n); [completion plan, Task 6g](../plans/2026-11-23-desktop-polish-completion.md#task-6g-add-the-separate-programme-mail-panel-programme-screen-mail-panel)

## In short

This design binds the run notices that the first half left out: fifteen notices from thirteen producers. None of them writes an observation row today, and most send in states no observation arm admits. So this half adds no observation rows. Inside the transaction that inserts the mail, it re-reads the bound run, checks the recipient against it, and records the move that put the run in its current state: its newest transition row. That row becomes the evidence's anchor. No reader of run events changes, and no existing dedupe changes. A recipient that changed is handled two ways. Producers that can retry hold the notice. Producers that send once send it as they do today, with no evidence. The flow step stays out. The Programme Mail read plan stays parked until both halves have landed.

## 1. Where this half starts

On 2026-12-16 the operator approved the first half for build (item 1269): "Approve this design for build; the remaining notices follow in their own design". This is that design. The first half adds a notice column to the pilot's evidence table, one store writer, one transaction helper, the `recipient-changed` word and a recipient check on the `active` and `episode` observation arms. Wave 254 is building it. This half reuses all of it and adds nothing beside it. Where it needs more, section 4 states the change to the first half's helper or vocabulary.

An independent review of the first half's first draft measured these producers. Its findings were re-measured on main at `b9ec0ed384`, and everything below cites that main, by function name.

## 2. The producers

Every producer below inserts its mail through `insertSystemMailTx` (`server/src/coord/rundefsTx.ts`), either directly or through `queueSystemMail` or `queueRunlessNoticeTx`. Three have the `-unmeasured` twin subject that `doneRejectionMail` (`server/src/coord/closeDecide.ts`) picks for a `lineage-unmeasured` refusal. A twin shares its door's notice word.

| Notice | Producer | Sends through | Mail's own run field |
|---|---|---|---|
| Wave brief | `dispatchRun` (`dispatch.ts`) | `queueSystemMail`, after the dispatch has committed and after several awaits | the run |
| Work-close refusal | `stopped` (`close.ts`) | `queueSystemMail`, after `await verifyDone` | the run |
| Review-close refusal | `closeReviewRun` (`close.ts`) | `queueSystemMail`, after `await verifyReviewDone` | the review run |
| Advance refusal | `advanceAct` (`routes.ts`) | `queueSystemMail`, after `await verifyDone` | the run |
| Dispatch abandoned | `abandonDeadDispatches` (`abandonDeadDispatch.ts`) | `queueSystemMail`, after the abandon has committed | the run |
| `merged:#` | `sweepLanding` (`watch.ts`) | `queueSystemMail`, in a synchronous loop | the run |
| `dequeued:#` | `sweepLanding` | as above; with no open run it writes a feed record only | the run |
| Stale child reclaimed | `childReclaimStaleTold` (`childReclaimStale.ts`) | `queueSystemMail`, after the reclaim | none |
| Landing withdrawn | `queueLandingDoorNoticesTx` (`landingDoorsTx.ts`) | `queueRunlessNoticeTx`, inside the landing authority writer's transaction | none |
| Landing held (one per direct dependant) | `queueLandingDoorNoticesTx` | as above | none |
| End request ask | `endRequestRun` (`endRequest.ts`) | `raiseItemWithMail`, the item's own transaction | none |
| Review kept ask | `routeReviewReleases` (`reviewRelease.ts`) | `raiseItemWithMail` | none |
| Close refused ask | `routeRefusals` (`runCloseRefusals.ts`) | `raiseItemWithMail` | none |
| End request withdrawn | the coordinator's withdraw door (`ledgersRoutes.ts`) | `moveItemWithMail`, the item's own transaction | none |
| End request declined | `POST /api/items/:id/decline` (`ledgersRoutes.ts`) | `moveItemWithMail` | none |
| Flow step | `recordFlowEntry` (`flows/flowsStore.ts`) | `insertSystemMailTx`, inside the flow outcome's transaction | the work run, or none |

The first fifteen are bound by this design. The flow step stays out (section 6).

## 3. Why no observation rows

The first half binds each notice to the observation row its producer already writes. A first draft tried the same for these producers, adding a new observation row for each send. The review found three problems, all still true on `b9ec0ed384`:

- **No arm admits the states.** The observation writer has three arms: `active`, `episode` and `admission`. Anything else is `run-gone` (D-3584). The abandon notice is sent on a `failed` run. The refusals and asks fire on idle runs, such as a run at `awaiting-review`. A new arm would have to admit idle and terminal runs.
- **A new row would become a dedupe.** An observation row lasts forever, and its `(runId, detail)` key refuses a second insert. The three refusal subjects are constant per door. A row keyed on them would allow only one refusal per run, ever. Today a refusal is mailed again once the previous one has been acked.
- **Readers would move.** A new row on a run changes three readers that count every row. `childStaleActivity` would see a notice as activity and delay a stale child's reclaim. The idle nudge's open-run read, `idleNudgeOpenRunOf` in the coordinator ball lane, takes the newest event time of every claimed open run. That time would rise, so the nudge's `tasks-stale` hold would fire later. `historyOf` would add a line to the programme story for every notice.

So this half writes no row to `run_events`. It anchors each notice on a row that already exists.

## 4. The writer

**The anchor: the run's newest transition.** `advanceInner` (`server/src/coord/store.ts`) is the only writer of state moves. Every move writes one `run_events` row whose `fromState` differs from its `toState`, in the same transaction as the move. The bound run's newest such row, read inside the sending transaction, names the move that put the run in the state the transaction saw. This half stores that row's id in the evidence's `eventId`. The column keeps its type and its meaning: a `run_events` row of the bound run that admitted the send. For the first half's notices that row is a new observation; for this half's it is the newest transition. The notice word says which, through one table in the coordination policy that gives each word its anchor kind.

**A run still at `planned` has no anchor.** `openRun` writes no `run_events` row, and no move leads back to `planned`. A notice about such a run sends as it does today, with no evidence, and the helper answers `no-witness`. Only a producer that sends about a run not yet dispatched can meet this. The end request ask's decider admits `planned`, because it refuses only terminal runs.

**The check.** Inside the sending transaction, the helper reads the bound run once: its state, programme, `claimedBy`, `sessionId` and newest transition id. It then runs the same compare the first half's observation arms run: the expected programme against the run's `program` column, and, when the recipient is a column of the run, the expected session against that column. It checks no state. Each producer's own guards have already decided to send, and this half changes none of them. So every producer still sends in every state it sends in today, including on terminal runs. D-3584 is not touched, because no row is written to `run_events`.

**Two refusal modes.** The caller names one:

- **`hold`**: on a mismatch the helper writes nothing and answers the reason. The first half's lanes behave this way. Here it is for producers that can retry: a lane that runs again, or a route whose caller can send again.
- **`send-unbound`**: on a mismatch the helper still inserts the mail and its delivery, exactly as today, but writes no evidence. It answers that the mail was sent and the reason it is unbound. This is for producers that send once and have no way to try again.

The reasons are `recipient-changed` (the first half's word), `run-gone` (the run is absent or its programme differs, as for the admission arm) and one new word, `no-witness`. Each is defined once, beside the first half's word. A `send-unbound` answer is a different shape from a `hold` answer, so a caller can never mistake "sent without evidence" for "not sent".

**Dedupe, unchanged and first.** Each producer keeps its own dedupe: `queueSystemMail`'s outstanding-mail check, the landing sweep's subject check, `queueRunlessNoticeTx`'s subject check and the item deciders. Each runs first, inside the sending transaction, and is unchanged. For `queueSystemMail` that means its outstanding-mail read moves inside its transaction. That narrows the gap between the read and the insert and changes no answer. A duplicate sends nothing and writes no evidence. Older mail without evidence stays without it.

**The per-send anchor is the mail row.** Each evidence row's primary key is the id of the mail it binds, and a mail is inserted once. This half adds no new keyed row, so no existing dedupe can become a one-time send.

**The evidence.** Only a new mail gets an evidence row. That row records the mail's id, the bound run, its programme, the transition row and the notice word. It goes through the first half's one store writer and one helper. If the evidence insert does not write exactly one row, the transaction fails, as in the first half.

**What this half asks of the first half.** These are changes to the first half's helper and vocabulary, not a second mechanism:

1. The helper takes a second anchor form, "the bound run's newest transition, read here", beside "this observation row". In that form the helper does the read itself.
2. One new store read returns a run's state, programme, `claimedBy`, `sessionId` and newest transition id. It writes nothing.
3. The recipient compare becomes one pure decider. The observation arms and this read both call it.
4. The helper takes the refusal mode, and its answer gains the `send-unbound` shape and the `no-witness` word.
5. The notice vocabulary gains this half's fifteen words. The table of anchor kinds is keyed by those words.
6. `queueSystemMail` and `queueRunlessNoticeTx` each take an optional binding. When a binding is given, they run their dedupe and the helper in one transaction. Without one, they behave exactly as today.

**The census.** The store writer still has one caller, the helper. The helper's callers grow by `queueSystemMail`, `queueRunlessNoticeTx` and the item callbacks in `endRequest.ts`, `reviewRelease.ts`, `runCloseRefusals.ts` and `ledgersRoutes.ts`. The single-definition census records this widening and lists every caller.

**Unchanged.** No migration: this half uses the first half's table and column as they are. No `run_events` row. Every producer's selection, dedupe, pause, mail-disabled and capacity checks. Each mail's subject, body, run field and request field, so the eight notices sent with no run field still have none. The delivery schema. No route, projection, UI, setting or access grant. A missing evidence row still means unknown, never another producer.

## 5. Each producer

"Lost" means the notice is not sent and nothing sends it later. Where a mismatch cannot happen inside one server process, the table says "cannot fire" and still names the outcome.

| Notice | Bound run | Recipient source | Where its check runs | Refusal outcome | Anchor |
|---|---|---|---|---|---|
| Wave brief | the dispatched run | `sessionId`: the session `dispatchRun` bound, which the dispatch commit wrote to the column | `queueSystemMail`'s transaction, after the awaits | `send-unbound`: sent as today, logged. A re-dispatch that changed the session sends its own brief | the transition into `dispatched` |
| Work-close refusal | the run | `sessionId`, read before `await verifyDone` | `queueSystemMail`'s transaction | `send-unbound`: sent as today, logged. `recordRejection` still writes its audit row, and the route still answers the refusal | newest transition |
| Review-close refusal | the review run | the review run's `sessionId`, read before `await verifyReviewDone` | as above | as above | newest transition of the review run |
| Advance refusal | the run | `sessionId`, read before `await verifyDone` | as above | as above; the route still answers 409 with the refusal | newest transition |
| Dispatch abandoned | the abandoned run | `claimedBy`, which the abandon already compared inside its close; a close does not clear it | `queueSystemMail`'s transaction | `send-unbound`: sent as today, logged | the transition into `failed` |
| `merged:#` | the open sibling run `sweepLanding` found | `claimedBy`, through `readCoordinatorOfRun` | `queueSystemMail`'s transaction | `hold`: not sent and not latched; the next sweep reads the recipient again. Cannot fire, because the sweep loop is synchronous | the transition into `merging` |
| `dequeued:#` | as above, in any state | as above | as above | as above. With no open run, the notice is a feed record only and binds nothing | newest transition |
| Stale child reclaimed | the run the child's marker names | that run's `claimedBy`, read just before the send | `queueSystemMail`'s transaction | `send-unbound`: sent as today, logged. Cannot fire, because the read and the send are synchronous | newest transition; often a terminal run |
| Landing withdrawn | the withdrawn entry's run | `claimedBy`, decided inside the authority transaction | the authority transaction, through `queueRunlessNoticeTx` | `send-unbound`: a refusal adds no new way for the authority write to fail after its journal append. Cannot fire. An entry with no run binds nothing | newest transition |
| Landing held | each dependant entry's own run | that run's `claimedBy`, as above | as above | as above; a dependant with no run binds nothing | newest transition of the dependant's run |
| End request ask | the item's run | `claimedBy`, read synchronously before the item transaction | the item's transaction, in the mail callback | `hold`: the callback refuses, the item and the mail roll back, and the route answers 409 `recipient-changed` with nothing kept. Cannot fire | newest transition; `no-witness` at `planned` |
| Review kept ask | the reviewed run, which the item names | the reviewed run's `claimedBy` | the item's transaction | `hold`: the item and the mail roll back; the lane's existing catch logs, and the next pass raises it again | newest transition of the reviewed run |
| Close refused ask | the refused run, which the item names | the claimant the close lane measured, the run's `claimedBy` | the item's transaction | `hold`: as for review kept | newest transition |
| End request withdrawn | the item's run | the item's `raisedBy`, which is not a run column | the item's transaction: the mail's recipient is the moved item's `raisedBy`, and the helper checks only the run's programme against the item's | `hold`: the route answers 409, nothing is kept. Cannot fire, because `raisedBy` is written once | newest transition |
| End request declined | the item's run | as above | as above | as above | newest transition |

Several producers mail only in some cases, and this half keeps those cases as they are. The end request ask mails only when the item is held and the run has a claimant. The review kept ask mails only when the reviewed run has a coordinator. The close refused ask mails only on the close lane's tell-and-hold route. The withdraw door mails only when the asker is not the one withdrawing. The review kept and close refused asks keep their `wake: 'never'`. Where no mail is sent, no evidence is written.

The two item moves need a word. The asker may be a review run's worker, which is not a column of the item's run. That is fine, because the notice is about the request, and the request names its asker. The item is moved, and the mail inserted, in one transaction, from one read of the item.

## 6. States and dedupe

| Notice | Run states it sends in today | Its dedupe, unchanged |
|---|---|---|
| Wave brief | `dispatched`, or later if the run moved during the awaits | outstanding identical mail |
| Work-close refusal | `dispatched`, `working`, `awaiting-review`, `merging` | outstanding identical mail; the subject is constant per door |
| Review-close refusal | `working` | as above |
| Advance refusal | `working`, `awaiting-review` | as above |
| Dispatch abandoned | `failed` (terminal) | outstanding identical mail; once per run, because a failed run is never a candidate again |
| `merged:#` | `merging` | a mail with the same sender, run, recipient and subject, ever, then the outstanding-mail check; the subject names the PR |
| `dequeued:#` | any but terminal (the open sibling run) | as above; the subject names the PR and the removal time |
| Stale child reclaimed | any, often terminal | outstanding identical mail; sent once, after the reclaim |
| Landing withdrawn and held | any | a mail with the same subject, ever; the subject hashes the journal record |
| End request ask | any but terminal | the item deciders: already asked, recently asked |
| Review kept ask | the reviewed run open | one item per review run |
| Close refused ask | the runs the close lane refused | the run-close anchor, written after the item and its mail, so a failed raise is tried again; an open item whose doors have changed is raised again |
| End request withdrawn and declined | any | the item's state machine |

None of these states is checked by the helper. The table records what the proof must show still sends.

## 7. The flow step stays out

Kit wave 15's Decision 2 says the flows engine writes no run, and that its live arm adds three writes and no other: the flow outcome row, the mail with its delivery, and an item for an approval gate (`server/test/flows-engine-boundary.test.ts`). Review 4899 narrowed the entry's mail port, `FlowEntryMailPort`, to the three mail members. This half writes no run row, so "writes no run" would still hold. But an evidence row would be a fourth write, and binding the flow step would widen that port with the evidence writer and a run read. It would also bind a notice whose recipient comes from a role. For the coordinator role, that recipient is the session that reported, not a column of the run, and the work run may be absent. The flow step is a prompt for the flow's next block, not a notice about a run.

The recommendation is to leave it out. If the operator wants it in, the amendment would be: "Decision 2 gains a fourth write, the evidence row, and the flow entry's mail port gains the evidence helper. The engine still writes no run. It binds only the worker and reviewer roles, whose recipient is a column of the run, and only when the work run exists." That amendment needs the Kit programme's agreement as well.

## 8. What a reader may make of a runless mail

Eight of the fifteen notices carry no run in the mail's own run field, by design. Those are the stale child notice, the two landing door notices, the three asks, and the two end request notices. The pilot's rule, which the parked read plan repeats, tells a reader to exclude a mail with an absent or conflicting run link. Read literally, that rule would discard these eight even with evidence.

This half does not set the mail's run field. Doing so would change delivery: a run's close cancels its outstanding deliveries, so an open ask would be cancelled with its run. Instead, the recommendation is to amend the read plan's rule when it is rewritten. The evidence row is the run link. A mail whose own run field is set must agree with it, or it is excluded. A mail whose own run field is empty takes the evidence's run. A mail with no evidence is excluded, as before.

## 9. Proof required before landing

| Case | Required observation |
|---|---|
| New notice, each word | Mail, delivery and transition rows get deliberately different ids. Exactly one evidence row joins the new mail, with the measured run, programme, transition row and notice word. |
| Every state it sends in | Each producer sends, and binds, in every state section 6 lists and in every case section 5 says it mails, and sends nothing in the cases it does not, terminal ones included: the abandon notice on a `failed` run, and the stale child notice on a `done` and a `failed` run. |
| The anchor is the newest move | After two moves of the run, the evidence names the second transition row, not an observation row written after it, such as the abandon's journal row. |
| No witness | A run at `planned`, reached by calling the helper directly: the mail sends as today, there is no evidence, and the answer is `no-witness`. |
| Changed recipient, `hold` | Reached by calling the helper, or the item callback, directly with hand-built input. No mail, delivery, evidence or item is kept, and the answer is `recipient-changed`. The landing sweep does not latch. The next pass, with the fresh recipient, sends once. The routes answer 409 with nothing kept. |
| Changed recipient, `send-unbound` | Mail and delivery exactly as today, with no evidence. The answer says sent and unbound, and the producer logs it. |
| Dedupe unchanged | For each refusal door: a first refusal is acked, then a new refusal is mailed again with its own evidence. While an identical one is outstanding: no mail and no evidence. The same for an abandon, a re-dispatched brief and a second removal's `dequeued:#`. |
| Runless mail | The eight notices with an empty run field each get an evidence row that names the run, and their run field stays empty. |
| Nothing binds without a run | A runless `dequeued:#` feed record, a landing entry with no run, an item with no run, and the flow step: no evidence. |
| Readers unchanged | The `run_events` row count is the same after each send as before. `childStaleActivity`, `idleNudgeOpenRunOf`'s newest event time and the programme story answer exactly as they did. |
| Fault | A throwing evidence insert and a throwing later write, injected through a wrapped port. Nothing from the transaction survives. Lanes send once on the next pass. Routes answer an error with nothing kept. One-shot producers log and do not resend, exactly as they do today for a failed mail insert. The landing doors fail their authority transaction as they do today for a failed notice insert. |
| Census | One writer of the evidence table, one helper, and the helper's callers exactly as listed in section 4. A deletion-sensitive test for each recipient compare, each programme compare and each binding. |
| Flow step | Unchanged: no evidence, and the boundary test passes untouched. |

Independent design review before build, and an exact-head review before landing. Test success does not establish installation or reader acceptance.

## Decisions for you

1. **Runless mail takes its run from the evidence** (recommended). Amend the read plan's rule as section 8 says, when the plan is rewritten. Why: the evidence was always meant to be the proof of the run; the mail's run field never was. The other options both lose something. Setting the run field would cancel open asks when their run closes. Leaving the eight out would drop the asks and landing notices from the Mail panel.
2. **The flow step stays out** (recommended). Why: binding it would widen a port another programme narrowed on review, for a notice that is a flow prompt rather than a run notice. The other option is section 7's amendment, which would need the Kit programme's agreement.
3. **A one-shot notice to a changed recipient is sent without evidence** (recommended), rather than dropped. Why: provenance should not change whether a notice is sent. Dropping a brief, refusal or abandon notice would be a behaviour change that no retry can repair. The notice is still sent, and the reader treats it as unknown.

## Where things stand

### Agreed

- The operator answered item 1260 on 2026-12-15: a second writer slice for the remaining run notices, with its own design, review and approval, then the rewrite of the read plan.
- Call 5797 split that slice in two. The first half was approved for build on 2026-12-16 (item 1269), and wave 254 is building it. This is the second half.
- Section 5's out-of-scope list in the first half stays out of scope here, unchanged.

### Waiting on you

- Approve this design for build, with the three decisions above.
- Agree the six changes to the first half's helper and vocabulary in section 4. They extend the first half and add no second mechanism. They are not built until the first half has landed.

### Later

- Build this half after the first half lands, review it and land it from its reviewed head.
- Rewrite the Programme Mail read plan against both halves, with section 8's rule if decision 1 is taken, then its separate access review.
- Two answers on main that this design reads but does not change. The dispatch route's `briefQueued` reports a gate, not whether the brief was queued. The abandon's `mailed` is true even when the mail was deduped. Either could be made to report the helper's answer later.
- If a reader ever needs the producer's own row (the item, the rejection record, the landing journal record), a nullable reference column could be added then. Nothing needs it now.
