// "Stop a dead session's busy scopes", the door's decider (settings plan 2026-12-13, wave S3, Task 2; D-7994). L1, context C4
// (the owner `shared/switches.ts` names for the scope sweep's busy arm): pure. Lifted out of `POST /api/coord/scope-sweep` so the
// door and the settings writer (`workspaceSettingActs.ts#workspaceSettingWriters`) decide with one rule: the body's shape, what a
// write does with one change, and the feed line.
import type { MarkerState } from '../../../shared/api.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';

/** The catalogue entry the settings writer writes: its path, and its default, read by `documentValue`. Found by its path, not by
 *  the marker's constant: the marker's name has a closed set of holders, none of which may reach a write
 *  (`single-definition/switches-history.test.ts`), and this file needs only the entry. */
export const SCOPE_SWEEP_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'retiring.automation.scopeSweep')!;

export type ScopeSweepDecision =
  | { readonly ok: true; readonly on: boolean }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{on: boolean}` and nothing else, or `bad-request`. */
export function decideScopeSweep(body: unknown): ScopeSweepDecision {
  const b = body as { on?: unknown } | null | undefined;
  if (typeof b !== 'object' || b === null || Object.keys(b).join() !== 'on' || typeof b.on !== 'boolean') {
    return { ok: false, word: 'bad-request', detail: 'the body is {on: boolean} and nothing else' };
  }
  return { ok: true, on: b.on };
}

/** What the settings writer does with one change (plan section 3, the writer contract): the door's body refusal, unchanged; a
 *  marker that could not be measured `unmeasured`; a live marker that is not the change's `from` (`null`, the document's
 *  default, read by `documentValue`) `moved`; the live state again `unchanged`; else the write. The skew gate and the verb's
 *  own refusals are the act's. */
export type ScopeSweepWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly on: boolean };

export function decideScopeSweepWrite(from: unknown, to: unknown, busy: MarkerState): ScopeSweepWriteDecision {
  const d = decideScopeSweep({ on: to });
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  if (busy === 'unmeasurable') return { kind: 'unmeasured', why: 'the registry could not be listed, so the busy arm is not measured' };
  const now = busy === 'set';
  const was = documentValue(SCOPE_SWEEP_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${String(now)} now` };
  return d.on === now ? { kind: 'unchanged' } : { kind: 'write', on: d.on };
}

/** The record-only feed row's body for a write, or `null` when the marker did not move (no row is written). */
export function scopeSweepFeedLine(before: MarkerState, after: MarkerState, actor: string): string | null {
  return before === after ? null : `stopping a dead session's busy scopes: ${before} -> ${after}; by ${actor}`;
}
