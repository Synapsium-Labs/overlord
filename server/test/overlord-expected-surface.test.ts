// `overlordExpectedSurface` (Overlord own lists W3, the reader switch, step 2): the Overlord's expected surface with its own lists read
// from the store for the Overlord's launch digest and the current recipe version, failing closed (`{}`: every build `unmeasured`).
// The wave's spec-9 cases at the end run the helper's surface through `sandboxVerdict` over a fixture report. Fixture coord.db files
// only, in a temporary home, never the live one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { launchDigestOf } from '../src/continuity/launchProfile.js';
import { overlordExpectedSurface } from '../src/continuity/overlordExpectedSurface.js';
import { sandboxVerdict } from '../src/continuity/sandboxCheck.js';
import { OWN_LISTS_CHECKS, ownListsRecipeVersion } from '../../shared/ownListsResult.js';
import type { OwnListsToStore } from '../../shared/ownListsLane.js';
import type { ClaudeCodeOwnLists } from '../../shared/overlord-sandbox.js';
import { heldReport } from './sim/sandboxSets.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';

const DIGEST = launchDigestOf('overlord');
const OTHER_DIGEST = 'b'.repeat(64);
const BUILD = '2.1.320';
const CLEAN = OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null }));
const WS = { kind: 'measured', project: 'overlord' } as const;

const opened: CoordStore[] = [];
removeTmpFixturesEachTest();
afterEach(() => { for (const o of opened.splice(0)) { try { o.db.close(); } catch { /* already closed */ } } });
function store(): CoordStore {
  const home = mkTmp('ccrc-overlord-expected-surface-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  opened.push(c);
  return c;
}
const listed = (digest: string, o: Partial<OwnListsToStore> = {}): OwnListsToStore => ({
  build: BUILD, digest, role: 'overlord', version: ownListsRecipeVersion, word: 'listed', skills: ['dataviz'], agents: ['Explore'], builtInTypes: ['Explore'],
  evidence: CLEAN, ...o,
});

describe('overlordExpectedSurface', () => {
  it('an empty table gives the overlord\'s surface with no own lists', () => {
    const e = overlordExpectedSurface(store())!;
    expect(e.role).toBe('overlord');
    expect(e.digest).toBe(DIGEST);
    expect(e.ownLists).toEqual({});
  });
  it('a current listed row of the overlord\'s digest names its build with its lists', () => {
    const c = store();
    c.recordOwnLists(listed(DIGEST), 10);
    expect(overlordExpectedSurface(c)!.ownLists).toEqual({ [BUILD]: { agents: ['Explore'], skills: ['dataviz'] } });
  });
  it('the override is used as it is and the store is not read', () => {
    const override: ClaudeCodeOwnLists = { '9.9.9': { agents: ['x'], skills: ['y'] } };
    const c = store();
    c.recordOwnLists(listed(DIGEST), 10);
    expect(overlordExpectedSurface(c, override)!.ownLists).toBe(override);
    const reads: string[] = [];
    overlordExpectedSurface({ claudeBuildOwnLists: () => { reads.push('read'); return {}; } }, override);
    expect(reads).toEqual([]);
    expect(overlordExpectedSurface(undefined, override)!.ownLists).toBe(override);
  });
  it('asks the store for the overlord\'s own digest and the current recipe version', () => {
    const asked: unknown[] = [];
    overlordExpectedSurface({ claudeBuildOwnLists: (d, v) => { asked.push([d, v]); return {}; } });
    expect(asked).toEqual([[DIGEST, ownListsRecipeVersion]]);
  });
  it('a store whose read throws fails closed to no lists', () => {
    const c = store();
    c.recordOwnLists(listed(DIGEST), 10);
    c.db.exec('DROP TABLE claude_build_own_lists');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(overlordExpectedSurface(c)!.ownLists).toEqual({});
      expect(overlordExpectedSurface({ claudeBuildOwnLists: () => { throw new Error('unreadable'); } })!.ownLists).toEqual({});
      expect(warn).toHaveBeenCalledTimes(2);
    } finally { warn.mockRestore(); }
  });
  it('a store whose read throws writes one ccrc-server line naming the cause, and the surface is still no lists', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const e = overlordExpectedSurface({ claudeBuildOwnLists: () => { throw new Error('table locked'); } })!;
      expect(e.ownLists).toEqual({});
      expect(e.digest).toBe(DIGEST);
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]![0]);
      expect(line).toMatch(/^ccrc-server: .*own-lists table could not be read.*every build reads unmeasured.*table locked/);
      expect(line).not.toContain('\n');
      // The override reads nothing, and so warns of nothing.
      overlordExpectedSurface({ claudeBuildOwnLists: () => { throw new Error('never read'); } }, {});
      expect(warn).toHaveBeenCalledTimes(1);
    } finally { warn.mockRestore(); }
  });
  it('a read that throws a non-Error value is named too, and the surface is still no lists', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(overlordExpectedSurface({ claudeBuildOwnLists: () => { throw 'plain text'; } })!.ownLists).toEqual({});
      expect(String(warn.mock.calls[0]![0])).toContain('plain text');
    } finally { warn.mockRestore(); }
  });
  it('no coord at all gives no lists, and warns of nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(overlordExpectedSurface(undefined)!.ownLists).toEqual({});
      expect(warn).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });
});

describe('spec 9, wave 3: the sandbox verdict over the helper\'s surface', () => {
  const verdictOf = (c: CoordStore): { skills: string | undefined; agents: string | undefined } => {
    const e = overlordExpectedSurface(c)!;
    const v = sandboxVerdict(e, heldReport(e, { claudeVersion: BUILD }), WS);
    const state = (p: string): string | undefined => v.properties.find((x) => x.property === p)?.state;
    return { skills: state('skills'), agents: state('agents') };
  };
  it('an empty table: skills and agents read unmeasured', () => {
    expect(verdictOf(store())).toEqual({ skills: 'unmeasured', agents: 'unmeasured' });
  });
  it('a listed row of another digest: unmeasured', () => {
    const c = store();
    c.recordOwnLists(listed(OTHER_DIGEST), 10);
    expect(verdictOf(c)).toEqual({ skills: 'unmeasured', agents: 'unmeasured' });
  });
  it('a listed row of the current digest whose names cover the report\'s: held', () => {
    const c = store();
    c.recordOwnLists(listed(DIGEST), 10);
    expect(verdictOf(c)).toEqual({ skills: 'held', agents: 'held' });
  });
});
