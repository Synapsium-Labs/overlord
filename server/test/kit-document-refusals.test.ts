// Kit wave 26, slice `kit-document-apply` (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md, section 3, Table 2a; plan
// docs/superpowers/plans/2026-12-25-kit-json-document.md, Task 2): what the document doors refuse, in what order, and that a refusal
// writes nothing. Every case is a strict expected failure until the slice's implementation lands, whose pull request removes only the
// `.fails` markers. The spellings the spec leaves open are stated once, in `kit-document-apply.test.ts`'s header.
//
// "Writes nothing" is every `kit_` table of the fixture database compared row for row, `kit_events` included.
//
// A stored package line whose name the store lacks is `package-differs`: every field of it must match the store, and the name is one.
//
// Not pinned here, on purpose: `install-unavailable` (slice 3 replaces it) and the install words.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import type { KitPackage, SeedPlan } from '../../shared/kit.js';
import { KIT_DOCUMENT_MAX_BYTES } from '../../shared/kitDocument.js';
import { KIT_ROLE_LANES } from '../../shared/lane-arm.js';
import { hashLine } from '../src/auth/secret.js';
import { KIT_HOMES_CAP } from '../src/ccdargv.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { Tmux } from '../src/exec.js';
import type { FleetState } from '../src/fleetstate.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { localIOFor } from '../src/io.js';
import { applySeed, kitEvents, kitStoreView, setLayer, setSourceTrust } from '../src/kit/kitStore.js';
import { buildServer } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';

describe('what the kit document doors refuse (strict expected failures until the implementation pull request)', () => {
  // @promise OVD-S283
  it.fails('a text that is no kit document is refused at both doors with each problem under its path and its own word', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-no-shape-'));
    const apps: FastifyInstance[] = [];
    try {
      type Doc = { sources: Record<string, unknown>[]; packages: Record<string, unknown>[]; layers: { role: object; project: object } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [{ name: 'plain-tool@market-a', source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } }],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
        roleLayers: [{ scope: 'role', key: 'worker', packages: ['plain-tool@market-a'] }],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
        coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const plan = (payload: object) => app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload });
      const apply = (payload: object) => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload });
      const tables = () => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'kit%' ORDER BY name").all()
        .map((t) => db.prepare(['SELECT * FROM', String(t['name'])].join(' ')).all());
      const before = tables();
      const text = JSON.stringify(doc);
      const { layers, ...noLayers } = doc;
      const line = { name: 'ui-design@owner-ui-kit', install: { kind: 'elsewhere' } };
      for (const [what, given, problems] of [
        ['too large', text.concat(' '.repeat(KIT_DOCUMENT_MAX_BYTES)), [{ path: '', word: 'too-large' }]],
        ['not JSON', '{', [{ path: '', word: 'bad-document' }]],
        ['a wrongly typed field', JSON.stringify({ ...doc, packages: {} }), [{ path: 'packages', word: 'bad-document' }]],
        ['another version', JSON.stringify({ ...doc, version: 2 }), [{ path: 'version', word: 'document-version' }]],
        ['an unknown key', JSON.stringify({ ...doc, note: 'x' }), [{ path: 'note', word: 'unknown-field' }]],
        ['a missing section', JSON.stringify(noLayers), [{ path: 'layers', word: 'missing-field' }]],
        ['one name twice', JSON.stringify({ ...doc, packages: [...doc.packages, ...doc.packages] }), [{ path: 'packages.1.name', word: 'duplicate-name' }]],
        ['no install source', JSON.stringify({ ...doc, packages: [...doc.packages, line] }), [{ path: 'packages.1.install', word: 'bad-source' }]],
        ['no role', JSON.stringify({ ...doc, layers: { ...layers, role: { manager: [] } } }), [{ path: 'layers.role.manager', word: 'bad-role' }]],
        ['no project name', JSON.stringify({ ...doc, layers: { ...layers, project: { 'bad name': [] } } }), [{ path: 'layers.project.bad name', word: 'bad-project' }]],
        ['two problems', JSON.stringify({ ...doc, note: 'x', layers: { ...layers, role: { manager: [] } } }), [{ path: 'note', word: 'unknown-field' }, { path: 'layers.role.manager', word: 'bad-role' }]],
      ] as const) {
        for (const res of [await plan({ text: given }), await apply({ text: given, planHash: 'a'.repeat(64) })]) {
          expect(res.statusCode, [what, res.body].join(': ')).toBe(400);
          expect(res.json(), what).toMatchObject({ ok: false, error: 'bad-document', problems });
        }
      }
      // A body that is not the door's shape is the request's fault, not the document's.
      for (const payload of [{}, { text: 7 }, { text: doc }]) {
        for (const res of [await plan(payload), await apply({ ...payload, planHash: 'a'.repeat(64) })]) {
          expect(res.statusCode, res.body).toBe(400);
          expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
        }
      }
      for (const payload of [{ text }, { text, planHash: 7 }]) {
        const res = await apply(payload);
        expect(res.statusCode, res.body).toBe(400);
        expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
      }
      expect(tables()).toEqual(before);
      expect((await plan({ text })).statusCode, 'the document itself is read').toBe(200);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S283
  it.fails('the apply asks who calls before it reads the body: auth-off while dark, and no box token stands for a session', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-no-session-'));
    const apps: FastifyInstance[] = [];
    try {
      const token = 'b'.repeat(64);
      for (const armed of [false, true]) {
        const home = mkdtempSync(path.join(root, 'box-'));
        mkdirSync(path.join(home, '.ccrc'), { recursive: true });
        if (armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
        const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
        const db = coord.db;
        setLayer(db, { scope: 'project', key: 'project-a', packages: ['ccrc-linear'] }, 'actor-a', 1);
        const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
        const app = await buildServer({
          cfg: { ...loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: armed, cookieSecure: false },
          coord, mailToken: token, tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(),
          runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
        });
        apps.push(app);
        const byToken = { [MAIL_TOKEN_HEADER]: token };
        const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: byToken })).json().document as object;
        const text = JSON.stringify({ ...doc, layers: { role: {}, project: {} } });
        const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: byToken, payload: { text } });
        expect(planned.statusCode, planned.body).toBe(200);
        const good = JSON.stringify({ text, planHash: planned.json().plan.planHash });
        const before = [kitStoreView(db), kitEvents(db, 50)];
        for (const headers of [{}, byToken] as Record<string, string>[]) {
          // A document that would apply, one that is no document, and a body of no shape: one answer to all three.
          for (const payload of [good, JSON.stringify({ text: '{', planHash: 'a' }), '{}']) {
            const res = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { ...headers, 'content-type': 'application/json' }, payload });
            expect(res.statusCode, res.body).toBe(armed ? 401 : 501);
            expect(res.json()).toMatchObject({ ok: false, error: armed ? 'unauthenticated' : 'auth-off' });
          }
        }
        expect([kitStoreView(db), kitEvents(db, 50)]).toEqual(before);
      }
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S283
  it.fails('a server with no store answers store-unavailable, and a stored row that no longer parses store-unreadable, at both doors', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-no-store-'));
    const apps: FastifyInstance[] = [];
    try {
      const text = JSON.stringify({ version: 1, storeDigest: 'a'.repeat(64), sources: [], packages: [], layers: { role: {}, project: {} } });
      for (const held of [false, true]) {
        const home = mkdtempSync(path.join(root, 'box-'));
        mkdirSync(path.join(home, '.ccrc'), { recursive: true });
        writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
        const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
        setLayer(coord.db, { scope: 'project', key: 'project-a', packages: [] }, 'actor-a', 1);
        expect(coord.db.prepare("UPDATE kit_layers SET packages = '['").run().changes).toBe(1);
        const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
        const app = await buildServer({
          cfg: { ...loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
          ...(held ? { coord } : {}), mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(),
          runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
        });
        apps.push(app);
        const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
        const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
        const both = async (given: string) => [
          await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text: given } }),
          await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text: given, planHash: 'a'.repeat(64) } }),
        ];
        const before = coord.db.prepare('SELECT * FROM kit_layers').all();
        // The digest it carries is no store's, and the store is asked before the digest is.
        for (const res of await both(text)) {
          expect(res.statusCode, res.body).toBe(503);
          expect(res.json()).toMatchObject({ ok: false, error: held ? 'store-unreadable' : 'store-unavailable' });
        }
        // The shape is asked before the store.
        for (const res of await both('{')) {
          expect(res.statusCode, res.body).toBe(400);
          expect(res.json()).toMatchObject({ ok: false, error: 'bad-document' });
        }
        expect(coord.db.prepare('SELECT * FROM kit_layers').all(), 'the damaged row is never written over').toEqual(before);
      }
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S283
  it.fails('every line the plan refuses is named with its own word, all together, and the document is refused whole', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-lines-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Source = { name: string; kind: string; location: string; trusted: boolean };
      type Package = { name: string; source: string; version: string };
      type Doc = { storeDigest: string; sources: Source[]; packages: Package[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const pkg = (name: string, version: string, hookEvents: string[]): KitPackage => ({ name, source: 'market-a', version, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [pkg('guard-tool@market-a', '1.0.0', ['Stop']), pkg('moving-tool@market-a', 'unknown', []), pkg('plain-tool@market-a', '1.0.0', [])],
        sources: [
          { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'market-b', kind: 'github', location: 'org-a/market-b', trusted: false },
        ],
        roleLayers: [{ scope: 'role', key: 'reviewer', packages: ['plain-tool@market-a'] }, { scope: 'role', key: 'worker', packages: ['plain-tool@market-a'] }],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
        coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      expect(doc.packages.map((p) => p.name)).toEqual(['guard-tool@market-a', 'moving-tool@market-a', 'plain-tool@market-a']);
      const tables = () => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'kit%' ORDER BY name").all()
        .map((t) => db.prepare(['SELECT * FROM', String(t['name'])].join(' ')).all());
      const before = tables();
      /** The document with one package line, or one source line, changed. */
      const packageAs = (at: number, over: Partial<Package>): Doc => ({ ...doc, packages: doc.packages.map((p, i) => (i === at ? { ...p, ...over } : p)) });
      const sourceAs = (at: number, over: Partial<Source>): Doc => ({ ...doc, sources: doc.sources.map((s, i) => (i === at ? { ...s, ...over } : s)) });
      const roleAs = (role: Record<string, string[]>): Doc => ({ ...doc, layers: { ...doc.layers, role: { ...doc.layers.role, ...role } } });
      for (const [what, edited, refused] of [
        ['a stored package left out', { ...doc, packages: doc.packages.slice(0, 2) }, ['packages plain-tool@market-a package-missing']],
        ['a stored source left out', { ...doc, sources: doc.sources.slice(0, 1) }, ['sources market-b source-missing']],
        ['a source the store lacks', { ...doc, sources: [...doc.sources, { name: 'market-c', kind: 'github', location: 'org-a/market-c', trusted: false }] }, ['sources.2 market-c unknown-source']],
        ['another version', packageAs(2, { version: '2.0.0' }), ['packages.2 plain-tool@market-a package-differs']],
        ['another source of a package', packageAs(0, { source: 'market-b' }), ['packages.0 guard-tool@market-a package-differs']],
        ['a stored package line the store lacks', { ...doc, packages: [...doc.packages, { name: 'absent-tool@market-a', source: 'market-a', version: '1.0.0' }] }, ['packages.3 absent-tool@market-a package-differs']],
        ['another kind of source', sourceAs(0, { kind: 'directory' }), ['sources.0 market-a source-differs']],
        ['another location, and its trust', sourceAs(1, { location: 'org-b/market-b', trusted: true }), ['sources.1 market-b source-differs']],
        ['a good widening beside a bad line', { ...sourceAs(1, { trusted: true }), packages: doc.packages.slice(0, 2) }, ['packages plain-tool@market-a package-missing']],
        ['a package nobody holds', roleAs({ worker: ['plain-tool@market-a', 'absent-tool@market-a'] }), ['layers.role.worker absent-tool@market-a unknown-package']],
        ['two packages nobody holds', roleAs({ worker: ['plain-tool@market-a', 'ghost-tool@market-a', 'absent-tool@market-a'] }), ['layers.role.worker absent-tool@market-a,ghost-tool@market-a unknown-package']],
        ['the built-in ccrc', roleAs({ worker: ['plain-tool@market-a', 'ccrc'] }), ['layers.role.worker ccrc unknown-package']],
        ['a version that names no tree', roleAs({ worker: ['plain-tool@market-a', 'moving-tool@market-a'] }), ['layers.role.worker moving-tool@market-a version-not-concrete']],
        ['a hook for the Overlord', roleAs({ overlord: ['guard-tool@market-a', 'plain-tool@market-a'] }), ['layers.role.overlord guard-tool@market-a overlord-hook']],
        ['five lines at once', {
          ...sourceAs(1, { location: 'org-b/market-b' }), packages: [{ ...doc.packages[0], version: '2.0.0' }, doc.packages[1]],
          layers: { role: { ...doc.layers.role, worker: ['absent-tool@market-a'] }, project: { 'project-a': ['moving-tool@market-a'] } },
        }, [
          'layers.project.project-a moving-tool@market-a version-not-concrete', 'layers.role.worker absent-tool@market-a unknown-package', 'packages plain-tool@market-a package-missing',
          'packages.0 guard-tool@market-a package-differs', 'sources.1 market-b source-differs',
        ]],
      ] as const) {
        const text = JSON.stringify(edited);
        const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
        expect(planned.statusCode, [what, planned.body].join(': ')).toBe(200);
        const plan = planned.json().plan as { planHash: string; lines: Line[] };
        const named = plan.lines.filter((l) => l.group === 'refused');
        expect(named.map((l) => [l.path, l.names.join(','), l.word ?? '-'].join(' ')).sort(), what).toEqual(refused);
        for (const l of named) for (const part of [...l.names, l.word]) expect(l.text, [what, 'its text names all it is about and says its word'].join(': ')).toContain(part);
        // Its own hash, and a hash of nothing: the lines answer before the preview's hash is compared. This session never steps up, and
        // some of these documents widen too, so the lines answer before the step-up is asked.
        for (const planHash of [plan.planHash, 'a'.repeat(64)]) {
          const res = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash } });
          expect(res.statusCode, [what, res.body].join(': ')).toBe(409);
          expect(res.json(), what).toMatchObject({ ok: false, error: 'has-refused', plan });
        }
        expect(tables(), what).toEqual(before);
      }

      // A document that is stale and breaks a line answers as stale; one that widens and was not previewed answers plan-moved, not the
      // step-up.
      const broken = await app.inject({
        method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text: JSON.stringify({ ...packageAs(2, { version: '2.0.0' }), storeDigest: 'c'.repeat(64) }), planHash: 'a'.repeat(64) },
      });
      expect(broken.statusCode, broken.body).toBe(409);
      expect(broken.json()).toMatchObject({ ok: false, error: 'store-moved', storeDigest: doc.storeDigest });
      const unseen = await app.inject({
        method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text: JSON.stringify(sourceAs(1, { trusted: true })), planHash: 'a'.repeat(64) },
      });
      expect(unseen.statusCode, unseen.body).toBe(409);
      expect(unseen.json()).toMatchObject({ ok: false, error: 'plan-moved', plan: { stepUp: true, lines: [{ group: 'trusted', path: 'sources.1', names: ['market-b'] }] } });
      expect(tables()).toEqual(before);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S283
  it.fails('before the seed only a changed role layer is refused seed-first: a kept one, a project layer and a trust are not', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-unseeded-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Doc = { sources: { trusted: boolean }[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      // A store nobody seeded: a role layer and a source are there, no package is, and no seed was recorded.
      setLayer(db, { scope: 'role', key: 'reviewer', packages: ['ccrc-linear'] }, 'actor-a', 1);
      db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('market-a', 'github', 'org-a/market-a', 1, 'seed', 1, 'actor-a')").run();
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
        coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const stepUp = await app.inject({ method: 'POST', url: '/api/auth/step-up/passphrase', headers: { cookie }, payload: { passphrase: 'fixture passphrase' } });
      expect(stepUp.statusCode, stepUp.body).toBe(200);
      const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const preview = async (edited: Doc) => {
        const text = JSON.stringify(edited);
        const res = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
        expect(res.statusCode, res.body).toBe(200);
        const plan = res.json().plan as { planHash: string; lines: Line[] };
        return { text, plan, refused: plan.lines.filter((l) => l.group === 'refused').map((l) => [l.path, l.word].join(' ')).sort() };
      };
      const apply = (p: { text: string; plan: { planHash: string } }) => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text: p.text, planHash: p.plan.planHash } });
      const before = [kitStoreView(db), kitEvents(db, 50)];
      // A role layer that gains a name, and a stored one the document empties; a name nobody holds answers seed-first too, as at the layer door.
      for (const [role, refused] of [
        [{ reviewer: ['ccrc-linear'], worker: ['ccrc-linear'] }, ['layers.role.worker seed-first']],
        [{ reviewer: ['ccrc-linear'], worker: ['absent-tool@market-a'] }, ['layers.role.worker seed-first']],
        [{ reviewer: [] }, ['layers.role.reviewer seed-first']],
      ] as const) {
        const p = await preview({ ...doc, layers: { role: role as unknown as Record<string, string[]>, project: { 'project-a': ['ccrc-linear'] } } });
        expect(p.refused).toEqual(refused);
        const res = await apply(p);
        expect(res.statusCode, res.body).toBe(409);
        expect(res.json()).toMatchObject({ ok: false, error: 'has-refused' });
        expect([kitStoreView(db), kitEvents(db, 50)], 'the project layer beside it is not written either').toEqual(before);
      }
      const allowed = await preview({ ...doc, sources: doc.sources.map((s) => ({ ...s, trusted: false })), layers: { ...doc.layers, project: { 'project-a': ['ccrc-linear'] } } });
      expect(allowed.refused).toEqual([]);
      const done = await apply(allowed);
      expect(done.statusCode, done.body).toBe(200);
      expect(kitEvents(db, 2).map((e) => e.act).sort()).toEqual(['layer', 'trust']);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S283
  it.fails('a kept layer a rule would refuse today is shown under Kept as is with that word, and blocks no other edit', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-kept-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Plan = { planHash: string; stepUp: boolean; lines: Line[] };
      type Doc = { sources: { trusted: boolean }[]; layers: { role: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const pkg = (name: string, version: string, hookEvents: string[]): KitPackage => ({ name, source: 'market-a', version, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [pkg('guard-tool@market-a', '1.0.0', ['Stop']), pkg('moving-tool@market-a', 'unknown', []), pkg('plain-tool@market-a', '1.0.0', [])],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
        roleLayers: [
          { scope: 'role', key: 'overlord', packages: ['guard-tool@market-a'] }, { scope: 'role', key: 'reviewer', packages: ['plain-tool@market-a'] },
          { scope: 'role', key: 'worker', packages: ['moving-tool@market-a', 'plain-tool@market-a'] },
        ],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      setLayer(db, { scope: 'project', key: 'project-a', packages: ['moving-tool@market-a'] }, 'actor-a', 2);
      // A worker launch uses the kit and the fleet box's package store cannot be read, which a layer nobody changes is not asked about.
      coord.setLaneArm(KIT_ROLE_LANES.worker, 'live', 1);
      let censuses = 0;
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
        coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        fleetState: { ccdVerbs: [KIT_HOMES_CAP] } as unknown as FleetState,
        runCcd: async (argv) => { if (argv[0] === 'kit-homes') censuses += 1; return { ran: true, ok: false, stdout: '', stderr: 'ccd: fixture', killed: false, signal: null }; },
      });
      apps.push(app);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const read = async () => (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const planAndApply = async (edited: Doc) => {
        const text = JSON.stringify(edited);
        const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
        expect(planned.statusCode, planned.body).toBe(200);
        const plan = planned.json().plan as Plan;
        const res = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash: plan.planHash } });
        return { lines: plan.lines, said: plan.lines.map((l) => [l.group, l.path, l.names.join(','), l.word ?? '-'].join(' ')).sort(), stepUp: plan.stepUp, res };
      };
      const tables = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
      const keptWorker = 'kept layers.role.worker moving-tool@market-a version-not-concrete';
      const kept = ['kept layers.project.project-a moving-tool@market-a version-not-concrete', 'kept layers.role.overlord guard-tool@market-a overlord-hook', keptWorker];

      const before = tables();
      const same = await planAndApply(await read());
      expect(same.said).toEqual(kept);
      for (const l of same.lines) for (const part of [...l.names, String(l.word)]) expect(l.text, 'a kept line names its package and its word').toContain(part);
      expect(same.stepUp).toBe(false);
      expect(same.res.statusCode, same.res.body).toBe(200);
      expect(tables(), 'an unedited document writes nothing').toEqual(before);

      const doc = await read();
      const other = await planAndApply({ ...doc, sources: doc.sources.map((s) => ({ ...s, trusted: false })), layers: { ...doc.layers, role: { ...doc.layers.role, reviewer: [] } } });
      expect(other.said).toEqual(['distrusted sources.0 market-a -', ...kept, 'removed layers.role.reviewer plain-tool@market-a -']);
      expect(other.res.statusCode, other.res.body).toBe(200);
      expect(kitEvents(db, 2).map((e) => e.act).sort()).toEqual(['layer', 'trust']);
      expect(censuses, 'no name was added, so the package store was not asked').toBe(0);

      // The same layer once it is changed is no longer kept: it still carries the package, so it is refused.
      const narrowed = await read();
      const refused = await planAndApply({ ...narrowed, layers: { ...narrowed.layers, role: { ...narrowed.layers.role, worker: ['moving-tool@market-a'] } } });
      expect(refused.said).toContain('refused layers.role.worker moving-tool@market-a version-not-concrete');
      expect(refused.said).not.toContain(keptWorker);
      expect(refused.res.statusCode, refused.res.body).toBe(409);
      expect(refused.res.json()).toMatchObject({ ok: false, error: 'has-refused' });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S283
  it.fails('one table drives the layer door and the document door: the same words refused, the same rows and events written', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-both-doors-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Doc = { sources: { trusted: boolean }[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      const staged = { v: 1, verb: 'kit-homes', ok: true, homes: [], packageStore: { state: 'read', packages: [{ name: 'plain-tool@market-a', versions: ['1.0.0'] }] } };
      let census = { ok: true, stdout: '', stderr: '' };
      const fleet = { ccdVerbs: [KIT_HOMES_CAP] as string[] };
      let censuses = 0;
      const pkg = (name: string, version: string, hookEvents: string[]): KitPackage => ({ name, source: 'market-a', version, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents } });
      /** One box: its own store, seeded the same, behind its own server with a stepped-up session. */
      const box = async () => {
        const home = mkdtempSync(path.join(root, 'box-'));
        mkdirSync(path.join(home, '.ccrc'), { recursive: true });
        writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
        const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
        expect(applySeed(coord.db, {
          homesRead: 1, homesUnread: [], majority: [], leftOut: [],
          packages: [pkg('guard-tool@market-a', '1.0.0', ['Stop']), pkg('moving-tool@market-a', 'unknown', []), pkg('plain-tool@market-a', '1.0.0', [])],
          sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
          roleLayers: [{ scope: 'role', key: 'worker', packages: ['guard-tool@market-a'] }],
        } as SeedPlan, 'actor-a', 1)).toBe('seeded');
        coord.setLaneArm(KIT_ROLE_LANES.worker, 'live', 1);
        const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
        const app = await buildServer({
          cfg: { ...loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
          coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(),
          fleetState: fleet as unknown as FleetState,
          runCcd: async (argv) => { if (argv[0] === 'kit-homes') censuses += 1; return { ran: true, ...census, killed: false, signal: null }; },
        });
        apps.push(app);
        const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
        const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
        const stepUp = await app.inject({ method: 'POST', url: '/api/auth/step-up/passphrase', headers: { cookie }, payload: { passphrase: 'fixture passphrase' } });
        expect(stepUp.statusCode, stepUp.body).toBe(200);
        /** What a write leaves, less its times and the name of its session. */
        const left = () => [
          coord.db.prepare('SELECT scope, key, packages FROM kit_layers ORDER BY scope, key').all(), coord.db.prepare('SELECT name, kind, location, trusted FROM kit_sources').all(),
          coord.db.prepare('SELECT act, detail FROM kit_events ORDER BY id').all(),
        ];
        return { app, cookie, db: coord.db, left };
      };
      const button = await box();
      const document = await box();
      expect(document.left()).toEqual(button.left());
      const good = { ok: true, stdout: JSON.stringify(staged), stderr: '' };
      const noStore = { ok: true, stdout: JSON.stringify({ ...staged, packageStore: undefined }), stderr: '' };
      const badStore = { ok: true, stdout: JSON.stringify({ ...staged, packageStore: { state: 'unreadable', detail: 'denied' } }), stderr: '' };
      const noCensus = { ok: false, stdout: '', stderr: 'ccd: fixture' };
      for (const c of [
        { scope: 'role', key: 'worker', packages: ['guard-tool@market-a', 'absent-tool@market-a', 'moving-tool@market-a'], word: 'unknown-package', asked: 0 },
        { scope: 'project', key: 'project-a', packages: ['ccrc'], word: 'unknown-package', asked: 0 },
        { scope: 'role', key: 'overlord', packages: ['guard-tool@market-a', 'moving-tool@market-a'], word: 'version-not-concrete', asked: 0 },
        { scope: 'role', key: 'overlord', packages: ['guard-tool@market-a', 'plain-tool@market-a'], word: 'overlord-hook', asked: 0 },
        { scope: 'role', key: 'overlord', packages: ['plain-tool@market-a'], word: null, widens: true, asked: 0 },
        { scope: 'role', key: 'reviewer', packages: ['guard-tool@market-a'], word: null, widens: true, asked: 0 },
        { scope: 'project', key: 'project-b', packages: ['guard-tool@market-a'], word: 'kit-store', asked: 1 },
        { scope: 'role', key: 'worker', packages: ['guard-tool@market-a', 'plain-tool@market-a'], word: 'store-unmeasured', census: noStore, asked: 1 },
        { scope: 'role', key: 'worker', packages: ['guard-tool@market-a', 'plain-tool@market-a'], word: 'store-unmeasured', verbs: [], asked: 0 },
        { scope: 'role', key: 'worker', packages: ['guard-tool@market-a', 'plain-tool@market-a'], word: 'store-unreadable', census: badStore, asked: 1 },
        { scope: 'role', key: 'worker', packages: ['guard-tool@market-a', 'plain-tool@market-a'], word: 'store-unreadable', census: noCensus, asked: 1 },
        { scope: 'role', key: 'worker', packages: ['guard-tool@market-a', 'plain-tool@market-a'], word: null, widens: true, asked: 1 },
        { scope: 'role', key: 'worker', packages: ['plain-tool@market-a'], word: null, widens: false, asked: 0 },
        { scope: 'project', key: 'project-a', packages: ['ccrc-linear', 'plain-tool@market-a', 'ccrc-linear'], word: null, widens: true, asked: 1 },
        { scope: 'project', key: 'project-a', packages: [], word: null, widens: false, asked: 0 },
      ] as { scope: 'role' | 'project'; key: string; packages: string[]; word: string | null; widens?: boolean; census?: typeof good; verbs?: string[]; asked: number }[]) {
        const what = JSON.stringify([c.scope, c.key, c.packages, c.word]);
        census = c.census ?? good;
        fleet.ccdVerbs = c.verbs ?? [KIT_HOMES_CAP];
        const before = button.left();
        censuses = 0;
        const byButton = await button.app.inject({ method: 'PUT', url: ['/api/kit/layers', c.scope, c.key].join('/'), headers: { cookie: button.cookie }, payload: { packages: c.packages } });
        expect(censuses, what).toBe(c.asked);

        const doc = (await document.app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie: document.cookie } })).json().document as Doc;
        const text = JSON.stringify({ ...doc, layers: { ...doc.layers, [c.scope]: { ...doc.layers[c.scope], [c.key]: c.packages } } });
        const planned = await document.app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie: document.cookie }, payload: { text } });
        expect(planned.statusCode, [what, planned.body].join(': ')).toBe(200);
        const plan = planned.json().plan as { planHash: string; stepUp: boolean; lines: Line[] };
        censuses = 0;
        const byDocument = await document.app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie: document.cookie }, payload: { text, planHash: plan.planHash } });
        expect(censuses, what).toBe(c.asked);

        const refused = plan.lines.filter((l) => l.group === 'refused');
        if (c.word === null) {
          expect(byButton.statusCode, [what, byButton.body].join(': ')).toBe(200);
          expect(byDocument.statusCode, [what, byDocument.body].join(': ')).toBe(200);
          expect(refused, what).toEqual([]);
          expect([byButton.json().widened, plan.stepUp], what).toEqual([c.widens, c.widens]);
          // `guard-tool` is the one package with a hook: it is warned of where it joins a layer, never where the layer held it already.
          const joins = c.packages.filter((n) => n === 'guard-tool@market-a' && !(doc.layers[c.scope][c.key] ?? []).includes(n));
          expect(plan.lines.filter((l) => l.group === 'hook').map((l) => l.names.join(',')), what).toEqual(joins);
          expect(button.left(), what).not.toEqual(before);
        } else {
          const said = byButton.json() as { error: string; packages?: string[]; gaps?: { name: string }[] };
          expect(said.error, what).toBe(c.word);
          expect(byDocument.statusCode, [what, byDocument.body].join(': ')).toBe(409);
          expect(byDocument.json(), what).toMatchObject({ ok: false, error: 'has-refused', plan });
          expect(refused.map((l) => [l.path, l.word].join(' ')), what).toEqual([[['layers', c.scope, c.key].join('.'), c.word].join(' ')]);
          const packages = said.packages ?? said.gaps?.map((g) => g.name) ?? [];
          if (packages.length > 0) expect(refused[0]?.names, what).toEqual(packages);
          expect(button.left(), what).toEqual(before);
        }
        expect(document.left(), what).toEqual(button.left());
      }

      // Two layers of one document each need the package store, and one apply judges both by one reading of it.
      census = good;
      fleet.ccdVerbs = [KIT_HOMES_CAP];
      const { app, cookie, db } = document;
      const applied = async (edit: (doc: Doc) => object) => {
        const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
        const text = JSON.stringify({ ...doc, ...edit(doc) });
        const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
        expect(planned.statusCode, planned.body).toBe(200);
        censuses = 0;
        const res = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash: planned.json().plan.planHash } });
        expect(res.statusCode, res.body).toBe(200);
      };
      await applied((doc) => ({ layers: { ...doc.layers, project: { ...doc.layers.project, 'project-a': ['plain-tool@market-a'], 'project-b': ['plain-tool@market-a'] } } }));
      expect(censuses, 'two layers, one reading').toBe(1);

      // Who and when: between two writes of the buttons in one session, the document's carry the same actor and a time between theirs.
      const press = async (packages: string[]) => {
        const res = await app.inject({ method: 'PUT', url: '/api/kit/layers/project/project-a', headers: { cookie }, payload: { packages } });
        expect(res.statusCode, res.body).toBe(200);
        return kitEvents(db, 1)[0];
      };
      const first = await press([]);
      await applied((doc) => ({ sources: doc.sources.map((s) => ({ ...s, trusted: false })), layers: { ...doc.layers, project: { ...doc.layers.project, 'project-b': [] } } }));
      const mine = kitEvents(db, 2);
      const last = await press(['ccrc-linear']);
      expect(mine.map((e) => e.act).sort()).toEqual(['layer', 'trust']);
      const stamps = [
        ...mine.map((e) => [e.actor, e.at]), ...db.prepare("SELECT updatedBy, updatedAt FROM kit_layers WHERE key = 'project-b'").all().map((r) => Object.values(r)),
        ...db.prepare('SELECT changedBy, changedAt FROM kit_sources').all().map((r) => Object.values(r)),
      ];
      expect(stamps.map(([actor]) => actor)).toEqual([first?.actor, first?.actor, first?.actor, first?.actor]);
      for (const [, at] of stamps) expect([Number(at) >= Number(first?.at), Number(at) <= Number(last?.at)], String(at)).toEqual([true, true]);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 120_000);

  // @promise OVD-S283
  it.fails('no log line carries any part of a document: not on a refusal, a failed write or a success', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-quiet-'));
    const apps: FastifyInstance[] = [];
    const { log, info, warn, error, debug } = console;
    try {
      type Doc = { sources: { name: string }[]; packages: object[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      // `marker` is in every document below, and in the store, so a line that quotes a layer, a package or the text shows it.
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [{ name: 'marker-tool@market-a', source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } }],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/marker-place', trusted: true }], roleLayers: [],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      setLayer(db, { scope: 'project', key: 'marker-project', packages: ['marker-tool@market-a'] }, 'actor-a', 2);
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
        coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const lines: string[] = [];
      const keep = (...said: unknown[]): void => { lines.push(said.map((s) => (s instanceof Error ? String(s.stack) : typeof s === 'string' ? s : JSON.stringify(s))).join(' ')); };
      Object.assign(console, { log: keep, info: keep, warn: keep, error: keep, debug: keep });
      const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const plan = (text: string) => app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
      const apply = (text: string, planHash: string) => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash } });

      const words: string[] = [];
      for (const text of [
        '{ "marker": ', JSON.stringify({ ...doc, marker: 'marker' }), JSON.stringify({ ...doc, storeDigest: 'marker' }), JSON.stringify({ ...doc, packages: [] }),
        JSON.stringify({ ...doc, layers: { ...doc.layers, project: { 'marker-project': ['marker-absent@market-a'] } } }),
      ]) {
        await plan(text);
        words.push(String((await apply(text, 'marker')).json().error));
      }
      expect(words).toEqual(['bad-document', 'bad-document', 'store-moved', 'has-refused', 'has-refused']);
      expect(lines.filter((l) => l.includes('marker'))).toEqual([]);

      const edited = JSON.stringify({ ...doc, sources: doc.sources.map((s) => ({ ...s, trusted: false })), layers: { role: {}, project: { 'marker-project': [] } } });
      const planned = await plan(edited);
      expect(planned.statusCode, planned.body).toBe(200);
      const hash = String(planned.json().plan.planHash);
      expect((await apply(edited, 'marker')).json()).toMatchObject({ error: 'plan-moved' });
      db.exec("CREATE TRIGGER fixture_stop BEFORE INSERT ON kit_events BEGIN SELECT RAISE(ABORT, 'fixture: the disk is full'); END");
      const from = lines.length;
      const failed = await apply(edited, hash);
      expect(failed.statusCode, failed.body).toBe(503);
      expect(failed.json()).toMatchObject({ ok: false, error: 'write-failed' });
      // The failure itself is logged, as every kit write's is.
      expect(lines.slice(from).filter((l) => l.startsWith('ccrc-server:') && l.includes('the disk is full'))).toHaveLength(1);
      db.exec('DROP TRIGGER fixture_stop');
      const done = await apply(edited, hash);
      expect(done.statusCode, done.body).toBe(200);
      expect(lines.filter((l) => l.includes('marker'))).toEqual([]);
      expect(setSourceTrust(db, 'market-a', true, 'actor-a', 9)).toBe('set');
    } finally {
      Object.assign(console, { log, info, warn, error, debug });
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});
