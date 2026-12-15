// Single-definition scanners, one area of the guard that used to be one file (see ./helpers.ts for the doctrine and the shared walkers).
//
// THE ADMISSION WAKE'S EVIDENCE TABLE HAS ONE WRITER (Task 6n, `admission-wake-provenance-writer`; spec 2026-12-13 section 2).
// `admission_wake_mail` binds a new admission-wake notice's MAIL row to the run, programme and observation row the wake
// transaction verified. Its rows are written by `CoordStore.insertAdmissionWakeMail` and nothing else, and that method is one
// plain INSERT: no UPDATE, no DELETE, no `OR IGNORE` or `OR REPLACE`, so a row is never moved, removed or quietly replaced and a
// second writer of the table fails here before review. Its one caller is `admissionWakeTx.ts#queueAdmissionWake`, inside its
// transaction (that file's own cases pin the call). The scan is `sqlStatements.ts#sqlWrites`, the one scan the writers census
// (`writers-map.test.ts`) reads, so the two cannot disagree about what a write is. MAY ONLY SHRINK. KNOWN WIDTH: a statement whose
// table name is built at run time, or split from its verb across string pieces, is not seen.
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { ALL, rel } from './helpers.js';
import { sqlWrites } from './sqlStatements.js';
import { mkTmp } from '../tmpHelpers.js';

const TABLE = 'admission_wake_mail';
const WRITER = 'server/src/coord/store.ts#CoordStore.insertAdmissionWakeMail';

describe('admission_wake_mail: one writer, insert-only, may only shrink', () => {
  it('CONTROL: a second writer, and an UPDATE or a DELETE, are each named beside the method; a read and another table are not', () => {
    const f = path.join(mkTmp('ccrc-admission-wake-mail-census-'), 'a.ts');
    writeFileSync(f, [
      'export class CoordStore {',
      `  insertAdmissionWakeMail(): void { this.db.prepare('INSERT INTO ${TABLE} (mailId) VALUES (?)'); }`,
      `  read(): void { this.db.prepare('SELECT mailId FROM ${TABLE}'); this.db.prepare('INSERT INTO other (a) VALUES (1)'); }`,
      '}',
      `export function sneak(): void { db.prepare('INSERT OR IGNORE INTO ${TABLE} (mailId) VALUES (?)'); }`,
      `export function move(): void { db.prepare('UPDATE ${TABLE} SET runId = ? WHERE mailId = ?'); }`,
      `export function drop(): void { db.prepare('DELETE FROM ${TABLE} WHERE mailId = ?'); }`,
    ].join('\n'));
    const writers = sqlWrites([f], [TABLE]).map((w) => w.writer.replace(/^.*#/, ''));
    expect(writers).toEqual(['CoordStore.insertAdmissionWakeMail', 'sneak', 'move', 'drop']);
  });

  const files = ALL.filter((f) => !rel(f).startsWith('pwa/'));

  it('its writers are exactly CoordStore.insertAdmissionWakeMail', () => {
    expect([...new Set(sqlWrites(files, [TABLE]).map((w) => w.writer))].sort()).toEqual([WRITER]);
  });

  it('and its only statement on the table is a plain INSERT: no UPDATE, DELETE, REPLACE or OR IGNORE', () => {
    const statements = sqlWrites(files, [TABLE]).map((w) => w.sql.replace(/\s+/g, ' ').trim());
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(new RegExp(`^INSERT INTO ${TABLE} \\(`));
  });
});
