// The unattended-step decider (coordinator unattended work design 2026-12-12 §3, §4, §6.2 to §6.4; plan
// `2026-12-12-coordinator-unattended-work.md` Task U1-4). Ring L1, Coordination (C5): pure decisions, `now` an argument,
// no I/O, no store, no fastify, no timer. Its imports point inward: `shared/*`, the pure `stall.ts` readers the coordinator
// side reuses (`stallSessionHolds`, `stallSessionLive`), `sessionReading.ts` (the keystroke reading), `planPolicy.ts`'s two
// key predicates and the work map's own view types. The lane (`unattendedLane.ts`, L4) gathers the facts through their owners
// and writes what this file decides; nothing here reads a store, and nothing here names a dispatch module.
//
// What this file decides, and the one place each is decided:
// - `readyStepsOf` is THE reader of "ready" (spec §3, §11.1): the ticket half of Figure 1 over the work map's own view, never a
//   second reading of a ticket's status. The card, the wake and the lane all call it.
// - `readinessOf` adds the moving-run hold (Table 2), the cap and block facts and the coordinator side, and answers the
//   programme's reading with the nine suspensions that hold this pass.
// - `episodeSteps` opens, suspends and ends episodes (§4.1); `unattendedRung` decides a rung (Table 8) and `unattendedDigest`
//   groups the due rungs into one digest per coordinator (§6.2). `unattendedMailHold` is the mail hold (§6.3).
// - `movingOf` reads Table 2's four facts and the `merging` and `closing` states, and nothing of the produced clock's terms:
//   it never calls the produced clock's start, a re-advance or the r1 floor, and never reads a run's own state word beyond
//   those two states.
//
// Words are spelled once, in `shared/unattended.ts` and the lists it derives. This file takes each one from the list that holds
// it (a destructure in that list's own order, which the test pins), so it quotes no kebab word of its own: the coordination
// scan of quoted kebab tokens (`mail-routes.test.ts`) and the vocabulary's defined-once rule both stay green. The hold word
// of the mail hold is `shared/switches.ts#MAIL_DISABLED_MARKER`, imported as `sleep.ts` does.
import type { ProgramState, RunState } from '../../../shared/api.js';
import {
  UPKEEP_EPIC_KEY, WORK_GROUPS, isFleetTicketKey,
  type EpicView, type PlanView, type TicketSource, type TicketView, type WorkItemView, type WorkMapView, type WorkPhaseView,
} from '../../../shared/plan.js';
import { MAIL_DISABLED_MARKER } from '../../../shared/switches.js';
import {
  COORD_SUSPENSIONS, END_PREFIXES, END_WORDS, HELD_WORDS, PROGRESS_WORDS, STEP_SUSPENSIONS, SUSPENSIONS, UNATTENDED_CLASSES,
  UNATTENDED_MAIL_PREFIX, UNMEASURED_REASONS, UNMEASURED_START_REASONS, RESUMPTION_VERDICTS, TURN_END_VERDICTS, endWordOf,
  type CoordSuspension, type EndPrefix, type HeldWord, type ProgressWord, type StepSuspension, type Suspension, type UnattendedClass,
  type UnattendedEnd, type UnattendedRung,
} from '../../../shared/unattended.js';
import type { MoveScope, StartKind } from './moveScope.js';
import { isProviderFailure } from './stopFailure.js';
import { turnSays, turnWordOf } from '../sessionReading.js';
import { isAutoTicketKey } from './planPolicy.js';
import { CARD_TEXT_PREFACE, UNTRUSTED_CAP_BYTES, untrustedBlock } from './untrusted.js';
import { stallSessionHolds, stallSessionLive, type LiveWordRead, type StallHold, type StallSessionInput, type TurnMarkState } from './stall.js';

// ── the words, each taken from the list that holds it ───────────────────────────────────────────────────────────────────

/** Each side's suspensions, in that side's own precedence order (L0's table; the test pins the order). */
const [MOVING, CAP_FULL, BLOCK] = STEP_SUSPENSIONS;
const [BUSY, DIALOG, QUEUED_MAIL, COORD_UNMEASURED, LIMIT, RENEWING] = COORD_SUSPENSIONS;
const [PAUSED, PROGRAMME_PAUSED, PROGRAMME_DONE, PROGRAMME_ABANDONED, PLAN_ENDED] = HELD_WORDS;
const [COORDINATOR_CHANGED, GAP] = END_WORDS;
const [FAILED_RETRY, UNSEQUENCED, SEQUENCED, DEFERRED, NOT_CANDIDATE] = UNATTENDED_CLASSES;
const [RUN_OPENED, TICKET_DROPPED, TICKET_DONE, CARRIED_OUT, EPIC_DROPPED] = PROGRESS_WORDS;
const [IN_PLACE_RUN, NO_JUDGED_INPUT, , PAUSE_UNREAD, STATE_UNKNOWN, TICKET_STATE_UNKNOWN, EVIDENCE_UNREAD, TICKET_ID_UNREAD] =
  UNMEASURED_REASONS;
/** The third end prefix, the not-ready ending's, typed as itself so `endWordOf` checks its class word. */
const NOT_READY = END_PREFIXES[2] as Extract<EndPrefix, `not${string}`>;

/** Spec Table 3's hold words. */
export type ProgrammeHold = HeldWord;
/** The class Figure 1 gave a ticket that is not ready: the `not-ready:<class>` end's qualifier (L0's class list). */
export type NotReadyClass = UnattendedClass;

// ── constants ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Spec §3.5: no stall-watch constant bounds a working turn's age (FROZEN_NO_EVENT_MS bounds the time since the
 *  newest hook event). READINESS_LONG_TURN_MS (10 minutes, too short) and TURN_STALL_MS (90 minutes, the live word's
 *  age, another clock) were considered and not reused. 2 hours rests on TURN_STALL_MS's measured turn distribution
 *  (p97.5 about 102 minutes, p99 about 271): 1 to 2.5 percent of turns pass it, a false positive the record counts.
 *  Past it the fact lapses and the run reads still. */
export const UNATTENDED_TURN_CEILING_MS = 2 * 60 * 60_000;
/** Table 2: a fact newer than this is a run moving. */
export const UNATTENDED_MOVING_MS = 30 * 60_000;
/** §4.1: time spent under a programme block past this no longer suspends the episode, and its rung records `viaCeiling`. */
export const UNATTENDED_BLOCK_CEILING_MS = 24 * 60 * 60_000;
/** §4.1: a programme not judged for longer than this ends its open episodes. */
export const UNATTENDED_GAP_END_MS = 24 * 60 * 60_000;
/** §4.1: the grace after a blocking suspension clears, counted from the episode's `lastBlockedAt`. */
export const UNATTENDED_GRACE_MS = 10 * 60_000;
/** Table 8: r1 is due this long after the episode opened, r2 this long after r1, r3 this long after r2. */
export const UNATTENDED_RUNG_AFTER_MS = { r1: 30 * 60_000, r2: 60 * 60_000, r3: 4 * 60 * 60_000 } as const;
/** §6.2: no r1 or r2 within this long of any stall-watch notice to the same coordinator. */
export const UNATTENDED_NOTICE_CLEARANCE_MS = 30 * 60_000;

// ── Table 2: a run's facts ─────────────────────────────────────────────────────────────────────────────────────────────

/** One fact of a run: a time, none (measured, nothing there) or unmeasured with its reason. For `turn`, the answer of
 *  `turnFactOf` below, never built anywhere else. */
export type Fact = { kind: 'at'; at: number } | { kind: 'none' } | { kind: 'unmeasured'; why: string };
/** Table 2, per run. A worker run's facts come from its `UnattendedJudged.runs` entry (the worker's marker, its live
 *  word, its own `StallRunRow.dispatchedAt` and state) and the primary's tip row; an in-place run's from the claimant's
 *  session input, with turn, tip and dispatch `unmeasured` (no source, or not a worker's turn). */
export type RunFacts = {
  state: RunState; producedAt: Fact; turn: Fact; tipSeenAt: Fact; dispatchedAt: Fact;
  longTurn: boolean;  // `turnFactOf`'s flag, carried so `readinessOf` can set `Readiness.longTurn` (C28)
};

const NO_FACT: Fact = { kind: 'none' };
const unread = (why: string): { fact: Fact; longTurn: boolean } => ({ fact: { kind: 'unmeasured', why }, longTurn: false });

/** The one decider of the turn fact (spec §3.5): it alone holds `UNATTENDED_TURN_CEILING_MS` and the order marker,
 *  ceiling, live word. `view` is `stallMarkView`'s state of the judged marker, or null when no marker reads (`absent`
 *  after a purge, `foreign` if the marker outlives its registry row, or unreadable): null is `unmeasured`. A view that
 *  is not `working` is `none` whatever the live word says; a `working` view with no `turnAt` (an older hook's line) is
 *  `unmeasured`; a `working` view whose `turnAt` is past the ceiling is `none` whatever the live word says (a crashed
 *  worker's stale `working` marker under `{ ok: false, reason: 'no-pane' }` included), with `longTurn` set only when
 *  the live word reads busy; a `working` view under the ceiling whose live word reads `idle`, `shell` or the raw `ok`
 *  word `waiting` is `none`, under a busy word is `at` (the marker's `turnAt`), and under any other word that
 *  `turnWordOf` maps to `unknown`, or a live read that does not read (`live.ok` false), is `unmeasured`. It reads the
 *  raw live word, because `turnWordOf` maps `waiting` to `unknown`. Pure. Its caller is `unattendedLane.ts`, which
 *  hands it the judged `StallInput`'s halves, with no new read, and decides nothing itself. */
export function turnFactOf(view: TurnMarkState | null, turnAt: number | null, live: LiveWordRead, now: number):
  { fact: Fact; longTurn: boolean } {
  if (view === null) return unread('markerUnread');
  if (view !== 'working') return { fact: NO_FACT, longTurn: false };
  if (turnAt === null) return unread('turnAtUnread');
  if (now - turnAt >= UNATTENDED_TURN_CEILING_MS) return { fact: NO_FACT, longTurn: live.ok && turnWordOf(live.word) === 'busy' };
  if (!live.ok) return unread('liveUnread');
  const word = turnWordOf(live.word);
  if (word === 'busy') return { fact: { kind: 'at', at: turnAt }, longTurn: false };
  if (word === 'idle' || word === 'shell' || live.word === 'waiting') return { fact: NO_FACT, longTurn: false };
  return unread('liveWordUnknown');
}

/** A run's reading: `moving` when any fact is fresh (a timed one under 30 minutes, a turn in progress, or the landing line
 *  holding the run at its last two states); `still` when every fact is measured and none is fresh; `unmeasured` otherwise. */
export function movingOf(run: RunFacts, now: number): 'moving' | 'still' | 'unmeasured' {
  if (run.state === 'merging' || run.state === 'closing') return 'moving';
  const timed = [run.producedAt, run.tipSeenAt, run.dispatchedAt];
  if (timed.some((f) => f.kind === 'at' && now - f.at < UNATTENDED_MOVING_MS)) return 'moving';
  if (run.turn.kind === 'at') return 'moving';
  return [...timed, run.turn].every((f) => f.kind !== 'unmeasured') ? 'still' : 'unmeasured';
}

/** The failed read's own name for a run `movingOf` answered `unmeasured` (§3.9, Table 9b's `lastUnmeasuredWhy`): the first
 *  unmeasured fact in `movingOf`'s order, whose `why` the lane or `turnFactOf` wrote (the marker, the turn, the tip, the dispatch
 *  time or the live word unread). `movingOf` answers `unmeasured` only when one is, so the find always lands. */
const unreadFactOf = (run: RunFacts): string =>
  [run.producedAt, run.tipSeenAt, run.dispatchedAt, run.turn].find((f): f is Extract<Fact, { kind: 'unmeasured' }> => f.kind === 'unmeasured')!.why;

// ── the facts the lane gathers ─────────────────────────────────────────────────────────────────────────────────────────

/** The cap as the lane receives it (spec §6.1): the stall pass's wiring reads `capsMeasured` unarmed, and armed only
 *  when that reads full while the `cap-counts-working` row is Live, and asks `capRefusalOf` (a freed slot read as not
 *  admitted), so the lane never names a dispatch-module type. The armed read never changes `full` into `room`: it
 *  measures `freedSlot`, the armed reading's `freedSlotPending`, the counted known limit of spec §3.6 (an upper
 *  bound). `unmeasured`: the read threw. */
export type UnattendedCap =
  | { kind: 'full'; freedSlot: boolean } | { kind: 'room' } | { kind: 'unmeasured'; why: string };
/** A read that can fail, never folded into a value: the lane maps a throw to `unmeasured` with the read's own name. */
export type Measured<T> = { readonly kind: 'read'; readonly value: T } | { readonly kind: 'unmeasured'; readonly why: string };
/** The plan, work-map and hold half of the facts (spec §3.1 to §3.4, §3.7): what `readyStepsOf` reads, and what the card (R1)
 *  and the wake's facts (M2) gather through U0's `workMapFactsOf`. `plan` is the plan view and the work map the lane's reader
 *  built from it (`unmeasured` with a reason when either could not be read, or there is no plan store). `blockedTickets` are
 *  the tickets a live block names (U4-1: `coordinator_calls.ticketKey`, read by the lane through `unattended.ts#blockScopeOf`). `state` is the stored `programs.state`; `unknown` is doubt. */
export type TicketFacts = {
  program: string;
  pause: 'set' | 'clear' | 'unmeasured';  // the fleet's `$REG/coordinator-paused`
  state: ProgramState;
  plan: { kind: 'read'; view: PlanView; work: WorkMapView } | { kind: 'unmeasured'; why: string };
  blockedTickets: ReadonlySet<string>;
  /** Ticket key to `plan_tickets.id`, which the lane builds from the plan store's `planOf(slug)` (`epics[].tickets[].id` and
   *  `.key`): `PlanView` carries no numeric id, and the episode's key and the digest subject use it. */
  ticketIds: ReadonlyMap<string, number>;
};
/** One non-terminal run of the programme as the readiness reads it. `facts` is null for a `dispatched` or `working` worker run
 *  that has no judged input this pass (a skipped id, unreadable mail, the count-only pass): unmeasured. `inPlace` is
 *  `rundefs.ts#actsOnClaimant`: its facts come from the claimant's session input and read unmeasured away from its last two
 *  states. */
export type UnattendedRun = { runId: number; inPlace: boolean; facts: RunFacts | null };
/** Everything `readinessOf` reads. */
export type UnattendedFacts = TicketFacts & {
  runs: readonly UnattendedRun[];
  cap: UnattendedCap;
  blocks: Measured<boolean>;                 // a live block that names the programme and no run (§3.7)
  coordinator: StallSessionInput | null;     // the bound coordinator's judged input, the fill included; none: unmeasured
  renewing: boolean;                         // the generation machine reads a renewal in progress
};

// ── Figure 1, the ticket half ──────────────────────────────────────────────────────────────────────────────────────────

/** A ready step: a ticket the work map reads not-started, declared and unowned, which the current phase lists. `ticketId` is the
 *  ticket's numeric id (`plan_tickets.id`, looked up in `TicketFacts.ticketIds`): the episode's key and the digest subject use
 *  it; `ticketKey` is the ticket's key (the later `block` ticket column). `title` is coordinator-written text: untrusted. */
export type ReadyStep = {
  ticketId: number; ticketKey: string; title: string | null; source: TicketSource;
  epic: { key: string; title: string }; phase: { key: string; number: number };
};
type Counts = { skippedEmpty: number; unsequenced: number; unsequencedActiveEpic: number; failedRetry: number };

/** Spec §3 and §11.1 (revision 2): the one reader of "ready", the ticket half of Figure 1 (candidate, sequence,
 *  independence) under the programme-wide holds. It reads no moving run and no suspension. A plan with no current
 *  phase (no phases, or every phase finished or empty: the work map's current phase, read through `workMapFactsOf`,
 *  never "the plan has phases") answers `hasCurrentPhase: false` and no ready step: its candidates are `unsequenced`,
 *  and those in an active epic are also counted in `unsequencedActiveEpic`. A plan whose phases are all finished and
 *  that has no candidate left answers `hasCurrentPhase: false` with every count 0: it has no work, and nothing asks for
 *  a phase. `TicketFacts` is the plan, work-map and hold half of `UnattendedFacts`. `readinessOf` calls it; the card
 *  (R1) and the wake's facts (M2) call it; nothing else decides "ready".
 *  `notReady` maps each ticket that is not ready to the class Figure 1 gave it. `progress` names, for the ones whose
 *  own act did it (a run opened, a drop, a done, a carry out of the current phase, an epic dropped), the progress word
 *  that ends an open episode as progress rather than not-ready (Table 5). */
export type ReadyList =
  | { kind: 'unmeasured'; why: string }
  | { kind: 'held'; hold: ProgrammeHold }
  | { kind: 'read'; ready: readonly ReadyStep[]; notReady: ReadonlyMap<string, NotReadyClass>;
      progress: ReadonlyMap<string, ProgressWord>; counts: Counts; hasCurrentPhase: boolean };

/** The two reasons the work map gives a done-unverified ticket when the evidence could not be READ, as `workMap.ts` words them
 *  (`statusOf` and `doneEvidenceVerdict`): the phase's finish is then unknown, not unfinished (spec §3.9). */
const EVIDENCE_UNREAD_REASONS = ['the evidence was not read', 'the landing line could not be read'] as const;

/** The work map's own reading of an empty phase: no counted ticket of its own and nothing carried out (`workMap.ts`). */
function phaseIsEmpty(p: WorkPhaseView): boolean {
  const own = WORK_GROUPS.reduce((n, g) => (g === 'closed' ? n : n + p.counts[g]), 0);
  return own === 0 && p.carried === 0;
}

/** Table 3's definite holds, in its order: the fleet pause, the programme's stored state, the plan's end. */
function heldOf(f: TicketFacts): ProgrammeHold | null {
  if (f.pause === 'set') return PAUSED;
  if (f.state === 'paused') return PROGRAMME_PAUSED;
  if (f.state === 'done') return PROGRAMME_DONE;
  if (f.state === 'abandoned') return PROGRAMME_ABANDONED;
  if (f.plan.kind === 'read' && f.plan.work.end !== null) return PLAN_ENDED;
  return null;
}

/** Whether a block names a ticket (U4-1's `coordinator_calls.ticketKey`): such a block holds that ticket and nothing else
 *  (spec §3.7, D-9588). THE one reading of it: `blockScopeOf`, the coord-ball notice's input (`coordBallLane.ts`) and the
 *  admission wake (`admissionWake.ts#blockWokenWith`) each ask it (unattended work U5, step 0: review 6066's F-A). */
export const blockNamesTicket = (b: { readonly ticketKey?: string | null }): b is { readonly ticketKey: string } =>
  b.ticketKey !== null && b.ticketKey !== undefined;

/** What a set of live blocks holds (unattended work U4-1, spec §3.3), the decider's reading of which tickets they name:
 *  `programme` when some block names no ticket (it suspends every episode), `tickets` the keys the others name (each defers
 *  its own ticket and nothing else). The rows are typed by shape alone, so this file imports nothing of the call record. */
export function blockScopeOf(rows: readonly { readonly ticketKey?: string | null }[]): { programme: boolean; tickets: ReadonlySet<string> } {
  const tickets = new Set<string>();
  let programme = false;
  for (const r of rows) {
    if (blockNamesTicket(r)) tickets.add(r.ticketKey);
    else programme = true;
  }
  return { programme, tickets };
}

export function readyStepsOf(f: TicketFacts): ReadyList {
  const hold = heldOf(f);
  if (hold !== null) return { kind: 'held', hold };
  if (f.pause === 'unmeasured') return { kind: 'unmeasured', why: PAUSE_UNREAD };
  if (f.state === 'unknown') return { kind: 'unmeasured', why: STATE_UNKNOWN };
  if (f.plan.kind === 'unmeasured') return { kind: 'unmeasured', why: f.plan.why };
  const { view, work } = f.plan;

  // The current phase, as the work map reads it: the first live phase that is not finished and not empty. An empty one is
  // skipped and counted; a finished one (a carried-only phase included) is passed and not counted.
  let skippedEmpty = 0;
  let current: WorkPhaseView | null = null;
  for (const p of work.phases) {
    if (p.finish !== null) continue;
    if (phaseIsEmpty(p)) { skippedEmpty += 1; continue; }
    current = p;
    break;
  }
  const byKey = new Map<string, WorkItemView>(work.items.map((i) => [i.key, i]));
  if (work.items.some((i) => i.status === 'state-unknown')) return { kind: 'unmeasured', why: TICKET_STATE_UNKNOWN };
  if (current !== null && current.items.some((k) => {
    const i = byKey.get(k);
    return i !== undefined && i.status === 'done-unverified' && EVIDENCE_UNREAD_REASONS.some((r) => i.reason?.startsWith(r) === true);
  })) return { kind: 'unmeasured', why: EVIDENCE_UNREAD };

  const tickets = new Map<string, { epic: EpicView; ticket: TicketView }>();
  for (const epic of view.epics) for (const ticket of epic.tickets) tickets.set(ticket.key, { epic, ticket });
  const namedBy = (phaseKey: string, ticketKey: string): boolean =>
    (view.phases ?? []).some((p) => p.key === phaseKey && p.refs.some((r) => r.kind === 'ticket' && r.key === ticketKey));

  const ready: ReadyStep[] = [];
  const notReady = new Map<string, NotReadyClass>();
  const progress = new Map<string, ProgressWord>();
  const counts: Counts = { skippedEmpty, unsequenced: 0, unsequencedActiveEpic: 0, failedRetry: 0 };
  for (const item of work.items) {
    const entry = tickets.get(item.key);
    if (entry === undefined) continue;
    const { epic, ticket } = entry;
    const candidate = item.status === 'not-started' && ticket.kind !== 'follow-up' && !isAutoTicketKey(ticket.key)
      && !(ticket.state === 'started' && ticket.runId === null) && (epic.state === 'planned' || epic.state === 'active')
      && epic.key !== UPKEEP_EPIC_KEY && !isFleetTicketKey(ticket.key);
    let cls: NotReadyClass | null;
    if (!candidate) cls = NOT_CANDIDATE;
    else if (item.lastFailedRunId !== null) cls = FAILED_RETRY;
    else if (current === null) cls = UNSEQUENCED;
    else {
      const here = item.phases.find((p) => p.key === current.key);
      if (here === undefined) cls = item.phases.length > 0 ? SEQUENCED : UNSEQUENCED;
      else if (here.carriedTo !== null) cls = SEQUENCED;
      else if (ticket.source !== 'plan' && !namedBy(current.key, ticket.key)) cls = UNSEQUENCED;
      else if (f.blockedTickets.has(ticket.key)) cls = DEFERRED;
      else cls = null;
    }
    if (cls === null) {
      const ticketId = f.ticketIds.get(ticket.key);
      if (ticketId === undefined) return { kind: 'unmeasured', why: TICKET_ID_UNREAD };
      ready.push({
        ticketId, ticketKey: ticket.key, title: item.title, source: ticket.source, epic: { key: epic.key, title: epic.title },
        phase: { key: current!.key, number: current!.number },
      });
      continue;
    }
    notReady.set(ticket.key, cls);
    if (cls === FAILED_RETRY) counts.failedRetry += 1;
    if (cls === UNSEQUENCED) {
      counts.unsequenced += 1;
      if (current === null && epic.state === 'active') counts.unsequencedActiveEpic += 1;
    }
    const moved = progressOf(item, epic, current);
    if (moved !== null) progress.set(ticket.key, moved);
  }
  return { kind: 'read', ready, notReady, progress, counts, hasCurrentPhase: current !== null };
}

/** What the ticket's own act did, when it did one (Table 5's left column): the epic dropped, the ticket dropped or done, a run
 *  opened holding it, a carry out of the current phase. Null for a ticket that is simply not ready. */
function progressOf(item: WorkItemView, epic: EpicView, current: WorkPhaseView | null): ProgressWord | null {
  if (epic.state === 'dropped') return EPIC_DROPPED;
  if (item.status === 'dropped') return TICKET_DROPPED;
  if (item.status === 'done' || item.status === 'done-unverified') return TICKET_DONE;
  if (item.status !== 'not-started' && item.runId !== null) return RUN_OPENED;
  if (current !== null && item.phases.some((p) => p.key === current.key && p.carriedTo !== null)) return CARRIED_OUT;
  return null;
}

// ── standing ready, and the suspension words ─────────────────────────────────────────────────────────────────────────

/** Spec §3, review round 3's F1: the one predicate of which stored episodes still count as ready. It takes the
 *  step-side word only and answers true for null. A coordinator-side word (`busy`, `dialog`, `queued-mail`,
 *  `coordinator-unmeasured`, `limit`, `renewing`) never reaches it: it defers delivery and never changes a count. The soft
 *  wait (C2), the inbox count (R1), the wake (M2), R2 and the start's count (A1) call it or the count below; none of
 *  them reads `stepWord` itself (U1-8's source census pins that). */
export function standsReady(stepWord: StepSuspension | null): boolean {
  return stepWord === null;
}

/** The count every count-reader uses: the rows whose step-side word `standsReady`. Pure; the store reader
 *  (`unattendedStore.ts#stepWordsAt`) answers the stored words in force at a time and decides nothing. */
export function openUnsuspendedCountOf(rows: readonly { stepWord: StepSuspension | null }[]): number {
  return rows.filter((r) => standsReady(r.stepWord)).length;
}

/** The pass's words when several suspensions hold: per side, the first in that side's order (Table 5a), so no
 *  coordinator-side word masks a step-side one. `episodeSteps` calls it: the step word goes to the writer, and the
 *  coordinator word only defers this pass's rungs and is stored nowhere (review round 4's A6). */
export function suspensionsOf(held: readonly Suspension[]): { step: StepSuspension | null; coord: CoordSuspension | null } {
  return {
    step: STEP_SUSPENSIONS.find((w) => held.includes(w)) ?? null,
    coord: COORD_SUSPENSIONS.find((w) => held.includes(w)) ?? null,
  };
}

/** The coordinator-side words that hold this pass, in that side's order (Table 5a), read live and stored nowhere: no input or
 *  an unmeasured live word (`coordinator-unmeasured`), a live word that is not at rest under the keystroke reading
 *  (`busy`), the session holds `stallSessionHolds` gives (a pending dialog, the account limit, anything unmeasured), mail
 *  queued to the coordinator, and a renewal in progress. */
function coordinatorWordsOf(c: StallSessionInput | null, renewing: boolean, now: number): CoordSuspension[] {
  const held = new Set<CoordSuspension>();
  if (c === null) held.add(COORD_UNMEASURED);
  else {
    const live = stallSessionLive(c);
    if (live === null) held.add(COORD_UNMEASURED);
    else if (turnSays('keystroke', turnWordOf(live.word)) !== 'rest') held.add(BUSY);
    const hold = stallSessionHolds(c, now, true);
    if (hold !== null && hold.act === 'hold') held.add(hold.why === DIALOG ? DIALOG : hold.why === LIMIT ? LIMIT : COORD_UNMEASURED);
    if (c.deliveries.some((d) => d.toId === c.sessionId && d.state === 'queued')) held.add(QUEUED_MAIL);
  }
  if (renewing) held.add(RENEWING);
  return COORD_SUSPENSIONS.filter((w) => held.has(w));
}

// ── the programme's reading ────────────────────────────────────────────────────────────────────────────────────────────

/** The programme's reading this pass. `read` carries the ticket half (`ready`, `notReady`, `progress`, `counts`,
 *  `hasCurrentPhase`) and what the moving-run hold, the cap, the blocks and the coordinator add: `moving`, `longTurn` (some
 *  run's `RunFacts.longTurn`: a `working` view past the ceiling under a busy word, the counted false positive, a frozen turn
 *  included, so an upper bound), `parkedRuns` (the programme's working runs that read still: the failure shape, stored at an
 *  episode's open), `suspensions` (every one of the nine words that holds this pass, programme-wide: the per-episode block
 *  ceiling is applied by `episodeSteps`) and `capFreedSlot` (a full cap with a freed slot pending, for `capFullFreedSlot`). */
export type Readiness =
  | { kind: 'unmeasured'; why: string }
  | { kind: 'held'; hold: ProgrammeHold }
  | { kind: 'read'; program: string; moving: boolean; ready: readonly ReadyStep[]; notReady: ReadonlyMap<string, NotReadyClass>;
      progress: ReadonlyMap<string, ProgressWord>; counts: Counts; hasCurrentPhase: boolean; longTurn: boolean;
      parkedRuns: number; suspensions: readonly Suspension[]; capFreedSlot: boolean };

export function readinessOf(f: UnattendedFacts, now: number): Readiness {
  const list = readyStepsOf(f);
  if (list.kind !== 'read') return list;
  let moving = false;
  let longTurn = false;
  let parkedRuns = 0;
  for (const run of f.runs) {
    if (run.facts === null) return { kind: 'unmeasured', why: NO_JUDGED_INPUT };
    if (run.facts.state === 'planned') continue;
    const reading = movingOf(run.facts, now);
    if (reading === 'unmeasured') return { kind: 'unmeasured', why: run.inPlace ? IN_PLACE_RUN : unreadFactOf(run.facts) };
    if (reading === 'moving') moving = true;
    else if (run.facts.state === 'working') parkedRuns += 1;
    if (run.facts.longTurn) longTurn = true;
  }
  if (f.cap.kind === 'unmeasured') return { kind: 'unmeasured', why: f.cap.why };
  if (f.blocks.kind === 'unmeasured') return { kind: 'unmeasured', why: f.blocks.why };
  const held: Suspension[] = [];
  if (moving) held.push(MOVING);
  if (f.cap.kind === 'full') held.push(CAP_FULL);
  if (f.blocks.value) held.push(BLOCK);
  held.push(...coordinatorWordsOf(f.coordinator, f.renewing, now));
  return {
    kind: 'read', program: f.program, moving, ready: list.ready, notReady: list.notReady, progress: list.progress, counts: list.counts,
    hasCurrentPhase: list.hasCurrentPhase, longTurn, parkedRuns, suspensions: held,
    capFreedSlot: f.cap.kind === 'full' && f.cap.freedSlot,
  };
}

// ── the episode ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Spec Table 9's key: also the key of every rung (§6.5). `ticketId` is the ticket's numeric id (see `ReadyStep`). */
export type EpisodeKey = { readonly program: string; readonly ticketId: number; readonly startedAt: number };
/** What the store's context at r1 holds: the due rung's own reading, then whether a carry followed (the after-r1 write). */
export type UnattendedContext = { runsInReviewOrMerging: number; openItems: number; asks: number };
/** One row of `coord_unattended_episodes` (spec Table 9), as `openUnattendedOf` answers it. */
export type EpisodeRow = {
  program: string; ticketId: number; ticketKey: string; source: string; coordinator: string; startedAt: number;
  endedAt: number | null; endedBy: UnattendedEnd | null;
  r1At: number | null; r2At: number | null; r3At: number | null; viaCeiling: boolean; r1Mail: string | null;
  delivery: 'shadow' | 'live' | null; parkedRuns: number;
  contextAtR1: (UnattendedContext & { carryAfter: boolean | null }) | null;
  suspendedMs: number; blockSuspendedMs: number; stepWord: StepSuspension | null; lastBlockedAt: number | null; rungsInLongTurn: number;
};
/** What a pass decides for one episode, for the lane to hand the store. `open`: a new episode (the store's `openUnattended`).
 *  `end`: its end word (`endUnattended`). `keep`: an open episode that continues, with its step-side word this pass, the time
 *  to add to `suspendedMs` and `blockSuspendedMs` (since the programme's previous stamp, when it reads suspended), and
 *  `lastBlockedAt` (`now` while a blocking suspension still suspends it, else null: write nothing). `suspensions` is this
 *  episode's own reading, both sides, which the lane hands the rung (`RungFacts.suspensions`). */
export type EpisodeStep =
  | { readonly kind: 'open'; readonly program: string; readonly ticketId: number; readonly ticketKey: string; readonly source: TicketSource;
      readonly coordinator: string; readonly startedAt: number; readonly parkedRuns: number; readonly stepWord: StepSuspension | null }
  | { readonly kind: 'end'; readonly key: EpisodeKey; readonly endedBy: UnattendedEnd }
  | { readonly kind: 'keep'; readonly key: EpisodeKey; readonly stepWord: StepSuspension | null;
      readonly suspensions: { readonly step: StepSuspension | null; readonly coord: CoordSuspension | null };
      readonly suspendedAddMs: number; readonly blockSuspendedAddMs: number; readonly lastBlockedAt: number | null };

const keyOf = (e: EpisodeRow): EpisodeKey => ({ program: e.program, ticketId: e.ticketId, startedAt: e.startedAt });

/** Opens, suspends and ends episodes: §4.1's ends (progress, a hold, a changed coordinator, not-ready on a `read`
 *  reading, a gap past 24 hours), never on `unmeasured`; opens none while `moving`. A step it suspends with a blocking
 *  suspension carries `lastBlockedAt: now` for the writer, per episode and only while the block still suspends that
 *  episode: one past its 24-hour block ceiling carries none, so its rung comes 10 minutes after its last stamp. The gap is
 *  the one end taken whatever the reading says, since it is a fact of the stamp and not of the plan: after days unobserved a
 *  step must not resume its old age. The state is read before the coordinator (Table 3), and a changed coordinator ends an
 *  episode on a `read` reading only. */
export function episodeSteps(open: readonly EpisodeRow[], r: Readiness, coordinator: string | null,
  lastJudgedAt: number | null, now: number): readonly EpisodeStep[] {
  const out: EpisodeStep[] = [];
  let live = open;
  if (lastJudgedAt !== null && now - lastJudgedAt > UNATTENDED_GAP_END_MS) {
    for (const e of open) out.push({ kind: 'end', key: keyOf(e), endedBy: GAP });
    live = [];
  }
  if (r.kind === 'unmeasured') return out;
  if (r.kind === 'held') {
    for (const e of live) out.push({ kind: 'end', key: keyOf(e), endedBy: endWordOf('held', r.hold) });
    return out;
  }
  const standing: EpisodeRow[] = [];
  for (const e of live) {
    if (coordinator !== e.coordinator) {
      out.push({ kind: 'end', key: keyOf(e), endedBy: COORDINATOR_CHANGED });
    } else if (r.ready.some((s) => s.ticketKey === e.ticketKey)) {
      standing.push(e);
    } else {
      const moved = r.progress.get(e.ticketKey);
      out.push({
        kind: 'end', key: keyOf(e),
        endedBy: moved !== undefined ? endWordOf('progress', moved) : endWordOf(NOT_READY, r.notReady.get(e.ticketKey) ?? NOT_CANDIDATE),
      });
    }
  }
  for (const e of standing) {
    // The block's ceiling is per episode: past it the block no longer suspends this one.
    const held = e.blockSuspendedMs >= UNATTENDED_BLOCK_CEILING_MS ? r.suspensions.filter((w) => w !== BLOCK) : r.suspensions;
    const sides = suspensionsOf(held);
    const added = held.length > 0 && lastJudgedAt !== null ? Math.max(0, now - lastJudgedAt) : 0;
    out.push({
      kind: 'keep', key: keyOf(e), stepWord: sides.step, suspensions: sides,
      suspendedAddMs: added, blockSuspendedAddMs: held.includes(BLOCK) ? added : 0,
      lastBlockedAt: held.some((w) => SUSPENSIONS[w].kind === 'blocking') ? now : null,
    });
  }
  if (!r.moving && coordinator !== null) {
    const stepWord = suspensionsOf(r.suspensions).step;
    for (const s of r.ready) {
      if (standing.some((e) => e.ticketKey === s.ticketKey)) continue;
      out.push({
        kind: 'open', program: r.program, ticketId: s.ticketId, ticketKey: s.ticketKey, source: s.source, coordinator, startedAt: now,
        parkedRuns: r.parkedRuns, stepWord,
      });
    }
  }
  return out;
}

// ── the rungs ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a pass decides for one episode's rung (Table 8). `hold`'s `why` is the suspension word that held it, the stall
 *  verdict's own hold word, the mail hold's switch word, or one of this lane's four: `grace` (a blocking suspension cleared
 *  less than 10 minutes ago), `clearance` (a watch notice to the coordinator inside 30 minutes), `owed` (the operator owes the
 *  programme an answer, r3 only) and `gapPass` (the first judged pass after a gap). `notify` to the coordinator is r1 or r2;
 *  r3 goes to the operator and carries the push gate. `viaCeiling` is the episode's own: its block time reached the ceiling. */
export type UnattendedVerdict =
  | { act: 'none' }
  | { act: 'hold'; why: Suspension | StallHold | 'grace' | 'clearance' | 'owed' | 'gapPass' }
  | { act: 'notify'; rung: 1 | 2; to: 'coordinator'; viaCeiling: boolean }
  | { act: 'notify'; rung: 3; to: 'operator'; viaCeiling: boolean; push: boolean };

/** What a rung reads beyond the episode row. `mailDisabled` (the `mail-disabled` marker stands) and `live` (the
 *  `unattended-step` Shadow lanes row is Live) feed `unattendedMailHold`; the lane reads both once a pass. */
export type RungFacts = {
  coordinator: StallSessionInput | null;
  suspensions: { step: StepSuspension | null; coord: CoordSuspension | null };
  lastBlockedAt: number | null;
  watchNoticeAt: number | null;
  gapPass: boolean;
  operatorOwes: boolean;
  escalate: boolean;
  mailDisabled: boolean;
  live: boolean;
};

const hold = (why: Extract<UnattendedVerdict, { act: 'hold' }>['why']): UnattendedVerdict => ({ act: 'hold', why });

/** The next rung this episode owes and when it falls due, or null when all three are done (Table 8). */
function nextRungOf(e: EpisodeRow): { rung: 1 | 2 | 3; dueAt: number } | null {
  if (e.r3At !== null) return null;
  if (e.r2At !== null) return { rung: 3, dueAt: e.r2At + UNATTENDED_RUNG_AFTER_MS.r3 };
  if (e.r1At !== null) return { rung: 2, dueAt: e.r1At + UNATTENDED_RUNG_AFTER_MS.r2 };
  return { rung: 1, dueAt: e.startedAt + UNATTENDED_RUNG_AFTER_MS.r1 };
}

/** Table 8 and Table 5a: whether the episode's next rung is due, and, when it is, whether anything holds it. The coordinator
 *  half reads as `coordBall.ts` reads a coordinator: `stallSessionHolds` (with the dialog held) and the keystroke reading of
 *  the live word, plus the mail queued to it. The answer is wrapped in `unattendedMailHold`, never `stallMailDisabledHold`.
 *  The blocking grace counts from `s.lastBlockedAt`: no rung while `now - lastBlockedAt < 10 minutes`. */
export function unattendedRung(e: EpisodeRow, s: RungFacts, now: number): UnattendedVerdict {
  const next = nextRungOf(e);
  if (next === null || now < next.dueAt) return { act: 'none' };
  const viaCeiling = e.blockSuspendedMs >= UNATTENDED_BLOCK_CEILING_MS;
  const verdict = ((): UnattendedVerdict => {
    if (s.gapPass) return hold('gapPass');
    const word = s.suspensions.step ?? s.suspensions.coord;
    if (word !== null) return hold(word);
    if (s.lastBlockedAt !== null && now - s.lastBlockedAt < UNATTENDED_GRACE_MS) return hold('grace');
    if (next.rung === 3) {
      return s.operatorOwes ? hold('owed') : { act: 'notify', rung: 3, to: 'operator', viaCeiling, push: s.escalate };
    }
    const c = s.coordinator;
    if (c === null) return hold(COORD_UNMEASURED);
    const held = stallSessionHolds(c, now, true);
    if (held !== null && held.act === 'hold') return hold(held.why);
    const live = stallSessionLive(c);
    if (live === null || turnSays('keystroke', turnWordOf(live.word)) !== 'rest') return hold(BUSY);
    if (c.deliveries.some((d) => d.toId === c.sessionId && d.state === 'queued')) return hold(QUEUED_MAIL);
    const noticeAt = s.watchNoticeAt;
    if (noticeAt !== null && now - noticeAt < UNATTENDED_NOTICE_CLEARANCE_MS) return hold('clearance');
    return { act: 'notify', rung: next.rung, to: 'coordinator', viaCeiling };
  })();
  return unattendedMailHold(verdict, s.mailDisabled, s.live);
}

/** Spec §6.3: while the `mail-disabled` marker stands and the row is Live, a rung to the coordinator is held under the
 *  marker's own word (`MAIL_DISABLED_MARKER`); r3 goes to the operator and a Shadow row records, so both pass. */
export function unattendedMailHold(v: UnattendedVerdict, mailDisabled: boolean, live: boolean): UnattendedVerdict {
  if (v.act === 'notify' && v.to === 'coordinator' && mailDisabled && live) return { act: 'hold', why: MAIL_DISABLED_MARKER };
  return v;
}

// ── the digest ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** One episode's due rung, with its per-programme readings (C19): `viaCeiling` from its own verdict, `longTurn` from its own
 *  programme's reading, `contextAtR1` (at r1 only). All three travel per key, never one per digest (spec §6.4). `detail`
 *  is what the body's builder names the step by (the lane fills it from the ready step; absent, the body names the key). */
export type DueRung = {
  key: EpisodeKey;
  coordinator: string;
  rung: 1 | 2 | 3;
  viaCeiling: boolean;
  longTurn: boolean;
  contextAtR1: UnattendedContext | null;
  detail?: { ticketKey: string; title: string | null; phase: { key: string; number: number } | null; parkedRuns: number };
};
/** One mail to one coordinator (§6.2): `key` is its subject (`UNATTENDED_MAIL_PREFIX` then program, ticket, start and rung of
 *  the oldest named episode), `programmes` the programmes by their oldest episode with that one named and the count of the
 *  others, and `due` every covered episode, each whole, which the lane marks once the mail is queued. */
export type DigestMail = {
  coordinator: string;
  key: string;
  programmes: readonly { program: string; named: DueRung; others: number }[];
  due: readonly DueRung[];
};

/** §6.2: one digest per coordinator per pass, over the rungs to the coordinator (r1 and r2; r3 goes to the operator). */
export function unattendedDigest(due: readonly DueRung[]): readonly DigestMail[] {
  const byCoordinator = new Map<string, DueRung[]>();
  for (const d of due) {
    if (d.rung === 3) continue;
    byCoordinator.set(d.coordinator, [...(byCoordinator.get(d.coordinator) ?? []), d]);
  }
  const older = (a: DueRung, b: DueRung): number =>
    a.key.startedAt - b.key.startedAt || a.key.ticketId - b.key.ticketId;
  const out: DigestMail[] = [];
  for (const coordinator of [...byCoordinator.keys()].sort()) {
    const byProgramme = new Map<string, DueRung[]>();
    for (const d of byCoordinator.get(coordinator)!) byProgramme.set(d.key.program, [...(byProgramme.get(d.key.program) ?? []), d]);
    const groups = [...byProgramme.entries()]
      .map(([program, rungs]) => ({ program, rungs: [...rungs].sort(older) }))
      .sort((a, b) => older(a.rungs[0]!, b.rungs[0]!) || (a.program < b.program ? -1 : a.program > b.program ? 1 : 0));
    const first = groups[0]!.rungs[0]!;
    out.push({
      coordinator,
      key: `${UNATTENDED_MAIL_PREFIX}${first.key.program}:${first.key.ticketId}:${first.key.startedAt}:r${first.rung}`,
      programmes: groups.map((g) => ({ program: g.program, named: g.rungs[0]!, others: g.rungs.length - 1 })),
      due: groups.flatMap((g) => g.rungs),
    });
  }
  return out;
}

const minuteOf = (at: number): string => `${new Date(at).toISOString().slice(0, 16)}Z`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The Live digest's body (spec §6.3): per programme, its named episode's ticket, phase, start and parked runs, with the count of
 *  the others; then the answers of §5.2 step 3, and no ask for a reply. The ticket titles are coordinator-written text, so they
 *  ride only inside the fenced untrusted block, after the prose (A6 R6). */
export function unattendedDigestBody(d: DigestMail): string {
  const line = (p: DigestMail['programmes'][number]): string => {
    const det = p.named.detail;
    const phase = det?.phase === null || det?.phase === undefined ? 'in no phase' : `phase ${det.phase.key}`;
    const more = p.others > 0 ? `, and ${plural(p.others, 'more due step')} in this programme` : '';
    return `- ${p.program}: ${det?.ticketKey ?? `ticket ${p.named.key.ticketId}`} (${phase}), ready with nothing moving it since `
      + `${minuteOf(p.named.key.startedAt)}, notice ${p.named.rung} of 2 to you; ${plural(det?.parkedRuns ?? 0, 'parked run')}${more}.`;
  };
  const titles = d.due.flatMap((r) => (r.detail?.title === null || r.detail?.title === undefined ? [] : [`${r.detail.ticketKey}: ${r.detail.title}`]));
  return [
    `A ready step has waited with nothing moving it. ${d.programmes.length === 1 ? 'The programme' : 'The programmes, oldest first'}:`,
    '',
    ...d.programmes.map(line),
    '',
    'For each ready step, do exactly one: advance it (open its run with its ticket and dispatch it, under the cap and every gate), '
      + 'sequence it (carry it to a later phase, or record a block that names the ticket with its wake), or hand it over (raise an '
      + 'item that names the step). The turn-close reference (references/turn-close.md) says how. Answer by acting: this mail asks '
      + 'for no reply.',
    ...(titles.length === 0 ? [] : ['', 'The tickets\' titles, as the plan holds them:', '',
      untrustedBlock(titles.join('\n'), UNTRUSTED_CAP_BYTES, 'in the plan', CARD_TEXT_PREFACE)]),
  ].join('\n');
}

// ── the resumption measure (spec §13, plan A1-1): three pure rules ─────────────────────────────────────────────────────────

const [NO_CURRENT_PHASE, NO_RECENT_PASS, COMPACTION_UNREAD_WORD, START_DISABLED, START_UNREAD] = UNMEASURED_START_REASONS;
const [COUNTED, MOVED, TURN_NOT_READY, NO_TURN_AT, TURN_INVERTED, PROVIDER_FAILURE, NO_SCOPE, SCOPE_UNREAD, NO_HISTORY] = TURN_END_VERDICTS;
const [V_UNMEASURED, V_ZERO_COUNT, V_RESUMED, V_NO_MOVE, V_CENSORED, V_OPEN] = RESUMPTION_VERDICTS;
/** The programme row's `lastReading` of a pass that read the programme unmeasured (`unattendedStore.ts#UnattendedReading`). */
const UNMEASURED_READING = 'unmeasured';

/** R1's censor: a start with no next start and no move this long after it is reported censored with its age, never as a pass
 *  and never as resumed (spec §13). Its own constant: it is not `UNATTENDED_GAP_END_MS`, which ends an episode. */
export const RESUMPTION_CENSOR_MS = 24 * 60 * 60_000;

/** The programme row's three facts the start's word reads (`unattendedStore.ts#UnattendedProgrammeRow`, by shape: L1 imports no store). */
export interface ProgrammeReadingFacts {
  readonly lastReading: string | null; readonly lastUnmeasuredWhy: string | null; readonly lastJudgedAt: number | null;
}
/** The word a start carries when it cannot be measured, from the programme's stored row, or null (measured). The programme row's
 *  own word when its last reading was unmeasured (§3.9: `in-place-run`, `no-judged-input`, `no-plan-store`, a failed read's name,
 *  each reaching the row by word and never as a count of 0), `no-current-phase` for that reading, and `no-recent-pass` when there
 *  is no row, no judged time, or the programme was not judged within `gapMs` (the stall pass's `STALL_CLOCK_GAP_MS`, handed over
 *  as an argument: this file holds no clock constant of the stall pass). An unmeasured reading with no stored word falls through
 *  to the staleness test, which is the only other thing the row can say. */
export function resumptionUnmeasured(row: ProgrammeReadingFacts | null, gapMs: number, now: number): string | null {
  if (row === null) return NO_RECENT_PASS;
  if (row.lastReading === UNMEASURED_READING && row.lastUnmeasuredWhy !== null) return row.lastUnmeasuredWhy;
  if (row.lastReading === NO_CURRENT_PHASE) return NO_CURRENT_PHASE;
  if (isGapPass(row.lastJudgedAt, now, gapMs)) return NO_RECENT_PASS;
  return null;
}

/** THE predicate of "this pass follows a span the lane did not observe": the programme was never judged (`last` null), or its
 *  previous judgement is more than `gapMs` (the stall pass's `STALL_CLOCK_GAP_MS`, handed over) before this pass. The lane's rung
 *  hold (`RungFacts.gapPass`), the start's word (`resumptionUnmeasured`) and the gap row (`gapRowOf`) all read it. */
export const isGapPass = (last: number | null, now: number, gapMs: number): boolean => last === null || now - last > gapMs;
/** The gap row a judged pass writes for a bound programme (final review I1 and I4): the span from the programme's previous
 *  judgement `last` to this pass; null where there is no previous judgement (first sight is not a gap) or the pass follows none.
 *  Its word (review 6326 F1, spec §13's last bullet): `stall-watch-disabled` when the generations pass saw the watch disabled
 *  inside the span (`watchDisabledAt` after `last`, the programme row's newest such time), else `no-recent-pass` (the server down,
 *  a judge that threw). The turn rule (`turnEndCounts`) judges no turn that overlaps one. */
export function gapRowOf(last: number | null, now: number, gapMs: number, watchDisabledAt: number | null): { readonly at: number; readonly untilAt: number; readonly unmeasuredWhy: string } | null {
  if (last === null || !isGapPass(last, now, gapMs)) return null;
  return { at: last, untilAt: now, unmeasuredWhy: watchDisabledAt !== null && watchDisabledAt > last ? START_DISABLED : NO_RECENT_PASS };
}
/** Does a start row settle at this pass (final review I2)? Its span is over (`untilAt` at or before the pass) and the fill found
 *  no move in it. A move is stamped with the server's time when written, so nothing that happens later can add one before
 *  `untilAt`, and a bound only ever moves earlier: the answer is final. A row still open, or one that found its move, never settles. */
export const settlesRow = (untilAt: number | null, moved: boolean, now: number): boolean => !moved && untilAt !== null && untilAt <= now;

/** The word a start's row takes when the journal that could hide a bounding end was read unmeasured (an unreadable file, or a line
 *  whose time cannot be read): `compaction-unread`, taken from L0's list, handed to the generations pass to write by the row's
 *  compare-and-set. */
export const COMPACTION_UNREAD = COMPACTION_UNREAD_WORD;
/** Is a session's compaction journal one that may hide an end bounding an open start? Its read is `unreadable`, or it read `lines`
 *  with MORE lines skipped than the previous pass saw (`compactions.ts#readCompactionsMeasured` counts a line whose time or shape it
 *  cannot read in `skipped`, never as an end; the journal never rotates, so a count that merely stands is old news and blinds nothing).
 *  `previousSkipped` is the count the watcher's memo holds for the session; absent (the first sight, or no memo) is never blind:
 *  a line skipped while the server was down is not seen, a known limit. By shape: this file imports nothing from the continuity
 *  context. The conservative side: a word on a row only keeps it out of R1's sample. */
export const compactionJournalUnread = (read: { readonly kind: string; readonly skipped?: number }, previousSkipped: number | undefined): boolean =>
  read.kind === 'unreadable' || (read.kind === 'lines' && previousSkipped !== undefined && (read.skipped ?? 0) > previousSkipped);

/** What the stall watch's gate says to the generations pass (spec §13, review rounds 3 and 4; `watch.ts#sweepGenerations` binds it
 *  from the one stall settings resolver): `disabled`, `enabled`, `unread` (no registry listing this pass), or absent (a caller that
 *  binds none), which reads as unread, never as enabled. */
export type StartGate = 'disabled' | 'enabled' | 'unread' | undefined;
/** The two facts a start's row reads once the gate is open: the programme's own unmeasured word (`resumptionUnmeasured`), and the
 *  scope M2 stored for this start (null: none stands). */
export interface StartRowFacts { readonly programmeWord: string | null; readonly scope: { readonly readyRead: string | null } | null }
/** What a coordinator's start writes for one bound programme (ruling P4, review rounds 3 and 4): `counted` says whether the row takes
 *  a count, and `word` is its unmeasured word or null. A gate that is not open writes a BOUND-ONLY row (no count, the gate's word:
 *  `stall-watch-disabled`, or `stall-watch-unread` for an unread or absent gate), so a row recorded later still finds its bound and
 *  no count is taken from episode rows the lane stopped keeping; `facts` is not asked then. With the gate open the word is the FIRST
 *  of: the programme's word, `no-scope` when no scope is stored, `scope-unread` when the stored scope's ready half read unmeasured. */
export function startRowOf(gate: StartGate, facts: () => StartRowFacts): { readonly counted: boolean; readonly word: string | null } {
  if (gate === 'disabled') return { counted: false, word: START_DISABLED };
  if (gate !== 'enabled') return { counted: false, word: START_UNREAD };
  const f = facts();
  if (f.programmeWord !== null) return { counted: true, word: f.programmeWord };
  if (f.scope === null) return { counted: true, word: NO_SCOPE };
  return { counted: true, word: f.scope.readyRead === null ? null : SCOPE_UNREAD };
}

/** The shape `moveScope.ts#startKeyOf` answers; every key here comes from it, none is built by hand. */
export interface StartKey { readonly startKind: StartKind; readonly at: number }

/** One turn end as the lane read it off the coordinator's marker (spec §13's R2; ruling P2). `key` is `startKeyOf({ by: 'turn',
 *  turnAt })`'s answer, or null when the line has no `turnAt` (an older hook's); `stopAt` is the ending line's; `providerFailure`
 *  is true for a `failed` line whose error is a provider token (`stopFailure.ts#isProviderFailure`); `programmeWord` is the
 *  programme's unmeasured word (`resumptionUnmeasured`), or null. */
export interface TurnEndFacts {
  readonly session: string; readonly program: string; readonly key: StartKey | null; readonly stopAt: number;
  readonly providerFailure: boolean; readonly programmeWord: string | null;
}
/** The six readers `turnEndCounts` asks, injected by the lane and typed by shape, so this file imports no store. */
export interface TurnEndReaders {
  /** The word of the earliest gap row of the programme (a span the lane did not observe, `gapRowOf`) that overlaps the turn
   *  `[from, to]`, or null when none does. Strictly: a gap that ends at the turn's start, or begins at its stop, left the turn
   *  observed. */
  gapWordOver(program: string, from: number, to: number): string | null;
  /** The oldest time the programme's step-side history holds (`unattendedStore.ts#stepHistoryBeganAt`), or null when it holds none. */
  stepHistoryBeganAt(program: string): number | null;
  stepWordsAt(programs: readonly string[], at: number): readonly { readonly program: string; readonly ticketId: number; readonly stepWord: StepSuspension | null }[];
  firstMoveSince(q: { session: string; program: string; from: number; until: number | null; scope: MoveScope }): { readonly at: number } | null;
  startScopeOf(session: string, program: string, startKind: StartKind, at: number): { readonly scope: MoveScope; readonly readyRead: string | null } | null;
  turnScopeFallbackOf(session: string, program: string, at: number): StartKey | null;
}

/** R2's rule (spec §13, ruling P2): one word for one turn end, a `TURN_END_VERDICTS` word or, when the caller hands one, the
 *  programme's own unmeasured word, returned as it stands. Counted when a step of the turn's scope stood ready at the turn's
 *  start (`openUnsuspendedCountOf` over `stepWordsAt([program], turnAt)` restricted to the scope's tickets), the scope's ready half
 *  was read, no gap row of the programme overlaps `[turnAt, stopAt]` (else that gap's word: the lane did not observe that span),
 *  the programme's step-side history began at or before the turn's start (else `no-history`), the programme read no unmeasured word, and `firstMoveSince({ from: turnAt, until: stopAt, scope })` found no move.
 *  The scope is the turn's own row, or, only when none stands (no pass read the `working` line), the fallback's: the newest `turn`
 *  or mint row STRICTLY before the `turnAt`, so the turn's own row is never the fallback and a renewal's scope beats the turn
 *  before it. A compaction row is never the fallback (the spec's choice: a compaction opens no turn, and its scope is the
 *  start-side half of R1, so a turn after a manual compaction is judged on the older scope, an approximation named in §13). R2 is
 *  an estimate on an approximate scope: turns are lost, never invented. */
export function turnEndCounts(turn: TurnEndFacts, readers: TurnEndReaders): string {
  const key = turn.key;
  if (key === null) return NO_TURN_AT;
  if (key.at > turn.stopAt) return TURN_INVERTED;
  if (turn.providerFailure) return PROVIDER_FAILURE;
  let stored = readers.startScopeOf(turn.session, turn.program, key.startKind, key.at);
  if (stored === null) {
    const fallback = readers.turnScopeFallbackOf(turn.session, turn.program, key.at);
    stored = fallback === null ? null : readers.startScopeOf(turn.session, turn.program, fallback.startKind, fallback.at);
  }
  if (stored === null) return NO_SCOPE;
  if (stored.readyRead !== null) return SCOPE_UNREAD;
  // A turn that overlaps a span the lane did not observe (the stall watch off, the server down, a judge that threw) cannot be told
  // from the stale step history that span left: the gap's own word (`stall-watch-disabled` or `no-recent-pass`). The overlap test
  // also covers a turn that began inside the span and ends after it, so a turn's scope row needs no gap word of its own
  // (`turnStartsOf` is unchanged).
  const gapWord = readers.gapWordOver(turn.program, key.at, turn.stopAt);
  if (gapWord !== null) return gapWord;
  // The step-side history (`stepWordsAt`) exists only from the time the lane began recording it: a turn that began before it
  // cannot be told ready from never-recorded, so it is unmeasured. A ticket missing from the answer alone keeps its meaning
  // (not ready: its episode ended, or none was opened yet), and a history that begins exactly at the turn's start is judged.
  const began = readers.stepHistoryBeganAt(turn.program);
  if (began === null || began > key.at) return NO_HISTORY;
  if (turn.programmeWord !== null) return turn.programmeWord;
  const tickets = new Set(stored.scope.tickets);
  const ready = openUnsuspendedCountOf(readers.stepWordsAt([turn.program], key.at).filter((r) => tickets.has(r.ticketId)));
  if (ready < 1) return TURN_NOT_READY;
  return readers.firstMoveSince({ session: turn.session, program: turn.program, from: key.at, until: turn.stopAt, scope: stored.scope }) === null ? COUNTED : MOVED;
}

/** What one raw line of a coordinator's marker is to the resumption measure: the start of a turn, the end of one, or neither. */
export type TurnLine =
  | { readonly kind: 'start'; readonly turnAt: number }
  | { readonly kind: 'end'; readonly turnAt: number | null; readonly stopAt: number; readonly providerFailure: boolean }
  | { readonly kind: 'none' };
/** The marker facts `turnLineOf` reads (`stall.ts#TurnMark`, by shape). */
export interface TurnLineFacts { readonly state: TurnMarkState; readonly turnAt: number | null; readonly stopAt: number | null; readonly err: string | null }
/** The one decision of which line is a turn's start and which its end (R2, ruling P2), asked by the lane for every raw marker it
 *  reads. The line's STATE decides, never its `stopAt` alone: a `working` line with a `turnAt` is a start (whatever stopAt it
 *  carries: a restart over a turn or a skewed clock), a `done` or `failed` line with a `stopAt` is an end (its `turnAt` may be
 *  null, an older hook's, which `turnEndCounts` answers `no-turn-at`), and every other line is none. An end is a provider failure
 *  when it is a `failed` line whose error is a provider's token (`stopFailure.ts#isProviderFailure`); a `done` line never is. */
export function turnLineOf(mark: TurnLineFacts): TurnLine {
  if (mark.state === 'working') return mark.turnAt === null ? { kind: 'none' } : { kind: 'start', turnAt: mark.turnAt };
  if (mark.stopAt === null) return { kind: 'none' };
  return { kind: 'end', turnAt: mark.turnAt, stopAt: mark.stopAt, providerFailure: mark.state === 'failed' && isProviderFailure(mark.err) };
}

/** The facts of an open start row that `takesLaterWord` reads (`unattendedStore.ts#ResumptionRow`, by shape). */
export interface LaterWordFacts { readonly program: string; readonly readyCount: number | null; readonly firstMoveAt: number | null; readonly unmeasuredWhy: string | null }
/** Does a coordinator's open start row of `program` take the programme's later unmeasured word? Only a row still looking for its
 *  first move: no first move, no word, and a count of 1 or more (the rows `unattendedStore.ts#resumptionsToFill` fills), because a
 *  count of 0 was measured at the start (it reads `zero-count`, outside the sample, and a later word would hide that report) and a
 *  bound-only row (no count) carries its word already. */
export function takesLaterWord(row: LaterWordFacts, program: string): boolean {
  return row.program === program && row.firstMoveAt === null && row.unmeasuredWhy === null && row.readyCount !== null && row.readyCount >= 1;
}

/** What a `turnEndCounts` word writes as a turn-end row (`unattendedStore.ts#noteTurnEnd`), or null for a word that writes none:
 *  a line with no `turnAt` and a line whose `turnAt` is after its `stopAt` have no turn to key a row on. `counted` is true for
 *  `counted` alone; `unmeasuredWhy` is the word where the turn could not be judged (no scope, an unread scope, a provider failure,
 *  the programme's word), null for `moved` and `not-ready`, which are judgements. */
export function turnEndRowOf(word: string): { readonly counted: boolean; readonly unmeasuredWhy: string | null } | null {
  if (word === NO_TURN_AT || word === TURN_INVERTED) return null;
  if (word === COUNTED) return { counted: true, unmeasuredWhy: null };
  if (word === MOVED || word === TURN_NOT_READY) return { counted: false, unmeasuredWhy: null };
  return { counted: false, unmeasuredWhy: word };
}

/** A start row's reading (spec §13's R1, ruling P6). */
export type ResumptionVerdict =
  | { readonly kind: typeof V_UNMEASURED; readonly why: string }
  | { readonly kind: typeof V_ZERO_COUNT }
  | { readonly kind: typeof V_RESUMED; readonly afterMs: number }
  | { readonly kind: typeof V_NO_MOVE }
  | { readonly kind: typeof V_CENSORED; readonly ageMs: number }
  | { readonly kind: typeof V_OPEN };

/** The facts of a start row the reading needs (`unattendedStore.ts#ResumptionRow`, by shape). */
export interface ResumptionFacts {
  readonly at: number; readonly untilAt: number | null; readonly readyCount: number | null;
  readonly firstMoveAt: number | null; readonly unmeasuredWhy: string | null;
}
/** The one reading of a start row: `unmeasured` with the row's word first; `zero-count` for a count of 0; `resumed` with the time
 *  to the first move; `no-move-before-next-start` when the next start is known and no move came (a failure, counted, never
 *  dropped); `censored` with its age at `RESUMPTION_CENSOR_MS` with no next start and no move; else `open`. A bound-only row
 *  (no count) always carries a word: `unattendedStore.ts#openResumption` refuses a row with neither, so only a row written outside
 *  the one writer (a corrupt file) reaches the throw below, and the reader's caller counts it. */
export function resumptionVerdictOf(row: ResumptionFacts, now: number): ResumptionVerdict {
  if (row.unmeasuredWhy !== null) return { kind: V_UNMEASURED, why: row.unmeasuredWhy };
  if (row.readyCount === null) throw new Error(`coord_unattended_resumption: a start row at ${row.at} has no count and no word`);
  if (row.readyCount === 0) return { kind: V_ZERO_COUNT };
  if (row.firstMoveAt !== null) return { kind: V_RESUMED, afterMs: row.firstMoveAt - row.at };
  if (row.untilAt !== null) return { kind: V_NO_MOVE };
  return now - row.at >= RESUMPTION_CENSOR_MS ? { kind: V_CENSORED, ageMs: now - row.at } : { kind: V_OPEN };
}
