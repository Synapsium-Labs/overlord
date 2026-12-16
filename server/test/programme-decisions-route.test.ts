// Programme console C3 (spec 2026-12-15 §5.3, §5.4 item 3): `GET /api/programmes/:slug/decisions`, the Decisions tab's read.
// Real server over a fixture HOME (`buildServer`, a real `CoordStore`), neutral names (prog-a, prog-b, lane-a).
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { NewCall } from '../src/coord/coordCalls.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { ASKS_WINDOW_MS, DECISIONS_CALLS_PER_CLASS, type DecisionsRead } from '../../shared/ledgers.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
  removeTmpFixtures();
});

const NOW = Date.now();
const DAY = 86_400_000;

async function rig(): Promise<{ app: FastifyInstance; coord: CoordStore; runA: number }> {
  const home = mkTmp('ccrc-programme-decisions-');
  seedRow(home, 'lane-a');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, new Bus());
  const runA = (coord.openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a' }) as { id: number }).id;
  return { app, coord, runA };
}
const callOf = (over: Partial<NewCall> = {}): NewCall => ({
  class: 'big', runId: null, question: 'Which fixture name?', options: ['demo-w1', 'demo-w2'], chosen: 'demo-w1',
  why: 'The shorter name reads better.', reversible: false, wakeOn: null, ...over,
});
const read = async (a: FastifyInstance, slug: string) => a.inject({ method: 'GET', url: `/api/programmes/${slug}/decisions` });
const decisionsOf = async (a: FastifyInstance, slug: string): Promise<DecisionsRead> => {
  const res = await read(a, slug);
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as { decisions: DecisionsRead }).decisions;
};

describe('GET /api/programmes/:slug/decisions (programme console C3)', () => {
  it('answers the programme\'s calls of every class, newest first, and none of another programme\'s', async () => {
    const r = await rig();
    const big = r.coord.insertCall('prog-a', 'lane-a', callOf(), null, NOW - 3000);
    const routine = r.coord.insertCall('prog-a', 'lane-a', callOf({ class: 'routine', reversible: true }), null, NOW - 2000);
    const block = r.coord.insertCall('prog-a', 'lane-a', callOf({ class: 'block', wakeOn: 'disk', question: null, options: null }), null, NOW - 1000);
    r.coord.insertCall('prog-b', 'lane-b', callOf(), null, NOW);
    const d = await decisionsOf(r.app, 'prog-a');
    expect(d.program).toBe('prog-a');
    expect(d.calls.map((c) => [c.id, c.class])).toEqual([[block, 'block'], [routine, 'routine'], [big, 'big']]);
  });

  it('reads each class on its own: a run of routine calls past the limit never pushes a big call out', async () => {
    const r = await rig();
    const big = r.coord.insertCall('prog-a', 'lane-a', callOf(), null, NOW - DAY);
    for (let i = 0; i < DECISIONS_CALLS_PER_CLASS + 3; i++) r.coord.insertCall('prog-a', 'lane-a', callOf({ class: 'routine', reversible: true }), null, NOW - i);
    const d = await decisionsOf(r.app, 'prog-a');
    expect(d.calls.filter((c) => c.class === 'routine')).toHaveLength(DECISIONS_CALLS_PER_CLASS);
    expect(d.calls.some((c) => c.id === big)).toBe(true);
  });

  it('answers the asks measure of the last 7 days', async () => {
    const r = await rig();
    const raise = (at: number): number => r.coord.raiseItem({
      program: 'prog-a', runId: r.runA, raisedBy: 'lane-a', kind: 'do', title: 'Turn on the setting', why: 'The wave needs it.',
      how: ['Open Settings'], options: null, neededBy: 'soon', soonLabel: 'soon', secretSlot: null,
    }, at);
    raise(NOW - ASKS_WINDOW_MS - DAY); // before the window
    const ticked = raise(NOW - DAY);
    const withdrawn = raise(NOW - DAY);
    raise(NOW - DAY);
    r.coord.moveItem(ticked, 'tick', 'operator', { answer: null }, NOW - DAY + 1, { programmeHasOpenRun: true });
    r.coord.moveItem(withdrawn, 'withdraw', 'coordinator', { note: 'not needed' }, NOW - DAY + 1, { programmeHasOpenRun: true });
    const d = await decisionsOf(r.app, 'prog-a');
    expect(d.asks).toMatchObject({ raised: 3, answered: 1, sentBack: 0, withdrawn: 1 });
    expect(d.asks.since).toBeGreaterThan(NOW - ASKS_WINDOW_MS - 1000);
    expect((await decisionsOf(r.app, 'prog-b')).asks).toMatchObject({ raised: 0, answered: 0, sentBack: 0, withdrawn: 0 });
  });

  it('refuses a slug the owner\'s grammar refuses', async () => {
    const r = await rig();
    expect((await read(r.app, 'a.b')).statusCode).toBe(400);
  });

  it('is the operator\'s read: armed, the box token alone is 401 and a session is 200', async () => {
    const home = mkTmp('ccrc-programme-decisions-armed-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const PASS = 'correct horse battery staple';
    const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
    const BOX = 'e'.repeat(64);
    writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const base = testDeps(home, recorder().run);
    app = await buildServer({ ...base, cfg: { ...base.cfg, authEnabled: true }, mailToken: BOX, coord });
    const token = await app.inject({ method: 'GET', url: '/api/programmes/prog-a/decisions', headers: { 'x-ccrc-mail-token': BOX } });
    expect(token.statusCode).toBe(401);
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
    const set = login.headers['set-cookie'];
    const line = Array.isArray(set) ? set[0]! : String(set);
    const ok = await app.inject({ method: 'GET', url: '/api/programmes/prog-a/decisions', headers: { cookie: line.slice(0, line.indexOf(';')) } });
    expect(ok.statusCode, ok.body).toBe(200);
  });
});
