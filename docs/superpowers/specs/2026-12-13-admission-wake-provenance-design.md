# Admission wake notice provenance

**Spec** · 2026-12-13 · Status: Approved for build 2026-12-14 (item 1215), after an independent design review the same day · Owner: Desktop Polish · Related: [completion plan, Task 6g](../plans/2026-11-23-desktop-polish-completion.md#task-6g-add-the-separate-programme-mail-panel-programme-screen-mail-panel)

## In short

When the scheduler sends a new notice that a run can try again after a capacity refusal, it should record which run and programme it actually verified before sending. Write that fact in the same transaction as the notice. This is a pilot for one existing producer, not a way to reconstruct old notices or to give anyone access to mail. The Programme Mail reader stays parked even if the pilot lands.

## 1. Why start here

Task 6g requires positive evidence that an intended notice came from a verified run. Admission wakes are in the intended notice set, and already have a single producer and one transaction. Runless close and pair notices do not prove this kind of binding.

On main at `bc0656029a15`, [`queueAdmissionWake`](../../../server/src/coord/admissionWakeTx.ts#L20-L37) records the observation, creates mail and delivery, stamps the waiter, and wakes its scoped capacity blocks. Its observation guard checks that the run is idle, still waiting on the same refusal, and has some claimant; it does not check the claimant against the chosen waiter or read the canonical programme. The duplicate arm can stamp the waiter, so it needs the identity check too. The producer's wake selection, refusal checks, pause and mail-disabled checks stay where they are.

## 2. What the writer records

The existing admission-wake transaction is the sole producer for this pilot. It uses the checked run identity for the mail, its envelope and the evidence, not the earlier candidate alone.

```mermaid
flowchart TD
  Pick[Chosen admission waiter] --> Check{Run still matches claimant, programme and refusal?}
  Check -- No --> Stop[No writes]
  Check -- Yes --> Seen{Observation result}
  Seen -- Refused --> Stop
  Seen -- Duplicate --> Stamp[Stamp existing wake only]
  Seen -- New --> Mail[Insert notice and delivery]
  Mail --> Bind[Record evidence for the new mail ID]
  Bind --> Wake[Stamp wake and wake its capacity blocks]
  Stamp --> Commit[Commit together]
  Wake --> Commit
  Mail -- Failure --> Rollback[Roll back every write]
  Bind -- Failure --> Rollback
  Stamp -- Failure --> Rollback
  Wake -- Failure --> Rollback
```
*Figure 1. This producer records evidence only for a new notice whose run it verified; a duplicate never gives old mail new evidence.*

Remeasure the run inside the transaction, before the observation writer can take either arm. Require the exact nonempty candidate claimant, the run's `program` column (written once at insert and never updated) and the refusal episode; preserve the observation writer's existing idle-state and wait predicates. The re-measurement is the observation writer's own: widen the `admission` arm of its existing predicate (`ObservationPredicate` in the store) with the claimant and programme, rather than adding a second read before it. Do not substitute the scheduler's eligible-waiter list: that list excludes already-woken rows, but a valid duplicate can still stamp the wake. Keep the existing observation key `(runId, detail)`, whose detail names the claimant and refusal time. Use measured run and waiter facts for the notice, envelope and scoped capacity-block selection. A mismatch returns the existing `{queued: false, why: 'run-gone'}` outcome without an observation, mail or wake stamp. A failed read is a transaction failure, not a match or a stale-waiter result.

Use one additive, private coordination table, `admission_wake_mail (mailId INTEGER PRIMARY KEY REFERENCES mail(id), runId INTEGER NOT NULL REFERENCES runs(id), program TEXT NOT NULL, eventId INTEGER NOT NULL)`, added by the next `user_version` migration entry. Each row binds the newly assigned **mail row ID** to the verified run ID, its programme and the observation row of that wake episode (`eventId`), the strongest binding available. The primary key on `mailId` makes one row per mail a mechanism, not a check. One new store method writes it, declared on the watcher's coordination port beside the other wake writers, and a writer census in the single-definition tests keeps it the table's only writer, so the rows are insert-only. The transaction uses the returned `mailId`, not `deliveryId` or the observation ID. Keep the generic mail helper and delivery schema unchanged. Absence means there is no verified binding from this writer: a reader treats a missing row as unknown, never as proof the mail came from another producer, because mail an older build writes, before or after a rollback, legitimately has none. Retain the evidence alongside its mail, which is not pruned today. A binary rollback leaves the newer database in place; restoring an older database snapshot restores its evidence state too.

After a successful guard, a required write that reports no change is different from a stale candidate. If the evidence insert does not write exactly one row, the waiter stamp misses, a selected live matching block's stamp misses, or a required write throws, fail the transaction. Blocks that do not match are not selected and are left alone. No success log or feed event precedes commit. The lane still charges its in-memory budget before attempting the write; failure does not promise another attempt within the same pass.

No existing mail is relabelled, even if its old observation makes today's pass a duplicate. The admission notice's request link stays null, even when its run belongs to a request. A later reader must independently check request ownership and exclude absent or conflicting run, programme or request links before its cap. Evidence of origin is not permission to read. This pilot adds no route, projection, UI, setting or access grant.

## 3. Alternatives

| Approach | Judgment | Status |
|---|---|---|
| Reuse `mail.runId`, the sender label or the notice text | None proves which transaction produced the mail or which programme it verified. | Rejected |
| Give every system-mail caller a way to attach evidence | Gives unrelated producers a new write contract before their own identity guarantees have been reviewed. | Deferred |
| Bind new admission-wake mail at its existing transaction | One useful producer, one write boundary, and no new read surface. Prefer an additive evidence record over treating any old field as a proof. | Proposed |

## 4. Proof required before landing

Use fixture databases and the existing wake lane and store tests. Prove what persisted, not just what the function said it did. The lane reads its waiters and writes in one synchronous step, so the cases that need a stale or duplicate state call the admission-wake transaction directly with a hand-built waiter or a hand-built observation row, as each row below says.

| Case | Required observation |
|---|---|
| New wake | Give the mail, delivery and observation deliberately different IDs. Exactly one evidence row joins the new mail row. It names the measured run and programme; mail, envelope, observation, wake stamp and scoped blocks agree. A request-linked run still sends an admission notice with no request link. |
| Stale candidate | Call the transaction directly with a hand-built waiter; the lane cannot reach this state. Changed claimant, wrong programme, newer refusal or no qualifying waiter leaves no writes. Exercise both an unobserved wake and a candidate whose observation already exists; neither may stamp anything using stale identity. |
| Valid duplicate or old-format retry | Build the fixture by hand: an existing observation row for the episode with the waiter's woken stamp empty or older than its refusal. No second mail, observation or evidence, and no block wake. Only the original idempotent wake-stamp behavior survives. An older mail with no evidence remains without it. |
| Evidence or later write fails | Inject the fault through a wrapped watcher coordination port: a throwing insert, a throwing later write, and a stamp miss as a stub that returns false (real SQL cannot miss inside the lock). No partial observation, mail, delivery, evidence or wake stamps survive. Removing the fixture fault permits exactly one normal wake at the next eligible pass. |
| Neighbouring producers | Ordinary mail, runless notices and the separate capacity-block-only path create no such evidence. Existing pause, disabled-mail and capacity-scope cases still hold. |
| Send-back waiter | A waiter whose notice uses the send-back wording gets the same single evidence row as any other new wake. |
| Upgrade and older writer | Upgrade a populated fixture without creating evidence for old mail. The tree holds no older build, so the test keeps a frozen copy of today's insert, mail and stamp sequence and runs it against a database migrated to the new version. Prove an older build's admission-wake path against the newer database leaves existing evidence intact and writes none for its new wake. Reopen with the newer build and prove a retry of the old writer's wake does not backfill it. |

Require deletion-sensitive tests for the identity check and the binding. Obtain independent design review before build and separate exact-head code review before landing. Test or fixture success does not establish installation or reader acceptance.

## Where things stand

### Agreed

- Task 6g calls for a separately planned and reviewed, forward-only writer. It does not permit a narrower Mail panel or a new access grant.
- This design was approved for build on 2026-12-14 (item 1215). The independent design review of that day found nothing blocking, and its fixes (the outcome's name, the programme column, the table and its one writer, the predicate's owner, and how each proof is reached) are folded in above. The approval grants no reader or access change.
- The pilot has its own Work ticket, `admission-wake-provenance-writer`, and its own plan task, [Task 6n](../plans/2026-11-23-desktop-polish-completion.md#task-6n-record-which-run-an-admission-wake-notice-verified-admission-wake-provenance-writer). It runs in its own run, not in the Mail panel's.

### Waiting on you

- Nothing.

### Later

- Build and review the pilot, then land it from its reviewed head.
- Keep the Programme Mail read plan parked until the writer has useful coverage and the reader's separate access review passes.
