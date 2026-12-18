// `claude_build_own_lists` (Overlord own lists W2, spec 2026-12-14 section 4.3): one new MIGRATIONS entry holding only that table,
// and `CoordStore`'s three methods (`claudeBuildOwnListRows`, `markOwnListsAttempt`, `recordOwnLists`; SQL in
// `coord/claudeBuildOwnListsStore.ts`) as its only writers. The slot is found by its DDL, never hard-coded.
// Fixture coord.db files only: each case copies a template migrated once, in a temporary home, never the live one.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { DELIVERY_NOT_SENT_MAP } from '../../shared/deliveryResult.js';
import type { OwnListsToStore } from '../../shared/ownListsLane.js';
import { OWN_LISTS_CHECKS } from '../../shared/ownListsResult.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';

const CREATE = /CREATE TABLE claude_build_own_lists(?![A-Za-z0-9_])/;
const SLOT = MIGRATIONS.findIndex((m) => CREATE.test(m)) + 1;

let template = '';
const opened: CoordStore[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-own-lists-store-template-'), 'coord.db');
  openCoordDb(template).close();
});
removeTmpFixturesEachTest();
afterEach(() => { for (const o of opened.splice(0)) { try { o.db.close(); } catch { /* already closed */ } } });
function store(): CoordStore {
  const home = mkTmp('ccrc-own-lists-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  copyFileSync(template, path.join(home, '.ccrc', 'coord.db'));
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  opened.push(c);
  return c;
}

const D1 = 'a'.repeat(64);
const D2 = 'b'.repeat(64);
const VER = '0123456789abcdef';
const EVIDENCE = [{ check: 'home-empty', clean: true, detail: null }, { check: 'parents', clean: true, detail: 'ok' }] as const;

function rowFor(build: string, digest = D1, over: Partial<OwnListsToStore> = {}): OwnListsToStore {
  return {
    build, digest, role: 'overlord', version: VER, word: 'listed', skills: ['s1', 's2'], agents: ['a1'], builtInTypes: ['t1'],
    evidence: EVIDENCE, ...over,
  };
}
const raw = (c: CoordStore, column: string, build: string, digest = D1): unknown =>
  (c.db.prepare(`SELECT ${column} AS v FROM claude_build_own_lists WHERE build = ? AND digest = ?`).get(build, digest) as { v: unknown } | undefined)?.v;
const setRaw = (c: CoordStore, column: string, value: unknown, build: string, digest = D1): void => {
  c.db.prepare(`UPDATE claude_build_own_lists SET ${column} = ? WHERE build = ? AND digest = ?`).run(value as string | number | null, build, digest);
};
const NULL_RESULT = { version: null, word: null, skills: null, agents: null, builtInTypes: null, evidence: null, at: null };

describe('claude_build_own_lists: the migration', () => {
  it('is one entry that makes the table with exactly these columns', () => {
    expect(SLOT).toBeGreaterThan(0);
    expect(MIGRATIONS.filter((m) => CREATE.test(m)).length).toBe(1);
    const c = store();
    const cols = (c.db.prepare('PRAGMA table_info(claude_build_own_lists)').all() as { name: string; pk: number }[]);
    expect(cols.map((x) => x.name)).toEqual([
      'build', 'digest', 'role', 'version', 'word', 'skills', 'agents', 'builtInTypes', 'evidence', 'at', 'attempts', 'lastAttemptAt', 'notSent',
      'faults', 'faultVersion',
    ]);
    expect(cols.filter((x) => x.pk > 0).map((x) => x.name)).toEqual(['build', 'digest']);
  });
});

describe('claude_build_own_lists: attempts', () => {
  it('a sent try counts one, stamps the clock, and clears the why', () => {
    const c = store();
    expect(c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER)).toBe(true);
    expect(c.markOwnListsAttempt('2.1.100', D1, 'overlord', 2000, 'sent', VER)).toBe(true);
    const [r] = c.claudeBuildOwnListRows();
    expect(r).toMatchObject({ build: '2.1.100', digest: D1, role: 'overlord', attempts: 2, lastAttemptAt: 2000, notSent: null, ...NULL_RESULT });
  });
  it('a not-sent try counts none, records why, and moves the clock', () => {
    const c = store();
    const why = Object.keys(DELIVERY_NOT_SENT_MAP)[0] as keyof typeof DELIVERY_NOT_SENT_MAP;
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER);
    expect(c.markOwnListsAttempt('2.1.100', D1, 'overlord', 3000, why, VER)).toBe(true);
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject({ attempts: 1, lastAttemptAt: 3000, notSent: why });
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 4000, 'sent', VER);
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject({ attempts: 2, lastAttemptAt: 4000, notSent: null });
  });
  it('a not-sent word of the table only reads back; an unknown stored word reads null', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER);
    setRaw(c, 'notSent', 'made-up', '2.1.100');
    expect(c.claudeBuildOwnListRows()[0]!.notSent).toBeNull();
    setRaw(c, 'notSent', 'toString', '2.1.100');
    expect(c.claudeBuildOwnListRows()[0]!.notSent).toBeNull();
  });
});

describe('claude_build_own_lists: the fault count (the retry bound, review 6098 F1)', () => {
  const OTHER = 'fedcba9876543210';
  const faultsOf = (c: CoordStore): unknown => { const r = c.claudeBuildOwnListRows()[0]!; return [r.faults, r.faultVersion]; };
  it('a sent try that the lane calls a fault, under one version, counts 1, then 2', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER, true);
    expect(faultsOf(c)).toEqual([1, VER]);
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 2000, 'sent', VER, true);
    expect(faultsOf(c)).toEqual([2, VER]);
  });
  it('a sent try that is no fault is an attempt and counts none: neither the count nor the version moves', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER, false);
    const [first] = c.claudeBuildOwnListRows();
    expect(first).toMatchObject({ attempts: 1, lastAttemptAt: 1000, notSent: null, faults: 0, faultVersion: null });
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 2000, 'sent', VER, true);
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 3000, 'sent', OTHER, false);
    expect(faultsOf(c)).toEqual([1, VER]);
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject({ attempts: 3, lastAttemptAt: 3000 });
  });
  it('a sent try under another version restarts at 1', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER, true);
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 2000, 'sent', VER, true);
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 3000, 'sent', OTHER, true);
    expect(faultsOf(c)).toEqual([1, OTHER]);
  });
  it('a not-sent try changes neither, whatever fault it is told', () => {
    const c = store();
    const why = Object.keys(DELIVERY_NOT_SENT_MAP)[0] as keyof typeof DELIVERY_NOT_SENT_MAP;
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER, true);
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 2000, why, OTHER, true);
    expect(faultsOf(c)).toEqual([1, VER]);
    c.markOwnListsAttempt('2.1.101', D1, 'overlord', 2000, why, VER, true);
    const r = c.claudeBuildOwnListRows().find((x) => x.build === '2.1.101')!;
    expect([r.faults, r.faultVersion]).toEqual([0, null]);
  });
  it('a faults value that is not a non-negative safe integer reads 0 (whole, like faultVersion)', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER, true);
    for (const bad of [1.5, 'x']) { // the table's CHECK keeps a negative out, and a REAL or TEXT value is what it lets through
      setRaw(c, 'faults', bad, '2.1.100');
      expect(c.claudeBuildOwnListRows()[0]!.faults, String(bad)).toBe(0);
    }
    setRaw(c, 'faults', 2, '2.1.100');
    expect(c.claudeBuildOwnListRows()[0]!.faults).toBe(2);
  });
  it('a stored result sets faults to 0 and leaves the version', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER, true);
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 2000, 'sent', VER, true);
    c.recordOwnLists(rowFor('2.1.100', D1, { word: 'unclean', skills: null, agents: null, builtInTypes: null }), 3000);
    expect(faultsOf(c)).toEqual([0, VER]);
  });
  it('a stored faultVersion that is not a string reads null', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER);
    c.db.exec("UPDATE claude_build_own_lists SET faultVersion = x'0102'"); // a BLOB: TEXT affinity would turn a number into a string
    expect(typeof raw(c, 'faultVersion', '2.1.100')).not.toBe('string');
    expect(c.claudeBuildOwnListRows()[0]!.faultVersion).toBeNull();
  });
});

describe('claude_build_own_lists: the operator\'s reset (own lists W3 step 1)', () => {
  it('sets faults to 0 and clears the retry clock, keeping the version, the attempts and the why', () => {
    const c = store();
    for (let t = 1; t <= 3; t += 1) c.markOwnListsAttempt('2.1.100', D1, 'overlord', t * 1000, 'sent', VER, true);
    expect(c.resetOwnListsFaults('2.1.100', D1)).toBe(true);
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject({ faults: 0, lastAttemptAt: null, faultVersion: VER, attempts: 3 });
  });
  it('touches only the named (build, digest) row', () => {
    const c = store();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER, true);
    c.markOwnListsAttempt('2.1.100', D2, 'overlord', 1000, 'sent', VER, true);
    c.markOwnListsAttempt('2.1.101', D1, 'overlord', 1000, 'sent', VER, true);
    expect(c.resetOwnListsFaults('2.1.100', D1)).toBe(true);
    expect(raw(c, 'faults', '2.1.100', D2)).toBe(1);
    expect(raw(c, 'lastAttemptAt', '2.1.100', D2)).toBe(1000);
    expect(raw(c, 'faults', '2.1.101')).toBe(1);
    expect(raw(c, 'faults', '2.1.100')).toBe(0);
  });
  it('a row that is not there answers false and writes nothing', () => {
    const c = store();
    expect(c.resetOwnListsFaults('2.1.100', D1)).toBe(false);
    expect(c.claudeBuildOwnListRows()).toEqual([]);
  });
});

describe('claude_build_own_lists: record', () => {
  it('keeps attempts and the clock, replaces the result, clears notSent', () => {
    const c = store();
    const why = Object.keys(DELIVERY_NOT_SENT_MAP)[0] as keyof typeof DELIVERY_NOT_SENT_MAP;
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1000, 'sent', VER);
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 1500, why, VER);
    expect(c.recordOwnLists(rowFor('2.1.100'), 5000)).toBe(true);
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject({
      attempts: 1, lastAttemptAt: 1500, notSent: null, at: 5000, version: VER, word: 'listed', skills: ['s1', 's2'], agents: ['a1'], builtInTypes: ['t1'],
    });
    expect(c.recordOwnLists(rowFor('2.1.100', D1, { word: 'unclean', skills: null, agents: null, builtInTypes: null }), 6000)).toBe(true);
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject({ attempts: 1, lastAttemptAt: 1500, at: 6000, word: 'unclean', skills: null, agents: null, builtInTypes: null });
  });
  it('stores null lists as SQL NULL and the evidence as JSON', () => {
    const c = store();
    c.recordOwnLists(rowFor('2.1.100', D1, { word: 'unmeasured', skills: null, agents: null, builtInTypes: null }), 10);
    expect(raw(c, 'skills', '2.1.100')).toBeNull();
    expect(raw(c, 'agents', '2.1.100')).toBeNull();
    expect(raw(c, 'builtInTypes', '2.1.100')).toBeNull();
    expect(JSON.parse(raw(c, 'evidence', '2.1.100') as string)).toEqual(EVIDENCE);
  });
});

describe('claude_build_own_lists: the whole-or-null read', () => {
  it('a listed row reads back whole', () => {
    const c = store();
    c.recordOwnLists(rowFor('2.1.100'), 10);
    expect(c.claudeBuildOwnListRows()).toEqual([{
      build: '2.1.100', digest: D1, role: 'overlord', version: VER, word: 'listed', skills: ['s1', 's2'], agents: ['a1'], builtInTypes: ['t1'],
      evidence: EVIDENCE, at: 10, attempts: 0, lastAttemptAt: null, notSent: null, faults: 0, faultVersion: null,
    }]);
  });
  it('a refused row reads back with null lists and its word', () => {
    const c = store();
    c.recordOwnLists(rowFor('2.1.100', D1, { word: 'plugin-name', skills: null, agents: null, builtInTypes: null }), 10);
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject({ word: 'plugin-name', version: VER, at: 10, skills: null, agents: null, builtInTypes: null, evidence: EVIDENCE });
  });
  const corrupt: [string, string, unknown][] = [
    ['a corrupted list', 'skills', '{not json'],
    ['a list that is not an array', 'agents', '{"a":1}'],
    ['a list of non-strings', 'builtInTypes', '[1,2]'],
    ['a missing list under listed', 'skills', null],
    ['an unknown word', 'word', 'nonsense'],
    ['an inherited word', 'word', 'constructor'],
    ['a bad version', 'version', 'XYZ'],
    ['a missing time', 'at', null],
    ['corrupted evidence', 'evidence', '[{"check":"nope","clean":true,"detail":null}]'],
    ['evidence that is not JSON', 'evidence', 'x'],
    ['evidence with a bad entry', 'evidence', '[{"check":"parents","clean":"yes","detail":null}]'],
    ['no evidence', 'evidence', null],
  ];
  for (const [name, column, value] of corrupt) {
    it(`${name} reads all seven result fields null`, () => {
      const c = store();
      c.markOwnListsAttempt('2.1.100', D1, 'overlord', 7, 'sent', VER);
      c.recordOwnLists(rowFor('2.1.100'), 10);
      setRaw(c, column, value, '2.1.100');
      expect(c.claudeBuildOwnListRows()[0]).toMatchObject({ ...NULL_RESULT, attempts: 1, lastAttemptAt: 7 });
    });
  }
  for (const bad of ['nonsense', 'constructor', 'LISTED']) {
    it(`a row with no lists and the word ${bad} reads all null`, () => {
      const c = store();
      c.recordOwnLists(rowFor('2.1.100', D1, { word: 'unclean', skills: null, agents: null, builtInTypes: null }), 10);
      setRaw(c, 'word', bad, '2.1.100');
      expect(c.claudeBuildOwnListRows()[0]).toMatchObject(NULL_RESULT);
    });
  }
  it('a non-listed word that carries a list reads all null', () => {
    const c = store();
    c.recordOwnLists(rowFor('2.1.100', D1, { word: 'unclean', skills: null, agents: null, builtInTypes: null }), 10);
    setRaw(c, 'skills', '["x"]', '2.1.100');
    expect(c.claudeBuildOwnListRows()[0]).toMatchObject(NULL_RESULT);
  });
});

describe('claude_build_own_lists: which rows are read', () => {
  it('leaves out a role that is not surfaced and a build off the grammar', () => {
    const c = store();
    c.recordOwnLists(rowFor('2.1.100'), 10);
    c.recordOwnLists(rowFor('2.1.101'), 10);
    setRaw(c, 'role', 'plain', '2.1.101'); // a real role with no launch surface
    c.markOwnListsAttempt('not-a-build', D1, 'overlord', 5, 'sent', VER);
    c.markOwnListsAttempt('2.1.102', D1, 'overlord', 5, 'sent', VER);
    setRaw(c, 'role', 'toString', '2.1.102');
    expect(c.claudeBuildOwnListRows().map((r) => r.build)).toEqual(['2.1.100']);
  });
  it('rows of two digests for one build are two rows, newest build first then by digest', () => {
    const c = store();
    c.recordOwnLists(rowFor('2.1.100', D2), 10);
    c.recordOwnLists(rowFor('2.1.100', D1), 10);
    c.recordOwnLists(rowFor('2.1.99', D1), 10);
    c.recordOwnLists(rowFor('2.1.101', D1), 10);
    expect(c.claudeBuildOwnListRows().map((r) => `${r.build}/${r.digest[0]}`)).toEqual(['2.1.101/a', '2.1.100/a', '2.1.100/b', '2.1.99/a']);
  });
  describe('claudeBuildOwnLists (the Overlord\'s own lists for one digest)', () => {
    const CLEAN = OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null }));
    const served = (build: string, digest = D1, over: Partial<OwnListsToStore> = {}): OwnListsToStore => rowFor(build, digest, { evidence: CLEAN, ...over });
    it('an empty table serves none', () => {
      expect(store().claudeBuildOwnLists(D1, VER)).toEqual({});
    });
    it('rows written through recordOwnLists read back as their build with their lists', () => {
      const c = store();
      c.recordOwnLists(served('2.1.100'), 10);
      c.recordOwnLists(served('2.1.101', D1, { skills: ['x'], agents: [] }), 10);
      expect(c.claudeBuildOwnLists(D1, VER)).toEqual({ '2.1.100': { agents: ['a1'], skills: ['s1', 's2'] }, '2.1.101': { agents: [], skills: ['x'] } });
    });
    it('a row of another digest, another version, another word or unclean evidence is left out', () => {
      const c = store();
      c.recordOwnLists(served('2.1.100', D2), 10);
      c.recordOwnLists(served('2.1.101', D1, { version: 'fedcba9876543210' }), 10);
      c.recordOwnLists(served('2.1.102', D1, { word: 'unclean', skills: null, agents: null, builtInTypes: null }), 10);
      c.recordOwnLists(rowFor('2.1.103'), 10); // two checks only: the evidence re-check leaves it out
      c.markOwnListsAttempt('2.1.104', D1, 'overlord', 5, 'sent', VER); // an attempt-only row
      expect(c.claudeBuildOwnLists(D1, VER)).toEqual({});
    });
    // Review 6176 F5: a stored row the lane's writer could not have produced, a check named once not clean and once clean,
    // beside every other check clean. The store reads it whole; the one rule (`everyOwnListsCheckClean`) leaves it out.
    it('a stored row whose evidence names a check twice, once not clean and once clean, is left out', () => {
      const c = store();
      c.recordOwnLists(served('2.1.100'), 10);
      setRaw(c, 'evidence', JSON.stringify([{ ...CLEAN[0]!, clean: false, detail: 'a file' }, ...CLEAN]), '2.1.100');
      expect(c.claudeBuildOwnListRows()[0]!.evidence).toHaveLength(CLEAN.length + 1);
      expect(c.claudeBuildOwnLists(D1, VER)).toEqual({});
    });
    it('an unreadable table throws (the caller fails closed)', () => {
      const c = store();
      c.db.exec('DROP TABLE claude_build_own_lists');
      expect(() => c.claudeBuildOwnLists(D1, VER)).toThrow();
    });
  });
  it('the other build tables are never touched', () => {
    const c = store();
    const tables = ['claude_builds', 'claude_build_deliveries', 'claude_build_frames'];
    const dump = (): unknown[] => tables.map((t) => c.db.prepare(`SELECT * FROM ${t}`).all());
    const before = dump();
    c.markOwnListsAttempt('2.1.100', D1, 'overlord', 5, 'sent', VER);
    c.recordOwnLists(rowFor('2.1.100'), 10);
    expect(dump()).toEqual(before);
  });
});
