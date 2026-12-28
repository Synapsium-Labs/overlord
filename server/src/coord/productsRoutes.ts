// The operator's project doors (Projects P1, plan `docs/superpowers/plans/2026-12-16-projects-p1.md`; design
// `2026-12-15-programme-console-design.md` §5.0 and §5.1's Settings › Projects). Ring L4, context C5: registered from
// `server.ts`, a routes file of its own, which `auth-gate.test.ts`'s `ROUTES` and the box-token census (`PRODUCT_DOORS`) read
// by name.
//
//   GET  /api/products                      every project, its repositories, programmes and counts, and the unassigned programmes
//   POST /api/products                      create `{name, repositories?}`
//   POST /api/products/:id/delete           remove the grouping after confirming {name}
//   POST /api/products/:id/name             rename `{name}`
//   POST /api/products/:id/repositories     add or remove one repository `{repository, member}`
//   POST /api/products/:id/merge            merge this project into `{into}`, keeping `pool` and `tracker` from the target
//                                           (the default) or the source (call P-b)
//   POST /api/products/:id/sources          whose pool and whose Linear team the project keeps `{pool?, tracker?}`, each one of
//                                           its repositories or null (Projects P2: placement and tracker reads follow them)
//   POST /api/programmes/:slug/product      assign a programme `{product}` (the Assign act for an unassigned one, call P-e)
//   GET  /api/products/:id/keryx/tickets/:key   one Keryx ticket of the project, read through the Keryx port for the drawer
//                                           (programme console C7): the ticket, or `unconfigured`/`unreachable` with the link out
//
// SESSION-GATED, NO BOX TOKEN: the global auth gate takes every one when sign-in is armed (none is in an EXEMPT table), and no
// handler consults the box token: these are the operator's, never a session's. Every decision is `productsDoor.ts` (L1) or the
// store's (`productsStore.ts`, its one writer); this file reads the request and answers on the reply. A server without a
// coordination database answers `unavailable`.
import type { FastifyInstance } from 'fastify';
import {
  isTrackerTicketKey,
  type KeryxTicketAnswer, type KeryxTicketWire, type ProductAnswer, type ProductMergeKeep, type ProductProgrammeWire,
  type ProductsAnswer, type ProductTrackerLink, type ProductWire, type ProgrammeProductAnswer,
} from '../../../shared/products.js';
import { refuseRoute } from '../refuse.js';
import { keryxReadOf } from './keryxRead.js';
import { parseAssign, parseCreate, parseMerge, parseRename, parseRepository, parseSources, productIdOf } from './productsDoor.js';
import type { ProductSources, ProductWrite, ProgrammeAssign } from './productsStore.js';

/** What the doors ask of the store: its one writer's acts and its list read, over a handle the composition root binds
 *  (`productsStore.ts#productsStoreOver`). Declared here, by the consumer. */
export interface ProductsStorePort {
  list(): { products: ProductWire[]; unassigned: ProductProgrammeWire[] };
  create(name: string, repositories: readonly string[], now: number): ProductWrite;
  remove(id: number, name: string): 'missing' | 'renamed' | 'busy' | 'deleted';
  rename(id: number, name: string): ProductWrite;
  setRepository(id: number, repository: string, member: boolean): ProductWrite;
  merge(source: number, target: number, keep: { readonly pool: ProductMergeKeep; readonly tracker: ProductMergeKeep }): ProductWrite;
  assign(slug: string, product: number): ProgrammeAssign;
  setSources(id: number, sources: ProductSources): ProductWrite;
  /** C7: one project's tracker link, or null when there is no such project. */
  trackerLink(id: number): ProductTrackerLink | null;
}

/** A Keryx read (programme console C7, D-9817): the ticket, or why it could not be read. */
export type KeryxRead = { readonly kind: 'ticket'; readonly ticket: KeryxTicketWire } | { readonly kind: 'unreachable'; readonly why: string };
/** The Keryx port, declared here by its consumer: one read-only read of one ticket under a project's base address. Its failure
 *  contract: it never throws; a read that fails for any reason answers `unreachable` with a sentence the drawer shows.
 *  Adapter: `keryxHttp.ts#keryxHttpReader`. */
export interface KeryxTicketPort {
  read(base: string, key: string): Promise<KeryxRead>;
}

export interface ProductsRouteDeps {
  /** The store, asked at request time; undefined on a server without a coordination database. */
  readonly store: () => ProductsStorePort | undefined;
  readonly now: () => number;
  /** The Keryx port, asked at request time; undefined (a test, a server with none): every read answers `unreachable`. */
  readonly keryx?: () => KeryxTicketPort | undefined;
}

export function registerProductsRoutes(app: FastifyInstance, deps: ProductsRouteDeps): void {
  const answer = (reply: Parameters<typeof refuseRoute>[0], w: ProductWrite) =>
    w.ok ? ({ ok: true, product: w.product } satisfies ProductAnswer) : refuseRoute(reply, w.refusal);

  app.get('/api/products', async (_req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const { products, unassigned } = store.list();
    return { ok: true, products, unassigned } satisfies ProductsAnswer;
  });

  app.post('/api/products', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const body = parseCreate(req.body);
    if (!body.ok) return refuseRoute(reply, 'bad-request', { detail: body.detail });
    return answer(reply, store.create(body.value.name, body.value.repositories, deps.now()));
  });

  app.post('/api/products/:id/delete', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const id = productIdOf((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'unknown-product');
    const body = parseRename(req.body);
    if (!body.ok) return refuseRoute(reply, 'bad-request', { detail: body.detail });
    const result = store.remove(id, body.value.name);
    if (result === 'missing') return refuseRoute(reply, 'unknown-product');
    if (result === 'renamed') return refuseRoute(reply, 'bad-request', { detail: 'The project was renamed. Review it again.' });
    if (result === 'busy') return refuseRoute(reply, 'bad-request', { detail: 'Close open runs before deleting this project.' });
    return { ok: true };
  });

  app.post('/api/products/:id/name', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const id = productIdOf((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'unknown-product');
    const body = parseRename(req.body);
    if (!body.ok) return refuseRoute(reply, 'bad-request', { detail: body.detail });
    return answer(reply, store.rename(id, body.value.name));
  });

  app.post('/api/products/:id/repositories', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const id = productIdOf((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'unknown-product');
    const body = parseRepository(req.body);
    if (!body.ok) return refuseRoute(reply, 'bad-request', { detail: body.detail });
    return answer(reply, store.setRepository(id, body.value.repository, body.value.member));
  });

  app.post('/api/products/:id/merge', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const id = productIdOf((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'unknown-product');
    const body = parseMerge(req.body);
    if (!body.ok) return refuseRoute(reply, 'bad-request', { detail: body.detail });
    return answer(reply, store.merge(id, body.value.into, { pool: body.value.pool, tracker: body.value.tracker }));
  });

  app.post('/api/products/:id/sources', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const id = productIdOf((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'unknown-product');
    const body = parseSources(req.body);
    if (!body.ok) return refuseRoute(reply, 'bad-request', { detail: body.detail });
    return answer(reply, store.setSources(id, body.value));
  });

  // C7: the drawer's read. 200 with the answer for every project that exists, so the drawer always has the link out to show.
  app.get('/api/products/:id/keryx/tickets/:key', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const params = req.params as { id: string; key: string };
    const id = productIdOf(params.id);
    if (id === null) return refuseRoute(reply, 'unknown-product');
    if (!isTrackerTicketKey(params.key)) return refuseRoute(reply, 'bad-request', { detail: 'key: a tracker ticket key, such as ABC-12' });
    const link = store.trackerLink(id);
    if (link === null) return refuseRoute(reply, 'unknown-product');
    const decision = keryxReadOf(link, params.key);
    if (decision.kind === 'unconfigured') {
      return { ok: true, kind: 'unconfigured', why: decision.why, href: decision.href } satisfies KeryxTicketAnswer;
    }
    const port = deps.keryx?.();
    const read: KeryxRead = port === undefined
      ? { kind: 'unreachable', why: 'This server has no Keryx reader.' }
      : await port.read(decision.base, decision.key);
    return (read.kind === 'ticket'
      ? { ok: true, kind: 'ticket', ticket: read.ticket, href: decision.href }
      : { ok: true, kind: 'unreachable', why: read.why, href: decision.href }) satisfies KeryxTicketAnswer;
  });

  app.post('/api/programmes/:slug/product', async (req, reply) => {
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'unavailable');
    const { slug } = req.params as { slug: string };
    const body = parseAssign(req.body);
    if (!body.ok) return refuseRoute(reply, 'bad-request', { detail: body.detail });
    const r = store.assign(slug, body.value.product);
    if (!r.ok) return refuseRoute(reply, r.refusal);
    return { ok: true, slug, product: body.value.product } satisfies ProgrammeProductAnswer;
  });
}
