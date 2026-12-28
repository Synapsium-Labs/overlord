// Renew now's request, from the press to its outcome (Renew now for the Overlord, wave 410; spec
// `docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md` §2). Pure, no React and no I/O: L1. The store
// (`renewRequestStore.ts`) keeps one request per session, so it outlives the session screen, and asks these deciders:
//
//   * `renewPressedOf` is the generation a press is sent on.
//   * `observeRenew` is what a fleet frame, and for the Overlord the ladder's read count, does to a request: the session
//     screen feeds it every frame it draws.
//   * `renewRowOf` is what the row says: Requested while the request waits (Renew now disabled, so nothing is sent twice),
//     Renewed or Not restored once the renewal is decided (Renew now offered again), or nothing.
//
// THE OUTCOME. Renewed only once the generation has advanced past the one pressed on and reads live. For the Overlord it also
// needs a ladder answer to a read ISSUED after that advance was seen (`mark`, the store's `ladderIssued()` then) whose effective
// rung equals the operator's chosen rung with no binding cause: the newest such answer decides, so a later read can turn
// Renewed into Not restored and back (the slice's requirement, "Renewed only once ... its effective rung equals the operator's
// chosen rung with no binding cause; otherwise Not restored", read as a standing condition of the row: `docs/superpowers/programs/overlord/w410-renew-control.md`). A degraded
// renewal reported instead reads Not restored with the step it stopped at, from the frame.
//
// RENEWED, NOT VERIFIED (#5670). A new generation that runs and is not verified carries the frame's `notVerified` and its word
// (`sessionNotVerifiedOf`). The row then says that, whatever the ladder answers: the Overlord is held at Chat only for that
// reason, which is no failed step of its renewal. Once a frame no longer carries it, the outcome is read as above, for the
// Overlord from a ladder answer issued after that frame. The server decides; this module only reads the mark.
//
// A PRESS ON A DEGRADED GENERATION. That failure is not this request's outcome: the request waits until a walk of it is seen
// (a phase that is not degraded, another number, or another step), and only then does degraded read Not restored.
//
// A REQUEST THE SERVER DOES NOT HOLD (fix round 1 of review 6536, F2 and F3). The request ends with no outcome, and Renew now is
// offered again, when a walk was seen after the press (or the press was made mid-walk) and the frame then reads live on the
// same number with no operator due: that walk was not this press's (the lane passes a request made mid-walk over), and none
// is waiting.
//
// THE DOOR'S ANSWER IS THE AUTHORITY FOR A PRESS (fix round 2 of review 6537, G1 and G2). A frame's `lane` is the mode at the
// lane's last pass, up to a period old, while the door reads the row when it is pressed. So the request keeps what the door
// said (`door`): an answer of shadow ends it at once (the store), an answer of live keeps it whatever a frame's `lane` says,
// and only a `renew-pending` answer, which names no mode, leaves the frame's `lane` to decide: it ends on a shadow frame, where
// the request the server holds is recorded only and never becomes a due. Before the door answers (`sent`) no frame ends it on
// its `lane` either. A degraded or advanced generation is this request's outcome whatever the frame's `lane`, so it is
// decided first.
import type { GenerationStopStep, SessionGenerationView } from '../../../shared/sessionGeneration';
import type { LadderWire } from '../../../shared/overlord-ladder';
import type { RenewalTrigger } from '../../../shared/continuity';

type LiveGeneration = Extract<SessionGenerationView, { kind: 'live' }>;
/** The frame's not verified mark, as its one reader answers it (`sessionNotVerifiedOf`). */
type NotVerified = { readonly why: string };

/** The generation a press was sent on: its place in the line, whether it read degraded (at which step), and whether a walk
 *  was already in flight (`renewing`). */
export interface RenewPressed {
  readonly term: number;
  readonly n: number;
  readonly degraded: boolean;
  readonly stoppedAt: GenerationStopStep | null;
  readonly renewing: boolean;
}

/** What the renew door said of a waiting request: `sent`, no answer yet; `live`, recorded while the continuity row was live;
 *  `pending`, refused `renew-pending` (a request of the session already waits; the answer names no mode). An answer of
 *  shadow is not kept: it ends the request. */
export type RenewDoor = 'sent' | 'live' | 'pending';

/**
 * One session's request:
 *   - `waiting`: sent and not yet decided; `door`, what the renew door said of it; `walked` once a frame showed a walk of a
 *     request pressed on a degraded generation; `inFlight` once a frame showed a walk in flight after the press (or the press
 *     was made mid-walk);
 *   - `verifying`: the Overlord's generation advanced to `n` and reads live; the newest ladder answer to a read numbered above
 *     `mark` decides, once no frame says it is not verified (`unverified`: the last one did);
 *   - `renewed`: a session that is not the Overlord advanced to `n` and reads live;
 *   - `stopped`: a degraded renewal was reported instead.
 * `press` numbers the press, so an answer of an earlier press never moves a later one.
 */
export type RenewRequest =
  | { readonly kind: 'waiting'; readonly press: number; readonly pressed: RenewPressed; readonly door: RenewDoor; readonly walked: boolean;
      readonly inFlight: boolean }
  | { readonly kind: 'verifying'; readonly press: number; readonly term: number; readonly n: number; readonly mark: number;
      readonly unverified?: boolean }
  | { readonly kind: 'renewed'; readonly press: number; readonly term: number; readonly n: number }
  | { readonly kind: 'stopped'; readonly press: number };

/** The generation a press is sent on, or null when the session has no live generation (no press is offered then). */
export function renewPressedOf(g: SessionGenerationView): RenewPressed | null {
  if (g.kind !== 'live') return null;
  return { term: g.term, n: g.n, degraded: g.phase === 'degraded', stoppedAt: g.stoppedAt, renewing: g.phase === 'renewing' };
}

/** Does the frame say the continuity lane is in shadow (it records and renews nothing)? A server that does not say is not. */
export const renewsInShadow = (g: SessionGenerationView): boolean => g.kind === 'live' && g.lane === 'shadow';

/** Has the line moved past (term, n)? */
const advancedPast = (g: LiveGeneration, at: { readonly term: number; readonly n: number }): boolean =>
  g.term > at.term || (g.term === at.term && g.n > at.n);
const sameGeneration = (g: LiveGeneration, at: { readonly term: number; readonly n: number }): boolean =>
  g.term === at.term && g.n === at.n;

/** Does this frame show a walk of a request pressed on a degraded generation? Anything but that same failure drawn again. */
function walkSeen(p: RenewPressed, g: LiveGeneration): boolean {
  return g.phase !== 'degraded' || !sameGeneration(g, p) || g.stoppedAt !== p.stoppedAt;
}

/** What one frame does to a request. `overlord`: the session's role is the Overlord's. `ladderIssued`: the number of the newest
 *  ladder read issued so far (the store's `ladderIssued()`). `readLadder`: the request has just seen the Overlord's advance, so
 *  the ladder is read now (that read is numbered above the mark). `next` null: the request is over and the row says nothing. A
 *  frame with no live generation (none, unmeasured or unknown) tells nothing, and the request is kept. `notVerified`: the
 *  frame's own mark, or null. */
export function observeRenew(r: RenewRequest, g: SessionGenerationView, overlord: boolean, ladderIssued: number, notVerified: NotVerified | null = null):
  { readonly next: RenewRequest | null; readonly readLadder: boolean } {
  const keep = { next: r, readLadder: false };
  if (g.kind !== 'live') return keep;
  switch (r.kind) {
    case 'waiting': {
      const walked = r.walked || (r.pressed.degraded && walkSeen(r.pressed, g));
      const inFlight = r.inFlight || g.phase === 'renewing';
      // The outcome first, whatever the frame's `lane` (G2): lowering the row mid-walk degrades the generation on the same pass
      // that samples shadow.
      if (g.phase === 'degraded' && (!r.pressed.degraded || walked)) return { next: { kind: 'stopped', press: r.press }, readLadder: false };
      if (g.phase === null && advancedPast(g, r.pressed)) {
        return overlord
          ? { next: { kind: 'verifying', press: r.press, term: g.term, n: g.n, mark: ladderIssued }, readLadder: true }
          : { next: { kind: 'renewed', press: r.press, term: g.term, n: g.n }, readLadder: false };
      }
      // Only where the door named no mode does the frame's `lane` end the request (G1).
      if (r.door === 'pending' && renewsInShadow(g)) return { next: null, readLadder: false };
      // A walk was seen (or pressed mid-walk) and is over on the same number, with nothing due: the server holds no request.
      if ((r.pressed.renewing || inFlight) && g.phase === null && sameGeneration(g, r.pressed) && !serverHoldsRenew(g)) {
        return { next: null, readLadder: false };
      }
      return walked === r.walked && inFlight === r.inFlight ? keep : { next: { ...r, walked, inFlight }, readLadder: false };
    }
    case 'verifying':
    case 'renewed':
      if (g.phase === 'degraded') return { next: { kind: 'stopped', press: r.press }, readLadder: false };
      // Another walk, or another generation: this request's renewal is behind it.
      if (g.phase !== null || !sameGeneration(g, r)) return { next: null, readLadder: false };
      if (r.kind === 'verifying' && notVerified !== null && r.unverified !== true) return { next: { ...r, unverified: true }, readLadder: false };
      // Verified by a later check: the ladder's answers so far were read while it was not, so a new one decides.
      if (r.kind === 'verifying' && notVerified === null && r.unverified === true) {
        return { next: { kind: 'verifying', press: r.press, term: r.term, n: r.n, mark: ladderIssued }, readLadder: true };
      }
      return keep;
    case 'stopped':
      return g.phase === 'degraded' ? keep : { next: null, readLadder: false };
    default:
      return keep;
  }
}

/** The ladder as the Overlord store holds it: the newest answer's value and the number of the call it answered. */
export interface LadderAnswer {
  readonly seq: number;
  readonly value: LadderWire | null;
}

/** Is the rung restored? The effective rung is the operator's chosen one, and no cause binds it. */
export const rungRestored = (l: LadderWire): boolean => l.effectiveRung === l.operatorRung && l.binding.length === 0;

/** What the row says of the request. `requested` blocks Renew now; every other answer offers it. */
export type RenewRow =
  | { readonly kind: 'none' }
  | { readonly kind: 'requested' }
  | { readonly kind: 'renewed'; readonly overlord: boolean }
  | { readonly kind: 'not-verified'; readonly why: string }
  | { readonly kind: 'not-restored'; readonly why: { readonly kind: 'step'; readonly step: GenerationStopStep | null }
      | { readonly kind: 'rung'; readonly ladder: LadderWire } };

export const RENEW_ROW_NONE: RenewRow = { kind: 'none' };

/** The trigger word the server carries a waiting Renew now under (`renewalDue.ts`'s `operator` row; its class is `hard`). */
const OPERATOR_TRIGGER: RenewalTrigger = 'operator';

/** Does the frame say the server holds a Renew now of this session? Its due names the operator's trigger, by the reason ALONE
 *  (never by the class, which the server may set either way), on a generation that is not degraded (a degraded one carries the
 *  standing due too, and there the phase decides: the request has ended), while the lane is not in shadow (where nothing
 *  starts). A request sent from another tab, or before a reload, is held this way, so it is never sent twice either. */
export function serverHoldsRenew(g: SessionGenerationView): boolean {
  return g.kind === 'live' && g.phase !== 'degraded' && g.lane !== 'shadow' && g.due?.kind === 'due' && g.due.why === OPERATOR_TRIGGER;
}

/** The row for a request (null: none), the frame it is drawn with, and the ladder's newest answer. A request the server holds
 *  reads Requested whatever this page last decided (F7): a new Renew now after a local Renewed waits too. `notVerified` is the
 *  frame's own mark (#5670), which speaks before the ladder. */
export function renewRowOf(r: RenewRequest | null, g: SessionGenerationView, ladder: LadderAnswer, notVerified: NotVerified | null = null): RenewRow {
  if (serverHoldsRenew(g)) return { kind: 'requested' };
  if (r === null) return RENEW_ROW_NONE;
  if (notVerified !== null && (r.kind === 'renewed' || r.kind === 'verifying')) return { kind: 'not-verified', why: notVerified.why };
  switch (r.kind) {
    case 'waiting': return { kind: 'requested' };
    case 'renewed': return { kind: 'renewed', overlord: false };
    case 'stopped': return { kind: 'not-restored', why: { kind: 'step', step: g.kind === 'live' ? g.stoppedAt : null } };
    case 'verifying': {
      if (ladder.value === null || ladder.seq <= r.mark) return { kind: 'requested' };
      return rungRestored(ladder.value) ? { kind: 'renewed', overlord: true } : { kind: 'not-restored', why: { kind: 'rung', ladder: ladder.value } };
    }
    default: return RENEW_ROW_NONE;
  }
}

/** Does the row block a press? Only while the request waits, so a waiting request is never sent twice. */
export const renewBlocks = (row: RenewRow): boolean => row.kind === 'requested';
