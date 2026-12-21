// The project doors' body checks (Projects P1, plan `docs/superpowers/plans/2026-12-16-projects-p1.md`). Ring L1 policy,
// context C5: pure, no I/O; `productsRoutes.ts` (L4) asks these and acts on the answer. A refusal is `bad-request` with a
// detail the console can show; nothing here reads the database.
import { BASE_URL_OK } from '../../../shared/base-url.js';
import {
  PRODUCT_MERGE_KEEPS, PRODUCT_TRACKERS, isKeyedTracker, isRepositoryName, isTrackerProjectKey, shapeProductName,
  type ProductMergeKeep, type ProductTrackerLink,
} from '../../../shared/products.js';

export type DoorParse<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly detail: string };

const bad = (detail: string): { ok: false; detail: string } => ({ ok: false, detail });
const objectOf = (body: unknown): Record<string, unknown> | null =>
  typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : null;
const onlyKeys = (b: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(b).every((k) => keys.includes(k));

/** A project id from the path: a canonical positive safe integer, or null. */
export function productIdOf(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,15}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

/** `POST /api/products`: `{name, repositories?}`. Repositories are deduplicated, in the order given. */
export function parseCreate(body: unknown): DoorParse<{ name: string; repositories: string[] }> {
  const b = objectOf(body);
  if (b === null || !onlyKeys(b, ['name', 'repositories'])) return bad('the body is { name, repositories? }');
  const name = shapeProductName(b['name']);
  if (name === null) return bad('name: 1 to 80 characters, no control characters');
  const raw = b['repositories'] ?? [];
  if (!Array.isArray(raw) || raw.length > 200 || !raw.every(isRepositoryName)) return bad('repositories: a list of repository names');
  return { ok: true, value: { name, repositories: [...new Set(raw as string[])] } };
}

/** `POST /api/products/:id/name`: `{name}`. */
export function parseRename(body: unknown): DoorParse<{ name: string }> {
  const b = objectOf(body);
  if (b === null || !onlyKeys(b, ['name'])) return bad('the body is { name }');
  const name = shapeProductName(b['name']);
  return name === null ? bad('name: 1 to 80 characters, no control characters') : { ok: true, value: { name } };
}

/** `POST /api/products/:id/repositories`: `{repository, member}`, `member` true to add and false to remove. */
export function parseRepository(body: unknown): DoorParse<{ repository: string; member: boolean }> {
  const b = objectOf(body);
  if (b === null || !onlyKeys(b, ['repository', 'member'])) return bad('the body is { repository, member }');
  if (!isRepositoryName(b['repository'])) return bad('repository: a repository name');
  if (typeof b['member'] !== 'boolean') return bad('member: true to add, false to remove');
  return { ok: true, value: { repository: b['repository'], member: b['member'] } };
}

const isKeep = (v: unknown): v is ProductMergeKeep => (PRODUCT_MERGE_KEEPS as readonly unknown[]).includes(v);

/** `POST /api/products/:id/merge`: `{into, pool?, tracker?}`. An absent side is the target's (call P-b's default). */
export function parseMerge(body: unknown): DoorParse<{ into: number; pool: ProductMergeKeep; tracker: ProductMergeKeep }> {
  const b = objectOf(body);
  if (b === null || !onlyKeys(b, ['into', 'pool', 'tracker'])) return bad('the body is { into, pool?, tracker? }');
  const into = b['into'];
  if (typeof into !== 'number' || !Number.isSafeInteger(into) || into < 1) return bad('into: the id of the project to merge into');
  const pool = b['pool'] ?? 'target';
  const tracker = b['tracker'] ?? 'target';
  if (!isKeep(pool) || !isKeep(tracker)) return bad("pool and tracker: 'target' or 'source'");
  return { ok: true, value: { into, pool, tracker } };
}

/** `POST /api/products/:id/sources` (Projects P2): `{pool?, tracker?, trackerLink?}`, `pool` and `tracker` each a repository
 *  name or null; at least one. Whether the repository is the project's own is the store's to answer
 *  (`repository-not-in-product`). `trackerLink` (programme console C7) is shaped by `parseTrackerLink`. */
export function parseSources(body: unknown): DoorParse<{ poolOf?: string | null; trackerOf?: string | null; trackerLink?: ProductTrackerLink }> {
  const b = objectOf(body);
  if (b === null || !onlyKeys(b, ['pool', 'tracker', 'trackerLink']) || Object.keys(b).length === 0) {
    return bad('the body is { pool?, tracker?, trackerLink? }, at least one');
  }
  const side = (v: unknown): v is string | null | undefined => v === undefined || v === null || isRepositoryName(v);
  if (!side(b['pool']) || !side(b['tracker'])) return bad('pool and tracker: a repository of the project, or null for none');
  const link = b['trackerLink'] === undefined ? undefined : parseTrackerLink(b['trackerLink']);
  if (link !== undefined && !link.ok) return link;
  return { ok: true, value: {
    ...(b['pool'] === undefined ? {} : { poolOf: b['pool'] as string | null }),
    ...(b['tracker'] === undefined ? {} : { trackerOf: b['tracker'] as string | null }),
    ...(link === undefined ? {} : { trackerLink: link.value }),
  } };
}

/** A tracker link (C7): `{kind, base?, projectKey?}`. Jira and Keryx need both: the base passes the endpoint gate
 *  (`BASE_URL_OK`: https, or http on loopback; no credentials, query or fragment) and is stored with no trailing `/`, and the
 *  project key is `isTrackerProjectKey`'s. Linear and none store neither, whatever was sent. */
export function parseTrackerLink(raw: unknown): DoorParse<ProductTrackerLink> {
  const b = objectOf(raw);
  if (b === null || !onlyKeys(b, ['kind', 'base', 'projectKey'])) return bad('trackerLink is { kind, base?, projectKey? }');
  const kind = PRODUCT_TRACKERS.find((k) => k === b['kind']);
  if (kind === undefined) return bad(`trackerLink.kind: one of ${PRODUCT_TRACKERS.join(', ')}`);
  if (!isKeyedTracker(kind)) return { ok: true, value: { kind, base: null, projectKey: null } };
  const base = BASE_URL_OK(b['base']);
  if (!base.ok) return bad(`trackerLink.base: an https address with no credentials, query or fragment (${base.reason})`);
  if (!isTrackerProjectKey(b['projectKey'])) return bad('trackerLink.projectKey: an upper-case project key, such as ABC');
  return { ok: true, value: { kind, base: base.url.replace(/\/+$/, ''), projectKey: b['projectKey'] } };
}

/** `POST /api/programmes/:slug/product`: `{product}`. */
export function parseAssign(body: unknown): DoorParse<{ product: number }> {
  const b = objectOf(body);
  if (b === null || !onlyKeys(b, ['product'])) return bad('the body is { product }');
  const product = b['product'];
  if (typeof product !== 'number' || !Number.isSafeInteger(product) || product < 1) return bad('product: a project id');
  return { ok: true, value: { product } };
}
