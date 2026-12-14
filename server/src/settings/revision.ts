// The settings document's revision (settings plan 2026-12-13, wave S1, Task 3; spec 2026-12-08 §2.2). L1, context K: pure.
// The first 8 hex of sha-256 over the canonical JSON of every key whose entry is not `read-only`, so a stop or a measured value
// moving never makes a paste stale (spec Table 3, "The revision covers changeable keys only").
import { createHash } from 'node:crypto';
import { entryFor } from '../../../shared/settingsCatalogue.js';
import { canon, type SettingsDocument } from '../../../shared/settingsDoc.js';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every leaf of the document that a revision covers, as [path, value], in path order. A leaf is the first path the catalogue
 *  names; a subtree the catalogue does not name (an export's unreadable mark over a whole collection) is a leaf of its own. */
export function revisedLeaves(doc: SettingsDocument): [string, unknown][] {
  const out: [string, unknown][] = [];
  const visit = (path: string, v: unknown): void => {
    const entry = entryFor(path);
    if (entry !== null) { if (entry.write !== 'read-only') out.push([path, v]); return; }
    if (isObj(v) && Object.keys(v).length > 0 && !('unreadable' in v)) {
      for (const k of Object.keys(v)) visit(`${path}.${k}`, v[k]);
      return;
    }
    out.push([path, v]);
  };
  for (const section of Object.keys(doc)) {
    if (section === 'version' || section === 'revision' || section === 'stops' || section === 'measured') continue;
    const v = (doc as Record<string, unknown>)[section];
    if (isObj(v) && Object.keys(v).length === 0) continue;
    visit(section, v);
  }
  return out.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The document's revision: 8 hex. */
export function revisionOf(doc: SettingsDocument): string {
  return createHash('sha256').update(canon(revisedLeaves(doc))).digest('hex').slice(0, 8);
}
