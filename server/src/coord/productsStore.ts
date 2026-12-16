// The operator's projects' SQL (Projects P1, plan `docs/superpowers/plans/2026-12-16-projects-p1.md`; design
// `2026-12-15-programme-console-design.md` §5.0): `products`, `product_repositories` and `programs.product` (the products
// migration in `schema.ts`, which seeds them once). Every function takes the store's `DatabaseSync` and is synchronous.
//
// It names the handle by `import type` and every function takes it as an argument (`programmeLifecycleStore.ts`' idiom, whose
// `mintInTx` calls `inferProductInTx` inside the start's transaction), so it sits in that file's ring.
//
// ONE WRITER of the three after the seed, and nothing else writes them:
//   * `createProduct`    the only INSERT into `products`, with its first repositories;
//   * `renameProduct`    the only writer of `products.name` after the INSERT;
//   * `setRepository`    adds or removes one `product_repositories` row;
//   * `mergeProducts`    moves a project's repositories and programmes into another, writes the kept `poolOf`/`trackerOf`,
//                        and is the only DELETE of a project;
//   * `setSources`       the operator's choice of `poolOf`/`trackerOf` (Projects P2): one of the project's repositories, or none;
//   * `assignProgramme`  the operator's assignment of `programs.product`;
//   * `inferProductInTx` the start's inference of `programs.product`, called by `programmeLifecycleStore.ts#mintInTx` alone.
// `poolOf` and `trackerOf` are always one of the project's own repositories or null: `setSources` refuses any other, and
// `setRepository` clears either when its repository leaves the project.
// Nothing here touches a pool, a linking row or ccd. P2 makes the two choices effective by reading them: the pool sync's
// read carries `productPoolSources` (ccd places a project's sessions by the `poolOf` repository's tag, D-9813), and
// `trackerRepositoryOf` names the repository whose tracker facts a programme's reads take (`linkingStore.ts#linkingFor`).
import type { DatabaseSync } from 'node:sqlite';
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import { LINEAR_SYNC_PROGRAMME } from '../../../shared/plan.js';
import { PROGRAMME_ENDED_STATES } from '../../../shared/programmeLifecycle.js';
import type { ProductDoorRefusal, ProductMergeKeep, ProductProgrammeWire, ProductWire } from '../../../shared/products.js';
import { tx } from './tx.js';

const ENDED_SQL = `('${PROGRAMME_ENDED_STATES.join("','")}')`;
const TERMINAL_SQL = `('${TERMINAL_RUN_STATES.join("','")}')`;

export type ProductWrite =
  | { readonly ok: true; readonly product: ProductWire }
  | { readonly ok: false; readonly refusal: Extract<ProductDoorRefusal, 'unknown-product' | 'product-name-taken' | 'merge-into-self' | 'repository-not-in-product'> };

export type ProgrammeAssign =
  | { readonly ok: true }
  | { readonly ok: false; readonly refusal: 'unknown-product' | 'unknown-programme' };

interface ProductRow { id: number; name: string; createdAt: number; poolOf: string | null; trackerOf: string | null }
interface ProgrammeRow { slug: string; title: string; state: string; homeProject: string | null; product: number | null }

const PROGRAMME_COLS = 'slug, title, state, homeProject, product';
const programmeWire = (r: ProgrammeRow): ProductProgrammeWire => ({ slug: r.slug, title: r.title, state: r.state, homeProject: r.homeProject });
const isEnded = (state: string): boolean => (PROGRAMME_ENDED_STATES as readonly string[]).includes(state);

/** Every project by name with its repositories, programmes and counts, and the programmes in none that have not ended (no
 *  placeholder, never the system backlog). One read of each table: the wire is assembled here, not by a query per row. */
export function listProducts(db: DatabaseSync): { products: ProductWire[]; unassigned: ProductProgrammeWire[] } {
  const rows = db.prepare('SELECT id, name, createdAt, poolOf, trackerOf FROM products ORDER BY name, id').all() as unknown as ProductRow[];
  const repos = db.prepare('SELECT product, repository FROM product_repositories ORDER BY repository').all() as unknown as
    { product: number; repository: string }[];
  const programmes = db.prepare(`SELECT ${PROGRAMME_COLS} FROM programs WHERE slug != ? ORDER BY slug`)
    .all(LINEAR_SYNC_PROGRAMME) as unknown as ProgrammeRow[];
  const open = db.prepare(
    `SELECT g.product AS product, COUNT(*) AS n FROM runs r JOIN programs g ON g.slug = r.program ` +
    `WHERE g.product IS NOT NULL AND r.state NOT IN ${TERMINAL_SQL} GROUP BY g.product`,
  ).all() as unknown as { product: number; n: number }[];
  const openOf = new Map(open.map((o) => [o.product, Number(o.n)]));
  const products = rows.map((p) => assemble(p, repos.filter((r) => r.product === p.id).map((r) => r.repository),
    programmes.filter((g) => g.product === p.id), openOf.get(p.id) ?? 0));
  const ids = new Set(rows.map((p) => p.id));
  const unassigned = db.prepare(
    `SELECT ${PROGRAMME_COLS} FROM programs WHERE slug != ? AND state NOT IN ${ENDED_SQL} AND placeholder IS NULL ORDER BY slug`,
  ).all(LINEAR_SYNC_PROGRAMME) as unknown as ProgrammeRow[];
  // A programme whose product names no row (a file an older build wrote over) reads as unassigned, never as lost.
  return { products, unassigned: unassigned.filter((g) => g.product === null || !ids.has(g.product)).map(programmeWire) };
}

function assemble(p: ProductRow, repositories: string[], programmes: ProgrammeRow[], openRuns: number): ProductWire {
  return {
    id: p.id, name: p.name, createdAt: p.createdAt, repositories, programmes: programmes.map(programmeWire),
    poolOf: p.poolOf, trackerOf: p.trackerOf,
    counts: {
      repositories: repositories.length, programmes: programmes.length,
      liveProgrammes: programmes.filter((g) => !isEnded(g.state)).length, openRuns,
    },
  };
}

/** One project's wire, or null when there is none with this id. */
export function productById(db: DatabaseSync, id: number): ProductWire | null {
  return listProducts(db).products.find((p) => p.id === id) ?? null;
}

const nameTaken = (db: DatabaseSync, name: string, except: number | null): boolean =>
  db.prepare('SELECT 1 FROM products WHERE name = ? AND id != ?').get(name, except ?? -1) !== undefined;
const exists = (db: DatabaseSync, id: number): boolean => db.prepare('SELECT 1 FROM products WHERE id = ?').get(id) !== undefined;
const written = (db: DatabaseSync, id: number): ProductWrite => {
  const product = productById(db, id);
  if (product === null) throw new Error(`productsStore: project ${id} is gone after its own write`);
  return { ok: true, product };
};

/** A new project with its first repositories (deduplicated). The name is the caller's, already shaped. */
export function createProduct(db: DatabaseSync, name: string, repositories: readonly string[], now: number): ProductWrite {
  const id = tx(db, () => {
    if (nameTaken(db, name, null)) return null;
    const res = db.prepare('INSERT INTO products (name, createdAt) VALUES (?, ?)').run(name, now);
    const id = Number(res.lastInsertRowid);
    const add = db.prepare('INSERT OR IGNORE INTO product_repositories (product, repository) VALUES (?, ?)');
    for (const r of repositories) add.run(id, r);
    return id;
  });
  return id === null ? { ok: false, refusal: 'product-name-taken' } : written(db, id);
}

export function renameProduct(db: DatabaseSync, id: number, name: string): ProductWrite {
  const refusal = tx(db, () => {
    if (!exists(db, id)) return 'unknown-product' as const;
    if (nameTaken(db, name, id)) return 'product-name-taken' as const;
    db.prepare('UPDATE products SET name = ? WHERE id = ?').run(name, id);
    return null;
  });
  return refusal === null ? written(db, id) : { ok: false, refusal };
}

/** Adds (`member`) or removes one repository. Idempotent both ways. A programme assigned to the project stays assigned when
 *  its home repository leaves: the assignment is its own fact. */
export function setRepository(db: DatabaseSync, id: number, repository: string, member: boolean): ProductWrite {
  const ok = tx(db, () => {
    if (!exists(db, id)) return false;
    if (member) db.prepare('INSERT OR IGNORE INTO product_repositories (product, repository) VALUES (?, ?)').run(id, repository);
    else {
      db.prepare('DELETE FROM product_repositories WHERE product = ? AND repository = ?').run(id, repository);
      // A source that leaves the project stops being its source (P2): the project then keeps none, and its sessions place
      // by their own repository, as before projects, until the operator picks another.
      db.prepare('UPDATE products SET poolOf = NULL WHERE id = ? AND poolOf = ?').run(id, repository);
      db.prepare('UPDATE products SET trackerOf = NULL WHERE id = ? AND trackerOf = ?').run(id, repository);
    }
    return true;
  });
  return ok ? written(db, id) : { ok: false, refusal: 'unknown-product' };
}

/** Merges `source` into `target` in one transaction (call P-b): the source's repositories join the target's, its programmes
 *  move, the target keeps the chosen side's `poolOf` and `trackerOf` (the operator picks; the target's by default, which the
 *  door decides), and the source is deleted. */
export function mergeProducts(
  db: DatabaseSync, source: number, target: number, keep: { readonly pool: ProductMergeKeep; readonly tracker: ProductMergeKeep },
): ProductWrite {
  if (source === target) return { ok: false, refusal: 'merge-into-self' };
  const ok = tx(db, () => {
    const row = (id: number) => db.prepare('SELECT poolOf, trackerOf FROM products WHERE id = ?').get(id) as
      { poolOf: string | null; trackerOf: string | null } | undefined;
    const src = row(source);
    const dst = row(target);
    if (src === undefined || dst === undefined) return false;
    db.prepare('INSERT OR IGNORE INTO product_repositories (product, repository) SELECT ?, repository FROM product_repositories WHERE product = ?')
      .run(target, source);
    db.prepare('UPDATE programs SET product = ? WHERE product = ?').run(target, source);
    db.prepare('UPDATE products SET poolOf = ?, trackerOf = ? WHERE id = ?').run(
      keep.pool === 'source' ? src.poolOf : dst.poolOf, keep.tracker === 'source' ? src.trackerOf : dst.trackerOf, target);
    db.prepare('DELETE FROM product_repositories WHERE product = ?').run(source);
    db.prepare('DELETE FROM products WHERE id = ?').run(source);
    return true;
  });
  return ok ? written(db, target) : { ok: false, refusal: 'unknown-product' };
}

/** The operator's choice of whose pool and whose Linear team the project keeps (Projects P2, Settings › Projects): each side
 *  absent (unchanged), null (none) or one of the project's own repositories; any other is `repository-not-in-product`. */
export function setSources(
  db: DatabaseSync, id: number, sources: { readonly poolOf?: string | null; readonly trackerOf?: string | null },
): ProductWrite {
  const refusal = tx(db, () => {
    if (!exists(db, id)) return 'unknown-product' as const;
    const member = (r: string): boolean =>
      db.prepare('SELECT 1 FROM product_repositories WHERE product = ? AND repository = ?').get(id, r) !== undefined;
    for (const r of [sources.poolOf, sources.trackerOf]) if (typeof r === 'string' && !member(r)) return 'repository-not-in-product' as const;
    if (sources.poolOf !== undefined) db.prepare('UPDATE products SET poolOf = ? WHERE id = ?').run(sources.poolOf, id);
    if (sources.trackerOf !== undefined) db.prepare('UPDATE products SET trackerOf = ? WHERE id = ?').run(sources.trackerOf, id);
    return null;
  });
  return refusal === null ? written(db, id) : { ok: false, refusal };
}

/** The pool sync's products (`GET /api/pools/epoch`, call P-a): every project's pool source and repositories, keyed by id. */
export function productPoolSources(db: DatabaseSync): Record<string, { poolOf: string | null; repositories: string[] }> {
  const out: Record<string, { poolOf: string | null; repositories: string[] }> = {};
  for (const p of db.prepare('SELECT id, poolOf FROM products ORDER BY id').all() as unknown as { id: number; poolOf: string | null }[]) {
    out[String(p.id)] = { poolOf: p.poolOf, repositories: [] };
  }
  for (const r of db.prepare('SELECT product, repository FROM product_repositories ORDER BY repository').all() as unknown as
    { product: number; repository: string }[]) out[String(r.product)]?.repositories.push(r.repository);
  return out;
}

/** The repository whose tracker facts a programme's reads take (D-9814): its project's `trackerOf`, or null when the
 *  programme has no project, the project keeps no tracker, or there is no such programme. */
export function trackerRepositoryOf(db: DatabaseSync, slug: string): string | null {
  const row = db.prepare('SELECT p.trackerOf AS t FROM programs g JOIN products p ON p.id = g.product WHERE g.slug = ?').get(slug) as
    { t: string | null } | undefined;
  return row?.t ?? null;
}

/** A programme's project id, or null (call P-d: what its dispatch passes to ccd as the session's project). */
export function productOfProgramme(db: DatabaseSync, slug: string): number | null {
  const row = db.prepare('SELECT p.id AS id FROM programs g JOIN products p ON p.id = g.product WHERE g.slug = ?').get(slug) as
    { id: number } | undefined;
  return row === undefined ? null : Number(row.id);
}

/** The operator's Assign: the programme belongs to this project from now on (whatever it belonged to before). */
export function assignProgramme(db: DatabaseSync, slug: string, product: number): ProgrammeAssign {
  return tx(db, (): ProgrammeAssign => {
    if (db.prepare('SELECT 1 FROM programs WHERE slug = ?').get(slug) === undefined) return { ok: false, refusal: 'unknown-programme' };
    if (!exists(db, product)) return { ok: false, refusal: 'unknown-product' };
    db.prepare('UPDATE programs SET product = ? WHERE slug = ?').run(product, slug);
    return { ok: true };
  });
}

/** A started programme's project, inferred inside the start's transaction: its home repository's project when that repository
 *  is in exactly one, else nothing (call P-e: unassigned, never refused). Writes only a programme that has none. Answers the
 *  project it recorded, or null. */
export function inferProductInTx(db: DatabaseSync, slug: string, homeProject: string): number | null {
  const owners = db.prepare('SELECT product FROM product_repositories WHERE repository = ? LIMIT 2').all(homeProject) as unknown as
    { product: number }[];
  if (owners.length !== 1) return null;
  const res = db.prepare('UPDATE programs SET product = ? WHERE slug = ? AND product IS NULL').run(owners[0]!.product, slug);
  return Number(res.changes) === 1 ? owners[0]!.product : null;
}

/** The doors' port over one handle (`productsRoutes.ts#ProductsStorePort`), bound once by the composition root, so the doors
 *  never hold the handle themselves. */
export function productsStoreOver(db: DatabaseSync) {
  return {
    list: () => listProducts(db),
    create: (name: string, repositories: readonly string[], now: number) => createProduct(db, name, repositories, now),
    rename: (id: number, name: string) => renameProduct(db, id, name),
    setRepository: (id: number, repository: string, member: boolean) => setRepository(db, id, repository, member),
    merge: (source: number, target: number, keep: { readonly pool: ProductMergeKeep; readonly tracker: ProductMergeKeep }) =>
      mergeProducts(db, source, target, keep),
    assign: (slug: string, product: number) => assignProgramme(db, slug, product),
    setSources: (id: number, sources: { readonly poolOf?: string | null; readonly trackerOf?: string | null }) => setSources(db, id, sources),
    exists: (id: number) => exists(db, id),
  };
}
