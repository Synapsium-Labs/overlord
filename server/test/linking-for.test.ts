// Projects P2 (plan `docs/superpowers/plans/2026-12-16-projects-p2.md`, D-9814): a programme's tracker reads answer from its
// project. `CoordStore#linkingFor(project, programme)` takes the tracker facts of the programme's project's `trackerOf`
// repository and keeps the repository's own facts. With no project, no tracker or no programme, it is `linkingOf`.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { assignProgramme, createProduct, setSources } from '../src/coord/productsStore.js';
import { mkTmp } from './tmpHelpers.js';

const fixture = (): { coord: CoordStore; product: number } => {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-linking-for-'), '.ccrc', 'coord.db')));
  const db = coord.db;
  db.prepare("INSERT INTO project_linking (project, teamKey, override, initiatives, linearOwner, teamWorkspace) VALUES ('repo-a', 'AAA', 'private', 'on', NULL, 'ws-a')").run();
  db.prepare("INSERT INTO project_linking (project, teamKey, override, initiatives, linearOwner, teamWorkspace, visibility, slug, template, measuredAt) VALUES ('repo-b', 'BBB', NULL, 'off', 'lane-a-coord', 'ws-b', 'public', 'owner-a/repo-b', 'present', 5)").run();
  for (const [slug, home] of [['prog-a', 'repo-a'], ['prog-b', 'repo-a']]) {
    db.prepare("INSERT INTO programs (slug, title, createdAt, state, homeProject) VALUES (?, 'T', 1, 'active', ?)").run(slug, home);
  }
  const p = createProduct(db, 'product-a', ['repo-a', 'repo-b'], 1);
  if (!p.ok) throw new Error('fixture');
  assignProgramme(db, 'prog-a', p.product.id);
  return { coord, product: p.product.id };
};

describe('linkingFor: a programme reads its project\'s tracker (Projects P2)', () => {
  it('the project keeps no tracker: the repository\'s own facts, exactly linkingOf', () => {
    const { coord } = fixture();
    expect(coord.linkingFor('repo-a', 'prog-a')).toEqual(coord.linkingOf('repo-a'));
  });

  it('the project keeps repo-b\'s team: the tracker facts are repo-b\'s, the repository facts stay repo-a\'s', () => {
    const { coord, product } = fixture();
    setSources(coord.db, product, { trackerOf: 'repo-b' });
    const own = coord.linkingOf('repo-a');
    const got = coord.linkingFor('repo-a', 'prog-a');
    expect([got.teamKey, got.teamWorkspace, got.initiatives, got.linearOwner]).toEqual(['BBB', 'ws-b', 'off', 'lane-a-coord']);
    expect([got.override, got.measured, got.mode], 'the repository\'s own facts').toEqual([own.override, own.measured, own.mode]);
    expect(got.mode).toBe('private');
  });

  it('a programme with no project, an unknown programme and a null programme read the repository', () => {
    const { coord, product } = fixture();
    setSources(coord.db, product, { trackerOf: 'repo-b' });
    expect(coord.linkingFor('repo-a', 'prog-b')).toEqual(coord.linkingOf('repo-a'));
    expect(coord.linkingFor('repo-a', 'prog-none')).toEqual(coord.linkingOf('repo-a'));
    expect(coord.linkingFor('repo-a', null)).toEqual(coord.linkingOf('repo-a'));
  });

  it('the tracker repository is the read repository itself: linkingOf', () => {
    const { coord, product } = fixture();
    setSources(coord.db, product, { trackerOf: 'repo-b' });
    expect(coord.linkingFor('repo-b', 'prog-a')).toEqual(coord.linkingOf('repo-b'));
  });
});
