// The renewal backstop, the door's decider (settings plan 2026-12-13, wave S3, Task 2; R19, Table 11.1d). L1, context C3
// (`continuity/**`): pure. Lifted out of `POST /api/continuity/renewal-backstop` so the door and the settings writer
// (`renewalSettings.ts#renewalSettingWriters`) decide with one rule. The entry is the door's whole body, `{ hour, zone }`.
import { BACKSTOP_ZONE_MAX, isBackstopHour, isBackstopZone, type BackstopRead } from '../../../shared/renewal-readings.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';

/** The catalogue path this door writes, spelled once among the settings files. */
export const BACKSTOP_PATH = 'retiring.continuity.renewalBackstop' as const;
/** The catalogue entry the settings writer writes: its default is the literal `BACKSTOP_DEFAULT`, read by `documentValue`. */
export const BACKSTOP_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === BACKSTOP_PATH)!;

export interface BackstopChoice { readonly hour: number; readonly zone: string }

export type BackstopDecision =
  | { readonly ok: true; readonly next: BackstopChoice }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{ hour, zone }`: both required. The hour first, then the zone, as the door answered them. */
export function decideBackstop(body: unknown): BackstopDecision {
  const hour = body !== null && typeof body === 'object' ? (body as { hour?: unknown }).hour : undefined;
  const zone = body !== null && typeof body === 'object' ? (body as { zone?: unknown }).zone : undefined;
  if (!isBackstopHour(hour)) return { ok: false, word: 'bad-request', detail: 'hour must be a whole number from 0 to 23' };
  if (!isBackstopZone(zone)) {
    return { ok: false, word: 'bad-request', detail: `zone must be an IANA time zone name of at most ${BACKSTOP_ZONE_MAX} characters` };
  }
  return { ok: true, next: { hour, zone } };
}

/** What the settings writer does with one change: the door's refusal, unchanged; a row the store cannot read `unmeasured`
 *  (never the default in its place); a live row that is not the change's `from` (`null` is `BACKSTOP_DEFAULT`, read by
 *  `documentValue`), compared by hour and zone, `moved`; the live row again `unchanged`; else the write. */
export type BackstopWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly next: BackstopChoice };

const sameChoice = (a: unknown, b: BackstopChoice): boolean =>
  a !== null && typeof a === 'object' && (a as { hour?: unknown }).hour === b.hour && (a as { zone?: unknown }).zone === b.zone;

export function decideBackstopWrite(from: unknown, to: unknown, live: BackstopRead): BackstopWriteDecision {
  const d = decideBackstop(to);
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  if (!live.ok) return { kind: 'unmeasured', why: live.detail };
  const now: BackstopChoice = { hour: live.backstop.hour, zone: live.backstop.zone };
  if (!sameChoice(documentValue(BACKSTOP_ENTRY, from), now)) return { kind: 'moved', detail: `the setting is ${now.hour} ${now.zone} now` };
  return sameChoice(d.next, now) ? { kind: 'unchanged' } : { kind: 'write', next: d.next };
}
