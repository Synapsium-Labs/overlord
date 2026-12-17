// "Coordinator advisor", the door's decider (settings plan 2026-12-13, wave S3, Task 2; plan 2026-11-23-coordinator-advisor,
// D-8967). L1, context C3 (the owner `shared/switches.ts` names for `coordinator-advisor`): pure. Lifted out of
// `POST /api/coord/coordinator-advisor` so the door and the settings writers (`launchSettingActs.ts#launchSettingWriters`) decide
// with one rule. The door's body is the whole setting, `{choice, cap, scope}`; the catalogue holds it as TWO entries (the choice
// word and the cap int, the scope being no entry), so each writer reads the stored setting and writes it whole with only its own
// field changed, the scope as stored. A stored setting that cannot be read, or holds a word this build does not know, is
// `unmeasured`: nothing is written over it.
import {
  ADVISOR_CAP_MAX, ADVISOR_CAP_MIN, ADVISOR_CHOICES, ADVISOR_SCOPE_MAX_IDS, advisorScopeOf, isAdvisorCap, isAdvisorChoice,
  type CoordinatorAdvisorSetting,
} from '../../../shared/coordinatorAdvisor.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import { coordinatorAdvisorOf, type CoordinatorAdvisorRead } from '../continuity/advisorPolicy.js';

/** The switch row the choice word writes, spelled once among the settings files: the choice entry is found by it. */
export const COORDINATOR_ADVISOR_SWITCH = 'coordinator-advisor' as const;
/** The catalogue entry of the choice word. */
export const ADVISOR_CHOICE_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.switch === COORDINATOR_ADVISOR_SWITCH)!;
/** The catalogue entry of the daily cap: found by its path, spelled once here. */
export const ADVISOR_CAP_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'retiring.automation.coordinatorAdvisorCap')!;

/** The door's one refusal detail for a choice, cap or scope that is not one. */
export const ADVISOR_BAD_BODY_DETAIL =
  `choice must be one of ${ADVISOR_CHOICES.join(', ')}, cap ${ADVISOR_CAP_MIN}..${ADVISOR_CAP_MAX}, scope {kind:'all'} or {kind:'sessions', ids} (1..${ADVISOR_SCOPE_MAX_IDS} session ids)`;

export type CoordinatorAdvisorDecision =
  | { readonly ok: true; readonly next: CoordinatorAdvisorSetting }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{choice, cap, scope}`: each one the narrowing of its own field, the scope's ids sorted, or `bad-request`. */
export function decideCoordinatorAdvisor(body: unknown): CoordinatorAdvisorDecision {
  const b = (body ?? {}) as { choice?: unknown; cap?: unknown; scope?: unknown };
  const scope = advisorScopeOf(b.scope);
  if (!isAdvisorChoice(b.choice) || !isAdvisorCap(b.cap) || scope === null) {
    return { ok: false, word: 'bad-request', detail: ADVISOR_BAD_BODY_DETAIL };
  }
  return { ok: true, next: { choice: b.choice, cap: b.cap, scope } };
}

/** What a settings writer does with one change (plan section 3, the writer contract). Both writers answer in these arms. */
export type CoordinatorAdvisorWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly next: CoordinatorAdvisorSetting };

/** The door's decider over one field alone: the body is whole, the other two fields being valid stand-ins, so only this field
 *  can be refused, with the door's one detail. A writer's check asks it; the stored values are the write's. */
export function decideAdvisorFieldBody(field: 'choice' | 'cap', to: unknown): CoordinatorAdvisorDecision {
  return decideCoordinatorAdvisor({
    choice: field === 'choice' ? to : ADVISOR_CHOICES[0], cap: field === 'cap' ? to : ADVISOR_CAP_MIN, scope: { kind: 'all' },
  });
}

/** One field's write over the stored setting: the door's refusal of the field, unchanged; a stored setting that cannot be read
 *  `unmeasured`; a live field that is not the change's `from` (`null`, the document's default, read by `documentValue`) `moved`;
 *  the live field again `unchanged`; else the whole setting with only this field changed, the other field and the scope as stored. */
function decideFieldWrite<K extends 'choice' | 'cap'>(
  field: K, entry: SettingEntry, from: unknown, to: unknown, live: CoordinatorAdvisorRead,
): CoordinatorAdvisorWriteDecision {
  const stored = coordinatorAdvisorOf(live);
  // A bad value is refused first, by the door's own narrowing, whatever the row holds.
  const probe = decideAdvisorFieldBody(field, to);
  if (!probe.ok) return { kind: 'refused', word: probe.word, detail: probe.detail };
  if (stored === null) return { kind: 'unmeasured', why: 'the coordinator advisor setting could not be read' };
  // A lost row reads as the document's default (`null`); a stored field as itself.
  const now = documentValue(entry, live.kind === 'row' ? stored[field] : null);
  const was = documentValue(entry, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${String(now)} now` };
  if (probe.next[field] === now) return { kind: 'unchanged' };
  const whole = decideCoordinatorAdvisor({ ...stored, [field]: to });
  return whole.ok ? { kind: 'write', next: whole.next } : { kind: 'refused', word: whole.word, detail: whole.detail };
}

/** The choice word's write. */
export const decideAdvisorChoiceWrite = (from: unknown, to: unknown, live: CoordinatorAdvisorRead): CoordinatorAdvisorWriteDecision =>
  decideFieldWrite('choice', ADVISOR_CHOICE_ENTRY, from, to, live);

/** The daily cap's write. */
export const decideAdvisorCapWrite = (from: unknown, to: unknown, live: CoordinatorAdvisorRead): CoordinatorAdvisorWriteDecision =>
  decideFieldWrite('cap', ADVISOR_CAP_ENTRY, from, to, live);

/** The setting as the feed row words it. */
const advisorWord = (v: CoordinatorAdvisorSetting | null): string =>
  (v === null ? 'unreadable' : `${v.choice}, cap ${v.cap}, ${v.scope.kind === 'all' ? 'every coordinator' : v.scope.ids.join(' ')}`);

/** The record-only feed row's body for a write, from the setting the write read before it (`null`: it could not be read), or
 *  `null` when the setting did not move (no row is written). */
export function coordinatorAdvisorFeedLine(before: CoordinatorAdvisorSetting | null, next: CoordinatorAdvisorSetting, actor: string): string | null {
  return JSON.stringify(before) === JSON.stringify(next) ? null
    : `coordinator advisor: ${advisorWord(before)} -> ${advisorWord(next)}; by ${actor}`;
}
