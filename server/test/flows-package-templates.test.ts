// Kit wave 19, task 5 (D-9839): a package contributes flow templates as `flows/<stem>.json` in its own tree. The one reader
// (`packageTemplatesOf`, L1), the catalogue the doors consult, and the doors over a rig port. Neutral names only
// (`package-a`, `package-b`, `source-a`): this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { gateActorOf } from '../src/accounts/audit.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { decideCreate, decideTemplateHidden } from '../src/flows/doors.js';
import { registerFlowsRoutes } from '../src/flows/routes.js';
import {
  findTemplate, packageTemplatesOf, templateCatalogueOf, FLOW_TEMPLATES, type CatalogueRead, type PackageTemplateFile, type TemplateCatalogue,
} from '../src/flows/templates.js';
import { FLOW_LIMITS, skeletonFlowDoc, validateFlow, type FlowAnswer, type FlowDoc, type FlowsListAnswer } from '../../shared/flows.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const PASS: AccountGate = () => ({ pass: true, actor: gateActorOf('Fixture browser', 'abcdef0123456789'), sessionIdHash: 'h' });

const good = (title = 'Review twice'): FlowDoc => skeletonFlowDoc(title);
const file = (stem: string, text: string, pkg = 'package-a', version = '1.0.0'): PackageTemplateFile =>
  ({ package: pkg, version, path: `flows/${stem}.json`, text });
const fileOf = (stem: string, extra: object | undefined, doc: FlowDoc = good(), pkg = 'package-a', version = '1.0.0'): PackageTemplateFile =>
  file(stem, JSON.stringify(extra === undefined ? doc : { ...doc, template: extra }), pkg, version);

const read = (catalogue: TemplateCatalogue): CatalogueRead => ({ kind: 'read', catalogue });

describe('packageTemplatesOf', () => {
  it('lists a valid file with its template key, id, version and package', () => {
    const c = packageTemplatesOf([fileOf('review-twice', { version: 2, note: 'n' })]);
    expect(c.skipped).toEqual([]);
    expect(c.templates).toHaveLength(1);
    expect(c.templates[0]).toMatchObject({
      id: 'package-a:review-twice', version: 2, note: 'n', title: 'Review twice', package: { name: 'package-a', version: '1.0.0' },
    });
    expect(validateFlow(c.templates[0]!.doc)).toEqual([]);
  });

  it('a file with no template key is version 1 with an empty note', () => {
    const c = packageTemplatesOf([fileOf('review-twice', undefined)]);
    expect(c.templates[0]).toMatchObject({ id: 'package-a:review-twice', version: 1, note: '' });
  });

  it('the template key never reaches the copy a door makes', () => {
    const c = packageTemplatesOf([fileOf('review-twice', { version: 2 })]);
    expect(Object.keys(c.templates[0]!.doc)).not.toContain('template');
  });

  it('skips with a reason, never silently: a stem outside the grammar', () => {
    const c = packageTemplatesOf([file('Bad_Name', JSON.stringify(good()))]);
    expect(c.templates).toEqual([]);
    expect(c.skipped).toHaveLength(1);
    expect(c.skipped[0]!.id).toBe('package-a:Bad_Name');
    expect(c.skipped[0]!.reason).toMatch(/stem/);
  });

  it('skips a stem of 41 characters and an empty stem; keeps one of 40', () => {
    const c = packageTemplatesOf([
      file('a'.repeat(41), JSON.stringify(good())), file('', JSON.stringify(good())), file('a'.repeat(40), JSON.stringify(good())),
    ]);
    expect(c.templates.map((t) => t.id)).toEqual([`package-a:${'a'.repeat(40)}`]);
    expect(c.skipped).toHaveLength(2);
  });

  it('skips a path that is not flows/<stem>.json', () => {
    const c = packageTemplatesOf([
      { package: 'package-a', version: '1.0.0', path: 'flows/sub/x.json', text: JSON.stringify(good()) },
      { package: 'package-a', version: '1.0.0', path: 'other/x.json', text: JSON.stringify(good()) },
      { package: 'package-a', version: '1.0.0', path: 'flows/x.txt', text: JSON.stringify(good()) },
    ]);
    expect(c.templates).toEqual([]);
    expect(c.skipped).toHaveLength(3);
  });

  it('skips a file over the byte cap, one that is not JSON, and one that breaks the shape', () => {
    const big = file('big', ' '.repeat(FLOW_LIMITS.fileBytes + 1));
    const c = packageTemplatesOf([big, file('nope', 'not json'), file('shape', JSON.stringify({ schema: 'x' }))]);
    expect(c.templates).toEqual([]);
    const reasons = new Map(c.skipped.map((s) => [s.id, s.reason]));
    expect(reasons.get('package-a:big')).toMatch(/over/);
    expect(reasons.get('package-a:nope')).toMatch(/not JSON/);
    expect(reasons.get('package-a:shape')).toEqual(expect.any(String));
    expect(c.skipped).toHaveLength(3);
  });

  it('skips a file that breaks a flow rule, naming the rule', () => {
    const doc = good();
    const end = doc.blocks.find((b) => b.step === 'end')!;
    const broken: FlowDoc = { ...doc, blocks: doc.blocks.filter((b) => b !== end), edges: doc.edges.filter((e) => e.from !== end.id && e.to !== end.id) };
    expect(validateFlow(broken).some((p) => p.rule === 3)).toBe(true);
    const c = packageTemplatesOf([fileOf('broken', undefined, broken)]);
    expect(c.templates).toEqual([]);
    expect(c.skipped).toHaveLength(1);
    expect(c.skipped[0]).toMatchObject({ id: 'package-a:broken' });
    expect(c.skipped[0]!.reason).toMatch(/breaks the flow rules \(rules? [\d, ]*3[;,]/);
  });

  it.each([
    ['version 0', { version: 0 }], ['a negative version', { version: -1 }], ['a fractional version', { version: 1.5 }],
    ['a string version', { version: '2' }], ['a long note', { note: 'x'.repeat(201) }], ['a note that is not text', { note: 4 }],
    ['a template that is not an object', 'x'], ['a template that is a list', []],
  ])('skips a file whose template key has %s', (_n, tpl) => {
    const c = packageTemplatesOf([file('t', JSON.stringify({ ...good(), template: tpl }))]);
    expect(c.templates).toEqual([]);
    expect(c.skipped).toHaveLength(1);
    expect(c.skipped[0]!.reason).toMatch(/template/);
  });

  it('keeps a note of exactly 200 characters', () => {
    const c = packageTemplatesOf([fileOf('t', { note: 'x'.repeat(200) })]);
    expect(c.templates).toHaveLength(1);
  });

  it('a second file of the same id is skipped, the first is kept; another package keeps its own', () => {
    const c = packageTemplatesOf([
      fileOf('t', { version: 2 }), fileOf('t', { version: 3 }), fileOf('t', undefined, good('Other'), 'package-b', '2.0.0'),
    ]);
    expect(c.templates.map((t) => `${t.id}@${t.version}`)).toEqual(['package-a:t@2', 'package-b:t@1']);
    expect(c.skipped).toHaveLength(1);
    expect(c.skipped[0]!.id).toBe('package-a:t');
    expect(c.skipped[0]!.reason).toMatch(/twice|same id|already/);
  });

  it('no files: an empty catalogue', () => {
    expect(packageTemplatesOf([])).toEqual({ templates: [], skipped: [] });
  });
});

describe('templateCatalogueOf and findTemplate', () => {
  it('lists ccrc first, then the package templates', () => {
    const c = templateCatalogueOf([fileOf('review-twice', { version: 2 })]);
    expect(c.templates.map((t) => t.id)).toEqual([...FLOW_TEMPLATES.map((t) => t.id), 'package-a:review-twice']);
  });

  it('is exactly the built-in templates with no files', () => {
    expect(templateCatalogueOf([])).toEqual({ templates: [...FLOW_TEMPLATES], skipped: [] });
  });

  it('finds the newest version by default, or an exact one', () => {
    const c = templateCatalogueOf([fileOf('t', { version: 2 })]);
    expect(findTemplate(c, 'ccrc')?.version).toBe(1);
    expect(findTemplate(c, 'package-a:t')?.version).toBe(2);
    expect(findTemplate(c, 'package-a:t', 2)?.id).toBe('package-a:t');
    expect(findTemplate(c, 'package-a:t', 1)).toBeUndefined();
    expect(findTemplate(c, 'package-a:none')).toBeUndefined();
  });

  // Review 6206 A3: red under the old `all.at(-1)` (the last in list order). The catalogue keeps one file per id today
  // (`packageTemplatesOf` skips a second), so this list is built by hand: the rule holds for whatever a catalogue carries.
  it('with no version, picks the highest version, whatever the list order', () => {
    const t = (version: number) => ({ ...FLOW_TEMPLATES[0]!, id: 'package-a:t', version });
    const c = { templates: [t(3), t(1), t(2)], skipped: [] };
    expect(findTemplate(c, 'package-a:t')?.version).toBe(3);
  });

  it('the doors decide over the catalogue they are given', () => {
    const c = templateCatalogueOf([fileOf('t', { version: 2 })]);
    const created = decideCreate({ template: 'package-a:t' }, () => read(c));
    expect(created).toMatchObject({ ok: true, source: { template: 'package-a:t', version: 2 } });
    expect(decideCreate({ template: 'package-a:t' }, () => read(templateCatalogueOf([])))).toMatchObject({ ok: false, refusal: 'not-found' });
    expect(decideTemplateHidden({ template: 'package-a:t', hidden: true }, () => read(c))).toMatchObject({ ok: true });
    expect(decideTemplateHidden({ template: 'package-a:t', hidden: true }, () => read(templateCatalogueOf([])))).toMatchObject({ ok: false, refusal: 'not-found' });
    expect(decideTemplateHidden({ template: 'package-a:t', hidden: false }, () => read(templateCatalogueOf([])))).toMatchObject({ ok: true });
  });
});

describe('the Flows doors over a package-template port', () => {
  const open = async (files?: () => readonly PackageTemplateFile[]): Promise<{ app: FastifyInstance; coord: CoordStore }> => {
    const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-pkg-'), '.ccrc', 'coord.db')));
    const app = Fastify({ logger: false });
    registerFlowsRoutes(app, { coord, gate: PASS, ...(files ? { packageTemplateFiles: () => ({ kind: 'read' as const, files: files() }) } : {}) });
    await app.ready();
    return { app, coord };
  };
  const list = async (app: FastifyInstance) => (await app.inject({ method: 'GET', url: '/api/flows' })).json() as FlowsListAnswer;
  const FILES = (): PackageTemplateFile[] => [fileOf('review-twice', { version: 2, note: 'n' }), file('Bad_Name', '{}')];

  it('lists ccrc first, then the package template, and answers skippedTemplates', async () => {
    const { app } = await open(FILES);
    const body = await list(app);
    expect(body.templates.map((t) => `${t.id}@${t.version}`)).toEqual(['ccrc@1', 'package-a:review-twice@2']);
    expect(body.templates[1]).toMatchObject({ package: { name: 'package-a', version: '1.0.0' }, note: 'n' });
    expect(body.skippedTemplates).toHaveLength(1);
    expect(body.skippedTemplates![0]!.id).toBe('package-a:Bad_Name');
    await app.close();
  });

  it('reads the port at each request, so a package installed later shows without a restart', async () => {
    let files: PackageTemplateFile[] = [];
    const { app } = await open(() => files);
    expect((await list(app)).templates.map((t) => t.id)).toEqual(['ccrc']);
    files = FILES();
    expect((await list(app)).templates.map((t) => t.id)).toEqual(['ccrc', 'package-a:review-twice']);
    await app.close();
  });

  it('copies a package template with its source', async () => {
    const { app, coord } = await open(FILES);
    const res = await app.inject({ method: 'POST', url: '/api/flows', payload: { template: 'package-a:review-twice' } });
    expect(res.statusCode).toBe(200);
    const id = (res.json() as { id: number }).id;
    const flow = (await app.inject({ method: 'GET', url: `/api/flows/${id}` })).json() as FlowAnswer;
    expect(flow.flow.source).toEqual({ template: 'package-a:review-twice', version: 2 });
    expect(coord.readFlow(id)).toMatchObject({ ok: true });
    await app.close();
  });

  it('a skipped template cannot be copied', async () => {
    const { app } = await open(FILES);
    const res = await app.inject({ method: 'POST', url: '/api/flows', payload: { template: 'package-a:Bad_Name' } });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('hides a package template by id; an id no catalogue holds stays not-found; showing any id is allowed', async () => {
    const { app } = await open(FILES);
    const put = (payload: object) => app.inject({ method: 'PUT', url: '/api/flows/templates/hidden', payload });
    const hid = await put({ template: 'package-a:review-twice', hidden: true });
    expect(hid.statusCode).toBe(200);
    expect(hid.json()).toEqual({ ok: true, hiddenTemplates: ['package-a:review-twice'] });
    expect((await list(app)).hiddenTemplates).toEqual(['package-a:review-twice']);
    expect((await put({ template: 'package-b:none', hidden: true })).statusCode).toBe(404);
    expect((await put({ template: 'package-b:none', hidden: false })).statusCode).toBe(200);
    await app.close();
  });

  it('a hidden id the catalogue no longer carries stays listed as hidden, and can be shown', async () => {
    let files: PackageTemplateFile[] = FILES();
    const { app } = await open(() => files);
    const put = (payload: object) => app.inject({ method: 'PUT', url: '/api/flows/templates/hidden', payload });
    await put({ template: 'package-a:review-twice', hidden: true });
    files = [];
    const after = await list(app);
    expect(after.templates.map((t) => t.id)).toEqual(['ccrc']);
    expect(after.hiddenTemplates).toEqual(['package-a:review-twice']);
    expect((await put({ template: 'package-a:review-twice', hidden: false })).json()).toEqual({ ok: true, hiddenTemplates: [] });
    await app.close();
  });

  it('without the port the list is today\'s answer plus skippedTemplates: []', async () => {
    const { app } = await open();
    const body = await list(app);
    expect(body).toEqual({ flows: [], templates: [...FLOW_TEMPLATES], defaultFlowId: null, hiddenTemplates: [], skippedTemplates: [] });
    await app.close();
  });
});
