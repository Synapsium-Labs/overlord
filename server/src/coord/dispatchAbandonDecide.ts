// "Abandon a dispatch that never came back", the door's decider (settings plan 2026-12-13, wave S3, Task 2; D-7319). L1,
// context C5 (the owner `shared/switches.ts` names for `dispatch-abandon-choice`): pure. Lifted out of
// `POST /api/coord/dispatch-abandon` so the door and the settings writer (`coordSettingActs.ts#coordSettingWriters`) decide
// with one rule.
import { isDispatchAbandonChoice, type DispatchAbandonChoice } from '../../../shared/dispatch-abandon.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import type { DispatchAbandonRead } from './deadDispatch.js';

/** The switch row this door writes, spelled once among the settings files: the writer's catalogue entry is found by it. */
export const DISPATCH_ABANDON_SWITCH = 'dispatch-abandon-choice' as const;
/** The catalogue entry the settings writer writes: its path, and its default, read by `documentValue`. */
export const DISPATCH_ABANDON_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.switch === DISPATCH_ABANDON_SWITCH)!;

export type DispatchAbandonDecision =
  | { readonly ok: true; readonly next: DispatchAbandonChoice }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{choice}` and nothing else: `on` or `off`, or `bad-request`. */
export function decideDispatchAbandon(body: unknown): DispatchAbandonDecision {
  const keys = body !== null && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : null;
  const choice = keys !== null && keys.length === 1 && keys[0] === 'choice' ? (body as { choice: unknown }).choice : undefined;
  if (!isDispatchAbandonChoice(choice)) {
    return { ok: false, word: 'bad-request', detail: "the body is {choice:'on'|'off'} and nothing else" };
  }
  return { ok: true, next: choice };
}

/** The door's refusal of a row that cannot be read: nothing is written over a read that failed. Null for any other read. */
export function dispatchAbandonUnreadable(read: DispatchAbandonRead): { readonly word: 'state-unreadable'; readonly detail: string } | null {
  return read.kind === 'unreadable' ? { word: 'state-unreadable', detail: read.detail } : null;
}

/** What the settings writer does with one change (plan section 3, the writer contract): the door's refusal, unchanged; an
 *  unreadable row `unmeasured`; a live value that is not the change's `from` (`null`, the document's default, read by
 *  `documentValue`, the one reader the planner reads it with too) `moved`; the live value again `unchanged`; else the write. */
export type DispatchAbandonWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly next: DispatchAbandonChoice };

export function decideDispatchAbandonWrite(from: unknown, to: unknown, live: DispatchAbandonRead): DispatchAbandonWriteDecision {
  const d = decideDispatchAbandon({ choice: to });
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  if (live.kind === 'unreadable') return { kind: 'unmeasured', why: live.detail };
  // A lost row reads as the document's default (`null`), as the reader spells it; a stored token as itself.
  const now = documentValue(DISPATCH_ABANDON_ENTRY, live.kind === 'row' ? live.choice : null);
  const was = documentValue(DISPATCH_ABANDON_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${String(now)} now` };
  return d.next === now ? { kind: 'unchanged' } : { kind: 'write', next: d.next };
}

/** The record-only feed row's body for a write, or `null` when the stored word did not move (no row is written). */
export function dispatchAbandonFeedLine(before: string, after: string, actor: string): string | null {
  return before === after ? null : `abandoning dispatches that never came back: ${before} -> ${after}; by ${actor}`;
}
