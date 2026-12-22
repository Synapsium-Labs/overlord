// Settings S5 (effortless install, `settings-3`): `ccrc settings set <KEY> <VALUE>` and `ccrc settings set <KEY> --unset`, each
// with `[--expect <old>] [--from console]`, the one writer of a ccrc setting's line in ~/.ccrc/ccrc.env. Every case runs the REAL
// `bash ccd/ccrc settings set …` in a mkTmp fixture HOME with a contained environment: nothing here reaches the live HOME, a
// manager, a network or a real tmux. The plain form is the operator's (`_ccrc_operator_only`), so every run that should get past
// its guards runs on a pty (node-pty); the console's form (`--from console`, D-9652) skips only the terminal test, so it runs on a
// pipe. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, lstatSync, writeFileSync, chmodSync, symlinkSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pty from 'node-pty';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { ccrcContainedEnv } from './ccrcContainment.js';
import { assertNoRealTool } from './containedTools.js';
import { ccrcSettingsNames } from './ccrcSettingsLine.js';
import { describeLinux } from './platformFixtures.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { BOX_SETTING_SPECS } from '../../shared/api.js';

removeTmpFixturesEachTest();

const here = path.dirname(fileURLToPath(import.meta.url));
const CCRC = path.resolve(here, '..', '..', 'ccd', 'ccrc');
const SRC = readFileSync(CCRC, 'utf8');
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
const FLOCK = spawnSync('bash', ['-c', 'command -v flock'], { encoding: 'utf8' }).stdout.trim();

interface Result { code: number; out: string; stdout: string }

/** A fixture box: ~/.ccrc made, and ccrc.env planted when `envText` is given. */
function box(prefix: string, envText: string | null = null): string {
  const home = mkTmp(prefix);
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  mkdirSync(join(home, 'tmp'), { recursive: true });
  if (envText !== null) { writeFileSync(join(home, '.ccrc', 'ccrc.env'), envText); chmodSync(join(home, '.ccrc', 'ccrc.env'), 0o600); }
  return home;
}
const envFile = (home: string): string => join(home, '.ccrc', 'ccrc.env');
const readEnv = (home: string): string | null => (existsSync(envFile(home)) ? readFileSync(envFile(home), 'utf8') : null);

/** The environment of a case: contained, no session, no pane, every ccrc setting unset, TMPDIR inside the fixture, and, when the
 *  case plants `<home>/tmux-session`, a tmux that answers the pane guard's one read with it. */
function envOf(home: string, extra: Record<string, string> = {}): Record<string, string> {
  const e = ccrcContainedEnv(home, process.env, { managers: true, curl: 'poison' });
  for (const k of [...(ccrcSettingsNames(SRC) ?? []), 'CCRC_EXPOSURE_FILE', 'CLAUDECODE', 'TMUX', 'TMUX_PANE']) delete e[k];
  e['TMPDIR'] = join(home, 'tmp');
  const session = join(home, 'tmux-session');
  if (existsSync(session)) {
    writeFileSync(join(home, '.local', 'bin', 'tmux'), '#!/bin/sh\n'
      + '[ "$1 $2 $3 $4 $5" = "display-message -p -t %7 #S" ] || { echo "fixture tmux: $*" >&2; exit 90; }\n'
      + `cat ${JSON.stringify(session)}\n`, { mode: 0o755 });
  }
  assertNoRealTool(e, home);
  return { ...(e as Record<string, string>), ...extra };
}

/** `ccrc settings <args>` with stdin a pipe: the shape a session's tool, and the agent's op, has. */
function piped(home: string, args: string[], extra: Record<string, string> = {}): Result {
  const r = spawnSyncGroup(BASH, [CCRC, 'settings', ...args], { env: envOf(home, extra), encoding: 'utf8', input: '', timeout: 60_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
}
/** `ccrc settings <args>` on a real terminal (node-pty), the operator's shape. A pty merges the two streams. */
function tty(home: string, args: string[], extra: Record<string, string> = {}): Promise<Result> {
  const p = pty.spawn(BASH, [CCRC, 'settings', ...args], { name: 'xterm-color', cols: 400, rows: 60, cwd: home, env: envOf(home, extra) });
  return new Promise<Result>((resolve) => {
    let out = '';
    const t = setTimeout(() => { p.kill(); resolve({ code: -1, out, stdout: out }); }, 60_000);
    p.onData((d) => { out += d; });
    p.onExit(({ exitCode }) => { clearTimeout(t); const o = out.replace(/\r/g, ''); resolve({ code: exitCode, out: o, stdout: o }); });
  });
}
const leftovers = (home: string): string[] => readdirSync(join(home, '.ccrc')).filter((n) => n.startsWith('ccrc.env.') || n.includes('.tmp.'));

const TIMEOUT = 120_000;

describe('the closed list: BOX_SETTINGS_TABLE\'s value rows less family testbox, read from the table', () => {
  it('the keys `settings set` accepts are exactly the L0 mirror\'s value rows outside family testbox', () => {
    const want = Object.entries(BOX_SETTING_SPECS).filter(([, s]) => s.cls === 'value' && s.family !== 'testbox').map(([k]) => k).sort();
    // The verb's own predicate, asked of every ccrc setting in one sourced shell (the dispatch is skipped: `$0` is not the file).
    const r = spawnSync(BASH, ['-c', '. "$1"; for k in "${CCRC_SETTINGS[@]}"; do _settings_settable "$k" && printf "%s\\n" "$k"; done', 'sourced', CCRC],
      { env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: mkTmp('ccrc-settings-set-list-') }, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim().split('\n').sort()).toEqual(want);
    expect(want.length).toBeGreaterThan(40);
  });
});

describeLinux('ccrc settings set: what it writes (S5 Task 1)', () => {
  it('a key outside the closed list is refused by name, and the file is unchanged', async () => {
    const before = '# a comment\nOTHER=1\n';
    const home = box('ccrc-settings-set-closed-', before);
    // The two test box keys come from the table, not as literals: testbox-pins.test.ts counts every file that names one, and
    // this file only shows the verb refusing them.
    const testbox = Object.entries(BOX_SETTING_SPECS).filter(([, s]) => s.family === 'testbox');
    const tbOmit = testbox.find(([, s]) => s.cls === 'omit')?.[0] ?? '';
    const tbValue = testbox.find(([, s]) => s.cls === 'value')?.[0] ?? '';
    expect([tbOmit, tbValue], 'the table holds an omit row and a value row of family testbox').not.toContain('');
    for (const [key, word] of [
      ['CCRC_AUTH', /CCRC_AUTH is not one of ccrc's settings/],           // not in the table at all
      ['CCRC_GRAPH_STORE', /CCRC_GRAPH_STORE is an is-set setting/],      // class is-set
      ['CCRC_RELEASE_BASE_URL', /CCRC_RELEASE_BASE_URL is an origin setting/],   // class origin
      [tbOmit, /test box/],                                               // class omit, family testbox
      [tbValue, /test box/],                                              // a value row of family testbox (D-9654)
    ] as const) {
      const r = await tty(home, ['set', key, '5']);
      expect(r.code, r.out).toBe(1);
      expect(r.out, key).toMatch(/^not-settable: /m);
      expect(r.out, key).toMatch(word);
      expect(readEnv(home), key).toBe(before);
    }
  }, TIMEOUT);

  it('a value its check refuses is refused in `_set_says`\'s words, never echoing the value, and the file is unchanged', async () => {
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-bad-', before);
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', 'lots-of-them']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/^bad-value: CCRC_BACKUP_KEEP: a whole number from 0 to 9999; nothing was written/m);
    expect(r.out).not.toContain('lots-of-them');
    expect(readEnv(home)).toBe(before);
    // A value that passes its check but that the box's view cannot record (the envelope, `_set_fits`) is refused too: the console
    // could never read it back.
    const w = await tty(home, ['set', 'CCRC_SESSION_SLICE_MEMORY_MAX', 'infinity']);
    expect(w.code, w.out).toBe(1);
    expect(w.out).toMatch(/^bad-value: CCRC_SESSION_SLICE_MEMORY_MAX: /m);
    expect(readEnv(home)).toBe(before);
  }, TIMEOUT);

  it('a good value replaces the key\'s line in place and keeps the comment above it', async () => {
    const home = box('ccrc-settings-set-replace-', '# how many backups to keep\nCCRC_BACKUP_KEEP=3\nOTHER=1\n');
    const ino = statSync(envFile(home)).ino;
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '5']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^written: CCRC_BACKUP_KEEP=5 in ~\/\.ccrc\/ccrc\.env/m);
    expect(readEnv(home)).toBe('# how many backups to keep\nCCRC_BACKUP_KEEP=5\nOTHER=1\n');
    // Temp and rename: a new inode, the mode kept, no copy left beside it.
    expect(statSync(envFile(home)).ino).not.toBe(ino);
    expect(statSync(envFile(home)).mode & 0o777).toBe(0o600);
    expect(leftovers(home)).toEqual([]);
  }, TIMEOUT);

  it('a second line naming the key is dropped, so one line answers', async () => {
    const home = box('ccrc-settings-set-dup-', 'CCRC_BACKUP_KEEP=3\n# later\nCCRC_BACKUP_KEEP=4\n');
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '6']);
    expect(r.code, r.out).toBe(0);
    expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=6\n# later\n');
  }, TIMEOUT);

  it('a key no line names is appended, after a last line that had no newline', async () => {
    const home = box('ccrc-settings-set-append-', '# box settings\nOTHER=1');
    const r = await tty(home, ['set', 'CCRC_USAGE_SWEEP_DAYS', '9']);
    expect(r.code, r.out).toBe(0);
    expect(readEnv(home)).toBe('# box settings\nOTHER=1\nCCRC_USAGE_SWEEP_DAYS=9\n');
  }, TIMEOUT);

  it('a line the line above would swallow (a backslash at its end, an open quote) does not read back: unmeasured, the file unchanged', async () => {
    // Review 6418 F1: systemd's EnvironmentFile= carries a line that ends in a backslash, or leaves a quote open, on into the
    // next one, so a line appended after it joins that line's value. The verb reads the rewritten file with the same reader
    // before the rename; a key that does not read back as the value written refuses, and the file is left as it was.
    for (const before of ['CCRC_PROJECTS_ROOT=/x \\\n', 'OTHER="a\n', 'OTHER=1 \\']) {
      const home = box('ccrc-settings-set-swallow-', before);
      const ino = statSync(envFile(home)).ino;
      const r = await tty(home, ['set', 'CCRC_VERSIONS_KEEP', '5']);
      expect(r.code, `${JSON.stringify(before)}: ${r.out}`).toBe(1);
      expect(r.out, JSON.stringify(before)).toMatch(/^unmeasured: CCRC_VERSIONS_KEEP would not read back from the rewritten ~\/\.ccrc\/ccrc\.env /m);
      expect(readEnv(home), JSON.stringify(before)).toBe(before);
      expect(statSync(envFile(home)).ino).toBe(ino);
      expect(leftovers(home)).toEqual([]);
    }
  }, TIMEOUT);

  it('a line it would replace or drop that ends in a backslash, with a line after it, refuses unmeasured: no other key comes to life', async () => {
    // Review 6428 F1: the key's first line ends in a backslash, so systemd reads the next line as part of its value, and the
    // later duplicate is the one the reader takes. Replacing the first line (set) or dropping it (unset) would make the
    // swallowed line, here another setting, a live line of its own; the verb refuses, and the file is left as it was.
    const before = 'CCRC_BACKUP_KEEP=3\\\nCCRC_VERSIONS_KEEP=7\nCCRC_BACKUP_KEEP=5\n';
    const forms: Array<['tty' | 'piped', string[]]> = [
      ['tty', ['set', 'CCRC_BACKUP_KEEP', '4']],
      ['tty', ['set', 'CCRC_BACKUP_KEEP', '--unset']],
      ['piped', ['set', 'CCRC_BACKUP_KEEP', '4', '--expect', '5', '--from', 'console']],
      ['piped', ['set', 'CCRC_BACKUP_KEEP', '--unset', '--expect', '5', '--from', 'console']],
    ];
    for (const [kind, args] of forms) {
      const home = box('ccrc-settings-set-carry-', before);
      const ino = statSync(envFile(home)).ino;
      const r = kind === 'tty' ? await tty(home, args) : piped(home, args);
      expect(r.code, `${args.join(' ')}: ${r.out}`).toBe(1);
      expect(r.stdout, args.join(' ')).toMatch(/^unmeasured: a line naming CCRC_BACKUP_KEEP in ~\/\.ccrc\/ccrc\.env ends in a backslash, .*nothing was written$/m);
      expect(readEnv(home), args.join(' ')).toBe(before);
      expect(statSync(envFile(home)).ino).toBe(ino);
      expect(leftovers(home)).toEqual([]);
    }
  }, 2 * TIMEOUT);

  it('a ccrc.env with no write bit for its owner is refused unmeasured when a write would replace it; unchanged still answers', async () => {
    // Review 6428 F5: a rename replaces a read-only file as readily as any other, so the verb refuses instead.
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-readonly-', before);
    chmodSync(envFile(home), 0o400);
    const ino = statSync(envFile(home)).ino;
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '5']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/^unmeasured: the settings file ~\/\.ccrc\/ccrc\.env is read-only /m);
    expect(readEnv(home)).toBe(before);
    expect(statSync(envFile(home)).ino).toBe(ino);
    expect(statSync(envFile(home)).mode & 0o777).toBe(0o400);
    expect(leftovers(home)).toEqual([]);
    const same = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '3']);
    expect(same.code, same.out).toBe(0);
    expect(same.out).toMatch(/^unchanged: /m);
  }, TIMEOUT);

  it('a value the view calls refused cannot be compared by --expect; the plain form on a terminal repairs it', async () => {
    // The coordinator's call 6658: comparing a refused value's raw text would put that text on the wire (it may be a secret
    // pasted into a non-secret key), so the console's form answers unmeasured, and the terminal's plain form is the repair.
    const before = 'CCRC_BACKUP_KEEP=abc\n';
    const home = box('ccrc-settings-set-refused-', before);
    for (const expect_ of ['abc', '7']) {
      const e = piped(home, ['set', 'CCRC_BACKUP_KEEP', '9', '--expect', expect_, '--from', 'console']);
      expect(e.code, e.out).toBe(1);
      expect(e.stdout).toMatch(/^unmeasured: CCRC_BACKUP_KEEP: .*--expect cannot be compared \(a refused value is repaired by the plain form, on a terminal\)/);
      expect(e.stdout).not.toContain('abc');
      expect(readEnv(home)).toBe(before);
    }
    const w = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '9']);
    expect(w.code, w.out).toBe(0);
    expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=9\n');
  }, TIMEOUT);

  it('keeps the mode of a file that is not 0600: a 0640 file stays 0640', async () => {
    const home = box('ccrc-settings-set-mode-', 'CCRC_BACKUP_KEEP=3\n');
    chmodSync(envFile(home), 0o640);
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '5']);
    expect(r.code, r.out).toBe(0);
    expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=5\n');
    expect(statSync(envFile(home)).mode & 0o777).toBe(0o640);
  }, TIMEOUT);

  it('a ccrc.env that is a symlink is refused unmeasured: the link stays a link and its target is unchanged', async () => {
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-link-');
    const real = join(home, 'real.env');
    writeFileSync(real, before);
    chmodSync(real, 0o600);
    symlinkSync(real, envFile(home));
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '5']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/^unmeasured: the settings file ~\/\.ccrc\/ccrc\.env is a symlink/m);
    expect(lstatSync(envFile(home)).isSymbolicLink()).toBe(true);
    expect(readFileSync(real, 'utf8')).toBe(before);
    expect(leftovers(home)).toEqual([]);
  }, TIMEOUT);

  it('a sized.env line the reader cannot decide refuses no write to ccrc.env alone; an --expect compared over it is unmeasured', async () => {
    // Review 6418 F4: the measure before the write, and the read-back after it, read ccrc.env alone, since the write touches
    // nothing else. An --expect is compared with the file layer, which reads sized.env below ccrc.env, so there a line it
    // cannot decide (an empty value, an open quote, a file it cannot read) answers unmeasured and writes nothing. An unset
    // then says the view will read the key unmeasured, never that the layer below answers again (review 6428 F4).
    for (const [sized, mode] of [['CCRC_SESSION_SLICE_MEMORY_MAX=\n', 0o600], ['CCRC_SESSION_SLICE_MEMORY_MAX="20G\n', 0o600], ['CCRC_SESSION_SLICE_MEMORY_MAX=20G\n', 0o000]] as const) {
      const home = box('ccrc-settings-set-sized-', 'OTHER=1\n');
      writeFileSync(join(home, '.ccrc', 'sized.env'), sized);
      chmodSync(join(home, '.ccrc', 'sized.env'), mode);
      const e = piped(home, ['set', 'CCRC_SESSION_SLICE_MEMORY_MAX', '24G', '--expect', '20G', '--from', 'console']);
      expect(e.code, `${JSON.stringify(sized)}: ${e.out}`).toBe(1);
      expect(e.stdout).toMatch(/^unmeasured: CCRC_SESSION_SLICE_MEMORY_MAX: .*--expect cannot be compared/);
      expect(readEnv(home)).toBe('OTHER=1\n');
      const w = await tty(home, ['set', 'CCRC_SESSION_SLICE_MEMORY_MAX', '24G']);
      expect(w.code, `${JSON.stringify(sized)}: ${w.out}`).toBe(0);
      expect(w.out).toMatch(/^written: CCRC_SESSION_SLICE_MEMORY_MAX=24G /m);
      expect(readEnv(home)).toBe('OTHER=1\nCCRC_SESSION_SLICE_MEMORY_MAX=24G\n');
      const unsetSays = /^removed: CCRC_SESSION_SLICE_MEMORY_MAX from ~\/\.ccrc\/ccrc\.env, but the layer below it cannot answer \(CCRC_SESSION_SLICE_MEMORY_MAX cannot be measured: ~\/\.ccrc\/sized\.env .*\), so the box's view will read the key unmeasured until that is fixed /m;
      const u = await tty(home, ['set', 'CCRC_SESSION_SLICE_MEMORY_MAX', '--unset']);
      expect(u.code, u.out).toBe(0);
      expect(u.out).toMatch(unsetSays);
      expect(u.out).not.toContain('answers again');
      expect(readEnv(home)).toBe('OTHER=1\n');
      writeFileSync(envFile(home), 'OTHER=1\nCCRC_SESSION_SLICE_MEMORY_MAX=24G\n');
      const c = piped(home, ['set', 'CCRC_SESSION_SLICE_MEMORY_MAX', '--unset', '--expect', '24G', '--from', 'console']);
      expect(c.code, c.out).toBe(0);
      expect(c.stdout).toMatch(unsetSays);
      expect(readEnv(home)).toBe('OTHER=1\n');
    }
  }, 2 * TIMEOUT);

  it('a box with no ccrc.env gets one holding the line, mode 0600', async () => {
    const home = box('ccrc-settings-set-fresh-');
    const r = await tty(home, ['set', 'CCRC_ADMIN_MERGE', 'off']);
    expect(r.code, r.out).toBe(0);
    expect(readEnv(home)).toBe('CCRC_ADMIN_MERGE=off\n');
    expect(statSync(envFile(home)).mode & 0o777).toBe(0o600);
  }, TIMEOUT);

  it('the same value again writes nothing and says unchanged', async () => {
    const home = box('ccrc-settings-set-same-', 'CCRC_BACKUP_KEEP=5\n');
    const ino = statSync(envFile(home)).ino;
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '5']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^unchanged: /m);
    expect(statSync(envFile(home)).ino).toBe(ino);
  }, TIMEOUT);

  it('--unset removes only the key\'s line and keeps the comment above it', async () => {
    const home = box('ccrc-settings-set-unset-', '# how many backups to keep\nCCRC_BACKUP_KEEP=3\nOTHER=1\n');
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '--unset']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^removed: CCRC_BACKUP_KEEP/m);
    expect(readEnv(home)).toBe('# how many backups to keep\nOTHER=1\n');
  }, TIMEOUT);

  it('--unset on a file that does not name the key, or on no file, is a no-op', async () => {
    const before = '# nothing here\nOTHER=1\n';
    const home = box('ccrc-settings-set-unset-none-', before);
    const ino = statSync(envFile(home)).ino;
    const r = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '--unset']);
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^unchanged: /m);
    expect(readEnv(home)).toBe(before);
    expect(statSync(envFile(home)).ino).toBe(ino);
    const bare = box('ccrc-settings-set-unset-nofile-');
    const b = await tty(bare, ['set', 'CCRC_BACKUP_KEEP', '--unset']);
    expect(b.code, b.out).toBe(0);
    expect(readEnv(bare)).toBe(null);
  }, TIMEOUT);

  it('--expect that differs from what the box\'s view reads is refused `moved`, and nothing is written', async () => {
    const before = 'CCRC_USAGE_SWEEP_DAYS=8\n';
    const home = box('ccrc-settings-set-moved-', before);
    const r = await tty(home, ['set', 'CCRC_USAGE_SWEEP_DAYS', '9', '--expect', '7']);
    expect(r.code, r.out).toBe(1);
    expect(r.out).toMatch(/^moved: CCRC_USAGE_SWEEP_DAYS/m);
    expect(readEnv(home)).toBe(before);
    const u = await tty(home, ['set', 'CCRC_USAGE_SWEEP_DAYS', '--unset', '--expect', '7']);
    expect(u.out).toMatch(/^moved: /m);
    expect(readEnv(home)).toBe(before);
    // The value the view reads, from the file or from the default below it, is what --expect names.
    const ok = await tty(home, ['set', 'CCRC_USAGE_SWEEP_DAYS', '9', '--expect', '8']);
    expect(ok.code, ok.out).toBe(0);
    expect(readEnv(home)).toBe('CCRC_USAGE_SWEEP_DAYS=9\n');
    const fresh = box('ccrc-settings-set-expect-default-', 'OTHER=1\n');
    const d = await tty(fresh, ['set', 'CCRC_USAGE_SWEEP_DAYS', '9', '--expect', '7']);   // 7: the setting's built-in default
    expect(d.code, d.out).toBe(0);
    expect(readEnv(fresh)).toBe('OTHER=1\nCCRC_USAGE_SWEEP_DAYS=9\n');
  }, TIMEOUT);

  it('holds ~/.ccrc/update.lock: with another holder it refuses `busy` and writes nothing', async () => {
    expect(FLOCK, 'flock is not on PATH').not.toBe('');
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-lock-', before);
    const lock = join(home, '.ccrc', 'update.lock');
    // A holder that keeps the lock while the verb runs: `flock <lock> <cmd>` runs the verb as its child.
    const p = pty.spawn(FLOCK, [lock, BASH, CCRC, 'settings', 'set', 'CCRC_BACKUP_KEEP', '5'],
      { name: 'xterm-color', cols: 200, rows: 20, cwd: home, env: envOf(home) });
    const held = await new Promise<Result>((resolve) => {
      let out = '';
      p.onData((d) => { out += d; });
      p.onExit(({ exitCode }) => resolve({ code: exitCode, out, stdout: out }));
    });
    // flock(1) holds the lock on its own open of the file, so the verb's `flock -n` on a fresh open of it is refused.
    expect(held.code, held.out).toBe(1);
    expect(held.out).toMatch(/^busy: /m);
    expect(readEnv(home)).toBe(before);
  }, TIMEOUT);
});

describeLinux('ccrc settings set: the operator\'s, with one door for the console (D-9652)', () => {
  it('the plain form refuses inside a Claude Code session, in a cc-* pane and with no terminal, writing nothing', async () => {
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-guards-', before);
    const s = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '5'], { CLAUDECODE: '1' });
    expect(s.code, s.out).not.toBe(0);
    expect(s.out).toMatch(/'(ccrc|overlord) settings set' is the operator's.*CLAUDECODE is set/);
    const n = piped(home, ['set', 'CCRC_BACKUP_KEEP', '5']);
    expect(n.code, n.out).not.toBe(0);
    expect(n.out).toMatch(/stdin here is not a terminal/);
    writeFileSync(join(home, 'tmux-session'), 'cc-lane-a-demo\n');
    const p = await tty(home, ['set', 'CCRC_BACKUP_KEEP', '5'], { TMUX_PANE: '%7' });
    expect(p.code, p.out).not.toBe(0);
    expect(p.out).toMatch(/a fleet session's pane \(cc-lane-a-demo\)/);
    expect(readEnv(home)).toBe(before);
  }, TIMEOUT);

  it('--from console refuses inside a session and in a cc-* pane, but not without a terminal', async () => {
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-console-', before);
    const s = piped(home, ['set', 'CCRC_BACKUP_KEEP', '5', '--expect', '3', '--from', 'console'], { CLAUDECODE: '1' });
    expect(s.code, s.out).not.toBe(0);
    expect(s.out).toMatch(/CLAUDECODE is set/);
    writeFileSync(join(home, 'tmux-session'), 'cc-lane-a-demo\n');
    const p = piped(home, ['set', 'CCRC_BACKUP_KEEP', '5', '--expect', '3', '--from', 'console'], { TMUX_PANE: '%7' });
    expect(p.code, p.out).not.toBe(0);
    expect(p.out).toMatch(/a fleet session's pane/);
    expect(readEnv(home)).toBe(before);
    const ok = piped(home, ['set', 'CCRC_BACKUP_KEEP', '5', '--expect', '3', '--from', 'console']);
    expect(ok.code, ok.out).toBe(0);
    expect(ok.stdout).toMatch(/^written: /m);
    expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=5\n');
    const un = piped(home, ['set', 'CCRC_BACKUP_KEEP', '--unset', '--expect', '5', '--from', 'console']);
    expect(un.code, un.out).toBe(0);
    expect(readEnv(home)).toBe('');
  }, TIMEOUT);

  it('--from console without --expect is refused, and nothing is written', () => {
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-console-noexpect-', before);
    for (const args of [['set', 'CCRC_BACKUP_KEEP', '5', '--from', 'console'], ['set', 'CCRC_BACKUP_KEEP', '--unset', '--from', 'console']]) {
      const r = piped(home, args);
      expect(r.code, r.out).not.toBe(0);
      expect(r.out).toMatch(/settings set --from console' needs --expect/);
      expect(readEnv(home)).toBe(before);
    }
  }, TIMEOUT);

  it('the console\'s outcome words reach stdout alone (the op drops stderr): moved, not-settable, bad-value', () => {
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-console-words-', before);
    expect(piped(home, ['set', 'CCRC_BACKUP_KEEP', '5', '--expect', '4', '--from', 'console']).stdout).toMatch(/^moved: /);
    expect(piped(home, ['set', 'CCRC_GRAPH_STORE', '5', '--expect', '4', '--from', 'console']).stdout).toMatch(/^not-settable: /);
    expect(piped(home, ['set', 'CCRC_BACKUP_KEEP', 'x', '--expect', '3', '--from', 'console']).stdout).toMatch(/^bad-value: /);
    expect(readEnv(home)).toBe(before);
  }, TIMEOUT);

  it('--expect compares the file layer, never the process environment: a hand edit of ccrc.env answers moved for the updates keys too', () => {
    // Review 6418 F2, the coordinator's call 6623 (D-9962): the bare view reads the six updates-family keys environment first, as
    // a process the service started holds them, so a hand edit of ccrc.env since would not move it. The write rewrites the
    // file, so the compare reads the same layer: ccrc.env, else the layers below it.
    const vals: Record<string, readonly [string, string, string]> = {   // [ccrc.env, the environment, the value to write]
      CCRC_BACKUP_KEEP: ['7', '5', '9'], CCRC_BACKUP_DATA_KEEP: ['7', '5', '9'], CCRC_VERSIONS_KEEP: ['7', '5', '9'],
      CCRC_UPDATE_HEALTH_S: ['70', '50', '120'], CCRC_UPDATE_DEADLINE_MS: ['700000', '500000', '900000'],
      CCRC_MODELS_ADVANCE_BUDGET_S: ['70', '50', '90'],
    };
    const keys = Object.entries(BOX_SETTING_SPECS).filter(([, s]) => s.family === 'updates' && s.cls === 'value').map(([k]) => k).sort();
    expect(keys).toEqual(Object.keys(vals).sort());
    for (const key of keys) {
      const [file, env, next] = vals[key]!;
      const before = `${key}=${file}\n`;
      const home = box('ccrc-settings-set-layer-', before);
      const m = piped(home, ['set', key, next, '--expect', env, '--from', 'console'], { [key]: env });
      expect(m.stdout, `${key}: ${m.out}`).toMatch(new RegExp(`^moved: ${key}: `));
      expect(readEnv(home), key).toBe(before);
      const w = piped(home, ['set', key, next, '--expect', file, '--from', 'console'], { [key]: env });
      expect(w.stdout, `${key}: ${w.out}`).toMatch(/^written: /);
      expect(readEnv(home), key).toBe(`${key}=${next}\n`);
    }
  }, 2 * TIMEOUT);
});

describe('the bare form is unchanged, and --from console is accepted after set only', () => {
  it('bare `ccrc settings --from timer` still runs, and `--from console` with no `set` is refused', () => {
    const home = box('ccrc-settings-set-bare-', 'CCRC_BACKUP_KEEP=3\n');
    const t = piped(home, ['--json', '--from', 'timer']);
    expect(t.code, t.out).toBe(0);
    expect(JSON.parse(t.stdout).reader).toBe('timer');
    for (const args of [['--from', 'console'], ['--json', '--from', 'console'], ['--from', 'console', 'set', 'CCRC_BACKUP_KEEP', '5', '--expect', '3']]) {
      const r = piped(home, args);
      expect(r.code, `${args.join(' ')}: ${r.out}`).not.toBe(0);
    }
    const timer = piped(home, ['set', 'CCRC_BACKUP_KEEP', '5', '--expect', '3', '--from', 'timer']);
    expect(timer.code, timer.out).not.toBe(0);
    expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=3\n');
  }, TIMEOUT);

  it('apply of a valid file without --box-only, which this build does not ship, is refused at the terminal and writes nothing', async () => {
    // settings-3b (#5571) ships `export` and `apply <file> --box-only` only; the whole file is applied in the console. So this
    // holds before and after settings-3b lands: the operator's own terminal form without --box-only is refused, whatever the
    // wording, the box's ccrc.env is left byte for byte as it was, and no line waits for the console.
    const before = 'CCRC_SESSION_SLICE_MEMORY_MAX=4G\nCCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-later-', before);
    writeFileSync(join(home, '.ccrc', 'node-id'), 'node-1\n');
    // Valid: an export's shape (a version, a revision, this box's entry by its node id and a second box's, each holding one
    // kept box key and one retiring key, all in range), the shape the shipped `apply <file> --box-only` writes from: it writes
    // this box's two keys and leaves the second box's for the console. So the refusal below comes from the missing --box-only
    // and nothing else.
    const doc = join(home, 'settings.json');
    writeFileSync(doc, `${JSON.stringify({
      version: 1, revision: 'abcdef01',
      boxes: { 'node-1': { role: 'server', sessionSliceMemoryMax: '6G' }, 'node-2': { role: 'fleet', sessionSliceMemoryMax: '8G' } },
      retiring: { 'node-1': { CCRC_BACKUP_KEEP: '5' }, 'node-2': { CCRC_BACKUP_KEEP: '7' } },
    }, null, 2)}\n`);
    const r = await tty(home, ['apply', doc]);
    // The refusal's own exit, measured: 1 on a build without the sub-word, 2 (its usage refusal) once settings-3b ships it.
    // Never 0, and never the fixture's -1 for a run that did not end.
    expect([1, 2], r.out).toContain(r.code);
    expect(readEnv(home)).toBe(before);
    expect(leftovers(home)).toEqual([]);
    // The record of lines waiting for the console, which the box-only apply writes.
    expect(existsSync(join(home, '.ccrc', 'settings-console.json'))).toBe(false);
  }, TIMEOUT);

  it('a malformed set is a usage refusal: no key, neither value nor --unset, both, an empty value', () => {
    const home = box('ccrc-settings-set-usage-', 'CCRC_BACKUP_KEEP=3\n');
    for (const args of [['set'], ['set', 'CCRC_BACKUP_KEEP'], ['set', 'CCRC_BACKUP_KEEP', '5', '--unset'],
      ['set', 'CCRC_BACKUP_KEEP', '', '--expect', '3', '--from', 'console'], ['set', 'CCRC_BACKUP_KEEP', '5', '6'],
      ['set', 'CCRC_BACKUP_KEEP', '5', '--expect']]) {
      const r = piped(home, args);
      expect(r.code, `${JSON.stringify(args)}: ${r.out}`).not.toBe(0);
    }
    expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=3\n');
  }, TIMEOUT);
});

// @promise OVD-S103
it.fails('settings-3b: apply --box-only writes only this box\'s keys and saves the rest for the console; no revision, two entries of one role or an outside secret refuse before any change', () => {
  // The box-only apply runs the placed tree's helper on its built shared modules, so each box gets a fixture tree: ccd linked,
  // the helper copied when the tree has one, the built modules shimmed to the sources, and a node first on PATH that loads tsx.
  const repo = path.resolve(here, '..', '..');
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const tsx = join(repo, 'server', 'node_modules', 'tsx', 'dist', 'loader.mjs');
  const tree = (home: string): string => {
    const t = join(home, 'tree');
    mkdirSync(join(t, 'deploy'), { recursive: true });
    symlinkSync(join(repo, 'ccd'), join(t, 'ccd'));
    const helper = join(repo, 'deploy', 'settings-op.mjs');
    if (existsSync(helper)) writeFileSync(join(t, 'deploy', 'settings-op.mjs'), readFileSync(helper));
    const dist = join(t, 'server', 'dist', 'shared');
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(t, 'server', 'dist', 'package.json'), '{"type":"module"}\n');
    for (const m of ['settingsDoc', 'settingsCatalogue', 'settings-write']) {
      writeFileSync(join(dist, `${m}.js`), 'export * from ' + JSON.stringify(join(repo, 'shared', `${m}.ts`)) + ';\n');
    }
    mkdirSync(join(home, 'node-bin'), { recursive: true });
    writeFileSync(join(home, 'node-bin', 'node'), '#!' + BASH + '\nexec ' + JSON.stringify(nodeBin) + ' --import ' + JSON.stringify(tsx) + ' "$@"\n', { mode: 0o755 });
    return join(t, 'ccd', 'ccrc');
  };
  // The operator's form, on a terminal: util-linux `script` gives the run a pty for stdin, which the operator guard asks.
  const onTerminal = (home: string, args: string[]): Result => {
    const env = envOf(home, { PATH: `${join(home, 'node-bin')}:${envOf(home)['PATH'] ?? ''}`, CCRC_NODE: 'node' });
    const line = [BASH, tree(home), 'settings', ...args].map((w) => JSON.stringify(w)).join(' ');
    const r = spawnSyncGroup('script', ['-qec', line, '/dev/null'], { env, cwd: home, encoding: 'utf8', input: '', timeout: 60_000 });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\r/g, '');
    return { code: r.status ?? -1, out, stdout: out };
  };
  const baseEnv = 'CCRC_SESSION_SLICE_MEMORY_MAX=4G\nCCRC_BACKUP_KEEP=3\n';
  const exportDoc = {
    version: 1, revision: 'abcdef01',
    boxes: { 'node-1': { role: 'server', sessionSliceMemoryMax: '6G' }, 'node-2': { role: 'fleet', sessionSliceMemoryMax: '8G' } },
    retiring: { 'node-1': { CCRC_BACKUP_KEEP: '5' }, 'node-2': { CCRC_BACKUP_KEEP: '7' } },
  };
  const node1 = (prefix: string): string => {
    const home = box(prefix, baseEnv);
    writeFileSync(join(home, '.ccrc', 'node-id'), 'node-1\n');
    return home;
  };
  const fileOf = (home: string, doc: object): string => {
    const f = join(home, 'settings.json');
    writeFileSync(f, JSON.stringify(doc, null, 2) + '\n');
    return f;
  };
  const consoleFile = (home: string): string => join(home, '.ccrc', 'settings-console.json');

  // This box's entry, by its node id: its two keys are written, and node-2's wait for the console in a file only its owner reads.
  const pick = node1('ccrc-sbs-pick-');
  const r = onTerminal(pick, ['apply', fileOf(pick, exportDoc), '--box-only']);
  expect(r.code, r.out).toBe(0);
  expect(readEnv(pick)).toBe('CCRC_SESSION_SLICE_MEMORY_MAX=6G\nCCRC_BACKUP_KEEP=5\n');
  expect(JSON.parse(readFileSync(consoleFile(pick), 'utf8')).changes).toEqual([
    { path: 'boxes.node-2.sessionSliceMemoryMax', from: null, to: '8G' },
    { path: 'retiring.node-2.CCRC_BACKUP_KEEP', from: null, to: '7' },
  ]);
  expect(statSync(consoleFile(pick)).mode & 0o777).toBe(0o600);

  // A file with no revision.
  const bare = node1('ccrc-sbs-norev-');
  const { revision: _revision, ...noRevision } = exportDoc;
  const nr = onTerminal(bare, ['apply', fileOf(bare, noRevision), '--box-only']);
  expect(nr.code, nr.out).toBe(1);
  expect(nr.out).toMatch(/no revision/);
  expect(readEnv(bare)).toBe(baseEnv);
  expect(existsSync(consoleFile(bare))).toBe(false);

  // Two entries of this box's role, and no node id to choose between them.
  const two = box('ccrc-sbs-two-', 'CCRC_ROLE=fleet\nCCRC_SESSION_SLICE_MEMORY_MAX=4G\n');
  const twoDoc = { ...exportDoc, retiring: {}, boxes: { 'node-a': { role: 'fleet', sessionSliceMemoryMax: '6G' }, 'node-b': { role: 'fleet', sessionSliceMemoryMax: '8G' } } };
  const tr = onTerminal(two, ['apply', fileOf(two, twoDoc), '--box-only']);
  expect(tr.code, tr.out).toBe(1);
  expect(tr.out).toMatch(/node-a/);
  expect(tr.out).toMatch(/node-b/);
  expect(readEnv(two)).toBe('CCRC_ROLE=fleet\nCCRC_SESSION_SLICE_MEMORY_MAX=4G\n');
  expect(existsSync(consoleFile(two))).toBe(false);

  // A secret-shaped name outside this box's keys (a token-shaped value the masker counts, never a real one): refused whole, never
  // echoed.
  const npm = `npm_${'a1B2c3D4e5'.repeat(4).slice(0, 36)}`;
  const sec = node1('ccrc-sbs-secret-');
  const sr = onTerminal(sec, ['apply', fileOf(sec, { ...exportDoc, projects: Object.fromEntries([[npm, { pool: null }]]) }), '--box-only']);
  expect(sr.code, sr.out).toBe(1);
  expect(sr.out).toMatch(/looks like a secret/);
  expect(sr.out).not.toContain(npm);
  expect(readEnv(sec)).toBe(baseEnv);
  expect(existsSync(consoleFile(sec))).toBe(false);
}, 180_000);

// @promise OVD-S104
it.fails('settings-3b: inside a Claude Code session set and apply refuse, and export and the bare read stay open', () => {
  // Export runs the placed tree's helper on its built shared modules, so the box gets a fixture tree as in the box-only case, and
  // a ccrc-api on its PATH that answers `settings show` with a document.
  const repo = path.resolve(here, '..', '..');
  const nodeBin = spawnSync('bash', ['-c', 'command -v node'], { encoding: 'utf8' }).stdout.trim();
  const tsx = join(repo, 'server', 'node_modules', 'tsx', 'dist', 'loader.mjs');
  const home = box('ccrc-sbs-guard-', 'CCRC_BACKUP_KEEP=3\n');
  const t = join(home, 'tree');
  mkdirSync(join(t, 'deploy'), { recursive: true });
  symlinkSync(join(repo, 'ccd'), join(t, 'ccd'));
  const helper = join(repo, 'deploy', 'settings-op.mjs');
  if (existsSync(helper)) writeFileSync(join(t, 'deploy', 'settings-op.mjs'), readFileSync(helper));
  const dist = join(t, 'server', 'dist', 'shared');
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(t, 'server', 'dist', 'package.json'), '{"type":"module"}\n');
  for (const m of ['settingsDoc', 'settingsCatalogue', 'settings-write']) {
    writeFileSync(join(dist, `${m}.js`), 'export * from ' + JSON.stringify(join(repo, 'shared', `${m}.ts`)) + ';\n');
  }
  mkdirSync(join(home, 'node-bin'), { recursive: true });
  writeFileSync(join(home, 'node-bin', 'node'), '#!' + BASH + '\nexec ' + JSON.stringify(nodeBin) + ' --import ' + JSON.stringify(tsx) + ' "$@"\n', { mode: 0o755 });
  const document = { version: 1, revision: 'abcdef01', fleet: { workersCap: 4 } };
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, 'api-answer.json'), JSON.stringify({ ok: true, document }));
  writeFileSync(join(home, '.local', 'bin', 'ccrc-api'), '#!/bin/sh\n[ "$1 $2" = "settings show" ] || { echo "fixture ccrc-api: $*" >&2; exit 90; }\ncat ' + JSON.stringify(join(home, 'api-answer.json')) + '\n', { mode: 0o755 });
  const session = { CLAUDECODE: '1', PATH: `${join(home, 'node-bin')}:${envOf(home)['PATH'] ?? ''}`, CCRC_NODE: 'node' };
  const ccrc = join(t, 'ccd', 'ccrc');
  const onPipe = (args: string[]): Result => {
    const r = spawnSyncGroup(BASH, [ccrc, 'settings', ...args], { env: envOf(home, session), encoding: 'utf8', input: '', timeout: 60_000 });
    return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
  };

  // Set and apply refuse inside the session (the session check comes before the terminal check), and write nothing.
  const set = onPipe(['set', 'CCRC_BACKUP_KEEP', '5']);
  expect(set.code, set.out).not.toBe(0);
  expect(set.out).toMatch(/'(ccrc|overlord) settings set' is the operator's.*CLAUDECODE is set/);
  const file = join(home, 'settings.json');
  writeFileSync(file, JSON.stringify({ version: 1, revision: 'abcdef01', boxes: { 'node-1': { role: 'both', sessionSliceMemoryMax: '6G' } } }));
  const apply = onPipe(['apply', file, '--box-only']);
  expect(apply.code, apply.out).not.toBe(0);
  expect(apply.out).toMatch(/'(ccrc|overlord) settings apply' is the operator's.*CLAUDECODE is set/);
  expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=3\n');
  expect(existsSync(join(home, '.ccrc', 'settings-console.json'))).toBe(false);

  // Export prints the document the console answers, in the session and on a pipe; the bare read answers this box's keys.
  const exported = onPipe(['export']);
  expect(exported.code, exported.out).toBe(0);
  expect(JSON.parse(exported.stdout)).toEqual(document);
  const read = onPipe([]);
  expect(read.code, read.out).toBe(0);
  expect(read.out).toContain('CCRC_BACKUP_KEEP');
  expect(readEnv(home)).toBe('CCRC_BACKUP_KEEP=3\n');
}, 180_000);
