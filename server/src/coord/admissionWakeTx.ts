// L3 (coord, context C5 Coordination; D-6095, fleet-capacity W1-4, re-grounded by the waiting-workers plan Task 4; Task 6n,
// `admission-wake-provenance-writer`): the admission wake's ONE write. The observation row, the mail, the evidence row binding
// that mail to the run it verified, and the `admissionWokenAt` stamp go in ONE transaction, the stall watch's pattern
// (`rundefsTx.ts#queueStallNotice`): the row is the once-only key, so a restart between passes never re-sends, and a refused write
// leaves nothing behind. The claimant's `capacity` blocks for the woken run are woken in it too. Not `queueSystemMail`: its dedupe
// asks only for an OUTSTANDING mail, so a wake the coordinator already acked would be sent again. It lives beside `rundefsTx.ts`
// rather than in it because that file is held under a freeze while this lands (capacity-task4-notes.md, slug wake-tx-own-file); its
// one caller is the `admissionWake` lane's pass (`admissionWakeLane.ts#wakeOne`).
//
// WHAT IT WRITES (spec 2026-12-13): the observation writer re-measures the run first, with the candidate's own claimant and
// programme in its predicate, so a stale candidate is `run-gone` before either arm can write. A NEW wake then writes the mail and
// its delivery, one `admission_wake_mail` row keyed by the new MAIL row's id (never the delivery's or the observation's), the
// stamp and the scoped blocks. A DUPLICATE writes only the stamp: it binds no mail, so an older wake's mail never gains evidence.
// A required write that reports no change after the guard passed is not a stale candidate: it throws, and `tx` rolls the whole
// wake back (the lane catches it and the next pass asks again). Nothing is logged or pushed before commit.
import { tx } from './tx.js';
import { insertSystemMailTx } from './rundefsTx.js';
import { admissionWakeDetail, admissionWakeMail, blockWokenWith, type AdmissionWaiter } from './admissionWake.js';
import type { StallObservation } from './store.js';
import type { WatcherCoordPort } from './ports.js';

/** What `queueAdmissionWake` did. `duplicate`: this refusal's wake was already recorded (and its mail sent); `run-gone`:
 *  the run moved, was refused again, changed claimant or programme, or lost its claimant since the lane read it, so nothing is written. */
export type AdmissionWakeQueued =
  | { queued: true; mailId: number; deliveryId: number; eventId: number }
  | { queued: false; why: Extract<StallObservation, { recorded: false }>['why'] };

export function queueAdmissionWake(coord: WatcherCoordPort, w: AdmissionWaiter, at: number): AdmissionWakeQueued {
  return tx(coord.db, (): AdmissionWakeQueued => {
    const seen = coord.insertObservation(w.runId, admissionWakeDetail(w), at,
      { kind: 'admission', refusedAt: w.lastRefusedAt, claimedBy: w.claimedBy, program: w.program });
    if (!seen.recorded) {
      // A duplicate is a wake already sent for this very refusal: the run's own woken stamp is made true (idempotent) so it
      // leaves the eligible list and stops spending the wake budget, and no second mail goes out. It wakes no block: a block
      // is woken only beside a mail of its own, on the recorded arm below (review 2907 F7). It binds no evidence either: the
      // mail it stands for was sent by an earlier transaction, which either wrote its evidence then or was an older build's.
      if (seen.why === 'duplicate') stampWoken(coord, w, at);
      return { queued: false, why: seen.why };
    }
    const words = admissionWakeMail(w);
    const q = insertSystemMailTx(coord, { program: w.program }, {
      fromId: 'operator', toId: w.claimedBy, runId: w.runId, kind: 'status', subject: words.subject, body: words.body,
    });
    if (!coord.insertAdmissionWakeMail(q.mailId, w.runId, w.program, seen.eventId)) {
      throw new Error(`admission wake of run ${w.runId}: the evidence row for mail ${q.mailId} was not written`);
    }
    stampWoken(coord, w, at);
    wakeCapacityBlocks(coord, w, at);
    return { queued: true, mailId: q.mailId, deliveryId: q.deliveryId, eventId: seen.eventId };
  });
}

/** The run's woken stamp, a REQUIRED write: the guard just proved the run waits (`admissionWaitSince` set), so the stamp that
 *  reports no change is a fault, not a stale candidate, and it throws to roll the transaction back. */
function stampWoken(coord: WatcherCoordPort, w: AdmissionWaiter, at: number): void {
  if (!coord.markAdmissionWoken(w.runId, at)) throw new Error(`admission wake of run ${w.runId}: the wake stamp was not written`);
}

/** The claimant's live blocks parked on `capacity` for the woken run are woken with the wake (amendment A8-3 of D-8126,
 *  scoped to the run by the capacity follow-ups, `blockWokenWith`): the block-wake lane leaves `capacity` to this lane
 *  (`coordCalls.ts#blockWakeDue`), and, as there, a block is never woken without its mail: `markBlockWoken`, the one
 *  writer of `wokenAt`, runs in this same transaction. A block this selected whose stamp reports no change is a fault
 *  (it was live a moment ago, and nothing else runs inside the transaction), so it throws and the wake is withdrawn. */
function wakeCapacityBlocks(coord: WatcherCoordPort, w: AdmissionWaiter, at: number): void {
  for (const b of coord.liveBlocksOf(w.claimedBy, at)) {
    if (!blockWokenWith(b, w)) continue;
    if (!coord.markBlockWoken(b.id, at)) throw new Error(`admission wake of run ${w.runId}: the stamp of block ${b.id} was not written`);
  }
}
