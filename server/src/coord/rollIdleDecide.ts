// "Roll idle sessions", the door's decider (settings plan 2026-12-13, wave S2, Task 2; D-7453, D-8276). L1, context C4 (the
// owner `shared/switches.ts` names for `roll-idle-targets`, beside `coord/rollTarget.ts`): pure. Lifted out of
// `POST /api/coord/roll-idle` so the door and the settings writer (`rollIdleAct.ts#rollIdleWriters`) decide with one rule.
import { CLAUDE_ROLL_TARGETS, isClaudeRollTargets, type ClaudeRollTargets } from '../../../shared/claudeVersion.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';
import { rollTargetsOf, type RollSettingsRead } from './rollTarget.js';

/** The switch row this door writes, spelled once among the settings files: the writer's catalogue entry is found by it.
 *  The Overlord's board read (`overlordBoardRead.ts`) spells the row's name too, for its own reading of the row. */
export const ROLL_IDLE_SWITCH = 'roll-idle-targets' as const;
/** The catalogue entry the settings writer writes: its path, and its default, read by `documentValue`. */
export const ROLL_IDLE_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.switch === ROLL_IDLE_SWITCH)!;

export type RollTargetsDecision =
  | { readonly ok: true; readonly next: ClaudeRollTargets }
  | { readonly ok: false; readonly word: 'bad-request'; readonly detail: string };

/** The door's body, `{ targets }`: one of the three choices, or `bad-request`. The plan's decider shape
 *  (`decide<Door>(body, live)`): this door's rule needs nothing of the live row, so `live` is read by the act alone. */
export function decideRollTargets(body: unknown, _live?: RollSettingsRead): RollTargetsDecision {
  const targets = body !== null && typeof body === 'object' ? (body as { targets?: unknown }).targets : undefined;
  if (!isClaudeRollTargets(targets)) {
    return { ok: false, word: 'bad-request', detail: `targets must be one of ${CLAUDE_ROLL_TARGETS.join(', ')}` };
  }
  return { ok: true, next: targets };
}

/** What the settings writer does with one change (plan section 3, the writer contract): the door's refusal, unchanged; an
 *  unreadable row `unmeasured`; a live value that is not the change's `from` (`null`, the document's default, read by
 *  `documentValue`, the one reader the planner reads it with too, so the two never disagree on what null meant; call 5594)
 *  `moved`; the live value again `unchanged`; else the write. */
export type RollWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly next: ClaudeRollTargets };

export function decideRollWrite(from: unknown, to: unknown, live: RollSettingsRead): RollWriteDecision {
  const d = decideRollTargets({ targets: to });
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.detail };
  const now = rollTargetsOf(live);
  if (now === null) return { kind: 'unmeasured', why: 'the roll setting could not be read' };
  const was = documentValue(ROLL_IDLE_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${now} now` };
  return d.next === now ? { kind: 'unchanged' } : { kind: 'write', next: d.next };
}

/** The record-only feed row's body for a write, from the row the write read before it, or `null` when the setting did not
 *  move (no row is written). */
export function rollIdleFeedLine(before: RollSettingsRead, next: ClaudeRollTargets, actor: string): string | null {
  const was = rollTargetsOf(before);
  return was === next ? null : `roll idle sessions: ${was ?? 'unreadable'} -> ${next}; by ${actor}`;
}
