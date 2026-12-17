// Single-definition scanners, one area of the guard that used to be one file (see ./helpers.ts for the doctrine and the shared walkers).
//
// THE RUN NOTICE EVIDENCE TABLE HAS ONE WRITER (Task 6n, `admission-wake-provenance-writer`; spec 2026-12-13 section 2, widened
// by the run notice provenance second slice). `admission_wake_mail` binds a new run notice's MAIL row to the run, programme and
// observation row the producing transaction verified, and to the producer's word. Its rows are written by
// `CoordStore.insertRunNoticeMail` (renamed from `insertAdmissionWakeMail`) and nothing else, and that method is one plain
// INSERT: no UPDATE, no DELETE, no `OR IGNORE` or `OR REPLACE`, so a row is never moved, removed or quietly replaced and a
// second writer of the table fails here before review. The method has one calling file, `rundefsTx.ts` (its helper
// `bindRunNoticeMailTx`), and the helper's callers are the producers' transactions: the second and third describes below scan
// `server/src`, `agent/src` and `shared` for a call of each from any other file (the provenance cases pin that the calls are
// made). The scan is `sqlStatements.ts#sqlWrites`, the one scan the writers census (`writers-map.test.ts`) reads, so the two
// cannot disagree about what a write is. MAY ONLY SHRINK. KNOWN WIDTH: a statement whose table name is built at run time, or
// split from its verb across string pieces, is not seen. The caller scans see a member or a bare call (`.insertRunNoticeMail(`,
// `bindRunNoticeMailTx(`) only: a destructured bare call of the method, a bracket or optional call, a method reference and a
// `.bind` are not seen, and neither is a call of the helper through an alias.
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ALL, ccrcRoot, rel } from './helpers.js';
import { sqlWrites } from './sqlStatements.js';
import { mkTmp } from '../tmpHelpers.js';

const TABLE = 'admission_wake_mail';
const WRITER = 'server/src/coord/store.ts#CoordStore.insertRunNoticeMail';

describe('admission_wake_mail: one writer, insert-only, may only shrink', () => {
  it('CONTROL: a second writer, and an UPDATE or a DELETE, are each named beside the method; a read and another table are not', () => {
    const f = path.join(mkTmp('ccrc-admission-wake-mail-census-'), 'a.ts');
    writeFileSync(f, [
      'export class CoordStore {',
      `  insertRunNoticeMail(): void { this.db.prepare('INSERT INTO ${TABLE} (mailId) VALUES (?)'); }`,
      `  read(): void { this.db.prepare('SELECT mailId FROM ${TABLE}'); this.db.prepare('INSERT INTO other (a) VALUES (1)'); }`,
      '}',
      `export function sneak(): void { db.prepare('INSERT OR IGNORE INTO ${TABLE} (mailId) VALUES (?)'); }`,
      `export function move(): void { db.prepare('UPDATE ${TABLE} SET runId = ? WHERE mailId = ?'); }`,
      `export function drop(): void { db.prepare('DELETE FROM ${TABLE} WHERE mailId = ?'); }`,
    ].join('\n'));
    const writers = sqlWrites([f], [TABLE]).map((w) => w.writer.replace(/^.*#/, ''));
    expect(writers).toEqual(['CoordStore.insertRunNoticeMail', 'sneak', 'move', 'drop']);
  });

  const files = ALL.filter((f) => !rel(f).startsWith('pwa/'));

  it('its writers are exactly CoordStore.insertRunNoticeMail', () => {
    expect([...new Set(sqlWrites(files, [TABLE]).map((w) => w.writer))].sort()).toEqual([WRITER]);
  });

  it('and its only statement on the table is a plain INSERT: no UPDATE, DELETE, REPLACE or OR IGNORE', () => {
    const statements = sqlWrites(files, [TABLE]).map((w) => w.sql.replace(/\s+/g, ' ').trim());
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(new RegExp(`^INSERT INTO ${TABLE} \\(`));
  });
});

const CALLER = 'server/src/coord/rundefsTx.ts';

/** The source files that CALL `insertRunNoticeMail(` (a property call, so its definition and the port's quoted member name
 *  are not calls), comment lines blanked, as `sqlStatements.ts` blanks them. Paths are repo-relative where the file is in the
 *  tree, else as given. */
const callersOf = (fs: readonly string[]): string[] => fs.filter((f) => {
  const text = readFileSync(f, 'utf8').replace(/^\s*(?:\*|\/\*|\/\/).*$/gm, '');
  return /\.insertRunNoticeMail\s*\(/.test(text);
}).map((f) => rel(f)).sort();

describe('admission_wake_mail: the method has one caller, the notice helper', () => {
  it('CONTROL: a file that calls it is named, and a definition, a comment and a quoted member name are not', () => {
    const d = mkTmp('ccrc-admission-wake-mail-callers-');
    const calls = path.join(d, 'calls.ts');
    const quiet = path.join(d, 'quiet.ts');
    writeFileSync(calls, "export const x = (coord: C): boolean => coord.insertRunNoticeMail(1, 2, 'p', 3, 'stall');\n");
    writeFileSync(quiet, [
      '// coord.insertRunNoticeMail(1, 2, "p", 3, "stall") is named here in prose only',
      "export type M = 'insertRunNoticeMail';",
      'export class S { insertRunNoticeMail(a: number): boolean { return a > 0; } }',
    ].join('\n'));
    expect(callersOf([calls, quiet]).map((p) => path.basename(p))).toEqual(['calls.ts']);
    // A second caller added to the tree is what the census below would refuse: the same function over the tree plus that file.
    const tree = ALL.filter((f) => !rel(f).startsWith('pwa/'));
    expect(callersOf([...tree, calls]).length).toBe(callersOf(tree).length + 1);
    expect(callersOf([calls, path.join(ccrcRoot, CALLER)]).length).toBe(2);
  });

  it('the only source file under server/src, agent/src and shared that calls it is the notice helper\'s', () => {
    const files = ALL.filter((f) => !rel(f).startsWith('pwa/'));
    expect(callersOf(files)).toEqual([CALLER]);
  });
});

const HELPER_CALLERS = ['server/src/coord/admissionWakeTx.ts', 'server/src/coord/rundefsTx.ts', 'server/src/coord/turnReportTx.ts'];

/** The source files that CALL `bindRunNoticeMailTx(`, comment lines blanked as above. The helper's own definition
 *  (`function bindRunNoticeMailTx(`) is not a call, so `rundefsTx.ts` is named only once a producer there calls it. */
const helperCallersOf = (fs: readonly string[]): string[] => fs.filter((f) => {
  const text = readFileSync(f, 'utf8').replace(/^\s*(?:\*|\/\*|\/\/).*$/gm, '');
  return /(?<!function\s+)\bbindRunNoticeMailTx\s*\(/.test(text);
}).map((f) => rel(f)).sort();

describe('admission_wake_mail: the notice helper is called by the producers\' transactions only', () => {
  it('CONTROL: a file that calls it is named, and its definition, a comment and a quoted name are not', () => {
    const d = mkTmp('ccrc-admission-wake-mail-helper-');
    const calls = path.join(d, 'calls.ts');
    const quiet = path.join(d, 'quiet.ts');
    writeFileSync(calls, "export const x = (coord: C): void => bindRunNoticeMailTx(coord, 'stall', 1, { id: 2, program: 'p' }, 3);\n");
    writeFileSync(quiet, [
      "// bindRunNoticeMailTx(coord, 'stall', 1, run, 3) is named here in prose only",
      "export type M = 'bindRunNoticeMailTx';",
      'export function bindRunNoticeMailTx(coord: C, n: string): void { coord.go(n); }',
    ].join('\n'));
    expect(helperCallersOf([calls, quiet]).map((p) => path.basename(p))).toEqual(['calls.ts']);
    // A caller added to the tree is what the census below would refuse: the same function over the tree plus that file.
    const tree = ALL.filter((f) => !rel(f).startsWith('pwa/'));
    expect(helperCallersOf([...tree, calls]).length).toBe(helperCallersOf(tree).length + 1);
    // The helper's own file is listed for its producers' CALLS (the stall and landing notices), not for its definition: `quiet.ts`
    // above pins that a definition alone is not a call.
    expect(helperCallersOf([path.join(ccrcRoot, CALLER)])).toEqual([CALLER]);
  });

  it('the source files under server/src, agent/src and shared that call it are exactly the producers\' transactions', () => {
    const files = ALL.filter((f) => !rel(f).startsWith('pwa/'));
    expect(helperCallersOf(files)).toEqual(HELPER_CALLERS);
  });
});
