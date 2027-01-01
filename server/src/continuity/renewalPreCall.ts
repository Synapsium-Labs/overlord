// L1, context C3 (Session Conversation): the renewal call's two decisions about its turn (Overlord wave 360, option D of
// wave 359's task note; the roll's D-7541 and D-7552 for the renewal). Pure: the act (`renewalActs.ts#renew`, L4) reads, and
// orders its reads and its call; these rules say whether the call keeps the coordination serialiser, and whether the
// generation and the claim it read just before the call are still the ones it claimed for, and (#5670) whether renewal is still
// switched on. Wave 361 adds the step before the
// claim, the Overlord's write-set (`RenewalActsDeps.beforeRenew`): which step refused, whether the refusal lasts, and the event
// that feeds it to the machine (`refusedBeforeCallEvent`).
import type { FleetRole } from '../../../shared/fleetRoles.js';
import type { RegistryUuidRead } from '../coord/incarnationRebindPolicy.js';
import type { GenEvent } from './generationMachine.js';
import { namedVerdict, unjudgedConversation, type StartRead } from './lineTarget.js';
import { busyWaitOf, type StoredCall } from './renewalRefusal.js';
import type { ReceiptRead } from './sessionHost.js';

/**
 * Does this role's renewal call keep the coordination serialiser across the call? Only the Overlord's (the coordinator's
 * ruling on wave 360's T1 question). Its designation doors (retire, rebind, restart, and the Settings writes of its set) act
 * on its body under the serialiser only, never on the body's session queue, so the serialiser is what keeps them from
 * racing ccd's roll of that body. Every other role's call runs on its session's queue alone: whatever else acts on its
 * process is on that queue too, or never waited for the serialiser (the stop and archive doors' ccd calls). Once the
 * designation's body acts take the body's queue, this answers false for the Overlord too.
 */
export const renewCallHoldsSerialiser = (role: FleetRole): boolean => role === 'overlord';

/** What the call claimed for: the target's generation, identity and session, and the renewal's episode and try. */
export interface PreCallTarget {
  readonly genId: number; readonly identity: string; readonly sessionId: string;
  readonly episode: number; readonly try: number;
}

/** The generation read in the call's own turn: live (its fields the rule compares), gone (no longer live), or unread. */
export type PreCallGeneration =
  | { readonly kind: 'live'; readonly g: {
    readonly id: number; readonly identity: string; readonly sessionId: string; readonly state: string;
    readonly enteredAt: number; readonly attempts: number;
  } }
  | { readonly kind: 'gone' }
  | { readonly kind: 'unread'; readonly detail: string };

/** The renewal's calls read in the same turn (`renewCallsOf` for the target's generation and episode), or unread. */
export type PreCallClaims =
  | { readonly ok: true; readonly calls: readonly { readonly try: number; readonly answer: string | null }[] }
  | { readonly ok: false; readonly detail: string };

/** The call goes ahead, or it does not, and why: `gone` and `moved` are the generation's, `claim` the claim row's, `off` the
 *  renewal switch's (#5670), `limit` a refused renewal's 10 minutes (#5670), `unread` a read that failed (never "unchanged").
 *  `started` and `receipt-unread` are the receipt's (#5670): a fresh start is recorded already, or the starts could not say.
 *  `replaced`: another conversation is there, by the registry or by a start the lane has not judged yet, and `registry-unread`:
 *  the registry could not say which one is there (#5670). */
export type PreCallVerdict =
  | { readonly go: true }
  | { readonly go: false; readonly why: 'gone' | 'moved' | 'claim' | 'off' | 'limit' | 'unread' | 'started' | 'receipt-unread' | 'replaced' | 'registry-unread'; readonly detail: string };

/**
 * The pre-call re-read's rule. The call goes ahead only when the generation is still live and is still the one the claim
 * was made on (same id, identity and session, `clearing`, the same episode and try: the after-call `reread`'s test, plus the
 * identity a go-live's restamp moves), and the claim for this try stands, still unanswered.
 */
export function preCallVerdict(t: PreCallTarget, gen: PreCallGeneration, claims: PreCallClaims): PreCallVerdict {
  const own = generationVerdict(t, gen);
  if (!own.go) return own;
  if (!claims.ok) return { go: false, why: 'unread', detail: `the claim could not be read (${claims.detail})` };
  const mine = claims.calls.find((c) => c.try === t.try);
  if (mine === undefined) return { go: false, why: 'claim', detail: `no claim stands for try ${t.try}` };
  if (mine.answer !== null) return { go: false, why: 'claim', detail: `try ${t.try} was already answered (${mine.answer})` };
  return { go: true };
}
/** That rule's first half, the generation alone: what the route writes before the claim are asked with (#6002), as no claim stands yet. */
export function generationVerdict(t: PreCallTarget, gen: PreCallGeneration): PreCallVerdict {
  if (gen.kind === 'unread') return { go: false, why: 'unread', detail: `the generation could not be read (${gen.detail})` };
  if (gen.kind === 'gone') return { go: false, why: 'gone', detail: 'the generation is no longer live' };
  const g = gen.g;
  if (g.id !== t.genId || g.identity !== t.identity || g.sessionId !== t.sessionId) {
    return { go: false, why: 'moved', detail: `the generation is now ${g.identity}'s on ${g.sessionId}` };
  }
  if (g.state !== 'clearing' || g.enteredAt !== t.episode || g.attempts !== t.try) {
    return { go: false, why: 'moved', detail: `the generation moved on (${g.state}, try ${g.attempts})` };
  }
  return { go: true };
}

/** The renewal switch as the same turn reads it (#5670): no call goes out once renewal is off, for any role, however long ago it was
 *  planned or claimed, and none while the switch cannot be read. */
export function renewalSwitchVerdict(read: 'live' | 'off' | 'unread'): PreCallVerdict {
  switch (read) {
    case 'live': return { go: true };
    case 'off': return { go: false, why: 'off', detail: 'renewal was switched off' };
    case 'unread': return { go: false, why: 'unread', detail: 'the renewal switch could not be read' };
    default: { const never: never = read; return never; }
  }
}

/** The scope the call was planned under, against the marker as the same turn reads it (#6002): a switch that went off and on again
 *  reads live, and what was planned before it is out of date all the same. A count that was not read, then or now, may have moved. */
export function scopeMarkVerdict(planned: number | null | undefined, now: { readonly ok: true; readonly mark: number } | { readonly ok: false; readonly detail: string }): PreCallVerdict {
  if (!now.ok) return { go: false, why: 'off', detail: `it could not be read whether renewal was switched since it was planned (${now.detail})` };
  if (planned === null || planned === undefined) return { go: false, why: 'off', detail: 'it was planned with no reading of the renewal switch\'s changes' };
  return planned === now.mark ? { go: true } : { go: false, why: 'off', detail: 'renewal was switched off and on again since it was planned' };
}

/** A session's starts, as the receipt reads them: every row of the session, in any order. */
export type ReceiptStarts =
  | { readonly ok: true; readonly rows: readonly StartRead[] }
  | { readonly ok: false; readonly detail: string };
/** Every start of a session, for `startsOf`'s limit: a window would hide the start the renewal is counted from, or a new one whose
 *  own report is old (#5670). */
export const ALL_STARTS = Number.MAX_SAFE_INTEGER;

/** The receipt's second half: the newest fresh conversation's start since the stored one, by id alone, never by time (#5670). Only
 *  a fresh conversation's own start counts (review 2149 F2): a compaction, a `/clear` and a resume are not the renewal's, and a
 *  resume of the conversation the renewal ended (exit 7's put-back, a concurrent wake) above all; a `startup` under that same uuid
 *  is not fresh either. Without the stored start there is nothing to tell a fresh one by, so that is unreadable, never "none". */
export function receiptOf(read: ReceiptStarts, sinceStartId: number): ReceiptRead {
  if (!read.ok) return { kind: 'unreadable', detail: read.detail };
  const from = read.rows.find((s) => s.id === sinceStartId);
  if (from === undefined) return { kind: 'unreadable', detail: `start ${sinceStartId} has no row` };
  let hit: (typeof read.rows)[number] | null = null;
  for (const s of read.rows) if (s.id > sinceStartId && s.source === 'startup' && s.uuid !== from.uuid && (hit === null || s.id > hit.id)) hit = s;
  return hit === null ? { kind: 'none' } : { kind: 'started', startId: hit.id, uuid: hit.uuid };
}

/** The receipt as the call's own turn reads it, for every try, the first included (#5670): the call may have waited its turn while
 *  the session was started anew, by this renewal's own lost call or by anyone. */
export function receiptVerdict(r: ReceiptRead): PreCallVerdict {
  switch (r.kind) {
    case 'none': return { go: true };
    case 'started': return { go: false, why: 'started', detail: `a start is recorded (start ${r.startId})` };
    case 'unreadable': return { go: false, why: 'receipt-unread', detail: `the receipt could not be read (${r.detail})` };
    default: { const never: never = r; return never; }
  }
}

/** Has another conversation replaced this one, by a start the lane has not judged (#5670)? The receipt knows only a `startup`: a
 *  `/clear` or a resume of another conversation is not this renewal's own, and still the lane ends the generation for it, so a call
 *  made now would restart a session that is new already. The call waits, its try not used up, until the lane has judged that start:
 *  then the generation has ended by the ordinary rule, or it stands and the call is made. Never read as the renewal having worked. */
export function replacementVerdict(starts: ReceiptStarts, sinceStartId: number, judged: { readonly ok: true; readonly lastStartId: number } | { readonly ok: false; readonly detail: string }): PreCallVerdict {
  const unread = (detail: string): PreCallVerdict => ({ go: false, why: 'receipt-unread', detail });
  if (!starts.ok) return unread(`the starts could not be read (${starts.detail})`);
  const from = starts.rows.find((s) => s.id === sinceStartId);
  if (from === undefined) return unread(`start ${sinceStartId} has no row`);
  if (!judged.ok) return unread(`the lane's place in the starts could not be read (${judged.detail})`);
  const other = unjudgedConversation(starts.rows, from, judged.lastStartId);
  return other === undefined ? { go: true } : { go: false, why: 'replaced', detail: `another conversation started (start ${other.id}), and it is not judged yet` };
}

/** Is the conversation the registry names now the one this renewal is to restart, the generation's own (#5670)? Asked of the two names
 *  alone: not of the lane's place in the starts, nor of any clock, nor of what the lane made of a start. It passes over one reported
 *  before the generation's own as late, and the session runs another conversation all the same. Another name, or none that could be
 *  read, makes no call: the try is not used up, it is never read as the renewal having worked, and the `clearing` deadline ends the
 *  wait as it ends any other. */
export function conversationVerdict(starts: ReceiptStarts, sinceStartId: number, named: RegistryUuidRead): PreCallVerdict {
  const own = starts.ok ? starts.rows.find((s) => s.id === sinceStartId) : undefined;
  if (own === undefined) return { go: false, why: 'receipt-unread', detail: `the conversation of start ${sinceStartId} could not be read` };
  const v = namedVerdict(own, named);
  return v.same ? { go: true } : { go: false, why: v.why === 'changed' ? 'replaced' : 'registry-unread', detail: v.detail };
}

/** The call's last checks, in the order their answers count: the generation and its claim, a start already recorded, the switch
 *  and its changes, the wait's limit, and last the three that cost the try nothing: starts that could not be read, another
 *  conversation's start that is not judged yet, and the conversation the registry names. */
export function lastVerdict(checks: { readonly own: PreCallVerdict; readonly receipt: PreCallVerdict; readonly renewal: PreCallVerdict; readonly scope: PreCallVerdict;
  readonly limit: PreCallVerdict; readonly replaced: PreCallVerdict; readonly conversation: PreCallVerdict }): PreCallVerdict {
  const { own, receipt, renewal, scope, limit, replaced, conversation } = checks;
  const started: PreCallVerdict = !receipt.go && receipt.why === 'started' ? receipt : { go: true };
  return [own, started, renewal, scope, limit, receipt, replaced, conversation].find((v) => !v.go) ?? { go: true };
}

/** A refused renewal's limit, asked again in the call's own turn (#5670): the call was planned before it, and can have waited in the
 *  queue past it. No call goes out at the limit or after it. */
export function waitLimitVerdict(calls: readonly StoredCall[], now: number): PreCallVerdict {
  const wait = busyWaitOf(calls);
  return wait === null || now < wait.until ? { go: true } : { go: false, why: 'limit', detail: 'its wait for the busy session is over' };
}

/** A call the rule held. */
export type HeldCall = Extract<PreCallVerdict, { go: false }>;

/**
 * The answer a held call records on its claim and feeds the machine: `renew`'s own `refused` ("nothing was touched", the
 * word ccd's exit 3 gives), so the claim never reads as a call whose answer was lost, and the try is fed as a refusal is,
 * `host-failed` before the first half (`renewAnswerEvent`). The word also covers "held before the call, no call made"
 * (wave 360 fix round 1, F5); the reason says which.
 */
export function heldCallAnswer(v: HeldCall): { readonly kind: 'refused'; readonly reason: string } {
  return { kind: 'refused', reason: `held before the call: ${v.detail}` };
}

/** What becomes of a held call's claim (#5670). `answer`: the word it is answered with, `refused` as `heldCallAnswer` says, or for
 *  a start that is recorded its own word, `start-recorded`: the call was not made because a new conversation is there, so nothing
 *  may read it as "the old one still runs" (`renewalFeed.ts#callsMayHaveEnded`). `take-back`: the starts or the registry could not be
 *  read, or another conversation is there, so the claim goes and the same try is there to make on a later pass; the renewal's
 *  deadline still ends that wait. */
export type HeldClaim = { readonly kind: 'answer'; readonly word: 'refused' | 'start-recorded' } | { readonly kind: 'take-back' };
export function heldClaimOf(v: HeldCall): HeldClaim {
  if (v.why === 'receipt-unread' || v.why === 'replaced' || v.why === 'registry-unread') return { kind: 'take-back' };
  return { kind: 'answer', word: v.why === 'started' ? 'start-recorded' : heldCallAnswer(v).kind };
}

/**
 * Is a held call's try fed to the machine (wave 360 fix round 1, F1, the coordinator's ruling (a))? A read that could not
 * be made and a row that moved are: the feed re-reads the generation and feeds only the same live try (`clearing`, the
 * episode and the try the claim was made on), so a hold costs the try no more than a ccd refusal does, and a generation that
 * ended or moved to another try is left alone there. A generation gone from the live rows (retired, ended) is never fed, and
 * neither is a claim that is not this try's unanswered one: that try's answer is not this act's to give. Nor is a call held because
 * renewal is off (#5670): the lane's next pass ends that walk as switched off (`disarmed`). If renewal is on again by then, the
 * walk waits for its `clearing` deadline, which finds nothing ended. Nor is one held at the wait's limit (#5670): the lane's next
 * pass stops that renewal, in its one place. Nor one the receipt held (#5670): a recorded start is the next generation's, by the
 * lane's ordinary mint, and starts that could not be read, or that the lane has not judged, say nothing of the try. Nor one the
 * registry held (#5670): another conversation there, or none that could be read, says nothing of it either.
 */
export const heldCallFeeds = (v: HeldCall): boolean => v.why === 'unread' || v.why === 'moved';

// ── The step before the claim (wave 361) ─────────────────────────────────────────────────────────────────────────────

/** The steps of the Overlord's write-set before a renew call (`overlordRoutes.ts#overlordLanePortOf`), each with its words: the
 *  account facts read, the designation's set (`renewalSetOf`), then the route record's set and class writes, or (#6002) the check
 *  before either of those, which held the renewal. A `Record`, so a
 *  new step is a compile error until it has its words. */
export const BEFORE_RENEW_STEP_WORDS = {
  facts: 'the account facts could not be read',
  designation: 'the designation gave no set to write',
  'set-write': 'the set was not written',
  'class-write': 'the model class was not written',
  'renewal-held': 'the renewal was held before a write',
} as const;
export type BeforeRenewStep = keyof typeof BEFORE_RENEW_STEP_WORDS;
/** Whether a word is one of those steps: the guard the coordination code census admits them through (a step rides the
 *  write-set's answer and the act's log line, never a mail or run code). Derived from the map, so it never drifts. */
export const isBeforeRenewStep = (tok: string): tok is BeforeRenewStep => Object.prototype.hasOwnProperty.call(BEFORE_RENEW_STEP_WORDS, tok);

/** The write-set's answer: written, or which step refused, its detail, and whether the refusal lasts (`lasting`): no retry
 *  heals it until the operator or the designation changes (no Overlord bound or another bound, a set that does not spell, an
 *  empty ordered list, a write ccd refused). A refusal that does not last is a read that failed or a write whose answer was
 *  lost, which the next renewal may find healed. `held` (#6002, the step `renewal-held` alone): why the renewal is not meant any more, and
 *  the try is treated as a held call, never fed as a refusal. */
export type BeforeRenewAnswer =
  | { readonly ok: true }
  | { readonly ok: false; readonly step: BeforeRenewStep; readonly detail: string; readonly lasting: boolean; readonly held?: HeldCall };
export type BeforeRenewRefusal = Extract<BeforeRenewAnswer, { ok: false }>;
/** Asked right before each of those writes (#6002): waits for the reading that takes time, and answers the check itself, to be called with
 *  nothing awaited between it and the write. Null: still meant. */
export type RenewGuard = () => Promise<() => HeldCall | null>;

/** Does a refused route write last? A write ccd answered and refused, or one the deployed ccd cannot make, does; one whose call
 *  did not run or whose answer was lost (`lost`, `overlordBody.ts#setRoute`) does not. */
export const writeRefusalLasts = (a: { readonly lost?: true }): boolean => a.lost !== true;

/** The refusal's words, which the degraded item carries: the step and its detail. */
export const beforeRenewWords = (r: BeforeRenewRefusal): string =>
  `the renewal was refused before its call: ${BEFORE_RENEW_STEP_WORDS[r.step]} (${r.detail})`;

/**
 * The machine's event for a try the write-set refused, which the act feeds keyed to that try, as it feeds a held call: a
 * lasting refusal degrades the generation once; a passing one ends as a ccd refusal does, before the first half, so the
 * generation is as it was (#5670).
 */
export const refusedBeforeCallEvent = (r: BeforeRenewRefusal): GenEvent =>
  ({ kind: 'refused-before-call', lasting: r.lasting, why: beforeRenewWords(r) });
