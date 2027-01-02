// Kit wave 26, slice `kit-document-apply` (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md, sections 3 to 5; plan
// docs/superpowers/plans/2026-12-25-kit-json-document.md, Task 2): the kit document previewed and applied. Every case is a strict
// expected failure until the slice's implementation lands, whose pull request removes only the `.fails` markers.
//
// The doors are the real server's over a fixture coordination database, and the store is written by its own writers. The refusals are
// `kit-document-refusals.test.ts`'s, and the lines the mask touches `kit-document-masked.test.ts`'s. Nothing here reads a live store,
// a registry or a secret slot.
//
// What these cases fix, where the spec leaves the spelling open, close to `POST /api/settings/plan` and `/apply`:
// - `POST /api/kit/document/plan` takes `{ text }` and answers `{ ok: true, plan }`. `PUT /api/kit/document` takes `{ text, planHash }`
//   and answers `{ ok: true, plan, storeDigest }`, the plan it applied and the digest of the store it left.
// - A plan is `{ planHash, stepUp, lines }`. A line is `{ group, path, names, word, text }`: its `group` is `added`, `removed`,
//   `trusted`, `distrusted`, `hook`, `installed`, `kept` or `refused`; its `path` is the dotted path of the document's own line it is
//   about (`sources.1`, `packages.0`, `layers.role.worker`), or of the section for a stored line the document leaves out; its `names`
//   are the packages, or the source, it is about, sorted; its `word` is the refusal word of a `kept` or `refused` line, else null; its
//   `text` is the plain words. A layer has one `added` and one `removed` line at most, or one `kept` or `refused` line that names every
//   package its word is about, as the layer door's refusal does; a `hook` line names one package.
// - A document the reader refuses answers 400 `bad-document` with `problems`, each a path and its own word. A plan with a refused line
//   is still a preview's answer; the apply refuses it 409 `has-refused` with the `plan`. `store-moved` answers 409 with `storeDigest`,
//   the current digest, at both doors, and `plan-moved` 409 with the new `plan`.
//
// A step-up is pinned by what the operator meets: a session that never stepped up writes a narrowing and is refused a widening with
// nothing written, and one step-up then lets one request write every widening of the document. A transaction begins with
// `BEGIN IMMEDIATE` on the one database handle (`coord/tx.ts`), so a store moved just before that statement moved after the door's
// own read and before its write.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import type { KitPackage, SeedPlan } from '../../shared/kit.js';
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

describe('the kit document, previewed and applied (strict expected failures until the implementation pull request)', () => {
  // @promise OVD-S280
  it.fails('a narrowing is previewed, asks no step-up, and is written as its layer and its trust with their own events alone', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-put-narrow-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Plan = { planHash: string; stepUp: boolean; lines: Line[] };
      type Doc = {
        storeDigest: string; sources: { name: string; trusted: boolean }[]; packages: { name: string }[];
        layers: { role: Record<string, string[]>; project: Record<string, string[]> };
      };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const pkg = (name: string, source: string): KitPackage => ({ name, source, version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [pkg('lint-rules@owner-tools', 'owner-tools'), pkg('plain-tool@market-a', 'market-a'), pkg('review-tools@market-a', 'market-a')],
        sources: [
          { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'owner-tools', kind: 'github', location: 'owner/tools', trusted: true },
        ],
        roleLayers: [
          { scope: 'role', key: 'worker', packages: ['lint-rules@owner-tools', 'review-tools@market-a'] },
          { scope: 'role', key: 'reviewer', packages: ['plain-tool@market-a', 'review-tools@market-a'] },
          { scope: 'role', key: 'coordinator', packages: ['plain-tool@market-a', 'review-tools@market-a'] },
        ],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      setLayer(db, { scope: 'project', key: 'project-a', packages: ['lint-rules@owner-tools'] }, 'actor-a', 2);
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
        coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
      });
      apps.push(app);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const read = async (): Promise<Doc> => (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const preview = async (doc: Doc): Promise<Plan> => {
        const res = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text: JSON.stringify(doc) } });
        expect(res.statusCode, res.body).toBe(200);
        expect(res.json()).toEqual({ ok: true, plan: expect.anything() });
        return res.json().plan as Plan;
      };
      const apply = (doc: Doc, planHash: string) => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text: JSON.stringify(doc), planHash } });
      const said = (plan: Plan): string[] => plan.lines.map((l) => [l.group, l.path, l.names.join(','), l.word ?? '-'].join(' ')).sort();
      const layerRow = (scope: string, key: string) => db.prepare('SELECT * FROM kit_layers WHERE scope = ? AND key = ?').get(scope, key);
      const layersOf = () => {
        const view = kitStoreView(db);
        if (view.kind !== 'read') throw new Error(view.detail);
        return Object.fromEntries(view.value.layers.map((l) => [[l.scope, l.key].join('/'), l.packages]));
      };

      // One name leaves the worker role, and one source is distrusted. This session never steps up, so every write below needed none.
      const first = await read();
      const edited: Doc = {
        ...first, sources: first.sources.map((s) => (s.name === 'owner-tools' ? { ...s, trusted: false } : s)),
        layers: { ...first.layers, role: { ...first.layers.role, worker: ['review-tools@market-a'] } },
      };
      const packagesBefore = db.prepare('SELECT * FROM kit_packages ORDER BY name').all();
      const marketBefore = db.prepare("SELECT * FROM kit_sources WHERE name = 'market-a'").get();
      const reviewerBefore = layerRow('role', 'reviewer');
      const eventsBefore = kitEvents(db, 50).length;
      const plan = await preview(edited);
      expect(said(plan)).toEqual(['distrusted sources.1 owner-tools -', 'removed layers.role.worker lint-rules@owner-tools -']);
      for (const line of plan.lines) expect(line.text, line.group).toContain(line.names[0]);
      expect(plan.stepUp).toBe(false);
      expect(kitEvents(db, 50), 'a preview writes no event').toHaveLength(eventsBefore);
      expect((await read()).storeDigest, 'a preview moves nothing').toBe(first.storeDigest);
      // Two names leave a layer and one joins it: its removed line says both, and the gain asks the step-up though the layer ends shorter.
      const swapped = await preview({ ...first, layers: { ...first.layers, role: { ...first.layers.role, coordinator: ['lint-rules@owner-tools'] } } });
      expect(said(swapped)).toEqual(['added layers.role.coordinator lint-rules@owner-tools -', 'removed layers.role.coordinator plain-tool@market-a,review-tools@market-a -']);
      for (const line of swapped.lines) for (const name of line.names) expect(line.text, [line.group, 'names all it is about'].join(' ')).toContain(name);
      expect(swapped.stepUp, 'a layer that gains a name, though it ends shorter').toBe(true);

      const done = await apply(edited, plan.planHash);
      expect(done.statusCode, done.body).toBe(200);
      const after = await read();
      expect(after.storeDigest).not.toBe(first.storeDigest);
      expect(done.json()).toEqual({ ok: true, plan, storeDigest: after.storeDigest });
      expect(after).toEqual({ ...edited, storeDigest: after.storeDigest });
      const written = kitEvents(db, kitEvents(db, 50).length - eventsBefore);
      expect(written.map((e) => e.act).sort()).toEqual(['layer', 'trust']);
      expect(written.find((e) => e.act === 'layer')?.detail).toEqual({ scope: 'role', key: 'worker', before: ['lint-rules@owner-tools', 'review-tools@market-a'], after: ['review-tools@market-a'] });
      expect(written.find((e) => e.act === 'trust')?.detail).toEqual({ name: 'owner-tools', before: true, after: false });
      expect(db.prepare('SELECT * FROM kit_packages ORDER BY name').all()).toEqual(packagesBefore);
      expect(db.prepare("SELECT * FROM kit_sources WHERE name = 'market-a'").get(), 'a source the document leaves alone is not written').toEqual(marketBefore);
      expect(layerRow('role', 'reviewer'), 'a layer the document leaves alone is not written').toEqual(reviewerBefore);

      // A stored layer the document leaves out is emptied and stays stored; a list in another order, or with a name twice, is no change.
      const { coordinator, ...others } = after.layers.role;
      expect(coordinator).toEqual(['plain-tool@market-a', 'review-tools@market-a']);
      const emptied: Doc = {
        ...after, layers: { role: { ...others, reviewer: ['review-tools@market-a', 'plain-tool@market-a', 'review-tools@market-a'] }, project: { 'project-a': [] } },
      };
      const second = await preview(emptied);
      expect(said(second)).toEqual([
        'removed layers.project.project-a lint-rules@owner-tools -', 'removed layers.role.coordinator plain-tool@market-a,review-tools@market-a -',
      ]);
      expect(second.stepUp).toBe(false);
      const eventsThen = kitEvents(db, 50).length;
      const again = await apply(emptied, second.planHash);
      expect(again.statusCode, again.body).toBe(200);
      expect(kitEvents(db, kitEvents(db, 50).length - eventsThen).map((e) => e.act)).toEqual(['layer', 'layer']);
      expect(layersOf()).toEqual({
        'project/project-a': [], 'role/coordinator': [], 'role/reviewer': ['plain-tool@market-a', 'review-tools@market-a'], 'role/worker': ['review-tools@market-a'],
      });
      expect(layerRow('role', 'reviewer')).toEqual(reviewerBefore);

      // The document as it is read is no change, and applying it writes nothing.
      const still = await read();
      const none = await preview(still);
      expect(said(none)).toEqual([]);
      expect(none.stepUp).toBe(false);
      const rows = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
      const rowsBefore = rows();
      const nothing = await apply(still, none.planHash);
      expect(nothing.statusCode, nothing.body).toBe(200);
      expect(nothing.json()).toEqual({ ok: true, plan: none, storeDigest: still.storeDigest });
      expect(rows()).toEqual(rowsBefore);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S280
  it.fails('the preview writes nothing and answers while sign-in is dark, and armed to a session or the box token alone', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-put-preview-'));
    const apps: FastifyInstance[] = [];
    try {
      const token = 'b'.repeat(64);
      const url = '/api/kit/document/plan';
      for (const armed of [false, true]) {
        const home = mkdtempSync(path.join(root, 'box-'));
        mkdirSync(path.join(home, '.ccrc'), { recursive: true });
        if (armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
        const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
        const db = coord.db;
        expect(applySeed(db, {
          homesRead: 1, homesUnread: [], majority: [], leftOut: [],
          packages: [{ name: 'plain-tool@market-a', source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } }],
          sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
          roleLayers: [{ scope: 'role', key: 'worker', packages: ['plain-tool@market-a'] }],
        } as SeedPlan, 'actor-a', 1)).toBe('seeded');
        const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
        const app = await buildServer({
          cfg: { ...loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: armed, cookieSecure: false },
          coord, mailToken: token, tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(),
          runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
        });
        apps.push(app);
        const byToken = { [MAIL_TOKEN_HEADER]: token };
        const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: byToken })).json().document as Record<string, unknown>;
        // It empties a layer, so the preview has a line to show.
        const text = JSON.stringify({ ...doc, layers: { role: {}, project: {} } });
        const tables = () => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'kit%' ORDER BY name").all()
          .map((t) => [String(t['name']), db.prepare(['SELECT * FROM', String(t['name'])].join(' ')).all()]));
        const before = tables();
        expect(Object.keys(before)).toContain('kit_events');
        const answers: unknown[] = [];
        const allowed: Record<string, string>[] = [byToken];
        if (armed) {
          const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
          allowed.push({ cookie: String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '' });
        } else allowed.push({});
        for (const headers of allowed) {
          const res = await app.inject({ method: 'POST', url, headers, payload: { text } });
          expect(res.statusCode, res.body).toBe(200);
          answers.push(res.json());
        }
        expect(answers[0]).toMatchObject({ ok: true, plan: { stepUp: false, lines: [{ group: 'removed', path: 'layers.role.worker', names: ['plain-tool@market-a'], word: null }] } });
        expect(answers[1], 'one preview, whoever asks').toEqual(answers[0]);
        if (armed) {
          // A caller holding neither is refused before the body is read: a body that is not JSON at all answers the same.
          for (const headers of [{}, { [MAIL_TOKEN_HEADER]: 'c'.repeat(64) }] as Record<string, string>[]) {
            for (const payload of [JSON.stringify({ text }), '{']) {
              const res = await app.inject({ method: 'POST', url, headers: { ...headers, 'content-type': 'application/json' }, payload });
              expect(res.statusCode, res.body).toBe(401);
              expect(res.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
              expect(res.body).not.toContain('plain-tool');
            }
          }
        }
        expect(tables()).toEqual(before);
      }
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S280
  it.fails('a write that fails in the middle leaves no part of the document: layers and trust are one transaction', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-put-whole-'));
    const apps: FastifyInstance[] = [];
    const warn = console.warn;
    try {
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [{ name: 'plain-tool@market-a', source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } }],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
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
      const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as { sources: { name: string }[] };
      const text = JSON.stringify({ ...doc, sources: doc.sources.map((s) => ({ ...s, trusted: false })), layers: { role: { reviewer: [], worker: [] }, project: {} } });
      const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
      expect(planned.statusCode, planned.body).toBe(200);
      const { planHash } = planned.json().plan as { planHash: string };
      const apply = () => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash } });
      const rows = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
      const before = rows();
      console.warn = () => undefined;
      // Whichever is written last, one of the two failures comes after something else was written.
      for (const act of ['trust', 'layer']) {
        db.prepare(['CREATE TRIGGER fixture_stop BEFORE INSERT ON kit_events WHEN NEW.act = ', "'", act, "'", " BEGIN SELECT RAISE(ABORT, 'fixture: the disk is full'); END"].join('')).run();
        const failed = await apply();
        expect(failed.statusCode, failed.body).toBe(503);
        expect(failed.json(), act).toMatchObject({ ok: false, error: 'write-failed' });
        expect(rows(), act).toEqual(before);
        db.prepare('DROP TRIGGER fixture_stop').run();
      }
      const done = await apply();
      expect(done.statusCode, done.body).toBe(200);
      expect(kitEvents(db, 3).map((e) => e.act).sort()).toEqual(['layer', 'layer', 'trust']);
    } finally {
      console.warn = warn;
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S281
  it.fails('a document that widens twice asks the step-up once, before anything is written, and is then written whole', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-put-widen-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Plan = { planHash: string; stepUp: boolean; lines: Line[] };
      type Doc = { storeDigest: string; sources: { name: string }[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const parts = (hookEvents: string[]) => ({ skills: [], agents: [], mcpServers: [], hookEvents });
      const pkg = (name: string, source: string, held: KitPackage['parts']): KitPackage => ({ name, source, version: '1.0.0', kind: 'claude-code-plugin', parts: held });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [
          pkg('lint-rules@owner-tools', 'owner-tools', parts([])), pkg('loose-tool@market-a', 'market-a', 'unmeasured'), pkg('plain-tool@market-a', 'market-a', parts([])),
          pkg('review-tools@market-a', 'market-a', parts(['PreToolUse'])),
        ],
        sources: [
          { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'owner-tools', kind: 'github', location: 'owner/tools', trusted: false },
        ],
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
      const read = async (): Promise<Doc> => (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const first = await read();
      const edited: Doc = {
        ...first, sources: first.sources.map((s) => ({ ...s, trusted: true })),
        layers: { role: { worker: ['review-tools@market-a', 'plain-tool@market-a', 'loose-tool@market-a'] }, project: { 'project-b': ['lint-rules@owner-tools'] } },
      };
      const text = JSON.stringify(edited);
      const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
      expect(planned.statusCode, planned.body).toBe(200);
      const plan = planned.json().plan as Plan;
      expect(plan.stepUp).toBe(true);
      expect(plan.lines.map((l) => [l.group, l.path, l.names.join(','), l.word ?? '-'].join(' ')).sort()).toEqual([
        'added layers.project.project-b lint-rules@owner-tools -', 'added layers.role.worker loose-tool@market-a,review-tools@market-a -',
        'hook layers.role.worker loose-tool@market-a -', 'hook layers.role.worker review-tools@market-a -', 'trusted sources.1 owner-tools -',
      ]);
      // A hook that was measured is named; a package whose parts were not measured has its line all the same.
      const hookLine = (name: string): string => plan.lines.find((l) => l.group === 'hook' && l.names[0] === name)?.text ?? '';
      expect(hookLine('review-tools@market-a')).toContain('review-tools@market-a');
      expect(hookLine('review-tools@market-a')).toContain('PreToolUse');
      expect(hookLine('loose-tool@market-a')).toContain('loose-tool@market-a');
      expect(hookLine('loose-tool@market-a')).not.toContain('PreToolUse');
      expect(hookLine('loose-tool@market-a'), 'the warning says what it warns of').toMatch(/hook/i);
      for (const l of plan.lines) for (const name of l.names) expect(l.text, [l.group, 'names what it is about'].join(' ')).toContain(name);
      // A name that joins a project layer has its hook line as one that joins a role has.
      const joined = await app.inject({
        method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text: JSON.stringify({ ...first, layers: { ...first.layers, project: { 'project-b': ['review-tools@market-a'] } } }) },
      });
      expect(joined.statusCode, joined.body).toBe(200);
      const joins = (joined.json().plan as Plan).lines.filter((l) => l.group === 'hook');
      expect(joins.map((l) => [l.path, l.names.join(',')].join(' '))).toEqual(['layers.project.project-b review-tools@market-a']);
      expect(joins[0]?.text).toContain('PreToolUse');

      const rows =() => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
      const before = rows();
      const apply = () => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash: plan.planHash } });
      const asked = await apply();
      expect(asked.statusCode, asked.body).toBe(403);
      expect(asked.json()).toMatchObject({ ok: false, error: 'step-up-required' });
      expect(rows(), 'asked before anything is written').toEqual(before);
      // Each widening asks for it alone: a name added to a stored layer, one that takes another's place, a name in a new layer, and a
      // source newly trusted.
      for (const [what, alone] of [
        ['a name added to a role', { ...first, layers: { ...first.layers, role: { worker: ['plain-tool@market-a', 'review-tools@market-a'] } } }],
        ['a name in the place of another', { ...first, layers: { ...first.layers, role: { worker: ['review-tools@market-a'] } } }],
        ['a project layer that is new', { ...first, layers: { ...first.layers, project: { 'project-b': ['plain-tool@market-a'] } } }],
        ['a source newly trusted', { ...first, sources: edited.sources }],
      ] as const) {
        const given = JSON.stringify(alone);
        const seen = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text: given } });
        expect(seen.json().plan, what).toMatchObject({ stepUp: true });
        const refused = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text: given, planHash: (seen.json().plan as Plan).planHash } });
        expect(refused.statusCode, [what, refused.body].join(': ')).toBe(403);
        expect(refused.json(), what).toMatchObject({ ok: false, error: 'step-up-required' });
        expect(rows(), what).toEqual(before);
      }

      const stepUp = await app.inject({ method: 'POST', url: '/api/auth/step-up/passphrase', headers: { cookie }, payload: { passphrase: 'fixture passphrase' } });
      expect(stepUp.statusCode, stepUp.body).toBe(200);
      // One step-up and one request, for the trust and both layers.
      const done = await apply();
      expect(done.statusCode, done.body).toBe(200);
      const after = await read();
      expect(done.json()).toEqual({ ok: true, plan, storeDigest: after.storeDigest });
      expect(after).toEqual({
        ...edited, storeDigest: after.storeDigest,
        layers: { role: { worker: ['loose-tool@market-a', 'plain-tool@market-a', 'review-tools@market-a'] }, project: { 'project-b': ['lint-rules@owner-tools'] } },
      });
      const written = kitEvents(db, kitEvents(db, 50).length - 1);
      expect(written.map((e) => e.act).sort()).toEqual(['layer', 'layer', 'trust']);
      expect(written.find((e) => e.act === 'trust')?.detail).toEqual({ name: 'owner-tools', before: false, after: true });
      expect(written.map((e) => e.detail)).toContainEqual({ scope: 'project', key: 'project-b', before: null, after: ['lint-rules@owner-tools'] });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S282
  it.fails('a store that has moved is refused store-moved with the current digest, also when it moves before the writer begins', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-put-moved-'));
    const apps: FastifyInstance[] = [];
    try {
      type Doc = { storeDigest: string; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const pkg = (name: string): KitPackage => ({ name, source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [], packages: [pkg('lint-rules@market-a'), pkg('plain-tool@market-a')],
        sources: [
          { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'market-b', kind: 'github', location: 'org-a/market-b', trusted: false },
        ],
        roleLayers: [{ scope: 'role', key: 'worker', packages: ['lint-rules@market-a', 'plain-tool@market-a'] }],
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
      const read = async (): Promise<Doc> => (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const plan = (text: string) => app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
      const apply = (text: string, planHash: string) => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash } });
      const rows = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
      /** The document with one name taken out of the worker role. */
      const narrowed = (doc: Doc): string => JSON.stringify({ ...doc, layers: { ...doc.layers, role: { worker: ['plain-tool@market-a'] } } });

      // The store moves between the preview and the confirm.
      const old = narrowed(await read());
      const shown = await plan(old);
      expect(shown.statusCode, shown.body).toBe(200);
      expect(setSourceTrust(db, 'market-b', true, 'actor-b', 5)).toBe('set');
      const moved = await read();
      const before = rows();
      for (const res of [await apply(old, String(shown.json().plan.planHash)), await plan(old)]) {
        expect(res.statusCode, res.body).toBe(409);
        expect(res.json()).toMatchObject({ ok: false, error: 'store-moved', storeDigest: moved.storeDigest });
      }
      expect(rows()).toEqual(before);

      // The store moves after the door has read it and before its transaction begins.
      const fresh = narrowed(moved);
      const again = await plan(fresh);
      expect(again.statusCode, again.body).toBe(200);
      const exec = db.exec.bind(db);
      const prepare = db.prepare.bind(db);
      let kitRead = false;
      let raced: unknown = null;
      db.prepare = (sql: string) => { if (sql.includes('kit_layers')) kitRead = true; return prepare(sql); };
      db.exec = (sql: string) => {
        if (sql.startsWith('BEGIN') && kitRead && raced === null) {
          raced = 'moving';
          setSourceTrust(db, 'market-b', false, 'actor-b', 6);
          raced = rows();
        }
        exec(sql);
      };
      const res = await apply(fresh, String(again.json().plan.planHash));
      db.exec = exec;
      db.prepare = prepare;
      expect(raced, 'the store did not move under the door, so this case proves nothing').not.toBeNull();
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ ok: false, error: 'store-moved', storeDigest: (await read()).storeDigest });
      expect(rows(), 'the other write stands and the document wrote nothing').toEqual(raced);

      // Made again over the store as it stands, the same edit applies.
      const last = narrowed(await read());
      const ready = await plan(last);
      expect((await apply(last, String(ready.json().plan.planHash))).statusCode).toBe(200);
      expect((await read()).layers.role).toEqual({ worker: ['plain-tool@market-a'] });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S282
  it.fails('a live fact that has moved since the preview is refused plan-moved with the new preview, and nothing is written', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-put-facts-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Plan = { planHash: string; stepUp: boolean; lines: Line[] };
      type Doc = { storeDigest: string; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const pkg = (name: string): KitPackage => ({ name, source: 'market-a', version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [], packages: [pkg('lint-rules@market-a'), pkg('plain-tool@market-a')],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
        roleLayers: [{ scope: 'role', key: 'worker', packages: ['plain-tool@market-a'] }],
      } as SeedPlan, 'actor-a', 1)).toBe('seeded');
      // The worker's launches use the kit, so a name added to its layer must be staged on the fleet box.
      coord.setLaneArm(KIT_ROLE_LANES.worker, 'live', 1);
      let staged = ['plain-tool@market-a'];
      const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
      const app = await buildServer({
        cfg: { ...loadConfig({ CCRC_HOME: root, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
        coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(root), queue: new KeyedQueue(), time: systemTimePorts(),
        fleetState: { ccdVerbs: [KIT_HOMES_CAP] } as unknown as FleetState,
        runCcd: async (argv) => ({
          ran: true, ok: argv[0] === 'kit-homes', stderr: '', killed: false, signal: null,
          stdout: JSON.stringify({ v: 1, verb: 'kit-homes', ok: true, homes: [], packageStore: { state: 'read', packages: staged.map((name) => ({ name, versions: ['1.0.0'] })) } }),
        }),
      });
      apps.push(app);
      const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
      const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
      const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const text = JSON.stringify({ ...doc, layers: { ...doc.layers, role: { worker: ['lint-rules@market-a', 'plain-tool@market-a'] } } });
      const preview = async (): Promise<Plan> => {
        const res = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
        expect(res.statusCode, res.body).toBe(200);
        return res.json().plan as Plan;
      };
      const apply = (planHash: string) => app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash } });
      const rows = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
      const before = rows();

      const first = await preview();
      expect(first.lines.filter((l) => l.group === 'refused')).toMatchObject([{ path: 'layers.role.worker', names: ['lint-rules@market-a'], word: 'kit-store' }]);
      expect((await preview()).planHash, 'the same facts give the same hash').toBe(first.planHash);
      // The package is staged after the preview was shown: the store has not moved, and the plan has.
      staged = ['lint-rules@market-a', 'plain-tool@market-a'];
      const moved = await apply(first.planHash);
      const now = await preview();
      expect(now.planHash).not.toBe(first.planHash);
      expect(now.lines.filter((l) => l.group === 'refused')).toEqual([]);
      expect(moved.statusCode, moved.body).toBe(409);
      expect(moved.json()).toMatchObject({ ok: false, error: 'plan-moved', plan: now });
      expect(rows()).toEqual(before);

      // Confirmed as it now stands, it applies.
      const stepUp = await app.inject({ method: 'POST', url: '/api/auth/step-up/passphrase', headers: { cookie }, payload: { passphrase: 'fixture passphrase' } });
      expect(stepUp.statusCode, stepUp.body).toBe(200);
      const done = await apply(now.planHash);
      expect(done.statusCode, done.body).toBe(200);
      expect(kitEvents(db, 1)).toMatchObject([{ act: 'layer', detail: { key: 'worker', after: ['lint-rules@market-a', 'plain-tool@market-a'] } }]);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});
