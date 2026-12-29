// Kit W26, slice kit-document-read (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md §2): the unpinned cases of the
// document's one reader, `shared/kitDocument.ts#readKitDocument`. The pinned cases are `kit-document-read.test.ts`'s; these hold what
// its review found open: each required key by its own path, wrong types at every level, what a mask does and does not excuse, and
// the size counted in bytes. Pure: no store, no server.
import { describe, expect, it } from 'vitest';
import { SECRET_MASK, SECRET_MASK_TOO_LARGE } from '../../shared/api.js';
import { KIT_DOCUMENT_MAX_BYTES, KIT_DOCUMENT_REFUSALS, readKitDocument } from '../../shared/kitDocument.js';
import { utf8Bytes } from '../../shared/utf8.js';

const REPO = { kind: 'repo', repo: 'owner/ui-kit', path: null, ref: null };
type Doc = Record<string, unknown> & { sources: Record<string, unknown>[]; packages: Record<string, unknown>[]; layers: Record<string, unknown> };
const fresh = (): Doc => ({
  version: 1, storeDigest: 'a'.repeat(64),
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
  packages: [{ name: 'pkg-a@market-a', source: 'market-a', version: '1.0.0' }, { name: 'ui-design@owner-ui-kit', install: { ...REPO } }],
  layers: { role: { worker: ['pkg-a@market-a'] }, project: { 'project-a': [] } },
});
/** The answer to the good document after one change. */
const after = (change: (d: Doc) => void) => { const d = fresh(); change(d); return readKitDocument(JSON.stringify(d)); };
const refusedWith = (path: string, word: string) => ({ ok: false, problems: [{ path, word }] });

describe('readKitDocument: every required key, by its own path (review 6707 F1)', () => {
  it('reads the document each case below breaks once', () => {
    expect(after(() => {})).toEqual({ ok: true, document: fresh() });
  });

  it.each<[string, (d: Doc) => void]>([
    ['version', (d) => { delete d['version']; }], ['storeDigest', (d) => { delete d['storeDigest']; }],
    ['sources', (d) => { delete (d as Record<string, unknown>)['sources']; }], ['packages', (d) => { delete (d as Record<string, unknown>)['packages']; }],
    ['layers', (d) => { delete (d as Record<string, unknown>)['layers']; }],
    ['layers.role', (d) => { delete d.layers['role']; }], ['layers.project', (d) => { delete d.layers['project']; }],
    ['sources.0.name', (d) => { delete d.sources[0]!['name']; }], ['sources.0.kind', (d) => { delete d.sources[0]!['kind']; }],
    ['sources.0.location', (d) => { delete d.sources[0]!['location']; }], ['sources.0.trusted', (d) => { delete d.sources[0]!['trusted']; }],
    ['packages.0.name', (d) => { delete d.packages[0]!['name']; }], ['packages.0.source', (d) => { delete d.packages[0]!['source']; }],
    ['packages.0.version', (d) => { delete d.packages[0]!['version']; }], ['packages.1.name', (d) => { delete d.packages[1]!['name']; }],
  ])('%s absent is missing-field there', (path, change) => {
    expect(after(change)).toEqual(refusedWith(path, 'missing-field'));
  });

  it('names every absent key of a line, not only the first', () => {
    expect(after((d) => { d.packages[0] = { name: 'pkg-a@market-a' }; })).toEqual({
      ok: false, problems: [{ path: 'packages.0.source', word: 'missing-field' }, { path: 'packages.0.version', word: 'missing-field' }],
    });
  });
});

describe('readKitDocument: a value of the wrong type (review 6707 F2)', () => {
  it.each<[string, string, (d: Doc) => void]>([
    ['a source line that is text', 'sources.0', (d) => { (d.sources as unknown[])[0] = 'market-a'; }],
    ['a source line that is null', 'sources.0', (d) => { (d.sources as unknown[])[0] = null; }],
    ['a package line that is a list', 'packages.1', (d) => { (d.packages as unknown[])[1] = []; }],
    ['role layers that are a list', 'layers.role', (d) => { d.layers['role'] = []; }],
    ['project layers that are null', 'layers.project', (d) => { d.layers['project'] = null; }],
    ['a source name that is no text', 'sources.0.name', (d) => { d.sources[0]!['name'] = 7; }],
    ['a source kind that is no text', 'sources.0.kind', (d) => { d.sources[0]!['kind'] = null; }],
    ['a package name that is no text', 'packages.0.name', (d) => { d.packages[0]!['name'] = ['pkg-a@market-a']; }],
    ['a package source that is no text', 'packages.0.source', (d) => { d.packages[0]!['source'] = false; }],
    ['an install line\'s name that is no text', 'packages.1.name', (d) => { d.packages[1]!['name'] = 7; }],
  ])('%s is bad-document there', (_what, path, change) => {
    expect(after(change)).toEqual(refusedWith(path, 'bad-document'));
  });

  it.each<[string, unknown]>([['the text "1"', '1'], ['null', null], ['true', true], ['a list', [1]], ['2', 2], ['1.5', 1.5]])(
    'a version of %s is document-version, whatever its type, and nothing else is judged', (_what, version) => {
      expect(after((d) => { d['version'] = version; d['flows'] = []; })).toEqual(refusedWith('version', 'document-version'));
    });

  it('a line with an install object takes no source and no version', () => {
    expect(after((d) => { d.packages[1]!['source'] = 'owner-ui-kit'; })).toEqual(refusedWith('packages.1.source', 'unknown-field'));
    expect(after((d) => { d.packages[1]!['version'] = '1.0.0'; })).toEqual(refusedWith('packages.1.version', 'unknown-field'));
  });

  it('a project named as a member of every object is a key like any other, its list read', () => {
    const text = JSON.stringify(fresh()).replace('"project-a":[]', '"constructor":[],"__proto__":[7]');
    expect(readKitDocument(text)).toEqual(refusedWith('layers.project.__proto__.0', 'bad-document'));
  });
});

describe('readKitDocument: what a mask excuses, and what it does not', () => {
  it('two lines whose names hold the masker\'s second notice are two names, and a value may hold it (the pinned cases use the first)', () => {
    const masked = `${SECRET_MASK_TOO_LARGE}@market-a`;
    const line = { name: masked, source: 'market-a', version: SECRET_MASK_TOO_LARGE };
    const doc = { ...fresh(), packages: [line, line, { name: 'pkg-c@owner', install: { ...REPO, ref: SECRET_MASK_TOO_LARGE } }] };
    expect(readKitDocument(JSON.stringify(doc))).toEqual({ ok: true, document: doc });
  });

  it.each([SECRET_MASK, SECRET_MASK_TOO_LARGE])('a layer key is never masked by the read, so one holding %s is judged as any key', (notice) => {
    expect(after((d) => { d.layers['role'] = { [`worker${notice}`]: [] }; })).toEqual(refusedWith(`layers.role.worker${notice}`, 'bad-role'));
    expect(after((d) => { d.layers['project'] = { [`team/${notice}`]: [] }; })).toEqual(refusedWith(`layers.project.team/${notice}`, 'bad-project'));
  });

  it.each<[string, Record<string, unknown>]>([
    ['manifest', { kind: 'twg-release', manifest: SECRET_MASK }], ['plugin', { kind: 'marketplace-plugin', repo: 'owner/ui-kit', plugin: SECRET_MASK, ref: null }],
    ['repository', { ...REPO, repo: SECRET_MASK }], ['path', { ...REPO, path: SECRET_MASK }],
  ])('an install object whose %s is masked is accepted, what it hides unjudged (review 6718 M8)', (_what, install) => {
    expect(after((d) => { d.packages[1]!['install'] = install; }).ok).toBe(true);
  });

  it.each<[string, unknown]>([
    ['no object', 'owner/ui-kit'], ['null', null], ['a path that climbs', { ...REPO, path: '../x' }], ['a ref that is an option', { ...REPO, ref: '--upload-pack' }],
    ['a masked ref beside a bad repository', { ...REPO, repo: 'ui-kit', ref: SECRET_MASK }], ['a masked ref beside a key of its own', { ...REPO, ref: SECRET_MASK, commit: 'x' }],
    ['a masked field no install has', { ...REPO, note: SECRET_MASK }],
  ])('a malformed install object is refused: %s (review 6707 F7)', (_what, install) => {
    expect(after((d) => { d.packages[1]!['install'] = install; })).toEqual(refusedWith('packages.1.install', 'bad-source'));
  });
});

describe('readKitDocument: the size (review 6707 F8)', () => {
  it('counts bytes, not characters', () => {
    const doc = fresh();
    const bare = utf8Bytes(JSON.stringify({ ...doc, storeDigest: '' }));
    const digest = (bytes: number): string => 'é'.repeat(Math.floor(bytes / 2)) + 'a'.repeat(bytes % 2);
    const at = JSON.stringify({ ...doc, storeDigest: digest(KIT_DOCUMENT_MAX_BYTES - bare) });
    const over = JSON.stringify({ ...doc, storeDigest: digest(KIT_DOCUMENT_MAX_BYTES - bare + 1) });
    expect([utf8Bytes(at), utf8Bytes(over)]).toEqual([KIT_DOCUMENT_MAX_BYTES, KIT_DOCUMENT_MAX_BYTES + 1]);
    expect(over.length, 'the text is short in characters, or this case proves nothing').toBeLessThan(KIT_DOCUMENT_MAX_BYTES);
    expect(readKitDocument(at).ok).toBe(true);
    expect(readKitDocument(over)).toEqual(refusedWith('', 'too-large'));
  });

  it('the list of words is the type\'s, each once', () => {
    expect([...KIT_DOCUMENT_REFUSALS].sort()).toEqual([
      'bad-document', 'bad-project', 'bad-role', 'bad-source', 'document-version', 'duplicate-name', 'missing-field', 'too-large', 'unknown-field',
    ]);
  });
});
