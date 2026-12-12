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
import { mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { removeTmpFixturesEachTest, mkTmp } from './tmpHelpers.js';
import { installDoctorHooks, writeRoster, runDoctor, healthy, anyVerdictFor, linkReal, stubBin } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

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
    const calls = spawnSync('cat', [join(home, 'launcher-calls')], { encoding: 'utf8' }).stdout;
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
    expect(spawnSync('test', ['-e', join(home, 'launcher-calls')]).status).not.toBe(0);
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
  const r = spawnSync('bash', [PROBE], { encoding: 'utf8',
    env: { ...process.env, HOME: home, PATH: `${join(home, '.local', 'bin')}:${process.env['PATH'] ?? ''}`,
      CCRC_HEALTH_URL: 'https://fixture.invalid/x', CCRC_LOGIN_OS: c.os ?? 'Linux' } });
  return /claude: refused — OAuth usage probe has no declared setup-token credential/.test(r.stderr);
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
    });
  }

  it('the two probe bounds are the same number, and the setup finish asks the same decider as the doctor', () => {
    const num = (file: string, name: string): string => new RegExp(`^readonly ${name}=(\\d+)$`, 'm').exec(readFileSync(join(ROOT, 'ccd', file), 'utf8'))?.[1] ?? 'missing';
    expect(num('ccd-account-health', 'AH_LOGIN_PROBE_S')).toBe(num('ccrc', 'CLAUDE_LOGIN_PROBE_S'));
    expect(readFileSync(join(ROOT, 'ccd', 'ccrc-setup'), 'utf8')).toMatch(/^_setup_claude_in\(\) \{ _claude_logged_in "\$SETUP_ID" "\$SETUP_CFG"; \}/m);
    expect(readFileSync(join(ROOT, 'ccd', 'ccrc-doctor-checks'), 'utf8')).toContain('_claude_logged_in "$id" "$HOME/$probe"');
  });
});
