// The settings document, composed (settings plan 2026-12-13, wave S1, Task 3; spec 2026-12-08 §2.1). L1, context K: a pure
// function over what `readings.ts` (L3) gathered. It decides how each reading is spelled in the document and nothing else:
//   - an unreadable reading, or a value outside its entry's check, is `{"unreadable":true}` and its path is listed under
//     `measured.unreadable`, never a default and never `null` (G24);
//   - an `auto` entry whose reading is derived is `"auto"` (review 5935's F2); its override value otherwise;
//   - any other entry holding its default is `null` (spec Table 3); its value otherwise;
//   - an `elsewhere` entry is its `{"doItThere": place}` pointer (G17); a stop or a measured value is its reading as read,
//     once it fits its entry's check like any other.
import { SETTINGS_CATALOGUE, SETTING_SECTIONS, UNREADABLE, entryFor, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { canon, doItThere, documentValue, valueFits, type SettingsDocument } from '../../../shared/settingsDoc.js';
import { revisionOf } from './revision.js';

/** One value as an owner's reader answered it. `derived` says an `auto` entry holds the measured or derived value, with no
 *  override standing. */
export type Reading = { readonly value: unknown; readonly derived?: boolean } | { readonly unreadable: string };
/** One reading, at the document keys it fills (`['accounts', 'lane-a', 'pool']`): keys, not a dotted path, because a project name
 *  or a decision row may hold a dot. */
export interface ReadingRow { readonly keys: readonly string[]; readonly reading: Reading }
/** What `readings.ts` gathered: every concrete value it read, and every collection it could not list (`['accounts']`), with why. */
export interface SettingsReadings {
  readonly rows: readonly ReadingRow[];
  readonly unlisted: readonly { readonly keys: readonly string[]; readonly why: string }[];
}

type Obj = Record<string, unknown>;
const hasPlaceholder = (p: string): boolean => /<(node|id|name|row)>/.test(p);

const setAt = (root: Obj, keys: readonly string[], v: unknown): void => {
  let o = root;
  for (const k of keys.slice(0, -1)) {
    const next = o[k];
    if (typeof next !== 'object' || next === null || Array.isArray(next)) o[k] = {};
    o = o[k] as Obj;
  }
  o[keys[keys.length - 1]!] = v;
};

/** The entry's default as a value, or undefined for an `auto` entry: what `null` stands for, read by `documentValue`, the one
 *  reader of that rule (call 5594), so the export spells `null` for exactly the value the planner reads a `null` as. */
const defaultOf = (entry: SettingEntry): unknown => (entry.default.kind === 'auto' ? undefined : documentValue(entry, null));

/** How one reading is spelled at one entry, or the reason it is unreadable. */
function spell(entry: SettingEntry, reading: Reading): { value: unknown } | { unreadable: string } {
  if ('unreadable' in reading) return { unreadable: reading.unreadable };
  const outside = reading.value !== null && !valueFits(entry, reading.value);
  // A read-only reading is checked too, its text maxima included, and then spelled as read (review 5952's F16).
  if (entry.write === 'read-only') return outside ? { unreadable: 'the value read is outside its check' } : { value: reading.value };
  if (entry.default.kind === 'auto' && reading.derived === true) return { value: 'auto' };
  if (outside) return { unreadable: 'the value read is outside its check' };
  const d = defaultOf(entry);
  if (d !== undefined && canon(d) === canon(reading.value)) return { value: null };
  return { value: reading.value };
}

/** The document, from what the readers answered, with its revision. */
export function composeDocument(readings: SettingsReadings): SettingsDocument {
  const doc: Obj = { version: 1, revision: '' };
  for (const s of SETTING_SECTIONS) doc[s] = {};
  const unreadable: string[] = [];
  const byPath = new Map<string, ReadingRow>();
  for (const row of readings.rows) byPath.set(row.keys.join('.'), row);

  for (const entry of SETTINGS_CATALOGUE) {
    if (entry.path === 'measured.unreadable') continue;
    if (entry.value.kind === 'elsewhere') { setAt(doc, entry.path.split('.'), doItThere(entry.place)); continue; }
    if (!hasPlaceholder(entry.path)) {
      const row = byPath.get(entry.path);
      const s = spell(entry, row?.reading ?? { unreadable: 'no reader for it in this build' });
      if ('unreadable' in s) { unreadable.push(entry.path); setAt(doc, entry.path.split('.'), UNREADABLE); }
      else setAt(doc, entry.path.split('.'), s.value);
      continue;
    }
    for (const row of readings.rows) {
      const path = row.keys.join('.');
      if (entryFor(path) !== entry) continue;
      const s = spell(entry, row.reading);
      if ('unreadable' in s) { unreadable.push(path); setAt(doc, row.keys, UNREADABLE); }
      else setAt(doc, row.keys, s.value);
    }
  }
  for (const u of readings.unlisted) {
    unreadable.push(u.keys.join('.'));
    setAt(doc, u.keys, UNREADABLE);
  }
  (doc['measured'] as Obj)['unreadable'] = [...new Set(unreadable)].sort();
  const out = doc as SettingsDocument;
  return { ...out, revision: revisionOf(out) };
}
