// Run notice provenance, second slice (spec 2026-12-13 "Admission wake notice provenance", widened to four producers): the
// evidence table gains one column, `notice`, the word of the producing transaction. The cases pin what an upgrade does to the
// rows an earlier build wrote, that an older build's four-column insert still works against the migrated file and is labelled by
// the column's default, and that the column accepts a word a later build writes (no CHECK).
//
// The slot is found from the migration's own DDL, never hard-coded, and no case name carries a number.
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import { RUN_NOTICE_WORDS } from '../src/coord/rundefs.js';
import { mkTmp } from './tmpHelpers.js';

const PROJECT = 'demo';
/** Found by its DDL, never hard-coded: the version the notice column's migration brings a file to. 0 while no entry adds it. */
const SLOT = MIGRATIONS.findIndex((m) => m.includes('ADD COLUMN notice')) + 1;
const userVersion = (d: DatabaseSync): number => (d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

/** A database file at the version just before the notice column: the migrations before its slot, applied as `openCoordDb` applies them. */
function oldFile(): string {
  expect(SLOT, 'no MIGRATIONS entry adds the notice column').toBeGreaterThan(1);
  const p = path.join(mkTmp('ccrc-run-notice-upgrade-'), '.ccrc', 'coord.db');
  mkdirSync(path.dirname(p), { recursive: true });
  const raw = new DatabaseSync(p);
  raw.exec('PRAGMA foreign_keys = ON');
  tx(raw, () => { for (let v = 0; v < SLOT - 1; v++) raw.exec(MIGRATIONS[v]!); raw.exec(`PRAGMA user_version = ${SLOT - 1}`); });
  expect(userVersion(raw)).toBe(SLOT - 1);
  raw.close();
  return p;
}

const count = (db: DatabaseSync, table: string): number => (db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;

/** A run and its observation row, written as the store writes them, so the evidence rows' foreign keys hold. */
function runWithEvent(coord: CoordStore, program: string, claimedBy: string): { runId: number; eventId: number } {
  const o = coord.openRun({ program, title: program, project: PROJECT, wave: 1, waveOf: 1, claimedBy });
  if (!('id' in o)) throw new Error('fixture: openRun refused');
  const r = coord.db.prepare('INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, ?, ?)')
    .run(o.id, 1_000, 'planned', 'planned', 'operator', `fixture:${program}`);
  return { runId: o.id, eventId: Number(r.lastInsertRowid) };
}

/** A mail row written as the store writes one; the evidence table's key. */
function mailOf(coord: CoordStore, runId: number, toId: string): number {
  return coord.insertMail({ fromId: 'operator', fromUuid: 'operator', toId, runId, kind: 'status', subject: 'fixture', body: 'fixture', artifacts: [] }).id;
}

describe('the notice column across an upgrade and an older writer', () => {
  it('upgrading a populated file from the version before the notice column adds it, existing rows read admission-wake, and no other old mail gains a row', () => {
    const p = oldFile();
    const raw = new DatabaseSync(p);
    raw.exec('PRAGMA foreign_keys = ON');
    const before = new CoordStore(raw);
    const a = runWithEvent(before, 'prog-a', 'coord-a');
    const b = runWithEvent(before, 'prog-b', 'coord-b');
    const stored = [mailOf(before, a.runId, 'coord-a'), mailOf(before, b.runId, 'coord-b')];
    before.db.prepare('INSERT INTO admission_wake_mail (mailId, runId, program, eventId) VALUES (?, ?, ?, ?)').run(stored[0]!, a.runId, 'prog-a', a.eventId);
    before.db.prepare('INSERT INTO admission_wake_mail (mailId, runId, program, eventId) VALUES (?, ?, ?, ?)').run(stored[1]!, b.runId, 'prog-b', b.eventId);
    mailOf(before, a.runId, 'coord-a');
    mailOf(before, b.runId, 'coord-b');
    mailOf(before, a.runId, 'coord-a');
    raw.close();

    const db = openCoordDb(p);
    expect(userVersion(db)).toBe(MIGRATIONS.length);
    expect((db.prepare('SELECT notice FROM admission_wake_mail ORDER BY mailId').all() as { notice: string }[]).map((r) => r.notice))
      .toEqual(['admission-wake', 'admission-wake']);
    expect(count(db, 'admission_wake_mail')).toBe(2);
    expect(count(db, 'mail')).toBe(5);
    db.close();
  });

  it('a frozen copy of today\'s admission insert, against the migrated file, writes a row labelled admission-wake', () => {
    const p = oldFile();
    openCoordDb(p).close();
    const db = openCoordDb(p);
    const coord = new CoordStore(db);
    const a = runWithEvent(coord, 'prog-a', 'coord-a');
    const mailId = mailOf(coord, a.runId, 'coord-a');
    // FROZEN: the four-column insert an older build runs; it names no notice column.
    db.prepare('INSERT INTO admission_wake_mail (mailId, runId, program, eventId) VALUES (?, ?, ?, ?)').run(mailId, a.runId, 'prog-a', a.eventId);
    expect(db.prepare('SELECT notice FROM admission_wake_mail WHERE mailId = ?').get(mailId)).toEqual({ notice: 'admission-wake' });
    db.close();
  });

  it('the column has no CHECK: a word this build does not know inserts', () => {
    const p = oldFile();
    const db = openCoordDb(p);
    const coord = new CoordStore(db);
    const a = runWithEvent(coord, 'prog-a', 'coord-a');
    const mailId = mailOf(coord, a.runId, 'coord-a');
    expect(() => db.prepare('INSERT INTO admission_wake_mail (mailId, runId, program, eventId, notice) VALUES (?, ?, ?, ?, ?)')
      .run(mailId, a.runId, 'prog-a', a.eventId, 'later-word')).not.toThrow();
    expect(db.prepare('SELECT notice FROM admission_wake_mail WHERE mailId = ?').get(mailId)).toEqual({ notice: 'later-word' });
    db.close();
  });

  it('the schema\'s default is the vocabulary\'s admission word', () => {
    expect(SLOT, 'no MIGRATIONS entry adds the notice column').toBeGreaterThan(0);
    const m = MIGRATIONS[SLOT - 1]!;
    expect(m).toContain("DEFAULT 'admission-wake'");
    expect(RUN_NOTICE_WORDS as readonly string[]).toContain('admission-wake');
  });
});
