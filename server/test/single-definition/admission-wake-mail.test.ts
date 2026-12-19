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
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ts } from '../scan/parse.js';
import { ALL, ccrcRoot, rel, stallCode } from './helpers.js';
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

const ANCHOR_CALLERS = ['server/src/coord/endRequest.ts', 'server/src/coord/ledgersRoutes.ts', 'server/src/coord/reviewRelease.ts',
  'server/src/coord/runCloseRefusals.ts', 'server/src/coord/rundefsTx.ts'];
/** The list as the first pull request left it, before the withdraw and the decline moved into `ledgersRoutes.ts`. */
const PR_A_ANCHOR_CALLERS = ['server/src/coord/endRequest.ts', 'server/src/coord/reviewRelease.ts',
  'server/src/coord/runCloseRefusals.ts', 'server/src/coord/rundefsTx.ts'];

const anchorCallersOf = (fs: readonly string[]): string[] => fs.filter((f) => {
  const text = readFileSync(f, 'utf8');
  return text.includes('sendRunNoticeTx') && functionCallers(text, 'sendRunNoticeTx').length > 0;
}).map((f) => rel(f)).sort();

/** Name each function owner; only queueSystemMail's transaction callback inherits its outer owner. */
const functionCallers = (text: string, called: string): string[] => {
  const source = ts.createSourceFile('source.ts', text, ts.ScriptTarget.Latest, true);
  const names = new Set<string>();
  const directTransaction = (node: ts.ArrowFunction | ts.FunctionExpression): boolean => {
    const call = node.parent;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.expression.text !== 'tx' || call.arguments[1] !== node) return false;
    const ret = call.parent;
    if (!ts.isReturnStatement(ret) || !ts.isBlock(ret.parent) || !ts.isFunctionDeclaration(ret.parent.parent)) return false;
    const fn = ret.parent.parent;
    if (fn.name?.text !== 'queueSystemMail' || fn.parent !== source || fn.body !== ret.parent) return false;
    return fn.body.statements.filter((s) => ts.isReturnStatement(s) && s.expression && ts.isCallExpression(s.expression) &&
      ts.isIdentifier(s.expression.expression) && s.expression.expression.text === 'tx').length === 1;
  };
  const visit = (node: ts.Node, owner = '(module)', container = ''): void => {
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) container = node.name?.text ?? '(anonymous class)';
    if (ts.isFunctionDeclaration(node)) {
      const name = node.name?.text ?? '(anonymous)';
      owner = owner === '(module)' ? name : `${owner}.${name}`;
    }
    else if (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) {
      const name = node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) ? node.name.text : '(computed)';
      owner = container ? `${container}.${name}` : name;
    } else if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      const parent = node.parent;
      if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) owner = owner === '(module)' ? parent.name.text : `${owner}.${parent.name.text}`;
      else if (ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) owner = owner === '(module)' ? parent.name.text : `${owner}.${parent.name.text}`;
      else if (!(owner === 'queueSystemMail' && directTransaction(node))) {
        owner = '(anonymous)';
      }
    }
    if (ts.isCallExpression(node)) {
      const target = node.expression;
      if ((ts.isIdentifier(target) && target.text === called) ||
          (ts.isPropertyAccessExpression(target) && target.name.text === called)) names.add(owner);
    }
    ts.forEachChild(node, (child) => visit(child, owner, container));
  };
  visit(source);
  return [...names].sort();
};

describe('run notice anchor caller census', () => {
  it('CONTROL: finds calls but not definitions, comments or quoted names', () => {
    const d = mkTmp('ccrc-anchor-callers-');
    const calls = path.join(d, 'calls.ts');
    const quiet = path.join(d, 'quiet.ts');
    const generic = path.join(d, 'generic.ts');
    writeFileSync(calls, 'export function producer() { sendRunNoticeTx(); }\n');
    writeFileSync(generic, "export const f = () => sendRunNoticeTx<'hold'>(coord, binding, null, mail);\n");
    writeFileSync(quiet, '// sendRunNoticeTx()\nexport function sendRunNoticeTx<T>() {}\nconst name = "sendRunNoticeTx";\n');
    expect(anchorCallersOf([calls, generic, quiet]).map((p) => path.basename(p))).toEqual(['calls.ts', 'generic.ts']);
    expect(functionCallers('function one() { x.insertRunNoticeMail(); } function two() {}', 'insertRunNoticeMail')).toEqual(['one']);
    expect(functionCallers('function one() { sendRunNoticeTx(); } function sendRunNoticeTx() {}', 'sendRunNoticeTx')).toEqual(['one']);
    const extra = 'const arrow = () => x.insertRunNoticeMail(); const expr = function () { x.insertRunNoticeMail(); }; class C { method() { x.insertRunNoticeMail(); } } x.insertRunNoticeMail();';
    expect(functionCallers(extra, 'insertRunNoticeMail')).toEqual(['(module)', 'C.method', 'arrow', 'expr']);
    expect(functionCallers(extra.replaceAll('x.insertRunNoticeMail()', 'sendRunNoticeTx()'), 'sendRunNoticeTx'))
      .toEqual(['(module)', 'C.method', 'arrow', 'expr']);
    expect(functionCallers('function queueSystemMail() { return tx(db, () => sendRunNoticeTx()); }', 'sendRunNoticeTx')).toEqual(['queueSystemMail']);
    expect(functionCallers('function queueSystemMail() { return tx(db, () => { sendRunNoticeTx(); tx(db, () => sendRunNoticeTx()); }); }', 'sendRunNoticeTx'))
      .toEqual(['(anonymous)', 'queueSystemMail']);
    expect(functionCallers('function queueSystemMail() { tx(db, () => sendRunNoticeTx()); return tx(db, () => sendRunNoticeTx()); }', 'sendRunNoticeTx'))
      .toEqual(['(anonymous)', 'queueSystemMail']);
    expect(functionCallers('function queueSystemMail() { return tx(db, () => sendRunNoticeTx()); return tx(db, () => sendRunNoticeTx()); }', 'sendRunNoticeTx'))
      .toEqual(['(anonymous)']);
    expect(functionCallers('function allowed() { run(() => x.insertRunNoticeMail()); }', 'insertRunNoticeMail')).toEqual(['(anonymous)']);
    expect(functionCallers('function allowed() { const extra = () => x.insertRunNoticeMail(); }', 'insertRunNoticeMail')).toEqual(['allowed.extra']);
  });

  it('names exactly the anchor caller files in code-unit order', () => {
    expect(ANCHOR_CALLERS).toEqual([...ANCHOR_CALLERS].sort());
    expect(anchorCallersOf(ALL.filter((f) => !rel(f).startsWith('pwa/')))).toEqual(ANCHOR_CALLERS);
    expect(ANCHOR_CALLERS).not.toEqual(HELPER_CALLERS);
  });

  it('CONTROL: the list before the ledger routes joined is no longer the tree\'s, and the new list is that one with the file in code-unit order', () => {
    const tree = anchorCallersOf(ALL.filter((f) => !rel(f).startsWith('pwa/')));
    expect(tree).not.toEqual(PR_A_ANCHOR_CALLERS);
    expect([...PR_A_ANCHOR_CALLERS, 'server/src/coord/ledgersRoutes.ts'].sort()).toEqual(tree);
  });

  it('limits writer and anchor calls within the transaction helper to their two functions', () => {
    const text = readFileSync(path.join(ccrcRoot, CALLER), 'utf8');
    expect(functionCallers(text, 'insertRunNoticeMail')).toEqual(['bindRunNoticeMailTx', 'sendRunNoticeTx']);
    expect(functionCallers(text, 'sendRunNoticeTx')).toEqual(['queueRunlessNoticeTx', 'queueSystemMail']);
  });
});

// THE UNBOUND REASON WORD HAS ONE SPELLING (run notice provenance remaining, Task 2, S4). `'no-witness'` is quoted in `stall.ts`
// (`NO_WITNESS`) and nowhere else in the run notice files, and `UNBOUND_REASONS` derives the two write misses from
// `STALL_WRITE_MISSES` rather than respelling them. SCOPE: the run notice files only; a file outside it (the Overlord's authority
// witness) is not read.
const NOTICE_SCOPE = ['stall.ts', 'rundefs.ts', 'rundefsTx.ts', 'store.ts', 'landing.ts', 'landingWrites.ts', 'landingDoorsTx.ts',
  'landingControlTx.ts', 'admissionWakeTx.ts', 'turnReportTx.ts', 'briefwatch.ts', 'dispatch.ts', 'close.ts', 'abandonDeadDispatch.ts',
  'childReclaimStale.ts', 'endRequest.ts', 'reviewRelease.ts', 'runCloseRefusals.ts', 'routes.ts', 'ledgersRoutes.ts']
  .map((n) => path.join(ccrcRoot, 'server', 'src', 'coord', n)).concat(path.join(ccrcRoot, 'server', 'src', 'watch.ts'));
const quotesWord = (f: string, word: string): boolean => new RegExp(`['"\`]${word}['"\`]`).test(stallCode(f));
const quotersOf = (files: readonly string[], word: string): string[] => files.filter((f) => quotesWord(f, word)).map((f) => path.basename(f));

describe('run notice provenance: the unbound reason words are spelled once', () => {
  it("CONTROL: a producer file that quotes 'no-witness' is named; a file that does not is not", () => {
    const d = mkTmp('ccrc-no-witness-control-');
    const producer = path.join(d, 'producer.ts');
    const clean = path.join(d, 'clean.ts');
    writeFileSync(producer, "export const w = 'no-witness';\n");
    writeFileSync(clean, "import { NO_WITNESS } from './stall.js';\nexport const w = NO_WITNESS;\n");
    expect(quotersOf([producer, clean], 'no-witness')).toEqual(['producer.ts']);
  });

  it("'no-witness' is quoted only in stall.ts among the run notice files", () => {
    expect(NOTICE_SCOPE.filter((f) => !existsSync(f))).toEqual([]);
    expect(quotersOf(NOTICE_SCOPE, 'no-witness')).toEqual(['stall.ts']);
  });

  it("the Overlord's authority witness quotes 'no-witness' too, and is legitimately different: outside the scope, never read", () => {
    const other = path.join(ccrcRoot, 'server', 'src', 'coord', 'overlordAuthorityWitness.ts');
    expect(quotesWord(other, 'no-witness')).toBe(true);
    expect(NOTICE_SCOPE).not.toContain(other);
  });

  const initialiser = (text: string): string => /export const UNBOUND_REASONS\b[^;]*;/s.exec(text)?.[0] ?? '';
  const respells = (text: string): boolean => {
    const i = initialiser(text);
    return /STALL_WRITE_MISSES/.test(i) && /NO_WITNESS/.test(i) && !/['"`](run-gone|recipient-changed)['"`]/.test(i);
  };

  it('CONTROL: an initialiser that respells the misses is refused; the derived one is admitted', () => {
    expect(respells("export const UNBOUND_REASONS = ['run-gone', 'recipient-changed', NO_WITNESS] as const;")).toBe(false);
    expect(respells('export const UNBOUND_REASONS = [...STALL_WRITE_MISSES.filter((w) => w !== 1), NO_WITNESS] as const;')).toBe(true);
  });

  it("stall.ts's UNBOUND_REASONS names STALL_WRITE_MISSES and NO_WITNESS and quotes neither miss", () => {
    const text = stallCode(path.join(ccrcRoot, 'server', 'src', 'coord', 'stall.ts'));
    expect(initialiser(text)).not.toBe('');
    expect(respells(text)).toBe(true);
  });
});
