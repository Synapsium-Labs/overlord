// L3 adapter, context C12 (Kit): the flow template files of the packages the kit store holds (Kit wave 25, Task 9; wave 19's carry,
// D-9839). `kit_package_templates` is written by `kitStore.ts#recordInstall`, the one writer, with each package's `flows/<stem>.json`
// texts; this is the one reader the Flows doors' `packageTemplateFiles` port is wired to. It reads only the rows of each package's
// CURRENT version (`kit_packages.version`), so an older stored version contributes nothing.
//
// EVERY FAILURE KEEPS ITS WORD (no overloaded empty list): a store with no package templates is `read` with no files; a missing
// database, a failed query, a missing table and a row that does not have the shape the writer gives it (a name, version, path or
// text that is not a string) are each `unreadable` with why, and the doors refuse where a template is named, never reading
// "unreadable" as "no packages". The adapter decides nothing: which file is a template, and which is skipped, is `templates.ts`'s.
import type { DatabaseSync } from 'node:sqlite';
import type { PackageTemplateRead } from '../flows/templates.js';

const whyOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The port `registerFlowsRoutes` reads per request, over the coord database `db()` answers at that moment. */
export function packageTemplateSourceOf(db: () => DatabaseSync | undefined): () => PackageTemplateRead {
  return () => {
    const handle = db();
    if (handle === undefined) return { kind: 'unreadable', detail: 'the coordination database is not open' };
    let rows: unknown[];
    try {
      rows = handle.prepare(
        'SELECT t.name AS name, t.version AS version, t.path AS path, t.text AS text FROM kit_package_templates t '
        + 'JOIN kit_packages p ON p.name = t.name AND p.version = t.version ORDER BY t.name, t.path',
      ).all();
    } catch (err) {
      return { kind: 'unreadable', detail: whyOf(err) };
    }
    const files: { package: string; version: string; path: string; text: string }[] = [];
    for (const r of rows) {
      const row = r as Record<string, unknown>;
      const { name, version, path, text } = row;
      if (typeof name !== 'string' || typeof version !== 'string' || typeof path !== 'string' || typeof text !== 'string') {
        return { kind: 'unreadable', detail: `a stored template row of ${typeof name === 'string' ? name : 'a package'} does not read` };
      }
      files.push({ package: name, version, path, text });
    }
    return { kind: 'read', files };
  };
}
