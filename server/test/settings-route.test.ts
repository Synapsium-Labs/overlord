// Settings plan 2026-12-13, wave S1, Task 4: `GET /api/settings`, a dual-credential read. Armed with no credential it is
// refused 401 before any read; with a session, or with the box token and no session, it answers the document, which the
// shared check accepts, and holds the revision's snapshot. Neutral names only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { checkDocumentText } from '../../shared/settingsDoc.js';
import type { GateDecision } from '../src/auth/gate.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { SETTINGS_HELD_MAX, SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import { example1 } from './settingsFixture.js';

const TOKEN = 'fixture-box-token-0123456789abcdef';
const SESSION_COOKIE = 'fixture-session';

const sessionAuth = (req: FastifyRequest): GateDecision => (String(req.headers.cookie ?? '').includes(SESSION_COOKIE)
  ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
  : { allow: false, verdict: 'no-session', reason: 'refused', device: null } as unknown as GateDecision);

let app: FastifyInstance | undefined;
afterEach(async () => { await app?.close(); app = undefined; });

const open = (authEnabled: boolean): { app: FastifyInstance; snapshots: SettingsSnapshots; reads: () => number } => {
  const a = Fastify({ logger: false });
  const snapshots = new SettingsSnapshots();
  let reads = 0;
  registerSettingsRoutes(a, { authEnabled, sessionAuth, mailToken: () => TOKEN, snapshots,
    read: async () => { reads += 1; return example1(); } });
  app = a;
  return { app: a, snapshots, reads: () => reads };
};

describe('GET /api/settings (S1 Task 4)', () => {
  it('armed, with no credential, is refused 401 before any read', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings' });
    expect(res.statusCode).toBe(401);
    expect(w.reads()).toBe(0);
  });

  it('armed, with a wrong box token and no session, is refused 401', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings', headers: { [MAIL_TOKEN_HEADER]: 'not-the-token' } });
    expect(res.statusCode).toBe(401);
  });

  it('armed, with a session, answers a document the shared check accepts, and holds its snapshot', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie: `s=${SESSION_COOKIE}` } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { ok, document } = res.json() as { ok: boolean; document: { revision: string } };
    expect(ok).toBe(true);
    expect(checkDocumentText(JSON.stringify(document, null, 2)).ok).toBe(true);
    expect(w.snapshots.held(document.revision)).toEqual(document);
  });

  it('armed, with the box token and no session, answers the document', async () => {
    const w = open(true);
    const res = await w.app.inject({ method: 'GET', url: '/api/settings', headers: { [MAIL_TOKEN_HEADER]: TOKEN } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { ok: boolean }).ok).toBe(true);
  });

  it('dark, it answers with no credential, as every dual-credential read does', async () => {
    const w = open(false);
    expect((await w.app.inject({ method: 'GET', url: '/api/settings' })).statusCode).toBe(200);
  });
});

describe('SettingsSnapshots (S1 Task 4)', () => {
  it(`holds ${SETTINGS_HELD_MAX} documents by revision, dropping the oldest first`, () => {
    const s = new SettingsSnapshots();
    const doc = (n: number) => ({ version: 1, revision: `r${n}` }) as never;
    for (let n = 0; n <= SETTINGS_HELD_MAX; n += 1) s.hold(doc(n));
    expect(s.held('r0')).toBeUndefined();
    expect(s.held('r1')).toEqual(doc(1));
    expect(s.held(`r${SETTINGS_HELD_MAX}`)).toEqual(doc(SETTINGS_HELD_MAX));
  });
});
