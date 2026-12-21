// The stall watch's `asleep` arm (D-9723). Ring L1, context C5 (Coordination): pure and clock-free (`now` is an
// argument); it imports from `stall.ts` and `stall.ts` imports nothing from it, the `coordBall.ts` shape, so the capped
// `stall.ts` (growth cap, D-8635) only names the arm in its total tables.
//
// THE GAP. The run verdict holds every `stopped` worker as a deliberate stop (`lifecycle-stopped`, D-3610). A worker the
// waiting-worker sleep lane hibernates (D-8790) is `stopped` too, and that lane tells the coordinator at most
// `WORKER_ASLEEP_MAILS_PER_RUN` times a run (D-8791). After that nothing escalated: one measured run read `working` for
// seven weeks with its worker asleep for eight days.
//
// THE ARM. Asked by the lane after the run verdict, and only where that verdict holds `lifecycle-stopped` (so a `stopped`
// worker with the wave-2 facts, past every earlier step). Keyed on the sleep's own instant, `asleepSince` (the
// registry's hibernated time, `SessionRecord.hibernatedAt`): a wake ends the episode and a new sleep is a new key. On an
// ACTIVE run only (a parked producer's run is no candidate), ASLEEP_STALL_MS after the sleep: rung 1, a `stall:` report to
// the run's claimant asking it to close, abandon or wake the run, or an operator push when the run has no claimant or
// coordination is paused. ASLEEP_OPERATOR_MS after a rung 1 that went to a coordinator, with the worker still asleep on the
// same open run: rung 2, one operator push. Every rung is a `run_events` observation first, through the lane's one
// `applyStall`, so a restart never re-sends; a shadow row stands only while the arm is shadow (`rungDoneAt`, D-3572).
// A wave-2 arm (`STALL_ARM_WAVE`): shadow until `stall-watch-w2-live` (D-3605). `mail-disabled` holds the coordinator
// report and lets the operator push through, as `stallMailDisabledHold` does for every arm.
import { ACTIVE_RUN_STATES } from '../../../shared/api.js';
import {
  holdVerdict, rungDoneAt, stallNotifyDelivery, stallReportHead, stallRunLabel, stallRunWho, stallSafe, stallSentences,
  stallSilence, stallSpan, stallUtc, stallUtcSec, stallW2ReportSubject, stallWorkerRef,
  type StallFacts, type StallInput, type StallVerdict,
} from './stall.js';

/** Rung 1's wait. *Chosen*: the sleep lane already tells the coordinator at each sleep, so this rung is for the run nobody
 *  came back to. Three days covers a weekend plus a working day of a deliberate wait; the measured run had slept eight. */
export const ASLEEP_STALL_MS = 3 * 24 * 3_600_000;
/** Rung 2's wait after rung 1. *Chosen*: a day, because a coordinator that is itself asleep is woken by rung 1's mail and
 *  may take its own renewal before it acts. */
export const ASLEEP_OPERATOR_MS = 24 * 3_600_000;

export type StallAsleepNotify =
  | { readonly act: 'notify'; readonly arm: 'asleep'; readonly rung: 1; readonly key: number; readonly to: 'coordinator'; readonly coordinatorId: string }
  | { readonly act: 'notify'; readonly arm: 'asleep'; readonly rung: 1 | 2; readonly key: number; readonly to: 'operator' };

/** The arm's step over the run verdict `base`: `base` unchanged unless it holds `lifecycle-stopped` and a rung is due. A
 *  sleep instant that is null, not a safe integer, or in the future never fires. */
export function stallAsleepStep(input: StallInput, base: StallVerdict, asleepSince: number | null, now: number): StallVerdict | StallAsleepNotify {
  if (base.act !== 'hold' || base.why !== 'lifecycle-stopped') return base;
  const p = input.subject.primary;
  if (asleepSince === null || !Number.isSafeInteger(asleepSince) || asleepSince > now) return base;
  if (!(ACTIVE_RUN_STATES as readonly string[]).includes(p.state) || now - asleepSince < ASLEEP_STALL_MS) return base;
  const key = asleepSince;
  const r1At = rungDoneAt(input, 'asleep', 1, key);
  if (r1At === null) {
    if (input.coordinationPaused || p.claimedBy === null) return { act: 'notify', arm: 'asleep', rung: 1, key, to: 'operator' };
    // `lane-honours-mail-disabled` (D-3636): a report that would SEND mail holds; shadow still records.
    if (input.arming.mailDisabled === true && stallNotifyDelivery('asleep', 'coordinator', input.arming, 1) === 'send') return holdVerdict('mail-disabled');
    return { act: 'notify', arm: 'asleep', rung: 1, key, to: 'coordinator', coordinatorId: p.claimedBy };
  }
  // Rung 1 went to the operator when the run had no claimant: nobody else is left to ask.
  if (p.claimedBy === null || rungDoneAt(input, 'asleep', 2, key) !== null) return base;
  return now - r1At >= ASLEEP_OPERATOR_MS ? { act: 'notify', arm: 'asleep', rung: 2, key, to: 'operator' } : base;
}

/** Rung 1's report to the coordinator: a `stall:` subject of kind `asleep`, measured facts only. */
export function stallAsleepReportMail(input: StallInput, facts: StallFacts, n: StallAsleepNotify, now: number): { readonly subject: string; readonly body: string } {
  if (n.to !== 'coordinator') throw new RangeError(`stallAsleepReportMail: rung ${n.rung} goes to the ${n.to} as a push, never a report`);
  const run = input.subject.primary;
  const span = stallSpan(now - n.key);
  return {
    subject: stallW2ReportSubject(run, 'asleep', `asleep ${span}`),
    body: [
      stallReportHead(run),
      `${stallWorkerRef(run)} was put to sleep at ${stallUtcSec(n.key)} and has slept for ${span}, while the run stays open. No mail from the worker ${stallSilence(run, facts, now, stallUtcSec)}.`,
      'Ack this and act once: close the run if its work is done, abandon it if it is not wanted, or wake the worker (mail it, or send the run back) if the run still has work. If the run waits on someone, mail them and say so here. The operator is told in a day if the worker still sleeps on this run.',
    ].join('\n'),
  };
}

/** The operator push, rung 1 (no claimant, or coordination paused) or rung 2 (the coordinator did not act). */
export function stallAsleepPushText(input: StallInput, n: StallAsleepNotify, now: number): { readonly title: string; readonly body: string } {
  if (n.to !== 'operator') throw new RangeError('stallAsleepPushText: rung 1 to a coordinator is a report, never a push');
  const run = input.subject.primary;
  const coordinator = run.claimedBy === null ? 'none' : stallSafe(run.claimedBy);
  const slept = `${stallRunLabel(run)}: worker ${stallSafe(run.sessionId)} was put to sleep at ${stallUtc(n.key)} and has slept for ${stallSpan(now - n.key)} while the run stays open.`;
  const asked = n.rung === 2
    ? `Its coordinator ${coordinator} was asked a day ago to close, abandon or wake the run, and the worker still sleeps.`
    : stallRunWho(input).unreported;
  return { title: `⚠ asleep › ${stallSafe(run.workspace ?? run.sessionId)}`, body: stallSentences(slept, asked, 'Close or abandon the run, or wake the worker.') };
}
