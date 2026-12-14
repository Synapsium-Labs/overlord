// Settings plan 2026-12-13, wave S1, Task 4: `GET /api/settings`, a dual-credential read. Armed with no credential it is
// refused 401 before any read; with a session, or with the box token and no session, it answers the document, which the
// shared check accepts, and holds the revision's snapshot. Neutral names only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { checkDocumentText } from '../../shared/settingsDoc.js';
import type { GateDecision } from '../src/auth/gate.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { SETTINGS_HELD_MAX, SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import { composeDocument } from '../src/settings/compose.js';
import { gatherReadings } from '../src/settings/readings.js';
import type { CoordCapNow } from '../../shared/runCap.js';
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

describe('the workers cap is read from the cap now, never from the stored number (S1, fast run on PR #4907)', () => {
  // No coordination store is handed over, so a reading of the stored number or its mode could only come from `capNow`.
  const readWith = async (capNow: (() => CoordCapNow) | undefined) => composeDocument(await gatherReadings({
    cfg: { roster: { accounts: [] } as never, authEnabled: false, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
    io: { readdirMeasured: async () => ({ ok: false }) as never, statMeasured: async () => ({ ok: false, reason: 'absent' }) as never },
    coord: undefined, decisions: undefined, box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) },
    capNow,
  }));
  const derived = { kind: 'measured', cap: 16 } as unknown as CoordCapNow['derived'];
  const fleet = (doc: Record<string, unknown>) => (doc['fleet'] as Record<string, unknown>)['workersCap'];
  const measured = (doc: Record<string, unknown>) => (doc['measured'] as Record<string, unknown>)['workersCap'];

  it('automatic: the setting is "auto" and the measured row is the cap in force', async () => {
    const doc = await readWith(() => ({ mode: 'automatic', cap: 16, derived })) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toBe('auto');
    expect(measured(doc)).toBe(16);
  });

  it('override: the setting is the operator\'s number, and so is the cap in force', async () => {
    const doc = await readWith(() => ({ mode: 'override', cap: 12, derived })) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toBe(12);
    expect(measured(doc)).toBe(12);
  });

  it('with no reader, both are unreadable, never a default', async () => {
    const doc = await readWith(undefined) as unknown as Record<string, unknown>;
    expect(fleet(doc)).toEqual({ unreadable: true });
    expect(measured(doc)).toEqual({ unreadable: true });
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
