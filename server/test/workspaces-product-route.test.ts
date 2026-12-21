// Projects P2 (call P-d, D-9815): the console's start from a project. `POST /api/projects/:project/workspaces` takes an
// optional `product`, the operator's project the session runs under, and passes it to ccd as `--product <id>`, leading.
// Absent, the create is today's, argv for argv. A bad value is 400, a project the store does not hold 404, and a box
// without `product-argv-v1` 501 naming the token: never a silent drop.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Runner } from '../src/exec.js';
import { buildServer } from '../src/server.js';
import { ACTOR_FLAGS_CAP, PRODUCT_ARGV_CAP, WS_TITLE_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { createProduct } from '../src/coord/productsStore.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

async function appWith(ccdVerbs: string[]): Promise<{ app: FastifyInstance; calls: string[][]; product: number }> {
  const calls: string[][] = [];
  const run: Runner = async (_cmd, args) => { calls.push(args); return { ran: true, code: 0, stdout: '', stderr: '' }; };
  const home = mkTmp('ccrc-ws-product-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const made = createProduct(coord.db, 'product-a', ['project-a'], 1);
  if (!made.ok) throw new Error('fixture');
  const app = await buildServer({
    ...testDeps(home, run), coord,
    fleetState: { connected: true, downSince: null, ccdVerbs, rosterFp: null, build: null },
  });
  return { app, calls, product: made.product.id };
}
const post = (app: FastifyInstance, payload: unknown) =>
  app.inject({ method: 'POST', url: '/api/projects/project-a/workspaces', payload: payload as never });

describe('a start from a project passes the session\'s project (Projects P2)', () => {
  it('the plain create: --product <id> leads, and the rest is today\'s argv', async () => {
    const { app, calls, product } = await appWith(['ws-add', ACTOR_FLAGS_CAP, PRODUCT_ARGV_CAP]);
    expect((await post(app, { product })).statusCode).toBe(200);
    expect(calls).toEqual([['ws-add', '--product', String(product), 'project-a', '--surface', 'pwa', '--actor', 'unmeasured']]);
    await app.close();
  });

  it('the named create: --product rides with the other leading flags, before the project', async () => {
    const { app, calls, product } = await appWith(['ws-add', ACTOR_FLAGS_CAP, PRODUCT_ARGV_CAP, WS_TITLE_CAP]);
    const res = await post(app, { name: 'quiet mesa', product });
    expect(res.statusCode, res.body).toBe(200);
    const argv = calls.find((c) => c[0] === 'ws-add')!;
    const at = argv.indexOf('--product');
    expect(argv[at + 1]).toBe(String(product));
    expect(at).toBeLessThan(argv.indexOf('project-a'));
    await app.close();
  });

  it('no product: today\'s create, token for token', async () => {
    const { app, calls } = await appWith(['ws-add', ACTOR_FLAGS_CAP, PRODUCT_ARGV_CAP]);
    expect((await post(app, {})).statusCode).toBe(200);
    expect(calls).toEqual([['ws-add', 'project-a', '--surface', 'pwa', '--actor', 'unmeasured']]);
    await app.close();
  });

  it('a project that does not hold the path\'s repository is refused 409 repository-not-in-product, running no ccd (D-9887)', async () => {
    const { app, calls, product } = await appWith(['ws-add', ACTOR_FLAGS_CAP, PRODUCT_ARGV_CAP, WS_TITLE_CAP]);
    for (const payload of [{ product }, { name: 'quiet mesa', product }]) {
      const res = await app.inject({ method: 'POST', url: '/api/projects/project-b/workspaces', payload: payload as never });
      expect([res.statusCode, res.json().error]).toEqual([409, 'repository-not-in-product']);
    }
    expect(calls).toEqual([]);
    await app.close();
  });

  it('refuses a bad value 400, an unknown project 404 and a box without the token 501, running nothing', async () => {
    const { app, calls, product } = await appWith(['ws-add', ACTOR_FLAGS_CAP, PRODUCT_ARGV_CAP]);
    expect((await post(app, { product: 'one' })).statusCode).toBe(400);
    expect((await post(app, { product: 0 })).statusCode).toBe(400);
    const unknown = await post(app, { product: product + 100 });
    expect([unknown.statusCode, unknown.json().error]).toEqual([404, 'unknown-product']);
    await app.close();
    const old = await appWith(['ws-add', ACTOR_FLAGS_CAP]);
    const r = await post(old.app, { product: old.product });
    expect([r.statusCode, r.json().needs]).toEqual([501, PRODUCT_ARGV_CAP]);
    expect([...calls, ...old.calls]).toEqual([]);
    await old.app.close();
  });
});
