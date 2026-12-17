// Kit wave 19, Task 3: the reads that put a pinned flow beside the kit (`flowLayerRead.ts`), over a real `CoordStore` on a temp db.
// The flow store's own readers answer; the kit store is a hand-built view (the layer's rules are `kit-flow-layer.test.ts`'s).
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { skeletonFlowDoc, type FlowDoc } from '../../shared/flows.js';
import type { KitPackage, KitSource } from '../../shared/kit.js';
import type { KitStoreSeedView } from '../src/kit/decideKit.js';
import { flowLayerOfProgramme, flowNeedsOf, pinnedFlowLayersOf, sessionFlowView } from '../src/kit/flowLayerRead.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const coordOf = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-kit-flow-read-'), 'coord.db')));
const pkg = (name: string, source: string): KitPackage => ({
  name, version: '1.0.0', source, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] },
});
const STORE: KitStoreSeedView = {
  packages: new Map([pkg('package-a@source-a', 'source-a'), pkg('package-b@source-a', 'source-a')].map((p) => [p.name, p])),
  sources: new Map<string, KitSource>([['source-a', { name: 'source-a', kind: 'github', location: 'org/source-a', trusted: true }]]),
  seededAt: 1,
};
/** A store that was never seeded: no package and no recorded seed. */
const UNSEEDED: KitStoreSeedView = { packages: new Map(), sources: new Map(), seededAt: null };

/** The skeleton flow plus one skill block naming `skill`. */
const docWith = (title: string, skill: string | null): FlowDoc => {
  const doc = skeletonFlowDoc(title);
  if (skill === null) return doc;
  return { ...doc, blocks: [...doc.blocks, { id: 'skill-1', kind: 'skill', title: 'skill-1', role: 'worker', skill, outcomes: ['done'], at: { x: 0, y: 0 } }] };
};
/** A flow published once, made the default so the programmes opened next pin it. */
const publishedDefault = (coord: CoordStore, title: string, skill: string | null): number => {
  const doc = docWith(title, skill);
  const id = coord.createFlow(doc, null, 1);
  expect(coord.publishFlow(id, doc, 2)).toMatchObject({ ok: true });
  expect(coord.setDefaultFlow(id)).toEqual({ ok: true });
  return id;
};
const open = (coord: CoordStore, program: string): number => {
  const r = coord.openRun({ program, title: 'wave 1', project: 'project-a', wave: 1, waveOf: 2, claimedBy: `lane-a-${program}` });
  if (!('id' in r)) throw new Error(`fixture openRun refused: ${JSON.stringify(r)}`);
  return r.id;
};

describe('flowLayerOfProgramme', () => {
  it('a programme pinning a version with skill package-b:x answers a layer row naming package-b@source-a', () => {
    const coord = coordOf();
    const id = publishedDefault(coord, 'Flow A', 'package-b:x');
    open(coord, 'programme-a');
    expect(flowLayerOfProgramme(coord, 'programme-a', STORE)).toEqual({
      kind: 'layer', row: { flowId: id, title: 'Flow A', version: 1, programmes: ['programme-a'], packages: ['package-b@source-a'], needs: [] },
    });
  });

  it('no pin: none', () => {
    const coord = coordOf();
    open(coord, 'programme-a');
    expect(flowLayerOfProgramme(coord, 'programme-a', STORE)).toEqual({ kind: 'none' });
  });

  it('a version row whose doc is not JSON is unreadable, with why', () => {
    const coord = coordOf();
    publishedDefault(coord, 'Flow A', 'package-b:x');
    open(coord, 'programme-a');
    coord.db.prepare("UPDATE flow_versions SET doc = 'not json'").run();
    const r = flowLayerOfProgramme(coord, 'programme-a', STORE);
    expect(r).toMatchObject({ kind: 'unreadable' });
    expect(r.kind === 'unreadable' && r.detail).toContain('not JSON');
  });

  it('a pin whose version row is gone, and a read that throws, are unreadable', () => {
    const coord = coordOf();
    publishedDefault(coord, 'Flow A', null);
    open(coord, 'programme-a');
    coord.db.prepare('DELETE FROM flow_versions').run();
    expect(flowLayerOfProgramme(coord, 'programme-a', STORE)).toMatchObject({ kind: 'unreadable' });
    const throwing = { ...coord, readProgrammeFlowPin: () => { throw new Error('boom'); } } as unknown as CoordStore;
    expect(flowLayerOfProgramme(throwing, 'programme-a', STORE)).toEqual({ kind: 'unreadable', detail: 'boom' });
  });
});

describe('pinnedFlowLayersOf', () => {
  it('leaves out an ended programme and groups two programmes on one version into one row, programmes sorted', () => {
    const coord = coordOf();
    const id = publishedDefault(coord, 'Flow A', 'package-b:x');
    open(coord, 'programme-b');
    open(coord, 'programme-a');
    open(coord, 'programme-c');
    coord.db.prepare("UPDATE programs SET state = 'done' WHERE slug = 'programme-c'").run();
    expect(pinnedFlowLayersOf(coord, STORE)).toEqual([
      { flowId: id, title: 'Flow A', version: 1, programmes: ['programme-a', 'programme-b'], packages: ['package-b@source-a'], needs: [] },
    ]);
  });

  it('a flow only an ended programme pins has no row, and no pins at all is an empty list', () => {
    const coord = coordOf();
    expect(pinnedFlowLayersOf(coord, STORE)).toEqual([]);
    publishedDefault(coord, 'Flow A', null);
    open(coord, 'programme-a');
    coord.db.prepare("UPDATE programs SET state = 'abandoned'").run();
    expect(pinnedFlowLayersOf(coord, STORE)).toEqual([]);
  });

  it('a pinned version that cannot be read makes the whole answer unreadable, never a shorter list', () => {
    const coord = coordOf();
    publishedDefault(coord, 'Flow A', null);
    open(coord, 'programme-a');
    coord.db.prepare("UPDATE flow_versions SET doc = 'not json'").run();
    expect(pinnedFlowLayersOf(coord, STORE)).toMatchObject({ unreadable: expect.stringContaining('not JSON') });
  });

  // Review 6213 F1 (the coordinator's yes, mail 65435): red when the Kit page's rows do not ask `flowLayerSeededOf`.
  it('a store that was never seeded: a pinned flow\'s missing package is not-seeded, never absent', () => {
    const coord = coordOf();
    const id = publishedDefault(coord, 'Flow A', 'package-b:x');
    open(coord, 'programme-a');
    expect(pinnedFlowLayersOf(coord, UNSEEDED)).toEqual([{ flowId: id, title: 'Flow A', version: 1, programmes: ['programme-a'], packages: [],
      needs: [{ package: 'package-b', source: null, why: 'not-seeded', from: 'skill' }] }]);
  });
});

describe('sessionFlowView', () => {
  it('a session with no open run is none', () => {
    expect(sessionFlowView(coordOf(), 'session-a', STORE)).toEqual({ state: 'none' });
  });

  it('a session bound to an open run of a programme that pins a flow reads that layer', () => {
    const coord = coordOf();
    const id = publishedDefault(coord, 'Flow A', 'package-b:x');
    coord.setSession(open(coord, 'programme-a'), 'session-a', 1_000);
    expect(sessionFlowView(coord, 'session-a', STORE)).toEqual({
      state: 'pinned',
      layers: [{ flowId: id, title: 'Flow A', version: 1, programmes: ['programme-a'], packages: ['package-b@source-a'], needs: [] }],
    });
  });

  it('a programme with no pin is none; an unreadable pinned doc is unreadable', () => {
    const coord = coordOf();
    coord.setSession(open(coord, 'programme-a'), 'session-a', 1_000);
    expect(sessionFlowView(coord, 'session-a', STORE)).toEqual({ state: 'none' });
    const other = coordOf();
    publishedDefault(other, 'Flow A', null);
    other.setSession(open(other, 'programme-a'), 'session-a', 1_000);
    other.db.prepare("UPDATE flow_versions SET doc = 'not json'").run();
    expect(sessionFlowView(other, 'session-a', STORE)).toMatchObject({ state: 'unreadable' });
  });

  // Review 6213 F1 (the coordinator's yes, mail 65435): red when a drift row's flow view does not ask `flowLayerSeededOf`.
  it('a store that was never seeded: the session\'s flow layer names its missing package not-seeded, never absent', () => {
    const coord = coordOf();
    const id = publishedDefault(coord, 'Flow A', 'package-b:x');
    coord.setSession(open(coord, 'programme-a'), 'session-a', 1_000);
    expect(sessionFlowView(coord, 'session-a', UNSEEDED)).toEqual({
      state: 'pinned',
      layers: [{ flowId: id, title: 'Flow A', version: 1, programmes: ['programme-a'], packages: [],
        needs: [{ package: 'package-b', source: null, why: 'not-seeded', from: 'skill' }] }],
    });
  });

  it('a failed read of the session\'s runs is unreadable', () => {
    const failing = { bindingsOf: () => ({ worker: () => ({ ok: false, kind: 'run-unreadable', detail: 'torn row' }) }) } as unknown as CoordStore;
    expect(sessionFlowView(failing, 'session-a', STORE)).toEqual({ state: 'unreadable', detail: 'torn row' });
  });
});

describe('flowNeedsOf', () => {
  const never = (): KitStoreSeedView => { throw new Error('the store was read'); };

  it('a doc naming nothing never reads the store', () => {
    expect(flowNeedsOf(docWith('Flow A', null), never)).toEqual({ state: 'read', needs: [] });
    expect(flowNeedsOf(docWith('Flow A', 'brainstorming'), never)).toEqual({ state: 'read', needs: [] });
  });

  it('a doc naming package-a:x with a store that cannot be read is unreadable, and says why (the store\'s own reason)', () => {
    expect(flowNeedsOf(docWith('Flow A', 'package-z:x'), () => ({ unreadable: 'kit store query failed: torn page' }))).toEqual({
      state: 'unreadable', detail: 'kit store query failed: torn page',
    });
  });

  it('a read that throws is unreadable with the throw\'s message', () => {
    expect(flowNeedsOf(docWith('Flow A', 'package-z:x'), () => { throw new Error('boom'); })).toEqual({ state: 'unreadable', detail: 'boom' });
  });

  it('a doc naming a package reads its needs against the store', () => {
    expect(flowNeedsOf(docWith('Flow A', 'package-z:x'), () => STORE)).toEqual({
      state: 'read', needs: [{ package: 'package-z', source: null, why: 'absent', from: 'skill' }],
    });
    expect(flowNeedsOf(docWith('Flow A', 'package-b:x'), () => STORE)).toEqual({ state: 'read', needs: [] });
  });
});
