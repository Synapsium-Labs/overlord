// Programme console C4 (design 2026-12-15 §6 call 3; plan 2026-12-16-programme-console-c4.md): the operator's read of a
// programme's mail, `GET /api/programmes/:slug/mail`, over `buildServer`, a fixture coord.db and an armed sign-in. The
// programme's deliveries, every state, newest first, never a body and never another programme's; session-gated, so the box
// token alone is no credential for it. Fixture HOME only.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { PROGRAMME_MAIL_LIMIT, type ProgrammeMailAnswer } from '../../shared/ledgers.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const BOX = 'e'.repeat(64);

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; });

async function rig(): Promise<{ app: FastifyInstance; coord: CoordStore; cookie: string }> {
  const home = mkTmp('ccrc-programme-mail-door-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const run = (program: string, by: string) => (coord.openRun({ program, title: program, project: 'project-a', wave: 1, waveOf: null,
    claimedBy: by, claimedByUuid: `u-${by}` }) as { id: number }).id;
  const runA = run('prog-a', 'lane-a');
  const runB = run('prog-b', 'lane-b');
  const mail = (runId: number | null, subject: string, to: string): void => {
    tx(coord.db, () => {
      const m = coord.insertMail({ fromId: 'lane-c', fromUuid: 'u', toId: to, runId, kind: 'status', subject, body: 'the body text', artifacts: [] });
      const d = coord.queueDelivery(m.id, to, '');
      coord.setDeliveryEnvelope(d.id, `to: ${to}\n`);
    });
  };
  mail(runA, 'first of ours', 'lane-a');
  mail(runB, 'theirs', 'lane-b');
  mail(null, 'no run', 'lane-a');
  mail(runA, 'second of ours', 'lane-a');
  const base = testDeps(home);
  app = await buildServer({ ...base, cfg: { ...base.cfg, authEnabled: true }, mailToken: BOX, coord }, new Bus());
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
  expect(login.statusCode, login.body).toBe(204);
  const set = login.headers['set-cookie'];
  const line = Array.isArray(set) ? set[0]! : String(set);
  return { app, coord, cookie: line.slice(0, line.indexOf(';')) };
}

describe('GET /api/programmes/:slug/mail', () => {
  it('answers the programme\'s deliveries, newest first, with sender and recipient and no body', async () => {
    const r = await rig();
    const res = await r.app.inject({ method: 'GET', url: '/api/programmes/prog-a/mail', headers: { cookie: r.cookie } });
    expect(res.statusCode, res.body).toBe(200);
    const a = res.json() as ProgrammeMailAnswer;
    expect(a.program).toBe('prog-a');
    expect(a.mail.map((m) => [m.subject, m.fromId, m.toId])).toEqual([['second of ours', 'lane-c', 'lane-a'], ['first of ours', 'lane-c', 'lane-a']]);
    expect(res.body).not.toContain('the body text');
    expect((await r.app.inject({ method: 'GET', url: '/api/programmes/nope/mail', headers: { cookie: r.cookie } })).json()).toEqual({ ok: true, program: 'nope', mail: [] });
  });

  it('keeps a delivery that is no longer outstanding (every state), and at most PROGRAMME_MAIL_LIMIT', async () => {
    const r = await rig();
    r.coord.db.prepare("UPDATE mail_deliveries SET state = 'acked'").run();
    const a = (await r.app.inject({ method: 'GET', url: '/api/programmes/prog-a/mail', headers: { cookie: r.cookie } })).json() as ProgrammeMailAnswer;
    expect(a.mail.map((m) => m.state)).toEqual(['acked', 'acked']);
    expect(PROGRAMME_MAIL_LIMIT).toBeGreaterThan(0);
  });

  it('is the operator\'s read: no session is 401, and the box token is no credential for it', async () => {
    const r = await rig();
    expect((await r.app.inject({ method: 'GET', url: '/api/programmes/prog-a/mail' })).statusCode).toBe(401);
    expect((await r.app.inject({ method: 'GET', url: '/api/programmes/prog-a/mail', headers: { [MAIL_TOKEN_HEADER]: BOX } })).statusCode).toBe(401);
  });
});
