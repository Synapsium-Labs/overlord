// L1, context C3 (Session Conversation): `generationStep`, the generation machine (Overlord spec §3.3.11, H12, Table
// 3.3.11a, "The receipt has two halves", `degraded`). Pure: what each event does to one generation's view, and which
// acts the renewal lane should take for it. The lane owns the row and its compare-and-set; the deadline is a stored
// column the lane reads through the `Clock` port and reports here as a `deadline` event. Each deadline is set once, on
// entry, and the work of a state fits inside it (the coordinator's ruling, slug deadline-set-once-rounds-fit-inside):
// `carded`'s one re-nudge comes at its nudge point (`CARDED_NUDGE_AT_MS`, a second column set once on entry), and
// `probing`'s second round follows a failed first one, both inside their state's own seconds.
//
// The same machine for every long-lived role (C49, C50). Any event a state does not name is ignored: the same view, no
// action. So `active` is reached only through a proven generation: from `probing` after a matching card read and a
// passed round, or by `back()` for a generation that was proven before its renewal began. `ended` is terminal. The
// operator's Renew now reaches the machine as a hard `due` (`renewalDue`'s `operator` row); the machine has no event of its
// own for it (wave 354 retired the unsent `renew-now`).
//
// #5670 (spec 2026-12-26-renewal-checks-design.md section 2) adds one way into `active` that proves nothing: a start check that
// was not measured (`probes-unmeasured`) leaves the generation running and NOT VERIFIED, `active` with `proven` false and the
// reason's word on `notVerified`. Only a later proof (`late-proof`) verifies it. Section 3 adds the other: a renewal that stops
// early puts the generation back as it was (`undo`), whether that was verified, not verified or failed.
import type { GenerationState, TriggerClass } from '../../../shared/continuity.js';
import type { NotVerifiedWord } from '../../../shared/sessionGeneration.js';

export type GenEvent =
  | { readonly kind: 'due'; readonly cls: TriggerClass }       // from active, or from degraded when hard
  | { readonly kind: 'drained' }                                // no reader running, deliveries held
  | { readonly kind: 'handover' }                               // the handover note arrived
  | { readonly kind: 'host-ended' }                             // the receipt's first half: the old conversation ended
  // `afterEnd` false: the call stopped before the restart, so the renewal is over and the generation is as it was (#5670).
  // `cannot`: the host cannot renew at all. That is no passing refusal, so it fails the renewal, as before.
  | { readonly kind: 'host-failed'; readonly afterEnd: boolean; readonly cannot?: true }
  | { readonly kind: 'host-gave-up' }                           // after the first half, and no retry can help (ccd's wake-failed)
  | { readonly kind: 'started'; readonly resumed: boolean }     // a SessionStart that is not a compaction
  | { readonly kind: 'card-read'; readonly hashMatches: boolean }
  | { readonly kind: 'probes'; readonly passed: boolean }
  // #5670: the start check was not measured, and no answer of this `probing` was wrong. `why` is the reason's word.
  | { readonly kind: 'probes-unmeasured'; readonly why: NotVerifiedWord }
  | { readonly kind: 'nudge-due' }                              // carded's nudge point passed (set once on entry)
  | { readonly kind: 'deadline' }                               // the state's stored deadline passed (set once on entry)
  | { readonly kind: 'disarmed' }                               // the row was switched off while this live walk was in flight
  // Wave 356: the conversation the renewal would have ended still runs in the process that ran before this `clearing` began
  // (`ccd hibernate --roll --fresh` always replaces the process), so no try of it ended the conversation, whatever answer was
  // lost (`renewalFeed`'s re-measure at the clearing deadline).
  | { readonly kind: 'host-kept' }
  // #5670: ccd refused the restart because the session is busy (`renewalRefusal.ts#refusalWaits`): nothing was touched, and another
  // try is owed once the session is idle. The wait's limit is the state's deadline, moved by the lane (`keepClearingDeadline`).
  | { readonly kind: 'host-busy' }
  // Wave 356: a `degraded` generation proved itself late: its conversation read its current card and passed a start round, both
  // after it degraded (`probeSchedule`'s `degraded` branch decides it, after a matching card read only). The two times are the
  // proof's, for the words the settled item carries; the machine reads neither.
  | { readonly kind: 'late-proof'; readonly readAt: number; readonly passedAt: number }
  // Wave 361: a try refused before its call (the Overlord's write-set step, `renewalPreCall.ts#refusedBeforeCallEvent`), keyed to
  // that try by the feed. `lasting`: no retry heals the cause until the operator or the designation changes it, so the
  // generation degrades once; otherwise it ends as a ccd refusal does (`host-failed` before the first half). `why` is the
  // refusal's words for the item the degrade raises; the machine reads only `lasting`.
  | { readonly kind: 'refused-before-call'; readonly lasting: boolean; readonly why: string };

export interface GenView {
  readonly state: GenerationState;
  /** `renew` calls in this `clearing`: one per try. */
  readonly tries: number;
  readonly cls: TriggerClass | null;
  /** `carded` re-nudged its card once already (at its nudge point). */
  readonly renudged: boolean;
  /** Probe rounds that failed in this `probing` (0 or 1): the count of failed rounds, not of rounds opened. */
  readonly probeRounds: number;
  /** The receipt's first half came in this `clearing`: the old conversation ended. */
  readonly hostEnded: boolean;
  /** This generation has read its card and passed a round (or was already working when the machine began). It does
   *  not outlive the conversation: a renewal that degrades after the receipt's first half leaves it false (review
   *  1912, F5). */
  readonly proven: boolean;
  /** Why a running generation is not verified (#5670); absent for every other view. It rides an unproven `active` and the walk
   *  that leaves it, and every edge that proves the generation or degrades it drops it. */
  readonly notVerified?: NotVerifiedWord;
  /** A proof is stored that does not count while renewal is live: a rehearsal's, or one whose origin is unknown (#5670,
   *  `proofCounts`). `proven` is then false, and the walk only carries this, so one that stops early leaves the stored proof as it
   *  was. Every edge that proves the generation or degrades it drops it. */
  readonly uncounted?: true;
  /** The walk left a failed stay (`degraded`), so one that stops early goes back to that same stay (#5670). The step back to it
   *  still carries this, so the store restores the stay's own time; a generation at rest does not. */
  readonly wasFailed?: true;
}

/** Who made a generation's stored proof, or the mark that says it is not verified (#5670): a check while renewal was live, or a
 *  rehearsed one. */
export type CheckedBy = 'live' | 'rehearsal';

/** Does a generation's stored proof count (#5670)? With renewal off, any does, as before. While renewal is live, only a proof a live
 *  check made: a rehearsal's does not, nor does one with no record of its origin or a word this build does not know. */
export function proofCounts(r: { readonly proven: boolean; readonly provenBy?: string | null }, live: boolean): boolean {
  return r.proven && (!live || r.provenBy === ('live' satisfies CheckedBy));
}

/** What a generation's row says of its checks (#5670): the proof and who made it, the mark and who made it. A null or unknown
 *  origin is one nothing here vouches for. */
export interface CheckRecord {
  readonly proven: boolean; readonly provenBy: string | null; readonly notVerified: string | null; readonly notVerifiedBy: string | null;
}

/** Why a RUNNING generation is not verified (#5670), or null: the mark it carries, else, while renewal is live, that no live check
 *  proved it. With renewal off a generation with no mark reads as before. The fleet frame and the readiness word both ask it. */
export function notVerifiedOf(r: Pick<CheckRecord, 'proven'> & Partial<CheckRecord> & { readonly state: GenerationState }, live: boolean): string | null {
  if (r.state !== 'active') return null;
  return r.notVerified ?? (live && !proofCounts(r, true) ? 'no-live-check' satisfies NotVerifiedWord : null);
}

/** The row's record after a step of a `live` or a rehearsed walk (#5670). A proof the view only carries (`uncounted`), one that
 *  counted already, and a live check's proof under a rehearsal keep their record as it was: a rehearsal never writes over what a
 *  live check said. A mark carried through a walk keeps its maker too, and a rehearsed pass clears only a mark a rehearsal made. */
export function checkRecordAfter(was: CheckRecord, next: GenView, live: boolean): CheckRecord {
  const by: CheckedBy = live ? 'live' : 'rehearsal';
  const kept = next.uncounted === true || (next.proven && proofCounts(was, live)) || (!live && proofCounts(was, true));
  const proof = kept ? { proven: was.proven, provenBy: was.provenBy } : { proven: next.proven, provenBy: next.proven ? by : null };
  const word = next.notVerified ?? null;
  const stands = was.notVerified !== null && (live ? word === was.notVerified
    : !(next.proven && was.notVerifiedBy === ('rehearsal' satisfies CheckedBy)));
  return { ...proof, ...(stands ? { notVerified: was.notVerified, notVerifiedBy: was.notVerifiedBy }
    : { notVerified: word, notVerifiedBy: word === null ? null : by }) };
}

/** `wake-if-work` (spec §10.4, plan M2-3) is on every edge into `active` and on no other: passed probes, a check that could not be
 *  measured, a late proof, and a renewal that did not happen (`undo`), whether or not the generation was proven. The
 *  machine only names it: the lane owes the continue nudge for the stay it starts, keyed by the stay's entry time (D-9724), and `renewalFeed.ts#wakeOwed` decides it on each pass while the stay lasts. */
export type GenAction = 'hold-deliveries' | 'release-deliveries' | 'assemble-checkpoint' | 'ask-handover' | 'renew'
  | 'renudge-card' | 'start-probes' | 'raise-item' | 'set-hold-off' | 'mint-next' | 'end-this' | 'settle-item' | 'resume-work'
  | 'wake-if-work';

/** `changed`: the next view differs from the view stepped, in any field (a step can keep the state and change a counter:
 *  `carded`'s re-nudge, `clearing`'s receipt and retries, `probing`'s second round). The lane writes every changed step and
 *  only those (the coordinator's ruling F5 on review 2023). */
export interface GenStep { readonly next: GenView; readonly actions: readonly GenAction[]; readonly changed: boolean }

/** A working generation, outside any renewal. */
export const GEN_ACTIVE: GenView = { state: 'active', tries: 0, cls: null, renudged: false, probeRounds: 0, hostEnded: false, proven: true };
/** A generation as a start mints it: at `carded`, not yet proven, its deliveries held until it is `active`. */
export const GEN_MINTED: GenView = { ...GEN_ACTIVE, state: 'carded', proven: false };

/** A step before `changed` is measured: `generationStep` measures it once, on the whole view. */
type Move = Omit<GenStep, 'changed'>;
const same = (g: GenView): Move => ({ next: g, actions: [] });
const to = (g: GenView, state: GenerationState, actions: readonly GenAction[], over: Partial<GenView> = {}): Move =>
  ({ next: { ...g, ...over, state }, actions });

/** Into `draining`, from `active` or `degraded`. */
const drain = (g: GenView, cls: TriggerClass, from: Pick<GenView, 'wasFailed'> = {}): Move =>
  to(g, 'draining', ['hold-deliveries'], { cls, tries: 0, renudged: false, probeRounds: 0, hostEnded: false, ...from });

/** Into `degraded`: one operator item, on every step into it (review 1912, F1; one open item per generation is the
 *  renewal act's to keep, not the machine's). After the receipt's first half the old conversation has ended, so the
 *  generation is no longer proven (F5). */
const degrade = (g: GenView): Move =>
  to({ ...GEN_ACTIVE, proven: g.proven && !g.hostEnded }, 'degraded', ['release-deliveries', 'raise-item']);

/** A renewal that stopped before the restart (#5670, spec 2026-12-26-renewal-checks-design.md section 3): its conversation did not
 *  change, so there is no new result, and the generation is what it was, with the mark and the uncounted proof it carried. A failed
 *  one goes back to the stay it left, with no new item; any other back to `active`, proven or not. The usual hold-off applies. */
const undo = (g: GenView): Move => {
  const was: GenView = { ...GEN_ACTIVE, proven: g.proven, ...(g.proven || g.notVerified === undefined ? {} : { notVerified: g.notVerified }),
    ...(g.proven || g.uncounted === undefined ? {} : { uncounted: g.uncounted }) };
  return g.wasFailed === true && !g.proven ? to({ ...was, wasFailed: true }, 'degraded', ['release-deliveries', 'set-hold-off'])
    : to(was, 'active', ['release-deliveries', 'set-hold-off', 'wake-if-work']);
};

/** A renewal the host cannot make at all, or a fresh conversation switched off (§3.3.11): "returns the generation to `active` with a
 *  hold-off if it was proven, whichever state the renewal began from, and to `degraded` with one operator item if it was not" (the
 *  model's FAILED_RENEWAL_RETURNS='proven'; slug failed-renewal-returns-to-active-only-if-proven). #5670: a proof that does not count
 *  while renewal is live is a proof all the same, so its generation goes back as it was and keeps it. */
const back = (g: GenView): Move => (g.proven || g.uncounted === true ? undo(g) : degrade(g));

/** A live walk whose row was switched off ends at once (review 2149 F13): before the receipt's first half it stopped before the
 *  restart, and after it it degrades. A fresh conversation (`carded`, `probing`) is past the restart, so it goes `back`, as before. */
const disarm = (g: GenView): Move => (g.hostEnded ? degrade(g) : g.state === 'carded' || g.state === 'probing' ? back(g) : undo(g));

/** Into `clearing`: the host ends the conversation and starts a fresh one; this is the try's one `renew`. */
const clear = (g: GenView): Move => to(g, 'clearing', ['renew'], { tries: 1, hostEnded: false });

/** A `renew` that did not restart the session, in `clearing` (`host-failed`; a session that is only busy is `host-busy`): before the
 *  receipt's first half the renewal stopped before the restart, so the generation is as it was (#5670); after it, or with the half unknown,
 *  it retries within the deadline. A passing refusal before the call (wave 361) takes the same edge as a ccd refusal. */
const hostFailed = (g: GenView, e: { readonly afterEnd: boolean; readonly cannot?: true }): Move => {
  if (!g.hostEnded && !e.afterEnd) return e.cannot === true ? back(g) : undo(g);
  return to(g, 'clearing', ['renew'], { tries: g.tries + 1, hostEnded: true });
};

/** Every start that is not a compaction ends this generation; the lane mints the next at `carded` (`GEN_MINTED`). */
const startedHere = (g: GenView): Move => to(g, 'ended', ['end-this', 'mint-next']);

const HANDLERS: Readonly<Record<GenerationState, (g: GenView, e: GenEvent) => Move>> = {
  active: (g, e) => {
    if (e.kind === 'due') return drain(g, e.cls);
    // #5670: a generation that is running and not verified is proven by a later start round, as a degraded one is (wave 356). It
    // was at work already, so nothing is released or resumed, and it settles the session's open renewal items, as every proof does.
    if (e.kind === 'late-proof' && !g.proven) return to(GEN_ACTIVE, 'active', ['settle-item']);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  draining: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'drained') {
      return g.cls === 'hard' ? clear(g) : to(g, 'checkpointed', ['assemble-checkpoint', 'ask-handover']);
    }
    if (e.kind === 'deadline') return undo(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  checkpointed: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'handover' || e.kind === 'deadline') return clear(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  clearing: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'host-ended') return to(g, 'clearing', [], { hostEnded: true });
    // The re-measure denies the first half (wave 356): the clearing deadline then reads a failure before it.
    if (e.kind === 'host-kept') return to(g, 'clearing', [], { hostEnded: false });
    // ccd put the old conversation back to sleep and a retry would find no pane (review 2149 F5): degraded at once.
    if (e.kind === 'host-gave-up') return degrade({ ...g, hostEnded: true });
    // Wave 361: a lasting refusal before the call degrades once, and unproven: the machine never makes a proven degraded view
    // (review 1920, R4), and a proven one would go `back()` to active on its next failure and ask for a handover again. A
    // passing one takes the ccd refusal's edge, before the first half.
    if (e.kind === 'refused-before-call') return e.lasting ? degrade({ ...g, proven: false }) : hostFailed(g, { afterEnd: false });
    if (e.kind === 'host-failed') return hostFailed(g, e);
    if (e.kind === 'host-busy') return to(g, 'clearing', ['renew'], { tries: g.tries + 1 });
    if (e.kind === 'deadline') return g.hostEnded ? degrade(g) : undo(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  carded: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'card-read' && e.hashMatches) return to(g, 'probing', ['start-probes'], { probeRounds: 0 });
    if (e.kind === 'nudge-due' && !g.renudged) return to(g, 'carded', ['renudge-card'], { renudged: true });
    if (e.kind === 'deadline') return degrade(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  // A failed first round asks the session to read its card again and opens round two. The re-read is advisory: a
  // `card-read` in `probing` is ignored, so round two can pass without one being seen; the card matched on entry
  // (review 1912, F17).
  probing: (g, e) => {
    if (e.kind === 'disarmed') return disarm(g);
    if (e.kind === 'probes') {
      // D-9704: a passed round also tells the session to carry on (`resume-work`); the first prompt asked only for the card
      // and the probes, so a session with no mail waiting sat idle after its renewal. A coordinator's carry-on is the wake's
      // instead (`RESUME_PROMPT_OF_ROLE` has none for it), so no role is typed two lines for one edge.
      // D-9771: a passed round proves a conversation of the session, so the act settles the session's open degraded renewal
      // items (`settle-item`), as the late proof does: a later healthy renewal closes them.
      if (e.passed) return to(GEN_ACTIVE, 'active', ['release-deliveries', 'resume-work', 'settle-item', 'wake-if-work']);
      return g.probeRounds >= 1 ? degrade(g) : to(g, 'probing', ['renudge-card', 'start-probes'], { probeRounds: 1 });
    }
    // #5670: nothing was measured. A wrong answer already given stands, since a round that measured nothing cannot erase it, so
    // the renewal fails as a second wrong answer fails it. With none given the session goes back to work, not verified: its
    // deliveries are released and its work resumes, and it raises no item and settles none.
    if (e.kind === 'probes-unmeasured') {
      return g.probeRounds >= 1 ? degrade(g)
        : to({ ...GEN_ACTIVE, proven: false, notVerified: e.why }, 'active', ['release-deliveries', 'resume-work', 'wake-if-work']);
    }
    if (e.kind === 'deadline') return degrade(g);
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  // A late proof (wave 356) is the one way out of `degraded` that is not a renewal: active and proven, and the lane settles the
  // renewal item it raised for the stay, if one is still open (`itemsToSettle`).
  degraded: (g, e) => {
    if (e.kind === 'late-proof') return to(GEN_ACTIVE, 'active', ['settle-item', 'wake-if-work']);
    if (e.kind === 'due' && e.cls === 'hard') return drain(g, 'hard', { wasFailed: true });
    if (e.kind === 'started') return startedHere(g);
    return same(g);
  },
  ended: (g) => same(g),
};

/** Does this step PROVE a new conversation (D-9495)? `probing` to `active`: the generation read its card and passed a probe
 *  round, the machine's one way to a proven conversation after a start; and `degraded` to `active`, the late proof (wave 356),
 *  whose only edge is `late-proof`: the conversation read its current card in the stay and passed a start round opened on that
 *  read, so the go-live rebind moves the binding inside the transaction of the step that leaves `degraded`. The settle of its
 *  renewal item is not in that transaction: it is a planned act (`settle-item`), taken after the pass.
 *  `back()` to `active` keeps the conversation it had, and a degrade proves nothing. The store asks it to know when a live step
 *  may carry the session's programme binding to the generation's conversation; the rebind's own proof is still the lineage's
 *  card reads (`decideIncarnationRebind`), never this edge alone.
 *  #5670: a step into `active` that leaves the generation unproven proves nothing, and the late proof of a generation that was
 *  running and not verified (`active` to `active`, unproven to proven) proves it as the one out of `degraded` does. `was` and
 *  `is` are the two views' `proven`. */
export function provesConversation(from: GenerationState, to: GenerationState, was = true, is = true): boolean {
  return to === 'active' && is && (from === 'probing' || from === 'degraded' || (from === 'active' && !was));
}

/** Does this step record that the old conversation ended, or that nothing says it did not (#5670)? The first half of a live
 *  clear (`hostEnded`), a try whose answer cannot rule the end out (`host-failed` past the end), and the give-up, which leaves
 *  `clearing` on the same step that learns of it. The store asks it for the live check the Overlord owes from that moment. */
export function endsConversation(e: GenEvent, next: GenView): boolean {
  return next.hostEnded || e.kind === 'host-gave-up';
}

/** Every field of a view, so `changed` compares the whole of it: a record over `keyof GenView`, so a new field is a compile
 *  error here until it is listed. */
const VIEW_FIELDS: Readonly<Record<keyof GenView, true>> = {
  state: true, tries: true, cls: true, renudged: true, probeRounds: true, hostEnded: true, proven: true, notVerified: true,
  uncounted: true, wasFailed: true,
};
const VIEW_KEYS = Object.keys(VIEW_FIELDS) as readonly (keyof GenView)[];

/** One event on one generation: its next view, the acts the lane takes, and whether the view changed. */
export function generationStep(g: GenView, e: GenEvent): GenStep {
  const m = HANDLERS[g.state](g, e);
  return { ...m, changed: VIEW_KEYS.some((k) => m.next[k] !== g[k]) };
}
