// Projects P1 (plan `docs/superpowers/plans/2026-12-16-projects-p1.md`, Task 1): the products migration and its one-time seed,
// from the previous slot's fixture. Neutral names only.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { MIGRATIONS } from '../src/coord/schema.js';
import { openCoordDb } from '../src/coord/db.js';
import { mkTmp } from './tmpHelpers.js';

const SLOT = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE products'));

function openAt(file: string, version: number): DatabaseSync {
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  for (let v = 0; v < version; v++) { db.exec('BEGIN'); db.exec(MIGRATIONS[v]!); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); }
  return db;
}

/** A database at the slot before the products migration, with `seed` run on it, then migrated to the newest. */
function migrate(seed: (db: DatabaseSync) => void): DatabaseSync {
  const file = path.join(mkTmp('ccrc-products-mig-'), '.ccrc', 'coord.db');
  const pre = openAt(file, SLOT);
  seed(pre);
  pre.close();
  return openCoordDb(file);
}

const prog = (db: DatabaseSync, slug: string, home: string | null): void => {
  db.prepare("INSERT INTO programs (slug, title, createdAt, state, homeProject) VALUES (?, ?, 1000, 'active', ?)").run(slug, slug, home);
};
let wave = 0;
const run = (db: DatabaseSync, program: string, project: string): void => {
  db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, openedAt) VALUES (?, ?, NULL, ?, 'done', 1)").run(program, ++wave, project);
};
const products = (db: DatabaseSync) => db.prepare('SELECT id, name, poolOf, trackerOf FROM products ORDER BY name').all() as
  { id: number; name: string; poolOf: string | null; trackerOf: string | null }[];
const members = (db: DatabaseSync) => db.prepare(
  'SELECT p.name AS product, r.repository FROM product_repositories r JOIN products p ON p.id = r.product ORDER BY r.repository',
).all() as { product: string; repository: string }[];
const productOf = (db: DatabaseSync, slug: string): string | null => {
  const r = db.prepare('SELECT p.name AS name FROM programs g LEFT JOIN products p ON p.id = g.product WHERE g.slug = ?').get(slug) as { name: string | null };
  return r.name;
};

describe('the products migration (Projects P1)', () => {
  it('is the newest-but-not-older entry: products, its membership table and programs.product', () => {
    expect(SLOT).toBeGreaterThan(180);
    const sql = MIGRATIONS[SLOT]!;
    expect(sql).toContain('CREATE TABLE product_repositories');
    expect(sql).toContain('ALTER TABLE programs ADD COLUMN product INTEGER');
  });

  it('seeds one product per repository coord.db knows: a home, a run and a linking row, each named after it and holding it alone', () => {
    const db = migrate((d) => {
      prog(d, 'programme-a', 'repo-a');
      prog(d, 'programme-b', 'repo-a');
      prog(d, 'programme-c', null);
      run(d, 'programme-c', 'repo-b');
      run(d, 'programme-a', 'repo-a');
      d.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('repo-c', 'TEAM')").run();
    });
    expect(products(db).map((p) => [p.name, p.poolOf, p.trackerOf])).toEqual([
      ['repo-a', 'repo-a', 'repo-a'], ['repo-b', 'repo-b', 'repo-b'], ['repo-c', 'repo-c', 'repo-c'],
    ]);
    expect(members(db)).toEqual([
      { product: 'repo-a', repository: 'repo-a' }, { product: 'repo-b', repository: 'repo-b' }, { product: 'repo-c', repository: 'repo-c' },
    ]);
    // A programme with a home repository takes that repository's product; one with none stays unassigned (P-e).
    expect(productOf(db, 'programme-a')).toBe('repo-a');
    expect(productOf(db, 'programme-b')).toBe('repo-a');
    expect(productOf(db, 'programme-c')).toBeNull();
  });

  it('a blank repository name seeds nothing', () => {
    const db = migrate((d) => { prog(d, 'programme-a', '  '); run(d, 'programme-a', ''); });
    expect(products(db)).toEqual([]);
    expect(productOf(db, 'programme-a')).toBeNull();
  });

  it('a fresh database opens with empty tables', () => {
    const db = openCoordDb(path.join(mkTmp('ccrc-products-fresh-'), '.ccrc', 'coord.db'));
    expect(products(db)).toEqual([]);
    expect(members(db)).toEqual([]);
  });

  it('a product name is unique, and a membership row is one per pair', () => {
    const db = migrate((d) => prog(d, 'programme-a', 'repo-a'));
    expect(() => db.prepare("INSERT INTO products (name, createdAt) VALUES ('repo-a', 1)").run()).toThrow(/UNIQUE/);
    const id = products(db)[0]!.id;
    expect(() => db.prepare("INSERT INTO product_repositories (product, repository) VALUES (?, 'repo-a')").run(id)).toThrow(/UNIQUE|PRIMARY/);
  });
});
