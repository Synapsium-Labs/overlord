// Settings S5 (effortless install, `settings-3`): `ccrc settings set <KEY> <VALUE>` and `ccrc settings set <KEY> --unset`, each
// with `[--expect <old>] [--from console]`, the one writer of a ccrc setting's line in ~/.ccrc/ccrc.env. Every case runs the REAL
// `bash ccd/ccrc settings set …` in a mkTmp fixture HOME with a contained environment: nothing here reaches the live HOME, a
// manager, a network or a real tmux. The plain form is the operator's (`_ccrc_operator_only`), so every run that should get past
// its guards runs on a pty (node-pty); the console's form (`--from console`, D-9652) skips only the terminal test, so it runs on a
// pipe. Neutral names only: this repository is public.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, chmodSync } from 'node:fs';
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

  it('the sub-words export and apply are not in this build: refused, nothing written', () => {
    const before = 'CCRC_BACKUP_KEEP=3\n';
    const home = box('ccrc-settings-set-later-', before);
    for (const w of ['export', 'apply']) {
      const r = piped(home, [w]);
      expect(r.code, r.out).not.toBe(0);
      expect(r.out).toMatch(new RegExp(`settings ${w}' is not in this build`));
    }
    expect(readEnv(home)).toBe(before);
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
