// "Stop what a stopped session left in its pane", the door's decider (settings plan 2026-12-13, wave S3, Task 2; D-7902). L1,
// context C2 (the owner `shared/switches.ts` names for the pane-scope stop marker): pure. Lifted out of
// `POST /api/coord/pane-scope-stop` so the door and the settings writer (`paneScopeStopAct.ts#paneScopeStopWriters`) decide with
// one rule: the body's shape and what a write does with one change. The door records no feed row, so there is no feed line.
import type { MarkerState } from '../../../shared/api.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { documentValue } from '../../../shared/settingsDoc.js';

/** ccd's own words for the two states the verb takes (`ccd pane-scope-stop --state <state>`). */
export type PaneScopeStopState = 'live' | 'shadow';

/** The catalogue entry the settings writer writes: its path, and its default, read by `documentValue`. Found by its path, not by
 *  the marker's constant: the marker's name has a closed set of holders, none of which may reach a write
 *  (`single-definition/switches-history.test.ts`), and this file needs only the entry. */
export const PANE_SCOPE_STOP_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'retiring.automation.paneScopeStop')!;

export type PaneScopeStopDecision =
  | { readonly ok: true; readonly state: PaneScopeStopState }
  | { readonly ok: false; readonly word: 'bad-request' };

/** The door's body, `{ state: 'live' | 'shadow' }` and nothing else, or `bad-request` (which the door sends with no detail). */
export function decidePaneScopeStop(body: unknown): PaneScopeStopDecision {
  const b = body as { state?: unknown } | null | undefined;
  if (typeof b !== 'object' || b === null || Object.keys(b).join() !== 'state' || (b.state !== 'live' && b.state !== 'shadow')) {
    return { ok: false, word: 'bad-request' };
  }
  return { ok: true, state: b.state };
}

/** What the marker says, in the door's words: `set` is `live`, `clear` is `shadow`; a registry that could not be listed is `null`. */
export const paneScopeStopStateOf = (marker: MarkerState): PaneScopeStopState | null =>
  (marker === 'unmeasurable' ? null : marker === 'set' ? 'live' : 'shadow');

/** What the settings writer does with one change (plan section 3, the writer contract): the door's body refusal, unchanged; a
 *  marker that could not be measured `unmeasured`; a live marker that is not the change's `from` (`null`, the document's
 *  default, read by `documentValue`) `moved`; the live state again `unchanged`; else the write. The skew gate and the verb's own
 *  refusals are the act's. */
export type PaneScopeStopWriteDecision =
  | { readonly kind: 'refused'; readonly word: 'bad-request'; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'write'; readonly state: PaneScopeStopState };

export function decidePaneScopeStopWrite(from: unknown, to: unknown, marker: MarkerState): PaneScopeStopWriteDecision {
  const d = decidePaneScopeStop({ state: to });
  // The door sends no detail with this refusal; the writer's detail is the word.
  if (!d.ok) return { kind: 'refused', word: d.word, detail: d.word };
  const now = paneScopeStopStateOf(marker);
  if (now === null) return { kind: 'unmeasured', why: 'the registry could not be listed, so the pane-scope stop marker is not measured' };
  const was = documentValue(PANE_SCOPE_STOP_ENTRY, from);
  if (was !== now) return { kind: 'moved', detail: `the setting is ${now} now` };
  return d.state === now ? { kind: 'unchanged' } : { kind: 'write', state: d.state };
}
