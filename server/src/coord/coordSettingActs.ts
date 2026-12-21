// The coordination doors' acts and their settings writers (settings plan 2026-12-13, wave S3, Tasks 2 and 3): the stall watch's
// level, dispatch abandon, run close (its three groups), delegation adopt, the workers cap and the Shadow lanes rows. L4,
// context C5, beside the deciders it calls (`dispatchAbandonDecide.ts`, `runCloseDecide.ts`, `delegationAdoptDecide.ts`,
// `coordSettingWriteDecide.ts`, and the existing `stallsettings.ts`, `caps.ts` and `laneArm.ts`): each act is lifted out of its
// route in `routes.ts`, store write and feed row as they were (title, body and degraded text unchanged), so the door and
// Apply write with one sequence. This file decides nothing a decider can: a route sends an act's answer as a reply, a writer
// maps it to a `WriteResult`.
//
// THE WRITERS (the settings writer contract, `settings/ports.ts`), one per catalogue entry, in ONE map
// (`coordSettingWriters`). Each `check` is its door's decider over the resolved value (the door's refusal word and detail,
// unchanged; it may read live state and never takes the coordination serialiser); each asks no step-up, as none of these
// doors asks one; each `write` re-reads the live row, asks the decider's `decide<Door>Write`, then runs the act, and answers
// `applied`, `unchanged`, `refused`, `moved` or `unmeasured`, and never throws (a store throw is `unmeasured` with its
// message). The actor in the feed row is `actor.subject`. Four rules the brief rules apart:
// - Sign-in: a writer's "signed in" fact is `deps.signedIn()`, the server's `authEnabled` (Apply is always signed in; Plan is
//   session-gated when sign-in is armed). A door that refuses `on` or `live` while dark refuses it from the writer's check, with
//   the door's own word (`sign-in-unarmed`), through the door's own decider.
// - Confirm keys: a writer never computes or supplies a key. A stall-watch level whose effect needs one, and a Shadow lanes row
//   going Live, are refused `confirm-required` from the check, its detail naming the Settings card (the entry's `place`).
// - The workers cap: its act keeps the caps door's read-modify-write INSIDE the coordination hold (`deps.serial`), with the
//   moved check inside that hold; its writer's `write` takes the hold itself, and its `check` never does.
// - Delegation adopt is verb-backed: the writer runs the door's verb and re-measures the marker from the registry listing,
//   and answers `applied` only when the re-measured state is the requested one, `unmeasured` otherwise.
import type { CoordCaps, CoordCapsView, DelegationAdoptionHealth, StallConfirmRequired } from '../../../shared/api.js';
import type { DelegationAdoptRequest, DelegationAdoptView } from '../../../shared/delegation-adopt.js';
import type { DispatchAbandonChoice, DispatchAbandonView } from '../../../shared/dispatch-abandon.js';
import type { LaneArmChoice, LaneArmLane, LaneArmRowView } from '../../../shared/lane-arm.js';
import type { RouteRefusal } from '../../../shared/refusal.js';
import { RUN_CLOSE_GROUPS, type RunCloseChoice, type RunCloseGroup } from '../../../shared/run-close.js';
import type { CoordCapNow } from '../../../shared/runCap.js';
import type { Resolved } from '../../../shared/settingsDoc.js';
import { CCD_ARGV, ccdCan } from '../ccdargv.js';
import type { Deps } from '../deps.js';
import type { FleetState } from '../fleetstate.js';
import type { FleetIO } from '../io.js';
import type { NoticeSink } from '../notice.js';
import type { OwnerCheck, SettingWriter, WriteResult } from '../settings/ports.js';
import { notRanSentence } from '../unmeasured.js';
import { CAPS_FEED_TITLE, capAutomaticNotice, capNowWord, decideCaps } from './caps.js';
import {
  LANE_ARM_ENTRY, STALL_LEVEL_ENTRY, WORKERS_CAP_ENTRY, capsBodyOf, confirmRequiredDetail, decideCapsWrite, decideLaneArmWrite,
  decideStallLevelWrite, laneArmCheckRefusal, laneOfPath, measureStallWrite, type CapsWriteDecision, type StallLevelWriteDecision,
} from './coordSettingWriteDecide.js';
import { dispatchAbandonViewOf } from './deadDispatch.js';
import {
  DELEGATION_ADOPT_ENTRY, decideDelegationAdopt, decideDelegationAdoptCaps, decideDelegationAdoptSignIn, decideDelegationAdoptWrite,
  delegationAdoptFeedLine, type DelegationAdoptWriteDecision,
} from './delegationAdoptDecide.js';
import { delegationAdoptViewOf } from './delegation-adopt-switch.js';
import {
  DISPATCH_ABANDON_ENTRY, decideDispatchAbandon, decideDispatchAbandonWrite, dispatchAbandonFeedLine, dispatchAbandonUnreadable,
} from './dispatchAbandonDecide.js';
import { decideLaneArmBody, laneArmRowViewOf, type LaneArmKitRead } from './laneArm.js';
import { LANE_ARM_DEGRADED, laneArmVerdictOf, writeLaneArm } from './laneArmAnswer.js';
import {
  RUN_CLOSE_ENTRIES, decideRunClose, decideRunCloseHeld, decideRunCloseWrite, runCloseFeedLine, type RunCloseLive, type RunCloseWriteDecision,
} from './runCloseDecide.js';
import { decideStallSettings, stallSettingsChange, type StallSettingsPatch, type StallSettingsRead } from './stallsettings.js';
import type { CoordStore, StallSettingsWrite } from './store.js';

/** Everything the six doors' acts read and write: one set, handed by `registerCoordRoutes` from the same deps its routes use. */
export interface CoordSettingActDeps {
  readonly coord: CoordStore;
  /** The feed's notice sink. A record-only notice records nothing without a feed log (`notice.ts#notify`), so no act guards the call. */
  readonly notice: NoticeSink;
  readonly now: () => number;
  /** The registry listing: the plain one (the stall watch's, which folds a failed listing to unmeasured) and the measured one. */
  readonly io: Pick<FleetIO, 'readdir' | 'readdirMeasured'>;
  readonly registryDir: string;
  /** The writers' "signed in" fact: the server's `authEnabled` (see this file's header). A route measures its own, per request. */
  readonly signedIn: () => boolean;
  /** `cfg.dispatchAbandonMs`: the bound the dispatch abandon view carries. */
  readonly dispatchAbandonMs: number;
  /** The coordination serialiser (`CoordMutex.run`): the workers cap's read-modify-write runs inside it. */
  readonly serial: <T>(fn: () => Promise<T>) => Promise<T>;
  /** The cap now, from its one reader (`dispatch.ts#capNow`) over the doors' own host port. */
  readonly capNow: () => CoordCapNow;
  /** The caps view, as the caps door answers it. */
  readonly capsView: () => CoordCapsView & { readonly capNow: CoordCapNow };
  /** The ONLY path to `ccd` (`Deps.runCcd`). */
  readonly runCcd: Deps['runCcd'];
  /** The fleet box's measured `ccd caps`, read when asked, never held. */
  readonly fleetState: () => FleetState | undefined;
  /** The delegation lane's last pass, or `null` when it counted nothing or has not run. */
  readonly delegationHealth: () => DelegationAdoptionHealth | null;
}

/** What the delegation adopt act reads and writes: no coordination store (the verb touches no coordination row), so a server
 *  built without one still runs it. */
export type DelegationAdoptActDeps = Pick<CoordSettingActDeps, 'notice' | 'io' | 'registryDir' | 'runCcd' | 'fleetState' | 'delegationHealth'>;

/** A refusal an act answers with, for the route to send as `refuseRoute(reply, word, …)`: `detail` or `stderr`, or neither. */
export interface ActRefusal {
  readonly kind: 'refused';
  readonly word: RouteRefusal;
  readonly detail?: string;
  readonly stderr?: string;
}

// ── the stall watch's level ────────────────────────────────────────────────────────────────────────────────────────

/** The registry listing the stall watch measures a write against: `null` when it did not read. The one plain listing site this
 *  file keeps (the plain-listing ratchet of `fleetio-contract.test.ts` counts them), the act's and the check's alike. */
export const stallNamesOf = (deps: Pick<CoordSettingActDeps, 'io' | 'registryDir'>): Promise<readonly string[] | null> =>
  deps.io.readdir(deps.registryDir);

export type StallApply =
  | { readonly kind: 'confirm'; readonly refusal: StallConfirmRequired }
  | { readonly kind: 'written'; readonly names: readonly string[] | null };

/** What the writer's guard found on the row the write was about to replace: `moved`, `unchanged`, `unmeasured` or a refusal. */
export type StallStop = Exclude<StallLevelWriteDecision, { readonly kind: 'write' }>;

/** The writer's guard, asked AFTER the listing and on the row the write is made over, with no `await` between it and the write: a
 *  stop, or `null` to go on. With a guard a compare-and-set conflict is `moved` (the row changed under the write), never a retry. */
export type StallGuard = (live: StallSettingsRead) => StallStop | null;

export type StallApplyGuarded = StallApply | { readonly kind: 'guarded'; readonly stop: StallStop };

/** `POST /api/coord/stall-watch`'s write: measured at most twice (on the row read, and once more on the row a conflict found),
 *  confirmed when the effect asks it and `decided.confirm` is not its key, written over the row measured, and recorded as a
 *  record-only feed row naming the actor on a change. A row that cannot be read throws (nothing written): the door's 500.
 *  The settings writer passes a `guard` (its moved check): it runs on the row read after the listing, immediately before the
 *  write, and a conflict then answers `guarded` with the stop `moved` at once, so the writer never writes over a row it did not
 *  decide on. */
export function applyStallSettings(deps: CoordSettingActDeps, decided: { readonly patch: StallSettingsPatch; readonly confirm: string | null },
  actor: string): Promise<StallApply>;
export function applyStallSettings(deps: CoordSettingActDeps, decided: { readonly patch: StallSettingsPatch; readonly confirm: string | null },
  actor: string, guard: StallGuard): Promise<StallApplyGuarded>;
export async function applyStallSettings(deps: CoordSettingActDeps, decided: { readonly patch: StallSettingsPatch; readonly confirm: string | null },
  actor: string, guard?: StallGuard): Promise<StallApplyGuarded> {
  const names = await stallNamesOf(deps);
  // From here to the write there is no `await`.
  const at = deps.now();
  let expected = deps.coord.stallSettings();
  let written: Extract<StallSettingsWrite, { kind: 'written' }> | null = null;
  for (let measure = 0; measure < 2 && written === null; measure++) {
    if (guard !== undefined) {
      const stop = guard(expected);
      if (stop !== null) return { kind: 'guarded', stop };
    }
    // An effect measured on a row that could not be read would be measured on the wrong row: refused, and nothing written.
    if (expected.kind === 'unreadable') throw new Error(`stall settings unreadable, nothing written: ${expected.detail}`);
    const m = measureStallWrite(names, expected, decided.patch, at);
    if (m.needsConfirm && decided.confirm !== m.effectKey) {
      return { kind: 'confirm', refusal: { ok: false, error: 'confirm-required', effect: m.effect, effectKey: m.effectKey } };
    }
    const w = deps.coord.setStallSettings(decided.patch, at, expected);
    if (w.kind === 'written') written = w;
    else if (guard !== undefined) return { kind: 'guarded', stop: { kind: 'moved', detail: 'the setting changed while it was being written' } };
    else expected = w.before;
  }
  if (written === null) throw new Error('stall settings changed outside the server twice during one write; nothing written');
  const change = stallSettingsChange(written.before, written.after);
  if (change !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'stall watch changed', body: `${change}; by ${actor}`, runId: null },
      'record-only', { degraded: 'stall watch settings written, feed archive degraded' });
  }
  return { kind: 'written', names };
}

// ── dispatch abandon ───────────────────────────────────────────────────────────────────────────────────────────────

export type DispatchAbandonApply =
  | ActRefusal
  | { readonly kind: 'written'; readonly after: DispatchAbandonView };

/** `POST /api/coord/dispatch-abandon`'s write: an unreadable row refuses `state-unreadable` and nothing is written over it;
 *  otherwise the one row is written and a change is a record-only feed row naming the actor. */
export function applyDispatchAbandon(deps: CoordSettingActDeps, choice: DispatchAbandonChoice, actor: string): DispatchAbandonApply {
  const read = deps.coord.dispatchAbandonSetting();
  const unreadable = dispatchAbandonUnreadable(read);
  if (unreadable !== null) return { kind: 'refused', word: unreadable.word, detail: unreadable.detail };
  const before = dispatchAbandonViewOf(read, deps.dispatchAbandonMs);
  const after = dispatchAbandonViewOf(deps.coord.setDispatchAbandon(choice, deps.now()), deps.dispatchAbandonMs);
  const line = dispatchAbandonFeedLine(before.stored, after.stored, actor);
  if (line !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'dispatch abandon changed', runId: null, body: line },
      'record-only', { degraded: 'dispatch abandon switch written, feed archive degraded' });
  }
  return { kind: 'written', after };
}

// ── run close ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The registry listing, measured, which the run-close lanes' hold and the delegation marker are read off: `null` when it did not list. */
const measuredNamesOf = async (deps: Pick<CoordSettingActDeps, 'io' | 'registryDir'>): Promise<readonly string[] | null> => {
  const read = await deps.io.readdirMeasured(deps.registryDir);
  return read.ok ? read.entries : null;
};

/** The column of each group in the one row (`CoordStore.runCloseSetting`'s fields), so a group's choice is taken from ONE read of
 *  the row: a second read could throw or fold to the default after the first said the row was readable. */
const RUN_CLOSE_FIELD: Readonly<Record<RunCloseGroup, 'neverStarted' | 'claimantCrashed' | 'claimantGone'>> = {
  'never-started': 'neverStarted', 'claimant-crashed': 'claimantCrashed', 'claimant-gone': 'claimantGone',
};

/** One group's live row, as the store reads it: one read of the row, the choice and the write time from it. */
const runCloseLiveOf = (coord: CoordStore, group: RunCloseGroup): RunCloseLive => {
  const s = coord.runCloseSetting();
  return s.kind === 'row' ? { kind: 'row', choice: s[RUN_CLOSE_FIELD[group]], updatedAt: s.updatedAt } : { kind: 'unreadable', detail: s.detail };
};

export type RunCloseApply = ActRefusal | { readonly kind: 'written' } | { readonly kind: 'guarded'; readonly stop: RunCloseStop };

/** What the writer's guard found on the row the write was about to replace: `moved`, `unchanged`, `unmeasured` or a refusal. */
export type RunCloseStop = Exclude<RunCloseWriteDecision, { readonly kind: 'write' }>;

/** The writer's guard, asked after the act's own listing and read of the row and right before the write, with no `await`
 *  between: a stop, or `null` to write. */
export type RunCloseGuard = (live: RunCloseLive, names: readonly string[] | null) => RunCloseStop | null;

/** `POST /api/coord/run-close`'s write: an unreadable row refuses `state-unreadable`; `on` is refused while the lanes are held
 *  (o12); otherwise the group's choice is written and a change is a record-only feed row naming the actor. The settings writer
 *  passes a `guard` (its moved check), asked on the listing and row this act decided on, so it lists once. */
export async function applyRunClose(deps: CoordSettingActDeps, req: { readonly group: RunCloseGroup; readonly choice: RunCloseChoice },
  actor: string, guard?: RunCloseGuard): Promise<RunCloseApply> {
  const names = await measuredNamesOf(deps);
  const live = runCloseLiveOf(deps.coord, req.group);
  if (live.kind === 'unreadable') return { kind: 'refused', word: 'state-unreadable', detail: live.detail };
  const held = decideRunCloseHeld(req.choice, names);
  if (held !== null) return { kind: 'refused', word: held.word, detail: held.detail };
  const stop = guard === undefined ? null : guard(live, names);
  if (stop !== null) return { kind: 'guarded', stop };
  deps.coord.setRunCloseChoice(req.group, req.choice, deps.now());
  const line = runCloseFeedLine(req.group, live.choice, req.choice, actor);
  if (line !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'run close changed', runId: null, body: line },
      'record-only', { degraded: 'run-close switch written, feed archive degraded' });
  }
  return { kind: 'written' };
}

// ── delegation adopt ───────────────────────────────────────────────────────────────────────────────────────────────

/** The door's view of one registry listing, the caps the fleet box measured and the lane's last pass, for a caller that is
 *  (`signedIn`) or is not a signed-in operator. The GET answers it, and so does the POST after the verb ran. */
export async function delegationAdoptNow(deps: Pick<CoordSettingActDeps, 'io' | 'registryDir' | 'fleetState' | 'delegationHealth'>,
  signedIn: boolean): Promise<DelegationAdoptView> {
  return delegationAdoptViewOf(await measuredNamesOf(deps), deps.fleetState()?.ccdVerbs ?? null, deps.delegationHealth(), signedIn);
}

export type DelegationAdoptApply =
  | ActRefusal
  | { readonly kind: 'applied'; readonly before: DelegationAdoptView; readonly after: DelegationAdoptView };

/** What the writer's guard found on the view the verb was about to be run over: `unmeasured`, `moved`, `unchanged` or a refusal. */
export type DelegationAdoptStop = Exclude<DelegationAdoptWriteDecision, { readonly kind: 'write' }>;

/** The writer's guard, asked on the act's own `before` view, with no `await` between it and the verb: a stop, or `null` to go on.
 *  The act lists once for it, so a marker the door flips between two listings is never written over (review 6231 F3). */
export type DelegationAdoptGuard = (before: DelegationAdoptView) => DelegationAdoptStop | null;

export type DelegationAdoptApplyGuarded = DelegationAdoptApply | { readonly kind: 'guarded'; readonly stop: DelegationAdoptStop };

/** `POST /api/coord/delegation-adopt`'s act, in the door's order: the sign-in refusal before any I/O; the rule's refusal over the
 *  view measured; the exec path's verb gate; `ccd delegation-adopt --state on|off` through the agent's whitelist (a verb that never
 *  ran answers its own reason, one that failed its stderr); the view read after it, and a record-only feed row on a change. The
 *  settings writer passes a `guard` (its moved check), asked on that `before` view, before the rule, as the writer decided first. */
export function applyDelegationAdopt(
  deps: DelegationAdoptActDeps, request: DelegationAdoptRequest, signedIn: boolean, actor: string,
): Promise<DelegationAdoptApply>;
export function applyDelegationAdopt(
  deps: DelegationAdoptActDeps, request: DelegationAdoptRequest, signedIn: boolean, actor: string, guard: DelegationAdoptGuard,
): Promise<DelegationAdoptApplyGuarded>;
export async function applyDelegationAdopt(
  deps: DelegationAdoptActDeps, request: DelegationAdoptRequest, signedIn: boolean, actor: string, guard?: DelegationAdoptGuard,
): Promise<DelegationAdoptApplyGuarded> {
  const unsigned = decideDelegationAdoptSignIn(request.on, signedIn);
  if (unsigned !== null) return { kind: 'refused', word: unsigned.word, detail: unsigned.detail };
  const before = await delegationAdoptNow(deps, signedIn);
  // No await from the guard to the verb: the rule, the verb gate and the guard read this one listing.
  const stop = guard === undefined ? null : guard(before);
  if (stop !== null) return { kind: 'guarded', stop };
  const refusal = decideDelegationAdoptCaps(before, request.on);
  if (refusal !== null) return { kind: 'refused', word: refusal.word, detail: refusal.detail };
  // The exec path's verb gate (`verb-gate.test.ts` pins one at every `CCD_ARGV` call site; review 1659 F4). It reads the same
  // caps list the rule just read, and no I/O can run between, so it never refuses what the rule let through: it is the census's
  // gate, not a re-check. With caps unread it permits (`verbRow`), which is what lets `off` through, as the rule wants.
  if (!ccdCan(deps.fleetState(), 'delegationAdopt')) return { kind: 'refused', word: 'fleet-switch-missing' };
  const res = await deps.runCcd(CCD_ARGV.delegationAdopt(request.on ? 'on' : 'off'));
  // D-6840: the not-ran arm FIRST: a verb that never ran said nothing, so its forged code is not read as its refusal.
  if (res.ran === false) return { kind: 'refused', word: 'fleetFailed', detail: notRanSentence('ccd delegation-adopt', res) };
  if (!res.ok) return { kind: 'refused', word: 'fleetFailed', stderr: res.stderr };
  const after = await delegationAdoptNow(deps, signedIn);
  const line = delegationAdoptFeedLine(before.state, after.state, actor);
  if (line !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'delegation keep switch changed', runId: null, body: line },
      'record-only', { degraded: 'delegation keep switch written, feed archive degraded' });
  }
  return { kind: 'applied', before, after };
}

// ── the workers cap ────────────────────────────────────────────────────────────────────────────────────────────────

/** What the write found inside the hold when the writer's guard stopped it: `moved`, `unchanged` or a refusal. */
export type CapsStop = Exclude<CapsWriteDecision, { readonly kind: 'write' }>;

/** The writer's guard, asked INSIDE the hold with the cap now and the stored caps: a stop, or `null` to write. */
export type CapsGuard = (live: CoordCapNow, current: CoordCaps) => CapsStop | null;

export type CapsApply =
  | { readonly kind: 'retired' }
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'guarded'; readonly stop: CapsStop }
  | { readonly kind: 'written'; readonly before: CoordCapNow; readonly view: CoordCapsView & { readonly capNow: CoordCapNow } };

/** `POST /api/coord/caps`'s write. The SHAPE is decided first and outside the hold, by this request alone: a malformed body is
 *  never queued behind a live dispatch. An older console's save of a retired dial is `retired` (written nowhere, recorded
 *  nowhere). THE READ-MODIFY-WRITE IS ONE CRITICAL SECTION: a partial body writes `{...before, ...asked}`, so the merge base is read
 *  INSIDE the hold (a base read outside it is a lost update), as is `before`, the cap in force that the feed row reports, so the
 *  `3 → 5` it prints is the transition that happened. The settings writer's `guard` runs inside the same hold, before the
 *  write, so its moved check and the write are one critical section. The feed row is recorded after the hold is released
 *  (record-only, so a missing feed archive degrades the record and never the write). The caps door's row has never named an
 *  actor, so this act takes none: the line is the transition alone. */
export async function applyCaps(deps: CoordSettingActDeps, body: unknown, guard?: CapsGuard): Promise<CapsApply> {
  const coord = deps.coord;
  const shape = decideCaps(coord.caps(), body ?? {});
  if (shape.ok === 'retired') return { kind: 'retired' };
  if (!shape.ok) return { kind: 'refused', word: 'bad-request', detail: shape.detail };
  const held = await deps.serial(async () => {
    const current = coord.caps();
    const stop = guard === undefined ? null : guard(deps.capNow(), current);
    if (stop !== null) return { kind: 'stop', stop } as const;
    const merged = decideCaps(current, body ?? {});
    // Unreachable: the same body passed the identical shape check above, and `decideCaps`'s verdict depends on the BODY alone:
    // `current` only supplies the untouched fields. Thrown rather than swallowed, so if that ever stops being true it is a 500
    // that says so and not a silent 200.
    if (merged.ok !== true) throw new Error(`caps decision changed under the lock: ${merged.ok === false ? merged.detail : merged.ok}`);
    // D-1169: the moment is L4's to supply, read INSIDE the hold, so the timestamp belongs to the write that won the lock.
    // D-8920: the cap in force before the write, read under the lock, and the mode the body asked for written in the same
    // statement as the number (`setCaps`, the one writer of both).
    const was = deps.capNow();
    coord.setCaps(merged.next, deps.now(), merged.mode);
    return { kind: 'wrote', before: was, view: deps.capsView() } as const;
  });
  if (held.kind === 'stop') return { kind: 'guarded', stop: held.stop };
  const { before, view } = held;
  // A `run_events` row would be WRONG here: there is no run, and `recordRunEvent` writes `fromState === toState`, which
  // `pushNewRuns` skips outright. The durable feed is where a coordination change with no run belongs.
  // D-8920: a move to the derived cap carries the automatic cap's own once-only key (`capAutomaticNotice`), so the pressure
  // beat's record of that same cap is not written a second time. Any other move has no key: it is recorded every time.
  const automatic = capAutomaticNotice(view.caps, view.updatedAt ?? null, view.capNow);
  deps.notice({
    kind: 'coord', sessionId: '', title: CAPS_FEED_TITLE,
    // D-8920: the cap in force on each side, in `capNowWord`'s words, so a move to or from the derived cap reads as one
    // (`workers automatic (16) → 12`), and an override changed reads as it always did (`3 → 5`).
    body: `workers ${capNowWord(before)} → ${capNowWord(view.capNow)}`, runId: null,
  }, 'record-only', { degraded: 'caps written, feed archive degraded', ...(automatic === null ? {} : { dedupeKey: automatic.dedupeKey }) });
  return { kind: 'written', before, view };
}

// ── the writers ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The value a resolved change writes, or `undefined` for a clear (which a door's own decider then refuses). Shared by every
 *  group's writers (`launchSettingActs.ts`, `workspaceSettingActs.ts`, `paneScopeStopAct.ts`). */
export const valueOf = (to: Resolved): unknown => ('value' in to ? to.value : undefined);
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** A check never rejects: a read that threw is a warning on the line, and the write then answers for itself. */
export const safeCheck = async (run: () => Promise<{ word: string; detail: string } | null>): Promise<OwnerCheck> => {
  try { return { refusal: await run(), warning: null }; } catch (e) { return { refusal: null, warning: `could not be checked: ${messageOf(e)}` }; }
};
/** A write never rejects: a throw is the owner's read or write that failed, `unmeasured` with its message. */
export const safeWrite = async (run: () => Promise<WriteResult>): Promise<WriteResult> => {
  try { return await run(); } catch (e) { return { kind: 'unmeasured', why: messageOf(e) }; }
};

/** One act refusal, as a writer's: the door's word, its detail or its stderr or, where the door sends none, the word itself. */
export const refusedOf = (r: ActRefusal): WriteResult => ({ kind: 'refused', word: r.word, detail: r.detail ?? r.stderr ?? r.word });

/** The stall watch's level writer. Its check refuses `confirm-required` whenever the door would answer its 409 (the effect asks
 *  a confirm); the write never supplies a key. */
function stallLevelWriter(deps: CoordSettingActDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decideStallSettings({ level: valueOf(c.to) });
      if (!d.ok) return { word: 'bad-request', detail: d.detail };
      const expected = deps.coord.stallSettings();
      // A row that cannot be read is the write's `unmeasured`: no effect can be measured on it.
      if (expected.kind === 'unreadable') return null;
      const m = measureStallWrite(await stallNamesOf(deps), expected, d.patch, deps.now());
      return m.needsConfirm ? { word: 'confirm-required', detail: confirmRequiredDetail(STALL_LEVEL_ENTRY) } : null;
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const to = valueOf(c.to);
      // The body's shape is refused before any I/O; everything that reads the row (moved, unchanged, unmeasured) is the guard's,
      // asked by the act after its listing and on the row it writes over, so the moved check and the write share one read.
      const d = decideStallSettings({ level: to });
      if (!d.ok) return { kind: 'refused', word: 'bad-request', detail: d.detail };
      const r = await applyStallSettings(deps, { patch: d.patch, confirm: null }, actor.subject, (live) => {
        const w = decideStallLevelWrite(c.from, to, live);
        return w.kind === 'write' ? null : w;
      });
      switch (r.kind) {
        case 'guarded': return r.stop;
        case 'confirm': return { kind: 'refused', word: 'confirm-required', detail: confirmRequiredDetail(STALL_LEVEL_ENTRY) };
        case 'written': return { kind: 'applied' };
      }
    }),
  };
}

/** The dispatch abandon writer. */
function dispatchAbandonWriter(deps: CoordSettingActDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decideDispatchAbandon({ choice: valueOf(c.to) });
      return d.ok ? null : { word: d.word, detail: d.detail };
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const d = decideDispatchAbandonWrite(c.from, valueOf(c.to), deps.coord.dispatchAbandonSetting());
      if (d.kind !== 'write') return d;
      const r = applyDispatchAbandon(deps, d.next, actor.subject);
      return r.kind === 'refused' ? { kind: 'unmeasured', why: r.detail ?? r.word } : { kind: 'applied' };
    }),
  };
}

/** One run-close group's writer. */
function runCloseWriter(deps: CoordSettingActDeps, group: RunCloseGroup): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decideRunClose({ group, choice: valueOf(c.to) });
      if (!d.ok) return { word: d.word, detail: d.detail };
      return decideRunCloseHeld(d.choice, await measuredNamesOf(deps));
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const to = valueOf(c.to);
      // The body's shape is refused before any I/O; the act lists once and asks the guard on that listing and the row it writes.
      const body = decideRunClose({ group, choice: to });
      if (!body.ok) return { kind: 'refused', word: body.word, detail: body.detail };
      const r = await applyRunClose(deps, { group, choice: body.choice }, actor.subject, (live, names) => {
        const w = decideRunCloseWrite(group, c.from, to, live, names);
        return w.kind === 'write' ? null : w;
      });
      switch (r.kind) {
        case 'guarded': return r.stop;
        // A refusal is the owner's: its word and detail unchanged. Only an unreadable row is a read that did not measure.
        case 'refused': return r.word === 'state-unreadable' ? { kind: 'unmeasured', why: r.detail ?? r.word } : refusedOf(r);
        case 'written': return { kind: 'applied' };
      }
    }),
  };
}

/** The delegation adopt writer: verb-backed, so `applied` only for a state it re-measured. */
function delegationAdoptWriter(deps: CoordSettingActDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decideDelegationAdopt({ on: valueOf(c.to) });
      if (!d.ok) return { word: d.word, detail: d.detail };
      const unsigned = decideDelegationAdoptSignIn(d.request.on, deps.signedIn());
      if (unsigned !== null) return unsigned;
      return decideDelegationAdoptCaps(await delegationAdoptNow(deps, deps.signedIn()), d.request.on);
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const to = valueOf(c.to);
      // The body's shape is refused before any I/O; the act lists once and asks the guard on that listing (review 6231 F3).
      const body = decideDelegationAdopt({ on: to });
      if (!body.ok) return { kind: 'refused', word: body.word, detail: body.detail };
      const r = await applyDelegationAdopt(deps, body.request, deps.signedIn(), actor.subject, (before) => {
        const d = decideDelegationAdoptWrite(c.from, to, before.state);
        return d.kind === 'write' ? null : d;
      });
      if (r.kind === 'guarded') return r.stop;
      if (r.kind === 'refused') return refusedOf(r);
      const requested = body.request.on ? 'set' : 'clear';
      return r.after.state === requested ? { kind: 'applied' }
        : { kind: 'unmeasured', why: `the keep marker reads ${r.after.state} after the verb ran, not ${requested}` };
    }),
  };
}

/** The workers cap's writer: `{clear: true}` is the way back to the derived cap. Its write takes the hold itself. */
function workersCapWriter(deps: CoordSettingActDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decideCaps(deps.coord.caps(), capsBodyOf(c.to));
      return d.ok === false ? { word: 'bad-request', detail: d.detail } : null;
    }),
    stepUp: () => false,
    write: (c) => safeWrite(async () => {
      const r = await applyCaps(deps, capsBodyOf(c.to), (live, current) => {
        const d = decideCapsWrite(c.from, c.to, live, current);
        return d.kind === 'write' ? null : d;
      });
      switch (r.kind) {
        case 'written': return { kind: 'applied' };
        case 'guarded': return r.stop;
        case 'refused': return r;
        case 'retired': return { kind: 'unmeasured', why: 'the change names only a cap that no longer exists' };
      }
    }),
  };
}

/** The Shadow lanes rows' writer: one for every `retiring.lanes.<row>`, the lane its path's last segment. It never supplies the
 *  confirm key, so `live` is refused `confirm-required` from its check, whatever the facts. */
function laneArmWriter(deps: CoordSettingActDeps): SettingWriter {
  // Kit W24: the writer never measures the fleet box's package store. Its check runs under the coordination serialiser (the Apply
  // re-plan), where a ccd call must not run, and a Live line is refused here anyway (it never supplies the confirm key), so a Kit
  // launch row's Live line reads `not-asked`, refused as unreadable: the operator sets that row from the card, which asks.
  const kit: LaneArmKitRead = { kind: 'not-asked' };
  const verdictOf = (lane: LaneArmLane, choice: LaneArmChoice, row: LaneArmRowView) =>
    laneArmVerdictOf(deps.coord, { lane, choice }, row, deps.signedIn(), kit);
  return {
    check: (c) => safeCheck(async () => {
      const b = decideLaneArmBody({ lane: laneOfPath(c.path), choice: valueOf(c.to) });
      if (!b.ok) return { word: 'bad-request', detail: b.detail };
      const { lane, choice } = b.request;
      return laneArmCheckRefusal(verdictOf(lane, choice, laneArmRowViewOf(lane, deps.coord.laneArmSetting(lane))), LANE_ARM_ENTRY);
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const lane = laneOfPath(c.path);
      const row = lane === null ? null : laneArmRowViewOf(lane, deps.coord.laneArmSetting(lane));
      const d = decideLaneArmWrite(lane, c.from, valueOf(c.to), row);
      if (d.kind !== 'write') return d;
      const refusal = laneArmCheckRefusal(verdictOf(d.lane, d.choice, d.before), LANE_ARM_ENTRY);
      if (refusal !== null) return { kind: 'refused', word: refusal.word, detail: refusal.detail };
      writeLaneArm(deps.coord, deps.notice, { lane: d.lane, choice: d.choice, before: d.before, actor: actor.subject, at: deps.now(),
        degraded: LANE_ARM_DEGRADED });
      return { kind: 'applied' };
    }),
  };
}

/** Every writer of the six doors, by its catalogue entry's own path (a pattern path for the Shadow lanes rows). One map, which
 *  `registerCoordRoutes` returns for the composition root to add to the table Apply is handed. */
export function coordSettingWriters(deps: CoordSettingActDeps): ReadonlyMap<string, SettingWriter> {
  return new Map<string, SettingWriter>([
    [STALL_LEVEL_ENTRY.path, stallLevelWriter(deps)],
    [DISPATCH_ABANDON_ENTRY.path, dispatchAbandonWriter(deps)],
    ...RUN_CLOSE_GROUPS.map((g): [string, SettingWriter] => [RUN_CLOSE_ENTRIES[g].path, runCloseWriter(deps, g)]),
    [DELEGATION_ADOPT_ENTRY.path, delegationAdoptWriter(deps)],
    [WORKERS_CAP_ENTRY.path, workersCapWriter(deps)],
    [LANE_ARM_ENTRY.path, laneArmWriter(deps)],
  ]);
}
