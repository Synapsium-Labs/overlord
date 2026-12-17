// What a settings writer does with one change, for the three coordination doors that already have a decider of their own
// (settings plan 2026-12-13, wave S3, Task 2): the stall watch's level (`decideStallSettings`), the workers cap
// (`decideCaps`) and a Shadow lanes row (`decideLaneArmBody` and `decideLaneArmPost`). L1, context C5: pure. Each decider is
// reused unchanged; what is new here is only the writer's side of the same doors: the entry found once, the refusal as the
// door words it, an unreadable live row `unmeasured`, a live value that is not the change's `from` `moved` (`from`'s `null`
// read by `documentValue`, the one reader the planner reads it with too, so the two never disagree on what null meant), the
// live value again `unchanged`, else the write. The three doors that have no decider are lifted into their own files
// (`dispatchAbandonDecide.ts`, `runCloseDecide.ts`, `delegationAdoptDecide.ts`).
import type { CoordCaps, StallWriteEffect } from '../../../shared/api.js';
import { isLaneArmLane, type LaneArmChoice, type LaneArmLane, type LaneArmRowView } from '../../../shared/lane-arm.js';
import type { CoordCapNow } from '../../../shared/runCap.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { AUTO_WORD, documentValue, type Resolved } from '../../../shared/settingsDoc.js';
import { capNowWord, ceilingOf, decideCaps } from './caps.js';
import { LANE_ARM_UNREADABLE_DETAIL, decideLaneArmBody, laneArmRefusalOf, type LaneArmPostVerdict } from './laneArm.js';
import { MAIL_DISABLED_MARKER } from './rundefs.js';
import {
  decideStallSettings, parseStallSettings, stallBoxArmingOf, stallEffectKey, stallNeedsConfirm, stallSettingsAfter, stallUnheldBoxOf,
  stallWriteEffect, type StallSettingsPatch, type StallSettingsRead,
} from './stallsettings.js';

/** The detail of a `confirm-required` refusal from a writer: a writer never computes or supplies a confirm key, so a door that
 *  asks one (a stall-watch level that turns a stage on, a Shadow lanes row going Live) answers it with the Settings card where
 *  the facts are shown and confirmed. */
export const confirmRequiredDetail = (entry: Pick<SettingEntry, 'place'>): string =>
  `this change needs a confirm that shows its facts: make it on ${entry.place}`;

// ── the stall watch's level ────────────────────────────────────────────────────────────────────────────────────────

/** The catalogue entry the stall watch's writer writes: the level word only (the quiet time is no entry). */
export const STALL_LEVEL_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.switch === 'stall-watch-level')!;

export type StallLevelWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly patch: StallSettingsPatch };

export function decideStallLevelWrite(from: unknown, to: unknown, live: StallSettingsRead): StallLevelWriteDecision {
  const d = decideStallSettings({ level: to });
  if (!d.ok) return { kind: 'refused', word: 'bad-request', detail: d.detail };
  if (live.kind === 'unreadable') return { kind: 'unmeasured', why: live.detail };
  // A lost row reads as the document's default (`null`); a stored token as itself, whatever it is.
  const now = documentValue(STALL_LEVEL_ENTRY, live.kind === 'row' ? live.row.level : null);
  const was = documentValue(STALL_LEVEL_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${String(now)} now` };
  return d.patch.level === now ? { kind: 'unchanged' } : { kind: 'write', patch: d.patch };
}

/** What a write of `patch` over the row `expected` does, measured on one registry listing (`names`, `null` when it did not read): the
 *  effect, the key that binds it, and whether the door asks a confirm for it. Pure: the act lists, this measures. An effect
 *  measured on a row that could not be read would be measured on the wrong row, so the caller refuses that first. */
export function measureStallWrite(names: readonly string[] | null, expected: Exclude<StallSettingsRead, { readonly kind: 'unreadable' }>,
  patch: StallSettingsPatch, at: number): { readonly effect: StallWriteEffect; readonly effectKey: string; readonly needsConfirm: boolean } {
  const effect: StallWriteEffect = names === null ? { measured: false } : stallWriteEffect(
    stallBoxArmingOf(names, names.includes(MAIL_DISABLED_MARKER)), stallUnheldBoxOf(names),
    expected, stallSettingsAfter(expected, patch, at));
  return { effect, effectKey: stallEffectKey(effect, parseStallSettings(expected).updatedAt), needsConfirm: stallNeedsConfirm(effect) };
}

// ── the workers cap ────────────────────────────────────────────────────────────────────────────────────────────────

/** The catalogue entry the workers cap's writer writes: an `auto` entry, so `null` and `"auto"` both resolve to `{clear: true}`. */
export const WORKERS_CAP_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'fleet.workersCap')!;

/** The caps door's body for a resolved change: a number is the operator's override, `{clear: true}` the way back to the derived
 *  cap (`decideCaps`' `mode: 'automatic'`). */
export const capsBodyOf = (to: Resolved): Record<string, unknown> =>
  ('value' in to ? { maxConcurrentWorkers: to.value } : { mode: 'automatic' });

export type CapsWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly body: Record<string, unknown> };

/** `live` is the cap now (`dispatch.ts#capNow`, the one reader the document's reading asks too) and `current` the stored caps the
 *  door merges a body into. The document spells an override as the cap's CEILING (an adaptive block lowers the cap beneath it,
 *  never the override itself) and a derived cap as `"auto"`, so the change's `from` is compared in those two words. The act asks
 *  this INSIDE the coordination hold, so the moved check and the write are one critical section. */
export function decideCapsWrite(from: unknown, to: Resolved, live: CoordCapNow, current: CoordCaps): CapsWriteDecision {
  const body = capsBodyOf(to);
  const d = decideCaps(current, body);
  if (d.ok !== true) {
    // `retired` cannot be reached from a body this file builds (it names `maxConcurrentWorkers` or `mode` only); it is narrowed, not folded.
    return { kind: 'refused', word: 'bad-request', detail: d.ok === false ? d.detail : 'the change names no cap that still exists' };
  }
  const now: unknown = live.mode === 'override' ? ceilingOf(live) : AUTO_WORD;
  const was = documentValue(WORKERS_CAP_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the cap is ${capNowWord(live)} now` };
  const same = d.mode === 'automatic' ? live.mode === 'automatic' : live.mode === 'override' && ceilingOf(live) === d.next.maxConcurrentWorkers;
  return same ? { kind: 'unchanged' } : { kind: 'write', body };
}

// ── a Shadow lanes row ─────────────────────────────────────────────────────────────────────────────────────────────

/** The catalogue entry every Shadow lanes row's writer writes: a pattern path, the lane its last segment. */
export const LANE_ARM_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'retiring.lanes.<row>')!;

/** The lane a change's path names: its last segment, or `null` when that is no lane this build ships. */
export function laneOfPath(path: string): LaneArmLane | null {
  const last = path.split('.').pop() ?? '';
  return isLaneArmLane(last) ? last : null;
}

export type LaneArmWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly lane: LaneArmLane; readonly choice: LaneArmChoice; readonly before: LaneArmRowView };

/** The door's body is `{lane, choice}`; the lane is read off the change's path (`laneOfPath`, `null` for no lane), the choice is
 *  its value; `row` is the live row (`null` when there is no lane to read). The verdict of the door's own decision over the same
 *  row (`decideLaneArmPost`) is asked by the act, after this; a write carries the row it was decided over, the feed row's `before`. */
export function decideLaneArmWrite(lane: LaneArmLane | null, from: unknown, to: unknown, row: LaneArmRowView | null): LaneArmWriteDecision {
  const b = decideLaneArmBody({ lane, choice: to });
  if (!b.ok) return { kind: 'refused', word: 'bad-request', detail: b.detail };
  if (row === null) return { kind: 'unmeasured', why: LANE_ARM_UNREADABLE_DETAIL };
  if (row.stored === 'unreadable') return { kind: 'unmeasured', why: row.detail ?? LANE_ARM_UNREADABLE_DETAIL };
  if (row.stored === 'unknown') return { kind: 'unmeasured', why: 'the row holds a value this build does not know' };
  // A lost row reads as the document's default (`null`); a stored choice as itself.
  const now = row.stored === 'absent' ? documentValue(LANE_ARM_ENTRY, null) : row.stored;
  const was = documentValue(LANE_ARM_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${String(now)} now` };
  return b.request.choice === now ? { kind: 'unchanged' } : { kind: 'write', lane: b.request.lane, choice: b.request.choice, before: row };
}

/** The writer's check of the door's verdict: the door's own refusal word and detail, a sign-in refusal's detail being its word
 *  (the door sends none), and a `confirm` verdict a `confirm-required` that names the card. `null` for a write. */
export function laneArmCheckRefusal(verdict: LaneArmPostVerdict, entry: Pick<SettingEntry, 'place'>): { readonly word: string; readonly detail: string } | null {
  if (verdict.kind === 'write') return null;
  if (verdict.kind === 'confirm') return { word: 'confirm-required', detail: confirmRequiredDetail(entry) };
  const r = laneArmRefusalOf(verdict);
  return { word: r.word, detail: r.detail ?? r.word };
}
