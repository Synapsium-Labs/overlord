// Kit W25, Task 7: fixtures shared by the install tests: a valid check, a fresh coordination database, and an install view.
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { kitListingText, readKitCheck, type KitCheck, type KitInstallSource, type KitInstallView } from '../../shared/kitInstall.js';
import { mkTmp } from './tmpHelpers.js';

export const COMMIT = 'c'.repeat(40);
export const VERSION = COMMIT.slice(0, 12);
export const TAR_SHA = 'b'.repeat(64);
export const SOURCE: KitInstallSource = { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null };
export const idOf = (n: number): string => n.toString(16).padStart(32, '0');

export const openFresh = (): DatabaseSync => openCoordDb(path.join(mkTmp('ccrc-kit-install-'), '.ccrc', 'coord.db'));

/** A valid check of `plugins` from source `source`, read through the one reader so a fixture the reader refuses fails here. */
export function checkOf(o: { plugins?: string[]; source?: string; commit?: string; unreadKeys?: string[]; template?: boolean } = {}): KitCheck {
  const source = o.source ?? 'repo-a';
  const commit = o.commit ?? COMMIT;
  const plugins = o.plugins ?? ['pkg-a'];
  const perPackage = plugins.map((p) => ({ name: `${p}@${source}`, lines: ['skills/skill-a/SKILL.md 10'] }));
  const listing = kitListingText(perPackage);
  const raw = {
    commit, source: { name: source, location: 'owner-a/repo-a' },
    packages: plugins.map((p) => ({
      name: `${p}@${source}`, plugin: p, manifestName: null, version: commit.slice(0, 12), bytes: 10, files: 1, wrapped: false,
      parts: { skills: ['skill-a'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: o.unreadKeys ?? [], lspServers: [], monitors: [], otherLocations: [] },
      templates: o.template === true ? [{ path: 'flows/flow-a.json', text: '{"name":"flow-a"}' }] : [],
    })),
    tarSha256: TAR_SHA, tarBytes: 100, listing, listingSha256: createHash('sha256').update(listing).digest('hex'),
  };
  const read = readKitCheck(raw);
  if (read === null) throw new Error('the check fixture is off the reader\'s grammar');
  return read;
}

export const viewOf = (o: Partial<KitInstallView> = {}): KitInstallView => ({
  id: idOf(1), at: 1_000, actor: 'actor-a', source: SOURCE, state: 'checked', refusal: null, detail: null, check: checkOf(),
  sourceTrusted: null, layered: [], revision: 1, ...o,
});
