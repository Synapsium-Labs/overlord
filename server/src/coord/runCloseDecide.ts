// "Run close", the door's decider (settings plan 2026-12-13, wave S3, Task 2; D-8077, spec 2026-11-04 §12.3, o12). L1, context C5
// (the owner `shared/switches.ts` names for the three `run-close-*-choice` rows): pure. Lifted out of
// `POST /api/coord/run-close` so the door and the settings writers (`coordSettingActs.ts#coordSettingWriters`) decide with one
// rule: the body's shape, the `on` refusal while the lanes are held (o12), and what a write does with one change.
import {
  RUN_CLOSE_GROUPS, isRunCloseChoice, isRunCloseGroup, type RunCloseChoice, type RunCloseGroup,
} from '../../../shared/run-close.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import type { SwitchName } from '../../../shared/switches.js';
import { runCloseHeldOf } from './runCloseSwitch.js';

/** Each group's switch row, spelled once among the settings files: the writer's catalogue entry is found by it. */
const RUN_CLOSE_GROUP_SWITCH: Readonly<Record<RunCloseGroup, SwitchName>> = {
  'never-started': 'run-close-never-started-choice',
  'claimant-crashed': 'run-close-claimant-crashed-choice',
  'claimant-gone': 'run-close-claimant-gone-choice',
};
/** The catalogue entry each group's settings writer writes: its path, and its default, read by `documentValue`. */
export const RUN_CLOSE_ENTRIES: Readonly<Record<RunCloseGroup, SettingEntry>> = Object.fromEntries(
  RUN_CLOSE_GROUPS.map((g) => [g, SETTINGS_CATALOGUE.find((e) => e.switch === RUN_CLOSE_GROUP_SWITCH[g])!]),
) as Record<RunCloseGroup, SettingEntry>;

export type RunCloseDecision =
  | { readonly ok: true; readonly group: RunCloseGroup; readonly choice: RunCloseChoice }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{group, choice}` and nothing else, or `bad-request`. */
export function decideRunClose(body: unknown): RunCloseDecision {
  const b = body as { group?: unknown; choice?: unknown } | null | undefined;
  if (typeof b !== 'object' || b === null || Array.isArray(b) || Object.keys(b).sort().join() !== 'choice,group'
    || !isRunCloseGroup(b.group) || !isRunCloseChoice(b.choice)) {
    return { ok: false, word: 'bad-request',
      detail: "the body is {group:'never-started'|'claimant-crashed'|'claimant-gone', choice:'off'|'shadow'|'on'} and nothing else" };
  }
  return { ok: true, group: b.group, choice: b.choice };
}

/** o12: nothing is armed while the lanes are held. `off` and `shadow` are the safe directions and always go through; `on` is
 *  refused while coordination or reclamation is paused or the registry will not list (`names` is that listing, or `null`),
 *  with the door's own words: `registry-unread` for a listing that did not read, `coordination-paused` otherwise, its detail
 *  the held word. */
export function decideRunCloseHeld(choice: RunCloseChoice, names: readonly string[] | null):
  { readonly word: 'registry-unread' | 'coordination-paused'; readonly detail: string } | null {
  if (choice !== 'on') return null;
  const held = runCloseHeldOf(names);
  return held === null ? null : { word: names === null ? 'registry-unread' : 'coordination-paused', detail: held };
}

/** One group's live row, as the act read it (`CoordStore.runCloseSetting` and `runCloseChoice`): its choice and write time, or
 *  why it could not be read. `updatedAt` is `null` for a lost row, which the store folds into `shadow` and the reader of the
 *  document spells unreadable, never the default (review 5952's F15). */
export type RunCloseLive =
  | { readonly kind: 'row'; readonly choice: RunCloseChoice; readonly updatedAt: number | null }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** What the settings writer does with one change (plan section 3, the writer contract): the door's refusal, unchanged; an
 *  unreadable or lost row `unmeasured`; a live choice that is not the change's `from` (`null`, the document's default, read by
 *  `documentValue`) `moved`; the live choice again `unchanged`; else the write. */
export type RunCloseWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request' | 'registry-unread' | 'coordination-paused'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly group: RunCloseGroup; readonly choice: RunCloseChoice };

export function decideRunCloseWrite(group: RunCloseGroup, from: unknown, to: unknown, live: RunCloseLive, names: readonly string[] | null):
  RunCloseWriteDecision {
  const d = decideRunClose({ group, choice: to });
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  if (live.kind === 'unreadable') return { kind: 'unmeasured', why: live.detail };
  if (live.updatedAt === null) return { kind: 'unmeasured', why: 'the run-close row is missing' };
  const held = decideRunCloseHeld(d.choice, names);
  if (held !== null) return { kind: 'refused', word: held.word, detail: held.detail };
  const was = documentValue(RUN_CLOSE_ENTRIES[group], from);
  if (was !== live.choice) return { kind: 'moved', detail: `the setting is ${live.choice} now` };
  return d.choice === live.choice ? { kind: 'unchanged' } : { kind: 'write', group, choice: d.choice };
}

/** The record-only feed row's body for a write, or `null` when the group's choice did not move (no row is written). */
export function runCloseFeedLine(group: RunCloseGroup, was: RunCloseChoice, choice: RunCloseChoice, actor: string): string | null {
  return was === choice ? null : `the ${group} run-close group: ${was} -> ${choice}; by ${actor}`;
}
