// Projects P1 (plan `docs/superpowers/plans/2026-12-16-projects-p1.md`, Task 2): the products store, the one writer of
// `products`, `product_repositories` and `programs.product` after the seed. Neutral names only.
import { describe, it, expect, onTestFinished } from 'vitest';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import {
  assignProgramme, createProduct, inferProductInTx, listProducts, mergeProducts, productOfProgramme as productIdOfProgramme,
  productPoolSources, productRepositoriesOf, renameProduct, setRepository, setSources, trackerRepositoryOf,
} from '../src/coord/productsStore.js';
import { mintInTx } from '../src/coord/programmeLifecycleStore.js';
import { tx } from '../src/coord/tx.js';
import { mkTmp } from './tmpHelpers.js';

const fresh = (): DatabaseSync => {
  const db = openCoordDb(path.join(mkTmp('ccrc-products-store-'), '.ccrc', 'coord.db'));
  onTestFinished(() => db.close());
  return db;
};
const prog = (db: DatabaseSync, slug: string, home: string | null, state = 'active', placeholder: string | null = null): void => {
  db.prepare('INSERT INTO programs (slug, title, createdAt, state, homeProject, placeholder) VALUES (?, ?, 1000, ?, ?, ?)')
    .run(slug, `Title ${slug}`, state, home, placeholder);
};
let wave = 0;
const run = (db: DatabaseSync, program: string, state: string): void => {
  db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, openedAt) VALUES (?, ?, NULL, 'repo-a', ?, 1)").run(program, ++wave, state);
};
const productOfProgramme = (db: DatabaseSync, slug: string): number | null =>
  (db.prepare('SELECT product FROM programs WHERE slug = ?').get(slug) as { product: number | null }).product;
const created = (db: DatabaseSync, name: string, repos: string[] = []): number => {
  const r = createProduct(db, name, repos, 5);
  if (!r.ok) throw new Error(r.refusal);
  return r.product.id;
};

describe('the products store (Projects P1)', () => {
  it('creates a project with its repositories, deduplicated and sorted; a taken name is refused and writes nothing', () => {
    const db = fresh();
    const r = createProduct(db, 'product-a', ['repo-b', 'repo-a', 'repo-b'], 5);
    expect(r.ok && { name: r.product.name, repositories: r.product.repositories, poolOf: r.product.poolOf, createdAt: r.product.createdAt })
      .toEqual({ name: 'product-a', repositories: ['repo-a', 'repo-b'], poolOf: null, createdAt: 5 });
    expect(createProduct(db, 'product-a', ['repo-c'], 6)).toEqual({ ok: false, refusal: 'product-name-taken' });
    expect(listProducts(db).products.map((p) => p.name)).toEqual(['product-a']);
  });

  it('renames, refusing a taken name and an unknown project', () => {
    const db = fresh();
    const a = created(db, 'product-a');
    created(db, 'product-b');
    expect(renameProduct(db, a, 'product-b')).toEqual({ ok: false, refusal: 'product-name-taken' });
    expect(renameProduct(db, 9999, 'product-c')).toEqual({ ok: false, refusal: 'unknown-product' });
    const r = renameProduct(db, a, 'product-c');
    expect(r.ok && r.product.name).toBe('product-c');
    // Renaming to its own name is no conflict.
    expect(renameProduct(db, a, 'product-c').ok).toBe(true);
  });

  it('adds and removes a repository; a repository may be in two projects; both acts are idempotent', () => {
    const db = fresh();
    const a = created(db, 'product-a');
    const b = created(db, 'product-b', ['repo-a']);
    let r = setRepository(db, a, 'repo-a', true);
    expect(r.ok && r.product.repositories).toEqual(['repo-a']);
    r = setRepository(db, a, 'repo-a', true);
    expect(r.ok && r.product.repositories).toEqual(['repo-a']);
    r = setRepository(db, a, 'repo-a', false);
    expect(r.ok && r.product.repositories).toEqual([]);
    r = setRepository(db, a, 'repo-a', false);
    expect(r.ok && r.product.repositories).toEqual([]);
    expect(listProducts(db).products.find((p) => p.id === b)!.repositories).toEqual(['repo-a']);
    expect(setRepository(db, 9999, 'repo-a', true)).toEqual({ ok: false, refusal: 'unknown-product' });
  });

  it('merges a project into another: its repositories and programmes move, it is gone, the target keeps its own pool and team by default', () => {
    const db = fresh();
    const src = created(db, 'product-a');
    const dst = created(db, 'product-b');
    db.prepare("UPDATE products SET poolOf = 'repo-a', trackerOf = 'repo-a' WHERE id = ?").run(src);
    db.prepare("UPDATE products SET poolOf = 'repo-b', trackerOf = 'repo-b' WHERE id = ?").run(dst);
    setRepository(db, src, 'repo-a', true);
    setRepository(db, src, 'repo-c', true);
    setRepository(db, dst, 'repo-b', true);
    setRepository(db, dst, 'repo-c', true);
    prog(db, 'programme-a', 'repo-a');
    expect(assignProgramme(db, 'programme-a', src)).toEqual({ ok: true });
    const r = mergeProducts(db, src, dst, { pool: 'target', tracker: 'target' });
    expect(r.ok && { name: r.product.name, repositories: r.product.repositories, poolOf: r.product.poolOf, trackerOf: r.product.trackerOf })
      .toEqual({ name: 'product-b', repositories: ['repo-a', 'repo-b', 'repo-c'], poolOf: 'repo-b', trackerOf: 'repo-b' });
    expect(productOfProgramme(db, 'programme-a')).toBe(dst);
    expect(listProducts(db).products.map((p) => p.name)).toEqual(['product-b']);
    expect(db.prepare('SELECT COUNT(*) AS n FROM product_repositories WHERE product = ?').get(src)).toEqual({ n: 0 });
  });

  it("a merge keeps the source's pool or team when the operator picks it, each independently", () => {
    const db = fresh();
    const src = created(db, 'product-a');
    const dst = created(db, 'product-b');
    db.prepare("UPDATE products SET poolOf = 'repo-a', trackerOf = 'repo-a' WHERE id = ?").run(src);
    db.prepare("UPDATE products SET poolOf = 'repo-b', trackerOf = NULL WHERE id = ?").run(dst);
    const r = mergeProducts(db, src, dst, { pool: 'source', tracker: 'target' });
    expect(r.ok && [r.product.poolOf, r.product.trackerOf]).toEqual(['repo-a', null]);
  });

  it('a merge into itself or with an unknown side is refused and writes nothing', () => {
    const db = fresh();
    const a = created(db, 'product-a');
    expect(mergeProducts(db, a, a, { pool: 'target', tracker: 'target' })).toEqual({ ok: false, refusal: 'merge-into-self' });
    expect(mergeProducts(db, a, 9999, { pool: 'target', tracker: 'target' })).toEqual({ ok: false, refusal: 'unknown-product' });
    expect(mergeProducts(db, 9999, a, { pool: 'target', tracker: 'target' })).toEqual({ ok: false, refusal: 'unknown-product' });
    expect(listProducts(db).products.map((p) => p.id)).toEqual([a]);
  });

  it('assigns a programme, refusing an unknown programme or project', () => {
    const db = fresh();
    const a = created(db, 'product-a');
    prog(db, 'programme-a', null);
    expect(assignProgramme(db, 'programme-x', a)).toEqual({ ok: false, refusal: 'unknown-programme' });
    expect(assignProgramme(db, 'programme-a', 9999)).toEqual({ ok: false, refusal: 'unknown-product' });
    expect(productOfProgramme(db, 'programme-a')).toBeNull();
    expect(assignProgramme(db, 'programme-a', a)).toEqual({ ok: true });
    expect(productOfProgramme(db, 'programme-a')).toBe(a);
  });

  it('infers a programme\'s project from its home repository only when that repository is in exactly one project', () => {
    const db = fresh();
    const a = created(db, 'product-a', ['repo-a', 'repo-b']);
    created(db, 'product-b', ['repo-b']);
    prog(db, 'programme-a', 'repo-a');
    prog(db, 'programme-b', 'repo-b');
    prog(db, 'programme-c', 'repo-z');
    expect(tx(db, () => inferProductInTx(db, 'programme-a', 'repo-a'))).toBe(a);
    expect(tx(db, () => inferProductInTx(db, 'programme-b', 'repo-b'))).toBeNull();
    expect(tx(db, () => inferProductInTx(db, 'programme-c', 'repo-z'))).toBeNull();
    expect([productOfProgramme(db, 'programme-a'), productOfProgramme(db, 'programme-b'), productOfProgramme(db, 'programme-c')])
      .toEqual([a, null, null]);
    // It never moves a programme that already has a project.
    const b2 = created(db, 'product-c');
    assignProgramme(db, 'programme-a', b2);
    expect(tx(db, () => inferProductInTx(db, 'programme-a', 'repo-a'))).toBeNull();
    expect(productOfProgramme(db, 'programme-a')).toBe(b2);
  });

  it("a coordinator's programme start records the inferred project, and stays unassigned when it cannot infer one", () => {
    const db = fresh();
    const a = created(db, 'product-a', ['repo-a']);
    const actor = { kind: 'coordinator', id: 'lane-a-repo-a' } as const;
    tx(db, () => mintInTx(db, { slug: 'programme-a', title: 'A', homeProject: 'repo-a', state: 'active', actor, why: 'start' }, 10));
    tx(db, () => mintInTx(db, { slug: 'programme-b', title: 'B', homeProject: null, state: 'active', actor, why: 'start' }, 10));
    tx(db, () => mintInTx(db, { slug: 'programme-c', title: 'C', homeProject: 'repo-z', state: 'active', actor, why: 'start' }, 10));
    expect([productOfProgramme(db, 'programme-a'), productOfProgramme(db, 'programme-b'), productOfProgramme(db, 'programme-c')])
      .toEqual([a, null, null]);
  });

  it('lists projects by name with their programmes and counts, and the unassigned programmes (not ended, no placeholder)', () => {
    const db = fresh();
    const a = created(db, 'product-b', ['repo-a']);
    created(db, 'product-a');
    prog(db, 'programme-a', 'repo-a');
    prog(db, 'programme-b', 'repo-a', 'done');
    prog(db, 'programme-c', null);
    prog(db, 'programme-d', null, 'abandoned');
    prog(db, 'programme-e', null, 'active', 'unfiled');
    assignProgramme(db, 'programme-a', a);
    assignProgramme(db, 'programme-b', a);
    run(db, 'programme-a', 'working');
    run(db, 'programme-a', 'done');
    run(db, 'programme-b', 'failed');
    const list = listProducts(db);
    expect(list.products.map((p) => p.name)).toEqual(['product-a', 'product-b']);
    const b = list.products[1]!;
    expect(b.programmes.map((p) => [p.slug, p.state, p.homeProject])).toEqual([['programme-a', 'active', 'repo-a'], ['programme-b', 'done', 'repo-a']]);
    expect(b.counts).toEqual({ repositories: 1, programmes: 2, liveProgrammes: 1, openRuns: 1 });
    expect(list.products[0]!.counts).toEqual({ repositories: 0, programmes: 0, liveProgrammes: 0, openRuns: 0 });
    expect(list.unassigned.map((p) => p.slug)).toEqual(['programme-c']);
  });
});

describe('a project\'s pool and tracker sources (Projects P2)', () => {
  it('sets each side to one of its repositories or none; an absent side is unchanged; a non-member is refused and writes nothing', () => {
    const db = fresh();
    const a = created(db, 'product-a', ['repo-a', 'repo-b']);
    let r = setSources(db, a, { poolOf: 'repo-b' });
    expect(r.ok && [r.product.poolOf, r.product.trackerOf]).toEqual(['repo-b', null]);
    r = setSources(db, a, { trackerOf: 'repo-a' });
    expect(r.ok && [r.product.poolOf, r.product.trackerOf]).toEqual(['repo-b', 'repo-a']);
    expect(setSources(db, a, { poolOf: 'repo-a', trackerOf: 'repo-c' })).toEqual({ ok: false, refusal: 'repository-not-in-product' });
    expect(listProducts(db).products[0]!.poolOf, 'the refused write left the pool as it was').toBe('repo-b');
    r = setSources(db, a, { poolOf: null });
    expect(r.ok && [r.product.poolOf, r.product.trackerOf]).toEqual([null, 'repo-a']);
    expect(setSources(db, 999, { poolOf: null })).toEqual({ ok: false, refusal: 'unknown-product' });
  });

  it('a repository that leaves the project stops being its source', () => {
    const db = fresh();
    const a = created(db, 'product-a', ['repo-a', 'repo-b']);
    setSources(db, a, { poolOf: 'repo-a', trackerOf: 'repo-a' });
    const r = setRepository(db, a, 'repo-a', false);
    expect(r.ok && [r.product.poolOf, r.product.trackerOf]).toEqual([null, null]);
    setSources(db, a, { poolOf: 'repo-b', trackerOf: 'repo-b' });
    const kept = setRepository(db, a, 'repo-c', false);
    expect(kept.ok && [kept.product.poolOf, kept.product.trackerOf], 'another repository leaving changes nothing').toEqual(['repo-b', 'repo-b']);
  });

  it('the pool sync\'s read: every project by id with its source and repositories', () => {
    const db = fresh();
    const a = created(db, 'product-a', ['repo-b', 'repo-a']);
    const b = created(db, 'product-b');
    setSources(db, a, { poolOf: 'repo-a' });
    expect(productPoolSources(db)).toEqual({
      [String(a)]: { poolOf: 'repo-a', repositories: ['repo-a', 'repo-b'] },
      [String(b)]: { poolOf: null, repositories: [] },
    });
  });

  it('a project\'s repositories are read sorted, and none for an unknown id (D-9887)', () => {
    const db = fresh();
    const a = created(db, 'product-a', ['repo-b', 'repo-a']);
    expect(productRepositoriesOf(db, a)).toEqual(['repo-a', 'repo-b']);
    expect(productRepositoriesOf(db, a + 100)).toEqual([]);
  });

  it('a programme\'s project and its tracker repository; none for a programme with no project', () => {
    const db = fresh();
    const a = created(db, 'product-a', ['repo-a', 'repo-b']);
    prog(db, 'prog-a', 'repo-a'); prog(db, 'prog-b', 'repo-b');
    assignProgramme(db, 'prog-a', a);
    expect(productIdOfProgramme(db, 'prog-a')).toBe(a);
    expect(productIdOfProgramme(db, 'prog-b')).toBeNull();
    expect(trackerRepositoryOf(db, 'prog-a')).toBeNull();
    setSources(db, a, { trackerOf: 'repo-b' });
    expect(trackerRepositoryOf(db, 'prog-a')).toBe('repo-b');
    expect(trackerRepositoryOf(db, 'prog-b')).toBeNull();
    expect(trackerRepositoryOf(db, 'prog-none')).toBeNull();
  });
});
