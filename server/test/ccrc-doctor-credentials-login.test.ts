// A login lane read from disk (effortless install wave 11, fix round 2, L1). The setup finish signs Claude in through Claude Code's
// own login, which stores `.credentials.json` in the account's config home on Linux and writes no setup token. The seeded upstream
// row has no `exec.secretsFile`, so it must read as a LOGIN lane, as a generated Anthropic row with no secretsFile already does, and
// not as an account owing `.cc-secrets/<id>-oauth.env`. Two readers decide that, and this file holds them in step:
//   - the doctor's `credentials` check (`_check_credentials`, ccd/ccrc-doctor-checks), and
//   - the account-health probe's `_ah_subjects` (ccd/ccd-account-health).
// The rule: an upstream row with no declared secretsFile, NO legacy token file (existence, empty or not), and a
// `.credentials.json` present in its config home. Existence only: the file is never opened. On macOS only (the login is in the
// Keychain and leaves no file), a bounded `auth status --json` reading of loggedIn true from the account's launcher reads the same.
// `CCRC_LOGIN_OS` is the test seam for the OS name.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { removeTmpFixturesEachTest, mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { scaled } from './timeScale.js';
import { installDoctorHooks, writeRoster, runDoctor, healthy, anyVerdictFor, linkReal, stubBin } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

/** A fixture's record file as text, or '' when the stub never wrote it (what `cat` of a missing file printed). */
const recordOf = (file: string): string => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const login = (home: string, dir = '.claude'): void => {
  mkdirSync(join(home, dir), { recursive: true });
  // A sentinel body: the doctor must never print it, because it must never read it.
  writeFileSync(join(home, dir, '.credentials.json'), '{"claudeAiOauth":{"accessToken":"SENTINEL-LOGIN"}}');
};

/** A stub launcher at `$HOME/.local/bin/<id>`: `auth status --json` answers `loggedIn` as given and records whether a setup token was set. */
const launcher = (home: string, loggedIn: boolean, id = 'claude'): void => {
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', id),
    `#!/bin/bash\n[ "$1 $2 $3" = "auth status --json" ] || exit 64\n`
    + `echo "oauth=\${CLAUDE_CODE_OAUTH_TOKEN-unset} dir=$CLAUDE_CONFIG_DIR" >> "$HOME/launcher-calls"\n`
    + `echo '{"loggedIn": ${loggedIn}}'\n`, { mode: 0o755 });
};

describe('ccrc doctor: credentials, a login lane read from disk', () => {
  it('an upstream row with no secretsFile, no legacy file and a login in its config home is not a FAIL', () => {
    const home = healthy('ccrc-doctor-cred-login-');
    rmSync(join(home, '.cc-secrets', 'claude-oauth.env'));
    login(home);
    const r = runDoctor(home);
    expect(anyVerdictFor(r.stdout, 'credentials')).toMatch(/^SKIP credentials: no account/);
    expect(r.stdout).not.toMatch(/^FAIL credentials/m);
    expect(r.stdout).not.toContain('SENTINEL-LOGIN');
  });

  it('the token path is unchanged: a legacy token file keeps the PASS even with a login beside it', () => {
    const home = healthy('ccrc-doctor-cred-login-token-');
    login(home);
    expect(runDoctor(home).stdout).toMatch(/^PASS credentials: 1 account\(s\) declaring an OAuth setup-token credential, each with a readable token file$/m);
  });

  it('an EMPTY legacy token file is still a token row and still FAILs, a login beside it or not', () => {
    const home = healthy('ccrc-doctor-cred-login-empty-');
    writeFileSync(join(home, '.cc-secrets', 'claude-oauth.env'), '');
    login(home);
    expect(runDoctor(home).stdout).toMatch(/^FAIL credentials: claude has no readable token at \$HOME\/\.cc-secrets\/claude-oauth\.env/m);
  });

  it('neither a token file nor a login still FAILs loud, as today', () => {
    const home = healthy('ccrc-doctor-cred-login-none-');
    rmSync(join(home, '.cc-secrets', 'claude-oauth.env'));
    const r = runDoctor(home);
    expect(r.code).toBe(1);
    expect(r.stdout).toMatch(/^FAIL credentials: claude has no readable token at \$HOME\/\.cc-secrets\/claude-oauth\.env/m);
  });

  it('a declared secretsFile that is missing still FAILs even with a login in the config home', () => {
    const home = healthy('ccrc-doctor-cred-login-declared-');
    writeRoster(home, [{ id: 'claude', configDirSuffix: '.claude',
      exec: { kind: 'upstream', secretsFile: '.private/claude-setup.env' }, telemetry: 'anthropic' }]);
    login(home);
    expect(runDoctor(home).stdout).toMatch(/^FAIL credentials: claude has no readable token at \$HOME\/\.private\/claude-setup\.env/m);
  });

  it('the login is read from THIS account\'s config home, not another\'s', () => {
    const home = healthy('ccrc-doctor-cred-login-other-');
    writeRoster(home, [{ id: 'claude', configDirSuffix: '.claude-main', exec: { kind: 'upstream' }, telemetry: 'anthropic' }]);
    rmSync(join(home, '.cc-secrets', 'claude-oauth.env'));
    login(home, '.claude');
    expect(runDoctor(home).stdout).toMatch(/^FAIL credentials: claude has no readable token/m);
  });
});

describe('ccrc doctor: credentials, the macOS launcher reading', () => {
  const box = (prefix: string, loggedIn: boolean | null) => {
    const home = healthy(prefix);
    linkReal(home, 'env');
    rmSync(join(home, '.cc-secrets', 'claude-oauth.env'));
    if (loggedIn !== null) launcher(home, loggedIn);
    return home;
  };
  const darwin = { CCRC_LOGIN_OS: 'Darwin' };

  it('on macOS, no file but a launcher reporting loggedIn true is a login lane, probed without a setup token and in the account\'s config home', () => {
    const home = box('ccrc-doctor-cred-mac-in-', true);
    const r = runDoctor(home, ['doctor'], { ...darwin, CLAUDE_CODE_OAUTH_TOKEN: 'leak' });
    expect(r.stdout).not.toMatch(/^FAIL credentials/m);
    const calls = recordOf(join(home, 'launcher-calls'));
    expect(calls).toContain(`oauth=unset dir=${join(home, '.claude')}`);
  });

  it('on macOS, loggedIn false keeps the FAIL', () => {
    expect(runDoctor(box('ccrc-doctor-cred-mac-out-', false), ['doctor'], darwin).stdout).toMatch(/^FAIL credentials: claude has no readable token/m);
  });

  it('on macOS, no launcher keeps the FAIL', () => {
    expect(runDoctor(box('ccrc-doctor-cred-mac-none-', null), ['doctor'], darwin).stdout).toMatch(/^FAIL credentials: claude has no readable token/m);
  });

  it('on Linux the launcher is never asked: no file keeps the FAIL even if it would say loggedIn true', () => {
    const home = box('ccrc-doctor-cred-linux-', true);
    expect(runDoctor(home, ['doctor'], { CCRC_LOGIN_OS: 'Linux' }).stdout).toMatch(/^FAIL credentials: claude has no readable token/m);
    expect(existsSync(join(home, 'launcher-calls'))).toBe(false);
  });
});

// ── the two readers in step ──────────────────────────────────────────────────────────────────────────────────────────────────
const ROOT = resolve(__dirname, '../..');
const PROBE = join(ROOT, 'ccd', 'ccd-account-health');

type Case = {
  token: boolean; login: boolean; declared: boolean; os?: 'Darwin' | 'Linux'; launcher?: boolean;
  emptyLegacy?: boolean;        // the legacy token file exists and is empty
  loginIn?: string;             // where the login file is planted, relative to HOME (default: the account's own config home)
  suffix?: string;              // the roster's configDirSuffix for the row (default `.claude`)
  noTimeout?: boolean;          // the doctor's box has no `timeout` binary (account health never needs one)
};

/** Account health's answer for an upstream row `claude`: true when it refused it as a login lane. */
function healthSaysLogin(c: Case): boolean {
  const r = healthRun(c);
  // A pass that hung past its bound answers nothing on stderr, which every row expecting `false` would read as a pass.
  expect(r.timedOut, `account health did not return within ${HEALTH_RUN_MS} ms, so it answered nothing`).toBe(false);
  return r.stderr.match(/claude: refused — OAuth usage probe has no declared setup-token credential/) !== null;
}

/** A health pass's own bound (a hung probe is cut off here), and the explicit per-test timeout that stays above it: the suite's
 *  default is 20 s on Linux, shorter than this bound. */
const HEALTH_RUN_MS = 60_000;
const PROBE_TEST_MS = scaled(HEALTH_RUN_MS + 30_000);
/** A case runs a health pass and then a doctor pass, which has no bound of its own beyond its 30 s login probe. */
const CASE_TEST_MS = scaled(HEALTH_RUN_MS + 90_000);

/** One account-health pass over a fixture HOME built from the case; `bin` plants extra stubs in the HOME's `.local/bin` (first on
 *  PATH) before it runs; `timeoutMs` bounds the run (default `HEALTH_RUN_MS`) and `timedOut` says it was cut off. */
function healthRun(c: Case, opts: { bin?: (home: string) => void; timeoutMs?: number } = {}): { home: string; stderr: string; timedOut: boolean } {
  const home = mkTmp('ccrc-ah-login-');
  mkdirSync(join(home, '.cc-sessions'), { recursive: true });
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  symlinkSync(ROOT, join(home, 'ccrc'));
  const exec = c.declared ? { kind: 'upstream', secretsFile: '.private/x.env' } : { kind: 'upstream' };
  writeFileSync(join(home, '.ccrc', 'accounts.json'), JSON.stringify({ version: 1, accounts: [
    { id: 'claude', label: 'claude', configDirSuffix: c.suffix ?? '.claude', exec, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }] }));
  if (c.token) {
    mkdirSync(join(home, '.cc-secrets'), { recursive: true });
    writeFileSync(join(home, '.cc-secrets', 'claude-oauth.env'), c.emptyLegacy ? '' : 'export CLAUDE_CODE_OAUTH_TOKEN=fixture\n');
  }
  if (c.login) login(home, c.loginIn ?? c.suffix ?? '.claude');
  if (c.launcher !== undefined) launcher(home, c.launcher);
  // A curl that answers nothing real: a token row reaches it, a login row never does.
  writeFileSync(join(home, '.local', 'bin', 'curl'), '#!/bin/bash\nprintf "\\n429"\nexit 0\n', { mode: 0o755 });
  opts.bin?.(home);
  // The script runs in a process group of its own (spawn-group pin, #896). That group holds the script, its watcher subshell and
  // the watcher's `sleep` (the watcher is started with job control off): a timeout SIGKILLs it whole, and a member left in it after
  // the script returns is a thrown failure, never a leak into the next test. It does NOT hold the probe: `_ah_logged_in` runs the
  // launcher under `set -m` (D-9619), which puts it in a process group of its own (its id is the launcher's pid), so neither the
  // timeout kill nor the leak check sees the launcher or what it starts. The three D-9619 tests below check their own pids and
  // reap what they planted, and the table's Darwin rows, whose launchers answer at once and start nothing, have no leak check on
  // the probe's group.
  const r = spawnSyncGroup('bash', [PROBE], { encoding: 'utf8', timeout: opts.timeoutMs ?? HEALTH_RUN_MS,
    env: { ...process.env, HOME: home, PATH: `${join(home, '.local', 'bin')}:${process.env['PATH'] ?? ''}`,
      CCRC_HEALTH_URL: 'https://fixture.invalid/x', CCRC_LOGIN_OS: c.os ?? 'Linux' } });
  return { home, stderr: r.stderr, timedOut: (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' };
}

/** The doctor's answer for the same row: true when its credentials line is neither a FAIL nor a PASS (a login-only box SKIPs: no row owes a setup token). */
function doctorSaysLogin(c: Case): boolean {
  const home = healthy('ccrc-doctor-step-');
  linkReal(home, 'env');
  rmSync(join(home, '.cc-secrets', 'claude-oauth.env'));
  writeRoster(home, [{ id: 'claude', configDirSuffix: c.suffix ?? '.claude',
    exec: c.declared ? { kind: 'upstream', secretsFile: '.private/x.env' } : { kind: 'upstream' }, telemetry: 'anthropic' }]);
  if (c.token) writeFileSync(join(home, '.cc-secrets', 'claude-oauth.env'), c.emptyLegacy ? '' : 'export CLAUDE_CODE_OAUTH_TOKEN=fixture\n');
  if (c.login) login(home, c.loginIn ?? c.suffix ?? '.claude');
  if (c.launcher !== undefined) launcher(home, c.launcher);
  if (c.noTimeout) rmSync(join(stubBin(home), process.platform === 'darwin' ? 'gtimeout' : 'timeout'));
  const line = anyVerdictFor(runDoctor(home, ['doctor'], { CCRC_LOGIN_OS: c.os ?? 'Linux' }).stdout, 'credentials') ?? '';
  // A login-only box has no row owing a setup token, so its check SKIPs with exactly this text (and nothing else does).
  return /^SKIP credentials: no account on this box declares an OAuth setup-token credential, so there is nothing for the OAuth usage probe to measure$/.test(line);
}

describe('the doctor and account health read the same login lane', () => {
  const cases: Array<[string, Case, boolean]> = [
    ['no token, a login file, nothing declared: a login lane', { token: false, login: true, declared: false }, true],
    ['a token file and a login: the token path', { token: true, login: true, declared: false }, false],
    ['neither: not a login lane', { token: false, login: false, declared: false }, false],
    ['a declared secretsFile and a login: the token path', { token: false, login: true, declared: true }, false],
    ['macOS, no file, launcher loggedIn true: a login lane', { token: false, login: false, declared: false, os: 'Darwin', launcher: true }, true],
    ['macOS, no file, launcher loggedIn false: not a login lane', { token: false, login: false, declared: false, os: 'Darwin', launcher: false }, false],
    ['macOS, no file, no launcher: not a login lane', { token: false, login: false, declared: false, os: 'Darwin' }, false],
    ['Linux never probes: launcher true, no file: not a login lane', { token: false, login: false, declared: false, os: 'Linux', launcher: true }, false],
    ['macOS, a declared secretsFile: never probed', { token: false, login: false, declared: true, os: 'Darwin', launcher: true }, false],
    // The deciders agree on a Mac with no `timeout` binary: the doctor's helper and account health both bound the probe in bash.
    ['macOS with no timeout binary, launcher loggedIn true: both still read a login lane', { token: false, login: false, declared: false, os: 'Darwin', launcher: true, noTimeout: true }, true],
    ['an EMPTY legacy token file and a login: still the token path', { token: true, emptyLegacy: true, login: true, declared: false }, false],
    ['a login in ANOTHER account\'s config home: not this account\'s', { token: false, login: true, declared: false, loginIn: '.claude-other' }, false],
    ['a configDirSuffix with ..: refused', { token: false, login: true, declared: false, suffix: '.claude/../x', loginIn: '.claude/../x' }, false],
    ['a configDirSuffix with a leading slash: refused', { token: false, login: true, declared: false, suffix: '/etc', loginIn: '.claude' }, false],
    ['a configDirSuffix with a trailing slash: refused', { token: false, login: true, declared: false, suffix: '.claude/', loginIn: '.claude' }, false],
  ];
  for (const [name, c, expected] of cases) {
    it(name, () => {
      const health = healthSaysLogin(c);
      const doctor = doctorSaysLogin(c);
      expect(health, 'account health').toBe(expected);
      expect(doctor, 'doctor').toBe(expected);
      expect(health, 'the two deciders agree').toBe(doctor);
    }, CASE_TEST_MS);
  }

  it('the two probe bounds are the same number, and the setup finish asks the same decider as the doctor', () => {
    const num = (file: string, name: string): string => new RegExp(`^readonly ${name}=(\\d+)$`, 'm').exec(readFileSync(join(ROOT, 'ccd', file), 'utf8'))?.[1] ?? 'missing';
    expect(num('ccd-account-health', 'AH_LOGIN_PROBE_S')).toBe(num('ccrc', 'CLAUDE_LOGIN_PROBE_S'));
    expect(readFileSync(join(ROOT, 'ccd', 'ccrc-setup'), 'utf8')).toMatch(/^_setup_claude_in\(\) \{ _claude_logged_in "\$SETUP_ID" "\$SETUP_CFG"; \}/m);
    expect(readFileSync(join(ROOT, 'ccd', 'ccrc-doctor-checks'), 'utf8')).toContain('_claude_logged_in "$id" "$HOME/$probe"');
  });
});

// ── the login probe's deadline watcher leaves nothing behind (D-9619) ─────────────────────────────────────────────────────────
// `_ah_logged_in` (ccd/ccd-account-health) bounds the launcher with a watcher that sleeps `AH_LOGIN_PROBE_S` and then signals it.
// Two things were wrong, both measured by PROCESS here and never by a clock: a probe that answered at once left the watcher and its
// `sleep` running for the whole bound (the test runner's leak check then named three `sleep 30` and exited 1 although every case
// passed), and the deadline signalled only the launcher's own pid, so what the launcher had started outlived it.
describe('account health: the login probe\'s deadline watcher (D-9619)', () => {
  const stateOf = (pid: number): string => spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  /** A process is gone when it has no row, or is a zombie waiting for its reaper (a killed orphan is reaped a moment later). */
  const gone = (pid: number): boolean => { const s = stateOf(pid); return s === '' || s.startsWith('Z'); };
  /** The pids still alive after a short wait for a signalled process to go. A leak lives for the whole 30 s bound, so a few seconds separates it. */
  const stillAlive = (pids: number[]): number[] => {
    const end = Date.now() + 4000;
    let alive = pids.filter((p) => !gone(p));
    while (alive.length > 0 && Date.now() < end) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      alive = alive.filter((p) => !gone(p));
    }
    return alive;
  };
  /** A red run must not leave its own processes behind: stop what this test's stubs started, and only a `sleep`, the probe's own
   *  subshell or the stub launcher (a stopped process takes only a KILL). */
  const reap = (pids: number[], signal: NodeJS.Signals = 'SIGTERM'): void => {
    for (const p of pids) {
      const cmd = spawnSync('ps', ['-o', 'command=', '-p', String(p)], { encoding: 'utf8' }).stdout;
      if (/sleep|ccd-account-health|\.local\/bin\/claude/.test(cmd)) { try { process.kill(p, signal); } catch { /* already gone */ } }
    }
  };
  const mac = { token: false, login: false, declared: false, os: 'Darwin' as const };
  /** A `sleep` stub (first on PATH) that lets the probe's own deadline run only once the stub launcher has recorded where this test
   *  needs it, so the deadline never races the launcher on a loaded box. Only the watcher's sleep, the one whose argument is the
   *  probe's bound (read from the script, which runs unchanged), is held: it polls `ready` with a builtin `read -t` on a FIFO nobody
   *  writes (no PATH `sleep`, which would be this stub) for at most ten seconds, then sleeps one second and lets the deadline fire.
   *  Any other `sleep` (the launcher's own) runs as the real one. `ready` is a shell test over the launcher's own records. */
  const gatedSleep = (h: string, ready: string): void => {
    const bound = /^readonly AH_LOGIN_PROBE_S=(\d+)$/m.exec(readFileSync(PROBE, 'utf8'))?.[1];
    expect(bound, 'the probe bound line was not found').toBeDefined();
    writeFileSync(join(h, '.local', 'bin', 'sleep'),
      '#!/bin/bash\nPATH="${PATH#"$HOME/.local/bin:"}"\n'
      + `[ "$1" = "${bound}" ] || exec sleep "$@"\n`
      + `ready() { ${ready}; }\n`
      + 'mkfifo "$HOME/gate.$$" && exec 3<> "$HOME/gate.$$"\nend=$((SECONDS + 10))\n'
      + 'until ready || [ "$SECONDS" -ge "$end" ]; do read -t 0.05 -u 3 2>/dev/null || :; done\n'
      + 'exec sleep 1\n', { mode: 0o755 });
  };

  it('a probe that answers at once leaves neither the watcher subshell nor its sleep running', () => {
    // A `sleep` stub first on PATH records its own pid and its parent's (the watcher subshell), then becomes the real sleep.
    // The launcher answers only once that record exists, so the early return never races the watcher's fork: with it, the
    // watcher is alive and its sleep has exec'd when the TERM arrives, on every run (it was red about one run in five when the
    // launcher answered at once). The wait polls with a builtin `read -t` on a FIFO nobody writes (never the `sleep` stub, which
    // would record itself; on a bash without fractional timeouts `read` fails at once and the loop spins), and is bounded at
    // ten seconds, so a watcher that never starts its sleep fails the assertions below rather than hanging the test.
    const { home, stderr } = healthRun({ ...mac }, { bin: (h) => {
      writeFileSync(join(h, '.local', 'bin', 'sleep'),
        '#!/bin/bash\necho "$$ $PPID" >> "$HOME/sleep-calls"\nPATH="${PATH#"$HOME/.local/bin:"}"\nexec sleep "$@"\n', { mode: 0o755 });
      writeFileSync(join(h, '.local', 'bin', 'claude'),
        '#!/bin/bash\nmkfifo "$HOME/wait.fifo" && exec 3<> "$HOME/wait.fifo"\nend=$((SECONDS + 10))\n'
        + 'while [ ! -s "$HOME/sleep-calls" ] && [ "$SECONDS" -lt "$end" ]; do read -t 0.05 -u 3 2>/dev/null || :; done\n'
        + 'echo \'{"loggedIn": true}\'\n', { mode: 0o755 });
    } });
    expect(stderr, 'the launcher answered loggedIn true, so the probe returned early').toMatch(/claude: refused — OAuth usage probe has no declared setup-token credential/);
    const calls = recordOf(join(home, 'sleep-calls')).trim();
    expect(calls, 'the watcher never started its sleep, so nothing below would measure anything').not.toBe('');
    const pids = calls.split(/\s+/).map(Number);
    const alive = stillAlive(pids);
    reap(alive);
    expect(alive, 'a process the probe started is still running after it returned').toEqual([]);
  }, PROBE_TEST_MS);

  it('the deadline stops the launcher AND what the launcher started, not only the launcher\'s own pid', () => {
    // A launcher that starts a child and waits on it, so killing the launcher's pid alone orphans the child. The script runs
    // unchanged, with its real bound: a gated `sleep` stub holds the deadline until the launcher has recorded its child's pid, so
    // the deadline fires after the child started on every run, however loaded the box (it was one real second before, and a
    // launcher slower than that failed the case with "never started its child"). The child sleeps longer than the health pass's
    // own bound (HEALTH_RUN_MS) and never ends inside the test, so a deadline that signals nothing at all (no TERM to anyone)
    // reds this case on its own: the pass is cut off at its bound and the child and the launcher are still alive after it.
    const childSleepS = Math.ceil(HEALTH_RUN_MS / 1000) + 30;
    const { home, timedOut } = healthRun({ ...mac }, {
      bin: (h) => {
        gatedSleep(h, '[ -s "$HOME/launcher-child" ]');
        writeFileSync(join(h, '.local', 'bin', 'claude'),
          `#!/bin/bash\necho $$ > "$HOME/launcher-pid"\nsleep ${childSleepS} &\necho $! > "$HOME/launcher-child"\nwait\n`, { mode: 0o755 });
      } });
    const pidOf = (name: string): number => Number(recordOf(join(home, name)).trim());
    const child = pidOf('launcher-child');
    expect(Number.isInteger(child) && child > 0, 'the launcher never started its child').toBe(true);
    // The launcher too: it is in the probe's own process group, which neither the pass's timeout kill nor its leak check reaches.
    const alive = stillAlive([child, pidOf('launcher-pid')].filter((p) => Number.isInteger(p) && p > 0));
    reap(alive);
    expect(timedOut, 'the probe never returned: the deadline did not end the launcher').toBe(false);
    expect(alive, 'the launcher, or what it started, outlived the probe\'s deadline').toEqual([]);
  }, PROBE_TEST_MS);

  // A probe in a process group of its own can be STOPPED (SIGTTIN, SIGTTOU) when a launcher touches the terminal on a hand run,
  // and a stopped process does not act on a TERM until it is continued: GNU `timeout` sends CONT after its signal for that reason,
  // and so does the watcher. The stub launcher stops itself, which is the same state; without the CONT the probe never returns.
  // The gated `sleep` holds the deadline until `ps` reports the launcher STOPPED (state T), not merely until it has recorded its
  // pid, so the TERM always meets a stopped process and the CONT is what ends it: on a loaded box a deadline that fired before the
  // launcher reached its `kill -STOP` would kill a running launcher and pass without the CONT.
  it('a probe stopped before the deadline is still ended by it (a CONT follows the TERM)', () => {
    const { home, timedOut } = healthRun({ ...mac }, {
      timeoutMs: 30_000,
      bin: (h) => {
        gatedSleep(h, 'local p; [ -s "$HOME/launcher-pid" ] && read -r p < "$HOME/launcher-pid" && [[ "$(ps -o stat= -p "$p" 2>/dev/null)" == T* ]]');
        writeFileSync(join(h, '.local', 'bin', 'claude'), '#!/bin/bash\necho $$ > "$HOME/launcher-pid"\nkill -STOP $$\n', { mode: 0o755 });
      } });
    const pid = Number(recordOf(join(home, 'launcher-pid')).trim());
    expect(Number.isInteger(pid) && pid > 0, 'the launcher never stopped itself').toBe(true);
    const alive = stillAlive([pid]);
    reap(alive, 'SIGKILL');
    expect(timedOut, 'the probe never returned: a stopped launcher does not take the TERM until it is continued').toBe(false);
    expect(alive, 'the stopped launcher outlived the probe').toEqual([]);
  }, PROBE_TEST_MS);
});
