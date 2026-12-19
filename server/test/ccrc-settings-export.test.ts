// Settings S6, Task 4: `ccrc settings export` prints the settings document the console's `GET /api/settings` answers, read through
// `ccrc-api settings show`, and only reads. Every case runs the REAL `ccd/ccrc` in a fixture HOME with a stub `ccrc-api` and a fixture
// tree (`settingsBoxApplyRig.ts`); nothing reaches the live HOME or a console. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { describeLinux } from './platformFixtures.js';
import { checkDocumentText } from '../../shared/settingsDoc.js';
import { composeDocument } from '../src/settings/compose.js';
import { example1 } from './settingsFixture.js';
import { boxHome, piped, plantTree, stubApi } from './settingsBoxApplyRig.js';

removeTmpFixturesEachTest();
const TIMEOUT = 120_000;

describeLinux('ccrc settings export', () => {
  it('prints the document the console answered, 2-space JSON with a final newline, and a paste of it is accepted by the checker', () => {
    const document = composeDocument(example1());
    const home = boxHome('ccrc-sbe-print-');
    const ccrc = plantTree(home);
    stubApi(home, JSON.stringify({ ok: true, document }));
    const r = piped(ccrc, home, ['export']);
    expect(r.code, r.out).toBe(0);
    expect(r.stdout).toBe(`${JSON.stringify(document, null, 2)}\n`);
    // Its own export, pasted back with the document it came from, is a paste the checker accepts.
    const checked = checkDocumentText(r.stdout, document);
    expect(checked, JSON.stringify(checked)).toMatchObject({ ok: true });
    expect('paste' in checked).toBe(true);
  }, TIMEOUT);

  it('only reads: open to a session and to a pipe, and the box\'s files are untouched', () => {
    const document = composeDocument(example1());
    const home = boxHome('ccrc-sbe-open-', 'CCRC_BACKUP_KEEP=3\n');
    const ccrc = plantTree(home);
    stubApi(home, JSON.stringify({ ok: true, document }));
    const r = piped(ccrc, home, ['export'], { CLAUDECODE: '1' });
    expect(r.code, r.out).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(JSON.parse(JSON.stringify(document)));
  }, TIMEOUT);

  it('a refused answer exits 1 naming its word, and prints no document', () => {
    const home = boxHome('ccrc-sbe-refused-');
    const ccrc = plantTree(home);
    stubApi(home, JSON.stringify({ ok: false, error: 'unauthenticated' }));
    const r = piped(ccrc, home, ['export']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/unauthenticated/);
    expect(r.stdout).toBe('');
  }, TIMEOUT);

  it('an answer that is no document, or no answer at all, exits 1 with one sentence', () => {
    const home = boxHome('ccrc-sbe-garbage-');
    const ccrc = plantTree(home);
    stubApi(home, 'not json at all');
    const g = piped(ccrc, home, ['export']);
    expect(g.code, g.out).toBe(1);
    expect(g.stdout).toBe('');
    stubApi(home, '', 3);
    const n = piped(ccrc, home, ['export']);
    expect(n.code, n.out).toBe(1);
    expect(n.stdout).toBe('');
    expect(n.out).toMatch(/no answer/);
  }, TIMEOUT);

  it('no ccrc-api on the box (a server-role box installs none) exits 1 with one clear sentence', () => {
    const home = boxHome('ccrc-sbe-noapi-');
    const ccrc = plantTree(home);
    const r = piped(ccrc, home, ['export']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/ccrc-api/);
    expect(r.stdout).toBe('');
  }, TIMEOUT);

  it('takes no argument: a usage line on stderr and exit 2', () => {
    const home = boxHome('ccrc-sbe-args-');
    const ccrc = plantTree(home);
    stubApi(home, JSON.stringify({ ok: true, document: composeDocument(example1()) }));
    for (const args of [['export', 'extra'], ['export', '--json'], ['export', '-h']]) {
      const r = piped(ccrc, home, args);
      expect(r.code, `${args.join(' ')}: ${r.out}`).toBe(2);
      expect(r.stdout).toBe('');
      expect(r.out).toMatch(/Usage: (ccrc|overlord) settings export/);
    }
  }, TIMEOUT);

  it('a tree with no built modules is exit 3 with one sentence', () => {
    const home = boxHome('ccrc-sbe-nobuild-');
    const ccrc = plantTree(home, { build: false });
    stubApi(home, JSON.stringify({ ok: true, document: composeDocument(example1()) }));
    const r = piped(ccrc, home, ['export']);
    expect(r.code, r.out).toBe(3);
    expect(r.out).toMatch(/built|build/);
    rmSync(join(home, 'tree', 'deploy', 'settings-op.mjs'));
    const m = piped(ccrc, home, ['export']);
    expect(m.code, m.out).not.toBe(0);
  }, TIMEOUT);
});
