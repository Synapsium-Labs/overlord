# Run notice provenance, second slice

**Spec** · 2026-12-15 · Status: For approval, after independent design review and a recheck of this revision · Owner: Desktop Polish · Related: [Admission wake notice provenance](2026-12-13-admission-wake-provenance-design.md) (the first slice, landed as Task 6n); [completion plan, Task 6g](../plans/2026-11-23-desktop-polish-completion.md#task-6g-add-the-separate-programme-mail-panel-programme-screen-mail-panel)

## In short

The first slice records which run and programme an admission-wake notice verified, in the transaction that sends it. This slice does the same for the run notices that already send from a transaction with an observation row: the stall watch's notices, the landing cue and checks notices, and the turn report. Their transactions gain a recipient check and the evidence row. The evidence goes into the first slice's table, widened with a notice column. The other run notices send without such a transaction; they need a design of their own, which follows this one. The Programme Mail read plan stays parked until both have landed.

## 1. Where the operator's answer leads

Task 6g needs positive evidence that a notice came from a verified run before a programme Mail panel may show it. On 2026-12-15 the operator answered item 1260: a second writer slice for the remaining run notices, with its own design, review and approval, then the rewrite of the read plan.

The first draft of this design covered every remaining run notice. Its independent review found the half described here sound, and the other half not ready: several of those producers send in run states no observation arm admits, and three refusal doors dedupe on a constant subject that a permanent observation row would turn into a one-time send. Call 5797 split the work. This design is the sound half; the rest gets its own design, review and approval (section 5), and the read plan waits for both.

## 2. What this slice binds

Mail rows are inserted in one place in the store, called only by the session ingress and by `insertSystemMailTx`. Every caller of `insertSystemMailTx` at main `f744d55f8526` was read. Three transaction functions send a notice about one run and write an observation row for it in the same transaction:

| Transaction function | Notices sent through it | Recipient | Recipient check today |
|---|---|---|---|
| `queueStallNotice` | `stall-check:` to the worker; `stall:` and the frozen, dead, failed, restarted and asleep reports to the coordinator; the run arm of the session stall notices; `brief not taken`; `worker-asleep:` | the run's `sessionId` or `claimedBy` | none: the caller read it earlier in the pass |
| `queueLandingNoticeTx` | `next-to-land:` and `head-held:` (run arm), and the `checks:#` notices | the run's `claimedBy` | the landing cue re-reads the run inside the transaction; the checks notices do not |
| `turnReportAct` | the turn report | the run's `claimedBy` | read inside the transaction |

Every recipient here is a column of the bound run, and every run has exactly one programme, written at insert and never updated.

## 3. The writer

**The check.** The `active` and `episode` arms of the observation writer's predicate gain an optional expected recipient, naming its column (`claimedBy` or `sessionId`) and the session id, and an optional programme, in the compare-and-set shape the `admission` arm already uses. These three functions always pass both: every caller of `queueStallNotice` names the column, `sessionId` for a notice to the worker and `claimedBy` for the rest. Writers on the same arms that send no mail (shadow rows, push-only rungs, the brief retry row, the checks lane's unmailed rows, the turn report's shadow row) pass neither and are unchanged. The `admission` arm keeps answering `run-gone` for its own compare-and-set.

**The refusal.** A mismatch writes nothing and answers a new word, `recipient-changed`, defined once beside the stall watch's other write misses (`STALL_WRITE_MISSES`); adding it widens the admission wake's answer type, though that arm never gives it. It is distinct from `run-gone`, because the checks fold reads `run-gone` as the run having left merging and the landing cue maps it to `episode-changed`. What each caller does with it:

- The stall watch's run and session arms, `sweepBriefs` and `checksEnd` treat it as not sent and latch nothing; the next pass reads the recipient again and sends once.
- `checksDeliver` treats it as held, exactly as it treats a missing recipient today, so it does not latch the fold's reading.
- The landing cue answers it as a no-send with its own reason, `recipient-changed`, never `duplicate` or `episode-changed`.
- The stall watch's restarted arm judges rung 2 once, beside rung 1, so a refused rung 2 is lost, as a `run-gone` one is today.
- The sleep notice and the turn report read the recipient inside the transaction or synchronously just before it, so in one server process the word cannot reach them; were it to, the notice would be lost as a `run-gone` one is today.

The check can fire in practice only where a caller awaits between reading the recipient and writing, as the stall watch does while a reclaim rewrites the claimant. The check applies to the predicate and the evidence insert only. A read the turn report deliberately folds to an unmeasured, quiet verdict stays folded.

**The evidence.** Only a new observation sends new mail, and only that new mail gets an evidence row, bound to the newly assigned mail row id, the verified run, its programme, the observation row and the notice word. A duplicate never binds old mail. If the evidence insert does not write exactly one row, the transaction fails and nothing from it survives. A runless arm writes no evidence: the stall watch's session arm without a run and the landing cue's creation arm.

**One table, one writer.** A new `user_version` migration widens the first slice's `admission_wake_mail` in place with `notice TEXT NOT NULL DEFAULT 'admission-wake'`, with no SQL check on its values, so a newer word never stops an older build. The table is not renamed or replaced. An older build after a rollback keeps inserting into it, naming its own four columns, and its rows are correctly labelled by the default. Dropping or renaming the table would make that older build's admission-wake transaction throw, so wakes would stop after a rollback. The notice words are a closed vocabulary defined once in the server's coordination policy; no wire carries them. The store's one writer is generalised to take the word, and one transaction helper calls it for all four producers (the admission wake and the three functions above). The single-definition census records this widening: one writer, one helper, and that helper's callers listed.

**Unchanged.** No new observation rows: each bound notice already writes one, so the readers of run events see exactly what they see today. Also unchanged: the generic mail helper and the delivery schema; every producer's selection, dedupe key, pause, mail-disabled and capacity checks; the mail's own run and request fields; and subjects and bodies. No route, projection, UI, setting or access grant. Absence of a row still means unknown, never another producer.

## 4. Proof required before landing

| Case | Required observation |
|---|---|
| New notice, each word | Mail, delivery and observation get deliberately different ids. Exactly one evidence row joins the new mail row, with the measured run, programme, observation and notice word. |
| Changed recipient | A claimant or worker that changed after the caller read it: no observation, mail, delivery or evidence, and the answer `recipient-changed`. Reached by calling each transaction function directly with hand-built input. The next pass with the fresh recipient sends once. |
| Not `run-gone` | A recipient change in a checks fold does not mark the run gone and does not latch the fold's reading; at the landing cue it is a no-send with its own reason, not `duplicate` or `episode-changed`. |
| Duplicate | An existing observation for the episode: no second mail and no evidence. Older mail without evidence stays without it. |
| Fault | A throwing evidence insert and a throwing later write, injected through a wrapped port: nothing from the transaction survives. For the lanes (stall watch, brief, checks, landing cue) the next pass then sends exactly once. The turn report's route answers the failure with nothing persisted, and the caller's next report sends once. The one-shot sleep notice logs the failure and is not resent, as today. |
| Runless arms | The stall watch's runless session arm and the landing cue's creation arm write no evidence. |
| Unchanged writers | The same-arm writers that send no mail write the same rows as before, with no evidence. Ordinary session mail and every notice outside this slice write no evidence. |
| Upgrade and rollback | Upgrade a populated database: existing rows read `admission-wake`, and no other old mail gains a row. A frozen copy of today's admission insert, run against the migrated database, writes a correctly labelled row. The tests that rewind migrations gain the matching step for the new column. |

Each identity check and each binding gets a deletion-sensitive test. Independent design review before build, exact-head review before landing. Test success does not establish installation or reader acceptance.

## 5. What the next design covers

These run notices send without a same-transaction observation row, or to a recipient that is not a column of the run. Each needs its own answer before it can bind:

- the wave brief; the work-close, review-close and advance refusals; the dead-dispatch abandon notice; the landing sweep's `merged:#` and `dequeued`; the stale-child reclaim notice; the landing withdrawn and held notices;
- the end request ask, review kept and close refused asks, and the end request withdrawn and declined notices, whose mail carries no run id;
- the flow step, which would reverse the recorded decision that the flows engine writes no run.

The next design must answer, per producer: the run states it sends in and the predicate arm that admits them, including terminal runs; a per-send anchor that never turns an existing dedupe into a one-time send; where the recipient check runs when the recipient is not a run column; what a refusal does where no not-sent outcome exists today; whether the producer's own row (item, flow outcome, journal row) can anchor the evidence instead of a new observation; and which run-event readers move if it adds rows. The independent review of this design's first draft measured each of these on main; the coordinator hands that review to the next design as its starting input.

Out of scope for both: the run-close warning and `runs closed:`, timer packs, Doc comments, pair notices, the ask and approval relays, the kickoff, item ticks and switch items, plan, tracker, request and digest notices, capacity-block wakes, lease and skill rollout notices, the unattended digest, programme acts, provider retry, renewal, the inbox wake, the operator-message nudge, the ask-operator door, the temp-sweep notice, the parked-mail sender notice and the flow move notice. Each has no run, covers several runs or a whole programme, or is the setter's own reminder.

## Where things stand

### Agreed

- The operator answered item 1260 on 2026-12-15: a second writer slice for the remaining run notices, with its own design, review and approval, then the read-plan rewrite.
- Call 5797 split that slice in two after the first draft's independent review: this design, then one for the producers in section 5. The read plan waits for both.
- The first slice landed as Task 6n and is unchanged by this design except for the added notice column.

### Waiting on you

- Approve this design for build. The independent recheck of this revision found its scope sound and asked for the caller-by-caller refusal handling, the landing cue's reason, the split fault proof and the three named out-of-scope notices, which are folded in above.

### Later

- Build, review and land this slice from its reviewed head.
- Design, review and approve the producers in section 5, then build them.
- Rewrite the Programme Mail read plan against both, then its separate access review. A notices-only panel still does not meet the approved Mail scope.
