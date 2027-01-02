// #5670, #6002: the scope-change marker (`continuity/renewalSwitchStore.ts`). A line or a restart planned while renewal was on is
// for the scope it was planned under. Read alone, the switch says `live` again after it went off and on, so what was planned before
// would pass for what is wanted now. The marker counts the changes: it moves in the switch's own transaction, only up, and never
// for the same word written again.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { CONTINUITY_LANE, INVARIANTS_LANE } from '../../shared/lane-arm.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const SLOT = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE IF NOT EXISTS renewal_scope_changes')) + 1;
const fileOf = (): string => path.join(mkTmp('ccrc-scope-mark-'), '.ccrc', 'coord.db');
const open = (file: string): CoordStore => new CoordStore(openCoordDb(file));
const markOf = (s: CoordStore): number => {
  const r = s.renewalScopeMark();
  if (!r.ok) throw new Error(`the marker did not read: ${r.detail}`);
  return r.mark;
};

describe('the scope-change marker', () => {
  it('moves at every change of the renewal switch, off and on again included, and only up', () => {
    const s = open(fileOf());
    const seen = [markOf(s)];
    for (const to of ['live', 'shadow', 'live'] as const) { s.setLaneArm(CONTINUITY_LANE, to, NOW); seen.push(markOf(s)); }
    expect(seen).toEqual([seen[0]!, seen[0]! + 1, seen[0]! + 2, seen[0]! + 3]);
    expect(s.renewalSwitch()).toBe('live');
  });

  it('the same word written again moves nothing, and neither does another lane', () => {
    const s = open(fileOf());
    s.setLaneArm(CONTINUITY_LANE, 'live', NOW);
    const before = markOf(s);
    s.setLaneArm(CONTINUITY_LANE, 'live', NOW + 5_000);
    s.setLaneArm(INVARIANTS_LANE, 'live', NOW + 6_000);
    s.setLaneArm(INVARIANTS_LANE, 'shadow', NOW + 7_000);
    expect(markOf(s)).toBe(before);
  });

  it('a word that could not be read may have changed, so writing over it moves the marker', () => {
    const s = open(fileOf());
    s.setLaneArm(CONTINUITY_LANE, 'live', NOW);
    const before = markOf(s);
    s.db.prepare('DELETE FROM lane_arm_settings WHERE lane = ?').run(CONTINUITY_LANE);
    s.setLaneArm(CONTINUITY_LANE, 'live', NOW + 1);
    expect(markOf(s)).toBe(before + 1);
  });

  it('is written in the switch\'s own transaction: a switch that is rolled back leaves it where it was', () => {
    const s = open(fileOf());
    const before = markOf(s);
    expect(() => tx(s.db, () => { s.setLaneArm(CONTINUITY_LANE, 'live', NOW); throw new Error('stop'); })).toThrow('stop');
    expect([markOf(s), s.renewalSwitch()]).toEqual([before, 'off']);
  });

  it('a switch whose marker cannot be written is not written either', () => {
    const s = open(fileOf());
    s.db.exec('DROP TABLE renewal_scope_changes');
    expect(() => s.setLaneArm(CONTINUITY_LANE, 'live', NOW)).toThrow();
    expect(s.renewalSwitch()).toBe('off');
  });

  it('is kept in the database: a new process reads the same marker and goes on from it', () => {
    const file = fileOf();
    const first = open(file);
    first.setLaneArm(CONTINUITY_LANE, 'live', NOW); first.setLaneArm(CONTINUITY_LANE, 'shadow', NOW + 1);
    const before = markOf(first);
    first.db.close();
    const second = open(file);
    expect(markOf(second)).toBe(before);
    second.setLaneArm(CONTINUITY_LANE, 'live', NOW + 2);
    expect(markOf(second)).toBe(before + 1);
  });

  it('a lost row, a value that is no whole count, and a failed read are told apart from a marker', () => {
    const lost = open(fileOf());
    lost.db.exec('DELETE FROM renewal_scope_changes');
    expect(lost.renewalScopeMark()).toMatchObject({ ok: false });
    for (const v of ["'x'", '1.5', '-1']) {
      const s = open(fileOf());
      s.db.exec(`UPDATE renewal_scope_changes SET changes = ${v}`);
      expect(s.renewalScopeMark(), v).toMatchObject({ ok: false });
    }
    const failed = open(fileOf());
    failed.db.exec('DROP TABLE renewal_scope_changes');
    expect(failed.renewalScopeMark()).toMatchObject({ ok: false });
  });

  it('reaches a database at the version before it, whose switch keeps its word', () => {
    const file = fileOf();
    mkdirSync(path.dirname(file), { recursive: true });
    const raw = new DatabaseSync(file);
    tx(raw, () => {
      for (const m of MIGRATIONS.slice(0, SLOT - 1)) raw.exec(m);
      raw.exec(`UPDATE lane_arm_settings SET choice = 'live', updatedAt = ${NOW} WHERE lane = '${CONTINUITY_LANE}'; PRAGMA user_version = ${SLOT - 1}`);
    });
    raw.close();
    const s = open(file);
    expect([markOf(s), s.renewalSwitch()]).toEqual([0, 'live']);
  });
});
