// Kit W25, Task 7: fixtures shared by the install tests: a valid check, a fresh coordination database, and an install view.
import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { applySeed } from '../src/kit/kitStore.js';
import type { SeedPlan } from '../../shared/kit.js';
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

/** A fresh coordination database. SEEDED by default, by an empty seed (homes read, no plugin: a 'seed' event and no package row,
 *  which `seededOf` reads as seeded), since an install needs a seeded store (D-9971); `{ seeded: false }` leaves it unseeded. */
export function openFresh(o: { seeded?: boolean } = {}): DatabaseSync {
  const db = openCoordDb(path.join(mkTmp('ccrc-kit-install-'), '.ccrc', 'coord.db'));
  if (o.seeded !== false) {
    expect(applySeed(db, { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] } as SeedPlan, 'actor-a', 1)).toBe('seeded');
  }
  return db;
}

/** A valid check of `plugins` from source `source`, read through the one reader so a fixture the reader refuses fails here. */
export function checkOf(o: { plugins?: string[]; source?: string; commit?: string; unreadKeys?: string[]; template?: boolean; parts?: Record<string, string[]>; twg?: unknown } = {}): KitCheck {
  const source = o.source ?? 'repo-a';
  const commit = o.commit ?? COMMIT;
  const plugins = o.plugins ?? ['pkg-a'];
  const perPackage = plugins.map((p) => ({ name: `${p}@${source}`, lines: ['skills/skill-a/SKILL.md 10'] }));
  const listing = kitListingText(perPackage);
  const raw = {
    commit, source: { name: source, location: 'owner-a/repo-a' },
    packages: plugins.map((p) => ({
      name: `${p}@${source}`, plugin: p, manifestName: null, version: commit.slice(0, 12), bytes: 10, files: 1, wrapped: false,
      parts: { skills: ['skill-a'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: o.unreadKeys ?? [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [], ...o.parts },
      templates: o.template === true ? [{ path: 'flows/flow-a.json', text: '{"name":"flow-a"}' }] : [],
    })),
    tarSha256: TAR_SHA, tarBytes: 100, listing, listingSha256: createHash('sha256').update(listing).digest('hex'),
    ...(o.twg === undefined ? {} : { twg: o.twg }),
  };
  const read = readKitCheck(raw);
  if (read === null) throw new Error('the check fixture is off the reader\'s grammar');
  return read;
}

export const viewOf = (o: Partial<KitInstallView> = {}): KitInstallView => ({
  id: idOf(1), at: 1_000, actor: 'actor-a', source: SOURCE, state: 'checked', refusal: null, detail: null, check: checkOf(),
  sourceTrusted: null, layered: [], revision: 1, ...o,
});
