// Kit wave 19, Task 11: the composition root wires the two ports the wave built, proved through `buildServer` itself. With sign-in
// armed (a passphrase, a real session cookie, the real step-up) over a real coord.db in a fixture home:
//   - `needsOf` (the Flows doors' kit-store needs check): Publish refuses `needs-packages` for a flow naming a package the store
//     does not hold, publishes once the store holds it from a trusted source, and `GET /api/flows/:id` answers `needs`;
//   - `flowReads` (the Kit reads' flow layer): `GET /api/kit` answers `flowLayers`.
// Each case goes red when its property is removed from `server.ts`'s call (measured, see the task report). Neutral names only.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { applySeed } from '../src/kit/kitStore.js';
import { skeletonFlowDoc, type FlowAnswer, type FlowDoc } from '../../shared/flows.js';
import type { KitPackage } from '../../shared/kit.js';
import { ID_GATE_TOKEN, recorder } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const PASSPHRASE = 'a test passphrase for the composed flow needs suite';
const ORIGIN = 'http://localhost:7788';

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

interface Rig {
  coord: CoordStore;
  send: (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) => Promise<LightMyRequestResponse>;
  stepUp: () => Promise<void>;
}

async function rig(): Promise<Rig> {
  const home = mkTmp('ccrc-flows-needs-composed-');
  const ccrcDir = path.join(home, '.ccrc');
  mkdirSync(ccrcDir, { recursive: true });
  writeFileSync(path.join(ccrcDir, 'auth.scrypt'), `${await hashLine(PASSPHRASE, FAST, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(ccrcDir, 'coord.db')));
  const base = testDeps(home, recorder().run);
  app = await buildServer({ ...base, coord, mailToken: ID_GATE_TOKEN,
    cfg: { ...base.cfg, authEnabled: true, cookieSecure: false, rpId: 'localhost', origin: ORIGIN } }, new Bus());
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASSPHRASE }, headers: { 'user-agent': 'a test phone', origin: ORIGIN } });
  expect(login.statusCode, login.body).toBe(204);
  const set = login.headers['set-cookie'];
  const line = Array.isArray(set) ? set[0]! : String(set);
  const cookie = line.slice(0, line.indexOf(';'));
  const self = app;
  const send: Rig['send'] = (method, url, payload) => self.inject({
    method, url,
    headers: { origin: ORIGIN, cookie, ...(payload === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }),
  });
  const stepUp = async (): Promise<void> => {
    const r = await send('POST', '/api/auth/step-up/passphrase', { passphrase: PASSPHRASE });
    expect(r.statusCode, r.body).toBeLessThan(300);
  };
  return { coord, send, stepUp };
}

const PACKAGE_Z: KitPackage = {
  name: 'package-z@source-a', version: '1.0.0', source: 'source-a', kind: 'claude-code-plugin',
  parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] },
};
/** Seeds the kit store with `package-z` from a trusted `source-a`. */
const seedStore = (coord: CoordStore): void => {
  const done = applySeed(coord.db, {
    homesRead: 1, homesUnread: [], packages: [PACKAGE_Z],
    sources: [{ name: 'source-a', kind: 'github', location: 'org-a/source-a', trusted: true }],
    roleLayers: [], majority: [], leftOut: [],
  }, 'actor-seed', 1_000);
  expect(done).toBe('seeded');
};

/** The skeleton flow whose document requires `package-z` from `source-a`. */
const NEEDY: FlowDoc = { ...skeletonFlowDoc('Flow A'), requires: [{ package: 'package-z', source: 'source-a' }] };

/** A new flow whose draft is `NEEDY`, answering its id. */
async function draftOf(r: Rig): Promise<number> {
  const made = await r.send('POST', '/api/flows', { title: NEEDY.title });
  expect(made.statusCode, made.body).toBe(200);
  const id = (made.json() as { id: number }).id;
  const put = await r.send('PUT', `/api/flows/${id}/draft`, { doc: NEEDY });
  expect(put.statusCode, put.body).toBe(200);
  return id;
}
const versionsOf = async (r: Rig, id: number): Promise<number[]> =>
  ((await r.send('GET', `/api/flows/${id}`)).json() as FlowAnswer).versions.map((v) => v.version);

describe('the server wires the flow needs and the flow layer (Kit wave 19)', () => {
  // Red when `needsOf` is dropped from `registerFlowsRoutes`'s call: Publish then writes the version although the store holds no package-z.
  // Review 6213 F1: the fixture box was never seeded, so the need is `not-seeded` (its remedy the seed), never `absent`; red when
  // the store's seededness is not read.
  it('publish on a box whose kit store was never seeded is needs-packages not-seeded, writes no version, and publishes once seeded', async () => {
    const r = await rig();
    const id = await draftOf(r);
    await r.stepUp();
    const refused = await r.send('POST', `/api/flows/${id}/publish`, { doc: NEEDY });
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json()).toMatchObject({ ok: false, error: 'needs-packages', needs: [{ package: 'package-z', source: 'source-a', why: 'not-seeded', from: 'requires' }] });
    expect(await versionsOf(r, id)).toEqual([]);

    seedStore(r.coord);
    const done = await r.send('POST', `/api/flows/${id}/publish`, { doc: NEEDY });
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json()).toEqual({ ok: true, version: 1 });
    expect(await versionsOf(r, id)).toEqual([1]);
  });

  // Red when `needsOf` is dropped: the answer would carry no `needs` at all.
  it('GET /api/flows/:id answers the needs of the stored draft against the store, read', async () => {
    const r = await rig();
    const id = await draftOf(r);
    const got = (await r.send('GET', `/api/flows/${id}`)).json() as FlowAnswer;
    expect(got.needs).toMatchObject({ state: 'read', needs: [{ package: 'package-z', source: 'source-a', why: 'not-seeded', from: 'requires' }] });
    seedStore(r.coord);
    const met = (await r.send('GET', `/api/flows/${id}`)).json() as FlowAnswer;
    expect(met.needs).toEqual({ state: 'read', needs: [] });
  });

  // Red when `flowReads` is dropped from `registerKitRoutes`'s call: the answer then has no `flowLayers` key.
  it('GET /api/kit answers flowLayers, an empty list while no programme pins a flow', async () => {
    const r = await rig();
    seedStore(r.coord);
    const res = await r.send('GET', '/api/kit');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { flowLayers?: unknown };
    expect(Array.isArray(body.flowLayers)).toBe(true);
    expect(body.flowLayers).toEqual([]);
  });
});
