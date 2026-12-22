// settings-3b, Task 4 (effortless install): `ccrc settings apply <file> --box-only [--box <key>]` and the ONE
// box-settings write function it calls, `_settings_box_apply` (which S9's install step calls from its own spine, with no terminal).
// Every case runs the REAL `ccd/ccrc` in a fixture HOME, with a fixture tree whose `server/dist/shared` holds shims of the sources
// (`settingsBoxApplyRig.ts`): nothing reaches the live HOME. The operator's form runs on a pty (node-pty); the sourced function
// runs on a pipe. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { chmodSync, readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { describeLinux } from './platformFixtures.js';
import { handRepairSentence } from '../../shared/settings-write.js';
import {
  REAL_CCRC, boxHome, consoleFile, envFile, plantNodeId, plantTree, piped, readEnv, sourced, tty,
} from './settingsBoxApplyRig.js';

removeTmpFixturesEachTest();

const TIMEOUT = 180_000;
const REV = 'abcdef01';
const SLICE = 'CCRC_SESSION_SLICE_MEMORY_MAX';
const KEEP = 'CCRC_BACKUP_KEEP';
/** A token-shaped value the masker counts, never a real one. */
const NPM = `npm_${'a1B2c3D4e5'.repeat(4).slice(0, 36)}`;
const SK = `sk-${'a1B2c3D4'.repeat(5)}`;

/** An export-shaped file naming two boxes, node-1 (a server) and node-2 (a fleet box), each with a slice ceiling and a keep. */
const exportDoc = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  version: 1, revision: REV,
  boxes: { 'node-1': { role: 'server', sessionSliceMemoryMax: '6G' }, 'node-2': { role: 'fleet', sessionSliceMemoryMax: '8G' } },
  retiring: { 'node-1': { [KEEP]: '5' }, 'node-2': { [KEEP]: '7' } },
  ...over,
});
function planted(home: string, doc: Record<string, unknown>, name = 'settings.json'): string {
  const f = join(home, name);
  writeFileSync(f, `${JSON.stringify(doc, null, 2)}\n`);
  return f;
}
const consoleChanges = (home: string): Array<{ path: string; from: unknown; to: unknown }> =>
  (JSON.parse(readFileSync(consoleFile(home), 'utf8')) as { changes: Array<{ path: string; from: unknown; to: unknown }> }).changes;
const BASE_ENV = `${SLICE}=4G\n${KEEP}=3\n`;

/** A box that is node-1, with the tree planted. */
function node1(prefix: string, envText: string | null = BASE_ENV): { home: string; ccrc: string } {
  const home = boxHome(prefix, envText);
  const ccrc = plantTree(home);
  plantNodeId(home, 'node-1');
  return { home, ccrc };
}

describeLinux('ccrc settings apply --box-only: what it writes', () => {
  it('writes only the entry this box is by node id, and leaves the other box\'s keys for the console, 0600', async () => {
    const { home, ccrc } = node1('ccrc-sba-pick-');
    const f = planted(home, exportDoc());
    const r = await tty(ccrc, home, ['apply', f, '--box-only']);
    expect(r.code, r.out).toBe(0);
    expect(readEnv(home)).toBe(`${SLICE}=6G\n${KEEP}=5\n`);
    expect(r.out).toMatch(new RegExp(`${SLICE}: written: ${SLICE}=6G in ~/\\.ccrc/ccrc\\.env`));
    expect(r.out).toMatch(new RegExp(`${KEEP}: written: ${KEEP}=5 in `));
    // node-2's two box keys wait for the console, each from the default (null), in a file only its owner reads.
    expect(consoleChanges(home)).toEqual([
      { path: 'boxes.node-2.sessionSliceMemoryMax', from: null, to: '8G' },
      { path: `retiring.node-2.${KEEP}`, from: null, to: '7' },
    ]);
    expect(JSON.parse(readFileSync(consoleFile(home), 'utf8'))).toMatchObject({ version: 1 });
    expect(statSync(consoleFile(home)).mode & 0o777).toBe(0o600);
    expect(r.out).toMatch(/~\/\.ccrc\/settings-console\.json.*Edit as JSON/s);
  }, TIMEOUT);

  it('a box with no node id picks the one entry of its own role; a role of two entries refuses, naming both, and --box picks one', async () => {
    const home = boxHome('ccrc-sba-role-', `CCRC_ROLE=fleet\n${SLICE}=4G\n${KEEP}=3\n`);
    const ccrc = plantTree(home);
    const r = await tty(ccrc, home, ['apply', planted(home, exportDoc()), '--box-only']);
    expect(r.code, r.out).toBe(0);
    expect(readEnv(home)).toBe(`CCRC_ROLE=fleet\n${SLICE}=8G\n${KEEP}=7\n`);   // node-2 is the one fleet entry

    const two = boxHome('ccrc-sba-two-', `CCRC_ROLE=fleet\n${SLICE}=4G\n`);
    const ccrc2 = plantTree(two);
    const doc = exportDoc({ boxes: { 'node-a': { role: 'fleet', sessionSliceMemoryMax: '6G' }, 'node-b': { role: 'fleet', sessionSliceMemoryMax: '8G' } }, retiring: {} });
    const f = planted(two, doc);
    const refused = await tty(ccrc2, two, ['apply', f, '--box-only']);
    expect(refused.code, refused.out).toBe(1);
    expect(refused.out).toMatch(/node-a/);
    expect(refused.out).toMatch(/node-b/);
    expect(readEnv(two)).toBe(`CCRC_ROLE=fleet\n${SLICE}=4G\n`);
    const picked = await tty(ccrc2, two, ['apply', f, '--box-only', '--box', 'node-b']);
    expect(picked.code, picked.out).toBe(0);
    expect(readEnv(two)).toBe(`CCRC_ROLE=fleet\n${SLICE}=8G\n`);
    // --box must name an entry of the file.
    const none = await tty(ccrc2, two, ['apply', f, '--box-only', '--box', 'node-z']);
    expect(none.code, none.out).toBe(1);
    expect(none.out).toMatch(/node-z/);
    expect(readEnv(two)).toBe(`CCRC_ROLE=fleet\n${SLICE}=8G\n`);
  }, TIMEOUT);

  it('a box no entry names refuses, naming the entries, and writes nothing', async () => {
    const home = boxHome('ccrc-sba-nomatch-', `CCRC_ROLE=both\n${SLICE}=4G\n`);
    const ccrc = plantTree(home);
    const r = await tty(ccrc, home, ['apply', planted(home, exportDoc()), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/node-1/);
    expect(r.out).toMatch(/node-2/);
    expect(readEnv(home)).toBe(`CCRC_ROLE=both\n${SLICE}=4G\n`);
  }, TIMEOUT);

  it('a file with no revision is refused before any change, pointing to an export or the console\'s Check', async () => {
    const { home, ccrc } = node1('ccrc-sba-norev-');
    const { revision: _r, ...bare } = exportDoc() as { revision: string } & Record<string, unknown>;
    const r = await tty(ccrc, home, ['apply', planted(home, bare), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/no revision/);
    expect(r.out).toMatch(/ccrc settings export/);
    expect(r.out).toMatch(/Check/);
    expect(readEnv(home)).toBe(BASE_ENV);
    expect(existsSync(consoleFile(home))).toBe(false);
  }, TIMEOUT);

  it('F8: a project or account holding a secret-looking name or value is refused whole, pointing to the console\'s Check; the same file without it writes', async () => {
    const { home, ccrc } = node1('ccrc-sba-f8-');
    for (const extra of [
      { projects: { [NPM]: { pool: null } } },
      { accounts: { 'lane-a': { pool: SK } } },
      { projects: { 'project-a': { pool: SK } } },
    ]) {
      const r = await tty(ccrc, home, ['apply', planted(home, exportDoc(extra)), '--box-only']);
      expect(r.code, JSON.stringify(extra) + r.out).toBe(1);
      expect(r.out).toMatch(/looks like a secret/);
      expect(r.out).toMatch(/Edit as JSON/);
      expect(r.out).toMatch(/Check/);
      expect(r.out).not.toContain(NPM);
      expect(r.out).not.toContain(SK);
      expect(readEnv(home)).toBe(BASE_ENV);
      expect(existsSync(consoleFile(home))).toBe(false);
    }
    const ok = await tty(ccrc, home, ['apply', planted(home, exportDoc({ projects: { 'project-a': { pool: 'pool-a' } } })), '--box-only']);
    expect(ok.code, ok.out).toBe(0);
    expect(readEnv(home)).toBe(`${SLICE}=6G\n${KEEP}=5\n`);
    expect(consoleChanges(home).map((c) => c.path)).toContain('projects.project-a.pool');
  }, TIMEOUT);

  it('settings-3b: a secret-looking entry name is refused as a secret before the pick names the entries, and is never printed', async () => {
    const home = boxHome('ccrc-sba-secret-name-', `CCRC_ROLE=both\n${SLICE}=4G\n`);
    const ccrc = plantTree(home);
    // No entry is this box (no node id, and no entry of the role both), so the pick refuses, listing the file's entries.
    const doc = exportDoc({ boxes: { [NPM]: { role: 'fleet', sessionSliceMemoryMax: '6G' } }, retiring: {} });
    const r = await tty(ccrc, home, ['apply', planted(home, doc), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/looks like a secret/);
    expect(r.out).not.toContain(NPM);
    expect(readEnv(home)).toBe(`CCRC_ROLE=both\n${SLICE}=4G\n`);
    expect(existsSync(consoleFile(home))).toBe(false);
  }, TIMEOUT);

  it('settings-3b: a secret below one of this box\'s own keys is named by that key alone, never by its own name', async () => {
    const { home, ccrc } = node1('ccrc-sba-secret-own-');
    const doc = exportDoc({ boxes: { 'node-1': { role: 'server', sessionSliceMemoryMax: { [NPM]: '1' } } }, retiring: {} });
    const r = await tty(ccrc, home, ['apply', planted(home, doc), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/boxes\.node-1\.sessionSliceMemoryMax: secret-shape/);
    expect(r.out).not.toContain(NPM);
    expect(readEnv(home)).toBe(BASE_ENV);
  }, TIMEOUT);

  it('settings-3b: a refused file whose entry names and roles carry control text names none of them, and prints no control text', async () => {
    const home = boxHome('ccrc-sba-names-', `CCRC_ROLE=both\n${SLICE}=4G\n`);
    const ccrc = plantTree(home);
    const doc = exportDoc({
      boxes: {
        'node-2': { role: 'fleet', sessionSliceMemoryMax: '8G' },
        'evil\u001b]0;PWNED\u0007': { role: 'server', sessionSliceMemoryMax: '6G' },
        'odd-role': { role: 'fleet\u009b2J', sessionSliceMemoryMax: '6G' },
      },
      retiring: {},
    });
    const r = await tty(ccrc, home, ['apply', planted(home, doc), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/not a settings document the checker accepts/);
    expect(r.out).not.toContain('node-2');
    expect(r.out).not.toMatch(/entries are|entries of that role/);
    expect(r.out).not.toContain('PWNED');
    expect(r.out).not.toContain('\u001b]0;');
    expect(r.out).not.toContain('\u009b');
    expect(readEnv(home)).toBe(`CCRC_ROLE=both\n${SLICE}=4G\n`);
  }, TIMEOUT);

  it('settings-3b: a control character in a path the file chose is never printed raw', async () => {
    const { home, ccrc } = node1('ccrc-sba-ctl-path-');
    const r = await tty(ccrc, home, ['apply', planted(home, exportDoc({ fleet: { 'bad\u001b]0;X\u0007key': 1, 'c1\u009b2J': 1 } })), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/unknown-key/);
    expect(r.out).not.toContain('\u001b]0;');
    expect(r.out).not.toContain('\u0007');
    expect(r.out).not.toContain('\u009b');
    expect(readEnv(home)).toBe(BASE_ENV);
  }, TIMEOUT);

  // settings-3b fix round: a file the checker refuses lists no entry of the file, whatever it was refused for, because a
  // refusal may stop before the secret scan (too large) or after the first SETTINGS_DOC_MAX_PROBLEMS problems (cut off), and a
  // secret-looking name in a node id's shape would otherwise be printed by the pick's list.
  const ccrcDir = (home: string): string[] => readdirSync(join(home, '.ccrc')).sort();

  it('settings-3b: a file too large to scan is refused before any pick, and names no entry, role or secret', async () => {
    const home = boxHome('ccrc-sba-too-large-', `CCRC_ROLE=both\n${SLICE}=4G\n`);
    const ccrc = plantTree(home);
    const before = ccrcDir(home);
    // No entry is this box, so a pick would refuse, listing the file's entries; the extra string is one over the cap.
    const doc = exportDoc({ boxes: { [NPM]: { role: 'fleet', sessionSliceMemoryMax: '6G' } }, retiring: {}, projects: { 'project-a': { pool: 'x'.repeat(1025) } } });
    const r = await tty(ccrc, home, ['apply', planted(home, doc), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/too large/);
    expect(r.out).not.toContain(NPM);
    expect(r.out).not.toMatch(/\(fleet\)/);
    expect(r.out).not.toMatch(/entries are|entries of that role/);
    expect(readEnv(home)).toBe(`CCRC_ROLE=both\n${SLICE}=4G\n`);
    expect(ccrcDir(home)).toEqual(before);
    expect(existsSync(consoleFile(home))).toBe(false);
  }, TIMEOUT);

  it('settings-3b: a file whose problems are cut off after the first hundred names no entry, role or secret', async () => {
    const home = boxHome('ccrc-sba-cut-off-', `CCRC_ROLE=both\n${SLICE}=4G\n`);
    const ccrc = plantTree(home);
    const before = ccrcDir(home);
    // A hundred and twenty unknown keys come first, so the secret-looking entry name's own problem is past the cut.
    const unknown = Object.fromEntries(Array.from({ length: 120 }, (_, n) => [`notAKey${n}`, 1]));
    const doc = { version: 1, revision: REV, fleet: unknown, boxes: { [NPM]: { role: 'fleet', sessionSliceMemoryMax: '6G' } }, retiring: {} };
    const r = await tty(ccrc, home, ['apply', planted(home, doc), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/more\)/);
    expect(r.out).not.toContain(NPM);
    expect(r.out).not.toMatch(/\(fleet\)/);
    expect(r.out).not.toMatch(/entries are|entries of that role/);
    expect(readEnv(home)).toBe(`CCRC_ROLE=both\n${SLICE}=4G\n`);
    expect(ccrcDir(home)).toEqual(before);
    expect(existsSync(consoleFile(home))).toBe(false);
  }, TIMEOUT);

  it('settings-3b: any refused file names no entry or role, even when no entry is this box', async () => {
    const home = boxHome('ccrc-sba-refused-names-', `CCRC_ROLE=both\n${SLICE}=4G\n`);
    const ccrc = plantTree(home);
    const doc = exportDoc({ boxes: { 'node-x': { role: 'fleet', sessionSliceMemoryMax: '6G' } }, retiring: {}, fleet: { notAKey: 1 } });
    const r = await tty(ccrc, home, ['apply', planted(home, doc), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/fleet\.notAKey: unknown-key/);
    expect(r.out).not.toContain('node-x');
    expect(r.out).not.toMatch(/entries are|entries of that role/);
    expect(readEnv(home)).toBe(`CCRC_ROLE=both\n${SLICE}=4G\n`);
  }, TIMEOUT);

  it('any other problem refuses, naming its path and word and never a value', async () => {
    const { home, ccrc } = node1('ccrc-sba-bad-');
    const r = await tty(ccrc, home, ['apply', planted(home, exportDoc({ fleet: { notAKey: 'zz-value-9' } })), '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/fleet\.notAKey/);
    expect(r.out).toMatch(/unknown-key/);
    expect(r.out).not.toContain('zz-value-9');
    expect(readEnv(home)).toBe(BASE_ENV);
  }, TIMEOUT);

  it('a changes body is refused (the box-only form takes an export); a missing file is refused', async () => {
    const { home, ccrc } = node1('ccrc-sba-changes-');
    const body = planted(home, { version: 1, changes: [{ path: 'boxes.node-1.sessionSliceMemoryMax', from: null, to: '6G' }] });
    const r = await tty(ccrc, home, ['apply', body, '--box-only']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/changes/);
    const m = await tty(ccrc, home, ['apply', join(home, 'nothing.json'), '--box-only']);
    expect(m.code, m.out).toBe(1);
    expect(readEnv(home)).toBe(BASE_ENV);
  }, TIMEOUT);

  it('a value equal to the one the box holds writes nothing; "auto" removes a line the file layer holds, and over a derived value is no change', async () => {
    const { home, ccrc } = node1('ccrc-sba-nochange-');
    const same = await tty(ccrc, home, ['apply', planted(home, exportDoc({ boxes: { 'node-1': { sessionSliceMemoryMax: '4G' } }, retiring: { 'node-1': { [KEEP]: '3' } } })), '--box-only']);
    expect(same.code, same.out).toBe(0);
    expect(same.out).not.toMatch(/: (written|removed): /);
    expect(readEnv(home)).toBe(BASE_ENV);
    const auto = await tty(ccrc, home, ['apply', planted(home, exportDoc({ boxes: { 'node-1': { sessionSliceMemoryMax: 'auto' } }, retiring: { 'node-1': { [KEEP]: 'auto' } } })), '--box-only']);
    expect(auto.code, auto.out).toBe(0);
    expect(readEnv(home)).toBe('');
    expect(auto.out).toMatch(/removed/);
    // Now both are derived: "auto" is no change.
    const again = await tty(ccrc, home, ['apply', planted(home, exportDoc({ boxes: { 'node-1': { sessionSliceMemoryMax: 'auto' } }, retiring: { 'node-1': { [KEEP]: 'auto' } } })), '--box-only']);
    expect(again.code, again.out).toBe(0);
    expect(again.out).not.toMatch(/: (written|removed): /);
  }, TIMEOUT);

  it('a key the box\'s view calls refused gets the hand-repair line and is not written; the other keys are', async () => {
    const { home, ccrc } = node1('ccrc-sba-repair-', `${SLICE}=4G\n${KEEP}=lots-of-them\n`);
    const r = await tty(ccrc, home, ['apply', planted(home, exportDoc()), '--box-only']);
    expect(r.code, r.out).toBe(0);
    expect(r.out.replace(/\n/g, ' ')).toContain(handRepairSentence(KEEP));
    expect(r.out).not.toContain('lots-of-them');
    expect(readEnv(home)).toBe(`${SLICE}=6G\n${KEEP}=lots-of-them\n`);
  }, TIMEOUT);

  it('a key the view cannot measure gets the skip line and nothing is written for it', async () => {
    const { home, ccrc } = node1('ccrc-sba-skip-');
    chmodSync(envFile(home), 0o000);
    try {
      const r = await tty(ccrc, home, ['apply', planted(home, exportDoc()), '--box-only']);
      expect(r.code, r.out).toBe(0);
      expect(r.out).toMatch(new RegExp(`${SLICE}: .*not measured`));
      expect(r.out).toMatch(new RegExp(`${KEEP}: .*not measured`));
      expect(r.out).not.toMatch(/: (written|removed|unmeasured|moved|bad-value): /);
    } finally { chmodSync(envFile(home), 0o600); }
    expect(readEnv(home)).toBe(BASE_ENV);
  }, TIMEOUT);

  it('a refusal of one key sets the rc to 1 after every line ran, and never undoes an earlier one', async () => {
    const { home, ccrc } = node1('ccrc-sba-rc-');
    const r = await tty(ccrc, home, ['apply', planted(home, exportDoc({ retiring: { 'node-1': { [KEEP]: '99999' } } })), '--box-only']);   // inside the envelope, past the check's 9999
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(new RegExp(`${KEEP}: bad-value: `));
    expect(readEnv(home)).toBe(`${SLICE}=6G\n${KEEP}=3\n`);
  }, TIMEOUT);
});

describeLinux('ccrc settings apply --box-only: each key is guarded by its own --expect', () => {
  it('a value that moved between the box\'s read and the write answers moved, and the file keeps the hand edit', () => {
    const { home, ccrc } = node1('ccrc-sba-moved-', `${SLICE}=4G\n`);
    const f = planted(home, exportDoc({ retiring: {} }));
    // The plan reads the view once, and the core reads it again at the write: the first read is held stale, the hand edit lands
    // between them, and the second is the real one.
    const call = [
      'STALE="$(_settings_file_json)"',
      `printf '%s\\n' '${SLICE}=5G' > "$HOME/.ccrc/ccrc.env"`,
      'eval "_real_file_json() $(declare -f _settings_file_json | tail -n +2)"',
      '_settings_file_json() { if [ ! -e "$HOME/stale-used" ]; then : > "$HOME/stale-used"; printf "%s" "$STALE"; else _real_file_json; fi; }',
      `_settings_box_apply ${JSON.stringify(f)}; echo "rc=$?"`,
    ].join('; ');
    const r = sourced(ccrc, home, call);
    expect(r.stdout, r.out).toMatch(new RegExp(`${SLICE}: moved: `));
    expect(r.stdout).toMatch(/rc=1/);
    expect(readEnv(home)).toBe(`${SLICE}=5G\n`);
  }, TIMEOUT);
});

describeLinux('ccrc settings apply: the arguments and the guards', () => {
  it('without --box-only it points to the console and exits 2, writing nothing', async () => {
    const { home, ccrc } = node1('ccrc-sba-whole-');
    const f = planted(home, exportDoc());
    const r = await tty(ccrc, home, ['apply', f]);
    expect(r.code, r.out).toBe(2);
    expect(r.out).toMatch(/Edit as JSON/);
    expect(r.out).toMatch(/--box-only/);
    expect(readEnv(home)).toBe(BASE_ENV);
    for (const args of [['apply', '--box-only'], ['apply', f, f, '--box-only'], ['apply', f, '--box-only', '--bogus'], ['apply', f, '--box-only', '--box']]) {
      const u = await tty(ccrc, home, args);
      expect(u.code, `${args.join(' ')}: ${u.out}`).toBe(2);
    }
    expect(readEnv(home)).toBe(BASE_ENV);
  }, TIMEOUT);

  it('is the operator\'s: refused inside a Claude Code session, with no terminal and in a cc-* pane, writing nothing', async () => {
    const { home, ccrc } = node1('ccrc-sba-guard-');
    const f = planted(home, exportDoc());
    const s = await tty(ccrc, home, ['apply', f, '--box-only'], { CLAUDECODE: '1' });
    expect(s.code, s.out).not.toBe(0);
    expect(s.out).toMatch(/'(ccrc|overlord) settings apply' is the operator's.*CLAUDECODE is set/);
    const p = piped(ccrc, home, ['apply', f, '--box-only']);
    expect(p.code, p.out).not.toBe(0);
    expect(p.out).toMatch(/'(ccrc|overlord) settings apply' is the operator's.*not a terminal/);
    writeFileSync(join(home, 'tmux-session'), 'cc-lane-a-demo\n');
    const c = await tty(ccrc, home, ['apply', f, '--box-only'], { TMUX_PANE: '%7' });
    expect(c.code, c.out).not.toBe(0);
    expect(c.out).toMatch(/a fleet session's pane \(cc-lane-a-demo\)/);
    expect(readEnv(home)).toBe(BASE_ENV);
    expect(existsSync(consoleFile(home))).toBe(false);
  }, TIMEOUT);

  it('a tree with no built modules is exit 3 with one sentence, and nothing is written', async () => {
    const home = boxHome('ccrc-sba-nobuild-', BASE_ENV);
    const ccrc = plantTree(home, { build: false });
    plantNodeId(home, 'node-1');
    const r = await tty(ccrc, home, ['apply', planted(home, exportDoc()), '--box-only']);
    expect(r.code, r.out).not.toBe(0);
    expect(r.out).toMatch(/built|build/);
    expect(readEnv(home)).toBe(BASE_ENV);
  }, TIMEOUT);
});

describeLinux('_settings_box_apply: the one write function, with no guard of its own (S9\'s path)', () => {
  it('called sourced with no terminal, it writes this box\'s keys and leaves the rest in the console file', () => {
    const { home, ccrc } = node1('ccrc-sba-sourced-');
    const f = planted(home, exportDoc());
    const r = sourced(ccrc, home, `_settings_box_apply ${JSON.stringify(f)}; echo "rc=$?"`);
    expect(r.stdout, r.out).toMatch(new RegExp(`${SLICE}: written: `));
    expect(r.stdout).toMatch(/rc=0/);
    expect(readEnv(home)).toBe(`${SLICE}=6G\n${KEEP}=5\n`);
    expect(consoleChanges(home)).toHaveLength(2);
  }, TIMEOUT);

  it('does not call the operator guard, and the plain `settings set` still does (the split changes no guard)', () => {
    const src = readFileSync(REAL_CCRC, 'utf8');
    const body = (name: string): string => {
      const m = new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?\\n\\}\\n`, 'm').exec(src);
      expect(m, name).not.toBeNull();
      return m![0];
    };
    expect(body('_settings_box_apply')).not.toMatch(/_ccrc_operator_only|_ccrc_session_refuse|_settings_set\b[^_]/);
    expect(body('_settings_set_core')).not.toMatch(/_ccrc_operator_only|_ccrc_session_refuse/);
    expect(body('_settings_set')).toMatch(/_ccrc_operator_only "settings set"/);
    expect(body('_settings_apply')).toMatch(/_ccrc_operator_only "settings apply"/);
  });

  it('a second run of the same file after a first is unchanged: nothing more is written', () => {
    const { home, ccrc } = node1('ccrc-sba-twice-');
    const f = planted(home, exportDoc());
    sourced(ccrc, home, `_settings_box_apply ${JSON.stringify(f)}`);
    const after = readEnv(home);
    const r = sourced(ccrc, home, `_settings_box_apply ${JSON.stringify(f)}; echo "rc=$?"`);
    expect(r.stdout).toMatch(/rc=0/);
    expect(r.stdout).not.toMatch(/: written: /);
    expect(readEnv(home)).toBe(after);
  }, TIMEOUT);
});
