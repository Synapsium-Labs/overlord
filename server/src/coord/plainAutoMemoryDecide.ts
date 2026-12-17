// "Auto memory for plain sessions", the door's decider (settings plan 2026-12-13, wave S3, Task 2; Overlord W1a, launch profiles
// PR B, spec §3.3.7 H14). L1, context C3 (the owner `shared/switches.ts` names for `plain-auto-memory`): pure. Lifted out of
// `POST /api/coord/plain-auto-memory` so the door and the settings writer (`launchSettingActs.ts#launchSettingWriters`) decide with
// one rule: the body's shape, what a write does with one change, and the feed line.
import {
  PLAIN_AUTO_MEMORY_CHOICES, isPlainAutoMemoryChoice, type PlainAutoMemoryChoice,
} from '../../../shared/plainAutoMemory.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import { plainAutoMemoryOf, type PlainAutoMemoryRead } from '../continuity/profileFor.js';

/** The switch row this door writes, spelled once among the settings files: the writer's catalogue entry is found by it. */
export const PLAIN_AUTO_MEMORY_SWITCH = 'plain-auto-memory' as const;
/** The catalogue entry the settings writer writes: its path, and its default, read by `documentValue`. */
export const PLAIN_AUTO_MEMORY_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.switch === PLAIN_AUTO_MEMORY_SWITCH)!;

export type PlainAutoMemoryDecision =
  | { readonly ok: true; readonly next: PlainAutoMemoryChoice }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{ choice }`: `off` or `on`, or `bad-request`. */
export function decidePlainAutoMemory(body: unknown): PlainAutoMemoryDecision {
  const b = body as { choice?: unknown } | null | undefined;
  const choice = b !== null && typeof b === 'object' ? b.choice : undefined;
  if (!isPlainAutoMemoryChoice(choice)) {
    return { ok: false, word: 'bad-request', detail: `choice must be one of ${PLAIN_AUTO_MEMORY_CHOICES.join(', ')}` };
  }
  return { ok: true, next: choice };
}

/** What the settings writer does with one change (plan section 3, the writer contract): the door's refusal, unchanged; a row
 *  that could not be read, or holds a word this build does not know, `unmeasured`; a live value that is not the change's `from`
 *  (`null`, the document's default, read by `documentValue`, the one reader the planner reads it with too) `moved`; the live
 *  value again `unchanged`; else the write. */
export type PlainAutoMemoryWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly next: PlainAutoMemoryChoice };

export function decidePlainAutoMemoryWrite(from: unknown, to: unknown, live: PlainAutoMemoryRead): PlainAutoMemoryWriteDecision {
  const d = decidePlainAutoMemory({ choice: to });
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  const read = plainAutoMemoryOf(live);
  if (read === null) return { kind: 'unmeasured', why: 'the plain auto memory setting could not be read' };
  // A lost row reads as the document's default (`null`); a stored choice as itself.
  const now = documentValue(PLAIN_AUTO_MEMORY_ENTRY, live.kind === 'row' ? read : null);
  const was = documentValue(PLAIN_AUTO_MEMORY_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${String(now)} now` };
  return d.next === now ? { kind: 'unchanged' } : { kind: 'write', next: d.next };
}

/** The record-only feed row's body for a write, from the choice the write read before it (`null`: it could not be read), or
 *  `null` when the setting did not move (no row is written). */
export function plainAutoMemoryFeedLine(before: PlainAutoMemoryChoice | null, next: PlainAutoMemoryChoice, actor: string): string | null {
  return before === next ? null : `auto memory for plain sessions: ${before ?? 'unreadable'} -> ${next}; by ${actor}`;
}
