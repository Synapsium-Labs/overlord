// Kit W26, slice kit-document-read (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md §2, §4 and §9): the unpinned
// cases of the composer, the digest and the door `GET /api/kit/document`. The pinned cases are `kit-document-read.test.ts`'s. The
// store is a fixture coordination database written by its own writers; the names that look like credentials are assembled, not real.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readKitDocument } from '../../shared/kitDocument.js';
import type { KitLayer, KitPackage, KitSource, SeedPlan } from '../../shared/kit.js';
import { hashLine } from '../src/auth/secret.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { Tmux } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { localIOFor } from '../src/io.js';
import { composeKitDocument, kitStoreDigestOf } from '../src/kit/kitDocument.js';
import { applySeed } from '../src/kit/kitStore.js';
import { buildServer } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';
import { mkTmp } from './tmpHelpers.js';

const TOKEN = 'b'.repeat(64);
const PARTS = { skills: ['skill-a'], agents: ['agent-a'], mcpServers: ['service-a'], hookEvents: ['PreToolUse'] };
const pkg = (name: string, source = 'market-a'): KitPackage => ({ name, source, version: '1.0.0', kind: 'claude-code-plugin', parts: PARTS });
const src = (name: string, location = `org-a/${name}`): KitSource => ({ name, kind: 'github', location, trusted: true });
const facts = (o: { sources?: KitSource[]; packages?: KitPackage[]; layers?: KitLayer[] }) => ({
  sources: new Map((o.sources ?? []).map((s) => [s.name, s])), packages: new Map((o.packages ?? []).map((p) => [p.name, p])), layers: o.layers ?? [],
});

const apps: FastifyInstance[] = [];
afterEach(async () => { for (const a of apps.splice(0)) await a.close(); vi.restoreAllMocks(); });

async function open(o: { plan?: Partial<SeedPlan>; armed?: boolean; store?: boolean } = {}): Promise<{ app: FastifyInstance; coord: CoordStore | undefined }> {
  const home = mkTmp('ccrc-kit-doc-doors-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  const coord = o.store === false ? undefined : new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  if (coord !== undefined && o.plan !== undefined) {
    expect(applySeed(coord.db, { homesRead: 1, homesUnread: [], majority: [], leftOut: [], packages: [], sources: [], roleLayers: [], ...o.plan } as SeedPlan, 'actor-a', 1)).toBe('seeded');
  }
  if (o.armed === true) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
  const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
  const app = await buildServer({
    cfg: { ...loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: o.armed === true, cookieSecure: false },
    ...(coord === undefined ? {} : { coord }), mailToken: TOKEN, tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(),
    runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
  });
  apps.push(app);
  return { app, coord };
}
const read = (app: FastifyInstance, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url: '/api/kit/document', headers });

describe('composeKitDocument', () => {
  it('an empty store is a whole document, with both scopes and no layer (review 6707 F5)', () => {
    const doc = composeKitDocument(facts({}));
    expect(doc).toEqual({ version: 1, storeDigest: expect.stringMatching(/^[0-9a-f]{64}$/), sources: [], packages: [], layers: { role: {}, project: {} } });
    expect(readKitDocument(JSON.stringify(doc))).toEqual({ ok: true, document: doc });
  });

  it('a scope with no stored layer is there and empty beside one that has some (review 6707 F5)', () => {
    const role: KitLayer = { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] };
    const project: KitLayer = { scope: 'project', key: 'project-a', packages: [] };
    expect(composeKitDocument(facts({ layers: [role] })).layers).toEqual({ role: { worker: ['pkg-a@market-a'] }, project: {} });
    expect(composeKitDocument(facts({ layers: [project] })).layers).toEqual({ role: {}, project: { 'project-a': [] } });
  });

  it('a project named as a member of every object keeps its layer, in the document and in the digest', () => {
    const layer = (packages: string[]): KitLayer => ({ scope: 'project', key: '__proto__', packages });
    const one = composeKitDocument(facts({ layers: [layer(['pkg-a@market-a'])] }));
    expect(JSON.stringify(one.layers)).toBe('{"role":{},"project":{"__proto__":["pkg-a@market-a"]}}');
    expect(composeKitDocument(facts({ layers: [layer([])] })).storeDigest).not.toBe(one.storeDigest);
  });

  it('the digest of a document as read is its own storeDigest, whatever order a layer lists', () => {
    const doc = composeKitDocument(facts({ sources: [src('market-a')], packages: [pkg('pkg-b@market-a'), pkg('pkg-a@market-a')], layers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a', 'pkg-b@market-a'] }] }));
    expect(kitStoreDigestOf(doc)).toBe(doc.storeDigest);
    expect(kitStoreDigestOf({ ...doc, layers: { ...doc.layers, role: { worker: ['pkg-b@market-a', 'pkg-a@market-a', 'pkg-b@market-a'] } } })).toBe(doc.storeDigest);
  });
});

describe('GET /api/kit/document', () => {
  it('two stores that differ only under the mask print alike and differ in digest (review 6707 F3)', async () => {
    const lookalike = (tail: string): string => ['sk', 'learn', tail].join('-');
    const docs = [];
    for (const tail of ['helpers', 'widgets']) {
      const { app } = await open({ plan: { sources: [src('data-tools', `acme/${lookalike(tail)}`)], packages: [pkg('pkg-a@data-tools', 'data-tools')] } });
      const res = await read(app);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.body, 'the location was not masked, so this case proves nothing').not.toContain(lookalike(tail));
      docs.push(res.json().document as Record<string, unknown>);
    }
    const [a, b] = docs as [Record<string, unknown>, Record<string, unknown>];
    expect({ ...a, storeDigest: null }).toEqual({ ...b, storeDigest: null });
    expect(a['storeDigest']).not.toBe(b['storeDigest']);
  });

  it('answers while sign-in is dark with no credential, as every dual-credential read does, and is never cached', async () => {
    const { app } = await open({ plan: { packages: [pkg('pkg-a@market-a')], sources: [src('market-a')] } });
    const res = await read(app);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('armed, a caller with neither credential is refused by the door itself, before the store is read, and says nothing of it', async () => {
    const { app, coord } = await open({ armed: true, plan: { packages: [pkg('pkg-a@market-a')], sources: [src('market-a')] } });
    const prepare = vi.spyOn(coord!.db, 'prepare');
    for (const headers of [{}, { [MAIL_TOKEN_HEADER]: 'c'.repeat(64) }]) {
      const res = await read(app, headers as Record<string, string>);
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ ok: false, error: 'unauthenticated', detail: expect.stringContaining('GET /api/kit/document') });
      expect(res.body).not.toContain('pkg-a');
    }
    expect(prepare.mock.calls.filter(([sql]) => String(sql).includes('kit_'))).toEqual([]);
    expect((await read(app, { [MAIL_TOKEN_HEADER]: TOKEN })).statusCode).toBe(200);
  });

  it('a server with no store refuses store-unavailable, never an empty kit', async () => {
    const { app } = await open({ store: false });
    const res = await read(app);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'store-unavailable' });
    expect(res.json()).not.toHaveProperty('document');
  });

  it('logs no part of the document, read or refused', async () => {
    const { app, coord } = await open({ plan: { packages: [pkg('pkg-a@market-a')], sources: [src('market-a')] } });
    const said: unknown[][] = [];
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { said.push(a); });
    expect((await read(app)).statusCode).toBe(200);
    coord!.db.prepare("UPDATE kit_packages SET parts = '{' WHERE name = 'pkg-a@market-a'").run();
    expect((await read(app)).statusCode).toBe(503);
    expect(JSON.stringify(said)).not.toMatch(/pkg-a|market-a/);
  });
});
