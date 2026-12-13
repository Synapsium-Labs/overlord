// `_svc_domain`, the launchd domain every service call names (effortless install wave 11, final fix wave 1; D-9472).
//
// launchd makes a `gui/<uid>` domain only for a user logged in at the window server. A user reached over ssh (a Mac
// nobody sits at, or the install proof's fresh user, reached by an ssh login to localhost) has the `user/<uid>` domain, where
// Background agents run, and `launchctl bootstrap gui/<uid>` fails for them. The function keeps today's answer for
// everyone who has the gui domain and falls back only when it is absent:
//   - this user owns the console -> `gui/<uid>`, with NO launchctl call;
//   - else one `_svc_launchctl print gui/<uid>` probe: it succeeds -> `gui/<uid>` (a desktop user who does not own the
//     console), it fails -> `user/<uid>`; the answer is kept in a global, but every product caller writes `$(_svc_domain)`,
//     a subshell, so the probe is asked on each call and the kept answer helps only a caller in the same shell that asked first.
// Both `ccd/ccd` and `ccd/ccrc` carry it, each with its own spelling by design, and the two copies are kept identical.
//
// The cases cut the function (and the two variables beside it) out of each script and run it in a bash of its own,
// pointing the console variable at a fixture file after the definitions and shadowing `_svc_launchctl` with a function
// that records its calls. Nothing here runs launchctl, ccd or ccrc.
import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASH, REPO, assertContained, makeBox } from './sweepFixture.js';
import { ghContainedEnv, makeCcdHarness } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

const FILES = ['ccd/ccd', 'ccd/ccrc'] as const;
const UID = process.getuid?.() ?? 0;
const AS_ROOT = UID === 0;

/** The text of `_svc_domain` from its first line to its closing brace line (or the one line it fits on). */
function functionText(file: string): string {
  const lines = readFileSync(join(REPO, file), 'utf8').split('\n');
  const at = lines.findIndex((l) => /^_svc_domain\(\) \{/.test(l));
  expect(at, `${file} defines _svc_domain`).toBeGreaterThanOrEqual(0);
  if (/\}\s*$/.test(lines[at]!)) return lines[at]!;
  const end = lines.findIndex((l, i) => i > at && /^\}/.test(l));
  expect(end, `${file}: _svc_domain has a closing brace line`).toBeGreaterThan(at);
  return lines.slice(at, end + 1).join('\n');
}

/** The line that sets `name` beside the function, or '' when the file has none (the old function). */
function varLine(file: string, name: string): string {
  return readFileSync(join(REPO, file), 'utf8').split('\n').find((l) => l.startsWith(`${name}=`)) ?? '';
}

function scratch(): string {
  return mkdtempSync(join(tmpdir(), 'ccrc-svc-domain-'));
}

interface Run { out: string; calls: string[] }

/** Define the function from `file`, point the console variable at `consolePath`, shadow `_svc_launchctl` (it records
 *  its argv to a log and answers `probeRc`), then run `body` (default: one call). */
function run(file: string, consolePath: string, probeRc: number, body = 'printf %s "$(_svc_domain)"'): Run {
  const dir = scratch();
  const log = join(dir, 'launchctl-calls');
  const script = [
    varLine(file, '_SVC_CONSOLE'),
    varLine(file, '_SVC_DOMAIN_PROBED'),
    functionText(file),
    '_SVC_CONSOLE="$1"',
    'LC_LOG="$2"; LC_RC="$3"',
    '_svc_launchctl() { printf "%s\\n" "$*" >> "$LC_LOG"; return "$LC_RC"; }',
    body,
  ].join('\n');
  const r = spawnSyncGroup(BASH, ['-c', script, 'svc-domain-under-test', consolePath, log, String(probeRc)], {
    // A home of its own: `_svc_domain` reads `~/.ccrc/launchd-domain` (D-9618), and a shared temp root must not decide it.
    env: { PATH: '/nonexistent', HOME: dir },
    encoding: 'utf8',
    timeout: 20_000,
  });
  expect(r.status, r.stderr).toBe(0);
  expect(r.stderr, 'the function writes nothing to stderr, even on an empty PATH').toBe('');
  const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : [];
  return { out: r.stdout, calls };
}

function myConsole(): string {
  const mine = join(scratch(), 'console');
  writeFileSync(mine, '');
  return mine;
}

describe.each(FILES)('_svc_domain in %s: gui wherever the user has it, user/<uid> only when launchd has no gui domain (D-9472)', (file) => {
  it('S1 a console this user owns answers gui/<uid> and makes NO launchctl call, even if one would fail', () => {
    const r = run(file, myConsole(), 1);
    expect(r.out).toBe(`gui/${UID}`);
    expect(r.calls, 'the console owner path adds no launchctl hit').toEqual([]);
  });

  (AS_ROOT ? it.skip : it)('S2 not the console owner, and launchd answers gui/<uid>: gui/<uid> (a fast-user-switch session)', () => {
    // `/` is root's on Linux and on macOS.
    const r = run(file, '/', 0);
    expect(r.out).toBe(`gui/${UID}`);
    expect(r.calls).toEqual([`print gui/${UID}`]);
  });

  (AS_ROOT ? it.skip : it)('S3 not the console owner, and launchd has no gui domain: user/<uid> (the fallback)', () => {
    const r = run(file, '/', 1);
    expect(r.out).toBe(`user/${UID}`);
    expect(r.calls).toEqual([`print gui/${UID}`]);
  });

  it('S3b a console path that does not exist is not owned: it asks launchd, and answers by it', () => {
    const missing = join(scratch(), 'no-such-console');
    expect(run(file, missing, 1).out).toBe(`user/${UID}`);
    expect(run(file, missing, 0).out).toBe(`gui/${UID}`);
  });

  (AS_ROOT ? it.skip : it)('S4 the probe is asked once per shell: a second call in the same shell makes no launchctl call', () => {
    // Called bare (no `$(…)`), so the kept answer is the parent's. The two answers are written to a file.
    const dir = scratch();
    const outFile = join(dir, 'answers');
    const r = run(file, '/', 1, `_svc_domain > "${outFile}"; _svc_domain >> "${outFile}"`);
    expect(r.calls).toEqual([`print gui/${UID}`]);
    expect(readFileSync(outFile, 'utf8')).toBe(`user/${UID}user/${UID}`);
  });

  it('S5 the console path and the kept answer are variables set once beside the function; the console defaults to /dev/console and CCRC_SVC_CONSOLE, the harness seam, moves it', () => {
    const line = varLine(file, '_SVC_CONSOLE');
    expect(line).toBe('_SVC_CONSOLE="${CCRC_SVC_CONSOLE:-/dev/console}"');
    expect(varLine(file, '_SVC_DOMAIN_PROBED')).toBe('_SVC_DOMAIN_PROBED=');
    const read = (env: Record<string, string>): string => spawnSync(BASH, ['-c', `${line}\nprintf %s "$_SVC_CONSOLE"`], { env: { PATH: '/nonexistent', ...env }, encoding: 'utf8' }).stdout;
    expect(read({}), 'unset: the real console').toBe('/dev/console');
    expect(read({ CCRC_SVC_CONSOLE: '' }), 'empty: the real console').toBe('/dev/console');
    expect(read({ CCRC_SVC_CONSOLE: '/some/fixture' }), 'set: the fixture').toBe('/some/fixture');
  });

  it('S6 the console owner path forks nothing, and the one external command is the single probe after it', () => {
    const body = functionText(file);
    expect(body).not.toMatch(/\$\(|`|<\(|\|/);
    // No command other than shell builtins and the one probe: the usual forks are named and refused.
    expect(body).not.toMatch(/\b(id|stat|ls|test|grep|sed|awk|uname|command|env)\b\s+[-\w"$]/);
    expect(body.match(/_svc_launchctl/g)).toHaveLength(1);
    const lines = body.split('\n');
    const own = lines.findIndex((l) => /\[ -O "\$_SVC_CONSOLE" \]/.test(l));
    const probe = lines.findIndex((l) => /_svc_launchctl print "gui\/\$UID"/.test(l));
    expect(own, 'the console test is there').toBeGreaterThanOrEqual(0);
    expect(probe, 'the probe is there, after it').toBeGreaterThan(own);
    expect(lines[own], 'the owner returns before the probe').toMatch(/printf 'gui\/%s' "\$UID"; return 0; fi/);
  });
});

describe('_svc_domain: the harness seam', () => {
  it.each(FILES)('S8 %s: a contained harness env makes this user the console owner, so a simulated Mac takes the gui path with no probe', (file) => {
    const home = scratch();
    const env = ghContainedEnv(home, {});
    expect(env['CCRC_SVC_CONSOLE'], 'the contained env names a console under HOME').toBe(join(home, 'svc-console'));
    const script = [varLine(file, '_SVC_CONSOLE'), functionText(file), '_svc_launchctl() { echo probed; return 1; }', '_svc_domain'].join('\n');
    const r = spawnSync(BASH, ['-c', script], { env: { PATH: '/nonexistent', CCRC_SVC_CONSOLE: env['CCRC_SVC_CONSOLE']! }, encoding: 'utf8' });
    expect(r.stdout).toBe(`gui/${UID}`);
    // A case that names its own console keeps it.
    expect(ghContainedEnv(home, { CCRC_SVC_CONSOLE: '/' })['CCRC_SVC_CONSOLE']).toBe('/');
  });
});

describe('_svc_domain: the two copies are one function', () => {
  it('S7 ccd/ccd and ccd/ccrc spell the function and its two variables identically', () => {
    expect(functionText('ccd/ccd')).toBe(functionText('ccd/ccrc'));
    expect(varLine('ccd/ccd', '_SVC_CONSOLE')).toBe(varLine('ccd/ccrc', '_SVC_CONSOLE'));
    expect(varLine('ccd/ccd', '_SVC_DOMAIN_PROBED')).toBe(varLine('ccd/ccrc', '_SVC_DOMAIN_PROBED'));
  });
});

// D-9618 (effortless install wave 13): the domain a box's jobs were started in is RECORDED, and `_svc_domain` answers the
// record first. A box installed over ssh puts its jobs in `user/<uid>`; after a later desktop login this user owns the
// console, and without the record `_svc_domain` would answer `gui/<uid>`, so stop, bootout and the loaded check would miss
// the running job and the next install would bootstrap a second copy beside it. The record is one word, `user`, in
// `~/.ccrc/launchd-domain`, written by `_svc_bootstrap` alone, and only after launchd accepted a job into `user/<uid>`.
// A `gui/<uid>` box writes nothing, so it answers exactly as before.

/** The text of any top-level function `name` of `file`, from its first line to its closing brace line. */
function fnText(file: string, name: string): string {
  const lines = readFileSync(join(REPO, file), 'utf8').split('\n');
  const at = lines.findIndex((l) => l.startsWith(`${name}() {`));
  expect(at, `${file} defines ${name}`).toBeGreaterThanOrEqual(0);
  if (/\}\s*$/.test(lines[at]!)) return lines[at]!;
  const end = lines.findIndex((l, i) => i > at && /^\}/.test(l));
  expect(end, `${file}: ${name} has a closing brace line`).toBeGreaterThan(at);
  return lines.slice(at, end + 1).join('\n');
}

interface SeqRun { outs: string[]; calls: string[]; record: string | null }

/** Run `steps` (shell lines) with the domain functions of `file` defined, HOME at a scratch home, `_svc_launchctl`
 *  shadowed by a recorder whose `print gui/<uid>` answers `$GUI_RC` and whose `bootstrap` answers `$BOOT_RC`. Each
 *  `say` line appends its argument to the answers. The console is `$CONSOLE` (re-pointable inside the steps). */
function seq(file: string, steps: string[], opts: { console: string; guiRc: number; bootRc?: number; record?: string }): SeqRun {
  const home = scratch();
  const dir = scratch();
  const log = join(dir, 'launchctl-calls');
  const outs = join(dir, 'answers');
  if (opts.record !== undefined) {
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'launchd-domain'), opts.record);
  }
  const script = [
    varLine(file, '_SVC_CONSOLE'),
    varLine(file, '_SVC_DOMAIN_PROBED'),
    functionText(file),
    fnText(file, '_svc_record_domain'),
    fnText(file, '_svc_bootstrap'),
    '_SVC_CONSOLE="$1"; LC_LOG="$2"; GUI_RC="$3"; BOOT_RC="$4"; OUTS="$5"',
    '_svc_launchctl() { printf "%s\\n" "$*" >> "$LC_LOG"; case "$1" in print) return "$GUI_RC" ;; bootstrap) return "$BOOT_RC" ;; esac; return 0; }',
    'say() { printf "%s\\n" "$1" >> "$OUTS"; }',
    ...steps,
  ].join('\n');
  const r = spawnSyncGroup(BASH, ['-c', script, 'svc-domain-seq', opts.console, log, String(opts.guiRc), String(opts.bootRc ?? 0), outs], {
    env: { PATH: '/usr/bin:/bin', HOME: home },
    encoding: 'utf8',
    timeout: 20_000,
  });
  expect(r.status, r.stderr).toBe(0);
  const recPath = join(home, '.ccrc', 'launchd-domain');
  return {
    outs: existsSync(outs) ? readFileSync(outs, 'utf8').split('\n').filter((l) => l !== '') : [],
    calls: existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : [],
    record: existsSync(recPath) ? readFileSync(recPath, 'utf8') : null,
  };
}

describe.each(FILES)('D-9618 in %s: the domain a job was started in is recorded, and answered first', (file) => {
  (AS_ROOT ? it.skip : it)('R1 the ssh-then-desktop sequence: a job bootstrapped into user/<uid> is still found in user/<uid> after this user owns the console', () => {
    const desktop = myConsole();
    const r = seq(file, [
      // Over ssh: not the console owner, and launchd has no gui domain.
      'd="$(_svc_domain)"; say "$d"; _svc_bootstrap "$d" /some/job.plist; say "rc=$?"',
      // A later desktop login: this user now owns the console. A new shell (every caller writes `$(_svc_domain)`).
      `_SVC_CONSOLE="${desktop}"; _SVC_DOMAIN_PROBED=; say "$(_svc_domain)"`,
    ], { console: '/', guiRc: 1 });
    expect(r.outs).toEqual([`user/${UID}`, 'rc=0', `user/${UID}`]);
    expect(r.record).toBe('user\n');
    expect(r.calls).toEqual([`print gui/${UID}`, `bootstrap user/${UID} /some/job.plist`]);
  });

  it('R2 a record of user answers user/<uid> before the console test, with no launchctl call', () => {
    const r = seq(file, ['say "$(_svc_domain)"'], { console: myConsole(), guiRc: 0, record: 'user\n' });
    expect(r.outs).toEqual([`user/${UID}`]);
    expect(r.calls).toEqual([]);
  });

  it('R3 any other record (gui, empty, a stray word, no final newline) is no record: the console owner answers gui/<uid>', () => {
    for (const record of ['gui\n', '', 'User\n', 'userx\n', ' user\n']) {
      const r = seq(file, ['say "$(_svc_domain)"'], { console: myConsole(), guiRc: 1, record });
      expect(r.outs, JSON.stringify(record)).toEqual([`gui/${UID}`]);
    }
    expect(seq(file, ['say "$(_svc_domain)"'], { console: myConsole(), guiRc: 1, record: 'user' }).outs, 'no final newline').toEqual([`user/${UID}`]);
  });

  it('R4 a bootstrap into gui/<uid> writes no record, so a desktop box answers exactly as before', () => {
    const r = seq(file, ['_svc_bootstrap "gui/$UID" /some/job.plist; say "rc=$?"; say "$(_svc_domain)"'], { console: myConsole(), guiRc: 0 });
    expect(r.outs).toEqual(['rc=0', `gui/${UID}`]);
    expect(r.record).toBeNull();
  });

  (AS_ROOT ? it.skip : it)('R5 a refused bootstrap writes no record and returns launchctl\'s own status', () => {
    const r = seq(file, ['d="$(_svc_domain)"; _svc_bootstrap "$d" /some/job.plist; say "rc=$?"'], { console: '/', guiRc: 1, bootRc: 5 });
    expect(r.outs).toEqual(['rc=5']);
    expect(r.record).toBeNull();
  });
});

// D-9600 (effortless install wave 13). `user/<uid>` is a Background session: measured on Apple silicon (install-e2e run
// 49136099552, the fresh user over an ssh login), `launchctl print user/<uid>` says `session = Background`, and launchd
// refuses a job file with no `LimitLoadToSessionType` (or with `Aqua`) there with `5: Input/output error`, as root too.
// The same file with `LimitLoadToSessionType` `Background` is accepted and runs. So every job file this box writes says
// `Background` when this box's jobs go to `user/<uid>`, and says nothing, today's bytes, when they go to `gui/<uid>`.
const SESSION_TYPE_LINE = '  <key>LimitLoadToSessionType</key><string>Background</string>';

/** Source `script` in one contained home (ccd through its own harness, which seeds the roster it refuses to start
 *  without), and run `render` twice in that one shell: with `_svc_domain` answering `user/<uid>`, then `gui/<uid>`.
 *  One home for both, so the two renders differ only by what the domain decides. */
function rendered(script: 'ccd/ccd' | 'ccd/ccrc', render: string): { user: string; gui: string } {
  const SPLIT = '@@@ccrc-split@@@';
  const body = [
    `_svc_domain() { printf %s 'user/${UID}'; }`, render, `printf '%s\\n' '${SPLIT}'`,
    `_svc_domain() { printf %s 'gui/${UID}'; }`, render,
  ].join('\n');
  let out: string;
  if (script === 'ccd/ccd') {
    const h = makeCcdHarness('ccrc-svc-plist-');
    try { out = h.sh(body) + '\n'; } finally { h.cleanup(); }
  } else {
    const b = makeBox({ units: [] });
    const e = { ...b.env };
    assertContained({ home: b.home, env: e });
    const r = spawnSyncGroup(BASH, ['-c', `. "$1"\n${body}`, 'plist-under-test', join(REPO, script)], { env: e, encoding: 'utf8', timeout: 45_000 });
    expect(r.status, r.stderr).toBe(0);
    out = r.stdout;
  }
  const [user, gui] = out.split(`${SPLIT}\n`);
  return { user: user!, gui: gui! };
}

const SESSION_RENDER = '_svc_write_session_plist claude-session@demo-a.service || exit 9; cat "$HOME/Library/LaunchAgents/app.ccrc.session.demo-a.plist"';

describe.each(['ccd/ccd', 'ccd/ccrc'] as const)('D-9600 in %s: the session job file says Background when this box runs in user/<uid>', (file) => {
  it('P1 user/<uid>: one LimitLoadToSessionType Background line, just before ProcessType', () => {
    const lines = rendered(file, SESSION_RENDER).user.split('\n');
    expect(lines.filter((l) => /LimitLoadToSessionType/.test(l))).toEqual([SESSION_TYPE_LINE]);
    expect(lines[lines.indexOf(SESSION_TYPE_LINE) + 1]).toMatch(/^ {2}<key>ProcessType<\/key>/);
  });

  it('P2 gui/<uid>: no LimitLoadToSessionType and no empty line, and nothing else differs, so a desktop box keeps today\'s bytes', () => {
    const { user, gui } = rendered(file, SESSION_RENDER);
    expect(gui).not.toMatch(/LimitLoadToSessionType/);
    expect(gui.split('\n').slice(0, -1).filter((l) => l.trim() === '')).toEqual([]);
    expect(gui).toBe(user.replace(SESSION_TYPE_LINE + '\n', ''));
  });
});

describe('D-9600 in ccd/ccrc: the console\'s job file says Background when this box runs in user/<uid>', () => {
  it('P3 user/<uid> adds the one line before ProcessType; gui/<uid> prints today\'s bytes, with nothing else changed', () => {
    const { user, gui } = rendered('ccd/ccrc', '_inst_plist_server app.ccrc.ccrc "$HOME/.ccrc/logs/app.ccrc.ccrc.log" server /usr/bin:/bin Background');
    const lines = user.split('\n');
    expect(lines.filter((l) => /LimitLoadToSessionType/.test(l))).toEqual([SESSION_TYPE_LINE]);
    expect(lines[lines.indexOf(SESSION_TYPE_LINE) + 1]).toMatch(/^ {2}<key>ProcessType<\/key>/);
    expect(gui).not.toMatch(/LimitLoadToSessionType/);
    expect(gui).toBe(user.replace(SESSION_TYPE_LINE + '\n', ''));
  });
});

describe('D-9600: every job file the tree writes carries the session type', () => {
  it.each(['ccd/ccd', 'ccd/ccrc'])('P4 %s: every ProcessType line of a written plist is led by the session type the box runs in', (file) => {
    const lines = readFileSync(join(REPO, file), 'utf8').split('\n');
    const writers = lines.filter((l) => /<key>ProcessType<\/key>/.test(l) && !/^\s*#/.test(l));
    expect(writers.length, 'the plist writers are found').toBeGreaterThan(0);
    for (const l of writers) expect(l, 'a ProcessType line with no session type before it').toMatch(/^\$\{_svc_st\} {2}<key>ProcessType<\/key>/);
    // One definition of the line, identical in both copies.
    expect(fnText(file, '_svc_session_type_to')).toBe(fnText('ccd/ccrc', '_svc_session_type_to'));
  });
});

describe('D-9618: one writer of the record, and every bootstrap goes through it', () => {
  it('R6 ccd/ccd and ccd/ccrc spell _svc_record_domain and _svc_bootstrap identically', () => {
    for (const name of ['_svc_record_domain', '_svc_bootstrap']) expect(fnText('ccd/ccd', name), name).toBe(fnText('ccd/ccrc', name));
  });

  it.each(['ccd/ccd', 'ccd/ccrc', 'ccd/ccrc-doctor-checks'])('R7 %s: launchctl bootstrap is run only inside _svc_bootstrap, and the record is written only by _svc_record_domain', (file) => {
    const src = readFileSync(join(REPO, file), 'utf8');
    const code = src.split('\n').filter((l) => !/^\s*#/.test(l));
    const boots = code.filter((l) => /_svc_launchctl bootstrap\b/.test(l));
    // A write is a redirection into the record (or its temp file) or a rename onto it, however the path is spelled.
    const writes = code.filter((l) => /(>\s*|\b(?:mv|_plat_mv_notdir|cp|install|ln)\b[^;&|]*\s)"?[^"\s]*launchd-domain/.test(l));
    if (file === 'ccd/ccrc-doctor-checks') {
      expect(boots).toEqual([]);
      expect(writes).toEqual([]);
      return;
    }
    expect(boots, 'the one bootstrap call').toHaveLength(1);
    expect(fnText(file, '_svc_bootstrap')).toContain(boots[0]!);
    expect(writes.length, 'the record is written').toBeGreaterThan(0);
    for (const w of writes) expect(fnText(file, '_svc_record_domain'), 'written only by the record function').toContain(w);
  });
});
