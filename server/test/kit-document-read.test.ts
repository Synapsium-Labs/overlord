// Kit wave 26, slice `kit-document-read` (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md, sections 2 and 4;
// plan docs/superpowers/plans/2026-12-25-kit-json-document.md, Task 1): the kit read as one JSON document. Every case is a strict
// expected failure until the slice's implementation lands, whose pull request removes only the `.fails` markers.
//
// The doors are the real server's over a fixture coordination database, and the store is written by its own writers. The document's
// reader, which no door calls in this slice, runs in a child process, since the module does not exist yet. Nothing here reads a
// live store, a registry or a secret slot.
//
// What these cases fix, where the spec leaves the spelling open: the read answers `{ ok: true, document }`, as `GET /api/settings`
// does; `shared/kitDocument.ts#readKitDocument` takes the text and answers `{ ok: true, document }` or `{ ok: false, problems }`,
// each problem a dotted `path` ('' for the whole text) and a `word`.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { modelsEnv } from '../../agent/src/modelsop.js';
import { boundedExec } from '../../agent/src/testbox/exec.js';
import { SECRET_MASK } from '../../shared/api.js';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import type { KitPackage, SeedPlan } from '../../shared/kit.js';
import { kitListingText, readKitCheck } from '../../shared/kitInstall.js';
import { canon } from '../../shared/settingsDoc.js';
import { hashLine } from '../src/auth/secret.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { Tmux } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { localIOFor } from '../src/io.js';
import { applySeed, installViewOf, markInstall, recordCheck, recordInstall, setLayer, setSourceTrust, startInstall } from '../src/kit/kitStore.js';
import { buildServer } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';

describe('GET /api/kit/document (strict expected failures until the implementation pull request)', () => {
  // @promise OVD-S229
  it.fails('answers the whole store as version 1 to a session or the box token, as the Kit screen reads it', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-doc-whole-'));
    const apps: FastifyInstance[] = [];
    try {
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const parts = { skills: ['skill-a'], agents: ['agent-a'], mcpServers: ['service-a'], hookEvents: ['PreToolUse'] };
      const pkg = (name: string, source: string, version: string): KitPackage => ({ name, source, version, kind: 'claude-code-plugin', parts });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      // The seed stores a home's key whole, so a key with no `@` has an empty source.
      expect(applySeed(coord.db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [pkg('review-tools@market-a', 'market-a', '1.4.0'), pkg('lint-rules@owner-tools', 'owner-tools', '5d41402abc4b'), pkg('bare-tool', '', '0.9.0')],
        sources: [
          { name: 'owner-tools', kind: 'github', location: 'owner/tools', trusted: false },
          { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true },
        ],
        roleLayers: [
          { scope: 'role', key: 'worker', packages: ['review-tools@market-a', 'bare-tool'] }, { scope: 'role', key: 'reviewer', packages: ['review-tools@market-a'] },
          { scope: 'role', key: 'coordinator', packages: [] },
        ],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      setLayer(coord.db, { scope: 'project', key: 'project-a', packages: ['lint-rules@owner-tools'] }, 'actor-a', 2);
      const token = 'b'.repeat(64);
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const cfg = { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false };
      const app = await buildServer({
        cfg, coord, mailToken: token, tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const read = (headers: Record<string, string>, url = '/api/kit/document') => app.inject({ method: 'GET', url, headers });

      const sources = [
        { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true },
        { name: 'owner-tools', kind: 'github', location: 'owner/tools', trusted: false },
      ];
      const packages = [
        { name: 'bare-tool', source: '', version: '0.9.0' }, { name: 'lint-rules@owner-tools', source: 'owner-tools', version: '5d41402abc4b' },
        { name: 'review-tools@market-a', source: 'market-a', version: '1.4.0' },
      ];
      const layers = {
        role: { coordinator: [], reviewer: ['review-tools@market-a'], worker: ['bare-tool', 'review-tools@market-a'] },
        project: { 'project-a': ['lint-rules@owner-tools'] },
      };
      const storeDigest = createHash('sha256').update(canon({ sources, packages, layers })).digest('hex');

      // The box token alone, as the terminal reads it: names and versions only, every package by its stored name.
      const byToken = await read({ [MAIL_TOKEN_HEADER]: token });
      expect(byToken.statusCode, byToken.body).toBe(200);
      expect(byToken.json()).toEqual({ ok: true, document: { version: 1, storeDigest, sources, packages, layers } });
      // A console session alone reads the same document.
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      expect(login.statusCode, login.body).toBe(204);
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const bySession = await read({ cookie });
      expect(bySession.statusCode, bySession.body).toBe(200);
      expect(bySession.json()).toEqual(byToken.json());
      // Neither, or a wrong token, reads nothing.
      for (const headers of [{}, { [MAIL_TOKEN_HEADER]: 'c'.repeat(64) }] as Record<string, string>[]) {
        const refused = await read(headers);
        expect(refused.statusCode).toBe(401);
        expect(refused.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
        expect(refused.body).not.toContain('review-tools');
      }

      // It is the Kit screen's reading of the same store.
      const screen = (await read({ cookie }, '/api/kit')).json() as {
        packages: KitPackage[]; sources: unknown[]; layers: { scope: string; key: string; packages: string[] }[];
      };
      expect(screen.packages.map(({ name, source, version }) => ({ name, source, version }))).toEqual(packages);
      expect(screen.sources).toEqual(sources);
      const ofScope = (scope: string) => Object.fromEntries(screen.layers.filter((l) => l.scope === scope).map((l) => [l.key, l.packages]));
      expect({ role: ofScope('role'), project: ofScope('project') }).toEqual(layers);

      // The reader takes the document the door printed, whole.
      const script = path.join(root, 'read.mts');
      const file = path.join(root, 'document.json');
      writeFileSync(file, JSON.stringify(byToken.json().document, null, 2));
      writeFileSync(script, `import { readFileSync } from 'node:fs';
import { readKitDocument } from ${JSON.stringify(path.resolve('../shared/kitDocument.ts'))};
process.stdout.write(JSON.stringify(readKitDocument(readFileSync(${JSON.stringify(file)}, 'utf8'))));
`);
      const child = await boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C', HOME: root, TMPDIR: root }, 60_000)('node', ['--import', path.resolve('node_modules', 'tsx', 'dist', 'loader.mjs'), script]);
      expect(child.status, child.stderr).toBe(0);
      expect(JSON.parse(child.stdout)).toEqual({ ok: true, document: byToken.json().document });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 120_000);

  // @promise OVD-S229
  it.fails('its digest ignores layer order, moves on every store fact, and stands still for everything else', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-doc-digest-'));
    const apps: FastifyInstance[] = [];
    try {
      const pkg = (name: string, version: string): KitPackage => ({ name, source: 'market-a', version, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      const token = 'b'.repeat(64);
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), coord, mailToken: token,
        tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const digest = async (): Promise<string> => {
        const res = await app.inject({ method: 'GET', url: '/api/kit/document', headers: { [MAIL_TOKEN_HEADER]: token } });
        expect(res.statusCode, res.body).toBe(200);
        const { storeDigest } = res.json().document as { storeDigest: string };
        expect(storeDigest).toMatch(/^[0-9a-f]{64}$/);
        return storeDigest;
      };
      const seen: string[] = [];
      /** The store fact just written gave a digest no earlier state had. */
      const moved = async (what: string): Promise<string> => {
        const now = await digest();
        expect(seen, `${what} moves the digest`).not.toContain(now);
        seen.push(now);
        return now;
      };
      const still = async (what: string): Promise<void> => { expect(await digest(), `${what} leaves the digest`).toBe(seen[seen.length - 1]); };

      await moved('the empty store');
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [], packages: [pkg('pkg-a@market-a', '1.0.0'), pkg('pkg-b@market-a', '1.0.0')],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: false }],
        roleLayers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a', 'pkg-b@market-a'] }],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      const seeded = await moved('the seed');

      // A list stored in another order, or with a name twice, is the same list.
      const store = (names: string[]) => db.prepare("UPDATE kit_layers SET packages = ? WHERE scope = 'role' AND key = 'worker'").run(JSON.stringify(names));
      store(['pkg-b@market-a', 'pkg-a@market-a', 'pkg-b@market-a']);
      await still('the order of a layer');
      store(['pkg-a@market-a', 'pkg-b@market-a']);

      setLayer(db, { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }, 'actor-a', 2);
      await moved('a name leaving a role layer');
      setLayer(db, { scope: 'role', key: 'worker', packages: ['pkg-b@market-a', 'pkg-a@market-a'] }, 'actor-a', 3);
      expect(await digest(), 'the digest is of the store as it stands, not of its history').toBe(seeded);
      setLayer(db, { scope: 'project', key: 'project-a', packages: ['pkg-a@market-a'] }, 'actor-a', 4);
      await moved('a project layer');
      setLayer(db, { scope: 'project', key: 'project-b', packages: [] }, 'actor-a', 5);
      await moved('an empty layer');
      expect(setSourceTrust(db, 'market-a', true, 'actor-a', 6)).toBe('set');
      await moved('a source newly trusted');

      // An install is no store fact until it is recorded.
      const install = async (n: number, plugin: string, commit: string, what: string): Promise<void> => {
        const id = String(n).padStart(32, '0');
        const name = `${plugin}@market-b`;
        const version = commit.slice(0, 12);
        const listing = kitListingText([{ name, lines: ['skills/skill-a/SKILL.md 10'] }]);
        const check = readKitCheck({
          commit, source: { name: 'market-b', location: 'owner-b/repo-b' }, tarSha256: 'd'.repeat(64), tarBytes: 100, listing, listingSha256: createHash('sha256').update(listing).digest('hex'),
          packages: [{
            name, plugin, manifestName: null, version, bytes: 10, files: 1, wrapped: false, templates: [],
            parts: { skills: ['skill-a'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [] },
          }],
        });
        if (check === null) throw new Error('the check fixture is off the grammar of its reader');
        expect(startInstall(db, { id, at: Date.now(), actor: 'actor-a', source: { kind: 'repo', repo: 'owner-b/repo-b', path: null, ref: null } })).toBe('started');
        await still(`${what}, started`);
        expect(recordCheck(db, id, Date.now(), { kind: 'checked', check })).toEqual({ ok: true });
        await still(`${what}, checked`);
        if (what === 'a declined install') {
          expect(markInstall(db, id, ['checked'], 'declined')).toEqual({ ok: true });
          await still(what);
          return;
        }
        expect(markInstall(db, id, ['checked'], 'placing')).toEqual({ ok: true });
        const view = installViewOf(db, id, Date.now());
        if (view.kind !== 'read' || view.value === null) throw new Error('the install fixture cannot be read back');
        await still(`${what}, placing`);
        expect(recordInstall(db, view.value, [{ name, version, outcome: 'placed' }], false, 'actor-a', Date.now())).toEqual({ ok: true });
        await moved(what);
      };
      await install(1, 'pkg-c', 'c'.repeat(40), 'a declined install');
      await install(2, 'pkg-c', 'c'.repeat(40), 'a package added');
      await install(3, 'pkg-c', 'e'.repeat(40), 'a package moved to a new version');

      // An event that wrote no fact, and a drift reading.
      db.prepare("INSERT INTO kit_events (at, actor, act, detail) VALUES (9, 'actor-a', 'layer', '{}')").run();
      await still('a kit event');
      await app.inject({ method: 'GET', url: '/api/kit/drift' });
      await still('a drift reading');
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S229
  it.fails('is masked like every kit read, on its string values only, never on a layer key', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-doc-mask-'));
    const apps: FastifyInstance[] = [];
    try {
      // A name the masker takes for a credential, in a package's name, a location and a project's name.
      const lookalike = ['sk', 'learn', 'helpers'].join('-');
      const project = ['sk', 'learn', 'notebooks'].join('-');
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      expect(applySeed(coord.db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [{ name: `${lookalike}@owner-ds`, source: 'owner-ds', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } }],
        sources: [
          { name: 'data-tools', kind: 'github', location: `acme/${lookalike}`, trusted: true }, { name: 'owner-ds', kind: 'github', location: 'owner/ds', trusted: false },
        ],
        roleLayers: [{ scope: 'role', key: 'worker', packages: [`${lookalike}@owner-ds`] }],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      setLayer(coord.db, { scope: 'project', key: project, packages: [`${lookalike}@owner-ds`] }, 'actor-a', 2);
      const token = 'b'.repeat(64);
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), coord, mailToken: token,
        tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const res = await app.inject({ method: 'GET', url: '/api/kit/document', headers: { [MAIL_TOKEN_HEADER]: token } });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.body).not.toContain(lookalike);
      const masked = `${SECRET_MASK}@owner-ds`;
      const { sources, packages, layers } = res.json().document as Record<string, unknown>;
      expect({ sources, packages, layers }).toEqual({
        sources: [
          { name: 'data-tools', kind: 'github', location: `acme/${SECRET_MASK}`, trusted: true }, { name: 'owner-ds', kind: 'github', location: 'owner/ds', trusted: false },
        ],
        packages: [{ name: masked, source: 'owner-ds', version: '1.0.0' }],
        layers: { role: { worker: [masked] }, project: Object.fromEntries([[project, [masked]]]) },
      });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S230
  it.fails('answers store-unreadable for a stored row that no longer parses, and never a smaller document', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-doc-unreadable-'));
    const apps: FastifyInstance[] = [];
    try {
      const token = 'b'.repeat(64);
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      for (const [what, damage] of [
        ['a package of an unknown kind', "UPDATE kit_packages SET kind = 'elsewhere' WHERE name = 'pkg-b@market-a'"],
        ['a package whose parts are not JSON', "UPDATE kit_packages SET parts = '{' WHERE name = 'pkg-b@market-a'"],
        ['a source of an unknown kind', "UPDATE kit_sources SET kind = 'elsewhere' WHERE name = 'market-b'"],
        ['a role layer that is not JSON', "UPDATE kit_layers SET packages = '[' WHERE scope = 'role'"],
        ['a project layer that is no list of names', "UPDATE kit_layers SET packages = '[7]' WHERE scope = 'project'"],
      ] as const) {
        const home = mkdtempSync(path.join(root, 'box-'));
        const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
        const parts = { skills: [], agents: [], mcpServers: [], hookEvents: [] };
        expect(applySeed(coord.db, {
          homesRead: 1, homesUnread: [], majority: [], leftOut: [],
          packages: ['pkg-a@market-a', 'pkg-b@market-a'].map((name) => ({ name, source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin' as const, parts })),
          sources: ['market-a', 'market-b'].map((name) => ({ name, kind: 'github' as const, location: `org-a/${name}`, trusted: true })),
          roleLayers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }],
        } as SeedPlan, 'actor-a', 1)).toBe('seeded');
        setLayer(coord.db, { scope: 'project', key: 'project-a', packages: ['pkg-b@market-a'] }, 'actor-a', 2);
        const app = await buildServer({
          cfg: loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), coord, mailToken: token,
          tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(),
          runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
        });
        apps.push(app);
        const read = () => app.inject({ method: 'GET', url: '/api/kit/document', headers: { [MAIL_TOKEN_HEADER]: token } });
        const whole = await read();
        expect(whole.statusCode, `${what}: the store before it: ${whole.body}`).toBe(200);
        expect(coord.db.prepare(damage).run().changes, what).toBe(1);
        const res = await read();
        expect(res.statusCode, what).toBe(503);
        expect(res.json(), what).toMatchObject({ ok: false, error: 'store-unreadable' });
        expect(res.json(), what).not.toHaveProperty('document');
      }
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('the one reader of the kit document (strict expected failures until the implementation pull request)', () => {
  // @promise OVD-S229
  it.fails('reads a document whole, and refuses every other text with its path and its word', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-doc-reader-'));
    try {
      /** The spec's Example 1, over neutral names: two stored lines, an install line, and every fleet role. */
      const fresh = () => ({
        version: 1, storeDigest: 'a'.repeat(64),
        sources: [
          { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'owner-tools', kind: 'github', location: 'owner/tools', trusted: false },
        ],
        packages: [
          { name: 'bare-tool', source: '', version: '0.9.0' }, { name: 'lint-rules@owner-tools', source: 'owner-tools', version: '5d41402abc4b' },
          { name: 'ui-design@owner-ui-kit', install: { kind: 'repo', repo: 'owner/ui-kit', path: 'skills/ui-design', ref: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b' } },
        ],
        layers: {
          role: Object.fromEntries(FLEET_ROLE_NAMES.map((role) => [role, ['bare-tool', 'ui-design@owner-ui-kit']])), project: { 'project-a': ['lint-rules@owner-tools'], 'project.b_2': [] },
        },
      });
      const good = fresh();
      const { sources, packages, layers } = good;
      const [market, tools] = sources;
      const [bare, lint, ui] = packages;
      const install = (source: unknown) => ({ ...good, packages: [bare, lint, { name: 'ui-design@owner-ui-kit', install: source }] });
      const without = (section: string) => Object.fromEntries(Object.entries(good).filter(([k]) => k !== section));
      const pad = (chars: number): string => JSON.stringify(good).padEnd(chars, ' ');
      const repo = { kind: 'repo', repo: 'owner/ui-kit', path: null, ref: null };
      const accepted: [string, string][] = [
        ['a document as printed', JSON.stringify(good, null, 2)],
        ['a document of 256 KiB', pad(256 * 1024)],
        ['a whole marketplace', JSON.stringify(install({ kind: 'marketplace', repo: 'owner/ui-kit', ref: null }))],
        ['one plugin of a marketplace', JSON.stringify(install({ kind: 'marketplace-plugin', repo: 'owner/ui-kit', plugin: 'ui-design', ref: 'main' }))],
        ['an empty store', JSON.stringify({ version: 1, storeDigest: 'a'.repeat(64), sources: [], packages: [], layers: { role: {}, project: {} } })],
      ];
      // Each text breaks one rule, so each answers one problem.
      const refused: [string, string, RegExp, string][] = [
        ['one character over 256 KiB', pad(256 * 1024 + 1), /^$/, 'too-large'],
        ['a long text that is not JSON either', '{'.repeat(256 * 1024 + 1), /^$/, 'too-large'],
        ['text that is not JSON', '{"version": 1,', /^$/, 'bad-document'],
        ['no text', '', /^$/, 'bad-document'],
        ['a list', '[]', /^$/, 'bad-document'],
        ['sources that are no list', JSON.stringify({ ...good, sources: {} }), /^sources$/, 'bad-document'],
        ['packages that are no list', JSON.stringify({ ...good, packages: 'bare-tool' }), /^packages$/, 'bad-document'],
        ['layers that are a list', JSON.stringify({ ...good, layers: [] }), /^layers$/, 'bad-document'],
        ['a digest that is no text', JSON.stringify({ ...good, storeDigest: 7 }), /^storeDigest$/, 'bad-document'],
        ['a trusted that is no yes or no', JSON.stringify({ ...good, sources: [market, { ...tools, trusted: 'yes' }] }), /^sources\.1\.trusted$/, 'bad-document'],
        ['a location that is no text', JSON.stringify({ ...good, sources: [{ ...market, location: null }, tools] }), /^sources\.0\.location$/, 'bad-document'],
        ['a version that is no text', JSON.stringify({ ...good, packages: [{ ...bare, version: 9 }, lint, ui] }), /^packages\.0\.version$/, 'bad-document'],
        ['a layer that is no list', JSON.stringify({ ...good, layers: { ...layers, role: { worker: 'bare-tool' } } }), /^layers\.role\.worker$/, 'bad-document'],
        ['a layer entry that is no text', JSON.stringify({ ...good, layers: { ...layers, project: { 'project-a': ['bare-tool', 7] } } }), /^layers\.project\.project-a\.1$/, 'bad-document'],
        ['version 2', JSON.stringify({ ...good, version: 2 }), /^version$/, 'document-version'],
        ['version 0', JSON.stringify({ ...good, version: 0 }), /^version$/, 'document-version'],
        ['a key of a newer document', JSON.stringify({ ...good, flows: [] }), /^flows$/, 'unknown-field'],
        ['a key in a source line', JSON.stringify({ ...good, sources: [market, { ...tools, origin: 'seed' }] }), /^sources\.1\.origin$/, 'unknown-field'],
        ['a key in a stored line', JSON.stringify({ ...good, packages: [bare, { ...lint, parts: [] }, ui] }), /^packages\.1\.parts$/, 'unknown-field'],
        ['a key in an install line', JSON.stringify({ ...good, packages: [bare, lint, { ...ui, note: 'x' }] }), /^packages\.2\.note$/, 'unknown-field'],
        ['a third layer scope', JSON.stringify({ ...good, layers: { ...layers, flow: {} } }), /^layers\.flow$/, 'unknown-field'],
        ...['sources', 'packages', 'layers'].map((s): [string, string, RegExp, string] => [`no ${s}`, JSON.stringify(without(s)), new RegExp(`^${s}$`), 'missing-field']),
        ['two packages of one name', JSON.stringify({ ...good, packages: [bare, lint, { ...bare, version: '1.0.0' }] }), /^packages\.2(\.name)?$/, 'duplicate-name'],
        ['a stored line and an install line of one name', JSON.stringify({ ...good, packages: [lint, { name: 'lint-rules@owner-tools', install: repo }] }), /^packages\.1(\.name)?$/, 'duplicate-name'],
        ['two sources of one name', JSON.stringify({ ...good, sources: [market, tools, { ...market, trusted: false }] }), /^sources\.2(\.name)?$/, 'duplicate-name'],
        ['an install of an unknown kind', JSON.stringify(install({ ...repo, kind: 'archive' })), /^packages\.2\.install$/, 'bad-source'],
        ['an install with a field of its own', JSON.stringify(install({ ...repo, commit: 'main' })), /^packages\.2\.install$/, 'bad-source'],
        ['an install with a field left out', JSON.stringify(install({ kind: 'repo', repo: 'owner/ui-kit', path: null })), /^packages\.2\.install$/, 'bad-source'],
        ['an install of no repository', JSON.stringify(install({ ...repo, repo: 'ui-kit' })), /^packages\.2\.install$/, 'bad-source'],
        ['a role no session has', JSON.stringify({ ...good, layers: { ...layers, role: { worker: [], painter: [] } } }), /^layers\.role\.painter$/, 'bad-role'],
        ['a project named as a path', JSON.stringify({ ...good, layers: { ...layers, project: { 'project-a': [], 'team/project-a': [] } } }), /^layers\.project\.team\/project-a$/, 'bad-project'],
        ['a project named as a flag', JSON.stringify({ ...good, layers: { ...layers, project: { '-project-a': [] } } }), /^layers\.project\.-project-a$/, 'bad-project'],
      ];

      const texts = path.join(root, 'texts.json');
      const script = path.join(root, 'read.mts');
      writeFileSync(texts, JSON.stringify([...accepted, ...refused].map(([, text]) => text)));
      writeFileSync(script, `import { readFileSync } from 'node:fs';
import { readKitDocument } from ${JSON.stringify(path.resolve('../shared/kitDocument.ts'))};
process.stdout.write(JSON.stringify(JSON.parse(readFileSync(${JSON.stringify(texts)}, 'utf8')).map((text) => readKitDocument(text))));
`);
      const child = await boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C', HOME: root, TMPDIR: root }, 60_000)('node', ['--import', path.resolve('node_modules', 'tsx', 'dist', 'loader.mjs'), script]);
      expect(child.status, child.stderr).toBe(0);
      const answers = JSON.parse(child.stdout) as { ok: boolean; document?: unknown; problems?: { path: string; word: string }[] }[];
      expect(answers).toHaveLength(accepted.length + refused.length);
      accepted.forEach(([what, text], i) => { expect(answers[i], what).toEqual({ ok: true, document: JSON.parse(text) }); });
      refused.forEach(([what, , where, word], i) => {
        const answer = answers[accepted.length + i];
        expect(answer?.ok, what).toBe(false);
        expect(answer, what).not.toHaveProperty('document');
        expect(answer?.problems?.map((p) => p.word), what).toEqual([word]);
        expect(answer?.problems?.[0]?.path, what).toMatch(where);
      });
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);

  // @promise OVD-S229
  it.fails('refuses no field for holding the mask, and takes two lines whose names hold it for two names', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-doc-passes-'));
    try {
      const masked = `${SECRET_MASK}@owner-ds`;
      // What the read prints over a store the masker reads credentials in: two packages one masked form makes alike, two sources
      // of one masked name, a masked location, version and source, and a layer that lists both packages.
      const printed = {
        version: 1, storeDigest: 'a'.repeat(64),
        sources: [
          { name: SECRET_MASK, kind: 'github', location: 'owner/one', trusted: true }, { name: SECRET_MASK, kind: 'github', location: 'owner/two', trusted: false },
          { name: 'data-tools', kind: 'github', location: `acme/${SECRET_MASK}`, trusted: true },
        ],
        packages: [
          { name: masked, source: 'owner-ds', version: '1.0.0' }, { name: masked, source: 'owner-ds', version: '1.0.0' },
          { name: 'pkg-a@market-a', source: SECRET_MASK, version: SECRET_MASK },
        ],
        layers: { role: { worker: [masked, masked] }, project: { 'project-a': [masked] } },
      };
      const install = (source: unknown) => ({ ...printed, packages: [{ name: masked, install: source }] });
      const passes: [string, unknown][] = [
        ['a document as the masked read prints it', printed],
        ['a masked repository', install({ kind: 'repo', repo: `acme/${SECRET_MASK}`, path: null, ref: null })],
        ['a masked path', install({ kind: 'repo', repo: 'acme/tools', path: `skills/${SECRET_MASK}`, ref: null })],
        ['a masked ref', install({ kind: 'marketplace', repo: 'acme/tools', ref: SECRET_MASK })],
        ['a masked plugin', install({ kind: 'marketplace-plugin', repo: 'acme/tools', plugin: SECRET_MASK, ref: null })],
      ];
      // The control: the same two lines with the name spelled out are one name twice.
      const spelled = { ...printed, packages: printed.packages.map((p) => ({ ...p, name: 'pkg-a@market-a' })).slice(0, 2) };
      const texts = path.join(root, 'texts.json');
      const script = path.join(root, 'read.mts');
      writeFileSync(texts, JSON.stringify([...passes.map(([, doc]) => doc), spelled].map((doc) => JSON.stringify(doc))));
      writeFileSync(script, `import { readFileSync } from 'node:fs';
import { readKitDocument } from ${JSON.stringify(path.resolve('../shared/kitDocument.ts'))};
process.stdout.write(JSON.stringify(JSON.parse(readFileSync(${JSON.stringify(texts)}, 'utf8')).map((text) => readKitDocument(text))));
`);
      const child = await boundedExec({ PATH: modelsEnv(root).PATH, LANG: 'C', HOME: root, TMPDIR: root }, 60_000)('node', ['--import', path.resolve('node_modules', 'tsx', 'dist', 'loader.mjs'), script]);
      expect(child.status, child.stderr).toBe(0);
      const answers = JSON.parse(child.stdout) as { ok: boolean; document?: unknown; problems?: { path: string; word: string }[] }[];
      expect(answers).toHaveLength(passes.length + 1);
      passes.forEach(([what, doc], i) => { expect(answers[i], what).toEqual({ ok: true, document: doc }); });
      expect(answers[passes.length]).toMatchObject({ ok: false, problems: [{ word: 'duplicate-name' }] });
    } finally { rmSync(root, { recursive: true, force: true }); }
  }, 120_000);
});
