// Kit W26, slice kit-document-apply: the document's writer (`server/src/kit/kitStore.ts#applyKitDocument`, L3) called directly, and what
// its two doors (`server/src/kit/documentRoutes.ts`, L4) ask and read, in their order. The pinned suites drive the real server; these
// hold the facts a real server cannot be stopped at: a name the store lacks, a census the store moves under, what a failed write logs.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KIT_DOCUMENT_MAX_BYTES, type KitDocument } from '../../shared/kitDocument.js';
import { applyKitDocument, kitEvents, kitStoreView, setLayer, setSourceTrust } from '../src/kit/kitStore.js';
import { ACTOR, HOOK, PLAIN, docRig, type DocRig } from './kitDocumentRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';

const rigs: DocRig[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const r of rigs.splice(0)) await r.app.close(); removeTmpFixtures(); });
const rig = (...a: Parameters<typeof docRig>): DocRig => { const r = docRig(...a); rigs.push(r); return r; };
const role = (doc: KitDocument, key: string, packages: readonly string[]): KitDocument => ({ ...doc, layers: { ...doc.layers, role: { ...doc.layers.role, [key]: packages } } });
const LIVE: DocRig['arm'] = { kind: 'row', choice: 'live', updatedAt: 1, importedAt: null, imported: null };

describe('applyKitDocument', () => {
  const change = (storeDigest: string) => ({ storeDigest, trust: [{ name: 'market-b', trusted: true }], layers: [{ scope: 'role' as const, key: 'reviewer', packages: [PLAIN.name] }] });

  it('writes every trust and layer with the buttons\' own events, and answers the digest of the store it left', async () => {
    const r = rig();
    const { storeDigest } = await r.read();
    const wrote = applyKitDocument(r.db, change(storeDigest), 'actor-op', 7_000);
    const left = await r.read();
    expect(wrote).toEqual({ kind: 'applied', storeDigest: left.storeDigest });
    expect(left.storeDigest).not.toBe(storeDigest);
    expect(left.layers.role['reviewer']).toEqual([PLAIN.name]);
    expect(kitEvents(r.db, 2).map((e) => [e.at, e.actor, e.act])).toEqual([[7_000, 'actor-op', 'layer'], [7_000, 'actor-op', 'trust']]);
  });

  it('a source the store lacks rolls the whole document back, whatever stood before it', async () => {
    const r = rig();
    const { storeDigest } = await r.read();
    const before = r.tables();
    const c = change(storeDigest);
    expect(() => applyKitDocument(r.db, { ...c, trust: [...c.trust, { name: 'absent-market', trusted: true }] }, 'actor-op', 7_000)).toThrow(/kit_sources/);
    expect(r.tables()).toEqual(before);
  });

  it('a store that is not the one the document was read from, or that no longer parses, is answered and not written', async () => {
    const r = rig();
    const { storeDigest } = await r.read();
    setLayer(r.db, { scope: 'project', key: 'project-a', packages: [] }, 'actor-a', 5);
    const before = r.tables();
    expect(applyKitDocument(r.db, change(storeDigest), 'actor-op', 7_000)).toEqual({ kind: 'store-moved', storeDigest: (await r.read()).storeDigest });
    expect(r.tables()).toEqual(before);
    r.db.prepare("UPDATE kit_layers SET packages = 'x' WHERE key = 'project-a'").run();
    expect(applyKitDocument(r.db, change(storeDigest), 'actor-op', 7_000)).toMatchObject({ kind: 'store-unreadable', detail: expect.stringContaining('kit_layers') });
  });
});

describe('the document doors', () => {
  it('an install line is refused install-unavailable at the preview and the apply, and nothing beside it is written', async () => {
    const r = rig();
    const doc = role(await r.read(), 'worker', []);
    const text = { ...doc, packages: [...doc.packages, { name: 'ui-design@owner-ui-kit', install: { kind: 'repo', repo: 'owner/ui-kit', path: null, ref: null } }] };
    const before = r.tables();
    const { status, body } = await r.plan(text);
    expect([status, body.plan.lines.filter((l) => l.group === 'refused').map((l) => [l.path, l.names, l.word])]).toEqual([200, [[`packages.${doc.packages.length}`, ['ui-design@owner-ui-kit'], 'install-unavailable']]]);
    const applied = await r.apply(text, body.plan.planHash);
    expect([applied.status, applied.body.error, applied.body.plan]).toEqual([409, 'has-refused', body.plan]);
    expect(r.tables()).toEqual(before);
    expect(r.db.prepare('SELECT COUNT(*) AS n FROM kit_installs').get()).toEqual({ n: 0 });
  });

  it('of 101 problems names 100 and answers the total, at the preview and the apply, and writes nothing', async () => {
    const r = rig();
    const before = r.tables();
    for (const n of [100, 101]) {
      const text = { ...await r.read(), ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`field-${i}`, 1])) };
      for (const res of [await r.plan(text), await r.apply(text, 'c'.repeat(64))]) {
        expect([res.status, res.body.error, res.body.problems.length, res.body.total]).toEqual([400, 'bad-document', 100, n]);
      }
    }
    expect(r.tables()).toEqual(before);
  });

  it('a key written twice is refused at that key before the store is asked', async () => {
    const r = rig();
    const text = JSON.stringify({ ...await r.read(), storeDigest: 'f'.repeat(64) }).replace('"layers":', '"layers":{},"layers":');
    for (const res of [await r.plan(text), await r.apply(text, 'c'.repeat(64))]) {
      expect([res.status, res.body.error, res.body.problems]).toEqual([400, 'bad-document', [{ path: 'layers', word: 'bad-document' }]]);
    }
  });

  it('the apply asks the gate first with no step-up, and again with the plan\'s own, and records that gate\'s actor and the clock', async () => {
    const r = rig();
    const narrow = role(await r.read(), 'worker', []);
    await r.apply(narrow, (await r.plan(narrow)).body.plan.planHash);
    expect(r.asks).toEqual([{ cap: null }, { cap: null, stepUp: false }]);
    expect(kitEvents(r.db, 1)[0]).toMatchObject({ at: 9_000, actor: String(ACTOR), act: 'layer' });
    r.asks.length = 0;
    r.stepped = false;
    const wide = role(await r.read(), 'worker', [PLAIN.name]);
    const before = r.tables();
    const res = await r.apply(wide, (await r.plan(wide)).body.plan.planHash);
    expect([res.status, res.body.error, r.asks]).toEqual([403, 'step-up-required', [{ cap: null }, { cap: null, stepUp: true }]]);
    expect(r.tables()).toEqual(before);
  });

  it('the package store is read once however many layers need it, and not at all when none does', async () => {
    const r = rig();
    r.arm = LIVE;
    const doc = await r.read();
    const two = role(role(doc, 'reviewer', [PLAIN.name]), 'coordinator', [HOOK.name]);
    const { body } = await r.plan(two);
    expect([r.censuses, body.plan.lines.map((l) => l.group)]).toEqual([1, ['added', 'hook', 'added']]);
    await r.apply(two, body.plan.planHash);
    expect(r.censuses).toBe(2);
    await r.plan(role(await r.read(), 'worker', []));
    await r.plan(role(await r.read(), 'worker', ['absent-tool@market-a']));
    expect(r.censuses, 'a removal, and a layer a rule refuses, ask nothing').toBe(2);
  });

  it('a store that moves while the package store is read is refused store-moved, never planned over the reading before it', async () => {
    const r = rig();
    r.arm = LIVE;
    const doc = role(await r.read(), 'reviewer', [PLAIN.name]);
    const { body } = await r.plan(doc);
    let trusted = false;
    r.meanwhile = () => { trusted = !trusted; setSourceTrust(r.db, 'market-b', trusted, 'actor-a', 5); };
    const again = await r.plan(doc);
    expect([again.status, again.body.error, again.body.plan], 'the preview too').toEqual([409, 'store-moved', undefined]);
    setSourceTrust(r.db, 'market-b', false, 'actor-a', 6);
    trusted = false;
    const res = await r.apply(doc, body.plan.planHash);
    expect([res.status, res.body.error, res.body.storeDigest]).toEqual([409, 'store-moved', (await r.read()).storeDigest]);
    const view = kitStoreView(r.db);
    expect(view.kind === 'read' && view.value.layers.map((l) => l.key)).toEqual(['worker']);
  });

  it('a write that fails is refused write-failed and logs its error once, with no part of the document', async () => {
    const r = rig();
    const doc = role(await r.read(), 'reviewer', [PLAIN.name]);
    const { body } = await r.plan(doc);
    r.db.exec("CREATE TRIGGER refuse_events BEFORE INSERT ON kit_events BEGIN SELECT RAISE(ABORT, 'fixture abort'); END");
    const before = r.tables();
    const said = [vi.spyOn(console, 'warn'), vi.spyOn(console, 'log'), vi.spyOn(console, 'error')].map((s) => s.mockImplementation(() => undefined));
    const res = await r.apply(doc, body.plan.planHash);
    expect([res.status, res.body.error]).toEqual([503, 'write-failed']);
    const logged = said.flatMap((s) => s.mock.calls.flat().map(String));
    expect(logged).toEqual([expect.stringMatching(/^ccrc-server: kit: .*fixture abort/)]);
    for (const part of [PLAIN.name, 'market-a', 'reviewer', doc.storeDigest]) expect(logged.join()).not.toContain(part);
    expect(r.tables()).toEqual(before);
  });

  it('a document at the size limit is read however its client escapes it, at the preview and the apply', async () => {
    const r = rig();
    const text = JSON.stringify(role(await r.read(), 'worker', []));
    const full = text + ' '.repeat(KIT_DOCUMENT_MAX_BYTES - Buffer.byteLength(text));
    /** A JSON string whose every character is a six-byte escape. */
    const escaped = `"${[...full].map((c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')}"`;
    expect(escaped.length, 'past Fastify\'s own limit of 1 MiB').toBeGreaterThan(1024 * 1024);
    const send = (method: 'POST' | 'PUT', url: string, rest = '') => r.app.inject({ method, url, headers: { 'content-type': 'application/json' }, payload: `{"text":${escaped}${rest}}` });
    const previewed = await send('POST', '/api/kit/document/plan');
    expect([previewed.statusCode, previewed.json().plan?.lines.length]).toEqual([200, 1]);
    const applied = await send('PUT', '/api/kit/document', `,"planHash":"${previewed.json().plan.planHash}"`);
    expect([applied.statusCode, applied.json().ok]).toEqual([200, true]);
    expect((await r.read()).layers.role['worker']).toEqual([]);
  });

  it('a body with a key that is not the door\'s is refused bad-request, and nothing is written', async () => {
    const r = rig();
    const doc = role(await r.read(), 'worker', []);
    const text = JSON.stringify(doc);
    const { planHash } = (await r.plan(doc)).body.plan;
    const before = r.tables();
    for (const [method, url, payload] of [['POST', '/api/kit/document/plan', { text, planHash }], ['PUT', '/api/kit/document', { text, planHash, force: 'yes' }]] as const) {
      const res = await r.app.inject({ method, url, payload });
      expect([res.statusCode, res.json().error], `${method} ${url}`).toEqual([400, 'bad-request']);
    }
    expect(r.tables()).toEqual(before);
  });

  it('the preview and the apply are never cached, refused or not', async () => {
    const r = rig();
    for (const [method, url, payload] of [['POST', '/api/kit/document/plan', { text: '{' }], ['PUT', '/api/kit/document', { text: '{', planHash: 'x' }], ['POST', '/api/kit/document/plan', { text: JSON.stringify(await r.read()) }]] as const) {
      expect((await r.app.inject({ method, url, payload })).headers['cache-control'], `${method} ${url}`).toBe('no-store');
    }
  });
});
