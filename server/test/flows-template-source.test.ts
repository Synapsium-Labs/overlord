// Kit wave 25, Task 9 (decision 9; wave 19's carries): a stored package's flow templates reach the Flows doors through a port with a
// failure arm, so a source that cannot be read never reads as "no packages", and the catalogue is built only where a template is
// named or listed. A real `CoordStore` on a fixture coord.db; neutral names only.
import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { gateActorOf } from '../src/accounts/audit.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerFlowsRoutes } from '../src/flows/routes.js';
import { FLOW_TEMPLATES, type PackageTemplateRead } from '../src/flows/templates.js';
import { packageTemplateSourceOf } from '../src/kit/templateSource.js';
import { skeletonFlowDoc, type FlowsListAnswer } from '../../shared/flows.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const PASS: AccountGate = () => ({ pass: true, actor: gateActorOf('Fixture browser', 'abcdef0123456789'), sessionIdHash: 'h' });
const PKG = 'pkg-a@owner-a-repo-a';
const flowText = (title = 'Flow A'): string => JSON.stringify({ ...skeletonFlowDoc(title), template: { version: 1, note: 'n' } });

const rig = async (wrap: (inner: () => PackageTemplateRead) => () => PackageTemplateRead = (f) => f):
  Promise<{ app: FastifyInstance; coord: CoordStore }> => {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-src-'), '.ccrc', 'coord.db')));
  const app = Fastify({ logger: false });
  registerFlowsRoutes(app, { coord, gate: PASS, packageTemplateFiles: wrap(packageTemplateSourceOf(() => coord.db)) });
  await app.ready();
  return { app, coord };
};
const addPackage = (coord: CoordStore, version: string): void => {
  coord.db.prepare("INSERT OR REPLACE INTO kit_packages (name, version, source, kind, parts, origin, addedAt) VALUES (?, ?, 'owner-a-repo-a', 'claude-code-plugin', '{}', 'install', 1)").run(PKG, version);
};
const addTemplate = (coord: CoordStore, version: string, file: string, text: string | Uint8Array): void => {
  coord.db.prepare('INSERT INTO kit_package_templates (name, version, path, text) VALUES (?, ?, ?, ?)').run(PKG, version, file, text);
};

describe('the package template source', () => {
  it('a stored package\'s flows/flow-a.json is listed as <package>:flow-a', async () => {
    const { app, coord } = await rig();
    addPackage(coord, 'v1');
    addTemplate(coord, 'v1', 'flows/flow-a.json', flowText());
    const res = await app.inject({ method: 'GET', url: '/api/flows' });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as FlowsListAnswer;
    expect(body.templates.map((t) => t.id)).toEqual(['ccrc', `${PKG}:flow-a`]);
    expect(body.templates[1]).toMatchObject({ package: { name: PKG, version: 'v1' }, note: 'n' });
    await app.close();
  });

  it('reads only the current version of a package', async () => {
    const { app, coord } = await rig();
    addPackage(coord, 'v1');
    addTemplate(coord, 'v1', 'flows/flow-a.json', flowText('Old'));
    addPackage(coord, 'v2');
    addTemplate(coord, 'v2', 'flows/flow-b.json', flowText('New'));
    const body = (await app.inject({ method: 'GET', url: '/api/flows' })).json() as FlowsListAnswer;
    expect(body.templates.map((t) => t.id)).toEqual(['ccrc', `${PKG}:flow-b`]);
    await app.close();
  });

  it('a row that fails to parse: create with a template refuses template-source-unreadable, 503, not not-found', async () => {
    const { app, coord } = await rig();
    addPackage(coord, 'v1');
    addTemplate(coord, 'v1', 'flows/flow-a.json', new Uint8Array([1, 2, 3]));
    const res = await app.inject({ method: 'POST', url: '/api/flows', payload: { template: `${PKG}:flow-a` } });
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ error: 'template-source-unreadable' });
    expect(REFUSAL_STATUS['template-source-unreadable']).toBe(503);
    await app.close();
  });

  it('the same unreadable source refuses the list and a hide, and a show still works', async () => {
    const { app, coord } = await rig();
    addPackage(coord, 'v1');
    addTemplate(coord, 'v1', 'flows/flow-a.json', new Uint8Array([1]));
    expect((await app.inject({ method: 'GET', url: '/api/flows' })).statusCode).toBe(503);
    const hide = await app.inject({ method: 'PUT', url: '/api/flows/templates/hidden', payload: { template: 'ccrc', hidden: true } });
    expect([hide.statusCode, (hide.json() as { error: string }).error]).toEqual([503, 'template-source-unreadable']);
    const show = await app.inject({ method: 'PUT', url: '/api/flows/templates/hidden', payload: { template: 'ccrc', hidden: false } });
    expect(show.statusCode, show.body).toBe(200);
    await app.close();
  });

  it('a failed query is unreadable too, never an empty list', () => {
    const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-src-'), '.ccrc', 'coord.db')));
    coord.db.exec('DROP TABLE kit_package_templates');
    expect(packageTemplateSourceOf(() => coord.db)()).toMatchObject({ kind: 'unreadable' });
    expect(packageTemplateSourceOf(() => undefined)()).toMatchObject({ kind: 'unreadable' });
  });

  it('create without a template, and with an import, succeed with the port never asked', async () => {
    let asked = 0;
    const { app } = await rig((inner) => () => { asked += 1; return inner(); });
    const bad = await app.inject({ method: 'POST', url: '/api/flows', payload: { title: 'Mine' } });
    expect(bad.statusCode, bad.body).toBe(200);
    const imp = await app.inject({ method: 'POST', url: '/api/flows', payload: { import: skeletonFlowDoc('Imported'), title: 'Imported' } });
    expect(imp.statusCode, imp.body).toBe(200);
    expect(asked).toBe(0);
    await app.inject({ method: 'GET', url: '/api/flows' });
    expect(asked).toBe(1);
    await app.close();
  });

  it('a hide asks the port, a show never does', async () => {
    let asked = 0;
    const { app } = await rig((inner) => () => { asked += 1; return inner(); });
    await app.inject({ method: 'PUT', url: '/api/flows/templates/hidden', payload: { template: 'ccrc', hidden: false } });
    expect(asked).toBe(0);
    await app.inject({ method: 'PUT', url: '/api/flows/templates/hidden', payload: { template: 'ccrc', hidden: true } });
    expect(asked).toBe(1);
    await app.close();
  });

  // S5: a package's text is a third party's, and a flow's own reads answer byte for byte, so the copy is masked as it is stored.
  // The credential is assembled at run time, as secret-mask.test.ts does, so no file holds a whole shape.
  it('a flow copied from a package template holds no raw secret in its detail or version reads', async () => {
    const SECRET = ['sk', 'ant', 'oat01', Array.from({ length: 4 }, (_, i) => createHash('sha256').update(`s5:${i}`).digest('base64url')).join('').slice(0, 95)].join('-');
    const { app, coord } = await rig();
    addPackage(coord, 'v1');
    const doc = FLOW_TEMPLATES[0]!.doc;
    addTemplate(coord, 'v1', 'flows/flow-a.json', JSON.stringify({ ...doc, blocks: doc.blocks.map((b, i) => (i === 0 ? { ...b, prompt: `rotate ${SECRET} now` } : b)) }));
    const res = await app.inject({ method: 'POST', url: '/api/flows', payload: { template: `${PKG}:flow-a` } });
    expect(res.statusCode, res.body).toBe(200);
    const id = (res.json() as { id: number }).id;
    const stored = coord.readFlow(id);
    if (!stored.ok || stored.value === null || !stored.value.draft.ok) throw new Error('the copy did not store');
    expect(coord.publishFlow(id, stored.value.draft.doc, 2)).toMatchObject({ ok: true });
    const detail = await app.inject({ method: 'GET', url: `/api/flows/${id}` });
    const version = await app.inject({ method: 'GET', url: `/api/flows/${id}/versions/1` });
    for (const body of [detail.body, version.body]) {
      expect(body).toContain('rotate ');
      for (let i = 0; i + 8 <= SECRET.length; i++) expect(body.includes(SECRET.slice(i, i + 8)), body.slice(0, 200)).toBe(false);
    }
    await app.close();
  });
});
