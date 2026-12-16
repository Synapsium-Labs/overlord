// "When soft renewals happen", the door's decider (settings plan 2026-12-13, wave S3, Task 2; spec §3.3.11 R19). L1, context C3
// (`continuity/**`): pure. Lifted out of `POST /api/coord/renewal-mode` so the door and the settings writer
// (`renewalSettings.ts#renewalSettingWriters`) decide with one rule.
import { RENEWAL_MODES, isRenewalMode, type RenewalMode } from '../../../shared/continuity.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import { renewalModeOf } from './renewNow.js';

/** The catalogue path this door writes, spelled once among the settings files. */
export const RENEWAL_MODE_PATH = 'retiring.continuity.renewalMode' as const;
/** The catalogue entry the settings writer writes: its default is the literal `RENEWAL_MODE_DEFAULT`, read by `documentValue`. */
export const RENEWAL_MODE_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === RENEWAL_MODE_PATH)!;

/** The store's read of the setting, as `renewalModeOf` takes it. */
export type RenewalModeLive = Parameters<typeof renewalModeOf>[0];

export type RenewalModeDecision =
  | { readonly ok: true; readonly next: RenewalMode }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{ mode }`: one of the modes, or `bad-request` naming them. */
export function decideRenewalMode(body: unknown): RenewalModeDecision {
  const mode = body !== null && typeof body === 'object' ? (body as { mode?: unknown }).mode : undefined;
  if (!isRenewalMode(mode)) return { ok: false, word: 'bad-request', detail: `mode must be one of ${RENEWAL_MODES.join(', ')}` };
  return { ok: true, next: mode };
}

/** What the settings writer does with one change (plan section 3, the writer contract): the door's refusal, unchanged; a row
 *  that cannot be read, or holds a word this build does not know, `unmeasured`; a live value that is not the change's `from`
 *  (`null` is the default, read by `documentValue`) `moved`; the live value again `unchanged`; else the write. */
export type RenewalModeWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly next: RenewalMode };

export function decideRenewalModeWrite(from: unknown, to: unknown, live: RenewalModeLive): RenewalModeWriteDecision {
  const d = decideRenewalMode({ mode: to });
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  const now = renewalModeOf(live);
  if (now === null) return { kind: 'unmeasured', why: 'the renewal mode could not be read' };
  if (documentValue(RENEWAL_MODE_ENTRY, from) !== now) return { kind: 'moved', detail: `the setting is ${now} now` };
  return d.next === now ? { kind: 'unchanged' } : { kind: 'write', next: d.next };
}

/** The record-only feed row's body for a write, from the mode the write read before it (`null`: unreadable). */
export function renewalModeFeedLine(before: RenewalMode | null, next: RenewalMode, actor: string): string {
  return `when soft renewals happen: ${before ?? 'unreadable'} -> ${next}; by ${actor}`;
}
