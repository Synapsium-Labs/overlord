// Kit W1 Task A1: the L0 vocabulary of context C12 Kit (`shared/kit.ts`). Each derived list is the key list of the map
// the type is checked against, the refusals are the five words of the plan, and the file's one import is a type-only one (L0).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ccdSource } from './ccdWsHelpers.js';
import {
  CENSUS_PARTS, FLOW_NEED_WHYS, KIT_CCRC_PACKAGE, KIT_LAYER_SCOPES, KIT_PACKAGE_KINDS, KIT_REFUSALS, KIT_SOURCE_KINDS, reviveDriftFlowView, reviveFlowDefaultNeedsView, reviveFlowNeed, reviveFlowNeedsView,
} from '../../shared/kit.js';

const SRC = readFileSync(new URL('../../shared/kit.ts', import.meta.url), 'utf8');

describe('shared/kit.ts, the Kit vocabulary', () => {
  it('names one package kind, two layer scopes, the six refusals and the seven census parts', () => {
    expect([...KIT_PACKAGE_KINDS]).toEqual(['claude-code-plugin']);
    expect([...KIT_SOURCE_KINDS]).toEqual(['github', 'git', 'url', 'directory', 'other']);
    expect([...KIT_LAYER_SCOPES]).toEqual(['role', 'project']);
    expect([...KIT_REFUSALS]).toEqual(['unknown-package', 'untrusted-source', 'overlord-hook', 'role-unmeasured', 'store-unreadable', 'flow-unreadable']);
    expect([...FLOW_NEED_WHYS]).toEqual(['absent', 'not-seeded', 'ambiguous', 'untrusted-source', 'other-version']);
    expect([...CENSUS_PARTS]).toEqual(['settings', 'settingsLocal', 'installedPlugins', 'marketplaces', 'skills', 'agents', 'userConfig']);
  });

  it('derives every list from a Record typed against its union, not a hand-kept array', () => {
    for (const [list, map] of [
      ['KIT_PACKAGE_KINDS', 'KIT_PACKAGE_KIND_MAP'], ['KIT_SOURCE_KINDS', 'KIT_SOURCE_KIND_MAP'],
      ['KIT_LAYER_SCOPES', 'KIT_LAYER_SCOPE_MAP'],
      ['KIT_REFUSALS', 'KIT_REFUSAL_MAP'], ['CENSUS_PARTS', 'CENSUS_PART_MAP'], ['FLOW_NEED_WHYS', 'FLOW_NEED_WHY_MAP'],
    ] as const) {
      expect(SRC, list).toMatch(new RegExp(`export const ${list}: readonly \\w+\\[\\] = Object\\.keys\\(${map}\\) as \\w+\\[\\];`));
      expect(SRC, map).toMatch(new RegExp(`const ${map}: Record<\\w+, true> =`));
    }
  });

  it('holds the built-in package every kit has (K12) as the name ccrc', () => {
    expect(KIT_CCRC_PACKAGE).toBe('ccrc');
  });

  it('is L0: its only imports are type-only, the read-failure words and (Kit W2) the role vocabulary', () => {
    expect(SRC).not.toMatch(/^import (?!type )/m);
    expect(SRC.match(/^import .*$/gm)).toEqual(["import type { ReadFailure } from './agent-protocol.js';",
      "import type { FleetRole } from './fleetRoles.js';"]);
    expect(SRC).toContain("export type CensusPartState = 'read' | 'malformed' | ReadFailure;");
  });
});

describe('reviveDriftFlowView, the one reader of a drift row\'s flow field (Kit wave 19)', () => {
  const need = { package: 'package-a', source: 'source-a', why: 'absent', from: 'requires' };
  const layer = { flowId: 3, title: 'Flow A', version: 2, programmes: ['programme-a'], packages: ['package-a'], needs: [need] };

  it('reads each of the three shapes', () => {
    expect(reviveDriftFlowView({ state: 'none' })).toEqual({ state: 'none' });
    expect(reviveDriftFlowView({ state: 'unreadable', detail: 'the version is gone' })).toEqual({ state: 'unreadable', detail: 'the version is gone' });
    expect(reviveDriftFlowView({ state: 'pinned', layers: [layer] })).toEqual({ state: 'pinned', layers: [layer] });
    expect(reviveDriftFlowView({ state: 'pinned', layers: [] })).toEqual({ state: 'pinned', layers: [] });
  });
  it('keeps a need\'s source null and its candidates', () => {
    const n = { package: 'package-a', source: null, why: 'ambiguous', from: 'skill', candidates: ['source-a', 'source-b'] };
    expect(reviveDriftFlowView({ state: 'pinned', layers: [{ ...layer, needs: [n] }] })).toEqual({ state: 'pinned', layers: [{ ...layer, needs: [n] }] });
  });
  it('answers null for anything else, so the field is dropped', () => {
    for (const bad of [
      null, undefined, 'x', 3, [], {}, { state: 'other' }, { state: 'pinned' }, { state: 'pinned', layers: 'x' },
      { state: 'pinned', layers: [{ ...layer, needs: [{ ...need, why: 'nope' }] }] },
      { state: 'pinned', layers: [{ ...layer, needs: [{ ...need, from: 'nope' }] }] },
      { state: 'pinned', layers: [{ ...layer, flowId: '3' }] },
      { state: 'pinned', layers: [{ ...layer, programmes: 'programme-a' }] },
      { state: 'pinned', layers: [{ ...layer, packages: [1] }] },
      { state: 'pinned', layers: [null] },
      { state: 'unreadable' }, { state: 'unreadable', detail: 4 },
    ]) expect(reviveDriftFlowView(bad), JSON.stringify(bad)).toBeNull();
  });
});

describe('reviveFlowNeedsView, the one reader of a flow\'s needs off the wire (Kit wave 19, final review)', () => {
  const need = { package: 'package-a', source: 'source-a', why: 'absent', from: 'requires' };

  it('reads a read view whose list is empty or holds needs, and an unreadable view with its reason', () => {
    expect(reviveFlowNeedsView({ state: 'read', needs: [] })).toEqual({ state: 'read', needs: [] });
    expect(reviveFlowNeedsView({ state: 'read', needs: [need] })).toEqual({ state: 'read', needs: [need] });
    expect(reviveFlowNeedsView({ state: 'unreadable', detail: 'the kit store could not be read' })).toEqual({ state: 'unreadable', detail: 'the kit store could not be read' });
  });
  it('keeps a skill need\'s null source and its candidates', () => {
    const n = { package: 'package-a', source: null, why: 'ambiguous', from: 'skill', candidates: ['package-a@source-a', 'package-a@source-b'] };
    expect(reviveFlowNeedsView({ state: 'read', needs: [n] })).toEqual({ state: 'read', needs: [n] });
  });
  it('an unknown why does not revive, and one bad need drops the whole view (all or nothing)', () => {
    expect(reviveFlowNeed({ ...need, why: 'newer-word' })).toBeNull();
    expect(reviveFlowNeedsView({ state: 'read', needs: [need, { ...need, why: 'newer-word' }] })).toBeNull();
    expect(reviveFlowNeed(need)).toEqual(need);
  });
  it('answers null for anything else', () => {
    for (const bad of [null, undefined, 'x', 3, [], {}, { state: 'read' }, { state: 'read', needs: 'x' }, { state: 'read', needs: [null] },
      { state: 'unreadable' }, { state: 'unreadable', detail: 4 }, { state: 'other', needs: [] }]) expect(reviveFlowNeedsView(bad), JSON.stringify(bad)).toBeNull();
  });
  // Review 6213 F1: a store never seeded is its own word on the wire, never folded into `absent`.
  it('reads a not-seeded need', () => {
    const n = { package: 'superpowers', source: null, why: 'not-seeded', from: 'skill' };
    expect(reviveFlowNeedsView({ state: 'read', needs: [n] })).toEqual({ state: 'read', needs: [n] });
  });
  // `version-unreadable` is the default's own state: a needs view never carries it.
  it('a version-unreadable view is no needs view', () => {
    expect(reviveFlowNeedsView({ state: 'version-unreadable', detail: 'x' })).toBeNull();
  });
});

// Review 6213 F2: the default flow's needs, whose newest version may not be had: the flow's failure, not the kit store's.
describe('reviveFlowDefaultNeedsView, the one reader of FlowAnswer.defaultNeeds off the wire', () => {
  it('reads version-unreadable with its detail, and every needs view as reviveFlowNeedsView does', () => {
    expect(reviveFlowDefaultNeedsView({ state: 'version-unreadable', detail: 'flow 4 has no version 2' })).toEqual({ state: 'version-unreadable', detail: 'flow 4 has no version 2' });
    expect(reviveFlowDefaultNeedsView({ state: 'unreadable', detail: 'disk gone' })).toEqual({ state: 'unreadable', detail: 'disk gone' });
    expect(reviveFlowDefaultNeedsView({ state: 'read', needs: [] })).toEqual({ state: 'read', needs: [] });
  });
  it('answers null for a version-unreadable view with no detail, and for anything a needs view refuses', () => {
    for (const bad of [{ state: 'version-unreadable' }, { state: 'version-unreadable', detail: 4 }, null, { state: 'other' }]) {
      expect(reviveFlowDefaultNeedsView(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('ccd/ccd, the census verb\'s marketplace kinds', () => {
  it('_kit_marketplaces names exactly the source kinds of the vocabulary, less the fallback `other`', () => {
    const src = ccdSource();
    const open = src.indexOf('\n_kit_marketplaces() {');
    expect(open, '_kit_marketplaces was not found in ccd/ccd').toBeGreaterThanOrEqual(0);
    const close = src.indexOf('\n}\n', open);
    expect(close).toBeGreaterThan(open);
    const m = /\(\[([^\]]*)\] \| index\(\$k\)\)/.exec(src.slice(open, close + 3));
    expect(m, 'the kind list was not found in the body').not.toBeNull();
    const kinds = [...m![1]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    expect(kinds).toEqual(KIT_SOURCE_KINDS.filter((k) => k !== 'other'));
  });
});
