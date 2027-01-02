// Kit wave 26, slice `kit-document-apply` (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md, section 2, "Masked like
// every kit read"; plan docs/superpowers/plans/2026-12-25-kit-json-document.md, Task 2): a document copied from the masked read applies.
// Every case is a strict expected failure until the slice's implementation lands, whose pull request removes only the `.fails`
// markers. The spellings the spec leaves open are stated once, in `kit-document-apply.test.ts`'s header.
//
// Nothing here writes a mask by hand: each masked line is the one the real read answered, and `hasSecretMaskNotice` is the one check of
// it. The names are the spec's own examples, joined from parts, and are no credential.
//
// A masked name in a layer list reads as a stored package only where the stored layer holds it already. Added to another layer it is a
// new entry, which is spelled in full, so it is refused even when one stored package alone has that masked form.
//
// A source's `trusted` is outside the match of its line: it is the one thing an apply changes on a source and no mask hides it, so a
// source whose line holds the mask is trusted or distrusted as any other is.
//
// Not pinned here, on purpose: a value too large for the masker, a layer key holding a mask, one masked line written twice, and two
// names that differ only in a lone surrogate.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { hasSecretMaskNotice } from '../../shared/docsTracker.js';
import type { KitPackage, SeedPlan } from '../../shared/kit.js';
import { hashLine } from '../src/auth/secret.js';
import { loadConfig } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Tmux } from '../src/exec.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { localIOFor } from '../src/io.js';
import { applySeed, kitEvents, setLayer } from '../src/kit/kitStore.js';
import { buildServer } from '../src/server.js';
import { systemTimePorts } from '../src/time/system.js';

describe('a kit document the mask touched (strict expected failures until the implementation pull request)', () => {
  // @promise OVD-S284
  it.fails('masked lines read as their stored rows: unchanged or edited elsewhere it applies, and a changed one is refused', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-masked-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Source = { name: string; kind: string; location: string; trusted: boolean };
      type Doc = { storeDigest: string; sources: Source[]; packages: { name: string; source: string; version: string }[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const helpers = [['sk', 'learn', 'helpers'].join('-'), 'owner-ds'].join('@');
      const location = ['acme', ['sk', 'learn', 'marketplace'].join('-')].join('/');
      const pkg = (name: string, source: string): KitPackage => ({ name, source, version: '1.0.0', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [], packages: [pkg('plain-tool@market-a', 'market-a'), pkg(helpers, 'owner-ds')],
        sources: [
          { name: 'data-tools', kind: 'github', location, trusted: true }, { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true },
          { name: 'owner-ds', kind: 'github', location: 'owner/ds', trusted: true },
        ],
        roleLayers: [{ scope: 'role', key: 'reviewer', packages: ['plain-tool@market-a'] }, { scope: 'role', key: 'worker', packages: ['plain-tool@market-a', helpers] }],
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
      const read = async () => (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const planAndApply = async (edited: object) => {
        const text = JSON.stringify(edited);
        const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
        expect(planned.statusCode, planned.body).toBe(200);
        const plan = planned.json().plan as { planHash: string; stepUp: boolean; lines: Line[] };
        const res = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash: plan.planHash } });
        return { lines: plan.lines, said: plan.lines.map((l) => [l.group, l.path, l.word ?? '-'].join(' ')).sort(), stepUp: plan.stepUp, res };
      };
      const tables = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());

      // The read masked the package's name in its line and its layer, and the source's location beside its whole name.
      const doc = await read();
      const at = doc.packages.findIndex((p) => hasSecretMaskNotice(p.name));
      expect(doc.packages.map((p) => hasSecretMaskNotice(p.name)).filter(Boolean)).toHaveLength(1);
      expect(doc.layers.role['worker']?.filter((n) => hasSecretMaskNotice(n))).toEqual([doc.packages[at]?.name]);
      expect(doc.sources[0]).toMatchObject({ name: 'data-tools' });
      expect(hasSecretMaskNotice(doc.sources[0]?.location ?? '')).toBe(true);

      const before = tables();
      const same = await planAndApply(doc);
      expect(same.said).toEqual([]);
      expect(same.stepUp).toBe(false);
      expect(same.res.statusCode, same.res.body).toBe(200);
      expect(tables(), 'an unedited document writes nothing').toEqual(before);

      // A changed masked line is refused by name: the package's version, its name as no row reads, the source's kind, a layer's name.
      const packagesWith = (over: object) => doc.packages.map((p, i) => (i === at ? { ...p, ...over } : p));
      const elsewhere = [String(doc.packages[at]?.name.split('@')[0]), 'owner-other'].join('@');
      for (const [what, edited, where, word] of [
        ['its version', { ...doc, packages: packagesWith({ version: '2.0.0' }) }, ['packages', at].join('.'), 'package-differs'],
        ['its name', { ...doc, packages: packagesWith({ name: elsewhere }) }, ['packages', at].join('.'), 'package-differs'],
        ['the kind beside a masked location', { ...doc, sources: doc.sources.map((s, i) => (i === 0 ? { ...s, kind: 'directory' } : s)) }, 'sources.0', 'source-differs'],
        ['a layer entry no package reads as', { ...doc, layers: { ...doc.layers, role: { ...doc.layers.role, reviewer: [elsewhere] } } }, 'layers.role.reviewer', 'unknown-package'],
        ['a masked name added to a layer that lacks it', { ...doc, layers: { ...doc.layers, role: { ...doc.layers.role, reviewer: doc.layers.role['worker'] } } }, 'layers.role.reviewer', 'unknown-package'],
        ['a masked name in a new layer', { ...doc, layers: { ...doc.layers, project: { 'project-a': [doc.packages[at]?.name] } } }, 'layers.project.project-a', 'unknown-package'],
      ] as const) {
        expect(hasSecretMaskNotice(JSON.stringify(edited)), what).toBe(true);
        const r = await planAndApply(edited);
        const named = r.lines.filter((l) => l.group === 'refused' && l.path === where);
        expect(named.map((l) => l.word), what).toEqual([word]);
        expect(named[0]?.text, [what, 'says to spell it in full'].join(' ')).toMatch(/full/i);
        // The one other word it may carry: the row that line no longer stands for is then missing from the document.
        expect(r.lines.filter((l) => l.group === 'refused' && l.path !== where).filter((l) => l.word !== 'package-missing'), what).toEqual([]);
        expect(r.res.statusCode, [what, r.res.body].join(': ')).toBe(409);
        expect(r.res.json(), what).toMatchObject({ ok: false, error: 'has-refused' });
        expect(tables(), what).toEqual(before);
      }

      // An edit elsewhere applies: another source distrusted, the masked source distrusted, and a name taken from the masked layer.
      const other = await planAndApply({
        ...doc, sources: doc.sources.map((s) => (s.name === 'owner-ds' ? s : { ...s, trusted: false })),
        layers: { ...doc.layers, role: { ...doc.layers.role, worker: doc.layers.role['worker']?.filter((n) => hasSecretMaskNotice(n)) ?? [] } },
      });
      expect(other.said).toEqual(['distrusted sources.0 -', 'distrusted sources.1 -', 'removed layers.role.worker -']);
      expect(other.stepUp).toBe(false);
      expect(other.res.statusCode, other.res.body).toBe(200);
      expect(kitEvents(db, 3).map((e) => e.act).sort()).toEqual(['layer', 'trust', 'trust']);
      expect(db.prepare('SELECT name, location, trusted FROM kit_sources ORDER BY name').all().map((r) => Object.values(r))).toEqual([
        ['data-tools', location, 0], ['market-a', 'org-a/market-a', 0], ['owner-ds', 'owner/ds', 1],
      ]);
      expect(db.prepare('SELECT packages FROM kit_layers ORDER BY key').all().map((r) => r['packages']), 'the stored name, never its mask').toEqual(['["plain-tool@market-a"]', JSON.stringify([helpers])]);
      expect(hasSecretMaskNotice(JSON.stringify(tables())), 'no masked value is ever written').toBe(false);

      // Spelled in full, a name the mask hides is an edit like any other.
      const now = await read();
      const stepUp = await app.inject({ method: 'POST', url: '/api/auth/step-up/passphrase', headers: { cookie }, payload: { passphrase: 'fixture passphrase' } });
      expect(stepUp.statusCode, stepUp.body).toBe(200);
      const full = await planAndApply({ ...now, layers: { ...now.layers, project: { 'project-a': [helpers] } } });
      expect(full.said).toEqual(['added layers.project.project-a -']);
      expect(full.res.statusCode, full.res.body).toBe(200);
      expect(kitEvents(db, 1)[0]?.detail).toEqual({ scope: 'project', key: 'project-a', before: null, after: [helpers] });
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S284
  it.fails('a source whose name the mask hides, and its package, read as stored: unchanged applies, and a distrust writes its row', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-masked-source-'));
    const apps: FastifyInstance[] = [];
    try {
      type Source = { name: string; kind: string; location: string; trusted: boolean };
      type Doc = { storeDigest: string; sources: Source[]; packages: { name: string; source: string; version: string }[] };
      mkdirSync(path.join(root, '.ccrc'), { recursive: true });
      writeFileSync(path.join(root, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
      const hidden = ['sk', 'learn', 'plugins'].join('-');
      // A seeded package keeps the key the seed read, so this one's name is whole while its source and its version are masked.
      const pkg = (name: string, source: string, version: string): KitPackage => ({ name, source, version, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
      const coord = new CoordStore(openCoordDb(path.join(root, '.ccrc', 'coord.db')));
      const db = coord.db;
      expect(applySeed(db, {
        homesRead: 1, homesUnread: [], majority: [], leftOut: [],
        packages: [pkg('plain-tool@market-a', 'market-a', '1.0.0'), pkg('plot-tool', hidden, ['1.0.0', hidden].join('-'))],
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: hidden, kind: 'github', location: 'org-a/plugins', trusted: true }],
        roleLayers: [{ scope: 'role', key: 'worker', packages: ['plain-tool@market-a', 'plot-tool'] }],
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
      const planAndApply = async (edited: object) => {
        const text = JSON.stringify(edited);
        const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
        expect(planned.statusCode, planned.body).toBe(200);
        const plan = planned.json().plan as { planHash: string; stepUp: boolean; lines: { group: string; path: string; word: string | null; text: string }[] };
        const res = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash: plan.planHash } });
        return { lines: plan.lines, said: plan.lines.map((l) => [l.group, l.path, l.word ?? '-'].join(' ')), stepUp: plan.stepUp, res };
      };
      const tables = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
      const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
      const at = doc.sources.findIndex((s) => hasSecretMaskNotice(s.name));
      expect(doc.sources.map((s) => [hasSecretMaskNotice(s.name), hasSecretMaskNotice(s.location)].join(' ')).sort()).toEqual(['false false', 'true false']);
      expect(doc.packages.map((p) => [p.name, hasSecretMaskNotice(p.source), hasSecretMaskNotice(p.version)].join(' '))).toEqual(['plain-tool@market-a false false', 'plot-tool true true']);

      const before = tables();
      const same = await planAndApply(doc);
      expect(same.said).toEqual([]);
      expect(same.stepUp).toBe(false);
      expect(same.res.statusCode, same.res.body).toBe(200);
      expect(tables(), 'an unedited document writes nothing').toEqual(before);

      // Beside a masked name the location still counts, and beside a masked source the version. The rows those lines no longer stand for
      // may be called missing too.
      const changed = await planAndApply({
        ...doc, sources: doc.sources.map((s, i) => (i === at ? { ...s, location: 'org-a/other' } : s)),
        packages: doc.packages.map((p) => (p.name === 'plot-tool' ? { ...p, version: '2.0.0' } : p)),
      });
      const named = changed.lines.filter((l) => !String(l.word).endsWith('-missing'));
      expect(named.map((l) => [l.group, l.path, l.word].join(' ')).sort()).toEqual(['refused packages.1 package-differs', ['refused', ['sources', at].join('.'), 'source-differs'].join(' ')]);
      for (const l of named) expect(l.text, 'says to spell it in full').toMatch(/full/i);
      expect(changed.res.statusCode, changed.res.body).toBe(409);
      expect(changed.res.json()).toMatchObject({ ok: false, error: 'has-refused' });
      expect(tables(), 'a changed masked line writes nothing').toEqual(before);

      const off = await planAndApply({ ...doc, sources: doc.sources.map((s, i) => (i === at ? { ...s, trusted: false } : s)) });
      expect(off.said).toEqual([['distrusted', ['sources', at].join('.'), '-'].join(' ')]);
      expect(off.stepUp).toBe(false);
      expect(off.res.statusCode, off.res.body).toBe(200);
      expect(db.prepare('SELECT name, trusted FROM kit_sources ORDER BY name').all().map((r) => Object.values(r)), 'the stored row, by its stored name').toEqual([['market-a', 1], [hidden, 0]]);
      expect(kitEvents(db, 1)[0]).toMatchObject({ act: 'trust', detail: { name: hidden, before: true, after: false } });
      expect(hasSecretMaskNotice(JSON.stringify(tables())), 'no masked value is ever written').toBe(false);
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // @promise OVD-S285
  it.fails('two packages one masked form makes alike match their rows in the read\'s order, and a changed twin is refused', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ccrc-kit-twins-'));
    const apps: FastifyInstance[] = [];
    try {
      type Line = { group: string; path: string; names: string[]; word: string | null; text: string };
      type Doc = { storeDigest: string; sources: { name: string; trusted: boolean }[]; packages: { name: string; source: string; version: string }[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } };
      const helpers = [['sk', 'learn', 'helpers'].join('-'), 'owner-ds'].join('@');
      const plotting = [['sk', 'learn', 'plotting'].join('-'), 'owner-ds'].join('@');
      // Twins at one version, which only the read's order tells apart, and twins whose versions differ.
      for (const version of ['1.0.0', '1.1.0']) {
        const home = mkdtempSync(path.join(root, 'box-'));
        mkdirSync(path.join(home, '.ccrc'), { recursive: true });
        writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine('fixture passphrase', { n: 1024, r: 8, p: 1, keylen: 32 }, 1)}\n`, { mode: 0o600 });
        const pkg = (name: string, at: string): KitPackage => ({ name, source: 'owner-ds', version: at, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
        const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
        const db = coord.db;
        expect(applySeed(db, {
          homesRead: 1, homesUnread: [], majority: [], leftOut: [], packages: [pkg(helpers, '1.0.0'), pkg(plotting, version)],
          sources: [
            { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'owner-ds', kind: 'github', location: 'owner/ds', trusted: true },
          ],
          roleLayers: [{ scope: 'role', key: 'worker', packages: [helpers, plotting] }],
        } as SeedPlan, 'actor-a', 1)).toBe('seeded');
        // A layer that lists one twin only: the document lists as many of that form as the stored layer does.
        setLayer(db, { scope: 'project', key: 'project-a', packages: [plotting] }, 'actor-a', 2);
        const run = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '' });
        const app = await buildServer({
          cfg: { ...loadConfig({ CCRC_HOME: home, CCRC_ACCOUNTS: path.resolve('../deploy/accounts.default.json') }), authEnabled: true, cookieSecure: false },
          coord, mailToken: 'b'.repeat(64), tmux: new Tmux(run), io: localIOFor(home), queue: new KeyedQueue(), time: systemTimePorts(),
          runCcd: async () => ({ ran: true, ok: false, stdout: '', stderr: '', killed: false, signal: null }),
        });
        apps.push(app);
        const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: 'fixture passphrase' } });
        const cookie = String([login.headers['set-cookie']].flat()[0]).split(';')[0] ?? '';
        const planAndApply = async (edited: object) => {
          const text = JSON.stringify(edited);
          const planned = await app.inject({ method: 'POST', url: '/api/kit/document/plan', headers: { cookie }, payload: { text } });
          expect(planned.statusCode, planned.body).toBe(200);
          const plan = planned.json().plan as { planHash: string; stepUp: boolean; lines: Line[] };
          const res = await app.inject({ method: 'PUT', url: '/api/kit/document', headers: { cookie }, payload: { text, planHash: plan.planHash } });
          return { lines: plan.lines, said: plan.lines.map((l) => [l.group, l.path, l.word ?? '-'].join(' ')).sort(), stepUp: plan.stepUp, res };
        };
        const tables = () => ['kit_layers', 'kit_sources', 'kit_packages', 'kit_events'].map((t) => db.prepare(['SELECT * FROM', t].join(' ')).all());
        const doc = (await app.inject({ method: 'GET', url: '/api/kit/document', headers: { cookie } })).json().document as Doc;
        expect(doc.packages.map((p) => hasSecretMaskNotice(p.name))).toEqual([true, true]);
        expect(doc.packages[1]?.name, 'one masked form for both').toBe(doc.packages[0]?.name);

        const before = tables();
        // In the read's order, and, where the versions tell the two lines apart, in the other order too.
        for (const packages of version === '1.0.0' ? [doc.packages] : [doc.packages, [...doc.packages].reverse()]) {
          const same = await planAndApply({ ...doc, packages });
          expect(same.said, version).toEqual([]);
          expect(same.stepUp).toBe(false);
          expect(same.res.statusCode, same.res.body).toBe(200);
          expect(tables(), version).toEqual(before);
        }
        for (const at of [0, 1]) {
          const changed = await planAndApply({ ...doc, packages: doc.packages.map((p, i) => (i === at ? { ...p, version: '2.0.0' } : p)) });
          const named = changed.lines.filter((l) => l.group === 'refused' && l.word === 'package-differs');
          expect(named.map((l) => l.path), version).toEqual([['packages', at].join('.')]);
          expect(named[0]?.text).toMatch(/full/i);
          expect(changed.lines.filter((l) => l.word !== 'package-differs' && l.word !== 'package-missing'), version).toEqual([]);
          expect(changed.res.statusCode, changed.res.body).toBe(409);
          expect(changed.res.json()).toMatchObject({ ok: false, error: 'has-refused' });
          expect(tables(), version).toEqual(before);
        }
        // A layer that lists more names of the form than its stored layer holds has added one, and an added name is spelled in full.
        const more = await planAndApply({ ...doc, layers: { ...doc.layers, project: { 'project-a': doc.layers.role['worker'] } } });
        expect(more.said, version).toEqual(['refused layers.project.project-a unknown-package']);
        expect(more.lines[0]?.text).toMatch(/full/i);
        expect(more.res.statusCode, more.res.body).toBe(409);
        expect(more.res.json()).toMatchObject({ ok: false, error: 'has-refused' });
        expect(tables(), version).toEqual(before);
        // One that lists fewer has not said which twin it keeps, so the name it keeps is spelled in full too.
        const fewer = await planAndApply({ ...doc, layers: { ...doc.layers, role: { worker: doc.layers.role['worker']?.slice(0, 1) } } });
        expect(fewer.said, version).toEqual(['refused layers.role.worker unknown-package']);
        expect(fewer.lines[0]?.text).toMatch(/full/i);
        expect(fewer.res.statusCode, fewer.res.body).toBe(409);
        expect(fewer.res.json()).toMatchObject({ ok: false, error: 'has-refused' });
        expect(tables(), version).toEqual(before);
        const other =await planAndApply({ ...doc, sources: doc.sources.map((s) => (s.name === 'market-a' ? { ...s, trusted: false } : s)) });
        expect(other.said).toEqual(['distrusted sources.0 -']);
        expect(other.res.statusCode, other.res.body).toBe(200);
        expect(kitEvents(db, 1)[0]).toMatchObject({ act: 'trust', detail: { name: 'market-a', before: true, after: false } });
        expect(db.prepare('SELECT packages FROM kit_layers ORDER BY scope').all().map((r) => r['packages'])).toEqual([JSON.stringify([plotting]), JSON.stringify([helpers, plotting])]);
        expect(hasSecretMaskNotice(JSON.stringify(tables()))).toBe(false);
      }
    } finally {
      for (const a of apps) await a.close();
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});
