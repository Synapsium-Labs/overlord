// Kit wave 19, Task 6: the two small ports `kitDispatch.ts` offers the composition root. `kitStoreOrNull` is the one read of the kit
// store a mint makes (a throw or an unreadable store answers null); `flowNeedsPortOf` is the Flows screen's read of a stored draft's
// needs, built from it and `flowNeedsOf` (the rules are `kit-flow-layer-read.test.ts`'s).
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { skeletonFlowDoc, type FlowDoc } from '../../shared/flows.js';
import type { KitPackage } from '../../shared/kit.js';
import { openCoordDb } from '../src/coord/db.js';
import { flowNeedsPortOf, kitStoreOrNull, kitStoreRead } from '../src/kit/kitDispatch.js';
import { applySeed } from '../src/kit/kitStore.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => { vi.restoreAllMocks(); removeTmpFixtures(); });

const dbOf = (): DatabaseSync => openCoordDb(path.join(mkTmp('ccrc-kit-needs-port-'), 'coord.db'));
const PKG: KitPackage = { name: 'package-a@source-a', version: '1.0.0', source: 'source-a', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } };
const seeded = (): DatabaseSync => {
  const db = dbOf();
  applySeed(db, {
    homesRead: 1, homesUnread: [], packages: [PKG], sources: [{ name: 'source-a', kind: 'github', location: 'org-a/source-a', trusted: true }],
    roleLayers: [], majority: [], leftOut: [],
  }, 'actor-seed', 1_000);
  return db;
};
const docNaming = (...skills: string[]): FlowDoc => {
  const doc = skeletonFlowDoc('Flow A');
  return { ...doc, blocks: [...doc.blocks, ...skills.map((skill, i) => ({
    id: `skill-${i}`, kind: 'skill' as const, title: `skill-${i}`, role: 'worker' as const, skill, outcomes: ['done'], at: { x: 0, y: 0 } }))] };
};
const throwingDb = (): DatabaseSync => ({ prepare: () => { throw new Error('boom'); } }) as unknown as DatabaseSync;

describe('kitStoreOrNull', () => {
  it('a readable store answers its layers and its view', () => {
    const got = kitStoreOrNull(seeded());
    expect(got).not.toBeNull();
    expect([...got!.store.packages.keys()]).toEqual(['package-a@source-a']);
    expect(got!.layers).toEqual([]);
  });

  it('no database, and a database whose read throws, answer null', () => {
    expect(kitStoreOrNull(undefined)).toBeNull();
    expect(kitStoreOrNull(throwingDb())).toBeNull();
  });
});

describe('kitStoreRead, the same read with its reason kept', () => {
  it('a readable store is read, with the layers and the view', () => {
    const got = kitStoreRead(seeded());
    expect(got.kind).toBe('read');
    expect(got.kind === 'read' && [...got.value.store.packages.keys()]).toEqual(['package-a@source-a']);
  });

  it('a database that throws is unreadable with the reason; no database is unreadable with its own', () => {
    expect(kitStoreRead(throwingDb())).toEqual({ kind: 'unreadable', detail: 'kit store query failed: boom' });
    expect(kitStoreRead(undefined)).toEqual({ kind: 'unreadable', detail: 'the coordination database is not open' });
  });
});

describe('flowNeedsPortOf', () => {
  it('a doc naming nothing never reads the store', () => {
    const db = vi.fn(() => seeded());
    expect(flowNeedsPortOf(db)(skeletonFlowDoc('Flow A'))).toEqual({ state: 'read', needs: [] });
    expect(db).not.toHaveBeenCalled();
  });

  it('a store holding a trusted package the doc names reads with no needs', () => {
    const db = seeded();
    expect(flowNeedsPortOf(() => db)(docNaming('package-a:x'))).toEqual({ state: 'read', needs: [] });
  });

  it('a package the store lacks is a need, never an unreadable', () => {
    const db = seeded();
    expect(flowNeedsPortOf(() => db)(docNaming('package-z:x'))).toMatchObject({ state: 'read', needs: [{ package: 'package-z', why: 'absent' }] });
  });

  // Review 6213 F1: red when a store that was never seeded is folded into `absent` (its remedy is the seed, not an install).
  it('a store that was never seeded: every package the doc names is not-seeded, never absent', () => {
    const db = dbOf();
    expect(flowNeedsPortOf(() => db)(docNaming('package-a:x'))).toEqual({ state: 'read', needs: [{ package: 'package-a', source: null, why: 'not-seeded', from: 'skill' }] });
  });

  // A seed that found no plugin is still a seed (`seededOf`'s recorded-seed reading), so a missing package there is `absent`.
  it('a store seeded with no package: a package the doc names is absent', () => {
    const db = dbOf();
    expect(applySeed(db, { homesRead: 1, homesUnread: [], packages: [], sources: [], roleLayers: [], majority: [], leftOut: [] }, 'actor-seed', 1_000)).toBe('seeded');
    expect(flowNeedsPortOf(() => db)(docNaming('package-a:x'))).toEqual({ state: 'read', needs: [{ package: 'package-a', source: null, why: 'absent', from: 'skill' }] });
  });

  it('a database that throws is unreadable, with a reason; no database is unreadable too', () => {
    expect(flowNeedsPortOf(() => throwingDb())(docNaming('package-a:x'))).toEqual({ state: 'unreadable', detail: 'kit store query failed: boom' });
    expect(flowNeedsPortOf(() => undefined)(docNaming('package-a:x'))).toEqual({ state: 'unreadable', detail: 'the coordination database is not open' });
  });
});
