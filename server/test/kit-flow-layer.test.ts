import { describe, expect, it } from 'vitest';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { flowPackageNamesOf, type FlowBlock, type FlowDoc, type FlowRequirement } from '../../shared/flows.js';
import { GATEWAY_SERVICE_PACKAGES } from '../../shared/gateway.js';
import type { FlowNeed, KitPackage, KitSource } from '../../shared/kit.js';
import { decideKit, storeGapsOf, type KitStoreSeedView } from '../src/kit/decideKit.js';
import { flowLayerOf } from '../src/kit/flowLayer.js';
import { flowNeedsOf } from '../src/kit/flowLayerRead.js';
import { FLOW_TEMPLATES } from '../src/flows/templates.js';

const pkg = (name: string, source: string, version = '1.0.0'): KitPackage => ({
  name, version, source, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] },
});
const source = (name: string, trusted: boolean): KitSource => ({ name, kind: 'github', location: `org/${name}`, trusted });
const STORE: KitStoreSeedView = {
  packages: new Map([
    pkg('package-a@source-a', 'source-a'), pkg('package-a@source-b', 'source-b'),
    pkg('package-b@source-a', 'source-a'), pkg('package-c@source-c', 'source-c'),
  ].map((p) => [p.name, p])),
  sources: new Map([source('source-a', true), source('source-b', true), source('source-c', false)].map((s) => [s.name, s])),
  seededAt: 1,
};

const skillBlock = (id: string, skill: string): FlowBlock => ({ id, kind: 'skill', title: id, role: 'worker', skill, outcomes: ['done'], at: { x: 0, y: 0 } });
const docOf = (skills: string[], requires?: FlowRequirement[]): FlowDoc => ({
  schema: 1, title: 'flow-a', start: 's0', edges: [],
  blocks: skills.map((s, i) => skillBlock(`s${i}`, s)), ...(requires !== undefined ? { requires } : {}),
});
const need = (n: FlowNeed): FlowNeed => n;

describe('storeGapsOf', () => {
  it('names the unknown and the untrusted, each sorted and unique', () => {
    expect(storeGapsOf(['package-z@source-a', 'package-c@source-c', 'package-b@source-a', 'package-y@source-a', 'package-z@source-a'], STORE))
      .toEqual({ unknown: ['package-y@source-a', 'package-z@source-a'], untrusted: ['package-c@source-c'] });
  });
});

describe('flowPackageNamesOf', () => {
  it('reads the requires list and the plugin part of each skill block, unique and sorted, leaving ccrc and bare skills out', () => {
    const requires = [{ package: 'package-a', source: 'source-b' }];
    expect(flowPackageNamesOf(docOf(['package-b:x', 'package-a:y', 'package-b:z', 'ccrc:ccrc-worker', 'brainstorming'], requires)))
      .toEqual({ requires, plugins: ['package-a', 'package-b'] });
    expect(flowPackageNamesOf(docOf([]))).toEqual({ requires: [], plugins: [] });
  });
});

describe('flowLayerOf', () => {
  it('a skill whose plugin one trusted package holds brings that package, with no need', () => {
    expect(flowLayerOf(docOf(['package-b:x']), STORE)).toEqual({ packages: ['package-b@source-a'], needs: [] });
  });

  it('a skill whose plugin two sources hold is ambiguous, and a requires entry settles it', () => {
    expect(flowLayerOf(docOf(['package-a:x']), STORE)).toEqual({
      packages: [],
      needs: [need({ package: 'package-a', source: null, why: 'ambiguous', from: 'skill', candidates: ['package-a@source-a', 'package-a@source-b'] })],
    });
    expect(flowLayerOf(docOf(['package-a:x'], [{ package: 'package-a', source: 'source-b' }]), STORE))
      .toEqual({ packages: ['package-a@source-b'], needs: [] });
  });

  it('a package the store lacks is absent, from a skill or from requires', () => {
    expect(flowLayerOf(docOf(['package-z:x']), STORE)).toEqual({
      packages: [], needs: [need({ package: 'package-z', source: null, why: 'absent', from: 'skill' })],
    });
    expect(flowLayerOf(docOf([], [{ package: 'package-z', source: 'source-a' }]), STORE)).toEqual({
      packages: [], needs: [need({ package: 'package-z', source: 'source-a', why: 'absent', from: 'requires' })],
    });
    // The named source holds no such package although another source does.
    expect(flowLayerOf(docOf([], [{ package: 'package-b', source: 'source-b' }]), STORE).needs)
      .toEqual([need({ package: 'package-b', source: 'source-b', why: 'absent', from: 'requires' })]);
  });

  it('an untrusted source is a need, named by a requires entry or held alone by a skill plugin', () => {
    expect(flowLayerOf(docOf([], [{ package: 'package-c', source: 'source-c' }]), STORE)).toEqual({
      packages: [], needs: [need({ package: 'package-c', source: 'source-c', why: 'untrusted-source', from: 'requires' })],
    });
    expect(flowLayerOf(docOf(['package-c:x']), STORE)).toEqual({
      packages: [], needs: [need({ package: 'package-c', source: 'source-c', why: 'untrusted-source', from: 'skill' })],
    });
  });

  it('a requires version the store does not hold is other-version; the held version is met', () => {
    expect(flowLayerOf(docOf([], [{ package: 'package-b', source: 'source-a', version: '2.0.0' }]), STORE)).toEqual({
      packages: [], needs: [need({ package: 'package-b', source: 'source-a', why: 'other-version', from: 'requires' })],
    });
    expect(flowLayerOf(docOf([], [{ package: 'package-b', source: 'source-a', version: '1.0.0' }]), STORE))
      .toEqual({ packages: ['package-b@source-a'], needs: [] });
  });

  it('ccrc, a bare skill and a gateway service package add nothing and need nothing', () => {
    const service = GATEWAY_SERVICE_PACKAGES[0]!;
    expect(flowLayerOf(docOf(['ccrc:ccrc-worker', 'brainstorming', `${service}:x`], [{ package: service, source: 'source-a' }]), STORE))
      .toEqual({ packages: [], needs: [] });
  });

  it('a requires entry settles its plugin alone: a skill of that plugin adds no second need', () => {
    const layer = flowLayerOf(docOf(['package-z:x'], [{ package: 'package-z', source: 'source-a' }]), STORE);
    expect(layer.needs).toHaveLength(1);
    expect(layer.needs[0]).toMatchObject({ from: 'requires', why: 'absent' });
  });

  it('packages are sorted and unique, and needs are sorted by package', () => {
    const layer = flowLayerOf(
      docOf(['package-z:x', 'package-b:x', 'package-b:y'], [{ package: 'package-a', source: 'source-b' }, { package: 'package-c', source: 'source-c' }]), STORE,
    );
    expect(layer.packages).toEqual(['package-a@source-b', 'package-b@source-a']);
    expect(layer.needs.map((n) => n.package)).toEqual(['package-c', 'package-z']);
  });

  it('decideKit composes the entries of a met layer', () => {
    const layer = flowLayerOf(docOf(['package-b:x'], [{ package: 'package-a', source: 'source-b' }]), STORE);
    const d = decideKit({ role: 'worker', profile: FLEET_ROLES.worker.launchProfile, roleLayer: null, projectLayer: null, flowPackages: layer.packages, store: STORE });
    expect(d.kind).toBe('kit');
    if (d.kind === 'kit') expect(d.kit.entries.map((e) => e.name)).toEqual(['ccrc', 'package-a@source-b', 'package-b@source-a']);
  });

  describe('an unmet name never reaches decideKit', () => {
    const unmet: Array<[string, FlowDoc]> = [
      ['absent', docOf(['package-z:x'])],
      ['ambiguous', docOf(['package-a:x'])],
      ['untrusted-source', docOf([], [{ package: 'package-c', source: 'source-c' }])],
      ['other-version', docOf([], [{ package: 'package-a', source: 'source-a', version: '2.0.0' }])],
    ];
    for (const [why, doc] of unmet) {
      it(`${why}: the layer holds no name of that package, and a role layer's kit still composes`, () => {
        const layer = flowLayerOf(doc, STORE);
        expect(layer.needs.map((n) => n.why)).toEqual([why]);
        const named = layer.needs[0]!.package;
        expect(layer.packages.filter((n) => n.startsWith(`${named}@`))).toEqual([]);
        const d = decideKit({
          role: 'worker', profile: FLEET_ROLES.worker.launchProfile, projectLayer: null, store: STORE,
          roleLayer: { scope: 'role', key: 'worker', packages: ['package-b@source-a'] }, flowPackages: layer.packages,
        });
        expect(d.kind).toBe('kit');
        if (d.kind === 'kit') expect(d.kit.entries.map((e) => e.name)).toContain('package-b@source-a');
      });
    }
  });
});

// Review Focus 1 (plan), pinned at review 6206 A2: the template ccrc ships names its skills by plugin, so the flow layer
// reads one package from its three skill blocks and nothing from its other blocks.
describe('the shipped ccrc@1 template through the flow layer', () => {
  const ccrc1 = FLOW_TEMPLATES.find((t) => t.id === 'ccrc' && t.version === 1)!.doc;
  const withSuperpowers: KitStoreSeedView = {
    packages: new Map([pkg('superpowers@source-a', 'source-a')].map((p) => [p.name, p])),
    sources: new Map([source('source-a', true)].map((s) => [s.name, s])),
    seededAt: 1,
  };

  it('names one package, from its three superpowers skill blocks, and requires nothing', () => {
    expect(ccrc1.blocks.filter((b) => b.kind === 'skill').map((b) => b.skill)).toEqual([
      'superpowers:brainstorming', 'superpowers:writing-plans', 'superpowers:subagent-driven-development']);
    expect(flowPackageNamesOf(ccrc1)).toEqual({ requires: [], plugins: ['superpowers'] });
  });

  it('met: a trusted package holding the plugin joins the layer, and no need is named', () => {
    expect(flowLayerOf(ccrc1, withSuperpowers)).toEqual({ packages: ['superpowers@source-a'], needs: [] });
    expect(flowNeedsOf(ccrc1, () => withSuperpowers)).toEqual({ state: 'read', needs: [] });
  });

  it('absent: a store without the plugin adds nothing and names one need, from the skills', () => {
    const absent = need({ package: 'superpowers', source: null, why: 'absent', from: 'skill' });
    expect(flowLayerOf(ccrc1, STORE)).toEqual({ packages: [], needs: [absent] });
    expect(flowNeedsOf(ccrc1, () => STORE)).toEqual({ state: 'read', needs: [absent] });
  });

  // Review 6213 F1: a fresh box's store was never seeded, so the template's need is the seed, never a package missing for good.
  // Red when the needs read does not ask `seededOf`.
  it('not seeded: on a store that was never seeded, the one need is not-seeded', () => {
    const fresh: KitStoreSeedView = { packages: new Map(), sources: new Map(), seededAt: null };
    expect(flowNeedsOf(ccrc1, () => fresh)).toEqual({ state: 'read', needs: [need({ package: 'superpowers', source: null, why: 'not-seeded', from: 'skill' })] });
  });
});
