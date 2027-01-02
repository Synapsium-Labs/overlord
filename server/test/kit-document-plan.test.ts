// Kit W26, slice kit-document-apply: the planner's unpinned cases (`server/src/kit/kitDocument.ts#planKitDocument`, L1) and the two
// things its reader gained with it (`shared/kitDocument.ts`): a key written twice, and a bounded list of problems. Pure: no store and
// no server. The masked values are the masker's own, never written by hand.
import { describe, expect, it } from 'vitest';
import { hasSecretMaskNotice } from '../../shared/docsTracker.js';
import type { KitLayer, KitPackage, KitSource } from '../../shared/kit.js';
import { KIT_DOCUMENT_MAX_PATH_CHARS, KIT_DOCUMENT_MAX_PROBLEMS, readKitDocument, type KitDocument } from '../../shared/kitDocument.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import type { KitRowStates } from '../src/kit/kitArm.js';
import { composeKitDocument, planKitDocument, type KitDocumentPlanned, type KitDocumentStoreRead } from '../src/kit/kitDocument.js';
import { HOOK, LOOSE, LOOSER, PLAIN, STAGED, pkg } from './kitDocumentRig.js';

const source = (name: string, over: Partial<KitSource> = {}): KitSource => ({ name, kind: 'github', location: `org-a/${name}`, trusted: true, ...over });
/** No Kit launch row is Live, so no layer asks the package store. */
const ROWS_OFF: KitRowStates = { liveRoles: [], unreadableRoles: [] };
/** A value the masker hides, spelled so that no scanner of this file takes it for a credential. */
const secretish = (tail: string): string => ['sk', 'learn', tail].join('-');

interface Store { packages?: readonly KitPackage[]; sources?: readonly KitSource[]; layers?: readonly KitLayer[]; seededAt?: number | null }
function over(s: Store) {
  const view = {
    packages: new Map((s.packages ?? [HOOK, LOOSE, LOOSER, PLAIN]).map((p) => [p.name, p])), sources: new Map((s.sources ?? [source('market-a')]).map((x) => [x.name, x])),
    layers: s.layers ?? [], seededAt: s.seededAt === undefined ? 1 : s.seededAt,
  };
  const stored = composeKitDocument(view);
  const shown = SHAPE_ONLY_MASKER.maskDeep({ ok: true, document: stored }).document;
  /** The plan of the shown document after one change. */
  const plan = (change: (d: { sources: Record<string, unknown>[]; packages: Record<string, unknown>[]; layers: { role: Record<string, string[]>; project: Record<string, string[]> } }) => void = () => undefined, store: KitDocumentStoreRead | null = null): KitDocumentPlanned => {
    const d = structuredClone(shown);
    change(d as never);
    const read = readKitDocument(JSON.stringify(d));
    if (!read.ok) throw new Error(JSON.stringify(read.problems));
    return planKitDocument({ document: read.document, view, stored, shown, rows: ROWS_OFF, store });
  };
  return { stored, shown, plan };
}
const lines = (p: KitDocumentPlanned): unknown[] => p.plan.lines.map((l) => [l.group, l.path, l.names, l.word]);

describe('a layer the document leaves as it is stored', () => {
  it('names every package one rule would refuse today, in its names and its text (N1)', () => {
    const s = over({ layers: [{ scope: 'role', key: 'reviewer', packages: [LOOSER.name, PLAIN.name, LOOSE.name] }] });
    const p = s.plan();
    expect(lines(p)).toEqual([['kept', 'layers.role.reviewer', [LOOSE.name, LOOSER.name], 'version-not-concrete']]);
    for (const n of [LOOSE.name, LOOSER.name]) expect(p.plan.lines[0]!.text).toContain(n);
    expect(p.plan.lines[0]!.text).not.toContain(PLAIN.name);
    expect([p.writes, p.plan.stepUp]).toEqual([{ trust: [], layers: [] }, false]);
  });
});

describe('an empty list (the coordinator\'s ruling, both directions)', () => {
  it('under a layer key the store lacks it is no change: no line, no step-up, no write', () => {
    const p = over({}).plan((d) => { d.layers.project['project-a'] = []; d.layers.role['reviewer'] = []; });
    expect([p.plan.lines, p.plan.stepUp, p.writes.layers]).toEqual([[], false, []]);
  });

  it('leaving out a stored layer whose list is empty is no change either, and one that holds a package is emptied', () => {
    const s = over({ layers: [{ scope: 'project', key: 'project-a', packages: [] }, { scope: 'project', key: 'project-b', packages: [PLAIN.name] }] });
    const p = s.plan((d) => { d.layers.project = {}; });
    expect(lines(p)).toEqual([['removed', 'layers.project.project-b', [PLAIN.name], null]]);
    expect(p.plan.lines[0]!.text).toMatch(/emptied \(had 1 package: /);
    expect([p.writes.layers, p.plan.stepUp]).toEqual([[{ scope: 'project', key: 'project-b', packages: [] }], false]);
  });

  it('before the seed an empty role layer the store lacks is still no change, never seed-first', () => {
    expect(over({ packages: [], sources: [], seededAt: null }).plan((d) => { d.layers.role['worker'] = []; }).plan.lines).toEqual([]);
  });
});

describe('what a changed layer says', () => {
  it('a hook line of a project layer names its event, its package and its project (N3), and an unmeasured package may carry one', () => {
    const unmeasured = pkg('dark-tool@market-a', { parts: 'unmeasured' });
    const p = over({ packages: [HOOK, unmeasured] }).plan((d) => { d.layers.project['project-a'] = [HOOK.name, unmeasured.name]; });
    const hooks = p.plan.lines.filter((l) => l.group === 'hook');
    expect(hooks.map((l) => [l.path, l.names])).toEqual([['layers.project.project-a', [unmeasured.name]], ['layers.project.project-a', [HOOK.name]]]);
    for (const part of [HOOK.name, 'Stop', 'project-a']) expect(hooks[1]!.text).toContain(part);
    for (const part of [unmeasured.name, 'may carry a hook', 'project-a']) expect(hooks[0]!.text).toContain(part);
  });

  it.each<[string, Store, Parameters<ReturnType<typeof over>['plan']>[0], boolean]>([
    ['a swap of equal length', { layers: [{ scope: 'role', key: 'worker', packages: [PLAIN.name] }] }, (d) => { d.layers.role['worker'] = [HOOK.name]; }, true],
    ['a name in a new project layer', {}, (d) => { d.layers.project['project-a'] = [PLAIN.name]; }, true],
    ['the third change widening alone', { layers: [{ scope: 'project', key: 'project-a', packages: [PLAIN.name] }, { scope: 'role', key: 'reviewer', packages: [PLAIN.name] }, { scope: 'role', key: 'worker', packages: [] }] },
      (d) => { d.layers.project['project-a'] = []; d.layers.role['reviewer'] = []; d.layers.role['worker'] = [PLAIN.name]; }, true],
    ['a source newly trusted', { sources: [source('market-a', { trusted: false })] }, (d) => { d.sources[0]!['trusted'] = true; }, true],
    ['a name taken away and a source distrusted', { layers: [{ scope: 'role', key: 'worker', packages: [PLAIN.name] }] }, (d) => { d.layers.role['worker'] = []; d.sources[0]!['trusted'] = false; }, false],
  ])('%s: whether it asks the step-up', (_what, store, change, stepUp) => {
    const p = over(store).plan(change);
    expect(p.plan.lines.filter((l) => l.group === 'refused')).toEqual([]);
    expect(p.plan.stepUp).toBe(stepUp);
  });

  it('two documents that do the same have one hash, and another store, line or step-up another', () => {
    const s = over({ layers: [{ scope: 'role', key: 'worker', packages: [PLAIN.name] }] });
    const empty = s.plan((d) => { d.layers.role['worker'] = []; }).plan.planHash;
    expect(s.plan((d) => { delete d.layers.role['worker']; }).plan.planHash).toBe(empty);
    const others = [s.plan().plan.planHash, s.plan((d) => { d.layers.role['worker'] = [HOOK.name]; }).plan.planHash,
      over({ layers: [{ scope: 'role', key: 'worker', packages: [PLAIN.name] }, { scope: 'role', key: 'reviewer', packages: [] }] }).plan((d) => { d.layers.role['worker'] = []; }).plan.planHash];
    expect(new Set([empty, ...others]).size).toBe(4);
  });

  it('two previews of one store that differ only in the package a line is about, or only in a line\'s text, have two hashes', () => {
    const other = pkg('other-tool@market-a');
    const s = over({ packages: [PLAIN, other] });
    const [one, two] = [PLAIN, other].map((p) => s.plan((d) => { d.layers.role['worker'] = [p.name]; }));
    const shape = (p: KitDocumentPlanned) => [p.plan.stepUp, p.plan.lines.map((l) => [l.group, l.path, l.word])];
    expect([shape(one!), lines(one!)]).toEqual([shape(two!), [['added', 'layers.role.worker', [PLAIN.name], null]]]);
    expect(two!.plan.planHash).not.toBe(one!.plan.planHash);

    // A package's hooks are in no document, so the store's digest does not hold them: only the hook line's text tells the two apart.
    const hooked = (event: string) => over({ packages: [pkg(HOOK.name, { parts: { skills: [], agents: [], mcpServers: [], hookEvents: [event] } })] });
    const [stop, start] = [hooked('Stop'), hooked('SessionStart')];
    const [a, b] = [stop, start].map((x) => x.plan((d) => { d.layers.role['worker'] = [HOOK.name]; }));
    expect([start.stored.storeDigest, shape(b!), lines(b!)]).toEqual([stop.stored.storeDigest, shape(a!), lines(a!)]);
    expect(b!.plan.planHash).not.toBe(a!.plan.planHash);
  });
});

describe('an install line', () => {
  const install = { kind: 'repo', repo: 'owner/ui-kit', path: null, ref: null };
  it('is refused install-unavailable and writes nothing, whatever else the document changes', () => {
    const p = over({}).plan((d) => { d.packages.push({ name: 'ui-design@owner-ui-kit', install }); d.sources[0]!['trusted'] = false; });
    expect(lines(p)).toEqual([['distrusted', 'sources.0', ['market-a'], null], ['refused', 'packages.4', ['ui-design@owner-ui-kit'], 'install-unavailable']]);
    expect(p.writes).toEqual({ trust: [], layers: [] });
  });

  it('in place of a stored package\'s line leaves no package-missing beside it', () => {
    const p = over({ packages: [PLAIN] }).plan((d) => { d.packages[0] = { name: PLAIN.name, install }; });
    expect(lines(p)).toEqual([['refused', 'packages.0', [PLAIN.name], 'install-unavailable']]);
  });
});

describe('a line the mask touched', () => {
  const hidden = pkg(`${secretish('helpers')}@market-a`);
  const s = over({
    packages: [hidden, PLAIN], sources: [source('data-tools', { location: `acme/${secretish('marketplace')}` }), source('market-a')],
    layers: [{ scope: 'role', key: 'worker', packages: [hidden.name] }],
  });
  const at = s.shown.packages.findIndex((p) => hasSecretMaskNotice(p.name));
  const refused = (path: string, name: string, word: string) => ['refused', path, [name], word];

  it('reads as its stored row, and is masked indeed', () => {
    expect([at >= 0, hasSecretMaskNotice(s.shown.sources[0]!.location), hasSecretMaskNotice(JSON.stringify(s.stored))]).toEqual([true, true, false]);
    expect(s.plan().plan.lines).toEqual([]);
  });

  it('a masked value spelled in full is the stored one: no line, and nothing to write', () => {
    const p = s.plan((d) => {
      d.sources[0]!['location'] = s.stored.sources[0]!.location;
      d.packages[at]!['name'] = hidden.name;
      d.layers.role['worker'] = [hidden.name];
    });
    expect([p.plan.lines, p.writes]).toEqual([[], { trust: [], layers: [] }]);
  });

  it('a changed kind beside a masked location is source-differs, and a changed source on a masked package package-differs (N2)', () => {
    const name = s.shown.packages[at]!.name;
    expect(lines(s.plan((d) => { d.sources[0]!['kind'] = 'directory'; }))).toEqual([refused('sources.0', 'data-tools', 'source-differs')]);
    expect(lines(s.plan((d) => { d.packages[at]!['source'] = 'data-tools'; }))).toEqual([refused(`packages.${at}`, name, 'package-differs')]);
  });

  it('a value that holds a mask the read did not show there is another value, never the stored one', () => {
    const given = s.shown.sources[0]!.location.replace('acme', 'other');
    expect([hasSecretMaskNotice(given), given === s.shown.sources[0]!.location]).toEqual([true, false]);
    expect(lines(s.plan((d) => { d.sources[0]!['location'] = given; }))).toEqual([refused('sources.0', 'data-tools', 'source-differs')]);
  });

  it('one masked line written twice: the first stands for its row and the second is refused, its text saying to spell it in full', () => {
    const p = s.plan((d) => { d.packages.push({ ...d.packages[at]! }); });
    expect(lines(p)).toEqual([refused('packages.2', s.shown.packages[at]!.name, 'package-differs')]);
    expect(p.plan.lines[0]!.text).toContain('spell it in full');
  });

  it('a masked source whose name is hidden too, written twice, is refused the same way', () => {
    const t = over({ packages: [], sources: [source(secretish('marketplace'))] });
    const p = t.plan((d) => { d.sources.push({ ...d.sources[0]! }); });
    expect(lines(p)).toEqual([refused('sources.1', t.shown.sources[0]!.name, 'source-differs')]);
  });
});

describe('the package store', () => {
  it('is asked for only when a changed layer needs it, and a plan made without it refuses that layer', () => {
    const view = { packages: new Map([[PLAIN.name, PLAIN]]), sources: new Map([['market-a', source('market-a')]]), layers: [], seededAt: 1 };
    const stored = composeKitDocument(view);
    const ask = (packages: readonly string[], store: KitDocumentStoreRead | null, rows: KitRowStates = { liveRoles: ['worker'], unreadableRoles: [] }): KitDocumentPlanned =>
      planKitDocument({ document: { ...stored, layers: { role: { worker: packages }, project: {} } } as KitDocument, view, stored, shown: stored, rows, store });
    const without = ask([PLAIN.name], null);
    expect([without.asksStore, lines(without), without.writes.layers]).toEqual([true, [['refused', 'layers.role.worker', [PLAIN.name], 'store-unmeasured']], []]);
    const withIt = ask([PLAIN.name], { kind: 'read', hold: STAGED });
    expect([withIt.asksStore, withIt.plan.lines.map((l) => l.group)]).toEqual([false, ['added']]);
    expect(ask(['absent-tool@market-a'], null).asksStore, 'never for a layer a rule already refuses').toBe(false);
    expect(ask([PLAIN.name], null, ROWS_OFF).asksStore, 'never while no launch row composes the layer').toBe(false);
    // A refusal by the store is said of the document's layer, with the layer door's word, and speaks of no launch row.
    const said = (store: KitDocumentStoreRead): string => ask([PLAIN.name], store).plan.lines[0]!.text;
    expect(said({ kind: 'read', hold: { state: 'read', packages: [] } }))
      .toBe(`worker role, ${PLAIN.name}: kit-store. The fleet box's kit package store does not hold what this layer adds: ${PLAIN.name} (version 1.0.0 is not staged).`);
    expect(said({ kind: 'read', hold: { state: 'absent' } }))
      .toBe(`worker role, ${PLAIN.name}: kit-store. The fleet box has no kit package store, so it does not hold what this layer adds: ${PLAIN.name} (version 1.0.0 is not staged).`);
    expect(said({ kind: 'unread', verdict: { kind: 'store-unmeasured', detail: 'the fleet box said nothing' } }))
      .toBe(`worker role, ${PLAIN.name}: store-unmeasured. The fleet box said nothing.`);
  });
});

describe('the reader: a key written twice', () => {
  const doc = '{"version":1,"storeDigest":"' + 'a'.repeat(64) + '","sources":[],"packages":[],"layers":{"role":{"worker":["x"],"worker":[]},"project":{}}}';
  it.each<[string, string, string]>([
    ['a layer', doc, 'layers.role.worker'],
    ['a section', doc.replace('"packages":[]', '"packages":[],"packages":[]').replace('"worker":["x"],', ''), 'packages'],
    ['the same key spelled with an escape', doc.replace('"worker":[]', '"w\\u006frker":[]'), 'layers.role.worker'],
    ['a key after a string that ends in an escaped backslash and quote', doc.replace('["x"]', '["x\\\\\\""]'), 'layers.role.worker'],
    ['a key of a line in a list', doc.replace('"sources":[]', '"sources":[{"name":"a"},{"name":"b","name":"c"}]').replace('"worker":["x"],', ''), 'sources.1.name'],
  ])('%s is refused alone, at that key', (_what, text, at) => {
    expect(readKitDocument(text)).toEqual({ ok: false, problems: [{ path: at, word: 'bad-document' }] });
  });

  it('a name that is a key elsewhere, a value and a string holding the signs of JSON is no repeat', () => {
    const text = doc.replace('"worker":["x"],"worker":[]', '"worker":["worker","a{b","c\\"d,e"],"reviewer":["worker"]').replace('"project":{}', '"project":{"worker":[]}');
    expect(readKitDocument(text).ok).toBe(true);
  });
});

describe('the reader: a bounded answer', () => {
  const empties = (n: number): string => JSON.stringify({ version: 1, storeDigest: 'a'.repeat(64), sources: [], packages: Array.from({ length: n }, () => ({})), layers: { role: {}, project: {} } });
  it('names the first problems and counts the rest, and counts none when it named them all', () => {
    const many = readKitDocument(empties(50_000));
    if (many.ok) throw new Error('read');
    expect(many.problems.length).toBe(KIT_DOCUMENT_MAX_PROBLEMS);
    const perLine = readKitDocument(empties(1));
    if (perLine.ok) throw new Error('read');
    expect(perLine.total).toBeUndefined();
    expect(many.total).toBe(50_000 * perLine.problems.length);
  });

  it('cuts a path that holds a long key of the text', () => {
    const read = readKitDocument(JSON.stringify({ ['k'.repeat(5_000)]: 1 }));
    if (read.ok) throw new Error('read');
    expect(read.problems.every((p) => p.path.length <= KIT_DOCUMENT_MAX_PATH_CHARS + 1)).toBe(true);
    expect(read.problems.some((p) => p.path.endsWith('…'))).toBe(true);
  });
});
