// D-5896 (ARCH-05, #551): the TRANSACTION half of `rundefs.ts`. The server's own mail writes live here. They are
// `queueSystemMail`, its body `insertSystemMailTx`, the stall watch's `queueStallNotice` and the run-less `queueRunlessNotice`
// (its run-less arm, shared with the delegation lane's lease notices). Each runs under `tx`.
// `rundefs.ts` keeps the pure half: the markers, the hold-reason rule, the sibling rule and the mail vocabulary.
// A policy file that needs only a marker now loads no transaction code. `tx` comes from `./tx.js` and not
// `./db.js`, so even the two policy files that queue mail (`close.ts`, `kickoff.ts`) load no `node:sqlite`.
// `coord-policy-rings.test.ts` pins both halves.
import { tx } from './tx.js';
import { renderEnvelope } from './envelope.js';
import type { CoordStore, RunRow, StallObservation } from './store.js';
import { runNoticeDecision } from './rundefs.js';
import type { RunNoticeBind, RunNoticeMode, RunNoticeWord, SystemMailSender } from './rundefs.js';
import type { HeldReason, UnboundReason } from './stall.js';
import type { WatcherCoordPort } from './ports.js';
import type { MailKind } from '../../../shared/api.js';
import { readChecksRowDetail } from '../../../shared/landing.js';

/**
 * What `queueSystemMail` did, said out loud (D-1042). It used to return `void`
 * and short-circuit its dedupe with a bare `return`, so "queued just now" and
 * "an identical one is already outstanding" reached every caller as the same
 * non-answer — the overloaded seam this codebase treats as a defect class. The
 * three run-mail callers can live without the distinction (each has at most one
 * instance in flight per run by construction); a route that must answer an
 * operator cannot, and wave 5's re-kickoff — which most often targets a session
 * that still has an unacked kickoff — least of all.
 *
 * The false arm carries no reason string on purpose: there is exactly ONE
 * condition under which this function declines, and a vocabulary with a single
 * member is a distinction pretending to exist.
 */
export type SystemMailQueued =
  | { queued: true; mailId: number; deliveryId: number }
  | { queued: false };

/**
 * The SERVER's OWN mail — the wave brief (dispatch), a done-claim rejection
 * mailed back (close, advance, and the review close's `review-done-rejected`),
 * the program kickoff (kickoff.ts), and the ask pre-emption lane's parent nudge
 * (`watch.ts`'s `FleetWatcher.hold`) — queued
 * DIRECTLY rather than through `POST /api/mail`'s ingress. The ingress exists to
 * police attribution for a message this server did not originate (spec:136-148: a
 * box token authenticates the box, `{fromId,fromUuid}` is verified against
 * the registry); a message the SERVER itself is sending has no sender
 * session to be stale about, so re-entering that gate would be checking a
 * fact that cannot fail against itself. The sender is used as both `fromId` and
 * `fromUuid` — a fixed ROLE identity, not a registry row. Mirrors the ingress
 * route's own tx shape exactly (insert mail, insert delivery so its own id
 * exists, render the envelope AGAINST THE DELIVERY ID, land it) — see that
 * route's comment on `setDeliveryEnvelope` for why the two ids cannot be assumed
 * to walk together.
 *
 * `run` and `m.runId` are nullable since wave 4 (D-1039/D-1040): the program
 * kickoff is sent BEFORE run 1 exists, because opening run 1 is the first thing
 * it asks its recipient to do. The alternative — synthesising a
 * `{program: slug, wave: 0, waveOf: null}` at the call site — compiles and even
 * works, since `renderEnvelope` skips all three fields when `runId === null`, but
 * it asserts a run that does not exist. The type expresses the condition instead.
 *
 * ITS BODY IS `insertSystemMailTx` below (stall watch wave 1). This function is
 * that body's dedupe plus the one transaction around it, and it behaves exactly
 * as it did before the split. `queueStallNotice` is the body's second caller: it
 * dedupes on a `run_events` observation row instead, and opens its own
 * transaction, because `tx` is not re-entrant.
 *
 * The dedupe read (`hasOutstandingMail`) runs INSIDE the transaction, on both forms, so the check and the write cannot be
 * split. ONE answer changed (D-9969): a duplicate sent from inside a caller's already-open transaction now reaches
 * `BEGIN IMMEDIATE` and throws a nested-transaction error, where it used to answer `{queued: false}` without reaching it.
 * No caller sends from inside an open transaction (`stall-store.test.ts`, "checks for outstanding mail inside its one
 * transaction", pins the throw). With a binding (run notice provenance remaining, the anchor form) the body is `sendRunNoticeTx`
 * instead: the mail is bound to the run's newest transition, sent unbound, or held, per the binding's mode. A duplicate is
 * still `{queued: false}` with no `held` member, and writes no evidence.
 */
// The binding form is declared first, so that `ReturnType<typeof queueSystemMail>` (the last overload) stays `SystemMailQueued`.
export function queueSystemMail<M extends RunNoticeMode>(
  coord: WatcherCoordPort,
  run: Pick<RunRow, 'program' | 'wave' | 'waveOf'> | null,
  m: SystemMailInput,
  b: RunNoticeBinding<M>,
): RunNoticeAnswer<M> | { queued: false };
export function queueSystemMail(
  coord: WatcherCoordPort,
  run: Pick<RunRow, 'program' | 'wave' | 'waveOf'> | null,
  m: SystemMailInput,
): SystemMailQueued;
export function queueSystemMail(
  coord: WatcherCoordPort,
  run: Pick<RunRow, 'program' | 'wave' | 'waveOf'> | null,
  m: SystemMailInput,
  b?: RunNoticeBinding,
): SystemMailQueued | RunNoticeSent {
  // Review finding 33: don't requeue an identical outstanding system mail.
  // The calls in this file — `wave-brief` (dispatch), `wave-done-rejected`
  // (close, on a re-measurement refusal) and `wave-advance-rejected`
  // (advance) — each have at most ONE outstanding instance in flight per run
  // by construction; a retry landing here again (the coordinator's own retry
  // loop, or a few taps of a PWA button) is restating a fact the recipient
  // has already been told, not a new one, and previously inserted a fresh
  // `mail` + `mail_deliveries` row — a fresh, non-collapsing push
  // (spec:236-237) and a fresh `feed_events` row — on EVERY retry, unbounded.
  // `recordRejection` (the caller's own audit log) is unaffected: this only
  // guards the MAIL queue, never the record of the refusal itself.
  // The dedupe read is inside the transaction on purpose: check and write are one unit, so a duplicate now takes the write
  // lock once (it used to return without it). That is the one changed answer (D-9969): called from inside a caller's open
  // transaction, a duplicate now throws a nested-transaction error where it used to answer `{queued: false}`.
  return tx(coord.db, (): SystemMailQueued | RunNoticeSent => {
    if (coord.hasOutstandingMail(m.fromId, m.runId, m.toId, m.subject)) return { queued: false };
    if (b !== undefined) return sendRunNoticeTx(coord, b, run, m);
    const q = insertSystemMailTx(coord, run, m);
    return { queued: true, mailId: q.mailId, deliveryId: q.deliveryId };
  });
}

/** The mail `queueSystemMail` takes, as it always did: no `wake`, `deliverTo` or `requestId` (its dedupe key ignores them).
 *  `sendRunNoticeTx` and the run-less helper take `insertSystemMailTx`'s wider `m`, which this is assignable to. */
type SystemMailInput = { fromId: SystemMailSender; toId: string; runId: number | null; kind: MailKind; subject: string; body: string };

/** A run notice's binding: `RunNoticeBind` and the port handle it reads the run's anchor through and writes its evidence with.
 *  `runNoticeAnchor` joined `WatcherCoordPort` with the first watcher producers that build a binding (the brief, the close
 *  refusals, the abandon and the stale child). A `CoordStore` is assignable here. */
export interface RunNoticeBinding<M extends RunNoticeMode = RunNoticeMode> extends RunNoticeBind<M> {
  readonly handle: Pick<WatcherCoordPort, 'runNoticeAnchor' | 'insertRunNoticeMail'>;
}
/** What `send-unbound` can answer: never held. */
export type RunNoticeUnboundSent =
  | { queued: true; mailId: number; deliveryId: number; eventId: number }
  | { queued: true; mailId: number; deliveryId: number; unbound: UnboundReason };
/** What `sendRunNoticeTx` answers in `hold`: the unbound arms, or nothing written and the reason it was held. */
export type RunNoticeSent = RunNoticeUnboundSent | { queued: false; held: HeldReason };
export type RunNoticeAnswer<M extends RunNoticeMode> = M extends 'send-unbound' ? RunNoticeUnboundSent : RunNoticeSent;

/** The one log line of a `send-unbound` notice that went out unbound: the mail was sent, bound to no transition, and the
 *  reason says why. A bound send, a duplicate and a mail that was never queued log nothing. */
export function warnUnboundNotice(notice: RunNoticeWord, runId: number, sent: { queued: boolean }): void {
  if ('unbound' in sent) console.warn(`ccrc-server: ${notice} of run #${runId} sent unbound (${String(sent.unbound)})`);
}

/**
 * The ANCHOR form of the run notice helper (run notice provenance remaining; spec 2026-12-15): reads the run's anchor once
 * (`runNoticeAnchor`), asks `runNoticeDecision` what to do (F-8's order and the mode are decided there and nowhere else), and
 * writes. `held` writes nothing. Otherwise it inserts the mail (`insertSystemMailTx`) and, only for a `bound` decision, the
 * evidence row naming the run's newest transition (`insertRunNoticeMail`); an unbound mail carries its reason in the answer
 * and no evidence. It throws, as `bindRunNoticeMailTx` does, when the writer answers false. It OPENS NO TRANSACTION (`tx` is
 * not re-entrant): the caller holds one, so the read and the writes are one unit. `m.runId` may be null (a run-less notice
 * bound to a run): the mail names none and the evidence names `b.runId`.
 */
export function sendRunNoticeTx<M extends RunNoticeMode>(
  coord: Pick<WatcherCoordPort, 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>,
  b: RunNoticeBinding<M>,
  run: (Pick<RunRow, 'program'> & Partial<Pick<RunRow, 'wave' | 'waveOf'>>) | null,
  m: Parameters<typeof insertSystemMailTx>[2],
): RunNoticeAnswer<M> {
  const read = b.handle.runNoticeAnchor(b.runId);
  const decision = runNoticeDecision(read, b.want, b.mode);
  if (decision.send === 'held') return { queued: false, held: decision.held } as RunNoticeAnswer<M>;
  const q = insertSystemMailTx(coord, run, m);
  if (decision.send === 'unbound') {
    return { queued: true, mailId: q.mailId, deliveryId: q.deliveryId, unbound: decision.unbound } as RunNoticeAnswer<M>;
  }
  // Bound: the decision is `bound` only for a present run, and the evidence names the programme that read measured.
  if (read === null) throw new Error(`${b.notice} notice of run ${b.runId}: a bound decision over an absent run (runNoticeDecision never answers it)`);
  if (!b.handle.insertRunNoticeMail(q.mailId, b.runId, read.program, decision.eventId, b.notice)) {
    throw new Error(`${b.notice} notice of run ${b.runId}: the evidence row for mail ${q.mailId} was not written`);
  }
  return { queued: true, mailId: q.mailId, deliveryId: q.deliveryId, eventId: decision.eventId } as RunNoticeAnswer<M>;
}

/**
 * `queueSystemMail`'s BODY, extracted (stall watch wave 1) so a second caller
 * can run it inside a transaction that also holds its own row. It inserts the
 * mail, inserts the delivery so the delivery id exists, renders the envelope
 * AGAINST THAT ID, and lands it (`setDeliveryEnvelope`'s docstring says why the
 * two ids cannot be assumed to walk together). It OPENS NO TRANSACTION: `tx` is
 * `BEGIN IMMEDIATE` and not re-entrant, so each caller holds one around it
 * (`queueSystemMail` above, `queueStallNotice` below). It never dedupes: that is
 * each caller's own rule.
 */
export function insertSystemMailTx(
  // The three members it uses, and no more (review 4899 F3): a caller may hand it a port that reaches no run writer.
  coord: Pick<WatcherCoordPort, 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>,
  run: (Pick<RunRow, 'program'> & Partial<Pick<RunRow, 'wave' | 'waveOf'>>) | null,
  m: { fromId: SystemMailSender; toId: string; runId: number | null;
       kind: MailKind; subject: string; body: string;
       /** `never`: the mail sweep's hibernated gate holds this delivery and asks no wake (D-8073). */
       wake?: 'never';
       /** The session a role-addressed mail is delivered to (Overlord W1: the timer lane's mail to `overlord`, delivered to
        *  the bound session): the delivery and the envelope take it, and the mail row keeps `toId`, as the mail route does
        *  for a role. Absent: `toId` is the session. */
       deliverTo?: string,
       /** The Overlord's request this mail belongs to (request ids A). Absent: names none, as before. */
       requestId?: number },
): { mailId: number; deliveryId: number } {
  const inserted = coord.insertMail({ fromId: m.fromId, fromUuid: m.fromId, toId: m.toId,
    runId: m.runId, kind: m.kind, subject: m.subject, body: m.body, artifacts: [],
    ...(m.requestId === undefined ? {} : { requestId: m.requestId }) });
  const to = m.deliverTo ?? m.toId;
  const delivery = coord.queueDelivery(inserted.id, to, '', null, m.wake ?? null);
  const envelope = renderEnvelope({ id: delivery.id, fromId: m.fromId, toId: to, runId: m.runId,
    program: run?.program ?? null, wave: run?.wave ?? null, waveOf: run?.waveOf ?? null,
    kind: m.kind, subject: m.subject, body: m.body, artifacts: [] });
  const stamped = coord.setDeliveryEnvelope(delivery.id, envelope);
  // Structurally impossible inside the caller's transaction — the row was
  // inserted three lines up and nothing else can see it. THROWN rather than
  // ignored because every caller runs this under `tx`, which rolls back on
  // throw and rethrows. If the impossible happens, the whole mail is withdrawn
  // (and, under `queueStallNotice`, a run notice's observation row with it: a
  // run-less notice, `queueRunlessNotice`'s, writes none) rather than accepted with the placeholder
  // envelope, which carries no `ack:` line and so names no delivery id to ack.
  //
  // The throw ESCAPES to every caller, deliberately. Three functions call this
  // one. The first is `queueSystemMail`, and through it that function's seven
  // callers in five files: `close.ts`'s `closeRun` and its module-private
  // `closeReviewRun` (the review close's own rejection), `dispatch.ts`'s
  // `dispatchRun`, `kickoff.ts`'s `queueProgramKickoff`, `routes.ts`'s
  // `POST /api/runs/:id/advance` handler, and `watch.ts`'s `FleetWatcher.hold`
  // (the ask pre-emption lane's parent nudge) and `FleetWatcher.sweepLanding`
  // (the merge queue's two landing notices, landing-order wave 2, which
  // catches the throw per row). The second is `queueStallNotice`
  // below, the stall watch's notices on a run; its run-less arm is the third, `queueRunlessNotice`,
  // which the delegation lane's lease notices call too. Kit wave 15 adds `flows/flowsStore.ts`'s `recordFlowEntry`, the
  // Flows engine's step mail, inside the transaction that also writes its outcome row, so a throw withdraws both. Later
  // lanes call it too and are not all listed here (the doc-comment lane, for one): this list is the run-mail story, not a
  // census. Every caller's false arm already means
  // "declined", a different and true statement a failure must not borrow.
  //
  // THAT LIST NAMES ITS CALLERS, and carries no line numbers, deliberately.
  // It cited lines through two corrections, and the second went stale inside
  // a single wave: an edit anywhere ABOVE a call site moves it while the call
  // itself does not change. The enclosing function is what identifies a
  // caller. It said "all five" for waves while `closeReviewRun` was a sixth.
  if (!stamped.ok) throw new Error(`delivery ${delivery.id} unstampable: ${stamped.why}`);
  return { mailId: inserted.id, deliveryId: delivery.id };
}

/**
 * The evidence of one NEW run notice (run notice provenance; spec 2026-12-15, widening 2026-12-13's): binds the notice's MAIL row to the run
 * and programme its transaction verified, to the observation row of its episode and to the producer's word. It is the ONE helper
 * that calls `CoordStore.insertRunNoticeMail`, and it runs INSIDE the producer's own transaction, after `insertSystemMailTx` and
 * the observation row, so a row that is not written withdraws the whole notice: it throws when the writer answers false (the
 * insert reports no change), and `tx` rolls the transaction back. It opens no transaction (`tx` is not re-entrant). A duplicate,
 * a refused or a run-less notice binds nothing and never calls it.
 *
 * This is the OBSERVATION form (the four landed words, whose evidence names their `run_events` observation row). The words
 * that anchor to a run transition go through `sendRunNoticeTx`, the anchor form, which writes the same row through the same
 * store member.
 */
export function bindRunNoticeMailTx(
  coord: Pick<WatcherCoordPort, 'insertRunNoticeMail'>,
  notice: RunNoticeWord,
  mailId: number,
  run: { id: number; program: string },
  eventId: number,
): void {
  if (!coord.insertRunNoticeMail(mailId, run.id, run.program, eventId, notice)) {
    throw new Error(`${notice} notice of run ${run.id}: the evidence row for mail ${mailId} was not written`);
  }
}

/** What `queueStallNotice` did. `why` is `StallObservation`'s own refusal,
 *  derived rather than respelled: a run notice declines exactly when its
 *  observation row does, and a run-less one answers `duplicate` when its
 *  subject was already sent. `eventId` is the observation row's id, and null
 *  for a run-less notice, which writes none. */
export type StallNoticeQueued =
  | { queued: true; mailId: number; deliveryId: number; eventId: number | null }
  | { queued: false; why: Extract<StallObservation, { recorded: false }>['why'] };

/**
 * The stall watch's run notice (spec 2026-09-29 §4.2): r1's stall-check to the
 * worker and r2's report to the coordinator. It runs in ONE transaction: first
 * the `run_events` observation row that dedupes the rung
 * (`insertStallObservation`), then the mail from `operator`
 * (`insertSystemMailTx`). If the mail write throws, the row rolls back with it,
 * so a failed send never burns its rung. If the row is a duplicate, the run
 * is gone (absent or no longer active, D-3584) or its recipient changed since the
 * caller read it (`n.recipient`), no mail is written. The new mail's evidence row
 * (`bindRunNoticeMailTx`, the word `stall`) is written in the same transaction.
 *
 * NOT `queueSystemMail`'s dedupe. That one sees only OUTSTANDING mail, so an
 * acked stall-check would not stop a second one, and a restart would re-send
 * every rung. The observation row is durable, and the lane's ladder reads its
 * rung times back from it.
 *
 * `run === null` is the RUN-LESS notice (stall watch wave 2, `run-less-stall-notice` (D-3640)):
 * a session verdict about a coordinator, or about a registry row with no run
 * (an `orphaned:` or `failed:` self-wake, or its failed rung 2), has no
 * `run_events` row to dedupe on. Its durable dedupe is
 * `hasMailWithSubject('operator', null, toId, subject)`, over EVERY delivery
 * state, read INSIDE the same transaction as the insert, so the check and the
 * write cannot be split. It holds because the subject names the episode to the
 * day and the minute (`self-mail-subjects-carry-the-date` (D-3668)) and `mail` is never
 * pruned. It writes no observation row: `eventId` is null, and `detail` and
 * `at` are unused. `tx` is not re-entrant, so no caller may hold one around
 * either arm.
 */
export function queueStallNotice(
  coord: WatcherCoordPort,
  run: Pick<RunRow, 'id' | 'program' | 'wave' | 'waveOf'> | null,
  n: {
    detail: string; at: number; toId: string; kind: MailKind; subject: string; body: string;
    /** WHICH column of the run `toId` was read from (run notice provenance): `sessionId` for a notice to the run's worker,
     *  `claimedBy` for one to its coordinator. The observation row is written only while the run still names `toId` there
     *  (and still has `run.program`): a recipient that changed after the caller read it answers `recipient-changed` and
     *  writes nothing. The run-less arm ignores it. */
    recipient: 'claimedBy' | 'sessionId';
  },
): StallNoticeQueued {
  if (run === null) return queueRunlessNotice(coord, n);
  return tx(coord.db, (): StallNoticeQueued => {
    const seen = coord.insertStallObservation(run.id, n.detail, n.at, { column: n.recipient, id: n.toId, program: run.program });
    if (!seen.recorded) return { queued: false, why: seen.why };
    const q = insertSystemMailTx(coord, run, { fromId: 'operator', toId: n.toId, runId: run.id,
      kind: n.kind, subject: n.subject, body: n.body });
    bindRunNoticeMailTx(coord, 'stall', q.mailId, run, seen.eventId);
    return { queued: true, mailId: q.mailId, deliveryId: q.deliveryId, eventId: seen.eventId };
  });
}

/**
 * A run-less notice from `operator`, deduped on its SUBJECT across every delivery state, in ONE transaction: `hasMailWithSubject`, then
 * `insertSystemMailTx`. A subject already sent (outstanding, delivered, acked or parked) answers `duplicate` and writes nothing, so a
 * notice whose subject names its fact (a lease and its generation, never a pass instant) is queued exactly once across restarts. The
 * run-less arm of `queueStallNotice` (a coordinator's or a registry row's notice) and the delegation lane's lease notices call it. With
 * `wake: 'never'` (the provider-failure ladder's) the notice waits for a hibernated recipient and never wakes it (D-8073). `tx`
 * is not re-entrant: no caller may hold one around this.
 */
export function queueRunlessNotice(
  coord: WatcherCoordPort,
  n: { toId: string; kind: MailKind; subject: string; body: string; readonly wake?: 'never' },
): StallNoticeQueued {
  return tx(coord.db, () => queueRunlessNoticeTx(coord, n));
}

type RunlessPort = Pick<WatcherCoordPort, 'hasMailWithSubject' | 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>;
type RunlessNotice = { toId: string; kind: MailKind; subject: string; body: string; readonly wake?: 'never' };

/** `queueRunlessNotice`'s BODY (landing order wave 5i), extracted so the next-to-land cue can run it inside the landing
 *  transaction that also holds its health update. Same dedupe, same mail; it OPENS NO TRANSACTION (`tx` is not re-entrant),
 *  so each caller holds one around it. It takes the four members it uses and no more (unattended work U5-2: the unattended
 *  lane's digest, `unattendedStore.ts#mailUnattendedDigest`, hands it a port that reaches no run writer).
 *
 *  With a binding (run notice provenance remaining, the anchor form) the mail is still run-less (its `runId` stays null and its
 *  dedupe is the same), and its evidence row names the binding's run: bound, sent unbound with the reason, or held, per the
 *  binding's mode, through `sendRunNoticeTx`. The port stays the four members; the binding brings its own handle. */
// The binding form is declared FIRST: `ReturnType<typeof queueRunlessNoticeTx>` reads the LAST overload, which stays the
// unbound form's answer, as every existing reader of that type expects.
export function queueRunlessNoticeTx<M extends RunNoticeMode>(
  coord: RunlessPort, n: RunlessNotice, b: RunNoticeBinding<M>,
): RunNoticeAnswer<M> | { queued: false; why: 'duplicate' };
export function queueRunlessNoticeTx(coord: RunlessPort, n: RunlessNotice): StallNoticeQueued;
export function queueRunlessNoticeTx(
  coord: RunlessPort, n: RunlessNotice, b?: RunNoticeBinding,
): StallNoticeQueued | RunNoticeSent {
  if (coord.hasMailWithSubject('operator', null, n.toId, n.subject)) return { queued: false, why: 'duplicate' };
  const mail = { fromId: 'operator' as const, toId: n.toId, runId: null, kind: n.kind, subject: n.subject, body: n.body,
    ...(n.wake === undefined ? {} : { wake: n.wake }) };
  if (b !== undefined) return sendRunNoticeTx(coord, b, null, mail);
  const q = insertSystemMailTx(coord, null, mail);
  return { queued: true, mailId: q.mailId, deliveryId: q.deliveryId, eventId: null };
}

/** What `queueLandingNotice` did: `queueStallNotice`'s answer, with the observation's own `why`. */
export type LandingNoticeQueued = StallNoticeQueued;

/**
 * The checks lane's mailed row (PR landing in ccrc, stage 1; spec §3.5): the episode's observation row and its mail in
 * ONE transaction, in `queueStallNotice`'s shape: the row first (`insertObservation` under the `episode` predicate, so a
 * run that left `merging` or re-entered it as a new episode writes neither), then `insertSystemMailTx` from `operator`.
 * A `duplicate`, `run-gone` or `recipient-changed` answer writes no mail, and a throw after the row (the mail, the delivery's
 * envelope stamp or the notice's evidence row, `bindRunNoticeMailTx`) rolls all of them back. The row is written only while the
 * run's claimant is still `n.toId` (the caller read it there) and its programme is still `run.program`.
 *
 * The `(runId, detail)` dedupe alone does not make a generation's `stuck` or its edge once-only, because a `stuck`
 * row's detail carries its reading and two edge rows of one generation differ by word. So, INSIDE the transaction, a
 * `stuck` row is refused when the generation already holds one (any reading), and an edge row when the generation
 * already holds an edge. `tx` is not re-entrant: no caller may hold one around this.
 */
export function queueLandingNotice(
  coord: WatcherCoordPort,
  run: Pick<RunRow, 'id' | 'program' | 'wave' | 'waveOf'>,
  n: { detail: string; at: number; episode: number; toId: string; subject: string; body: string },
): LandingNoticeQueued {
  return tx(coord.db, () => queueLandingNoticeTx(coord, run, n));
}

/** `queueLandingNotice`'s BODY (landing order wave 5i), extracted so the next-to-land cue can run it inside the landing
 *  transaction that also holds its health update. The observation row under the `episode` predicate stays the run arm's
 *  durable dedupe and its TOCTOU guard; it OPENS NO TRANSACTION (`tx` is not re-entrant), so each caller holds one. */
export function queueLandingNoticeTx(
  coord: WatcherCoordPort,
  run: Pick<RunRow, 'id' | 'program' | 'wave' | 'waveOf'>,
  n: { detail: string; at: number; episode: number; toId: string; subject: string; body: string },
): LandingNoticeQueued {
  const row = readChecksRowDetail(n.detail);
  if (row !== null && row.gen !== null && (row.what === 'stuck' || row.what === 'green' || row.what === 'red')) {
    const own = coord.checksRows(run.id, n.episode).filter((r) => !r.row.shadow && r.row.gen === row.gen);
    const held = row.what === 'stuck'
      ? own.some((r) => r.row.what === 'stuck')
      : own.some((r) => r.row.what === 'green' || r.row.what === 'red');
    if (held) return { queued: false, why: 'duplicate' };
  }
  // The notice goes to the run's claimant (`toId`): the row is written only while the run still has that claimant and programme.
  const seen = coord.insertObservation(run.id, n.detail, n.at,
    { kind: 'episode', episode: n.episode, expect: { column: 'claimedBy', id: n.toId, program: run.program } });
  if (!seen.recorded) return { queued: false, why: seen.why };
  const q = insertSystemMailTx(coord, run, { fromId: 'operator', toId: n.toId, runId: run.id,
    kind: 'status', subject: n.subject, body: n.body });
  bindRunNoticeMailTx(coord, 'landing', q.mailId, run, seen.eventId);
  return { queued: true, mailId: q.mailId, deliveryId: q.deliveryId, eventId: seen.eventId };
}
