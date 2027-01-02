// L1, context C3 (Session Conversation): the renewal act's decisions (Overlord spec §3.3.11 H12 and H13; W1a renewal act
// Task 4). Pure: every reading arrives as an argument. The lane (`generationsLane.ts`, L4) reads the rows and the fleet,
// asks these, feeds `generationStep` what they answer and runs the acts (`renewalActs.ts`, L4); it decides nothing itself.
//
// - `renewalPermit`: may a due generation's renewal start this pass? The host must be able to renew (`hibernate-fresh`), a
//   coordinator must still read as one (the role re-read at the permit, review 2149 F12), a hold-off that stands holds hard
//   triggers too (review 2149 F1: a renewal ccd refused goes back, and its hard trigger waits out the hold-off instead of
//   draining again on the next pass), a coordinator waits for the Overlord (`overlordFirst`, hard renewals included), and a
//   soft trigger waits for `softRenewalMay`. A hard trigger ignores the soft budget and the preconditions.
// - `renewalFeed`: the events one pass feeds a generation, in order. Each is stamped; an event stamped before the state's
//   stored deadline is fed before `deadline`, and one stamped at or after it is not fed at all, so a fact that arrived in
//   time is never lost to a deadline seen on the same pass (m6, slug events-before-the-deadline-first). `deadline` is last.
// - `renewAnswerEvent`: `SessionHost.renew`'s answer as the machine's event, on its side of the receipt's first half: an
//   unknown half (`unreachable`) and an unproven start (`unproven`, ccd's exit 7) count as after it for a retry, never as
//   before (sessionHost.ts's failure contract).
// - `renewOwed`: the try a `clearing` generation still owes a `renew` call for, from the calls the lane claimed: at most one
//   call per (generation, try), so a retry or a restart never starts a second fresh conversation for one try.
// - `actsOfStep`: which of a written step's machine actions the lane acts on, and the degraded item's reason.
// - D-9771, a degrade's report: the session is told once a generation (`degradeNotice`), and the operator's item waits for a
//   run of degrades with no conversation proven between (`degradeStreakOf`, `degradeItemOwed`), one item a run
//   (`degradeItemStands`), settled when a later renewal of the session proves its conversation (`degradedItemsToSettle`). Holding and
//   releasing deliveries need no act (the mail gate reads `state`); the probe schedule opens rounds itself; a mint ends and
//   mints; and `renew` is owed by `renewOwed`, never run straight off a step, so a retry waits for the next pass and its
//   receipt read.
import { HOLD_OFF_MS, RENEWAL_LANE_PERIOD_MS, type GenerationState, type RenewalTrigger, type TriggerClass } from '../../../shared/continuity.js';
import type { GenAction, GenEvent } from './generationMachine.js';
import { overlordFirst, type OverlordGenerationReading } from './renewalOrder.js';
import type { SoftAnswer, SoftWait } from './softRenewal.js';
import type { DeliverResult, RenewalPrompt, RenewResult } from './sessionHost.js';
import type { DrainRead } from './renewalDrain.js';
import { BUSY_WAIT_LIMIT_MS, busyWaitOf, refusalWaits, renewMayGo, sessionSeen, type StoredCall } from './renewalRefusal.js';
import type { TurnMarkRead } from '../coord/stall.js';
import type { TypeStop } from '../unmeasured.js';
import type { CompactionUserEntry } from '../idlenudge.js';
import type { Reading } from './renewalDue.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import { OPEN_ITEM_STATES, type ItemState } from '../../../shared/ledgers.js';
import { OVERLORD_ITEM_PROGRAMME } from '../../../shared/overlord-sequence.js';
import { STRANDED_ITEM_OF, type StrandedOrigin } from '../coord/incarnationRebindPolicy.js';
import { newestClaimedWorkRuns, type BindingReadPort } from '../coord/bindingReads.js';

/** THE FIRST LINE OF A RENEWED GENERATION, BY ROLE (Overlord W1 door process A2, Task 5): the `INJECTED_PROMPTS` row the
 *  renewal act delivers at `first-prompt`. The Overlord has no shell, so its line names its doors (`overlord-first-prompt`,
 *  which designation A sends to a new body too); every other role reads its card with `ccrc-api`. A coordinator's also takes
 *  the card's next steps in the same turn (coordinator unattended work M2-2, spec §10.3). `carded`'s re-nudge is not this
 *  table's: it keeps the shared row for every role but the Overlord (`RENUDGE_PROMPT_OF_ROLE`). */
export const FIRST_PROMPT_OF_ROLE: Readonly<Record<FleetRole, RenewalPrompt>> = {
  overlord: 'overlord-first-prompt', auditor: 'renewal-first-prompt', replay: 'renewal-first-prompt',
  researcher: 'renewal-first-prompt', worker: 'renewal-first-prompt', reviewer: 'renewal-first-prompt',
  coordinator: 'coordinator-renewal-first-prompt', plain: 'renewal-first-prompt',
};
/** `carded`'s re-nudge, by role (spec §10.3): only the card and the probes, which the Overlord reads through its doors. */
export const RENUDGE_PROMPT_OF_ROLE = (role: FleetRole): RenewalPrompt => (role === 'overlord' ? 'overlord-first-prompt' : 'renewal-first-prompt');

/** Overlord wave 405: the first prompt the settle types into a fresh Overlord body at its go-live (`routes.ts#settleLoads`). The
 *  first prompt typed at the mint lands while the designation still waits on the body. For a `designate` attempt its card door
 *  refuses every recorded read until the go-live (`renewing`, step 9 of `overlordGate.ts`), and the go-live comes only from that
 *  first turn's Stop. The line is owed when the go-live restarted a live walk's `carded` clock
 *  (`continuityStore.ts#restampOverlordGeneration`): the lane has applied no card read of the body's. A rebind's body can read its
 *  card before its go-live, so it is owed the line only while its generation is still `carded` (Overlord wave 406): once the lane
 *  has applied its read it is owed nothing, and a go-live that comes before the lane applies the read types the line into a body
 *  that did read its card. A shadow walk types nothing. */
export function goLivePromptOwed(recarded: 'live' | 'shadow' | null | undefined): boolean {
  return recarded === 'live';
}

/** How many times in all the go-live's first prompt is tried, and the wait between two tries (wave 405). The go-live comes from the
 *  body's own Stop hook (its loads report), so the pane can still show that turn: a `turn-running` refusal is tried again until the
 *  bound. Any other answer ends it, and the restarted clock's re-nudge is left to ask the card. */
export const GO_LIVE_PROMPT_TRIES = 10;
export const GO_LIVE_PROMPT_GAP_MS = 1_000;

/** Is the go-live's first prompt tried again after `answer`, its `tries`-th try (wave 405)? */
export function goLivePromptAgain(answer: DeliverResult, tries: number): boolean {
  return answer.kind === 'refused' && answer.reason === 'turn-running' && tries < GO_LIVE_PROMPT_TRIES;
}

/** THE LINE A RENEWED GENERATION GETS ONCE ITS PROBES PASS, BY ROLE (D-9704), or null for none. The first prompt asks only for
 *  the card and the probes, and a session that did only that then sat idle until its next mail, for hours when its mail was
 *  quiet. The Overlord has none: its door protocol names its own next step, and its body has no shell. The coordinator has
 *  none either (coordinator unattended work M2): its first line already takes the card's next steps, and the same edge's
 *  `wake-if-work` types it the continue nudge once while those steps hold work, so this row would be a second line. */
export const RESUME_PROMPT_OF_ROLE: Readonly<Record<FleetRole, RenewalPrompt | null>> = {
  overlord: null, auditor: 'renewal-continue', replay: 'renewal-continue',
  researcher: 'renewal-continue', worker: 'renewal-continue', reviewer: 'renewal-continue', coordinator: null, plain: 'renewal-continue',
};

/** At most this many generations are newly fed by `resumed-long` in one lane pass (wave 357, fix A's bound). Fix A lets the row
 *  fire on a first generation started by a resume, and how many live generations stood past its threshold at the release could
 *  not be read (no read door exposes the generations), so the first passes are safe by construction: a further `resumed-long`
 *  due waits (`resumed-long-bound`) and feeds on a later pass. No other row is bounded: a hard due renews at its session's own
 *  drain, as before. Beside the lane's per-pass batch constants in spirit (`GENERATIONS_START_BATCH`), decided here. */
export const RESUMED_LONG_FEEDS_PER_PASS = 1;

/** Why a due generation's renewal does not start this pass. */
export type PermitWait = 'capability-missing' | 'role-changed' | 'overlord-first' | 'resumed-long-bound' | SoftWait;
export type Permit = { readonly feed: true; readonly cls: TriggerClass } | { readonly feed: false; readonly waitFor: PermitWait };

export interface PermitInputs {
  readonly isCoordinator: boolean;
  /** The trigger's class, as the due record stored it. */
  readonly cls: TriggerClass;
  /** The trigger itself, as the due record stored it (null: a record from before the column; never bounded). */
  readonly why: RenewalTrigger | null;
  /** How many generations `resumed-long` newly fed earlier in this pass (wave 357, fix A's bound). */
  readonly resumedLongFed: number;
  /** `capSupported(…, 'hibernate-fresh')` for the box (Table 11.1d: without it the renewal lane does not run). */
  readonly canRenew: boolean;
  /** The generation is a coordinator's and its role, re-read this pass, no longer reads as one (or could not be read). */
  readonly roleChanged: boolean;
  /** A hold-off stands on the generation's own age (`holdOffStands`): it holds a hard trigger as well as a soft one. */
  readonly holdOff: boolean;
  readonly overlord: OverlordGenerationReading;
  /** `softRenewalMay`'s answer for this generation; read only for a soft trigger. */
  readonly soft: SoftAnswer;
}

/** May the renewal start? The host first, the role, the hold-off, then the Overlord for a coordinator (hard included),
 *  then, for a soft trigger only, the soft answer, and last the per-pass bound on `resumed-long` (wave 357). */
export function renewalPermit(i: PermitInputs): Permit {
  if (!i.canRenew) return { feed: false, waitFor: 'capability-missing' };
  if (i.roleChanged) return { feed: false, waitFor: 'role-changed' };
  if (i.holdOff) return { feed: false, waitFor: 'hold-off' };
  if (i.isCoordinator && !overlordFirst(i.overlord)) return { feed: false, waitFor: 'overlord-first' };
  if (i.cls === 'soft' && !i.soft.start) return { feed: false, waitFor: i.soft.waitFor };
  if (i.why === 'resumed-long' && i.resumedLongFed >= RESUMED_LONG_FEEDS_PER_PASS) return { feed: false, waitFor: 'resumed-long-bound' };
  return { feed: true, cls: i.cls };
}

/** Does a hold-off stand? Its end and the generation's age on the same observed frame (`softTimesOf`), as
 *  `softRenewalMay` reads them. */
export function holdOffStands(t: { readonly generationAgeObservedMs: number; readonly holdOffUntilObservedMs: number | null }): boolean {
  return t.holdOffUntilObservedMs !== null && t.generationAgeObservedMs < t.holdOffUntilObservedMs;
}

/** One generation's facts at a pass, as the feed reads them. Every time is wall milliseconds. */
export interface FeedFacts {
  /** The effective state and its deadline (`effectiveGeneration`). */
  readonly state: GenerationState;
  readonly deadlineAt: number | null;
  readonly now: number;
  /** A due the permit answered `feed` for (active, or degraded when hard), or null. */
  readonly due: { readonly cls: TriggerClass } | null;
  /** The hold table and the turn marker say the session is drained (measured this pass). */
  readonly drained: boolean;
  /** When this generation's handover note arrived, or null. */
  readonly handoverAt: number | null;
  readonly renudged: boolean;
  /** In `clearing`: when the current try's `renew` was claimed, if its answer was never recorded (a crash between the call
   *  and its answer), or null. */
  readonly unansweredClaimAt: number | null;
  /** The row was switched off while this generation's walk is a live one (review 2149 F13). */
  readonly disarmed: boolean;
  /** The designation waits on this generation's session (Overlord wave 405), as a `designate` or a rebind attempt: its `carded`
   *  clock counts from the go-live, which restarts it (`continuityStore.ts#restampOverlordGeneration`). A `designate` body's card
   *  door refuses every recorded read until then. A rebind's body can read its card, and is held, by ruling (Overlord wave 406),
   *  only while its generation is still `carded`: once the lane applies the read, the next state's own deadline runs and the go-live
   *  restarts nothing. The attempt's own deadline bounds the hold; the deadline sweep acts on it only while renewal is live
   *  (`generationsLane.ts#generationsPass`; in shadow it only records). Absent: not pending. */
  readonly pending?: boolean;
  /** In `clearing` (wave 356): when the session's running process started, read this pass (null: not measured), and when this
   *  `clearing` episode began. Absent: not read, which feeds nothing. */
  readonly processStartedAt?: number | null;
  readonly episodeFrom?: number;
  /** In `clearing` (wave 356 fix round 1, F1): the registry's hibernated marker time (`SessionRecord.hibernatedAt`), measured
   *  `null` when the row carries no marker; unmeasured when the row was not read. Absent: not read, which feeds nothing. */
  readonly hibernatedAt?: Reading<number | null>;
  /** In `probing` (#5670): the first start check was never asked, because what it is drawn from could not be read, this pass
   *  included. At the time limit it ends not measured, never failed. Absent: not so. */
  readonly startUnread?: boolean;
}

/** Did no try of this renewal end the session's conversation (wave 356)? `ccd hibernate --roll --fresh` always replaces the
 *  session's process, so a process that started at least one lane period before the `clearing` episode began is still the one
 *  the renewal would have ended, whatever answer was lost: an unreachable answer or a claim never answered, which the machine
 *  counts as after the first half. A process start that was not measured proves nothing.
 *
 *  Unless the roll began (fix round 1, F1): ccd writes the hibernated marker before it stops the unit and kills the pane, so a
 *  ccd that died between the two leaves the old process running with the marker written. A marker from the episode (or the
 *  margin before it) therefore keeps the deadline's degrade and its item; only a marker read and found absent, or one older than
 *  that, lets the kept process count. An unmeasured marker proves nothing, as an unmeasured process start does.
 *
 *  The clocks (m1): the process start and the marker are the FLEET box's epoch times, compared unconverted with the SERVER's
 *  episode start. The margin of one lane period (30 s) assumes the two clocks agree to well within it; a fleet clock lagging by
 *  more reads a restarted process as old, and a marker written in the episode as an earlier sleep. */
export function processKept(processStartedAt: number | null | undefined, episodeFrom: number | undefined,
  hibernatedAt?: Reading<number | null>): boolean {
  return typeof processStartedAt === 'number' && episodeFrom !== undefined && processStartedAt <= episodeFrom - RENEWAL_LANE_PERIOD_MS
    && hibernatedAt?.kind === 'measured' && (hibernatedAt.value === null || hibernatedAt.value < episodeFrom - RENEWAL_LANE_PERIOD_MS);
}

/** The registry row's facts the hibernated marker's reading is decided from: a structural slice of the server's
 *  `SessionRecord`, so this L1 file imports no adapter. */
export interface MarkerRowFacts {
  /** The marker's time, or null: no marker listed, or a listed one that gave no time and had no stop stamp to borrow from. */
  readonly hibernatedAt: number | null;
  /** The lifecycle fields listed but not measured this pass; `stopped` among them means the stop stamp did not read. */
  readonly lifecycleUnmeasured: readonly string[];
  /** A plain field (the marker's read among them) was listed but unreadable this pass. */
  readonly plainFieldUnreadable?: true;
}

/** The hibernated marker's reading for the generations lane's gather (wave 356 fix round 2, F1 and F2): the one decider the
 *  port in `watch.ts` answers through. Measured only when the row's read of the marker was measured; three conditions answer
 *  unmeasured, never "no marker":
 *  - no registry row for the session;
 *  - the stop stamp did not read (`stopped` unmeasured), since the marker's time can be borrowed from it;
 *  - a listed field did not read (`plainFieldUnreadable`). A listed marker whose read failed, with no stop stamp to borrow a
 *    time from, folds to a null time (`hibernatedAtOf` in the registry), and this flag is the record's only trace of it. The flag
 *    is broader than the marker (any plain field that failed to read sets it), and the record carries nothing narrower, so a
 *    row with some other unreadable field reads unmeasured too: wider only toward the safe direction, a kept degrade.
 *  Not covered: a marker that read but whose body gives no time, with no stop stamp, also folds to null with no flag. ccd
 *  writes the marker by a temporary file and a rename, so only a writer of another format leaves such a body. */
export function hibernatedReadingOf(row: MarkerRowFacts | undefined): Reading<number | null> {
  if (row === undefined) return { kind: 'unmeasured', why: 'no registry row' };
  if (row.lifecycleUnmeasured.includes('stopped')) return { kind: 'unmeasured', why: 'stop stamp unreadable' };
  if (row.plainFieldUnreadable === true) return { kind: 'unmeasured', why: 'a listed field unreadable, the marker possibly among them' };
  return { kind: 'measured', value: row.hibernatedAt };
}

/** An event the feed stamped, before ordering. */
interface Stamped { readonly at: number; readonly event: GenEvent }

/** Is a fact stamped `at` in time for a state whose deadline is `deadlineAt`? A state with no deadline takes every fact. */
export function beforeDeadline(at: number, deadlineAt: number | null): boolean {
  return deadlineAt === null || at < deadlineAt;
}

/** A `carded` generation's card read, as the lane feeds it (THE CARD READ): the newest full read by the conversation its start
 *  reported (`cardReadOfStart`), fed as `card-read` with `hashMatches` true only when that read was of the session's current
 *  card; null when there is no read, or when it was made at or after the state's deadline (the deadline wins, m6). One rule for
 *  the lane's feed (`cardReadFeed`) and the probe door's `carded` window (`noRoundAnswer`, which waits only for a matching
 *  event), so the two cannot drift (wave 351, F2). */
export function cardReadEventOf(read: { readonly at: number; readonly current: boolean } | null, deadlineAt: number | null):
  Extract<GenEvent, { kind: 'card-read' }> | null {
  if (read === null || !beforeDeadline(read.at, deadlineAt)) return null;
  return { kind: 'card-read', hashMatches: read.current };
}

/** The nudge point of `carded`: its deadline less the lane period (review 1912 F3), never a second stored fact. */
export function nudgeAtOf(deadlineAt: number): number {
  return deadlineAt - RENEWAL_LANE_PERIOD_MS;
}

/** The events of one pass for one generation, in the order they are fed: stamped facts that arrived before the deadline,
 *  oldest first, then `deadline` when it has passed. Facts the state does not take are not stamped at all. */
export function renewalFeed(f: FeedFacts): readonly GenEvent[] {
  // A live walk whose row was switched off ends at once, whatever else this pass read (review 2149 F13).
  if (f.disarmed && RENEWING_STATES.has(f.state)) return [{ kind: 'disarmed' }];
  // Wave 405: a pending body's `carded` clock counts from its go-live. Until then neither the re-nudge nor the deadline is fed (a
  // `designate` body cannot read its card; a rebind's can, and is held by ruling until the lane applies its read, wave 406); the
  // attempt's own deadline (`PENDING_DEADLINE_MS`) still ends a body that never goes live, while renewal is live.
  if (f.state === 'carded' && f.pending === true) return [];
  const stamped: Stamped[] = [];
  if (f.due !== null && (f.state === 'active' || (f.state === 'degraded' && f.due.cls === 'hard'))) {
    stamped.push({ at: f.now, event: { kind: 'due', cls: f.due.cls } });
  }
  if (f.state === 'draining' && f.drained) stamped.push({ at: f.now, event: { kind: 'drained' } });
  // Wave 357, fix H: the handover ask wakes the session, and it writes its note inside the turn the ask started, which undoes the
  // drain `draining` measured. The note is taken only once the session is drained again, so the renew that `clearing` sends
  // at once is never sent into that turn, where ccd's roll refuses `session-busy` and the walk goes back with no restart.
  // Until then the walk waits; its deadline still clears it.
  if (f.state === 'checkpointed' && f.handoverAt !== null && f.drained) stamped.push({ at: f.handoverAt, event: { kind: 'handover' } });
  // No nudge at or after the deadline: the card is not asked of a generation that degrades on this pass (review 2149 F15).
  if (f.state === 'carded' && !f.renudged && f.deadlineAt !== null && f.now >= nudgeAtOf(f.deadlineAt) && f.now < f.deadlineAt) {
    stamped.push({ at: nudgeAtOf(f.deadlineAt), event: { kind: 'nudge-due' } });
  }
  // A try claimed and never answered is an unknown half, which counts as after the first half (the port's contract; review
  // 2149 F6): fed at the deadline, stamped when it was claimed, so the deadline then degrades rather than going back.
  if (f.state === 'clearing' && f.unansweredClaimAt !== null && f.deadlineAt !== null && f.now >= f.deadlineAt) {
    stamped.push({ at: f.unansweredClaimAt, event: { kind: 'host-failed', afterEnd: true } });
  }
  const events = stamped.filter((s) => beforeDeadline(s.at, f.deadlineAt)).sort((a, b) => a.at - b.at).map((s) => s.event);
  // Wave 356: at the clearing deadline the half is measured again, after every answer, so the deadline reads what it finds.
  if (f.state === 'clearing' && f.deadlineAt !== null && f.now >= f.deadlineAt && processKept(f.processStartedAt, f.episodeFrom, f.hibernatedAt)) {
    events.push({ kind: 'host-kept' });
  }
  if (f.state === 'probing' && f.startUnread === true && f.deadlineAt !== null && f.now >= f.deadlineAt) {
    return [...events, { kind: 'probes-unmeasured', why: 'facts-unread' }];
  }
  if (f.deadlineAt !== null && f.now >= f.deadlineAt) events.push({ kind: 'deadline' });
  return events;
}

/** `renew`'s answer as the machine's event (the port's failure contract): `started` is the receipt's first half; an
 *  answer that touched nothing fails before it; `wake-failed` gives up at once, since ccd put the old conversation back to
 *  sleep and a retry would find no pane (review 2149 F5); every other answer fails after it, or leaves the half unknown,
 *  which a retry treats as after it. */
export function renewAnswerEvent(r: RenewResult): GenEvent {
  switch (r.kind) {
    case 'started': return { kind: 'host-ended' };
    // #5670: a refusal that passes when the session is idle waits (`refusalWaits`). Any other, and exit 6: the renewal stopped
    // before the restart. Exit 6's own item is `answerActs`'s.
    case 'refused': return refusalWaits(r) ? { kind: 'host-busy' } : { kind: 'host-failed', afterEnd: false };
    case 'kill-failed': return { kind: 'host-failed', afterEnd: false };
    case 'capability-missing': return { kind: 'host-failed', afterEnd: false, cannot: true };
    case 'wake-failed': return { kind: 'host-gave-up' };
    case 'wake-unrestored': case 'unproven': case 'unreachable': return { kind: 'host-failed', afterEnd: true };
    default: { const never: never = r; return never; }
  }
}

/** Can a renewal's calls have ended the old conversation, for all they say (#5670)? Yes for a call with no answer, for an answer
 *  `renewAnswerEvent` does not put before the receipt's first half (a word this build does not know among them, and `start-recorded`,
 *  the word of a call that was not made because a new conversation's start is there already), and for calls that could not be read. No call claimed ended nothing. Asked wherever a live walk leaves `clearing` with no answer fed. */
export function callsMayHaveEnded(calls: { readonly ok: true; readonly calls: readonly { readonly answer: string | null }[] } | { readonly ok: false }): boolean {
  return !calls.ok || calls.calls.some(({ answer }) => {
    const e = answer === null ? null : renewAnswerEvent({ kind: answer } as RenewResult);
    return !(e?.kind === 'host-failed' && e.afterEnd === false);
  });
}

/** What a live step says of the live check the Overlord owes (#5670): the debt begins, the one this renewal began is taken back, or
 *  neither.
 *  It begins where the old conversation ended or may have, and where a step leaves `clearing` while its calls, read now, do not deny
 *  it: such a step (switched off, or out of time) carries no answer of its own.
 *  It is taken back as the renewal stops, only where the old process was found alive (`kept`) and every call was answered, each with a
 *  word that puts it before the restart or with `unreachable`, which says neither. A call with no answer may still land, and
 *  `started`, a wake that failed, the old conversation put back and a word this build does not know all say that it was ended,
 *  whatever runs now: those stay owed. */
export type DebtStep = 'begins' | 'taken-back' | null;
export function liveCheckDebt(from: GenerationState, next: GenerationState, ended: boolean, kept: boolean, calls: Parameters<typeof callsMayHaveEnded>[0] | null): DebtStep {
  if (from !== 'clearing' || calls === null) return ended ? 'begins' : null;
  if (kept && calls.ok && calls.calls.length > 0 && !callsMayHaveEnded({ ok: true, calls: calls.calls.filter((c) => c.answer !== 'unreachable') })) {
    return next === 'clearing' ? null : 'taken-back';
  }
  return ended || callsMayHaveEnded(calls) ? 'begins' : null;
}

/** The try a generation owes a `renew` call for: its current try (`attempts`) while it is `clearing` and no call was
 *  claimed for that try; otherwise null. */
export function renewOwed(state: GenerationState, attempts: number, claimedTries: readonly number[]): number | null {
  if (state !== 'clearing' || attempts < 1) return null;
  return claimedTries.includes(attempts) ? null : attempts;
}

/** The owed try, where its call may go out at `now` (#5670, `renewMayGo`): never into a reply the server sees once ccd has refused,
 *  and never past the wait's limit. Null: none is owed, or it waits for a later pass. */
export function renewDue(attempts: number, calls: readonly StoredCall[], drain: DrainRead | undefined, turn: TurnMarkRead | undefined, now: number): number | null {
  const owed = renewOwed('clearing', attempts, calls.map((c) => c.try));
  return owed !== null && renewMayGo(calls, sessionSeen(drain, turn), now) ? owed : null;
}

/** The log's words for a renewal that ran out of time while ccd refused it (#5670), or null for any other: one of its refusals
 *  waited, and its newest call, answered or not, reads `refused`. So a call after a busy refusal whose answer is lost, still out or
 *  `unreachable` gives null. Listed words only, never ccd's own text. */
export function waitStopWords(calls: readonly StoredCall[]): string | null {
  const wait = busyWaitOf(calls);
  return wait === null || calls.at(-1)?.answer !== 'refused' ? null
    : `the renewal stopped ${BUSY_WAIT_LIMIT_MS / 60_000} minutes after ccd first refused its restart: the session was still busy (${wait.cause})`;
}

/** Is it proven that a prompt whose typing stopped put nothing in the session's box (#5670)? Its first line's command never started;
 *  or tmux itself refused that line and a fresh look shows the box as empty as it was. Everything else is not known: a failed link, a
 *  call that ran out of time or was cut short, a later line, a box that holds text or was not read, and no word on it at all. A box
 *  that looks empty proves nothing there, since those keys may still land. */
export function typedNothing(stop: TypeStop | undefined): boolean {
  return stop?.line === 'first' && (stop.why === 'spawn' || (stop.why === 'refused' && stop.look === 'empty'));
}

/** Is the first prompt still owed after this answer (#5670)? Always while no character of it was typed, whether it waited before or
 *  not: every answer that came before its first key (`typed` false), and a first key that provably put nothing in (`typedNothing`).
 *  But for a session measured `gone`, which has the ordinary window: no later look would find it. `gone` is asked only where
 *  `firstPromptAsksGone` says so. */
export function firstPromptWaits(answer: DeliverResult, typed: boolean, gone: boolean): boolean {
  return typed ? answer.kind === 'refused' && typedNothing(answer.typeStop) : !gone;
}

/** Must the session itself be asked for before a first prompt that was not typed is judged (#5670)? `not-alive` alone does not say
 *  it is gone: one look at the pane that failed gives the same answer. */
export function firstPromptAsksGone(answer: DeliverResult, typed: boolean): boolean {
  return !typed && answer.kind === 'refused' && answer.reason === 'not-alive';
}

/** Was the first prompt typed and left in the box, and does it still wait for its Enter (#6002)? Its write is stored as begun while its
 *  wait stands, which only `holdFirstPrompt` stores together. */
export const promptLeftInBox = (g: { readonly promptWaitsSince: number | null; readonly promptWrite: string | null }): boolean =>
  g.promptWaitsSince !== null && g.promptWrite === 'begun';

/** What a look at such a box answers when it says nothing of the text in it: no key was pressed, so a later look may still press Enter.
 *  Every other refusal is the end of it: the box holds something else, holds nothing, or took two Enters and did not let go. */
const BOX_NOT_JUDGED: ReadonlySet<string> = new Set(['not-alive', 'dialog-open', 'box-unreadable', 'turn-running', 'auto-continue-armed']);
export const leftPromptWaits = (answer: DeliverResult, gone: boolean): boolean => answer.kind === 'refused' && BOX_NOT_JUDGED.has(answer.reason) && !gone;

/** The log's words for why the first prompt waits (#5670): listed words only, never an error's own text. */
export function firstPromptWaitWords(answer: DeliverResult): string {
  if (answer.kind !== 'refused') return 'the session could not be reached, and nothing was typed';
  if (answer.reason === 'turn-running') return 'the new conversation is replying';
  return answer.typeStop === undefined ? `refused before its first key (${answer.reason})` : `its first key failed (${answer.typeStop.why}) and nothing was typed`;
}

/** Why `carded`'s reminder is not typed at its nudge point, or null when it is (#5670). It goes only after a first prompt stored as
 *  `sent`: the Overlord's reminder is that same prompt, and one whose write began and has no known end may still land, just before the
 *  reminder's own keys, whatever the box showed. A row that says nothing of its prompt, or says it in a word this build does not
 *  know, is as uncertain. A card read settles it, and the generation has then left `carded`: a line that asks a `probing` one to
 *  read its card again is not this reminder. */
export function reminderWithheld(from: GenerationState, promptWrite: string | null): string | null {
  if (from !== 'carded' || promptWrite === 'sent') return null;
  return promptWrite === 'begun' ? 'the reminder was withheld: the first prompt\'s typing began and it is not known whether it was sent'
    : 'the reminder was withheld: nothing stored says the first prompt was sent';
}

/** One act the lane takes for a generation: the port's calls, the system mail, the checkpoint, the item and the hold-off. */
export type RenewalAct =
  | { readonly kind: 'renew'; readonly try: number }
  | { readonly kind: 'first-prompt' }
  // D-9704: the line a generation gets once its probes pass (`RESUME_PROMPT_OF_ROLE`).
  | { readonly kind: 'resume-work' }
  | { readonly kind: 'renudge-card' }
  | { readonly kind: 'ask-handover' }
  | { readonly kind: 'assemble-checkpoint' }
  // `refused` (review 5778 F3, review 5795 N3): a lasting refusal before the call degraded it, so the role's refusal how lines
  // are the true ones. `standing` (N2): the standing re-raise, which knows no cause and sets no hold-off. `after` (N1): exit
  // 6's own item where the step its answer feeds does not degrade the generation (`answerActs`), so it is not a degrade's item.
  | { readonly kind: 'raise-item'; readonly why: string; readonly about?: ItemAbout; readonly refused?: true; readonly standing?: true;
      readonly after?: KillAfter }
  | { readonly kind: 'set-hold-off' }
  // Wave 356: a late proof settles the stay's renewal item while it is open (`itemsToSettle`), with the proof in words. D-9771:
  // a passed probe round settles too (`quiet`: most renewals settle nothing, so an empty settle is not logged).
  | { readonly kind: 'settle-item'; readonly why: string; readonly quiet?: true }
  | { readonly kind: 'spot-probe' }
  // The start probe race (wave 350): a start round still unanswered a lane period after it opened (`startNoticeOf`), announced
  // by the spot round's notice, once a round. The renewing gate lets it through in `probing` (`renewalHoldsMail`).
  | { readonly kind: 'start-probe'; readonly roundId: string }
  // The PreCompact arm's route field (the renewal hand-offs, Task 6): planned only on a change, live only.
  | { readonly kind: 'precompact-field'; readonly value: 'refuse' | 'allow' }
  // Plan M2-3: the continue nudge `wakeOwed` found owed, with its durable notice's key (`wakeKeyOf`), live only.
  | { readonly kind: 'wake'; readonly key: string };

/** What an item says the session is doing now: the `renew` answer the renewal ended on, when it was one that left the
 *  session other than on its current conversation (review 2149 F5), or a stop that did not end it (exit 6, F4). */
export type ItemAbout = 'wake-failed' | 'wake-unrestored' | 'unproven' | 'unreachable' | 'kill-failed';

/** The item's sentence for where the session stands, by `about` (review 2149 F5): true for exits 4, 5, 6 and 7. `degraded` is
 *  the role's own sentence for what `degraded` means for it (`RenewalItemHome.degraded`, review 5778 F3): it stands in for the
 *  sentence of a session left on its current conversation, and follows every other one. */
export function itemStandsWords(about: ItemAbout | undefined, degraded?: string): string {
  if (degraded === undefined) return sessionStandsWords(about);
  return about === undefined ? degraded : `${sessionStandsWords(about)} ${degraded}`;
}
function sessionStandsWords(about: ItemAbout | undefined): string {
  switch (about) {
    case 'wake-failed': return 'ccd could not start the fresh conversation and put the session back to sleep on its old one, so it sleeps until mail or an open screen wakes it.';
    case 'wake-unrestored': return 'ccd could not start the fresh conversation or bring the old one back, so the session may have no conversation running.';
    case 'unproven': return 'ccd could not prove the fresh start and put the old conversation back, so it keeps working on its old conversation.';
    case 'unreachable': return 'ccd\'s answer could not be read, so where the session stands is not known.';
    case 'kill-failed': return 'ccd stopped its unit and wrote its hibernated marker, but could not end the conversation (exit 6), so its pane may run unsupervised.';
    case undefined: return 'It keeps working on its current conversation and its card.';
    default: { const never: never = about; return never; }
  }
}

/** The `renew` answers an item names (`ItemAbout`), or undefined for one that leaves the session where it was. */
export function itemAboutOf(answer: string | null): ItemAbout | undefined {
  return answer === 'wake-failed' || answer === 'wake-unrestored' || answer === 'unproven' || answer === 'unreachable'
    || answer === 'kill-failed' ? answer : undefined;
}

/** Where a generation went after exit 6 (review 5795 N1): back to `active`, or back to the failed stay the renewal began from
 *  (`still-failed`, #5670: the renewal stopped before the restart, so it is as it was), on to another try (one ccd already ended),
 *  already degraded when the answer came back (`degraded`: it moved on, the clearing deadline having degraded it while the call
 *  was in flight, review 5833 F5), or not known (the answer was not fed for any other reason). Exit 6's own item says it, for
 *  either role that has one (`killed`), and is keyed by it (`renewalItemKindOf`). */
export type KillAfter = 'active' | 'still-failed' | 'retry' | 'degraded' | 'unread';

/** What feeding exit 6's answer did, as the act measured it (review 5833 F5, no overloaded null at this seam): the step
 *  written (`fed`, with the state it wrote); not fed because the generation moved on from the try (`moved`, with the state it
 *  holds now, or `gone`); or not fed for any other reason (`unfed`: the generation could not be read, the machine took no
 *  step, or the store refused the step), which all leave where it goes not known. */
export type AnswerFed =
  | { readonly kind: 'fed'; readonly next: GenerationState }
  | { readonly kind: 'moved'; readonly now: GenerationState | 'gone' }
  | { readonly kind: 'unfed' };

/** Exit 6's words for why the renewal stopped (its item's title). */
const KILL_FAILED_WHY = 'ccd could not end its conversation';

/** The acts a `renew` answer asks for besides its event (review 2149 F4): exit 6 stopped the unit and wrote the marker
 *  without ending the conversation, so the operator is told, whatever the generation steps to. Raised AFTER the answer is fed
 *  (review 5813 R3-3), from what the feed did (`fed`). #5670: exit 6 degrades no generation (the renewal stopped before the
 *  restart, or goes on to another try), so every outcome raises exit 6's own item: one a stay (`renewalItemStanding`), but one a
 *  renewal for a generation put back in the failed stay it began from (`renewalActs.ts#raiseDegraded`). A degrade that follows it
 *  later in the same renewal raises its own, under the tailed head (`renewalItemHead`). The item says where the generation went
 *  (its role's `killed` words) and stands on the role's item programme. Review 5843 A (and the review of its fix round)
 *  found four arms where it was not; the first two are closed since the lane passes the stay's tail (wave 399:
 *  `degradeStayTailed`, `degradedItemStanding`'s `tailed`), and two are kept:
 *  1. Closed: the degrade's raise is lost (a crash or a throwing raise) and no earlier item stands. The lane's standing raise
 *     is the tailed one, owed at once for either role, under the tailed head and with exit 6's words. A pass whose streak or
 *     tail read fails in the lane waits instead of raising a plain item that would stand for the stay (review 6342 F1).
 *  2. Closed: the degrade's raise is lost while an earlier degrade item of the session stands. A tailed stay asks the tailed
 *     head, so that item does not hide exit 6 and the standing raise is the tailed one beside it.
 *  3. Kept: a role with no item home, or a coordinator whose programme cannot be read: only a log line, once per generation
 *     and item head (wave 399), so exit 6's own line still prints after a degrade's.
 *  4. Kept: exit 6's own item is lost (a crash or a throwing raise): the standing raise is a degrade's, so nothing raises it
 *     again. Since #5670 that is so whatever the generation was before the renewal. */
export function answerActs(answer: RenewResult, fed: AnswerFed): readonly RenewalAct[] {
  return answer.kind !== 'kill-failed' ? [] : [{ kind: 'raise-item', why: KILL_FAILED_WHY, about: 'kill-failed', after: killAfterOf(fed) }];
}

/** Where exit 6 left a generation, by what the feed did (review 5813 R3-5 and review 5833 F5: exhaustive over both). */
function killAfterOf(fed: AnswerFed): KillAfter {
  switch (fed.kind) {
    case 'fed': return afterStepOf(fed.next);
    case 'moved': return fed.now === 'degraded' ? 'degraded' : 'unread';
    case 'unfed': return 'unread';
    default: { const never: never = fed; return never; }
  }
}

/** Where a written step took the generation. Exit 6 is fed in `clearing` only, so it can step only to `active`, `clearing` or
 *  `degraded`, which is then the failed stay the renewal began from (#5670); any other state reads as not known. */
function afterStepOf(next: GenerationState): KillAfter {
  switch (next) {
    case 'degraded': return 'still-failed';
    case 'active': return 'active';
    case 'clearing': return 'retry';
    case 'draining': case 'checkpointed': case 'carded': case 'probing': case 'ended': return 'unread';
    default: { const never: never = next; return never; }
  }
}

/** Why a step into `degraded` degraded, in plain words, from the state it left and the event that moved it. */
export function degradeWhy(from: GenerationState, event: GenEvent): string {
  if (event.kind === 'probes') return 'its second probe round failed';
  if (event.kind === 'probes-unmeasured') return 'it answered its first check wrongly, and its second check could not be measured';
  if (event.kind === 'host-gave-up') return 'ccd could not wake the fresh conversation';
  if (event.kind === 'disarmed') return 'the continuity row was switched off during the renewal';
  // Wave 361: the refusal's own words, which step refused and its detail (`renewalPreCall.ts#refusedBeforeCallEvent`).
  if (event.kind === 'refused-before-call') return event.why;
  if (event.kind !== 'deadline') return `${event.kind} in ${from}`;
  switch (from) {
    case 'draining': return 'it did not drain before the deadline, and it was never proven';
    case 'checkpointed': return 'its checkpoint was not taken before the deadline';
    case 'clearing': return 'no fresh conversation was proven before the clearing deadline';
    case 'carded': return 'the fresh conversation did not read its card before the deadline';
    case 'probing': return 'its probes were not passed before the deadline';
    default: return `the ${from} deadline passed`;
  }
}

/** A step's `raise-item` act: its why, the `renew` answer it follows (`about`, F5) and whether a lasting refusal before the
 *  call degraded it (`refused`, review 5778 F3; a passing one degrades nothing, #5670); an unset field is left out. */
const raiseOf = (why: string, about: ItemAbout | undefined, refused: boolean): RenewalAct =>
  ({ kind: 'raise-item', why, ...(about === undefined ? {} : { about }), ...(refused ? { refused: true as const } : {}) });

/** The acts a written step asks for (the header): its machine actions, less those the lane takes no act for. A step into
 *  `degraded` sets the hold-off too, so a hard trigger that still stands waits it out rather than draining again on the
 *  next pass: one refused for a lasting cause, one whose wake failed, one whose fresh start was never proven (review 2149 F1, slug
 *  hold-off-bounds-a-failed-hard-renewal). `about` is the `renew` answer the step's renewal last had, which the item's
 *  words follow (F5). */
export function actsOfStep(actions: readonly GenAction[], from: GenerationState, event: GenEvent, about?: ItemAbout): readonly RenewalAct[] {
  const out: RenewalAct[] = [];
  for (const a of actions) {
    if (a === 'assemble-checkpoint' || a === 'ask-handover' || a === 'renudge-card' || a === 'set-hold-off' || a === 'resume-work') out.push({ kind: a });
    else if (a === 'raise-item') out.push(raiseOf(degradeWhy(from, event), about, event.kind === 'refused-before-call' && event.lasting));
    // #5670: a generation proven late from `active` was running and not verified, never degraded, so an item it settles is an
    // earlier renewal's, in the words a later healthy renewal settles it with.
    else if (a === 'settle-item' && event.kind === 'late-proof' && from === 'active') out.push({ kind: a, why: RENEWED_PROOF_WORDS, quiet: true });
    else if (a === 'settle-item' && event.kind === 'late-proof') out.push({ kind: 'settle-item', why: lateProofWords(event.readAt, event.passedAt) });
    else if (a === 'settle-item' && event.kind === 'probes') out.push({ kind: 'settle-item', why: RENEWED_PROOF_WORDS, quiet: true });
  }
  if (actions.includes('raise-item') && !actions.includes('set-hold-off')) out.push({ kind: 'set-hold-off' });
  return out;
}

/** The continue nudge's holds (spec §10.4 and §11.4), in the order `wakeOwed` asks them; the first that applies answers.
 *  `nudge-hold` carries the idle nudge's own word (`idlenudge.ts#IdleNudgeHold`), read through its own reader. */
export const WAKE_HOLDS = ['not-live', 'not-idle', 'nudge-hold', 'queued', 'held', 'moved', 'no-work', 'woken'] as const;
export type WakeHold = typeof WAKE_HOLDS[number];

/** One bound programme, as the wake reads it: its ready list (`readyStepsOf`: `held`, unmeasured, or read with the count of
 *  ready steps and of unsequenced candidates), how many of its open episodes stand ready (`openUnsuspendedCountOf`), and
 *  whether the session made a ready-step move in it since the start (`firstMoveSince` with the stored scope). */
export interface WakeProgramme {
  readonly ready: { readonly kind: 'held' } | { readonly kind: 'unmeasured' } | { readonly kind: 'read'; readonly steps: number; readonly unsequenced: number };
  readonly standing: number;
  readonly moved: boolean | 'unmeasured';
}

/** What the lane gathers for one wake (`generationsLane.ts#wakeFactsOf`). It holds no coordinator-side word, stored or live: the
 *  wake defers only through its own live holds (spec §10.4, review round 4's A7). */
export interface WakeFacts {
  /** The generation is still the identity's live one, `active` on its live column, and `continuity` is live. */
  readonly live: boolean;
  /** The session's drain (`renewalDrain.ts#drainVerdict`), absent when not read: an unread drain is never idle. */
  readonly idle: DrainRead | undefined;
  /** The idle nudge's first standing hold (an open ask, its kill switch; for the compaction wake `operator-typed`), or null. */
  readonly nudgeHold: string | null;
  /** A delivery to the session is queued (the mail nudge is then the wake); `unmeasured` holds as one. */
  readonly queued: boolean | 'unmeasured';
  /** The session's bound active programmes (`activeBoundProgrammesOf`), each as above. */
  readonly programmes: readonly WakeProgramme[];
  /** The handover note's `resume`, and a live thread note: the block's carried acts. */
  readonly block: { readonly resume: boolean; readonly thread: boolean };
  /** The durable notice for this trigger's key, and for the generation's phase key. */
  readonly woken: boolean;
  readonly phaseWoken: boolean;
}
export type WakeVerdict = { readonly kind: 'wake'; readonly phase: boolean } | { readonly kind: 'hold'; readonly why: WakeHold; readonly detail?: string };

/** Is the continue nudge owed (spec §10.4)? Every condition must hold. A programme that reads `held` (a pause marker, a paused,
 *  done or abandoned programme, an ended plan) gives the wake nothing, and when every bound programme reads `held` the wake
 *  holds `held`. The phase wake (keyed once a generation): a bound programme whose ready list holds no step and whose
 *  `unsequenced` count is above 0, when the block has nothing else to take; when ready steps stand, the ordinary wake points
 *  at the card, whose item 4 names the gap, so no second wake is owed. */
export function wakeOwed(f: WakeFacts): WakeVerdict {
  const hold = (why: WakeHold, detail?: string): WakeVerdict => (detail === undefined ? { kind: 'hold', why } : { kind: 'hold', why, detail });
  if (!f.live) return hold('not-live');
  if (f.idle === undefined || f.idle.held) return hold('not-idle', f.idle === undefined ? 'unread' : f.idle.reason);
  if (f.nudgeHold !== null) return hold('nudge-hold', f.nudgeHold);
  if (f.queued !== false) return hold('queued', f.queued === 'unmeasured' ? 'unmeasured' : undefined);
  if (f.programmes.length > 0 && f.programmes.every((p) => p.ready.kind === 'held')) return hold('held');
  const moved = f.programmes.find((p) => p.moved !== false);
  if (moved !== undefined) return hold('moved', moved.moved === 'unmeasured' ? 'unmeasured' : undefined);
  const open = f.programmes.filter((p) => p.ready.kind !== 'held');
  const work = f.block.resume || f.block.thread || open.some((p) => p.standing > 0);
  if (work) return f.woken ? hold('woken') : { kind: 'wake', phase: false };
  const gap = open.some((p) => p.ready.kind === 'read' && p.ready.steps === 0 && p.ready.unsequenced > 0);
  if (!gap) return hold('no-work');
  return f.phaseWoken ? hold('woken', 'phase') : { kind: 'wake', phase: true };
}

/** The wake's durable notice keys (spec §10.4 and §11.4): a generation's stay in `active` (D-9724: the stay's entry time names
 *  the edge, since every edge into `active` carries `wake-if-work`), a compaction's journal line, and the phase wake, once a
 *  generation. */
export const wakeKeyOf = (k: { readonly by: 'stay'; readonly genId: number; readonly enteredAt: number } | { readonly by: 'compaction'; readonly lineAt: number }
  | { readonly by: 'phase'; readonly genId: number }): string =>
  k.by === 'stay' ? `wake:${k.genId}:${k.enteredAt}` : k.by === 'compaction' ? `wake:compact:${k.lineAt}` : `wake:${k.genId}:phase`;

/** Did someone type after a manual compaction's end (spec §11.4, the compaction wake's `operator-typed` hold)? Step 0 measured
 *  ccd's own `/compact` as two user entries after the boundary, its echo and then its output, so exactly those are set aside:
 *  the first echo, and the first output after it. An output with no echo before it, a second echo or output, and every other
 *  entry read as typed. A `/compact` the operator types by hand writes the same pair and is set aside too: the same act. */
export function operatorTypedAfter(entries: readonly CompactionUserEntry[]): boolean {
  let echo = false; let output = false;
  for (const e of entries) {
    if (e === 'compact-echo' && !echo) echo = true;
    else if (e === 'command-output' && echo && !output) output = true;
    else return true;
  }
  return false;
}

/** What a renewal item reports, which keys its standing (review 5813 R3-1 and R3-2, match per kind): a degrade of the
 *  generation (`degrade`), whatever answer it followed, or exit 6's own item where its answer did not step the generation into
 *  `degraded` (`unit`, the act's `after`; with `after: 'degraded'` the generation had already degraded, review 5833 F5). Each
 *  kind finds only its own, so a degrade is never held back by exit 6's item, which reports no degrade, and one degrade raises
 *  one item. */
export type RenewalItemKind = 'degrade' | 'unit';
export const renewalItemKindOf = (a: { readonly after?: KillAfter }): RenewalItemKind => (a.after === undefined ? 'degrade' : 'unit');

/** The start of a renewal item's title for its kind, which finds an item of that kind already raised for the same
 *  generation: `degraded` for a degrade, `stopped its unit` for exit 6's own item (review 2149 F4). Neither starts the other. */
export function renewalItemPrefix(sessionId: string, n: number, kind: RenewalItemKind = 'degrade'): string {
  return `Renewal of ${sessionId} (generation ${n}) ${kind === 'unit' ? 'stopped its unit' : 'degraded'}`;
}

/** What a degrade's title adds when it followed exit 6, so a late proof leaves it open (`itemsToSettle`) as it leaves exit
 *  6's own item: a proof says the conversation works, not that its pane runs supervised. */
export const UNIT_STOPPED_TAIL = ' with its unit stopped';

/** A renewal item's title up to its reason: its kind's prefix, and for a degrade that followed exit 6 the tail (review 5813
 *  R3-1: before this wave that degrade's item was spelled as exit 6's own, so the lane's standing check, which asks for the
 *  degrade prefix, missed it and raised a second item). */
export function renewalItemHead(sessionId: string, n: number, a: { readonly about?: ItemAbout; readonly after?: KillAfter }): string {
  const kind = renewalItemKindOf(a);
  return `${renewalItemPrefix(sessionId, n, kind)}${kind === 'degrade' && a.about === 'kill-failed' ? UNIT_STOPPED_TAIL : ''}`;
}

/** The generation a renewal item is about, read back from its title (`renewalItemPrefix`), or null when the title is not one
 *  of `sessionId`'s renewal items (D-9495, review A3). Read only on an item `isDegradedRenewalItem` holds is the server's
 *  own, so the title is the server's spelling. */
export function renewalItemGenerationOf(sessionId: string, title: string): number | null {
  const head = `Renewal of ${sessionId} (generation `;
  if (!title.startsWith(head)) return null;
  const rest = title.slice(head.length);
  const close = rest.indexOf(')');
  const digits = close < 0 ? '' : rest.slice(0, close);
  if (!/^[1-9][0-9]{0,8}$/.test(digits)) return null;
  const n = Number(digits);
  return title.startsWith(renewalItemPrefix(sessionId, n)) || title.startsWith(renewalItemPrefix(sessionId, n, 'unit')) ? n : null;
}

/** The `soonLabel` the server writes on a degraded renewal's item (`renewalActs.ts#raiseDegraded`), the one spelling. */
export const RENEWAL_ITEM_SOON_LABEL = 'renewal';

/** Where a role's degraded renewal item is raised, and how it reads (wave 361): on the programme of the coordinator's newest
 *  claimed work run, labelled `renewal`, so its tick moves the coordinator's binding (D-9495, `isDegradedRenewalItem`); on the
 *  Overlord's items programme (`OVERLORD_ITEM_PROGRAMME`, where its readiness items stand) with no label, so its tick is a plain
 *  tick: the Overlord holds no programme binding a tick could move; or nowhere, for a role with no item (`null`). A `Record`
 *  over the role, so a new role is a compile error until its row says where its item goes. */
/** A role's item words (`itemWordsOf` chooses): `how` is the item's how lines; `refusedHow`, where a role has one, replaces
 *  them for a lasting refusal before the call (review 5778 F3: a refusal's remedy is not a failed probe round's); `standingHow`
 *  for the standing re-raise, which names no cause and stands in no hold-off (review 5795 N2); `degraded`, the role's sentence
 *  for what `degraded` means for it (`itemStandsWords`), on a degrade's item only; `killed`, exit 6's own item: where the
 *  generation goes (or that it had already degraded, review 5833 F5), and its how lines (N1). A role without `refusedHow`,
 *  `standingHow` or `degraded` reads `how` and the session's words. `killed` has no such fallback, so every role with an item home
 *  gives its own (review 6733 F2): a degrade's how lines speak of degrades and of a settle, and exit 6's item has neither. */
interface RenewalItemWords {
  readonly how: readonly string[];
  readonly refusedHow?: readonly string[];
  readonly standingHow?: readonly string[];
  readonly degraded?: string;
  readonly killed: { readonly after: Readonly<Record<KillAfter, string>>; readonly how: readonly string[] };
}
/** Exit 6's words for where the generation went, for `who` the item is about. Review 5813: only what the server measured when the
 *  item is raised, after the answer was fed (R3-3): the step it wrote (R3-6: not that the session works, which the how line asks
 *  the operator to check), another try owed and nothing about how it ends (review 5833 F6: no promise of a later item, which an
 *  item already open, or no programme, can stand in for), the degrade it met when the answer came back (F5), or no step written. */
const killAfterWords = (who: string): Readonly<Record<KillAfter, string>> => ({
  active: `The server stepped ${who} back to active on its current conversation; whether it works is not measured.`,
  'still-failed': `This renewal changed nothing else: ${who} is still degraded from an earlier renewal.`,
  retry: 'Its renewal goes on to another try; how that try ends is not known yet.',
  degraded: 'Its renewal had already degraded when ccd answered, so this answer stepped nothing.',
  unread: 'Where its renewal goes next is not known.',
});
/** `raiseAfter` (D-9771): how many stays in `degraded` in a row, with no conversation of the session proven between
 *  (`degradeStreakOf`), a plain degrade waits for before its item is raised (`degradeItemOwed`). */
export type RenewalItemHome = RenewalItemWords & { readonly raiseAfter: number } & (
  | { readonly kind: 'claimed-programme'; readonly soonLabel: string }
  | { readonly kind: 'programme'; readonly programme: string; readonly soonLabel: string | null });
/** D-9771: how many stays in `degraded` in a row, with no conversation of the session proven between, before a coordinator's
 *  degraded renewal becomes the operator's item. One degrade is told to the session only (`degradeNotice`): on one fleet, 35
 *  of 207 operator items in a week were single degrades whose item said nothing else was needed. A degrade sets the 10-minute
 *  hold-off (`HOLD_OFF_MS`), so three in a row is a renewal that failed again on at least two later tries. */
export const DEGRADE_ITEM_AFTER = 3;

/** The hold-off a degrade sets, in the item's words: the permit refuses every due inside it, the operator's Renew now included. */
const HOLD_OFF_WORDS = `${HOLD_OFF_MS / 60_000} minutes`;
export const RENEWAL_ITEM_HOME: Readonly<Record<FleetRole, RenewalItemHome | null>> = {
  // D-9771: a coordinator's degrade is told to the session itself, and its item waits for `DEGRADE_ITEM_AFTER` in a row.
  coordinator: { kind: 'claimed-programme', soonLabel: RENEWAL_ITEM_SOON_LABEL, raiseAfter: DEGRADE_ITEM_AFTER,
    how: ['Open the session and check that it is working: its renewals keep degrading, and it was told of each degraded generation.',
      'The server closes this item itself once a renewal of the session proves its fresh conversation.'],
    // Review 6733 F2: exit 6 is no run of degrades, the session is told nothing of it, and no proof settles its item (`itemsToSettle`).
    killed: { after: killAfterWords('the session'),
      how: ['Open the session and check that it is working.', 'A later renewal does not close this item: tick it once you have checked.'] } },
  // The Overlord's `degraded` is the chat rung (§3.3.11, the ladder reads it as standing): no holds and no acts. Its item is
  // raised at the first degrade (`raiseAfter: 1`, D-9771): a refusal's remedy is the operator's (its account set, its class).
  overlord: { kind: 'programme', programme: OVERLORD_ITEM_PROGRAMME, soonLabel: null, raiseAfter: 1,
    degraded: 'The Overlord is degraded to the chat rung: it holds nothing and takes no acts until it renews.',
    how: ['Read the reason above: it names what stopped the renewal.',
      `Use Renew now from its session menu to try again. A Renew now within ${HOLD_OFF_WORDS} of this item waits until that hold-off ends. Its next hard trigger renews it too.`],
    refusedHow: ['Fix what the reason names: its binding, or its account set or model class in Settings › The Overlord.',
      `Then use Renew now from its session menu. A Renew now within ${HOLD_OFF_WORDS} of the refusal waits until that hold-off ends.`,
      `Until it renews, no soft trigger renews it. A hard trigger that still stands (such as its hard cap, its account outside its set, its class unservable, its account load or model drift) tries again once every ${HOLD_OFF_WORDS}, and holds its deliveries while it drains.`],
    standingHow: ['Its renewal did not complete, and the reason was not recorded.',
      'Use Renew now from its session menu to try again: it starts at once unless a hold-off is current, and then it waits until that hold-off ends. Its next hard trigger renews it too.'],
    killed: { after: killAfterWords('the Overlord'),
      how: ['Open the Overlord\'s session and check that it is working.', 'Nothing else is needed while it works: its next hard trigger renews it again.'] } },
  auditor: null, replay: null, researcher: null, worker: null, reviewer: null, plain: null,
};

/** The words a `raise-item` act's item carries for a role (`RENEWAL_ITEM_HOME`): where the session stands and the how lines.
 *  Exit 6's own item (`after`, review 5795 N1) never carries the role's `degraded` sentence or a degrade's how lines: it says where
 *  the generation went (the role's `killed` words), which with `after: 'degraded'` is that it had already degraded (review 5833
 *  F5). Every other item is a degrade's, and carries the role's `degraded` sentence, with the how lines of a lasting refusal, of
 *  the standing re-raise (N2), or the role's own. */
export function itemWordsOf(a: Extract<RenewalAct, { kind: 'raise-item' }>, home: RenewalItemWords): { readonly stands: string; readonly how: readonly string[] } {
  if (a.after !== undefined) return { stands: `${itemStandsWords(a.about)} ${home.killed.after[a.after]}`, how: home.killed.how };
  const how = a.refused === true && home.refusedHow !== undefined ? home.refusedHow
    : a.standing === true && home.standingHow !== undefined ? home.standingHow : home.how;
  return { stands: itemStandsWords(a.about, home.degraded), how };
}

/** The programme a role's degraded renewal item is raised, looked up and settled on (`RENEWAL_ITEM_HOME`), or undefined for a
 *  role with none or a coordinator whose claimed programme could not be read. `claimed` reads the coordinator's newest claimed
 *  work run's programme, and is asked only for that home. */
export function renewalItemProgramme(role: FleetRole, claimed: () => string | undefined): string | undefined {
  const home = RENEWAL_ITEM_HOME[role];
  if (home === null) return undefined;
  return home.kind === 'programme' ? home.programme : claimed();
}

/** The one reader of a generation's item programme (review 5778 F6): `renewalItemProgramme`, its claimed read the programme
 *  of the coordinator's newest claimed work run (`newestClaimedWorkRuns`, a pure read over the store's port). The acts' raise
 *  and settle and the lane's standing check all ask it; the lane may import this file, which imports nothing that sends. */
export function itemProgrammeOf(coord: Pick<BindingReadPort, 'bindingRunsOf' | 'run'>, g: { readonly role: FleetRole; readonly identity: string }): string | undefined {
  return renewalItemProgramme(g.role, () => {
    const runs = newestClaimedWorkRuns(coord, g.identity);
    return runs.ok ? runs.runs[0]?.program : undefined;
  });
}

/** The `soonLabel` of the item the rebind raises for a binding it leaves behind (D-9495, review G1 (b)). Never
 *  `RENEWAL_ITEM_SOON_LABEL`: that item is no degraded renewal's (`isDegradedRenewalItem`), so its tick is a plain tick and
 *  moves no binding. */
export const STRANDED_ITEM_SOON_LABEL = 'hand over';

/** The title of that item, which is also its key: one Hand over item per programme and bound conversation, ever
 *  (`generationsLane.ts#raiseStrandedItems`), so a later pass, a restart or a dismiss never raises it again. The neutral
 *  item has its own title, and both can stand for one binding (`uncheckedItemTitle`). */
export function strandedItemTitle(slug: string, sessionId: string, uuid: string): string {
  return `Programme ${slug} is still bound to an earlier conversation of ${sessionId} (${uuid})`;
}

/** Does the server's item for a binding left behind stand (D-9495, reviews G1 (b) and H2)? It does when an item with exactly
 *  this title, raised by the server (`ccrc`, its raise event's actor), exists in ANY state: open, ticked, done, dismissed or
 *  withdrawn, so a later pass, a restart or a dismiss never raises it again. An item the coordinator raised with the same title
 *  never stands for it: the bound session cannot quiet the server's ask by raising a look-alike first. */
export function strandedItemStands(items: readonly { readonly title: string; readonly origin: string | null }[], title: string): boolean {
  return items.some((i) => i.origin === 'ccrc' && i.title === title);
}

/** Whether a binding a rebind left behind raises its item on this pass: only once the generation's walk, as the pass reads
 *  it (`effectiveGeneration`), has ended, `active` or `degraded`. Live, the rebind is asked only at go-live and for an `active`
 *  generation, so it holds there; in shadow every live generation is asked on every pass, and a shadow walk still in flight (a
 *  mint is `carded` on the shadow column) gives its conversation the walk's seconds to read its card before the operator is
 *  asked. */
export function strandedRaisesAt(state: GenerationState): boolean {
  return state === 'active' || state === 'degraded';
}

/** The `soonLabel` of the NEUTRAL item the rebind raises for a binding it leaves behind whose workspace it could not check
 *  (the security review's ruling: `STRANDED_ITEM_OF`'s `check`). Never `STRANDED_ITEM_SOON_LABEL`: it recommends no Hand over. */
export const UNCHECKED_ITEM_SOON_LABEL = 'check first';

/** The title of that neutral item, which is also its key: one neutral item per programme and bound conversation, ever, as
 *  there is one Hand over item (`strandedItemStands` is asked with the title being raised). The two titles differ, so both
 *  kinds can stand for one binding when what the server can show changes between passes: a neutral item raised while the
 *  start had no row incarnation, then the Hand over item once a later generation shows the binding on the registry's
 *  current row (or the other way round). Each says what was shown when it was raised; neither moves anything. */
export function uncheckedItemTitle(slug: string, sessionId: string, uuid: string): string {
  return `Check which workspace programme ${slug}'s binding to ${sessionId} (${uuid}) belongs to`;
}

/** Why a binding was left behind, per the policy's origin (`StrandedOrigin`), as the item says it. Keyed by the type, so a new
 *  origin is a compile error until it has its words. */
const STRANDED_BECAUSE: Readonly<Record<StrandedOrigin, (slug: string) => string>> = {
  'unproven': (slug) => `${slug} is still bound to an earlier conversation of the same workspace that never read its card`,
  'unrecorded': (slug) => `${slug} is still bound to an earlier conversation that no generation of its workspace records`,
  'own-card-unread': (slug) => `its current conversation has not read its card, and ${slug} is still bound to an earlier conversation of the same workspace`,
  'no-incarnation': (slug) => `its start recorded no workspace incarnation, and ${slug} is still bound to an earlier conversation`,
  'lineage-unreadable': (slug) => `the record of its conversations could not be read, and ${slug} is still bound to another conversation`,
};

/** The item a binding left behind raises (D-9495, review G1 (b), the security review's ruling): its title (the key), label
 *  and words, by the policy's origin (`StrandedBinding`). `hand-over` (a binding shown to be of the row the registry holds now)
 *  says how to mend it: Hand over to the same session takes its current conversation (`incarnationRebindPolicy.ts#identityPathUuid`).
 *  `check` says only that the server could not check which workspace the binding belongs to, names the programme and the
 *  session, and asks the operator to check before changing the coordinator: it never recommends Hand over, because the bound
 *  conversation may be another workspace's that reused the id. Any start can leave one, so the words name none. */
export function strandedItemOf(slug: string, sessionId: string, uuid: string, origin: StrandedOrigin):
  { readonly kind: 'hand-over' | 'check'; readonly title: string; readonly soonLabel: string; readonly why: string; readonly how: string[] } {
  if (STRANDED_ITEM_OF[origin] === 'hand-over') {
    return {
      kind: 'hand-over', title: strandedItemTitle(slug, sessionId, uuid), soonLabel: STRANDED_ITEM_SOON_LABEL,
      why: `${sessionId} is in a new conversation, but ${STRANDED_BECAUSE[origin](slug)}, so it `
        + `cannot be proven to be the same coordinator and was not moved. Until it is moved, every call ${sessionId} makes for ${slug} is refused.`,
      how: ['Open the session and check that it is the coordinator of this programme.',
        `Then use Hand over on the programme's page and hand ${slug} to ${sessionId}: its current conversation keeps the programme.`],
    };
  }
  return {
    kind: 'check', title: uncheckedItemTitle(slug, sessionId, uuid), soonLabel: UNCHECKED_ITEM_SOON_LABEL,
    why: `${sessionId} is in a new conversation, but ${STRANDED_BECAUSE[origin](slug)} (${uuid}). The server could not check `
      + `which workspace that conversation belongs to: it may be another workspace that used the session id ${sessionId} before. `
      + `Nothing was moved, and calls for ${slug} from ${sessionId}'s current conversation are refused.`,
    how: [`Check which workspace conversation ${uuid} belonged to (its session's history or transcript) before you change ${slug}'s coordinator.`,
      'Dismiss this item once you have checked.'],
  };
}

/** Is this item the server-minted item of a degraded renewal (D-9495)? Keyed on its ORIGIN, the
 *  actor of its `raise` event, which only the server writes as `ccrc` (a coordinator's raise is `coordinator`), and on the fields
 *  the server's raise sets: a `do` item with no action, labelled `renewal`, raised in the renewed session's name. Never on its
 *  title or text: a session can raise an item that reads the same, and its raise is its own. */
export function isDegradedRenewalItem(i: {
  readonly origin: 'operator' | 'coordinator' | 'ccrc' | null; readonly kind: string; readonly soonLabel: string | null;
  readonly action: unknown; readonly raisedBy: string;
}): boolean {
  return i.origin === 'ccrc' && i.kind === 'do' && i.action === null && i.soonLabel === RENEWAL_ITEM_SOON_LABEL && i.raisedBy !== '';
}

/** Where a degraded generation's item stands, as the lane read it: one stands (`degradeItemStands`), none does on a
 *  programme it claims, no programme to raise one on (another role, or none claimed or readable), or none is owed yet
 *  (`not-owed`, D-9771: the streak is short of the role's `raiseAfter`, and the stay is noted). `none-tailed` (wave 396) is
 *  `none` for a stay that followed exit 6 (`degradeStayTailed`): the standing raise is then the degrade after exit 6's own,
 *  under its tailed head and with exit 6's words, as the step's raise would have been. */
export type ItemStanding = 'stands' | 'none' | 'none-tailed' | 'no-programme' | 'not-owed';

/** One renewal item as the store holds it, in any state: what `renewalItemStanding` reads of it. `closedAt` is when it was
 *  closed (done, dismissed or withdrawn), or null while it waits. */
export interface RenewalItemRead {
  readonly title: string; readonly state: ItemState; readonly raisedAt: number; readonly closedAt: number | null;
}

/** Does a renewal item stand for this generation's current stay in its state (wave 352, slug degraded-item-stands-for-its-stay)?
 *  It does when an item with the prefix was raised in the stay (at or after `stay`, the time the generation entered the state
 *  it holds), in ANY state: an item the operator ticked and the coordinator confirmed, or one the operator dismissed or the
 *  coordinator withdrew, closes the stay's ask, and the lane never raises it again for the same stay. An item from an earlier
 *  stay stands for this one while it is still open or checking (one open item per generation and prefix, the renewal act's to
 *  keep: the act asks with the item's full head, so a degrade after exit 6 can stand open beside an earlier plain one,
 *  review 5833 F1), and
 *  once it is closed during this stay (closed at or after `stay`): an answer covers the stay that is still degraded when it is
 *  given (fix round 1 of wave 352, F1). A stay with none of these is owed its item, so a raise a crash or a throwing raise lost
 *  is raised on a later pass (review 2149 F3), and a generation that degrades again after its item was answered raises its own
 *  new one. The one decider of the fact: the lane's standing act and the act's own check before it raises both ask it. */
export function renewalItemStanding(items: readonly RenewalItemRead[], prefix: string, stay: number): boolean {
  return items.some((i) => i.title.startsWith(prefix)
    && (i.raisedAt >= stay || OPEN_ITEM_STATES.includes(i.state) || (i.closedAt !== null && i.closedAt >= stay)));
}

/** The start of every renewal item's title of one session, whatever its generation and kind (D-9771): the session's items are
 *  read with it, so one item stands for a run of degrades across generations. */
export const renewalSessionPrefix = (sessionId: string): string => `Renewal of ${sessionId} (generation `;

/** Is this one of the session's degrade items (D-9771): a degrade's prefix for the generation its title names, a degrade after
 *  exit 6 (`UNIT_STOPPED_TAIL`) included, since it reports the degrade too; never exit 6's own item (`stopped its unit`), which
 *  reports no degrade (`renewalItemKindOf`). */
function isDegradeTitle(sessionId: string, title: string): boolean {
  const n = renewalItemGenerationOf(sessionId, title);
  return n !== null && title.startsWith(renewalItemPrefix(sessionId, n));
}

/** One stay of a generation in `degraded`, as the streak reads it (D-9771, `continuity_degrade_stays`): the generation, the
 *  time it entered the state, and when the act noted it. */
export interface DegradeStay { readonly genId: number; readonly stayAt: number; readonly at: number }
/** A session's run of degrades since its last proven conversation: how many stays, and when the first was noted. */
export interface DegradeStreak { readonly stays: number; readonly since: number }

/** The session's streak (D-9771): its stays no proof has cleared (`continuityStore.ts#degradeStaysOf`), with the current stay
 *  counted once whether or not its note was written (a note that failed never hides the degrade the act is reporting). */
export function degradeStreakOf(rows: readonly DegradeStay[], current: DegradeStay): DegradeStreak {
  const all = degradeStayNoted(rows, current.genId, current.stayAt) ? rows : [...rows, current];
  return { stays: all.length, since: Math.min(...all.map((r) => r.at)) };
}

/** Is this stay noted (D-9771)? A noted stay has had its generation's notice claimed when it was the first. */
export const degradeStayNoted = (rows: readonly DegradeStay[], genId: number, stayAt: number): boolean =>
  rows.some((r) => r.genId === genId && r.stayAt === stayAt);

/** Is the operator's item owed for this streak (D-9771)? Only once it holds the role's `raiseAfter` stays. Wave 396: a stay that
 *  followed exit 6 (`tailed`, `degradeStayTailed`) is owed it at once, as the act's per-stay rule owes it (`degradeTakesStreak`);
 *  absent, the streak's rule alone answers. */
export function degradeItemOwed(raiseAfter: number, streak: DegradeStreak, tailed?: boolean): boolean {
  if (tailed === true) return true;
  return streak.stays >= raiseAfter;
}

/** Does a plain degrade take the streak's rule (D-9771)? A degrade whose renewal followed exit 6 is not plain: its unit stopped,
 *  which the operator is told at once, by its own head (`renewalItemHead`) and the per-stay rule (`renewalItemStanding`). */
export function degradeTakesStreak(a: { readonly about?: ItemAbout; readonly after?: KillAfter }): boolean {
  return renewalItemKindOf(a) === 'degrade' && a.about !== 'kill-failed';
}

/** Does an item stand for the session's streak (D-9771): one of its degrade items, of any generation, that is open or checking,
 *  or that was raised or closed since the streak began (`since`), in any state? So a session has at most one open degrade item
 *  the streak raised, and an item the operator dismissed during a run is not raised again until a proof ends the run. */
export function degradeItemStands(items: readonly RenewalItemRead[], sessionId: string, since: number): boolean {
  return items.some((i) => isDegradeTitle(sessionId, i.title)
    && (OPEN_ITEM_STATES.includes(i.state) || i.raisedAt >= since || (i.closedAt !== null && i.closedAt >= since)));
}

/** The `renew` answer a renewal's items follow (review 2149 F5): its newest answered try's, from its calls in try order. A try
 *  claimed and never answered is passed over, so exit 6 followed by a claim with no answer keeps exit 6 (fix round 1 of wave
 *  363, F4). The one reader of the rule: the lane's step reads a clearing renewal's `about` by it (`generationsPass`), and the
 *  standing check's tail reads exit 6 by it (`degradeStayTailed`), since wave 399. */
export const newestAnswerAbout = (calls: readonly { readonly answer: string | null }[]): ItemAbout | undefined =>
  itemAboutOf([...calls].reverse().find((c) => c.answer !== null)?.answer ?? null);

/** What the lane reads for a degraded stay's tail (wave 396): the generation's newest renewal episode at or before the stay
 *  (`continuityStore.ts#renewEpisodeBefore` of the millisecond after it, since a degrade can be written in the millisecond its
 *  renewal began; null when no walk claimed a call), that episode's calls in try order
 *  (`renewCallsOf`, null when there is no episode to read), and the session's noted stays (`degradeStaysOf`). A read that
 *  failed is `{ ok: false }`, kept apart from null, and answers `unread` (`StayTail`). */
export interface StayTailRead {
  readonly episode: { readonly ok: true; readonly episode: number | null } | { readonly ok: false };
  readonly calls: { readonly ok: true; readonly calls: readonly { readonly answer: string | null }[] } | { readonly ok: false } | null;
  readonly stays: readonly DegradeStay[];
  readonly genId: number;
  readonly stayAt: number;
}

/** A degraded stay's tail as the lane read it (wave 399, review 6318 F2): it followed exit 6 (`tailed`), it did not (`untailed`:
 *  no renewal before it, or one whose newest answer was not exit 6), or a read it needs failed (`unread`). Three words, so a
 *  failed read never passes for no tail: the lane waits the standing re-plan a pass on `unread` and logs it. */
export type StayTail = 'tailed' | 'untailed' | 'unread';

/** Did this stay of a degraded generation follow exit 6 (wave 396: the stay whose degrade carries `UNIT_STOPPED_TAIL`)? No row
 *  records the cause a step degraded on, so it is read from the generation's newest renewal at or before the stay: its
 *  newest answered try is exit 6 (`newestAnswerAbout`, the rule the lane's step reads its `about` by), and no noted stay of the
 *  generation lies between that episode and this stay (a later walk that degraded again, out of `draining` or before any call,
 *  followed no answer of its own). No episode is `untailed`: the standing re-plan then keeps the streak's rule, as before wave
 *  396, and never puts exit 6's words on a degrade the server cannot show followed it. A read that failed is `unread`, its own
 *  word (wave 399), never `untailed`: answered as no tail, a raise on that pass would stand for the stay for good without exit
 *  6's words. */
export function degradeStayTailed(r: StayTailRead): StayTail {
  if (!r.episode.ok || (r.calls !== null && !r.calls.ok)) return 'unread';
  if (r.episode.episode === null || r.calls === null) return 'untailed';
  const episode = r.episode.episode;
  if (r.stays.some((s) => s.genId === r.genId && s.stayAt > episode && s.stayAt < r.stayAt)) return 'untailed';
  return newestAnswerAbout(r.calls.calls) === 'kill-failed' ? 'tailed' : 'untailed';
}

/** Does an item stand for a stay that followed exit 6 (wave 396)? The act's own per-stay rule for a degrade after exit 6
 *  (`renewalItemStanding` on its tailed head, `renewalItemHead`), so the lane and the act ask the same; or any renewal item of
 *  the generation raised in this stay, whatever its head: the step's own item, raised from what the step read, or exit 6's own
 *  item raised after the generation had degraded (`after: 'degraded'`, review 5833 F5), which already reports exit 6 for the
 *  stay. An earlier stay's plain degrade item never stands for it (review 5833 F1), nor does exit 6's own item of an earlier
 *  stay (review 5813 R3-2). */
export function tailedItemStands(items: readonly RenewalItemRead[], sessionId: string, n: number, stayAt: number): boolean {
  return renewalItemStanding(items, renewalItemHead(sessionId, n, { about: 'kill-failed' }), stayAt)
    || items.some((i) => i.raisedAt >= stayAt && renewalItemGenerationOf(sessionId, i.title) === n);
}

/** Does an item stand for a degraded stay, as the lane's standing re-plan asks (wave 396): for a stay that followed exit 6,
 *  `tailedItemStands`; for any other, or with `tailed` absent, the streak's rule (`degradeItemStands`, D-9771), as before. */
export function degradedStayItemStands(items: readonly RenewalItemRead[], sessionId: string,
  s: { readonly n: number; readonly stayAt: number; readonly since: number; readonly tailed?: boolean }): boolean {
  return s.tailed === true ? tailedItemStands(items, sessionId, s.n, s.stayAt) : degradeItemStands(items, sessionId, s.since);
}

/** Where a degraded generation's item stands for the lane's standing re-plan (D-9771), from what it read: a stay not yet noted
 *  is owed its act (the notice a crash or a failed write lost), and then the item only when the streak owes it, there is a
 *  programme, and none stands. Wave 396: a stay that followed exit 6 (`tailed`, `degradeStayTailed`) is owed its item at once,
 *  as the act's per-stay rule owes it (`degradeTakesStreak`), its `stands` is `tailedItemStands`, and its raise is the tailed
 *  one (`none-tailed`). A tailed stay not yet noted that an item already stands for is re-planned as a plain one: the act then
 *  notes it and tells the session, and raises what the streak owes, as before this wave. `tailed` is true for the word
 *  `tailed` alone; an `unread` tail never reaches this or the deciders beside it, because the lane waits that pass (wave 399). */
export function degradedItemStanding(f: { readonly noted: boolean; readonly owed: boolean; readonly program: boolean; readonly stands: boolean;
  readonly tailed?: boolean }): ItemStanding {
  const none: ItemStanding = f.tailed === true ? 'none-tailed' : 'none';
  if (!f.noted) return f.stands ? 'none' : none;
  if (!f.owed) return 'not-owed';
  if (!f.program) return 'no-programme';
  return f.stands ? 'stands' : none;
}

/** The session's degrade items a proof settles (D-9771): `itemsToSettle` for each generation the session's items name, so a later
 *  renewal that proves its conversation settles every open plain degrade item of the session, not only its own generation's. */
export function degradedItemsToSettle<I extends RenewalItemRead>(items: readonly I[], sessionId: string): readonly I[] {
  const gens = new Set(items.map((i) => renewalItemGenerationOf(sessionId, i.title)).filter((n): n is number => n !== null));
  return [...gens].flatMap((n) => itemsToSettle(items, renewalItemPrefix(sessionId, n)));
}

/** The session's notice of a degrade (D-9771), once a generation: the subject names the generation, so one outstanding notice
 *  never keeps the next generation's from being queued (`queueSystemMail`'s dedupe is by subject). */
export const degradeNoticeSubject = (n: number): string => `renewal degraded (generation ${n})`;
export function degradeNoticeBody(role: FleetRole, n: number, why: string): string {
  return `Your renewal degraded in generation ${n}: ${why}. ${RENEWAL_MAIL_OF_ROLE[role].degraded}`;
}

/** The words a settle carries when a later renewal of the session proved its conversation (D-9771). */
export const RENEWED_PROOF_WORDS = 'A later renewal of the session read its card and passed its probe round, so its fresh conversation is proven and it works again.';

/** The words a settled renewal item carries (wave 356): what proved the generation after it degraded. */
export function lateProofWords(readAt: number, passedAt: number): string {
  return `The server proved the session itself after the renewal degraded: its conversation read its current card by `
    + `${new Date(readAt).toISOString()} and passed a start round at ${new Date(passedAt).toISOString()}, so it is working again.`;
}

/** The items a late proof settles (wave 356): the stay's degraded renewal items that still wait on the operator, `open` only.
 *  Never one the operator ticked (`checking`), answered, dismissed or that is done, and never exit 6's: neither its own item,
 *  whose prefix (`stopped its unit`) the degraded prefix does not match, nor a degrade that followed it (wave 363), whose title
 *  carries `UNIT_STOPPED_TAIL` after the prefix. A settled item is `done`, raised in the stay, so it still stands for that stay
 *  (`renewalItemStanding`, the one decider of standing, which this does not replace). */
export function itemsToSettle<I extends RenewalItemRead>(items: readonly I[], prefix: string): readonly I[] {
  return items.filter((i) => i.title.startsWith(prefix) && i.state === 'open' && !i.title.startsWith(`${prefix}${UNIT_STOPPED_TAIL}`));
}

/** The acts a live generation's state asks for on every pass, whatever stepped (review 2149 F3): a `degraded` one's item,
 *  while it has a programme and no item stands for its stay (`renewalItemStanding`), so an item a crash or a throwing raise
 *  lost is raised on a later pass. With no programme there is nothing to raise: the step's own item act logged that once.
 *  Marked `standing` (review 5795 N2): it does not know the cause, and no hold-off need stand, so it reads its own how lines.
 *  Wave 396: for a stay that followed exit 6 (`none-tailed`) it carries exit 6's answer (`about`), so the act raises the degrade
 *  after exit 6's own item, under its tailed head, with exit 6's words, at once and per stay as the step's raise would have. */
export function standingActs(state: GenerationState, item: ItemStanding): readonly RenewalAct[] {
  if (state !== 'degraded') return [];
  // D-9771: `none` is also a stay whose note (and so its notice) is still owed; `not-owed` plans nothing.
  if (item === 'none') return [{ kind: 'raise-item', why: 'its renewal did not complete', standing: true }];
  return item === 'none-tailed' ? [{ kind: 'raise-item', why: 'its renewal did not complete', about: 'kill-failed', standing: true }] : [];
}

/** The handover ask's subject (the gate lets it through while the note is asked for) and its body (notes review 2039 F11). */
export const RENEWAL_HANDOVER_SUBJECT = 'handover';
export const RENEWAL_HANDOVER_BODY = 'Your renewal is starting. Write your handover note now with `ccrc-api note handover`.';
/** A coordinator's handover ask (coordinator unattended work M2-1, spec §10.2): the checkpoint names the turn-close check, and
 *  `resume` carries the act to take next, which the fresh conversation takes up in the same turn (M2-2's first prompt). */
export const COORDINATOR_HANDOVER_BODY = 'Checkpoint now: run your turn-close check, then write your handover note with `ccrc-api note handover`, '
  + 'putting in resume the act to take next. This session takes it up again in the same turn after a fresh start.';
/** The spot round's notice (ask 415): one system mail telling the session to answer its round. */
export const SPOT_PROBE_SUBJECT = 'probe';
export const SPOT_PROBE_BODY = 'A probe round is open for you. Answer it with `ccrc-api probe`.';
/** The Overlord's forms of the two mails (door process B1, carrying door A2's ruling `card-body-still-names-ccrc-api`): it has
 *  no shell, so they name its doors, as its first line does; every other role keeps the `ccrc-api` form. */
export const OVERLORD_HANDOVER_BODY = 'Your renewal is starting. Write your handover note now with your note handover door.';
export const OVERLORD_SPOT_PROBE_BODY = 'A probe round is open for you. Answer it with your probe door.';
/** What a degrade notice asks of the session (D-9771): read the card and answer the probes, which proves the conversation late
 *  and ends the degrade (wave 356). The Overlord's names its doors, as its first line does. */
export const DEGRADED_NOTICE_ASK = 'Read your card with `ccrc-api card`, then answer your probes with `ccrc-api probe`: that proves this conversation and ends the degrade.';
export const OVERLORD_DEGRADED_NOTICE_ASK = 'Read your card with your card door, then answer your probes with your probe door: that proves this conversation and ends the degrade.';
/** Each role's handover ask body, spot round body and degrade notice ask, chosen as `FIRST_PROMPT_OF_ROLE` chooses the first line. */
export const RENEWAL_MAIL_OF_ROLE: Readonly<Record<FleetRole, { readonly handover: string; readonly spotProbe: string; readonly degraded: string }>> = {
  overlord: { handover: OVERLORD_HANDOVER_BODY, spotProbe: OVERLORD_SPOT_PROBE_BODY, degraded: OVERLORD_DEGRADED_NOTICE_ASK },
  auditor: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY, degraded: DEGRADED_NOTICE_ASK },
  replay: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY, degraded: DEGRADED_NOTICE_ASK },
  researcher: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY, degraded: DEGRADED_NOTICE_ASK },
  worker: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY, degraded: DEGRADED_NOTICE_ASK },
  reviewer: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY, degraded: DEGRADED_NOTICE_ASK },
  coordinator: { handover: COORDINATOR_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY, degraded: DEGRADED_NOTICE_ASK },
  plain: { handover: RENEWAL_HANDOVER_BODY, spotProbe: SPOT_PROBE_BODY, degraded: DEGRADED_NOTICE_ASK },
};

/** The states whose deliveries the mail gate holds (`renewing`): from `draining` to `probing` (A3). */
export const RENEWING_STATES: ReadonlySet<GenerationState> = new Set<GenerationState>(['draining', 'checkpointed', 'clearing', 'carded', 'probing']);

/** The states the handover ask is let through in: the ones that ask for the note and wait for it (review 2149 F10), so an
 *  undelivered ask is held from the fresh conversation while the session is in a later renewing state; not once the renewal ended. */
const HANDOVER_STATES: ReadonlySet<GenerationState> = new Set<GenerationState>(['draining', 'checkpointed']);

/** Does the renewal hold this delivery? Only while the recipient's generation's `state` column (never `shadowState`: shadow
 *  holds nothing, slug gate-reads-state-only) is renewing, and never the two notices that ask for what the renewal waits on:
 *  the handover ask, the operator's mail with the subject `handover`, while the note is asked for, and the probe notice, the
 *  operator's mail with the subject `probe`, in `probing`, where the start round waits on the session (wave 350, the start
 *  probe race: before it, every delivery in `probing` was held, so a start round the session missed was never announced). A
 *  delivery whose mail row could not be read is held: an unread origin is neither notice. */
export function renewalHoldsMail(state: GenerationState | undefined, origin: { readonly fromId: string; readonly subject: string } | null): boolean {
  if (state === undefined || !RENEWING_STATES.has(state)) return false;
  if (origin === null || origin.fromId !== 'operator') return true;
  return !isHandoverAsk(state, origin) && !(state === 'probing' && origin.subject === SPOT_PROBE_SUBJECT);
}
/** Is this delivery the renewal's own handover ask, in a state that asks for the note? */
export const isHandoverAsk = (state: GenerationState | undefined, origin: { readonly fromId: string; readonly subject: string } | null): boolean =>
  state !== undefined && HANDOVER_STATES.has(state) && origin !== null && origin.fromId === 'operator' && origin.subject === RENEWAL_HANDOVER_SUBJECT;

/** A handover note belongs to the walk it was written in (slug handover-belongs-to-its-renewal): the notes door keeps one note
 *  per generation, and a note written in a later walk replaces an earlier walk's (wave 357, fix F), but a later walk that writes
 *  none still holds the earlier walk's note. The walk's `handover` event takes it only when it was written since the generation
 *  entered `checkpointed`. */
export function handoverSince(handoverAt: number | null, checkpointedSince: number): number | null {
  return handoverAt !== null && handoverAt >= checkpointedSince ? handoverAt : null;
}

/** Where the seal's window opens: at the walk's stored entry into `checkpointed` (`entry`, `continuity_generations.checkpointedAt`,
 *  migration 170), or, when the generation entered it before that column existed, after its newest earlier renewal episode
 *  (`episode`, the time an earlier walk entered `clearing`; `earlier` null when no earlier walk claimed a call). */
export type SealWindow = { readonly kind: 'entry'; readonly at: number } | { readonly kind: 'episode'; readonly earlier: number | null };

/** The checkpoint an act seals takes the note only when it was written in this walk. The window opens at the walk's own entry
 *  into `checkpointed`, which the notes door's `since` reads too, so a note of an earlier walk, claimed or not, is outside it
 *  (wave 358: the episode form sealed an earlier walk's note when no walk since had claimed a renew call). The window has no
 *  end: a note is written only in `checkpointed`, so every note of this walk is at or after its entry, however late the
 *  deadline beat that left `checkpointed` came (wave 357 fix round 1, F2, call 4621).
 *  The fallback, for a walk that entered `checkpointed` before migration 170 and so has no stored entry: wave 357's episode
 *  form. An earlier walk's note is older than its own episode, and this walk entered `checkpointed` after that episode, so it
 *  still never drops a note of this walk; it can seal an earlier walk's note when no walk since claimed a call, as before. */
export function handoverInRenewal(handoverAt: number, window: SealWindow): boolean {
  if (window.kind === 'entry') return handoverAt >= window.at;
  return window.earlier === null || handoverAt > window.earlier;
}
