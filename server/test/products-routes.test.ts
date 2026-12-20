// Projects P1 (plan `docs/superpowers/plans/2026-12-16-projects-p1.md`, Task 3): the operator's six project doors over an
// inject. Neutral names only.
import { describe, it, expect, onTestFinished } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { registerProductsRoutes } from '../src/coord/productsRoutes.js';
import { productRepositoriesOf, productsStoreOver } from '../src/coord/productsStore.js';
import { productArgvOf } from '../src/workspaceCreate.js';
import type { ProductAnswer, ProductsAnswer } from '../../shared/products.js';
import { mkTmp } from './tmpHelpers.js';

function appWith(db: DatabaseSync | undefined): FastifyInstance {
  const app = Fastify({ logger: false });
  registerProductsRoutes(app, { store: () => (db === undefined ? undefined : productsStoreOver(db)), now: () => 42 });
  return app;
}
const fresh = (): DatabaseSync => {
  const db = openCoordDb(path.join(mkTmp('ccrc-products-routes-'), '.ccrc', 'coord.db'));
  onTestFinished(() => db.close());
  return db;
};
const post = async (app: FastifyInstance, url: string, payload: unknown) => {
  const r = await app.inject({ method: 'POST', url, payload: payload as object });
  return { status: r.statusCode, body: r.json() as Record<string, unknown> };
};

describe('the project doors (Projects P1)', () => {
  it('rolls up programme history once per repository, including before assignment and across moves', () => {
    const db = fresh();
    const store = productsStoreOver(db);
    const a = store.create('alpha', ['configured'], 1);
    const b = store.create('beta', [], 1);
    if (!a.ok || !b.ok) throw Error('fixture');
    db.exec("INSERT INTO programs (slug, title, createdAt, state, homeProject) VALUES ('p','P',1,'active','shared'),('q','Q',1,'active','shared')");
    db.exec("INSERT INTO runs (program, wave, project, state, openedAt, dispatchedAt) VALUES ('p',1,'used','done',1,2),('p',2,'used','done',3,4),('p',3,'planned','open',5,NULL)");
    db.exec('BEGIN');
    db.exec("UPDATE runs SET inPlace = 1 WHERE project = 'planned'");
    expect(store.list().unassigned[0]?.repositories).toEqual(['planned', 'shared', 'used']);
    db.exec('ROLLBACK');
    expect(store.list().unassigned[0]?.repositories).toEqual(['shared', 'used']);
    store.assign('p', a.product.id);
    store.assign('q', a.product.id);
    expect(store.list().products[0]?.trackedRepositories).toEqual(['shared', 'used']);
    expect(productRepositoriesOf(db, a.product.id)).toEqual(['configured', 'shared', 'used']);
    store.assign('p', b.product.id);
    expect(store.list().products.map(p => p.trackedRepositories)).toEqual([['shared'], ['shared', 'used']]);
    expect(productRepositoriesOf(db, a.product.id)).toEqual(['configured', 'shared']);
  });

  it('checks the current project and open runs before removing only its grouping', async () => {
    const db = fresh();
    const app = appWith(db);
    const a = ((await post(app, '/api/products', { name: 'alpha', repositories: ['repo-a'] })).body as unknown as ProductAnswer).product;
    const url = `/api/products/${a.id}/delete`;
    db.prepare("INSERT INTO programs (slug, title, createdAt, state, product) VALUES ('prog', 'A', 1, 'active', ?)").run(a.id);
    expect((await post(app, url, {})).status).toBe(400);
    expect((await post(app, url, { name: 'old' })).status).toBe(400);
    db.prepare("INSERT INTO runs (program, wave, project, state, openedAt) VALUES ('prog', 1, 'repo-a', 'working', 1)").run();
    expect((await post(app, url, { name: 'alpha' })).status).toBe(400);
    expect(productRepositoriesOf(db, a.id)).toEqual(['repo-a']);
    db.prepare("UPDATE runs SET state = 'done' WHERE program = 'prog'").run();
    expect((await post(app, url, { name: 'alpha' })).body).toEqual({ ok: true });
    expect(productsStoreOver(db).list().products).toEqual([]);
    expect(productsStoreOver(db).list().unassigned.map(p => p.slug)).toEqual(['prog']);
    expect(db.prepare("SELECT state FROM runs WHERE program = 'prog'").get()?.state).toBe('done');
    expect((await post(app, url, { name: 'alpha' })).status).toBe(404);
  });

  it('create, list, rename, add and remove a repository', async () => {
    const db = fresh();
    db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES ('programme-a', 'A', 1, 'active')").run();
    const app = appWith(db);
    const c = await post(app, '/api/products', { name: '  product-a ', repositories: ['repo-a'] });
    expect(c.status).toBe(200);
    const a = (c.body as unknown as ProductAnswer).product;
    expect([a.name, a.repositories, a.createdAt]).toEqual(['product-a', ['repo-a'], 42]);
    expect((await post(app, '/api/products', { name: 'product-a' })).body).toEqual({ ok: false, error: 'product-name-taken' });
    expect((await post(app, '/api/products', { name: '' })).status).toBe(400);
    expect((await post(app, '/api/products', { name: 'x', repositories: ['a/b'] })).status).toBe(400);
    expect((await post(app, '/api/products', { name: 'x', extra: 1 })).status).toBe(400);

    const r = await post(app, `/api/products/${a.id}/name`, { name: 'product-b' });
    expect((r.body as unknown as ProductAnswer).product.name).toBe('product-b');
    const add = await post(app, `/api/products/${a.id}/repositories`, { repository: 'repo-b', member: true });
    expect((add.body as unknown as ProductAnswer).product.repositories).toEqual(['repo-a', 'repo-b']);
    const rm = await post(app, `/api/products/${a.id}/repositories`, { repository: 'repo-a', member: false });
    expect((rm.body as unknown as ProductAnswer).product.repositories).toEqual(['repo-b']);
    expect((await post(app, `/api/products/${a.id}/repositories`, { repository: 'repo-b' })).status).toBe(400);

    const list = await app.inject({ method: 'GET', url: '/api/products' });
    const body = list.json() as ProductsAnswer;
    expect(body.products.map((p) => p.name)).toEqual(['product-b']);
    expect(body.unassigned.map((p) => p.slug)).toEqual(['programme-a']);
  });

  it('a repository added through the door is read back as the same string, and the decider answers the project (D-9887)', async () => {
    const db = fresh();
    const app = appWith(db);
    const a = ((await post(app, '/api/products', { name: 'product-a' })).body as unknown as ProductAnswer).product;
    expect((await post(app, `/api/products/${a.id}/repositories`, { repository: 'repo-a', member: true })).status).toBe(200);
    expect(productRepositoriesOf(db, a.id)).toEqual(['repo-a']);
    expect(productArgvOf({ product: a.id, repositories: productRepositoriesOf(db, a.id) }, 'repo-a', true))
      .toEqual({ product: a.id, omitted: null });
  });

  it('an unknown or malformed project id is unknown-product (404)', async () => {
    const app = appWith(fresh());
    for (const id of ['9999', '0', '007', 'x']) {
      const r = await post(app, `/api/products/${id}/name`, { name: 'n' });
      expect({ id, status: r.status, error: r.body['error'] }).toEqual({ id, status: 404, error: 'unknown-product' });
    }
  });

  it('merge keeps the target by default, takes the source when asked, and refuses itself', async () => {
    const db = fresh();
    const app = appWith(db);
    const a = ((await post(app, '/api/products', { name: 'product-a', repositories: ['repo-a'] })).body as unknown as ProductAnswer).product;
    const b = ((await post(app, '/api/products', { name: 'product-b', repositories: ['repo-b'] })).body as unknown as ProductAnswer).product;
    db.prepare("UPDATE products SET poolOf = name, trackerOf = name").run();
    expect((await post(app, `/api/products/${a.id}/merge`, { into: a.id })).body).toEqual({ ok: false, error: 'merge-into-self' });
    expect((await post(app, `/api/products/${a.id}/merge`, { into: b.id, pool: 'neither' })).status).toBe(400);
    const m = (await post(app, `/api/products/${a.id}/merge`, { into: b.id, tracker: 'source' })).body as unknown as ProductAnswer;
    expect([m.product.name, m.product.repositories, m.product.poolOf, m.product.trackerOf])
      .toEqual(['product-b', ['repo-a', 'repo-b'], 'product-b', 'product-a']);
  });

  it('assigns a programme, refusing an unknown programme and project', async () => {
    const db = fresh();
    db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES ('programme-a', 'A', 1, 'active')").run();
    const app = appWith(db);
    const a = ((await post(app, '/api/products', { name: 'product-a' })).body as unknown as ProductAnswer).product;
    expect(await post(app, '/api/programmes/programme-x/product', { product: a.id })).toEqual({ status: 404, body: { ok: false, error: 'unknown-programme' } });
    expect(await post(app, '/api/programmes/programme-a/product', { product: 9999 })).toEqual({ status: 404, body: { ok: false, error: 'unknown-product' } });
    expect((await post(app, '/api/programmes/programme-a/product', { product: 'one' })).status).toBe(400);
    expect(await post(app, '/api/programmes/programme-a/product', { product: a.id })).toEqual({ status: 200, body: { ok: true, slug: 'programme-a', product: a.id } });
  });

  it('sets whose pool and Linear team a project keeps (Projects P2): a member or null; a non-member, a bad body and an unknown project refused', async () => {
    const db = fresh();
    const app = appWith(db);
    const a = ((await post(app, '/api/products', { name: 'product-a', repositories: ['repo-a', 'repo-b'] })).body as unknown as ProductAnswer).product;
    const r = (await post(app, `/api/products/${a.id}/sources`, { pool: 'repo-b', tracker: 'repo-a' })).body as unknown as ProductAnswer;
    expect([r.product.poolOf, r.product.trackerOf]).toEqual(['repo-b', 'repo-a']);
    const t = (await post(app, `/api/products/${a.id}/sources`, { tracker: null })).body as unknown as ProductAnswer;
    expect([t.product.poolOf, t.product.trackerOf], 'an absent side is unchanged').toEqual(['repo-b', null]);
    expect(await post(app, `/api/products/${a.id}/sources`, { pool: 'repo-c' }))
      .toEqual({ status: 409, body: { ok: false, error: 'repository-not-in-product' } });
    expect((await post(app, `/api/products/${a.id}/sources`, {})).status).toBe(400);
    expect((await post(app, `/api/products/${a.id}/sources`, { pool: 'a/b' })).status).toBe(400);
    expect((await post(app, `/api/products/${a.id}/sources`, { pool: 'repo-a', extra: 1 })).status).toBe(400);
    expect((await post(app, '/api/products/9999/sources', { pool: null })).status).toBe(404);
    expect((await post(app, '/api/products/x/sources', { pool: null })).status).toBe(404);
  });

  it('a server without a coordination database answers unavailable on every door', async () => {
    const app = appWith(undefined);
    expect((await app.inject({ method: 'GET', url: '/api/products' })).statusCode).toBe(503);
    expect((await post(app, '/api/products', { name: 'product-a' })).status).toBe(503);
    expect((await post(app, '/api/products/1/delete', { name: 'product-a' })).status).toBe(503);
    expect((await post(app, '/api/programmes/programme-a/product', { product: 1 })).status).toBe(503);
  });
});
