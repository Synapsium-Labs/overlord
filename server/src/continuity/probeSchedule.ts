// L1, context C3 (Session Conversation): when the generations lane asks a probe round and which graded round it feeds the
// machine (Overlord spec §3.3.5 C41, §3.3.9 C52; plan `docs/superpowers/plans/2026-11-10-overlord/w1a-probes.md`, Tasks 5 and
// 6). Pure: the lane (L4) reads one generation's rounds, its card read, its compactions and its context, and asks
// `probeSchedule` what to do; it opens the round (through the store) and feeds the event (through the apply loop), and decides
// nothing itself.
//
// THE RULES, one generation at a time, at most one round open per generation:
// - `probing`: the first start round opens at once; the round for this step (`probeRounds` counts FAILED rounds, review 1912
//   F3) feeds `probes` once it is graded `passed` or `failed`; after a failed first round, the second opens only once the
//   card was read again after that round was answered. A round graded `unmeasured` (a question the door cannot grade as served,
//   an answer masked away, a round the renewal switch was changed over) is never recorded as `passed: false` (review 1999 F4b):
//   since #5670 it feeds `probes-unmeasured`, so the session goes back to work not verified, unless it already answered wrongly.
//   A composition with nothing fair to ask, or over a read with no record of what it showed, is fed the same way by the lane.
// - `active`: a compaction since the newest snapshot round, or since the generation entered `active`, opens a `compaction`
//   round over the newest snapshot the conversation read (`roundSnapshotOf`, review 2063 F2). A failed compaction round asks
//   for a re-read: the next compaction round opens only once the card was read after it, and if that one fails too,
//   `probeFailedUnfixed` reads true (`renewalDue`'s `probe-failed` row). A compaction round supersedes an unanswered spot
//   round (review 2063 F3): nothing announces a spot round yet, so one left open must not block the compaction rounds.
//   A compaction round whose composition was empty over the same snapshot (`compactionStalled`, review 2068 F4) is not asked
//   again until that snapshot changes, and the spot branch runs as if it were not due, so it never blocks spot rounds; its
//   baseline is the newest mark asked since that compaction, or 0 (review 2103 F1).
//   A spot round opens while the session is idle and its fresh context is `SPOT_PROBE_EVERY_TOKENS` past the baseline: the
//   depth the newest spot or compaction round opened at, so a compaction resets it (review 2063 F5); a busy session, a stale
//   sidecar, an unread turn marker or a baseline that was not measured opens none (unmeasured, never a guess). A compaction
//   round and a spot round read the context only from a reading newer than the compaction's newest line, since the sidecar may
//   still hold the depth before it: with none newer a compaction round records 0, never the old depth, and a spot round opens
//   none (`ctxSinceCompaction`, review 2068 F1).
//   A generation that wants a later check (#5670: it runs and is not verified, or it is the Overlord's and owes a live one,
//   `laterCheckWanted`) opens a start round on each new read of its current card, on the late proof's rule and with no time limit.
//   The checks after a compaction keep this schedule: one that is due opens first, and supersedes an unanswered later round.
// - Any other state opens nothing.
import type { NotVerifiedWord } from '../../../shared/sessionGeneration.js';
import { RENEWAL_LANE_PERIOD_MS, SPOT_PROBE_EVERY_TOKENS, type GenerationState, type ProbeGrade, type ProbeRoundKind } from '../../../shared/continuity.js';
import type { CardFacts, CardMail, CardNote } from '../../../shared/continuity-card.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import { roundVerdict, type RoundVerdict } from './probes.js';
import type { Reading } from './renewalDue.js';
import type { GenEvent } from './generationMachine.js';

/** One stored question as the lane reads it (a `continuity_probes` row's columns). */
export interface ProbeRowFacts {
  readonly roundId: string; readonly kind: ProbeRoundKind; readonly askedAt: number; readonly answeredAt: number | null;
  readonly grade: ProbeGrade | null; readonly roundUnmeasured: boolean; readonly depthTokens: number | null;
  /** The renewal switch was changed after the round was asked (#5670). Absent: not changed. */
  readonly switchChanged?: boolean;
  /** The Overlord began to owe a live check after the round was asked (#5670). Absent: it did not. */
  readonly beforeDebt?: boolean;
  /** Renewal was live as the round was asked (#5670). Absent: this caller does not say. */
  readonly askedLive?: boolean;
}

/** One round of a generation: when it was asked and answered, and its verdict once every question is graded. */
export interface RoundSummary {
  readonly roundId: string; readonly kind: ProbeRoundKind; readonly askedAt: number;
  /** When the round was answered; null while any of its questions is not. */
  readonly answeredAt: number | null;
  readonly verdict: RoundVerdict | null;
  readonly depthTokens: number | null;
  /** It was asked in another mode than the one it is read in (#5670): the renewal switch was changed after it, or, for a live
   *  walk, it was not asked live. Absent: it was not. */
  readonly switchChanged?: true;
  /** The Overlord began to owe a live check after it was asked (#5670). Absent: it did not. */
  readonly beforeDebt?: true;
}

/** A start round's verdict once the switch is known (#5670): a pass that spans a change of the renewal switch is not measured,
 *  since a question asked in one mode proves nothing in the other. A wrong answer stays the session's. */
const verdictOver = (kind: ProbeRoundKind, v: RoundVerdict, switchChanged: boolean): RoundVerdict =>
  kind === 'start' && v === 'passed' && switchChanged ? 'unmeasured' : v;

/** Why a start round was not measured (#5670), from its own rows: the word its generation carries while it is not verified. `live`:
 *  the generation's walk is a live one, for which a question not asked live is no live check. */
export function unmeasuredWordOf(rows: readonly ProbeRowFacts[], live = false): NotVerifiedWord {
  if (rows.some((r) => r.switchChanged === true)) return 'switch-changed';
  if (live && rows.some((r) => r.askedLive === false)) return 'no-live-check';
  return rows.some((r) => r.grade === 'unmeasured') ? 'not-judged' : 'facts-unread';
}

/** The rows grouped into rounds, in the order each round's first row comes. `live`: they are read for a live walk or a session under
 *  live renewal, which no rehearsed question verifies (#5670), nor one with no record that it was asked live. */
export function roundsOf(rows: readonly ProbeRowFacts[], live = false): readonly RoundSummary[] {
  const byId = new Map<string, ProbeRowFacts[]>();
  for (const r of rows) byId.set(r.roundId, [...(byId.get(r.roundId) ?? []), r]);
  return [...byId.values()].map((rs) => {
    const first = rs[0]!;
    const graded = rs.every((r) => r.answeredAt !== null && r.grade !== null);
    const switchChanged = rs.some((r) => r.switchChanged === true || (live && r.kind === 'start' && r.askedLive === false));
    return {
      roundId: first.roundId, kind: first.kind, askedAt: first.askedAt,
      answeredAt: graded ? Math.max(...rs.map((r) => r.answeredAt!)) : null,
      verdict: graded ? verdictOver(first.kind, roundVerdict(rs.map((r) => r.grade!), first.roundUnmeasured), switchChanged) : null,
      depthTokens: first.depthTokens, ...(switchChanged ? { switchChanged } : {}), ...(rs.some((r) => r.beforeDebt === true) ? { beforeDebt: true as const } : {}),
    };
  });
}

/** Where the compactions that open a `compaction` round are counted from: the newest snapshot round's ask, or the time the
 *  generation entered its state, whichever is later. The lane counts the compactions since it (`compactionsSince`). A later start
 *  round of a running generation (#5670, `runningSince`, the time it began to run) never moves the window: a compaction before
 *  it still gets its own check. */
export function compactionWindowStart(enteredAt: number, rounds: readonly RoundSummary[], runningSince = Infinity): number {
  const counted = rounds.filter((r) => !(r.kind === 'start' && r.askedAt >= runningSince));
  const asked = counted.filter((r) => r.kind !== 'spot').map((r) => r.askedAt);
  return Math.max(enteredAt, ...asked);
}

export interface ProbeScheduleInput {
  /** The generation's effective state (`effectiveGeneration`: never a state column read directly). */
  readonly state: GenerationState;
  /** Failed rounds in this `probing` (0 or 1). */
  readonly probeRounds: number;
  /** This generation's rounds, in the order they opened. */
  readonly rounds: readonly RoundSummary[];
  /** The newest full read of the card by this generation's conversation (null: none since its start). */
  readonly cardReadAt: Reading<number | null>;
  /** The compactions since `compactionWindowStart`. */
  readonly compactionsSince: Reading<number>;
  /** The turn marker says the session's main loop is idle. */
  readonly idle: Reading<boolean>;
  /** The session's context, from a fresh usage sidecar, and when the statusline wrote that reading. */
  readonly ctx: Reading<CtxReading>;
  /** When the newest line of a main-conversation compaction was written (`newestCompactionAt`), null when none is on record. */
  readonly compactedAt: Reading<number | null>;
  /** A main-conversation compaction began and has not been seen to end (`compactionInFlight`, review 2103 F2). */
  readonly compactionInFlight: Reading<boolean>;
  /** The compaction round this pass would open composed empty over the same snapshot, remembered by its `emptyTryKey`. */
  readonly compactionStalled: boolean;
  /** In `degraded` (wave 356): when the generation entered it (its stay), and whether `cardReadAt`'s read was of the session's
   *  current card. Absent: no late proof is scheduled. */
  readonly degradedSince?: number;
  readonly cardReadCurrent?: boolean;
  /** A later check is wanted (#5670, `laterCheckWanted`). `owed`: because the Overlord owes a live check, and then no round asked
   *  before that debt began satisfies it. In `degraded` it is given only then, so the way back stays open. `proven` is the generation's own: one that is proven already takes no late proof. `stalled`: the newest
   *  read held nothing fair to ask, remembered by the lane's memo, so it opens none and holds no spot check back. Absent: none
   *  wanted. */
  readonly later?: { readonly owed: boolean; readonly proven: boolean; readonly stalled: boolean };
}

/** Whether a running generation wants a later check (#5670). One that is not verified always does,
 *  whichever role it has. The Overlord's does too while it owes a live check, and while renewal is live and its last live check
 *  was another generation's, whatever its own record says. `check` is null for every other session. */
export function laterCheckWanted(proven: boolean, generationId: number, live: boolean,
  check: { readonly state: 'owed' | 'none' | 'passed'; readonly generationId: number | null } | null): boolean {
  if (check !== null && check.state === 'owed') return true;
  if (check !== null && live && !(check.state === 'passed' && check.generationId === generationId)) return true;
  return !proven;
}

/** One usage reading: the context's size in tokens and when the statusline wrote it (epoch ms). */
export interface CtxReading { readonly tokens: number; readonly at: number }

/** What proved a `degraded` generation late (wave 356): the card read the round followed and when the round passed. */
export interface LateProof { readonly readAt: number; readonly passedAt: number }

export interface ProbeSchedule {
  /** The graded round to feed the machine as `probes`, or null; a `degraded` generation's passed round, and a running one's
   *  later round (#5670), carries its proof. `unmeasured` names the start round of `probing` that was not measured. */
  readonly feed: { readonly passed: boolean; readonly lateProof?: LateProof } | { readonly unmeasured: string } | null;
  /** The round to open, or null: a spot or compaction round records the depth it opened at (the spot baseline), and a
   *  compaction round names the unanswered spot round it supersedes. */
  readonly open: { readonly kind: ProbeRoundKind; readonly depthTokens: number | null; readonly supersedes: string | null } | null;
  /** `renewalDue`'s `probe-failed` input: a mid-generation round failed, and the round after a re-read failed too. */
  readonly probeFailedUnfixed: Reading<boolean>;
}

const measured = <T>(value: T): Reading<T> => ({ kind: 'measured', value });

/** The context as it stands since the newest compaction (review 2068 F1): a fresh reading's tokens only when the reading is
 *  newer than the compaction's newest line, since the sidecar can hold the depth from before a compaction for up to
 *  `USAGE_FRESH_S`. Null when there is no such reading: none fresh, one older than the line, lines that were not read, or a
 *  compaction still in flight, whose end no reading can yet be newer than (review 2103 F2). A compaction round then records
 *  0, never the old depth, and a spot round opens none until a newer reading comes. */
export function ctxSinceCompaction(ctx: Reading<CtxReading>, compactedAt: Reading<number | null>, inFlight: Reading<boolean>): number | null {
  if (ctx.kind !== 'measured' || compactedAt.kind !== 'measured') return null;
  if (inFlight.kind !== 'measured' || inFlight.value) return null;
  return compactedAt.value === null || ctx.value.at > compactedAt.value ? ctx.value.tokens : null;
}
const answered = (rs: readonly RoundSummary[]): RoundSummary[] => rs.filter((r) => r.answeredAt !== null);
/** The card was read after `at`. */
const reReadAfter = (card: Reading<number | null>, at: number): boolean =>
  card.kind === 'measured' && card.value !== null && card.value > at;

/** `probe-failed` (§3.3.5: "a mid-generation fail a re-read does not fix makes a renewal due"): the newest graded compaction
 *  round failed and so did the one before it, which asked for the re-read. A spot round is not one: its question is about
 *  rows the card does not carry, so a re-read cannot fix it (slug probe-failed-reads-compaction-rounds). A newest round
 *  graded `unmeasured` leaves the answer unmeasured. */
export function probeFailedUnfixedOf(rounds: readonly RoundSummary[]): Reading<boolean> {
  const done = answered(rounds.filter((r) => r.kind === 'compaction'));
  const last = done[done.length - 1];
  if (last === undefined) return measured(false);
  if (last.verdict === 'unmeasured') return { kind: 'unmeasured', why: 'the newest compaction round could not be graded' };
  return measured(last.verdict === 'failed' && done[done.length - 2]?.verdict === 'failed');
}

/** A `probing` generation's start round for this step opens on this pass: no start round stands past the failed ones it counts
 *  (`probeRounds`), none of its rounds is open, and either no start round has failed yet or the card was read again after the
 *  failed one was answered. One rule for the lane (`probeSchedule`'s `probing` branch) and the probe door (`noRoundAnswer`, which
 *  answers `probe-not-yet-open` for `probing` only while it holds; wave 351, A), so the door says a round is about to open when
 *  the schedule would open it, bar the lane's empty-try memo: an empty start round over the snapshot that already failed its
 *  reads is remembered (`emptyTryKey`, `generationsLane.ts`), and later passes skip it until the probing deadline. The door does
 *  not read that memo. */
export function startRoundOpens(probeRounds: number, rounds: readonly RoundSummary[], cardReadAt: Reading<number | null>): boolean {
  const starts = rounds.filter((r) => r.kind === 'start');
  if (starts[probeRounds] !== undefined || rounds.some((r) => r.answeredAt === null)) return false;
  const prev = starts[probeRounds - 1];
  return probeRounds === 0 || (prev?.answeredAt != null && reReadAfter(cardReadAt, prev.answeredAt));
}

/** One generation's probe step this pass. */
export function probeSchedule(i: ProbeScheduleInput): ProbeSchedule {
  const probeFailedUnfixed = probeFailedUnfixedOf(i.rounds);
  const none: ProbeSchedule = { feed: null, open: null, probeFailedUnfixed };

  if (i.state === 'probing') {
    const target = i.rounds.filter((r) => r.kind === 'start')[i.probeRounds];
    if (target !== undefined) {
      if (target.verdict === 'passed' || target.verdict === 'failed') return { ...none, feed: { passed: target.verdict === 'passed' } };
      return target.verdict === 'unmeasured' ? { ...none, feed: { unmeasured: target.roundId } } : none;
    }
    return startRoundOpens(i.probeRounds, i.rounds, i.cardReadAt) ? { ...none, open: { kind: 'start', depthTokens: null, supersedes: null } } : none;
  }

  if (i.state === 'degraded') return lateProofSchedule(i, none);
  if (i.state !== 'active') return none;
  // #5670: the later check beside today's schedule. A check after a compaction opens first, over an unanswered later round; a
  // spot check waits while a later one is open or opens.
  const waiting = i.later === undefined ? undefined : i.rounds.find((r) => r.kind === 'start' && r.answeredAt === null);
  const today = runningSchedule(waiting === undefined ? i : { ...i, rounds: i.rounds.filter((r) => r !== waiting) }, none, probeFailedUnfixed);
  const later = i.later === undefined ? none : laterCheckSchedule(i, i.later, none);
  if (today.open?.kind === 'compaction') {
    return { ...today, feed: later.feed, open: { ...today.open, supersedes: waiting?.roundId ?? today.open.supersedes } };
  }
  return waiting !== undefined || later.feed !== null || later.open !== null ? later : today;
}

/** An `active` generation's checks after a compaction and on the spot. */
function runningSchedule(i: ProbeScheduleInput, none: ProbeSchedule, probeFailedUnfixed: Reading<boolean>): ProbeSchedule {
  const openRound = i.rounds.find((r) => r.answeredAt === null);
  if (openRound !== undefined && openRound.kind !== 'spot') return none;
  const depth = ctxSinceCompaction(i.ctx, i.compactedAt, i.compactionInFlight);
  const compaction = { ...none, open: { kind: 'compaction' as const, depthTokens: depth ?? 0, supersedes: openRound?.roundId ?? null } };
  const comps = answered(i.rounds.filter((r) => r.kind === 'compaction'));
  const lastComp = comps[comps.length - 1];
  const awaitingReRead = lastComp?.verdict === 'failed' && !(probeFailedUnfixed.kind === 'measured' && probeFailedUnfixed.value);
  const compactionDue = awaitingReRead ? reReadAfter(i.cardReadAt, lastComp.answeredAt!)
    : i.compactionsSince.kind === 'measured' && i.compactionsSince.value >= 1;
  if (compactionDue && !i.compactionStalled) return compaction;
  if (openRound !== undefined || i.idle.kind !== 'measured' || !i.idle.value || depth === null) return none;
  // A stalled compaction writes no mark, so while it is due the baseline counts only the marks asked since that compaction,
  // and is 0 with none (review 2103 F1, the ruling compaction-baseline-zero-without-a-newer-reading on this path too).
  const after = compactionDue && i.compactedAt.kind === 'measured' && i.compactedAt.value !== null ? i.compactedAt.value : null;
  const marks = i.rounds.filter((r) => (r.kind === 'spot' || r.kind === 'compaction') && (after === null || r.askedAt > after));
  const baseline = marks.length === 0 ? 0 : marks[marks.length - 1]!.depthTokens;
  if (baseline !== null && depth - baseline >= SPOT_PROBE_EVERY_TOKENS) return { ...none, open: { kind: 'spot', depthTokens: depth, supersedes: null } };
  return none;
}

/** The proof a passed later round carries: the card read it followed, and when it passed. */
const lateProofOf = (read: Reading<number | null>, r: RoundSummary): LateProof =>
  ({ readAt: read.kind === 'measured' && read.value !== null ? Math.min(read.value, r.askedAt) : r.askedAt, passedAt: r.answeredAt! });

/** The round was asked before the live check that is owed began to be, so it passes for nothing here (#5670). The order is the
 *  store's mark, never a comparison of times. One still open then can pay nothing either, so the next read's round takes its place. */
const spent = (later: ProbeScheduleInput['later'], r: RoundSummary): boolean => later?.owed === true && r.beforeDebt === true;
/** The time a read must be later than to be asked about: the last start round's answer, and the ask of the round it would close. */
const askedOver = (last: RoundSummary | undefined, open: RoundSummary | undefined): number =>
  Math.max(last?.answeredAt ?? -Infinity, open === undefined || open.kind === 'spot' ? -Infinity : open.askedAt);

/** A running generation's later check (#5670, spec 2026-12-26-renewal-checks-design.md section 2, "Later proof"): the late
 *  proof's path, from `active`. The newest start round that passed since the check was wanted verifies a generation that is not
 *  verified. Otherwise each read of the current card opens at most one round, once no round is open but a spot one or
 *  one the debt has spent, which it supersedes: the read must be newer than the answer of the last start round this generation
 *  had, and than the ask of the one it supersedes. A wrong answer, or one that
 *  was not measured, feeds nothing, and there is no time limit. */
function laterCheckSchedule(i: ProbeScheduleInput, later: NonNullable<ProbeScheduleInput['later']>, none: ProbeSchedule): ProbeSchedule {
  const starts = i.rounds.filter((r) => r.kind === 'start');
  const last = starts[starts.length - 1];
  if (!later.proven && last?.verdict === 'passed' && !spent(later, last)) return { ...none, feed: { passed: true, lateProof: lateProofOf(i.cardReadAt, last) } };
  const open = i.rounds.find((r) => r.answeredAt === null);
  if ((open !== undefined && open.kind !== 'spot' && !spent(later, open)) || i.cardReadCurrent !== true || later.stalled) return none;
  const read = i.cardReadAt.kind === 'measured' ? i.cardReadAt.value : null;
  if (read === null || !(read > askedOver(last, open))) return none;
  return { ...none, open: { kind: 'start', depthTokens: null, supersedes: open?.roundId ?? null } };
}

/** A `degraded` generation's late proof (wave 356): the same proof `probing` asks for, made in the stay. A start round opens once
 *  the session's conversation has read its current card in the stay and no round of it is open; the newest start round asked in
 *  the stay feeds `passed` once it passes, which the lane feeds as `late-proof` (`startPassedEvent`). A failed one feeds nothing
 *  (the generation stays degraded with its item) and another opens only after the card is read again after it was answered; so
 *  does one the renewal switch was changed over, or any that was asked before a live check began to be owed or was not measured while one is (#5670). Any other round
 *  that was not measured stops this path, as before. Rounds asked before the stay are an earlier walk's and count for nothing. */
function lateProofSchedule(i: ProbeScheduleInput, none: ProbeSchedule): ProbeSchedule {
  const since = i.degradedSince;
  if (since === undefined) return none;
  const read = i.cardReadAt;
  const readAt = read.kind === 'measured' && read.value !== null && read.value >= since && i.cardReadCurrent === true ? read.value : null;
  const starts = i.rounds.filter((r) => r.kind === 'start' && r.askedAt >= since);
  const last = starts[starts.length - 1];
  if (last !== undefined && !spent(i.later, last) && last.verdict === 'passed') {
    return { ...none, feed: { passed: true, lateProof: lateProofOf(read, last) } };
  }
  const open = i.rounds.find((r) => r.answeredAt === null);
  if (readAt === null || (open !== undefined && !spent(i.later, open))) return none;
  const again = last === open || last?.verdict === 'failed' || last?.verdict === 'passed' || (last?.verdict === 'unmeasured' && (last.switchChanged === true || i.later !== undefined));
  if ((last !== undefined && !again) || !(readAt > askedOver(last, open))) return none;
  return { ...none, open: { kind: 'start', depthTokens: null, supersedes: open?.roundId ?? null } };
}

/** The machine's event for a passed start round: `probes` passed, and in `degraded` the late proof (wave 356), carrying the card
 *  read that opened it and when it passed, for the settled item's words. So does a running generation's later round (#5670). */
export function startPassedEvent(state: GenerationState, proof: LateProof | undefined): GenEvent {
  return (state === 'degraded' || state === 'active') && proof !== undefined ? { kind: 'late-proof', readAt: proof.readAt, passedAt: proof.passedAt } : { kind: 'probes', passed: true };
}

/** What a round whose composition asked nothing does (#5670, spec 2026-12-26-renewal-checks-design.md section 2, which replaces
 *  wave 350's rule that the card read then stood as the proof). A start round with nothing fair to ask is `not-measured`: the card
 *  held nothing to recall, so nothing says whether the session knows it. One that failed reads made empty (`unmeasured`) is never
 *  folded into that: `wait-unmeasured`, nothing is fed and the generation waits for its time limit. A snapshot the lane could not
 *  read at all never reaches this: it composes nothing and is tried again on the next pass. Any other kind is `not-asked`: an
 *  empty compaction or spot round is not asked, as before. */
export type EmptyRoundAnswer = { readonly kind: 'not-measured' } | { readonly kind: 'wait-unmeasured' } | { readonly kind: 'not-asked' };
export function emptyRoundFeed(kind: ProbeRoundKind, unmeasured: boolean): EmptyRoundAnswer {
  if (kind !== 'start') return { kind: 'not-asked' };
  return unmeasured ? { kind: 'wait-unmeasured' } : { kind: 'not-measured' };
}

/** How long a start round stands unanswered before its notice is sent: one lane period. A session that follows its first
 *  prompt asks for its round at the door, which answers `probe-not-yet-open` until the round opens, and its client asks again
 *  every few seconds; one that did not, or gave up, is mailed. Not on the pass that opens it, so a session already waiting is
 *  not sent a notice that reaches it only after it answered (review 2149 F16 still holds for the opening pass). */
export const START_NOTICE_AFTER_MS = RENEWAL_LANE_PERIOD_MS;

/** The start probe race (wave 350): the round whose notice is due on this pass, or null. A `probing` generation's start round
 *  that is still unanswered `START_NOTICE_AFTER_MS` after it was asked. The renewal act sends it once a round (its memo) and
 *  the mail store queues none while one is outstanding, so this answers on every pass while it holds. */
export function startNoticeOf(state: GenerationState, rounds: readonly RoundSummary[], now: number, degradedSince?: number): string | null {
  // Wave 356: a `degraded` generation's late-proof round is announced too, a round of its stay only; and since #5670 a running
  // generation's later round, which nothing else would tell its session of. `degradedSince` is when it entered its state.
  if (state !== 'probing' && !((state === 'degraded' || state === 'active') && degradedSince !== undefined)) return null;
  const from = state === 'probing' ? -Infinity : degradedSince!;
  const open = rounds.find((r) => r.kind === 'start' && r.answeredAt === null && r.askedAt >= from);
  return open !== undefined && now - open.askedAt >= START_NOTICE_AFTER_MS ? open.roundId : null;
}

/** The snapshot a round of `kind` is drawn from: none for a spot round; the one the generation was carded with for a start
 *  round; and for a compaction round the newest snapshot the conversation read (review 2063 F2: a row that moved hours
 *  before the ask is not the session's to be failed on), the carded one when it has read none since, and unmeasured when
 *  that read failed, so the round waits. A `degraded` generation's late start round (wave 356, `late`) is drawn from the newest
 *  read too: the card its conversation read in the stay, which the schedule opened the round on, since a generation that
 *  degraded at `carded` never recorded the one it was carded with. So are a running generation's later round and the second
 *  start round of a `probing`, which each follow a re-read (#5670). */
export function roundSnapshotOf(kind: ProbeRoundKind, carded: string | null, newestRead: Reading<string | null>, late = false): Reading<string | null> {
  if (kind === 'spot') return measured(null);
  if (kind === 'start' && !late) return measured(carded);
  if (newestRead.kind !== 'measured') return newestRead;
  return measured(newestRead.value ?? carded);
}

/** What an empty try is remembered by (review 2063 F4): a start or compaction round's snapshot, or a spot round's 50k step
 *  and the count of the rows it was drawn from (`drawn`, its facts; review 2068 F5), so a composition with no question is
 *  not drawn and logged again until the key changes, and a new note or mail ends a spot round's skip. `drawn` is read only
 *  for a spot round: a start or compaction round is keyed by its snapshot, and its caller passes null. */
export function emptyTryKey(kind: ProbeRoundKind, snapshotId: string | null, depthTokens: number | null, drawn: CardFacts | null): string {
  if (kind !== 'spot') return `${kind}:${snapshotId ?? ''}`;
  const rows = (f: CardFacts['notes'] | CardFacts['mailOutstanding'] | undefined): number => (f?.kind === 'read' ? f.value.length : 0);
  return `spot:${Math.floor((depthTokens ?? 0) / SPOT_PROBE_EVERY_TOKENS)}:${rows(drawn?.notes) + rows(drawn?.mailOutstanding)}`;
}

/** The facts a spot round is drawn from: only the rows of this generation, the notes it wrote and the mail it was sent since
 *  `since` (the time it entered its state). Every other fact reads as an empty list in that scope: those rows are not this
 *  generation's to be asked about. Since #5670 the caller hands it the rows its newest card read showed, so it is never asked
 *  about one the card did not. */
export function spotFactsOf(sessionId: string, role: FleetRole, at: number, notes: readonly CardNote[], mail: readonly CardMail[],
  since: number): CardFacts {
  const read = <T>(value: T) => ({ kind: 'read' as const, value });
  return {
    sessionId, role, roleWhy: 'a spot round reads this generation\'s rows', at, runs: read([]), ledger: read([]), claims: read([]),
    intent: read(false), itemsRaised: read([]), mailOutstanding: read(mail.filter((m) => m.at >= since)), mailMore: false,
    notes: read(notes.filter((n) => n.at >= since)), checkpoint: read(null), history: read({ verb: 'ccrc history describe', node: null }), timers: read([]),
  };
}
