// L4 delivery, context C3 (Session Conversation): the renewal act's acts (Overlord spec §3.3.11 H12 and H13, §3.6 H2; W1a
// renewal act Task 4). `runRenewalActs` takes the acts a live generations pass planned (`generationsPass`'s `planned`) and
// carries them out through the `SessionHost` port, the system mail, the ledger and the store. It decides nothing: which
// acts a step asks for is `actsOfStep`'s, which try a `renew` is owed is `renewOwed`'s, and what `renew`'s answer means is
// `renewAnswerEvent`'s (all `renewalFeed.ts`, L1); what that answer does to the generation is `generationStep`'s.
//
// It is called ONLY while `continuity` is live: in shadow the pass records its steps and plans nothing (the caller's
// `continuity` check and the pass's `live` are the same read). Its store writes are the lane's own, made between the pass and
// the next one, on rows re-read after each await, so the lane stays the one synchronous writer of `continuity_generations`.
//
// RENEW IS IDEMPOTENT ON (generation, try). Before any retry (try 2 on) the receipt's second half is read: a start recorded
// since the generation's own start ends the retry (the next pass's start batch mints the next generation from it). Then
// the call is claimed in `continuity_renew_calls` BEFORE it is made, so neither a second pass nor a restart can make it again
// (slug renew-calls-claimed-first); a claim that was already taken is skipped. The checkpoint is sealed just before the call,
// with the handover note if one arrived (slug checkpoint-sealed-at-renew). The answer is recorded on the claim and fed to the
// machine as one event; a `renew` that step asks for is NOT made here: it is owed on the next pass, after its receipt read.
//
// THE CALL'S TURNS (wave 360, after the roll's D-7541 and D-7552). The claim and the seal run in one turn of the coordination
// serialiser and then the session's queue (`RenewTurns.locked`); that turn re-reads nothing, so they can land on a row a door
// ended while the act waited for the serialiser. The call runs in a turn of its own: on the session's queue only, or on the
// serialiser too for a role `renewCallHoldsSerialiser` (L1) names, the Overlord. In that same turn, just before the call (`lastCheck`),
// the registry's conversation is read, and then the generation row, this episode's claim rows, the session's recorded starts, the
// lane's place in them, the renewal switch and the count of its changes (#5670), all judged by `lastVerdict` (L1). The session's own
// state is not read (the roll's re-ask reads it: a send between the turns is left to ccd's `session-busy`). A held call
// is not made: its claim is answered `refused`, or `start-recorded` where a new conversation is there already, or taken back
// (`heldClaimOf`, L1) for three causes: the starts, or the registry, could not be read; a start of another conversation is stored that the
// lane has not judged; the registry names another conversation. The try is fed to the machine as a ccd refusal
// is when `heldCallFeeds` says so, keyed to the held try, so a generation that ended or moved to another try is left alone.
// The Overlord's two route writes go out before the claim, and the same check is made right before each (#6002, `beforeRenew`).
// So a door on the serialiser no longer waits for a coordinator's call, up to the runner's 300 s.
//
// Every line the acts type carries what it was planned for (`ActTarget.meant`), and is asked about again as the session's queue takes it
// up and right before every key (#6002, `lineOf`): one whose target changed or cannot be read stops there, for good. The registry's
// conversation is read again before each look at the pane, and a first prompt that it alone stopped stays owed.
//
// The first prompt is sent at most once, though it may take many looks: while it waits (#5670, `firstPrompt`) the lane plans it
// again at every pass, one `deliver` each. It re-reads its generation first and is typed only while that generation is still the
// live `carded` one, and not after the designation's own start typed it (wave 357). Every other act is single-shot: the card
// re-nudge is one `deliver` (a refusal is logged; `carded`'s own only follows a first prompt that was sent, `reminderWithheld`),
// the handover ask and the spot-probe notice are system mail that the mail store keeps from being queued twice while one is outstanding (the start round's notice too, which is also sent once a round
// in this process, its memo), and the degraded item is raised once per stay. D-9771: every degrade is noted and told to the
// session once a generation (`noticeDegrade`), and a plain degrade's operator item waits for the session's streak
// (`raiseStreakItem`), one a run; what follows is the per-stay rule a degrade after exit 6 and exit 6's own item keep: the
// lane plans it on every pass while the generation stays degraded and no item stands for this stay (review 2149 F3), and it
// is raised only while `renewalItemStanding` (L1) still answers none: no item for the generation was raised in this stay, in
// any state, and none of an earlier stay is still open or was closed during this one. So an item the operator ticked or
// dismissed, or the coordinator withdrew, is not raised again until the generation degrades anew, across restarts too
// (wave 352: the memo below is this process's alone, so before it a restart raised the answered item again). A generation
// the item cannot be raised for (no claimed programme, a role with none) is logged once per generation in this process.
import type { CoordStore } from '../coord/store.js';
import type { ItemReachOf } from '../coord/pushOutboxStore.js';
import { assembleCheckpoint, CHECKPOINT_RULINGS_MAX } from './checkpoint.js';
import { genExpectOf, genViewOf, type GenRow } from './continuityStore.js';
import { endsConversation, generationStep, type GenEvent } from './generationMachine.js';
import { GENERATIONS_LANE, handoverAskOwed, type ActTarget, type PlannedAct } from './generationsLane.js';
import { lineKindOf, lineStopWords, lineVerdict, scopeMarkVerdict, type LineMoment, type LineVerdict } from './lineTarget.js';
import {
  FIRST_PROMPT_OF_ROLE, RENUDGE_PROMPT_OF_ROLE, RESUME_PROMPT_OF_ROLE, RENEWAL_HANDOVER_SUBJECT, RENEWAL_ITEM_HOME, RENEWAL_MAIL_OF_ROLE, SPOT_PROBE_SUBJECT, actsOfStep, answerActs,
  firstPromptAsksGone, firstPromptWaits, firstPromptWaitWords, handoverInRenewal, leftPromptWaits, promptLeftInBox,
  itemAboutOf, itemWordsOf, renewAnswerEvent, itemProgrammeOf, renewalItemHead, renewalItemStanding,
  degradeItemOwed, degradeItemStands, degradeNoticeBody, degradeNoticeSubject, degradeStreakOf, degradeTakesStreak, degradedItemsToSettle,
  renewalItemKindOf, renewalSessionPrefix,
  type AnswerFed, type ItemAbout, type KillAfter, type RenewalAct, type SealWindow,
} from './renewalFeed.js';
import {
  ALL_STARTS, conversationVerdict, generationVerdict, heldCallAnswer, heldCallFeeds, heldClaimOf, lastVerdict, preCallVerdict, receiptOf, receiptVerdict, replacementVerdict, refusedBeforeCallEvent, renewalSwitchVerdict, renewCallHoldsSerialiser,
  waitLimitVerdict, type BeforeRenewAnswer, type HeldCall, type RenewGuard,
} from './renewalPreCall.js';
import { busyWaitOf, refusalText, refusalWaits } from './renewalRefusal.js';
import type { DeliverMore, RenewResult, SessionHost, StillMeant } from './sessionHost.js';
import type { SessionVerdict } from '../exec.js';
import type { RegistryUuidRead } from '../coord/incarnationRebindPolicy.js';
import type { AttemptAction, DesignationRead, SettleFact } from '../../../shared/overlord-designation.js';
import type { GenerationState } from '../../../shared/continuity.js';

/** The renewal item's title (`renewalItemHead`, by the item's kind and the answer it follows, and the reason). */
export const degradedItemTitle = (sessionId: string, n: number, why: string, item: { readonly about?: ItemAbout; readonly after?: KillAfter } = {}): string =>
  `${renewalItemHead(sessionId, n, item)}: ${why}`;

/** The store members the acts reach, declared by this consumer. */
export type RenewalActsCoord = Pick<CoordStore, 'liveGenerations' | 'stepGeneration' | 'setHoldOff' | 'claimRenewCall'
  | 'answerRenewCall' | 'renewCallsOf' | 'putCheckpoint' | 'liveNotes' | 'handoverOf' | 'checkpointedEntryOf' | 'renewEpisodeBefore' | 'rulingRowsOf' | 'itemsTitledFrom' | 'raiseItem'
  | 'moveItem' | 'bindingRunsOf' | 'run' | 'noteDegradeStay' | 'degradeStaysOf' | 'renewalSwitch' | 'holdFirstPrompt' | 'beginCardWindow' | 'firstPromptSent'
  | 'releaseRenewCall' | 'renewalScopeMark' | 'startsOf' | 'cardReadOfStart' | 'designationRead' | 'generationsCursor' | 'mailStoodSince'>;

/** The renew act's turns (wave 360), declared by this consumer: the wiring builds them from the coordination serialiser and the
 *  session's queue, and decides nothing (which role's call keeps the serialiser is `renewCallHoldsSerialiser`'s). */
export interface RenewTurns {
  /** The serialiser, then the session's queue: the claim and the seal. */
  locked<T>(sessionId: string, fn: () => Promise<T>): Promise<T>;
  /** The session's queue, behind the serialiser when `holdSerialiser`: the pre-call re-read and the call, in one turn. */
  call<T>(sessionId: string, holdSerialiser: boolean, fn: () => Promise<T>): Promise<T>;
}

export interface RenewalActsDeps {
  readonly coord: RenewalActsCoord;
  readonly host: SessionHost;
  /** Queue one system mail from the operator's role to a session; false when it was not queued (one is outstanding). */
  readonly mail: (toId: string, subject: string, body: string) => boolean;
  readonly now: () => number;
  readonly log: (line: string) => void;
  /** What this process already did once, kept by the caller across passes: an item raised for a generation's stay in its
   *  state, by its head and on its programme (wave 396), and a generation logged as having no programme to raise one on. A
   *  memo, never a decision's durable state. */
  readonly memo?: Set<string>;
  /** Write the session's `precompact` route field (the renewal hand-offs, Task 6), through `CCD_ARGV.routeSet`. Absent: the
   *  field is not written, and the act is skipped and logged. */
  readonly routePrecompact?: (sessionId: string, value: 'refuse' | 'allow') => Promise<PrecompactWrite>;
  /** The write-set step before each `renew` of the Overlord (designation B, plan Task 10): the route record's class, set and
   *  ordered list written again from the designation. Asked before the call is claimed; `ok: false` claims nothing and makes no
   *  call, and (wave 361) the try is fed to the machine keyed to that try (`refusedBeforeCallEvent`): a lasting refusal degrades
   *  the generation once, a passing one leaves it as it was, as a ccd refusal does (#5670). Never asked for another role. Absent: no step (a test,
   *  a box with no designation). */
  readonly beforeRenew?: (t: ActTarget, guard?: RenewGuard) => Promise<BeforeRenewAnswer>;
  /** Did the designation's own Restart type the Overlord's first prompt into this generation within its pending window (wave
   *  357, fix B and fix round 1, F3; `overlordStartSteps.ts#recordFirstPrompts`)? Then the mint's first prompt is not typed
   *  again. A Create types none (Overlord wave 392). Absent: never (a test, a box with no designation). */
  readonly designationPrompted?: (sessionId: string, genId: number) => boolean;
  /** Is the session itself there (#5670)? Asked when a look at the pane of a first prompt that waits answered `not-alive`. Only
   *  `gone` is gone: `unknown`, a throw, and no reader at all (a test) are not, so the prompt stays owed. */
  readonly sessionVerdict?: (sessionId: string) => Promise<SessionVerdict>;
  /** The conversation the registry names for a session now (#5670), asked in the call's own turn, right before each call. Absent: not
   *  asked (a test with no registry). */
  readonly registryUuid?: (sessionId: string) => Promise<RegistryUuidRead>;
  /** The renew act's turns (the header). Absent: each step runs as it is, in the same order (a test with no serialiser). */
  readonly turns?: RenewTurns;
  /** Plan M2-3: the wake's durable once-only record, a record-only feed notice keyed by `wakeKeyOf` (the idle nudge's record),
   *  read through `CoordStore.hasNotice`. `record` answers whether the notice was archived. Absent: no wake is typed. */
  readonly notice?: { has(sessionId: string, key: string): boolean; record(sessionId: string, key: string): boolean };
}

/** The deadline sweep's port (designation B, plan Task 7), declared by its consumer: the composition root builds it from the
 *  settle step (`settleLoads`, `settleFactOf`), the designation store's `failPending` and the one owed-stop drain, each on the
 *  coordination serialiser. `facts` is the read the lane's decider takes; the three acts are what it can answer. */
export interface OverlordAttemptPort {
  facts(): Promise<{ readonly read: DesignationRead; readonly settle: SettleFact }>;
  /** The settle step again, from the pending body's stored report; answers what the settle did. */
  resettle(sessionId: string, startId: number): Promise<{ readonly act: string }>;
  /** `failPending(id, outcome, at, true)`, then the drain; `changed` is false when it was no longer pending. */
  expire(sessionId: string, outcome: Extract<AttemptAction, { kind: 'expire' }>['outcome']): Promise<{ readonly changed: boolean }>;
  /** The owed-stop drain over these ids. */
  drain(ids: readonly string[]): Promise<{ readonly stopped: readonly string[]; readonly owed: readonly string[] }>;
}

/** The watcher's one port into the designation (designation B): the attempt port, and the write-set step bound as `beforeRenew`. */
export type OverlordLanePort = OverlordAttemptPort & {
  beforeRenew(sessionId: string, guard?: RenewGuard): Promise<BeforeRenewAnswer>;
  /** The start lane's pass (`coord/overlordStartPass.ts#startPassOf`; auto-start PR 2 Task 9 recorded only, PR 3 Task 8 acts): it
   *  records the pass and starts, rebinds, restarts or arms under the start consent. `itemReach` is the watcher's item reach, so the
   *  item its stop raises pushes once. Absent: no pass (a test port, a server with no consent store wired). */
  readonly startPass?: (itemReach?: ItemReachOf) => Promise<unknown>;
  /** The designation's own first prompts (wave 357, fix B), as `RenewalActsDeps.designationPrompted` reads them. Absent: none. */
  readonly designationPrompted?: (sessionId: string, genId: number) => boolean;
};

/** Run the start lane's pass once a generations sweep, after the attempt action, with the watcher's item reach. A pass that throws
 *  is logged in one line and never thrown, so the sweep goes on. */
export async function runOverlordStartPass(port: Pick<OverlordLanePort, 'startPass'>, log: (line: string) => void, itemReach?: ItemReachOf): Promise<void> {
  if (port.startPass === undefined) return;
  try {
    await port.startPass(itemReach);
  } catch (e) {
    log(`ccrc-server: overlord start lane: the pass failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Run the pass's one attempt action through the port, live only (the caller's `pass.live`), and log what it did, so each retry
 *  of a lost or stale settle is in the log (sandbox B's carried constraint). A port that throws is logged, never thrown. */
export async function runOverlordAttempt(port: OverlordAttemptPort, a: AttemptAction, log: (line: string) => void): Promise<void> {
  try {
    switch (a.kind) {
      case 'none': return;
      case 'resettle': {
        const r = await port.resettle(a.sessionId, a.startId);
        log(`ccrc-server: overlord attempt: settled ${a.sessionId} again from start ${a.startId}: ${r.act}`);
        return;
      }
      case 'expire': {
        const r = await port.expire(a.sessionId, a.outcome);
        log(`ccrc-server: overlord attempt: ${a.sessionId} ${r.changed ? 'failed' : 'was no longer pending at'} its deadline (${a.outcome})`);
        return;
      }
      case 'drain': {
        const r = await port.drain(a.ids);
        if (r.owed.length > 0) log(`ccrc-server: overlord attempt: ${r.owed.join(', ')} still owed a stop`);
        return;
      }
      default: { const never: never = a; return never; }
    }
  } catch (e) {
    log(`ccrc-server: overlord attempt: ${a.kind} failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** `routePrecompact`'s answers: written, refused by ccd, no answer, or a ccd with no `route` verb. */
export type PrecompactWrite =
  | { readonly kind: 'written' } | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'unreachable'; readonly detail: string } | { readonly kind: 'capability-missing' };

/** What one run of the acts did, by act. */
export interface ActsResult {
  readonly renewed: number; readonly delivered: number; readonly mailed: number; readonly raised: number;
  /** Renewal items settled by a late proof (wave 356). */
  readonly settled: number;
  readonly skipped: number; readonly failed: number;
}

/** Take every planned act, in order. Each act's failure is logged and counted; it never stops the others. */
export async function runRenewalActs(deps: RenewalActsDeps, planned: readonly PlannedAct[]): Promise<ActsResult> {
  const r = { renewed: 0, delivered: 0, mailed: 0, raised: 0, settled: 0, skipped: 0, failed: 0 };
  for (const p of planned) await actOnce(deps, p.target, p.act, r);
  return r;
}

/** One act whose failure is logged and counted, so it never stops the acts after it (a step's hold-off after its item). */
async function actOnce(deps: RenewalActsDeps, t: ActTarget, a: RenewalAct, r: Counts): Promise<void> {
  try {
    await act(deps, t, a, r);
  } catch (e) {
    r.failed += 1;
    deps.log(`ccrc-server: renewal: ${a.kind} for ${t.sessionId} n=${t.n} failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

type Counts = { renewed: number; delivered: number; mailed: number; raised: number; settled: number; skipped: number; failed: number };

async function act(deps: RenewalActsDeps, t: ActTarget, a: RenewalAct, r: Counts): Promise<void> {
  const say = (line: string): void => deps.log(`ccrc-server: renewal: ${t.sessionId} n=${t.n}: ${line}`);
  switch (a.kind) {
    case 'renew': return renew(deps, t, a.try, r, say);
    case 'first-prompt': return firstPrompt(deps, t, r, say);
    case 'renudge-card': {
      // Spec §10.3 (M2-2): only the first prompt carries a coordinator's next steps; the re-nudge asks for the card again.
      const line = lineOf(deps, t, `the ${a.kind}`);
      const d = await deps.host.deliver(t.sessionId, RENUDGE_PROMPT_OF_ROLE(t.role), undefined, line.stillMeant, line.more);
      if (line.stopped(r, say)) return;
      if (d.kind === 'sent') r.delivered += 1;
      else { r.failed += 1; say(`the ${a.kind} was not delivered (${d.kind === 'refused' ? d.reason : d.detail})`); }
      return;
    }
    case 'resume-work': {
      // D-9704: the role's carry-on line, typed once the probes passed; a role with none (the Overlord) is skipped.
      const prompt = RESUME_PROMPT_OF_ROLE[t.role];
      if (prompt === null) { r.skipped += 1; return; }
      const line = lineOf(deps, t, 'the carry-on line');
      const d = await deps.host.deliver(t.sessionId, prompt, undefined, line.stillMeant, line.more);
      if (line.stopped(r, say)) return;
      if (d.kind === 'sent') r.delivered += 1;
      else { r.failed += 1; say(`the carry-on line was not delivered (${d.kind === 'refused' ? d.reason : d.detail})`); }
      return;
    }
    case 'ask-handover': {
      // #6002: asked of the conversation the session runs now, here and again before every key of its line (`handoverQuestionOf`). One
      // not queued stays owed: the lane plans it again while its step stands. So another look can have queued it during this read.
      const named = await deps.registryUuid?.(t.sessionId);
      if (named !== undefined) {
        const v = conversationVerdict(deps.coord.startsOf(t.sessionId, ALL_STARTS), t.startId, named);
        if (!v.go) { r.skipped += 1; say(`the ${RENEWAL_HANDOVER_SUBJECT} mail was not queued: ${v.detail}`); return; }
        const now = reread(deps, t.genId);
        if (now.kind !== 'live' || !handoverAskOwed(deps.coord, now.g)) {
          r.skipped += 1; say(`the ${RENEWAL_HANDOVER_SUBJECT} mail was not queued: ${now.kind === 'unread' ? `the generation could not be read (${now.detail})` : 'its step has ended, or its request is out already'}`); return;
        }
      }
      return mailOnce(deps, t, RENEWAL_HANDOVER_SUBJECT, RENEWAL_MAIL_OF_ROLE[t.role].handover, r, say);
    }
    case 'spot-probe': return mailOnce(deps, t, SPOT_PROBE_SUBJECT, RENEWAL_MAIL_OF_ROLE[t.role].spotProbe, r, say);
    // The start probe race (wave 350): the lane plans it on every pass while the round stands unanswered (`startNoticeOf`), so
    // it is taken once a round in this process; one still outstanding says the same, so that round is not mailed later either.
    // The round is remembered only once the mail call returns, as `raiseDegraded` remembers its item: a write that throws is
    // logged failed and the next pass tries again (review 5311 F3).
    case 'start-probe': {
      const key = `start-probe:${t.genId}:${a.roundId}`;
      if (deps.memo?.has(key) === true) { r.skipped += 1; return; }
      mailOnce(deps, t, SPOT_PROBE_SUBJECT, RENEWAL_MAIL_OF_ROLE[t.role].spotProbe, r, say);
      deps.memo?.add(key);
      return;
    }
    case 'assemble-checkpoint': {
      const line = sealLine(seal(deps, t), '');
      if (line !== null) { r.failed += 1; say(line); }
      return;
    }
    case 'raise-item': return raiseDegraded(deps, t, a, r, say);
    case 'settle-item': return settleDegraded(deps, t, a, r, say);
    case 'set-hold-off': {
      const now = reread(deps, t.genId);
      if (now.kind === 'unread') { r.failed += 1; say(`the hold-off could not be set: the generation could not be read (${now.detail})`); return; }
      if (now.kind === 'gone') { r.failed += 1; say('the hold-off could not be set: the generation is no longer live'); return; }
      if (!deps.coord.setHoldOff(now.g.id, genExpectOf(now.g)).changed) { r.failed += 1; say('the hold-off could not be set'); }
      return;
    }
    // Plan M2-3 (spec §10.4): the continue nudge. It only types: `wakeOwed` decided it. The generation must still be the live one
    // in `active`, the notice is checked again, and it is recorded BEFORE the send (the idle nudge's order), so a restart never
    // types it twice; a send the host refuses (a running turn, an armed auto-continue) is logged, and the notice stands.
    case 'wake': {
      if (deps.notice === undefined) { r.skipped += 1; say('the continue nudge was not typed: no notice writer'); return; }
      const now = reread(deps, t.genId);
      if (now.kind !== 'live' || now.g.state !== 'active') { r.skipped += 1; say('the continue nudge was not typed: the generation is no longer the live active one'); return; }
      if (deps.notice.has(t.sessionId, a.key)) { r.skipped += 1; return; }
      if (!deps.notice.record(t.sessionId, a.key)) { r.failed += 1; say(`the continue nudge was not typed: its notice ${a.key} could not be recorded`); return; }
      const line = lineOf(deps, t, 'the continue nudge');
      const d = await deps.host.deliver(t.sessionId, 'renewal-continue-nudge', undefined, line.stillMeant, line.more);
      if (line.stopped(r, say)) return;
      if (d.kind === 'sent') r.delivered += 1;
      else { r.failed += 1; say(`the continue nudge was not delivered (${d.kind === 'refused' ? d.reason : d.detail})`); }
      return;
    }
    case 'precompact-field': {
      if (deps.routePrecompact === undefined) { r.skipped += 1; say('the precompact field was not written: no route writer'); return; }
      const w = await deps.routePrecompact(t.sessionId, a.value);
      if (w.kind !== 'written') {
        r.failed += 1;
        say(`precompact=${a.value} was not written (${w.kind}${'reason' in w ? `: ${w.reason}` : 'detail' in w ? `: ${w.detail}` : ''})`);
      }
      return;
    }
    default: { const never: never = a; return never; }
  }
}

/** The generation as it stands now: `live`, `gone` when it is no longer live, or `unread` when the store could not be read, which
 *  says nothing about the generation (wave 357 fix round 1, F4: one null for both put a false cause on an unreadable store). */
type Reread = { readonly kind: 'live'; readonly g: GenRow } | { readonly kind: 'gone' } | { readonly kind: 'unread'; readonly detail: string };
function reread(deps: RenewalActsDeps, genId: number): Reread {
  const rows = deps.coord.liveGenerations();
  if (!rows.ok) return { kind: 'unread', detail: rows.detail };
  const g = rows.rows.find((x) => x.id === genId);
  return g === undefined ? { kind: 'gone' } : { kind: 'live', g };
}

/** The conversation the registry names for a session, read before each look of a send (#6002): `beforeLook` for the sender, and `named`,
 *  what the newest of those reads said. One that threw has not named one. Absent where no registry is wired. */
export function namedBefore(read: RenewalActsDeps['registryUuid'], sessionId: string): { readonly beforeLook: () => Promise<void>; readonly named: () => RegistryUuidRead } | undefined {
  if (read === undefined) return undefined;
  let named: RegistryUuidRead = { kind: 'unmeasured', detail: 'it was not read' };
  return {
    beforeLook: async () => {
      try { named = await read(sessionId); } catch (e) { named = { kind: 'unmeasured', detail: e instanceof Error ? e.message : String(e) }; }
    },
    named: () => named,
  };
}

/** One line's question, for `deliver`'s `stillMeant` (#6002): `lineVerdict` (L1) over the raw rows, read anew at each moment it is
 *  asked, and over the registry's conversation as it was read right before the last look of that moment (`more`). `stopped` answers whether it
 *  said stop, and then has logged what became of the line and counted it: a target that changed before a character was typed is skipped,
 *  everything else failed. A line that stopped is never tried again, but for a first prompt the registry alone stopped: `byRegistry` has
 *  that stop's words, or null. `before`: an earlier look typed the line, and it is still in the box. */
function lineOf(deps: RenewalActsDeps, t: ActTarget, what: string, before = false): { readonly stillMeant: StillMeant; readonly more: DeliverMore;
  readonly byRegistry: () => string | null; readonly stopped: (r: Counts, say: (l: string) => void) => boolean } {
  let stop: { readonly at: LineMoment; readonly why: 'changed' | 'unread'; readonly detail: string; readonly by?: 'registry' } | null = null;
  const kind = lineKindOf(t.meant?.state ?? 'carded');
  const { coord } = deps;
  const beside = namedBefore(deps.registryUuid, t.sessionId);
  const now = (): LineVerdict => {
    try {
      return lineVerdict(t, kind, { row: reread(deps, t.genId), renewal: coord.renewalSwitch(), scope: coord.renewalScopeMark(), designation: coord.designationRead(),
        starts: coord.startsOf(t.sessionId, ALL_STARTS), judged: coord.generationsCursor(GENERATIONS_LANE), card: coord.cardReadOfStart(t.startId),
        ...(beside === undefined ? {} : { named: beside.named() }) });
    } catch (e) { return { stands: false, why: 'unread', detail: `a reading failed: ${e instanceof Error ? e.message : String(e)}` }; }
  };
  return {
    stillMeant: (at) => {
      const v = now();
      if (v.stands) return 'go';
      stop = { at, ...v };
      return 'stop';
    },
    more: beside === undefined ? {} : { beforeLook: beside.beforeLook },
    byRegistry: () => (stop?.by === 'registry' ? stop.detail : null),
    stopped: (r, say) => {
      if (stop === null) return false;
      const typed = stop.at === 'enter' || stop.at === 'enter-again';
      if (typed || stop.why === 'unread') r.failed += 1; else r.skipped += 1;
      say(`${what}: ${before && !typed ? `typed before and not submitted: its target changed (${stop.detail})` : lineStopWords(stop.at, stop.detail)}`);
      return true;
    },
  };
}

/** The memo's key for a first prompt that stopped for good while its wait could not be ended in the store (#6002). */
const droppedKey = (genId: number): string => `first-prompt-dropped:${genId}`;

/** The first prompt. Wave 357, fix B: it is typed only into the generation that is still the identity's live carded one (a later
 *  start may have ended it since the pass planned it), and never after the designation's own Restart typed it into the same
 *  session (X4). A Create types none (Overlord wave 392): this line is its body's first prompt.
 *  #5670: while no character of it was typed it waits (`firstPromptWaits`): behind a running turn, and behind whatever else refused
 *  it before its first key, a failed look included. The first such refusal stores the wait on the generation, later ones write
 *  nothing, and the lane plans it again at every look, a new server's too. (A pane that never shows a turn, as with remote control
 *  on, refuses nothing for one: a gate before live renewal.) A prompt that waited begins the card's window just before its first key.
 *  Five cases leave the window running with no key pressed here. In two nothing is owed: the session is measured gone, or the
 *  designation's own start typed the prompt. In two no key is tried and the prompt is lost, and the log says so, because nothing
 *  was stored of it yet: the generation cannot be read again for the first look, or the first wait cannot be written. The fifth takes
 *  two faults: the first key never starts or puts nothing in, whether the prompt had waited or not, and its wait then cannot be
 *  written, so the prompt is lost with its write still stored as begun. A server that dies between the mint and the first look's write
 *  leaves the prompt lost too, with no line.
 *  A first key that provably put nothing in (`typedNothing`) owes the prompt again from the time it was first owed, with no window,
 *  whether it waited before or not. Where that is not proven it is never typed again, and a server that dies between the key and
 *  this write leaves it so too.
 *  Every first prompt's write is stored as begun before its first key, and as sent only once the sender says so: the reminder follows
 *  a sent one alone (`reminderWithheld`).
 *  #6002: one whose target changed, or could not be read again, stops for good (`lineOf`), and its wait ends with it: the card's window
 *  begins then. Where that cannot be written either, this process remembers it (`droppedKey`) and writes it at a later look; a new server that finds the wait still
 *  stored plans the prompt afresh, against what it reads then.
 *  One that only the registry stopped, naming another conversation or none that could be read, stays owed from the time it was first
 *  held. With nothing of it in the box it is planned again. Typed into an empty box it stays there (`promptLeftInBox`), and a later look
 *  types nothing: it presses Enter where the whole box is exactly it and every check passes, and else ends the wait, with one line. */
async function firstPrompt(deps: RenewalActsDeps, t: ActTarget, r: Counts, say: (l: string) => void): Promise<void> {
  const now = reread(deps, t.genId);
  if (now.kind === 'unread') { r.failed += 1; say(`the first prompt was not typed: the generation could not be read (${now.detail})`); return; }
  if (now.kind === 'gone' || now.g.state !== 'carded') { r.skipped += 1; say('the first prompt was not typed: the generation is no longer the live carded one'); return; }
  const { g } = now;
  const waited = typeof g.promptWaitsSince === 'number';
  const window = (typing: boolean): boolean => deps.coord.beginCardWindow(g.id, genExpectOf(g), deps.now(), typing).changed;
  if (deps.designationPrompted?.(t.sessionId, t.genId) === true) {
    storeSent(deps, t, say);
    r.skipped += 1; say('the first prompt was not typed: the designation\'s own start sent it'); return;
  }
  // Its wait is ended as soon as the store takes it: until then nothing else gives this generation an end.
  if (deps.memo?.has(droppedKey(t.genId)) === true) { if (waited) window(false); r.skipped += 1; return; }
  let typed = false;
  const beforeTyping = (): 'go' | 'stop' => {
    typed = window(true);
    if (!typed) say('the first prompt was not typed: the card\'s window could not be written');
    return typed ? 'go' : 'stop';
  };
  const left = promptLeftInBox(g);
  const line = lineOf(deps, t, 'the first prompt', left);
  const d = await deps.host.deliver(t.sessionId, FIRST_PROMPT_OF_ROLE[t.role], beforeTyping, line.stillMeant, left ? { ...line.more, finish: true } : line.more);
  const ended = (): void => { if (waited && !typed && !window(false)) deps.memo?.add(droppedKey(g.id)); };
  const registry = line.byRegistry();
  if (registry !== null) {
    if (waited && !typed) { r.skipped += 1; return; }
    const inBox = typed && !(d.kind === 'refused' && d.takenBack === true);
    if (deps.coord.holdFirstPrompt(g.id, genExpectOf(g), g.promptWaitsSince ?? deps.now(), inBox).changed) {
      r.skipped += 1; say(`the first prompt waits${inBox ? ', typed and not submitted' : ''}: ${registry}`); return;
    }
    r.failed += 1; say(`the first prompt's wait could not be written${inBox ? ', and it was typed and not submitted' : ''} (${registry})`); return;
  }
  // #6002: a prompt that waited waits no more: it was for a moment that has passed, and planning it again would aim it at another.
  if (line.stopped(r, say)) { ended(); return; }
  if (d.kind === 'sent') { r.delivered += 1; storeSent(deps, t, say); return; }
  const gone = firstPromptAsksGone(d, typed) && await measuredGone(deps, t.sessionId);
  if (left) {
    if (leftPromptWaits(d, gone)) { r.skipped += 1; return; }
    ended(); r.failed += 1;
    say(`the first prompt was typed before and could not be submitted (${d.kind === 'refused' ? d.reason : d.detail}): it is not typed again`); return;
  }
  const stop = d.kind === 'refused' ? d.typeStop : undefined;
  if (firstPromptWaits(d, typed, gone)) {
    // One line as the wait begins, none at each look after it, and one a generation for first keys that put nothing in.
    if (waited && !typed) { r.skipped += 1; return; }
    if (deps.coord.holdFirstPrompt(g.id, genExpectOf(g), g.promptWaitsSince ?? deps.now()).changed) {
      r.skipped += 1;
      const said = `first-key:${g.id}`;
      if (stop === undefined || deps.memo?.has(said) !== true) say(`the first prompt waits: ${firstPromptWaitWords(d)}`);
      if (stop !== undefined) deps.memo?.add(said);
      return;
    }
    say('the first prompt\'s wait could not be written');
  } else if (waited && !typed) window(false);
  r.failed += 1;
  say(`the first-prompt was not delivered (${d.kind === 'refused' ? d.reason : d.detail}${stop === undefined ? '' : `, ${stop.line} line: ${stop.why}, look at the box: ${stop.look}`})`);
}

/** Store that the first prompt was sent (#5670), on its generation as it stands now: the go-live may have re-stamped the row while the
 *  prompt was typed. One that left its live `carded` walk meanwhile needs no reminder. Where it cannot be stored the prompt stays
 *  uncertain and no reminder follows it. */
function storeSent(deps: RenewalActsDeps, t: ActTarget, say: (l: string) => void): void {
  const now = reread(deps, t.genId);
  if (now.kind === 'gone' || (now.kind === 'live' && (now.g.state !== 'carded' || now.g.walk !== 'live'))) return;
  if (now.kind === 'unread' || !deps.coord.firstPromptSent(now.g.id, genExpectOf(now.g), deps.now()).changed) say('that the first prompt was sent could not be stored, so no reminder follows it');
}

/** Is the session measured gone (`RenewalActsDeps.sessionVerdict`)? A reading that failed is not. */
async function measuredGone(deps: RenewalActsDeps, sessionId: string): Promise<boolean> {
  try { return (await deps.sessionVerdict?.(sessionId))?.verdict === 'gone'; } catch { return false; }
}

async function renew(deps: RenewalActsDeps, t: ActTarget, tryN: number, r: Counts, say: (l: string) => void): Promise<void> {
  if (tryN > 1) {
    const receipt = await deps.host.receipt(t.sessionId, t.startId);
    if (receipt.kind === 'started') { r.skipped += 1; say(`try ${tryN} not made: start ${receipt.startId} is recorded`); return; }
    if (receipt.kind === 'unreadable') { r.skipped += 1; say(`try ${tryN} waits: the receipt could not be read (${receipt.detail})`); return; }
  }
  // Designation B (Task 10): the Overlord's route record is written again before the call is claimed; a refusal claims nothing.
  // Wave 361: the refused try is fed to the machine, keyed to that try as a held call is, so it never waits out the clearing
  // deadline and asks for another handover: a lasting refusal degrades once (its item carries the refusal's words), a passing
  // one leaves the generation as it was, as a ccd refusal does (#5670).
  if (t.role === 'overlord' && deps.beforeRenew !== undefined) {
    const w = await deps.beforeRenew(t, () => lastCheck(deps, t, tryN, false));
    if (!w.ok && w.held !== undefined) return heldTry(deps, t, tryN, w.held, null, r, say);
    if (!w.ok) {
      r.failed += 1;
      say(`try ${tryN} not made: ${w.step} refused before it${w.lasting ? ', lasting' : ''} (${w.detail})`);
      // #5670: a refusal that passes does not end a renewal that waits. Nothing was claimed, so the next pass asks again.
      const calls = w.lasting ? null : deps.coord.renewCallsOf(t.genId, t.episode);
      if (calls !== null && calls.ok && busyWaitOf(calls.calls) !== null) return;
      await feedEvent(deps, t, tryN, refusedBeforeCallEvent(w), undefined, r, say);
      return;
    }
  }
  const key = { generationId: t.genId, episode: t.episode, try: tryN };
  const turns = deps.turns;
  // 1. The claim and the seal, on the serialiser and the session's queue (the header).
  const claim = await (turns === undefined ? claimAndSeal(deps, t, key, say) : turns.locked(t.sessionId, async () => claimAndSeal(deps, t, key, say)));
  if ('held' in claim) return heldTry(deps, t, tryN, claim.held, null, r, say);
  if (!claim.ok) { r.failed += 1; say(`try ${tryN} not made: its claim could not be written`); return; }
  if (!claim.claimed) { r.skipped += 1; return; }
  // 2. The generation and the claim read again, then the call, in ONE turn of the session's queue (behind the serialiser only
  // for the role that keeps it), so whatever ran on either between the claim and here is seen beside the call.
  const callTurn = async (): Promise<{ readonly called: true; readonly answer: RenewResult } | { readonly called: false; readonly held: HeldCall }> => {
    const held = (await lastCheck(deps, t, tryN, true))();
    return held === null ? { called: true, answer: await deps.host.renew(t.sessionId, t.n) } : { called: false, held };
  };
  const turn = await (turns === undefined ? callTurn() : turns.call(t.sessionId, renewCallHoldsSerialiser(t.role), callTurn));
  if (!turn.called) return heldTry(deps, t, tryN, turn.held, key, r, say);
  const answer = turn.answer;
  // #5670: a refusal that waits is stored with its words and when it came: the renewal's first one begins its 10 minutes.
  const written = deps.coord.answerRenewCall(key, answer.kind,
    answer.kind === 'refused' && refusalWaits(answer) ? { cause: refusalText(answer), at: deps.now() } : undefined);
  if (!written.ok) say(`try ${tryN}'s answer (${answer.kind}) could not be recorded on its claim`);
  if (answer.kind === 'started') r.renewed += 1; else say(`try ${tryN}: ${answer.kind}${'reason' in answer ? ` (${refusalText(answer)})` : 'detail' in answer ? ` (${answer.detail})` : ''}`);
  // Review 5813 R3-3: the answer is fed first, and exit 6's own item is raised from what the feed wrote, never from a predicted
  // step, so a step the store refused or a generation that moved on is never described as a step taken.
  const fed = await feedAnswer(deps, t, tryN, answer, r, say);
  if (fed.kind === 'unread') r.failed += 1;
  for (const extra of answerActs(answer, answerFedOf(fed))) await actOnce(deps, t, extra, r);
}

/** The last checks before anything of this renewal goes out to ccd (#5670, #6002): the restart call, and for the Overlord each of the two
 *  route writes before it. The registry first, the one reading that is awaited; the answer then reads everything else and judges, with
 *  nothing awaited, so nothing it checked can change before what its caller sends next. `claimed`: the try's claim stands and is read too;
 *  the route writes come before the claim. */
async function lastCheck(deps: RenewalActsDeps, t: ActTarget, tryN: number, claimed: boolean): Promise<() => HeldCall | null> {
  const named = await deps.registryUuid?.(t.sessionId);
  return () => {
    const target = { ...t, try: tryN };
    const g = reread(deps, t.genId);
    const calls = deps.coord.renewCallsOf(t.genId, t.episode);
    const starts = deps.coord.startsOf(t.sessionId, ALL_STARTS);
    const v = lastVerdict({
      own: claimed ? preCallVerdict(target, g, calls) : generationVerdict(target, g),
      receipt: receiptVerdict(receiptOf(starts, t.startId)), replaced: replacementVerdict(starts, t.startId, deps.coord.generationsCursor(GENERATIONS_LANE)),
      renewal: renewalSwitchVerdict(deps.coord.renewalSwitch()), scope: scopeMarkVerdict(g.kind === 'live' ? g.g.begunUnder : null, deps.coord.renewalScopeMark()),
      limit: calls.ok ? waitLimitVerdict(calls.calls, deps.now()) : { go: true },
      conversation: named === undefined ? { go: true } : conversationVerdict(starts, t.startId, named),
    });
    return v.go ? null : v;
  };
}

/** A try that was held: no call goes out (fix round 1, F1, F4, F5). Its claim, where one stands (`key`), answers `refused` or is taken
 *  back, then the try is fed as a ccd refusal is, when the rule says so. One count for the act: failed when a read or a write failed on
 *  the way, else skipped. */
async function heldTry(deps: RenewalActsDeps, t: ActTarget, tryN: number, held: HeldCall, key: { generationId: number; episode: number; try: number } | null,
  r: Counts, say: (l: string) => void): Promise<void> {
  const claimOf = heldClaimOf(held);
  if (claimOf.kind === 'take-back') {
    // #5670: the starts or the registry could not be read, or another conversation is there, so this try is still there to make:
    // no failure, and the renewal's deadline ends the wait.
    say(`try ${tryN} waits: ${held.detail}`);
    if (key === null || deps.coord.releaseRenewCall(key).ok) { r.skipped += 1; return; }
    r.failed += 1; say(`try ${tryN}'s claim could not be taken back: it stays unanswered, and its deadline reads it as a lost answer`);
    return;
  }
  say(`try ${tryN} not made: ${held.detail}`);
  const written = key === null || deps.coord.answerRenewCall(key, claimOf.word).ok;
  if (!written) say(`try ${tryN}'s claim could not be answered: it stays unanswered, and its deadline reads it as a lost answer`);
  const fed = heldCallFeeds(held) ? (await feedAnswer(deps, t, tryN, heldCallAnswer(held), r, say)).kind : 'not-fed';
  if (held.why === 'unread' || !written || fed === 'unread' || fed === 'unwritten') r.failed += 1; else r.skipped += 1;
}

/** What feeding a try's answer did: fed, with the state the step wrote; moved on from the try, with the state the generation
 *  holds now (or `gone`); or not, because the generation could not be read, the machine took no step, or the step was not
 *  written. */
type Fed = { readonly kind: 'fed'; readonly next: GenerationState } | { readonly kind: 'moved'; readonly now: GenerationState | 'gone' }
  | { readonly kind: 'unread' | 'unchanged' | 'unwritten' };

/** The feed's outcome as exit 6's item reads it (`answerActs`, review 5833 F5): the three ways of not feeding that leave where
 *  the generation goes not known are one for it; a step written and a generation that moved on keep what was measured. */
const answerFedOf = (fed: Fed): AnswerFed => (fed.kind === 'fed' || fed.kind === 'moved' ? fed : { kind: 'unfed' });

/** Feed a try's answer to the machine, keyed to that try: the generation is read again, and only the same live try
 *  (`clearing`, the episode and the try) takes the answer's event. */
function feedAnswer(deps: RenewalActsDeps, t: ActTarget, tryN: number, answer: RenewResult, r: Counts, say: (l: string) => void): Promise<Fed> {
  return feedEvent(deps, t, tryN, renewAnswerEvent(answer), itemAboutOf(answer.kind), r, say);
}

/** A try's own generation, read again: only the same live try (`clearing`, the episode and the try) takes that try's events. */
type TryRead = { readonly kind: 'unread'; readonly detail: string } | { readonly kind: 'moved'; readonly now: GenerationState | 'gone' }
  | { readonly kind: 'here'; readonly g: GenRow };
function tryGeneration(deps: RenewalActsDeps, t: ActTarget, tryN: number): TryRead {
  const now = reread(deps, t.genId);
  if (now.kind === 'unread') return now;
  const g = now.kind === 'live' ? now.g : null;
  if (g === null) return { kind: 'moved', now: 'gone' };
  return g.state !== 'clearing' || g.enteredAt !== t.episode || g.attempts !== tryN ? { kind: 'moved', now: g.state } : { kind: 'here', g };
}

/** Feed one event of a try to the machine, keyed to that try (`feedAnswer`'s rule, and wave 361's refusal before the call). */
async function feedEvent(deps: RenewalActsDeps, t: ActTarget, tryN: number, event: GenEvent, about: ItemAbout | undefined, r: Counts,
  say: (l: string) => void): Promise<Fed> {
  const now = tryGeneration(deps, t, tryN);
  if (now.kind === 'unread') { say(`try ${tryN}'s answer was not fed: the generation could not be read (${now.detail})`); return { kind: 'unread' }; }
  if (now.kind === 'moved') { say(`try ${tryN}'s answer was not fed: the generation moved on`); return now; }
  const g = now.g;
  const step = generationStep(genViewOf(g, true), event);
  if (!step.changed) return { kind: 'unchanged' };
  if (!deps.coord.stepGeneration(g.id, genExpectOf(g), step.next, true, deps.now(), null, undefined, endsConversation(event, step.next) ? 'begins' : null).changed) { say(`try ${tryN}'s answer was not written`); return { kind: 'unwritten' }; }
  // The step's own acts (the release, the hold-off, the item); a retry's `renew` is owed on the next pass.
  for (const next of actsOfStep(step.actions, g.state, event, about)) await actOnce(deps, t, next, r);
  return { kind: 'fed', next: step.next.state };
}

/** The claim, and the seal once the claim is this call's: the renew act's first turn. Synchronous store work. */
function claimAndSeal(deps: RenewalActsDeps, t: ActTarget, key: { generationId: number; episode: number; try: number }, say: (l: string) => void):
  ReturnType<RenewalActsCoord['claimRenewCall']> | { readonly held: HeldCall } {
  // #6002: nothing is claimed for a renewal that began under another switch, or whose row cannot say.
  const g = reread(deps, t.genId);
  const began = g.kind === 'live' ? scopeMarkVerdict(g.g.begunUnder, deps.coord.renewalScopeMark()) : generationVerdict({ ...t, try: key.try }, g);
  if (!began.go && g.kind !== 'gone') return { held: began };
  const claim = deps.coord.claimRenewCall(key, deps.now());
  if (!claim.ok || !claim.claimed) return claim;
  const sealedLine = sealLine(seal(deps, t), ' before the renewal');
  if (sealedLine !== null) say(sealedLine);
  return claim;
}

/** What a seal did: stored the checkpoint; stored nothing because its window could not be read (`window-unread`, with the
 *  read's own detail: review 5622 F3, so a failed read is never reported as a failed write); or stored nothing for any other
 *  reason (`not-stored`: the write, or one of the three older reads, the notes, the handover note and the rulings, whose
 *  failures still fold into this, a carry of wave 358's note). */
type Sealed = { readonly kind: 'stored' } | { readonly kind: 'window-unread'; readonly detail: string } | { readonly kind: 'not-stored' };

/** Seal this generation's checkpoint (the lane is its one writer): the identity's live notes, this generation's handover
 *  note if one arrived, and for a coordinator its newest rulings. */
function seal(deps: RenewalActsDeps, t: ActTarget): Sealed {
  const notes = deps.coord.liveNotes(t.sessionId); // notes are keyed by session id (review 2349 F2)
  const handover = deps.coord.handoverOf(t.genId);
  const rulings = t.role === 'coordinator' ? deps.coord.rulingRowsOf(t.sessionId, CHECKPOINT_RULINGS_MAX) : { ok: true as const, rulings: [] };
  const window = sealWindow(deps, t);
  if (!window.ok) return { kind: 'window-unread', detail: window.detail };
  if (!notes.ok || !handover.ok || !rulings.ok) return { kind: 'not-stored' };
  const h = handover.handover !== null && handoverInRenewal(handover.handover.at, window.window) ? handover.handover : null;
  const cp = assembleCheckpoint({
    role: t.role, trigger: t.cls ?? 'hard',
    notes: notes.notes.map((n) => ({ id: n.id, at: n.at, kind: n.kind, key: n.key, waitsOn: n.waitsOn, next: n.next })),
    handover: h === null ? null : { n: h.n, dropped: h.dropped, note: h.note },
    rulings: rulings.rulings,
  });
  return deps.coord.putCheckpoint({ ...cp, generationId: t.genId, at: deps.now() }).ok ? { kind: 'stored' } : { kind: 'not-stored' };
}

/** The seal's log line when it stored nothing (`when` places it: '' at the step into checkpointed, ' before the renewal' in a
 *  renew), or null when it stored the checkpoint. */
function sealLine(s: Sealed, when: string): string | null {
  if (s.kind === 'stored') return null;
  return s.kind === 'window-unread'
    ? `the checkpoint was not sealed${when}: its window could not be read (${s.detail})`
    : `the checkpoint could not be stored${when}`;
}

/** The seal's window (wave 358): the walk's stored entry into `checkpointed`. A generation that entered it before migration 170
 *  stored none (`at: null`), and only then is the episode read, so an in-flight walk is judged as wave 357 judged it. */
function sealWindow(deps: RenewalActsDeps, t: ActTarget): { ok: true; window: SealWindow } | { ok: false; detail: string } {
  const entry = deps.coord.checkpointedEntryOf(t.genId);
  if (!entry.ok) return entry;
  if (entry.at !== null) return { ok: true, window: { kind: 'entry', at: entry.at } };
  const earlier = deps.coord.renewEpisodeBefore(t.genId, t.episode);
  return earlier.ok ? { ok: true, window: { kind: 'episode', earlier: earlier.episode } } : earlier;
}

function mailOnce(deps: RenewalActsDeps, t: ActTarget, subject: string, body: string, r: Counts, say: (l: string) => void): void {
  if (deps.mail(t.sessionId, subject, body)) r.mailed += 1;
  else { r.skipped += 1; say(`the ${subject} mail was not queued: one is outstanding`); }
}

/** Wave 356: a degraded generation that proved itself late settles its renewal item while the item is still open
 *  (`itemsToSettle`, L1): the server's `settle` (ccrc, to done), whose note is the proof. The item is looked up on the programme
 *  of the coordinator's newest claimed work run at the settle, the rule the raise and the standing check use; a claim that moved
 *  to another programme since the raise finds no item there, which is logged with the programme and the prefix (fix round 1,
 *  m2). `settle` by ccrc takes `open` and `checking` (the ledgers' move table), so it is `itemsToSettle`, open items only, that
 *  leaves a ticked item alone; the read and the move run back to back with no await between them, so nothing answers the item
 *  in between. The move is `moveItem`'s, the one writer. An item already answered or closed, and exit 6's item, are left as
 *  they are. A lost settle is not retried (F2): a crash between the step and this act, an unreadable run read, a moved claim
 *  or a refused move leaves an active generation with its item open, which one tap closes. */
function settleDegraded(deps: RenewalActsDeps, t: ActTarget, a: Extract<RenewalAct, { kind: 'settle-item' }>, r: Counts, say: (l: string) => void): void {
  if (RENEWAL_ITEM_HOME[t.role] === null) { r.skipped += 1; return; }
  const program = itemProgrammeOf(deps.coord, t);
  if (program === undefined) { r.skipped += 1; say('it proved itself late; it claims no programme that could be read, so no item was settled'); return; }
  let found = 0;
  // D-9771: the session's plain degrade items of every generation, so a later healthy renewal closes an earlier one's item.
  const prefix = renewalSessionPrefix(t.sessionId);
  const now = deps.now();
  for (const item of degradedItemsToSettle(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), t.sessionId)) {
    found += 1;
    const res = deps.coord.moveItem(item.id, 'settle', 'ccrc', { note: a.why }, now, { programmeHasOpenRun: true });
    if (res.ok) { r.settled += 1; say(`it proved itself late, so item ${item.id} was settled`); }
    else { r.skipped += 1; say(`it proved itself late; item ${item.id} was not settled (${res.why})`); }
  }
  if (found === 0 && a.quiet !== true) say(`it proved itself late; programme ${program} holds no open item titled "${prefix}…", so nothing was settled`);
}

/** D-9771: notes the stay (`noteDegradeStay`), and, when it is the generation's first, tells the session once, in the server log
 *  and by system mail (the channel the handover ask uses): the note is the notice's claim, written BEFORE the mail as a renew call
 *  is claimed before it is made, so a retry, a standing re-plan or a restart never sends a second notice for one generation. A
 *  crash between the note and the mail loses that notice; the streak still counts the stay. */
function noticeDegrade(deps: RenewalActsDeps, t: ActTarget, a: Extract<RenewalAct, { kind: 'raise-item' }>, stay: number, r: Counts,
  say: (l: string) => void): void {
  const noted = deps.coord.noteDegradeStay({ genId: t.genId, stayAt: stay, sessionId: t.sessionId, n: t.n, at: deps.now(), why: a.why });
  if (!noted.ok) { r.failed += 1; say(`degraded (${a.why}); the degrade could not be noted, so the session was not told`); return; }
  if (!noted.first) return;
  say(`degraded (${a.why}); the session is told once for generation ${t.n}`);
  mailOnce(deps, t, degradeNoticeSubject(t.n), degradeNoticeBody(t.role, t.n, a.why), r, say);
}

/** D-9771: a plain degrade's item, raised only once the session's streak owes it (`degradeItemOwed`, the role's `raiseAfter`),
 *  on the role's item programme, and only while no item stands for the streak (`degradeItemStands`): at most one open plain
 *  degrade item per session, and one a run. A role with no item home is told by the notice alone. */
function raiseStreakItem(deps: RenewalActsDeps, t: ActTarget, a: Extract<RenewalAct, { kind: 'raise-item' }>, stay: number, r: Counts,
  say: (l: string) => void): void {
  const home = RENEWAL_ITEM_HOME[t.role];
  if (home === null) { r.skipped += 1; return; }
  const read = deps.coord.degradeStaysOf(t.sessionId);
  if (!read.ok) { r.failed += 1; say(`degraded (${a.why}); its streak could not be read (${read.detail}), so no item was raised`); return; }
  const streak = degradeStreakOf(read.rows, { genId: t.genId, stayAt: stay, at: deps.now() });
  if (!degradeItemOwed(home.raiseAfter, streak)) { r.skipped += 1; return; }
  const program = itemProgrammeOf(deps.coord, t);
  if (program === undefined) {
    r.skipped += 1;
    const k = `none:${t.genId}`;
    if (deps.memo?.has(k) !== true) { deps.memo?.add(k); say(`${a.why}; it claims no programme that could be read, so no item was raised`); }
    return;
  }
  const prefix = renewalSessionPrefix(t.sessionId);
  if (degradeItemStands(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), t.sessionId, streak.since)) { r.skipped += 1; return; }
  const run = streak.stays === 1 ? '' : ` Its renewals have degraded ${streak.stays} times in a row since ${new Date(streak.since).toISOString()}, `
    + 'with no fresh conversation proven between, and the session was told of each degraded generation.';
  raiseRenewalItem(deps, t, a, home, program, deps.now(), run);
  r.raised += 1;
  say(`degraded ${streak.stays} time(s) in a row; the operator's item was raised on programme ${program}`);
}

/** One item of each head (`renewalItemHead`) per stay of a degraded generation, on the role's item programme (slug degraded-item-on-the-programme): an item
 *  that stands for the stay (`renewalItemStanding`), or one this process raised for it, is not raised again (the header). */
function raiseDegraded(deps: RenewalActsDeps, t: ActTarget, a: Extract<RenewalAct, { kind: 'raise-item' }>, r: Counts, say: (l: string) => void): void {
  // The stay is the generation's entry into the state it holds now (a degrade written by this run's `renew` included). A
  // generation gone or unread falls back to the target's episode alike: the stay only keys the memo and the note, and the store
  // check below asks the item rows themselves (F4: this caller takes both the same on purpose).
  // #5670: exit 6 in a renewal that left a failed generation in the failed stay it began from is that renewal's own news, so it is
  // keyed by the renewal: an item answered earlier in the same long stay never hides a later stopped unit.
  const held = reread(deps, t.genId);
  const stay = held.kind === 'live' && a.after !== 'still-failed' ? held.g.enteredAt : t.episode;
  // D-9771: every degrade is noted and told to the session once a generation; a plain one reaches the operator only on a streak.
  if (renewalItemKindOf(a) === 'degrade') noticeDegrade(deps, t, a, stay, r, say);
  if (degradeTakesStreak(a)) { raiseStreakItem(deps, t, a, stay, r, say); return; }
  // The head the item's title starts with keys both the memo and the store check (review 5833 F1): a degrade, a degrade after
  // exit 6 (the tail) and exit 6's own item each look for their own.
  const head = renewalItemHead(t.sessionId, t.n, a);
  // Arm 3's log line, once a generation and head (wave 399): keyed by the generation alone, a degrade's line held back exit 6's
  // own line for the same generation, and that line is the only place exit 6 is reported there.
  const once = (line: string): void => {
    const k = `none:${t.genId}:${head}`;
    if (deps.memo?.has(k) === true) return;
    deps.memo?.add(k);
    say(line);
  };
  const home = RENEWAL_ITEM_HOME[t.role];
  if (home === null) { r.skipped += 1; once(`${a.why}; no programme to raise an item on for role ${t.role}`); return; }
  const program = itemProgrammeOf(deps.coord, t);
  if (program === undefined) { r.skipped += 1; once(`${a.why}; it claims no programme that could be read, so no item was raised`); return; }
  // The memo is keyed by the programme as the store check below is (wave 396): a coordinator whose claim moved to another
  // programme within the stay is asked about the new programme's items, where the lane's standing check looks too, so the
  // memo skips only a raise that check would skip, and a restart, which loses the memo, raises nothing the memo held back.
  const raisedKey = `raised:${program}:${t.genId}:${stay}:${head}`;
  if (deps.memo?.has(raisedKey) === true) { r.skipped += 1; return; }
  const now = deps.now();
  // Match per kind (review 5813 R3-1, R3-2): a degrade looks for a degrade's item (its prefix covers one after exit 6 too), and
  // exit 6's own item for its own, so neither holds the other back. A degrade after exit 6 looks only for an item with its own
  // tailed head (review 5833 F1): an earlier stay's plain degrade item, still open, never hides exit 6.
  const prefix = head;
  if (renewalItemStanding(deps.coord.itemsTitledFrom(program, t.sessionId, prefix), prefix, stay)) { r.skipped += 1; return; }
  raiseRenewalItem(deps, t, a, home, program, now, '');
  deps.memo?.add(raisedKey);
  r.raised += 1;
}

/** The one raise of a renewal item, whichever rule owed it (D-9771): its title, its words by the act (`itemWordsOf`), and `run`,
 *  the streak's sentence when a run of degrades owed it ('' otherwise). */
function raiseRenewalItem(deps: RenewalActsDeps, t: ActTarget, a: Extract<RenewalAct, { kind: 'raise-item' }>,
  home: NonNullable<(typeof RENEWAL_ITEM_HOME)[keyof typeof RENEWAL_ITEM_HOME]>, program: string, now: number, run: string): void {
  const words = itemWordsOf(a, home);
  deps.coord.raiseItem({
    program, runId: null, raisedBy: t.sessionId, kind: 'do', title: degradedItemTitle(t.sessionId, t.n, a.why, a),
    why: `The renewal of ${t.sessionId} did not complete (${a.why}).${run} ${words.stands}`,
    how: [...words.how],
    options: null, neededBy: 'soon', soonLabel: home.soonLabel, secretSlot: null,
    // The ask list (collaboration spec §4.3, D-9315): an item with no action names its class; whether the session works is a
    // fact only the operator can check.
    operatorClass: 'O5',
  }, now, 'ccrc');
}
