// The unattended-step lane (coordinator unattended work design 2026-12-12 §6.1 to §6.6; plan
// `2026-12-12-coordinator-unattended-work.md` Task U1-7). Ring L4, context C5 (Coordination): it reads the facts through their
// owners, hands them to the pure decider (`unattended.ts`) and writes what the decider decides, through the store's one writer
// (`unattendedStore.ts`) and the notice funnel. While the `stall-unattended` row reads Shadow every rung records `delivery: shadow`
// and its one outward act is a record-only feed line. Live (U5-2, spec §6.2's Live column): r1 and r2 are one system mail per
// coordinator per pass, queued with their marks in one transaction (`unattendedStore.ts#mailUnattendedDigest`), and r3 is a push
// to the operator only while escalation is effective. It never types into a pane.
//
// What it imports, and what it refuses to (U1-8's census reads this block, type-only edges included): no dispatch module (the cap
// reaches it as the tagged fact `UnattendedCap`, read by the wiring file), no module that execs, drives tmux or sends a prompt, no
// plan writer by import (its `plan` dependency is the whole port type, writers included: the census reads imports, not calls; the
// lane calls `planOf` and U0's two readers only), not the call-record writer (`coordCallsStore.ts`; blocks are read through the store's `liveProgrammeBlocksOf`), no
// scheduler and no timer. A pass is synchronous: the stall pass awaited every read this one takes before it was called.
//
// The seam is one gatherer (§6.1): the stall pass's judges fill `UnattendedJudged` (the judged run inputs by run id, the judged
// session inputs by session id) and this file reads those, never a marker, a live file or a mail row of its own. A read that fails
// answers `unmeasured` for the programme, named by the read, warned once per pass; nothing opens, ends or sends on it.
import { ACTIVE_RUN_STATES, isProgramState, type ProgramState, type RunState } from '../../../shared/api.js';
import { STALL_UNATTENDED_LANE } from '../../../shared/lane-arm.js';
import type { PlanView } from '../../../shared/plan.js';
import { STEP_SUSPENSIONS, UNMEASURED_REASONS } from '../../../shared/unattended.js';
import { ratificationOf } from '../../../shared/ledgers.js';
import { fleetGenerationOf, type FleetGenerationReads } from '../continuity/fleetGeneration.js';
import { designationFactFrom } from '../roleOf.js';
import { notify, type NoticeDeps } from '../notice.js';
import type { NotifyLog } from '../notifylog.js';
import { laneArmRowViewOf } from './laneArm.js';
import type { PlanStorePort } from './planStore.js';
import type { WatcherCoordPort } from './ports.js';
import { currentFor } from './questions.js';
import { actsOnClaimant } from './rundefs.js';
import { moveScopeOf, readyHalfOf, startKeyOf } from './moveScope.js';
import { stallMarkView, stallSelfNoticeAt, type StallArming, type StallInput, type StallRunRow, type StallSessionInput, type TurnMark, type TurnMarkRead } from './stall.js';
import {
  blockScopeOf, episodeSteps, gapRowOf, isGapPass, readinessOf, readyStepsOf, resumptionUnmeasured, settlesRow, suspensionsOf, takesLaterWord, turnEndCounts,
  turnEndRowOf, turnFactOf, turnLineOf, unattendedDigest, unattendedDigestBody, unattendedRung,
  type DigestMail, type DueRung, type EpisodeStep, type Fact, type Measured, type Readiness, type ReadyList, type RunFacts,
  type RungFacts, type TicketFacts, type UnattendedCap, type UnattendedContext, type UnattendedFacts, type UnattendedRun,
} from './unattended.js';
import { mailUnattendedDigest } from './unattendedStore.js';
import { workMapOf, type WorkMapInput } from './workMap.js';
import { readPlanView, workMapFactsOf } from './workMapFacts.js';

/** The store calls the lane makes: exactly the members it reaches (`rings/watcher-store-port.test.ts` holds this list equal to the
 *  port's, both ways). The last row is `workMapFactsOf`'s own reads. */
export type UnattendedLaneCoord = Pick<WatcherCoordPort,
  | 'activeBoundProgrammesOf' | 'countUnmeasured' | 'currentAsksFor' | 'designationRead' | 'goalsFor' | 'hasNotice' | 'itemsFor'
  | 'judgeUnattendedProgramme' | 'laneArmSetting' | 'liveGenerations' | 'liveProgrammeBlocksOf' | 'markUnattendedRungs' | 'openEdgesOf'
  | 'openUnattendedOf' | 'openUnattendedPrograms' | 'programmeLifecycleRow' | 'programmeReviewRuns' | 'programmeWorkRuns' | 'recordFeedEvent' | 'runTipSeenAt'
  | 'unattendedProgrammeOf'
  | 'linkingFor' | 'readLanding' | 'runLastMoves' | 'runsById'
  // The resumption measure's own (spec §13, plan A1-1): the fill of a start row's first move, the turn's scope and the turn ends.
  | 'firstMoveSince' | 'noteFirstMove' | 'noteResumptionUnmeasured' | 'noteStartScope' | 'noteTurnEnd' | 'openResumptionsOf'
  | 'resumptionsToFill' | 'startScopeOf' | 'stepHistoryBeganAt' | 'stepWordsAt' | 'turnScopeFallbackOf'
  // The measure's own record of what it did not observe and what it need not judge twice (final review I1, I2).
  | 'gapWordOver' | 'noteGap' | 'noteSettled' | 'turnEndRecordedAt'
  // The Live digest's own (`unattendedStore.ts#UnattendedMailCoord`): the handle `mailUnattendedDigest` opens its one transaction on,
  // and the mail writer's four. The lane names none of them itself; it hands the store over.
  | 'db' | 'hasMailWithSubject' | 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>;

/** What the lane takes beyond the store: the plan store (none: every programme reads unmeasured), the feed's ring, and the notice
 *  funnel's push sinks for r3 (`watch.ts`'s own deps; absent, a Live r3 is recorded and not pushed). */
export interface UnattendedLaneDeps {
  readonly plan?: PlanStorePort | undefined; readonly notifyLog?: NotifyLog | undefined;
  readonly push?: NoticeDeps['push']; readonly time?: NoticeDeps['time']; readonly masker?: NoticeDeps['masker'];
  readonly responseStamp?: NoticeDeps['responseStamp'];
}

/** The stall pass's judged inputs, which its judges fill (§6.1). `runs`: run id to the worker's one `StallInput` and that run's own
 *  `StallRunRow`; `sessions`: session id to the judged `StallSessionInput`, the fill's registry rows included. */
export interface UnattendedJudged {
  readonly runs: Map<number, { input: StallInput; row: StallRunRow }>;
  readonly sessions: Map<string, StallSessionInput>;
}

/** What one pass is handed beyond the judged inputs: the fleet pause, the arming, the pass's clock, the gap threshold the stall
 *  pass owns (`STALL_CLOCK_GAP_MS`), the work map's verdicts read and the cap fact. */
export interface UnattendedPassArgs {
  readonly paused: boolean; readonly arming: StallArming; readonly now: number; readonly gapMs: number;
  readonly verdicts: WorkMapInput['verdicts']; readonly cap: UnattendedCap;
}
/** A judged programme's row as the pass read it before its judgement: its previous `lastJudgedAt` and the newest time the stall
 *  watch was seen disabled (review 6326 F1), the two facts its gap row is decided on (`gapRowOf`). */
type PreviousJudgement = { readonly last: number | null; readonly watchDisabledAt: number | null };

// The words, each taken from the list that holds it (the decider's idiom), so this file quotes no kebab word of its own.
const [, CAP_FULL] = STEP_SUSPENSIONS;
const [, NO_JUDGED_INPUT, NO_PLAN_STORE] = UNMEASURED_REASONS;
/** The feed lines' lane name, as the notice funnel prints it in a degrade sentence. */
const LANE_NAME = 'stall unattended';
/** The span after a shadow r1 inside which an episode that ends by progress writes the "moved anyway" line (§6.4). */
const MOVED_ANYWAY_MS = 30 * 60_000;

const unmeasured = (why: string): Fact => ({ kind: 'unmeasured', why });
/** A run's facts when its state alone decides (`planned`, `merging`, `closing`) or no fact can be read (in place). */
const shellFacts = (state: RunState): RunFacts => ({
  state, producedAt: unmeasured('state'), turn: unmeasured('state'), tipSeenAt: unmeasured('state'), dispatchedAt: unmeasured('state'), longTurn: false,
});

// ── facts: runs ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Table 2 for one judged worker run: `producedAt` from the marker, `turn` by `turnFactOf` over the marker's view and the raw live
 *  read, `tipSeenAt` from the primary's tip row, `dispatchedAt` from this run's own row. Reads one store call (the tip). */
function workerRunFacts(store: UnattendedLaneCoord, state: RunState, entry: { input: StallInput; row: StallRunRow }, now: number): RunFacts {
  const { input, row } = entry;
  const mark: TurnMarkRead | undefined = input.w2?.mark;
  const w = input.worker;
  const live = w.present === true ? w.live : ({ ok: false, reason: 'unmeasured' } as const);
  // A marker that cannot be read is named by the marker, before a marker that reads with no produced time (an older hook's line):
  // `producedAt` comes first in `movingOf`'s order, so folding the two would hide the marker's failure (U1 review round 2, F1).
  const producedAt: Fact = mark === undefined || !mark.ok ? unmeasured('markerUnread') : mark.producedAt === undefined ? unmeasured('producedUnread')
    : mark.producedAt === 'none' ? { kind: 'none' } : { kind: 'at', at: mark.producedAt };
  const turn = turnFactOf(mark !== undefined && mark.ok ? stallMarkView(mark, live).state : null, mark !== undefined && mark.ok ? mark.turnAt : null, live, now);
  let tipSeenAt: Fact;
  try {
    const seen = store.runTipSeenAt(input.subject.primary.id);
    tipSeenAt = seen === null ? { kind: 'none' } : { kind: 'at', at: seen };
  } catch {
    tipSeenAt = unmeasured('tipUnread');
  }
  const dispatchedAt: Fact = row.dispatchedAt === null ? unmeasured('dispatchUnread') : { kind: 'at', at: row.dispatchedAt };
  return { state, producedAt, turn: turn.fact, tipSeenAt, dispatchedAt, longTurn: turn.longTurn };
}

type WorkRunsRead = ReturnType<UnattendedLaneCoord['programmeWorkRuns']>;

/** `read`, called at most once: every later call answers the first call's value, or throws the first call's error again. */
function readOnce<T>(read: () => T): () => T {
  let kept: { ok: true; value: T } | { ok: false; error: unknown } | undefined;
  return () => {
    if (kept === undefined) {
      try { kept = { ok: true, value: read() }; } catch (error) { kept = { ok: false, error }; }
    }
    if (!kept.ok) throw kept.error;
    return kept.value;
  };
}

type RunsRead =
  | { kind: 'read'; runs: UnattendedRun[]; sessions: string[]; inReviewOrMerging: number }
  | { kind: 'unmeasured'; why: string };

/** The programme's runs as the readiness reads them (§3.5): its work runs by state (an active one by its judged input, an in-place
 *  one by its claimant's, `planned`, `merging` and `closing` by state alone), and its active review runs by their judged input. */
function runsOf(store: UnattendedLaneCoord, judged: UnattendedJudged, program: string, now: number, workRuns: () => WorkRunsRead): RunsRead {
  const read = workRuns();
  if (!read.ok) return { kind: 'unmeasured', why: 'programmeWorkRuns' };
  const runs: UnattendedRun[] = [];
  const sessions: string[] = [];
  let inReviewOrMerging = 0;
  for (const r of read.runs) {
    if (r.sessionId !== null) sessions.push(r.sessionId);
    if (r.state === 'awaiting-review' || r.state === 'merging' || r.state === 'closing') inReviewOrMerging += 1;
    const inPlace = actsOnClaimant(r);
    if ((ACTIVE_RUN_STATES as readonly string[]).includes(r.state)) {
      if (inPlace) {
        // The claimant's judged input stands for the run; no source reads a turn, a tip or a dispatch time for it.
        runs.push({ runId: r.id, inPlace, facts: r.sessionId !== null && judged.sessions.has(r.sessionId) ? shellFacts(r.state) : null });
      } else {
        const entry = judged.runs.get(r.id);
        runs.push({ runId: r.id, inPlace, facts: entry === undefined ? null : workerRunFacts(store, r.state, entry, now) });
      }
    } else if (r.state === 'planned' || r.state === 'merging' || r.state === 'closing') {
      runs.push({ runId: r.id, inPlace, facts: shellFacts(r.state) });
    }
  }
  // Its active review runs come from the store, not from what the judges filled: one the judges skipped (a refused id, unreadable
  // mail, a subject that threw) has no judged input and answers `no-judged-input`, so the programme reads unmeasured (§3.5, §3.9).
  const reviews = store.programmeReviewRuns(program);
  if (!reviews.ok) return { kind: 'unmeasured', why: 'programmeReviewRuns' };
  for (const r of reviews.runs) {
    const entry = judged.runs.get(r.id);
    runs.push({ runId: r.id, inPlace: false, facts: entry === undefined ? null : workerRunFacts(store, r.state, entry, now) });
  }
  return { kind: 'read', runs, sessions, inReviewOrMerging };
}

// ── facts: the ticket half ─────────────────────────────────────────────────────────────────────────────────────────────

/** The plan, work-map and hold half of one programme's facts (`TicketFacts`), gathered through U0's one reader. The caller hands the
 *  programme's stored state and the fleet pause; a plan store that is absent, a read that throws or an unreadable work map is
 *  `unmeasured` in the facts, which `readyStepsOf` answers. The one composition of these facts: the readiness card and the wake's
 *  facts call it through the wiring file's `readyListFor`. */
export function ticketFactsOf(
  plan: PlanStorePort | undefined, coord: UnattendedLaneCoord, program: string, now: number, verdicts: WorkMapInput['verdicts'],
  pause: TicketFacts['pause'], state: ProgramState, warn: (line: string) => void,
  workRuns: () => WorkRunsRead = () => coord.programmeWorkRuns(program),
): TicketFacts {
  const base = { program, pause, state, blockedTickets: new Set<string>() };
  const none = (why: string): TicketFacts => ({ ...base, plan: { kind: 'unmeasured', why }, ticketIds: new Map() });
  if (plan === undefined) return none(NO_PLAN_STORE);
  // A live block that names a ticket defers that ticket alone (U4-1); a read that throws leaves the plan unmeasured.
  let blockedTickets: ReadonlySet<string>;
  try { blockedTickets = blockScopeOf(coord.liveProgrammeBlocksOf(program, now)).tickets; } catch { return none('liveProgrammeBlocksOf'); }
  try {
    const view: PlanView = readPlanView(plan, coord, program);
    const facts = workMapFactsOf(plan, coord, program, view, now, verdicts, warn, workRuns);
    if (!facts.ok) return none(facts.unreadable);
    const ticketIds = new Map(plan.planOf(program).epics.flatMap((e) => e.tickets.map((t) => [t.key, t.id] as const)));
    return { ...base, blockedTickets, plan: { kind: 'read', view, work: workMapOf(facts.input) }, ticketIds };
  } catch (err) {
    warn(`ccrc-server: the unattended lane could not read the plan of ${program} (${err instanceof Error ? err.message : String(err)})`);
    return none('plan');
  }
}

// ── facts: what the operator owes, and the context at r1 ───────────────────────────────────────────────────────────────

interface OperatorFacts { readonly owes: boolean; readonly context: UnattendedContext }

/** §3.8: an open operator item or an ask, an unratified goals version, a pending end proposal (an item) or modification (an
 *  unratified version), a `needs-decision` edge. The same reads give the r1 context (§6.4): the runs in review or merging, the open
 *  items and the asks. Throws on a failed read, which the caller turns into an unmeasured programme. */
function operatorFactsOf(store: UnattendedLaneCoord, program: string, now: number, runs: Extract<RunsRead, { kind: 'read' }>): OperatorFacts {
  const items = store.itemsFor(program, now).open.length;
  const asked = currentFor(store, runs.sessions, 'ask');   // the question owner's reader, never the store's own call (single-definition/ask-digest)
  if (!asked.ok) throw new Error(asked.detail);
  const asks = [...asked.asks.values()].filter((a) => a.state === 'held' || a.state === 'answering').length;
  const goals = store.goalsFor(program);
  const unratified = (goals.specPath !== null && !ratificationOf(goals.pinRatification).ratified)
    || goals.modifications.some((m) => !ratificationOf(m.ratification).ratified);
  const edges = store.openEdgesOf([program]).some((e) => e.kind === 'needs-decision');
  return { owes: items > 0 || asks > 0 || unratified || edges, context: { runsInReviewOrMerging: runs.inReviewOrMerging, openItems: items, asks } };
}

// ── one programme's reading ────────────────────────────────────────────────────────────────────────────────────────────

/** What a pass reads once for every programme: the generation machine's renewal reading and the Shadow lanes row. */
interface PassReads { readonly generations: FleetGenerationReads; readonly rowLive: boolean }

function passReadsOf(store: UnattendedLaneCoord, warn: (line: string) => void): PassReads {
  const failed = (what: string, why: string): FleetGenerationReads => {
    warn(`ccrc-server: the unattended lane could not read ${what} (${why}) — every programme reads unmeasured this pass`);
    return { ok: false, what };
  };
  const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));
  let generations: FleetGenerationReads;
  try {
    const gens = store.liveGenerations();
    const designation = designationFactFrom(store.designationRead());
    generations = !gens.ok ? failed('the generations', gens.detail)
      : designation === 'unmeasured' ? failed('the designation', 'its read answered unmeasured') : { ok: true, rows: gens.rows, designation };
  } catch (err) {
    generations = failed('the generations', reason(err));
  }
  let rowLive = false;
  try { rowLive = laneArmRowViewOf(STALL_UNATTENDED_LANE, store.laneArmSetting(STALL_UNATTENDED_LANE)).live; } catch { rowLive = false; }
  return { generations, rowLive };
}

/** The programme's `UnattendedFacts`, or the name of the first read that failed (a failed read's own name rides as the reason). */
function factsOf(
  deps: UnattendedLaneDeps, store: UnattendedLaneCoord, judged: UnattendedJudged, args: UnattendedPassArgs, reads: PassReads, program: string,
  coordinator: string | null, state: ProgramState, wantOperator: boolean, warn: (line: string) => void,
): { facts: UnattendedFacts; operator: OperatorFacts | null; failure: string | null } {
  const { now } = args;
  let failure: string | null = null;
  const fail = (why: string): void => { failure ??= why; };
  // The programme's work runs, read ONCE for this reading (D-9885): the work map and the run facts both ask
  // for them, in this one synchronous pass with no write between, so the second ask is answered by the first read, its rows
  // or its throw. Each read of a large programme hydrates hundreds of runs.
  const workRuns = readOnce(() => store.programmeWorkRuns(program));
  const ticket = ticketFactsOf(deps.plan, store, program, now, args.verdicts, args.paused ? 'set' : 'clear', state, warn, workRuns);
  let runs: UnattendedRun[] = [];
  let operator: OperatorFacts | null = null;
  try {
    const read = runsOf(store, judged, program, now, workRuns);
    if (read.kind === 'unmeasured') fail(read.why);
    else {
      runs = read.runs;
      if (wantOperator) operator = operatorFactsOf(store, program, now, read);
    }
  } catch (err) {
    warn(`ccrc-server: the unattended lane could not read the runs or the operator's facts of ${program} (${err instanceof Error ? err.message : String(err)})`);
    fail('runs');
  }
  let blocks: Measured<boolean>;
  try { blocks = { kind: 'read', value: blockScopeOf(store.liveProgrammeBlocksOf(program, now)).programme }; } catch { blocks = { kind: 'unmeasured', why: 'liveProgrammeBlocksOf' }; }
  let renewing = false;
  if (!reads.generations.ok) fail(reads.generations.what);
  else if (coordinator !== null) {
    const g = fleetGenerationOf(reads.generations, coordinator);
    renewing = g.kind === 'live' && g.phase === 'renewing';
  }
  const facts: UnattendedFacts = {
    ...ticket, runs, cap: args.cap, blocks, coordinator: coordinator === null ? null : (judged.sessions.get(coordinator) ?? null), renewing,
  };
  return { facts, operator, failure };
}

/** The feed line of one shadow rung, once per key: the archive is asked first, so a restart or a repeat writes nothing twice. */
function raise(deps: UnattendedLaneDeps, store: UnattendedLaneCoord, dedupeKey: string, title: string, body: string): void {
  if (store.hasNotice('coord', '', dedupeKey)) return;
  notify({ notifyLog: deps.notifyLog, coord: store }, { kind: 'coord', sessionId: '', runId: null, title, body }, 'record-only',
    { dedupeKey, lane: LANE_NAME, degraded: 'the unattended lane would have spoken, feed archive degraded' });
}

const keyOf = (e: { program: string; ticketId: number; startedAt: number }, suffix: string): string =>
  `unattended:${e.program}:${e.ticketId}:${e.startedAt}:${suffix}`;

/** The shadow digest's line: "would nudge" for an r1, "would nudge again" for an r2, named by the digest's own key. */
function digestLine(deps: UnattendedLaneDeps, store: UnattendedLaneCoord, d: DigestMail): void {
  const first = d.due.find((r) => `unattended:${r.key.program}:${r.key.ticketId}:${r.key.startedAt}:r${r.rung}` === d.key) ?? d.due[0]!;
  const words = first.rung === 1 ? 'would nudge' : 'would nudge again';
  const named = d.programmes.map((p) => `${p.program}: ${p.named.detail?.ticketKey ?? p.named.key.ticketId}${p.others > 0 ? ` and ${p.others} more` : ''}`).join('; ');
  raise(deps, store, d.key, `Unattended step: ${words} ${d.coordinator}`,
    `Shadow only: the unattended-step lane ${words} ${d.coordinator} about ${d.due.length} step${d.due.length === 1 ? '' : 's'} (${named}). No mail was sent.`);
}

/** A programme-level read or write that threw, carrying the call's own name, which the pass counts on the programme's row (§3.9). */
class ProgrammeReadFailed extends Error {
  constructor(readonly read: string, cause: unknown) { super(cause instanceof Error ? cause.message : String(cause)); }
}
const named = <T>(read: string, call: () => T): T => {
  try { return call(); } catch (err) { throw new ProgrammeReadFailed(read, err); }
};

/** One programme's judged pass: the reading, the episode steps written in one transaction, and the rungs due, which it appends to
 *  `due` (r1 and r2) or handles at once (r3). A programme-level call that throws throws by its own name (`ProgrammeReadFailed`). */
function judgeProgramme(
  deps: UnattendedLaneDeps, store: UnattendedLaneCoord, judged: UnattendedJudged, args: UnattendedPassArgs, reads: PassReads, program: string,
  due: DueRung[], warn: (line: string) => void, judgedFacts: Map<string, TicketFacts>, previous: Map<string, PreviousJudgement>,
): void {
  const { now } = args;
  const row = named('programmeLifecycleRow', () => store.programmeLifecycleRow(program));
  const state: ProgramState = row === null || !isProgramState(row.state) ? 'unknown' : row.state;
  const coordinator = row === null || row.placeholder !== null ? null : row.coordinator;
  const open = named('openUnattendedOf', () => store.openUnattendedOf(program));
  const programmeRow = named('unattendedProgrammeOf', () => store.unattendedProgrammeOf(program));
  const last = programmeRow?.lastJudgedAt ?? null;
  const gapPass = isGapPass(last, now, args.gapMs);
  const { facts, operator, failure } = factsOf(deps, store, judged, args, reads, program, coordinator, state, open.length > 0, warn);
  judgedFacts.set(program, facts);   // the resumption half's turn scope reads this pass's ticket facts (`turnStartsOf`), never a second read
  let readiness: Readiness = readinessOf(facts, now);
  if (failure !== null && readiness.kind === 'read') readiness = { kind: 'unmeasured', why: failure };
  const steps = episodeSteps(open, readiness, coordinator, last, now);
  const freed = readiness.kind === 'read' && readiness.capFreedSlot
    && steps.some((s) => (s.kind === 'keep' || s.kind === 'open') && s.stepWord === CAP_FULL);
  named('judgeUnattendedProgramme', () => store.judgeUnattendedProgramme(program, { now, readiness, steps, capFullFreedSlot: freed }));
  // The judgement is written: the resumption half records the span since `last` (`gapRowOf`), once, with its cause.
  previous.set(program, { last, watchDisabledAt: programmeRow?.watchDisabledAt ?? null });
  for (const s of steps) {
    if (s.kind !== 'end' || !s.endedBy.startsWith('progress:')) continue;
    const e = open.find((x) => x.ticketId === s.key.ticketId && x.startedAt === s.key.startedAt);
    if (e !== undefined && e.r1At !== null && e.delivery === 'shadow' && now - e.r1At <= MOVED_ANYWAY_MS) {
      raise(deps, store, keyOf(e, 'moved'), 'Unattended step: moved anyway',
        `Shadow only: ${program}: ${e.ticketKey} moved on its own (${s.endedBy}) ${Math.round((now - e.r1At) / 60_000)} minutes after the unattended-step lane's shadow nudge.`);
    }
  }
  if (readiness.kind !== 'read') return;
  const kept = new Map<number, Extract<EpisodeStep, { kind: 'keep' }>>();
  for (const s of steps) if (s.kind === 'keep') kept.set(s.key.ticketId, s);
  const coordinatorInput = coordinator === null ? null : (judged.sessions.get(coordinator) ?? null);
  for (const e of named('openUnattendedOf', () => store.openUnattendedOf(program))) {
    const sides = kept.get(e.ticketId)?.suspensions ?? suspensionsOf(readiness.suspensions);
    const facts2: RungFacts = {
      coordinator: coordinatorInput, suspensions: sides, lastBlockedAt: e.lastBlockedAt,
      watchNoticeAt: coordinatorInput === null ? null : stallSelfNoticeAt(coordinatorInput), gapPass,
      operatorOwes: operator?.owes ?? false, escalate: args.arming.escalate, mailDisabled: args.arming.mailDisabled === true, live: reads.rowLive,
    };
    const verdict = unattendedRung(e, facts2, now);
    if (verdict.act !== 'notify') continue;
    const step = readiness.ready.find((r) => r.ticketKey === e.ticketKey);
    const rung = verdict.rung;
    const d: DueRung = {
      key: { program, ticketId: e.ticketId, startedAt: e.startedAt }, coordinator: e.coordinator, rung, viaCeiling: verdict.viaCeiling,
      longTurn: readiness.longTurn, contextAtR1: rung === 1 ? (operator?.context ?? null) : null,
      detail: { ticketKey: e.ticketKey, title: step?.title ?? null, phase: step?.phase ?? null, parkedRuns: e.parkedRuns },
    };
    if (rung === 3) markOperatorRung(deps, store, d, now, reads.rowLive, verdict.to === 'operator' && verdict.push);
    else due.push(d);
  }
}

/** r3 goes to the operator, marked on its own. Shadow records its line, "would tell the operator". Live, the decider's `push`
 *  (escalation effective; it holds r3 itself while the operator owes the programme) is one push; without it, a record-only line. */
function markOperatorRung(deps: UnattendedLaneDeps, store: UnattendedLaneCoord, d: DueRung, now: number, live: boolean, push: boolean): void {
  const key = keyOf(d.key, 'r3');
  const marked = named('markUnattendedRungs', () => store.markUnattendedRungs([d], now, live ? 'live' : 'shadow', key));
  if (!marked.changed) return;
  const step = `${d.key.program}: ${d.detail?.ticketKey ?? d.key.ticketId}`;
  if (!live) {
    raise(deps, store, key, 'Unattended step: would tell the operator',
      `Shadow only: the unattended-step lane would tell the operator that ${step} has waited for ${d.coordinator} since its nudges. No push was sent.`);
    return;
  }
  const body = `${step} has waited for ${d.coordinator} since ${new Date(d.key.startedAt).toISOString().slice(0, 16)}Z, through two notices to it.`;
  if (!push) { raise(deps, store, key, 'Unattended step: still waiting', `${body} No push was sent: stall pushes are off.`); return; }
  if (store.hasNotice('coord', '', key)) return;
  notify({ notifyLog: deps.notifyLog, coord: store, push: deps.push, time: deps.time, masker: deps.masker, responseStamp: deps.responseStamp },
    { kind: 'coord', sessionId: '', runId: null, title: `Unattended step: ${d.key.program} waits on its coordinator`, body }, 'push',
    { dedupeKey: key, tag: key, lane: LANE_NAME, degraded: 'the unattended lane told the operator, feed archive degraded' });
}

/** The subjects of a pass (§3.6): the programmes the lister answers and every programme holding an open episode, in name order. */
function subjectsOf(store: UnattendedLaneCoord): string[] {
  return [...new Set([...store.activeBoundProgrammesOf().map((p) => p.program), ...store.openUnattendedPrograms()])].sort();
}

// ── the resumption measure (spec §13, plan A1-1): first moves, turn starts and turn ends ─────────────────────────────────────

/** One bound coordinator's turn as the lane reads it this pass. `mark` is the RAW marker line the stall pass read (never
 *  `stallMarkView`'s reading, which turns an interrupted `working` line into `done`); `ready` is this pass's ticket-half ready list
 *  of the programme, asked only by a turn that starts (null: the programme was not judged this pass); `programmeWord` is the
 *  programme's unmeasured word of this pass (`unattended.ts#resumptionUnmeasured` over the row the judge just wrote), or null. */
export interface ResumptionTurn {
  readonly session: string; readonly program: string; readonly now: number; readonly mark: TurnMark;
  readonly ready: () => ReadyList | null; readonly programmeWord: string | null;
}

/** Fills `firstMoveAt` of each of the coordinator's start rows of one programme that still wait for it (`resumptionsToFill`:
 *  counted, no word, no first move yet, not settled): the earliest move inside the row's own span (`from` its start, `until` its
 *  bound), held to the scope the start stored. A row with no stored scope is skipped (it carries `no-scope` already, so it is not
 *  listed). The store refuses a move at or past the row's bound. A row whose span is over at this pass (`now`) and found no move
 *  settles (`unattended.ts#settlesRow` decides, `noteSettled` writes): it is never listed, and so never asked of the move reader,
 *  again. */
export function fillFirstMoves(store: UnattendedLaneCoord, session: string, program: string, now: number): void {
  for (const row of store.resumptionsToFill(session, program)) {
    const stored = store.startScopeOf(session, program, row.startKind, row.at);
    if (stored === null) continue;
    const move = store.firstMoveSince({ session, program, from: row.at, until: row.untilAt, scope: stored.scope });
    if (move !== null) store.noteFirstMove(row.id, move.at);
    if (settlesRow(row.untilAt, move !== null, now)) store.noteSettled(row.id, now);
  }
}

/** A programme read unmeasured after a start's mint: each of the coordinator's open start rows that `unattended.ts#takesLaterWord`
 *  names takes the programme's word, once (the store's compare-and-set keeps the first). The lane only reads, writes and warns. */
function markLaterUnmeasured(store: UnattendedLaneCoord, session: string, program: string, word: string): void {
  for (const row of store.openResumptionsOf(session)) {
    if (takesLaterWord(row, program)) store.noteResumptionUnmeasured(row.id, word);
  }
}

/** A raw `working` line with a `turnAt` that has no `turn` scope row yet writes the turn's scope, keyed by `startKeyOf`'s pair: the
 *  ready list as read at this pass (`readyHalfOf`, the one reading every scope writer shares) joined with the tickets of the
 *  episodes open at the `turnAt`, `scopeReadAt` this pass's time. It writes no turn-end row. A programme not judged this pass writes
 *  nothing (a later pass reads the line again while it stands). */
export function turnStartsOf(store: UnattendedLaneCoord, t: ResumptionTurn): void {
  const line = turnLineOf(t.mark);
  if (line.kind !== 'start') return;
  const key = startKeyOf({ by: 'turn', turnAt: line.turnAt });
  if (store.startScopeOf(t.session, t.program, key.startKind, key.at) !== null) return;
  const list = t.ready();
  if (list === null) return;
  const half = readyHalfOf(list);
  const scope = moveScopeOf(half.tickets, store.stepWordsAt([t.program], key.at).map((w) => w.ticketId), half.hasCurrentPhase);
  store.noteStartScope({ session: t.session, program: t.program, startKind: key.startKind, at: key.at, scope, readyRead: half.readyRead, scopeReadAt: t.now });
}

/** A raw `done` or `failed` line with a non-null `stopAt` is a turn end: one row per coordinator, programme and `turnAt`, keyed on the
 *  line's own `turnAt` (never the marker's `at` or the `stopAt`, so a second Stop on one turn writes nothing). `turnEndCounts` judges
 *  it and `turnEndRowOf` says whether a row is written (none for a line with no `turnAt`, or one whose `turnAt` is after its `stopAt`:
 *  a restart line over a working line). A `failed` line whose error is a provider's is reported apart, never counted. It writes no
 *  scope row. A turn end already recorded for the key is not judged again: a coordinator that sits idle leaves one `done` line
 *  standing for hours, and the row's own key would only discard each pass's answer. */
export function turnEndsOf(store: UnattendedLaneCoord, t: ResumptionTurn): void {
  const line = turnLineOf(t.mark);
  if (line.kind !== 'end') return;
  const key = line.turnAt === null ? null : startKeyOf({ by: 'turn', turnAt: line.turnAt });
  if (key !== null && store.turnEndRecordedAt(t.session, t.program, key.at)) return;
  const word = turnEndCounts(
    { session: t.session, program: t.program, key, stopAt: line.stopAt, providerFailure: line.providerFailure, programmeWord: t.programmeWord },
    {
      gapWordOver: (program, from, to) => store.gapWordOver(program, from, to),
      stepWordsAt: (programs, at) => store.stepWordsAt(programs, at),
      stepHistoryBeganAt: (program) => store.stepHistoryBeganAt(program),
      firstMoveSince: (q) => store.firstMoveSince(q),
      startScopeOf: (session, program, startKind, at) => store.startScopeOf(session, program, startKind, at),
      turnScopeFallbackOf: (session, program, at) => store.turnScopeFallbackOf(session, program, at),
    },
  );
  const row = turnEndRowOf(word);
  if (row !== null && key !== null) store.noteTurnEnd({ session: t.session, program: t.program, key, stopAt: line.stopAt, ...row });
}

/** The programme's word this pass (null inside the answer: measured), or null when its row could not be read (warned by the caller). */
function programmeWordOf(store: UnattendedLaneCoord, program: string, args: UnattendedPassArgs, failed: (err: string) => void): { readonly word: string | null } | null {
  try { return { word: resumptionUnmeasured(store.unattendedProgrammeOf(program), args.gapMs, args.now) }; } catch (err) {
    failed(err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** The resumption half of a pass, for every bound coordinator and programme, after the judge wrote this pass's readings. In order:
 *  the gap record (a judged pass that follows a span the lane did not observe writes that span, from `previous`, the programme's
 *  previous judgement, so no turn is judged across it), the fill, the later-unmeasured mark, the turn's start, the turn's end; each
 *  in its own try, warned by name, never thrown out of the pass. A coordinator with no session input this pass, or a marker that
 *  does not read, runs the first three only. A programme with no bound coordinator is not visited, so it records no gap (it has no
 *  turns to judge). */
function resumptionPass(
  store: UnattendedLaneCoord, judged: UnattendedJudged, args: UnattendedPassArgs, judgedFacts: ReadonlyMap<string, TicketFacts>,
  previous: ReadonlyMap<string, PreviousJudgement>, warn: (line: string) => void,
): void {
  let bound: ReturnType<UnattendedLaneCoord['activeBoundProgrammesOf']>;
  try { bound = store.activeBoundProgrammesOf(); } catch (err) {
    warn(`ccrc-server: the unattended lane could not list its bound programmes for the resumption measure (${err instanceof Error ? err.message : String(err)})`);
    return;
  }
  for (const { coordinator: session, program } of bound) {
    const guard = (what: string, run: () => void): void => {
      try { run(); } catch (err) {
        warn(`ccrc-server: the unattended lane's resumption ${what} failed for ${session} on ${program} (${err instanceof Error ? err.message : String(err)}) — the next stage still runs`);
      }
    };
    guard('gap record', () => {
      const p = previous.get(program);   // a programme not judged this pass has no entry: no gap
      const gap = p === undefined ? null : gapRowOf(p.last, args.now, args.gapMs, p.watchDisabledAt);
      if (gap !== null) store.noteGap({ session, program, ...gap });
    });
    guard('fill of first moves', () => fillFirstMoves(store, session, program, args.now));
    // The programme's word is what the judge just wrote on its row, read the way a start reads it (`resumptionUnmeasured`).
    const read = programmeWordOf(store, program, args, (err) => warn(`ccrc-server: the unattended lane could not read the word of ${program} for the resumption measure (${err}) — its later stages wait`));
    if (read === null) continue;
    const programmeWord = read.word;
    if (programmeWord !== null) guard('later unmeasured mark', () => markLaterUnmeasured(store, session, program, programmeWord));
    const mark: TurnMarkRead | undefined = judged.sessions.get(session)?.mark;
    if (mark === undefined || !mark.ok) continue;
    const turn: ResumptionTurn = {
      session, program, now: args.now, mark, programmeWord,
      ready: () => { const facts = judgedFacts.get(program); return facts === undefined ? null : readyStepsOf(facts); },
    };
    guard('turn start', () => turnStartsOf(store, turn));
    guard('turn end', () => turnEndsOf(store, turn));
  }
}

/** One judged pass of the lane over the stall pass's filled inputs (§6.1). Never throws: a failure of one programme is warned and
 *  counted unmeasured, and the others still run. */
export function unattendedPass(deps: UnattendedLaneDeps, store: UnattendedLaneCoord, judged: UnattendedJudged, args: UnattendedPassArgs): void {
  const warned = new Set<string>();
  const warn = (line: string): void => { if (!warned.has(line)) { warned.add(line); console.warn(line); } };
  let subjects: string[];
  try { subjects = subjectsOf(store); } catch (err) {
    warn(`ccrc-server: the unattended lane could not list its programmes (${err instanceof Error ? err.message : String(err)}) — nothing judged this pass`);
    return;
  }
  const reads = passReadsOf(store, warn);
  const due: DueRung[] = [];
  const judgedFacts = new Map<string, TicketFacts>();
  const previous = new Map<string, PreviousJudgement>();   // each judged programme's previous judgement, set once its judgement is written
  for (const program of subjects) {
    try {
      judgeProgramme(deps, store, judged, args, reads, program, due, warn, judgedFacts, previous);
    } catch (err) {
      // Warned and counted unmeasured, named by the call that threw (§3.9: a broken reader is visible on the programme's record).
      const read = err instanceof ProgrammeReadFailed ? err.read : 'judgeProgramme';
      warn(`ccrc-server: the unattended lane failed on ${program} at ${read} (${err instanceof Error ? err.message : String(err)}) — the next programme still runs`);
      try { store.countUnmeasured(program, read); } catch { /* the store itself is failing: the warning above stands */ }
    }
  }
  resumptionPass(store, judged, args, judgedFacts, previous, warn);
  for (const digest of unattendedDigest(due)) {
    try {
      // Live: the marks and the mail in one transaction (spec §6.3). Shadow: the marks, then the record-only line.
      if (reads.rowLive) {
        mailUnattendedDigest(store, digest.due, args.now, { toId: digest.coordinator, subject: digest.key, body: unattendedDigestBody(digest) });
        continue;
      }
      const marked = store.markUnattendedRungs(digest.due, args.now, 'shadow', digest.key);
      if (marked.changed) digestLine(deps, store, digest);
    } catch (err) {
      warn(`ccrc-server: the unattended lane could not record its digest for ${digest.coordinator} (${err instanceof Error ? err.message : String(err)})`);
    }
  }
}

/** The count-only pass (§6.1), for a stall pass that judged nothing (its candidate read threw or answered not-ok): every subject
 *  programme with a work run in an `ACTIVE_RUN_STATES` state (`dispatched`, `working` or `unknown`) reads unmeasured
 *  (`no-judged-input`) and its count rises, with no episode opened or ended, no rung done and no `lastJudgedAt` stamped. A judged
 *  pass after two or more missed sweeps then reads a gap (`STALL_CLOCK_GAP_MS` is 2.5 sweeps); after one, the next judged pass
 *  is about two sweeps on and reads none. `why` is the stall pass's own sentence for the warning. A programme whose runs cannot be
 *  read is counted too, the safe direction. Its active review runs count as its work runs do, so a programme whose only active
 *  run is a review is counted (U1 review round 2, F3). */
export function unattendedCountOnly(store: Pick<UnattendedLaneCoord, 'activeBoundProgrammesOf' | 'countUnmeasured' | 'openUnattendedPrograms' | 'programmeReviewRuns' | 'programmeWorkRuns'>, why: string): void {
  let subjects: string[];
  try {
    subjects = [...new Set([...store.activeBoundProgrammesOf().map((p) => p.program), ...store.openUnattendedPrograms()])].sort();
  } catch (err) {
    console.warn(`ccrc-server: the unattended lane could not list its programmes for a count-only pass (${err instanceof Error ? err.message : String(err)})`);
    return;
  }
  for (const program of subjects) {
    try {
      const read = store.programmeWorkRuns(program);
      const active = read.ok && read.runs.some((r) => (ACTIVE_RUN_STATES as readonly string[]).includes(r.state));
      // `programmeReviewRuns` answers active review runs only, so any row it answers counts.
      const reviews = read.ok && !active ? store.programmeReviewRuns(program) : null;
      if (read.ok && !active && reviews !== null && reviews.ok && reviews.runs.length === 0) continue;
      store.countUnmeasured(program, NO_JUDGED_INPUT);
    } catch (err) {
      console.warn(`ccrc-server: the unattended lane could not count ${program} (${err instanceof Error ? err.message : String(err)}) (${why})`);
    }
  }
}
