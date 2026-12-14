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

interface SeqRun { outs: string[]; calls: string[]; record: string | null; err: string; home: string }

/** Run `steps` (shell lines) with the domain functions of `file` defined, HOME at a scratch home, `_svc_launchctl`
 *  shadowed by a recorder whose `print gui/<uid>` answers `$GUI_RC` and whose `bootstrap` answers `$BOOT_RC`. Each
 *  `say` line appends its argument to the answers. The console is `$CONSOLE` (re-pointable inside the steps). `jobs`
 *  plants job files, by name, in the home's `Library/LaunchAgents`. */
function seq(file: string, steps: string[], opts: { console: string; guiRc: number; bootRc?: number; record?: string; jobs?: Record<string, string> }): SeqRun {
  const home = scratch();
  const dir = scratch();
  const log = join(dir, 'launchctl-calls');
  const outs = join(dir, 'answers');
  if (opts.record !== undefined) {
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'launchd-domain'), opts.record);
  }
  const agents = join(home, 'Library', 'LaunchAgents');
  for (const [name, text] of Object.entries(opts.jobs ?? {})) {
    mkdirSync(agents, { recursive: true });
    writeFileSync(join(agents, name), text);
  }
  const script = [
    varLine(file, '_SVC_CONSOLE'),
    varLine(file, '_SVC_DOMAIN_PROBED'),
    functionText(file),
    fnText(file, '_svc_session_type_to'),
    fnText(file, '_svc_record_domain'),
    varLine(file, '_SVC_REFUSED'),
    fnText(file, '_svc_desktop_refusal'),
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
    err: r.stderr,
    home,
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
  it('R6 ccd/ccd and ccd/ccrc spell _svc_record_domain, _svc_desktop_refusal, _svc_bootstrap and the refusal\'s status identically', () => {
    for (const name of ['_svc_record_domain', '_svc_desktop_refusal', '_svc_bootstrap']) expect(fnText('ccd/ccd', name), name).toBe(fnText('ccd/ccrc', name));
    expect(varLine('ccd/ccd', '_SVC_REFUSED')).toBe(varLine('ccd/ccrc', '_SVC_REFUSED'));
    // A status no launchctl call gives (review 5922 F2): not 0, not 1 (`_svc_launchctl` with no launchctl), not one of
    // launchd's errno-like failures, and not a signal's 128+n.
    const refused = Number(refusedRc('ccd/ccd'));
    expect(Number.isInteger(refused) && refused > 192 && refused < 256, String(refused)).toBe(true);
  });

  it.each(['ccd/ccd', 'ccd/ccrc', 'ccd/ccrc-doctor-checks'])('R7 %s: launchctl bootstrap is run only inside _svc_bootstrap, and the record is written only by _svc_record_domain', (file) => {
    const src = readFileSync(join(REPO, file), 'utf8');
    const code = src.split('\n').filter((l) => !/^\s*#/.test(l));
    const boots = code.filter((l) => /_svc_launchctl bootstrap\b/.test(l));
    // Review 5936 F2: a PRINTED `launchctl bootstrap <domain> <file>` is the same bypass in the operator's hand (it skips
    // the refusal and never writes the record), so none is printed anywhere: a remedy names a command that goes through
    // the writer. `launchctl bootstrap failed` is a statement of what failed, not a command, and a trailing comment is
    // not code.
    const printed = code.map((l) => l.replace(/\s#\s.*$/, '')).filter((l) => /(?<!_svc_)launchctl bootstrap(?! failed)/.test(l));
    expect(printed, 'a printed hand `launchctl bootstrap`').toEqual([]);
    // A write is a redirection into the record (or its temp file), a rename onto it, or its removal (a plain uninstall
    // takes it away through the writer, review 5903 A3), however the path is spelled.
    const writes = code.filter((l) => /(>\s*|\b(?:mv|_plat_mv_notdir|cp|install|ln|rm)\b[^;&|]*\s)"?[^"\s]*launchd-domain/.test(l));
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

// Review 5903 (effortless install wave 13, fix round 1). The record is for the whole box, so it must never say `user`
// while a ccrc job file that admits the desktop can still load. A job file with no session line admits it: a Mac
// installed at the desktop has only those, and its next desktop login loads them all into `gui/<uid>`. F1 is the
// sequence: that box, its desktop user logged out, reached over ssh, where a session is started in `user/<uid>`. Before
// this round the bootstrap was accepted and `user` recorded, so after the next desktop login stop, the loaded check and
// uninstall's bootout named `user/<uid>` while the desktop's copies ran in `gui/<uid>`. Now `_svc_desktop_refusal`
// refuses an act that would start a job in `user/<uid>` while any other ccrc job file lacks the line
// `_svc_session_type_to` writes for `user/<uid>`. `_svc_bootstrap` asks it before launchd, and (review 5922 F1) the
// three job writers ask it before they write, so a refused act changes no job file and the box stays the desktop's, as
// it was before D-9638. Its answer is `_SVC_REFUSED`, a status no launchctl call gives, with the reason in
// `_SVC_REFUSED_WHY`, which each caller says (review 5922 F2). A3: a plain uninstall takes the record away through its
// one writer once no ccrc job file is left, and keeps it while a session's file stands; F4: `--purge` keeps it too.
const refusedRc = (file: string): string => varLine(file, '_SVC_REFUSED').replace('_SVC_REFUSED=', '');
const JOB_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n';
const desktopJob = (label: string): string =>
  `${JOB_HEAD}  <key>Label</key><string>${label}</string>\n  <key>ProcessType</key><string>Background</string>\n</dict>\n</plist>\n`;
const userJob = (label: string): string =>
  desktopJob(label).replace('  <key>ProcessType</key>', `${SESSION_TYPE_LINE}\n  <key>ProcessType</key>`);
const SESSION_JOB = '"$HOME/Library/LaunchAgents/app.ccrc.session.demo-a.plist"';

describe.each(FILES)('D-9639 in %s: the record matches the jobs (review 5903 F1)', (file) => {
  (AS_ROOT ? it.skip : it)('R8 a job file from a desktop install, then an ssh bootstrap into user/<uid>: refused, nothing recorded, and the next desktop login answers gui/<uid>', () => {
    const desktop = myConsole();
    const r = seq(file, [
      // Over ssh, the desktop user logged out: no console, no gui domain. The session's own job file was just written
      // for user/<uid> (it carries the line); the console's job is the desktop install's.
      `d="$(_svc_domain)"; say "$d"; _svc_bootstrap "$d" ${SESSION_JOB}; say "rc=$?"; say "why=\${_SVC_REFUSED_WHY-}"`,
      // The next desktop login.
      `_SVC_CONSOLE="${desktop}"; _SVC_DOMAIN_PROBED=; say "$(_svc_domain)"`,
    ], { console: '/', guiRc: 1, jobs: { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc'), 'app.ccrc.session.demo-a.plist': userJob('app.ccrc.session.demo-a') } });
    expect(r.outs).toHaveLength(4);
    expect([r.outs[0], r.outs[1], r.outs[3]]).toEqual([`user/${UID}`, `rc=${refusedRc(file)}`, `gui/${UID}`]);
    expect(r.outs[2]).toContain(`${join(r.home, 'Library', 'LaunchAgents', 'app.ccrc.ccrc.plist')} admits the desktop`);
    expect(r.record, 'nothing is recorded beside the desktop\'s jobs').toBeNull();
    expect(r.calls, 'no bootstrap is asked of launchd').toEqual([`print gui/${UID}`]);
    expect(r.err, 'the refusal prints nothing: each caller says it').toBe('');
  });

  (AS_ROOT ? it.skip : it)('R9 every ccrc job file carries the line (a box installed over ssh): the bootstrap goes on and is recorded; another program\'s job file does not count', () => {
    const r = seq(file, [`d="$(_svc_domain)"; _svc_bootstrap "$d" ${SESSION_JOB}; say "rc=$?"`], {
      console: '/', guiRc: 1,
      jobs: {
        'app.ccrc.ccrc.plist': userJob('app.ccrc.ccrc'),
        'app.ccrc.session.demo-a.plist': userJob('app.ccrc.session.demo-a'),
        'com.example.other.plist': desktopJob('com.example.other'),
      },
    });
    expect(r.outs).toEqual(['rc=0']);
    expect(r.record).toBe('user\n');
    expect(r.calls).toEqual([`print gui/${UID}`, `bootstrap user/${UID} ${join(r.home, 'Library', 'LaunchAgents', 'app.ccrc.session.demo-a.plist')}`]);
    expect(r.err).toBe('');
  });

  it('R10 a bootstrap into gui/<uid> is never refused, whatever the job files say', () => {
    const r = seq(file, [`_svc_bootstrap "gui/$UID" ${SESSION_JOB}; say "rc=$?"`], {
      console: myConsole(), guiRc: 0, jobs: { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc'), 'app.ccrc.session.demo-a.plist': desktopJob('app.ccrc.session.demo-a') },
    });
    expect(r.outs).toEqual(['rc=0']);
    expect(r.calls.filter((c) => c.startsWith('bootstrap '))).toHaveLength(1);
    expect(r.record).toBeNull();
  });

  it('R11 `_svc_record_domain none` takes the record away once no ccrc job file is left, and keeps it while one stands', () => {
    const gone = seq(file, ['_svc_record_domain none; say "rc=$?"'], { console: myConsole(), guiRc: 0, record: 'user\n', jobs: { 'com.example.other.plist': desktopJob('com.example.other') } });
    expect(gone.outs).toEqual(['rc=0']);
    expect(gone.record).toBeNull();
    const kept = seq(file, ['_svc_record_domain none; say "rc=$?"'], { console: myConsole(), guiRc: 0, record: 'user\n', jobs: { 'app.ccrc.session.demo-a.plist': userJob('app.ccrc.session.demo-a') } });
    expect(kept.outs).toEqual(['rc=0']);
    expect(kept.record, 'a session\'s job file still runs in user/<uid>').toBe('user\n');
    const gui = seq(file, ['_svc_record_domain "gui/$UID"; say "rc=$?"'], { console: myConsole(), guiRc: 0, record: 'user\n' });
    expect(gui.record, 'a gui/<uid> domain changes no record').toBe('user\n');
  });

  it('R11b a ccrc job file that admits the desktop does not run in user/<uid>, so it does not keep the record (review 5936 F1)', () => {
    // A restored desktop-era job file stands beside a record that says `user`: the file would load into gui/<uid> at the
    // next desktop login. The writer takes the record away, since no job file that stands runs in user/<uid>.
    const r = seq(file, ['_svc_record_domain none; say "rc=$?"'], { console: myConsole(), guiRc: 0, record: 'user\n', jobs: { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc') } });
    expect(r.outs).toEqual(['rc=0']);
    expect(r.record).toBeNull();
    const mixed = seq(file, ['_svc_record_domain none; say "rc=$?"'], { console: myConsole(), guiRc: 0, record: 'user\n', jobs: { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc'), 'app.ccrc.session.demo-a.plist': userJob('app.ccrc.session.demo-a') } });
    expect(mixed.record, 'one that carries the line still runs there').toBe('user\n');
  });

  it('R12 the refusal names the way out: a desktop login, or the command that takes that job file away (review 5936 F7)', () => {
    const why = (name: string): string => {
      const r = seq(file, [`_svc_desktop_refusal "user/$UID" /x.plist; say "\${_SVC_REFUSED_WHY-}"`], { console: '/', guiRc: 1, jobs: { [name]: desktopJob(name.replace(/\.plist$/, '')) } });
      return r.outs.join('\n');
    };
    for (const name of ['app.ccrc.ccrc.plist', 'app.ccrc.session.demo-a.plist', 'app.ccrc.ccrc-ddns.plist']) {
      expect(why(name), name).toContain('Log in at this Mac\'s desktop (launchd then loads that job in gui/');
    }
    // Review 5951 F13: an install excludes its own role's file (D-9669), so reinstalling the running version is the way
    // out for the console's or the agent's file, through the update verb the doctor's hint names; the other role's file
    // is the caveat, and uninstall takes that one away.
    for (const name of ['app.ccrc.ccrc.plist', 'app.ccrc.ccrc-agent.plist']) {
      expect(why(name), name).toContain('or take that job file away: reinstall the version this box runs (ccrc update --to <the version ccrc version prints> --downgrade --force), which rewrites its own role\'s job file for user/');
      expect(why(name), name).toContain('a fleet-role install is still refused by the console\'s file, and a console install by the agent\'s, which ccrc uninstall takes away');
    }
    expect(why('app.ccrc.session.demo-a.plist')).toContain('or take that job file away: ccd stop demo-a');
    // The DuckDNS job outlives an uninstall and expose has no off arm on macOS: no command takes it away, and the text says so.
    expect(why('app.ccrc.ccrc-ddns.plist')).toMatch(/or take that job file away: no command does, so delete .*app\.ccrc\.ccrc-ddns\.plist/);
  });
});

/** Source ccd/ccrc in a contained box home, as darwin, run `body`, and answer the home and the run. */
function ccrcDarwin(body: string, plant: (home: string) => void): { home: string; out: string; err: string } {
  const b = makeBox({ units: [] });
  const e = { ...b.env };
  assertContained({ home: b.home, env: e });
  plant(b.home);
  const r = spawnSyncGroup(BASH, ['-c', `. "$1"\nCCD_OS=darwin\n${body}`, 'ccrc-darwin-under-test', join(REPO, 'ccd', 'ccrc')], { env: e, encoding: 'utf8', timeout: 45_000 });
  expect(r.status, r.stderr).toBe(0);
  return { home: b.home, out: r.stdout, err: r.stderr };
}

describe('D-9639 in ccd/ccrc: a plain uninstall takes the record away with the jobs (review 5903 A3)', () => {
  const UNINSTALL = [
    'BOX_UNIT_DIR="$HOME/Library/LaunchAgents"',
    '_have_systemctl() { return 0; }',
    '_svc_launchctl() { printf "%s\\n" "$*" >> "$HOME/launchctl-calls"; return 0; }',
    '_uninst_units',
  ].join('\n');
  const plantBox = (session: boolean) => (home: string): void => {
    const agents = join(home, 'Library', 'LaunchAgents');
    mkdirSync(agents, { recursive: true });
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'launchd-domain'), 'user\n');
    for (const l of ['app.ccrc.ccrc', 'app.ccrc.ccrc-agent']) writeFileSync(join(agents, `${l}.plist`), userJob(l));
    if (session) writeFileSync(join(agents, 'app.ccrc.session.demo-a.plist'), userJob('app.ccrc.session.demo-a'));
  };

  it('U1 no session job file: the jobs are booted out in user/<uid>, their files removed, and the record goes with them', () => {
    const r = ccrcDarwin(UNINSTALL, plantBox(false));
    const calls = readFileSync(join(r.home, 'launchctl-calls'), 'utf8').split('\n').filter((l) => l !== '');
    expect(calls).toContain(`bootout user/${UID}/app.ccrc.ccrc`);
    expect(existsSync(join(r.home, 'Library', 'LaunchAgents', 'app.ccrc.ccrc.plist'))).toBe(false);
    expect(existsSync(join(r.home, '.ccrc', 'launchd-domain')), 'a plain uninstall leaves no record behind').toBe(false);
  });

  it('U2 a session\'s job file stands (an uninstall leaves sessions to ccd): the record is kept, since that job still runs in user/<uid>', () => {
    const r = ccrcDarwin(UNINSTALL, plantBox(true));
    expect(existsSync(join(r.home, 'Library', 'LaunchAgents', 'app.ccrc.session.demo-a.plist'))).toBe(true);
    expect(readFileSync(join(r.home, '.ccrc', 'launchd-domain'), 'utf8')).toBe('user\n');
  });
});

// Review 5903 A1: `ccrc auth`'s job proof picks the variant the job file carries by asking `_svc_session_type_to`, the
// one function that defines the line, never by its own spelling of it. Cases J1 and J2 write the console's job with
// `_inst_plist_server` in one domain and prove it with `_auth_job_cmp` while this box's domain answers the other one;
// J3 changes the line's definition, so a proof that spelled the line itself would not find it.
const AUTH = (writeDomain: string, authDomain: string, redefine = ''): string => [
  redefine,
  'mkdir -p "$HOME/Library/LaunchAgents"',
  `_svc_domain() { printf %s '${writeDomain}'; }`,
  '_inst_plist_server app.ccrc.ccrc "$HOME/.ccrc/logs/app.ccrc.ccrc.log" server /usr/bin:/bin Background > "$HOME/Library/LaunchAgents/app.ccrc.ccrc.plist" || exit 9',
  `_svc_domain() { printf %s '${authDomain}'; }`,
  'rc=0; _auth_job_cmp "$HOME/Library/LaunchAgents" "" || rc=$?',
  'printf "rc=%s why=%s\\n" "$rc" "$AUO_WHY"',
].join('\n');

describe('D-9600 in ccd/ccrc: the job proof reads the session line the one way it is defined (review 5903 A1)', () => {
  it('J1 a job written for user/<uid>, proved while this box answers gui/<uid>: the installer\'s job', () => {
    const r = ccrcDarwin(AUTH(`user/${UID}`, `gui/${UID}`), () => {});
    expect(readFileSync(join(r.home, 'Library', 'LaunchAgents', 'app.ccrc.ccrc.plist'), 'utf8')).toContain(SESSION_TYPE_LINE);
    expect(r.out.trim()).toBe('rc=0 why=');
  });

  it('J2 a job written for gui/<uid>, proved while this box answers user/<uid>: the installer\'s job', () => {
    const r = ccrcDarwin(AUTH(`gui/${UID}`, `user/${UID}`), () => {});
    expect(readFileSync(join(r.home, 'Library', 'LaunchAgents', 'app.ccrc.ccrc.plist'), 'utf8')).not.toMatch(/LimitLoadToSessionType/);
    expect(r.out.trim()).toBe('rc=0 why=');
  });

  it('J3 the line defined another way: the proof finds it through _svc_session_type_to and still takes the job for the installer\'s', () => {
    const other = '  <key>LimitLoadToSessionType</key><array><string>Background</string></array>';
    const redefine = `_svc_session_type_to() { local __d="\${2:-}"; [ -n "$__d" ] || __d="$(_svc_domain)"; case "$__d" in user/*) printf -v "$1" '%s\\n' '${other}' ;; *) printf -v "$1" '%s' '' ;; esac; }`;
    const r = ccrcDarwin(AUTH(`user/${UID}`, `gui/${UID}`, redefine), () => {});
    expect(readFileSync(join(r.home, 'Library', 'LaunchAgents', 'app.ccrc.ccrc.plist'), 'utf8')).toContain(other);
    expect(r.out.trim()).toBe('rc=0 why=');
  });
});

// Review 5922 (fix round 2). F1: the refusal is decided BEFORE a writer lands a job file, so a refused act leaves every
// job file byte for byte as it was (before, the writer had already rewritten its file Background-only, which then
// admitted neither session). Each writer path is driven over ssh (`_svc_domain` answering `user/<uid>`) on a box
// installed at the desktop, and every job file's bytes are read back after the refused act. F2: the refusal's status
// is `_SVC_REFUSED` and its reason, naming the file, reaches the operator: `ccd start` and `ccd enable` say it, and the
// installer stops at once with it (no wait loop, no second bootstrap, no "launchctl bootstrap failed"). F3: the DuckDNS
// job's DEGRADED line names the refusal and the file, with no launchctl line to run around it. F4: `--purge` keeps the
// record while a ccrc job file stands.
const agentsOf = (home: string): string => join(home, 'Library', 'LaunchAgents');
const DESKTOP_BOX: Record<string, string> = {
  'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc'),
  'app.ccrc.session.demo-a.plist': desktopJob('app.ccrc.session.demo-a'),
};

/** Source `file` as darwin in a contained home with `jobs` planted in its LaunchAgents, `_svc_domain` answering
 *  `user/<uid>` (the box reached over ssh, its desktop user logged out) and `_svc_launchctl` recording to
 *  `~/launchctl-calls` and answering 0; run `body` and answer the home, its output (stdout and stderr) and the calls. */
function overSsh(file: 'ccd/ccd' | 'ccd/ccrc', jobs: Record<string, string>, body: string): { home: string; out: string; calls: string[] } {
  const plant = (home: string): void => {
    mkdirSync(agentsOf(home), { recursive: true });
    for (const [name, text] of Object.entries(jobs)) writeFileSync(join(agentsOf(home), name), text);
  };
  const script = [
    'CCD_OS=darwin; _SVC_REG="$HOME/.cc-sessions"; BOX_UNIT_DIR="$HOME/Library/LaunchAgents"',
    `_svc_domain() { printf %s 'user/${UID}'; }`,
    '_svc_launchctl() { printf "%s\\n" "$*" >> "$HOME/launchctl-calls"; return 0; }',
    body,
  ].join('\n');
  let home: string;
  let out: string;
  if (file === 'ccd/ccd') {
    // Its home is read back below, so it is left to the run's temp root, which teardown removes.
    const h = makeCcdHarness('ccrc-svc-refusal-');
    home = h.home;
    plant(home);
    out = h.sh(`{ ${script}\n} 2>&1`);
  } else {
    const r = ccrcDarwin(`{ ${script}\n} 2>&1`, plant);
    home = r.home;
    out = r.out + r.err;
  }
  const log = join(home, 'launchctl-calls');
  const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : [];
  return { home, out, calls };
}

function expectUnchanged(home: string, jobs: Record<string, string>): void {
  for (const [name, text] of Object.entries(jobs)) expect(readFileSync(join(agentsOf(home), name), 'utf8'), `${name} is byte for byte as it was`).toBe(text);
}

describe.each(FILES)('D-9639 in %s: a refused start changes no job file and says why (review 5922 F1, F2)', (file) => {
  it.each(['_svc_start', '_svc_enable_now', '_svc_enable'])('W1 %s of a session over ssh on a desktop install: refused before the write, every job file as it was, no launchctl call', (verb) => {
    const r = overSsh(file, DESKTOP_BOX, `rc=0; ${verb} claude-session@demo-a.service 2>/dev/null || rc=$?; printf 'rc=%s\\nwhy=%s\\n' "$rc" "\${_SVC_REFUSED_WHY-}"`);
    expectUnchanged(r.home, DESKTOP_BOX);
    expect(r.out).toContain(`rc=${refusedRc(file)}\n`);
    expect(r.out).toContain(`why=${join(agentsOf(r.home), 'app.ccrc.session.demo-a.plist')} was not started in user/${UID}: ${join(agentsOf(r.home), 'app.ccrc.ccrc.plist')} admits the desktop`);
    expect(r.calls, 'launchd is asked nothing').toEqual([]);
    expect(existsSync(join(r.home, '.ccrc', 'launchd-domain'))).toBe(false);
  });

  // Review 5936 F9: the relay at the bootstrap level (`_svc_bootstrap ... || [ "$?" -ne "$_SVC_REFUSED" ] || return
  // "$_SVC_REFUSED"`) is reached only by a unit the writer does not write: the console's. Its own job file, planted
  // without the session line, is refused by `_svc_bootstrap`; without the relay the kickstart after it runs and answers 0.
  it.each(['_svc_start', '_svc_enable_now'])('W4 %s of the console whose own job file admits the desktop: the bootstrap\'s refusal is relayed, and no kickstart follows', (verb) => {
    const jobs = { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc') };
    const r = overSsh(file, jobs, `rc=0; ${verb} ccrc.service 2>/dev/null || rc=$?; printf 'rc=%s\\nwhy=%s\\n' "$rc" "\${_SVC_REFUSED_WHY-}"`);
    expect(r.out).toContain(`rc=${refusedRc(file)}\n`);
    expect(r.out).toContain(`why=${join(agentsOf(r.home), 'app.ccrc.ccrc.plist')} was not started in user/${UID}`);
    expect(r.calls.filter((c) => c.startsWith('bootstrap ') || c.startsWith('kickstart ')), 'no bootstrap, no kickstart').toEqual([]);
    expectUnchanged(r.home, jobs);
  });

  it('W2 the session\'s own desktop-era file alone does not refuse: the writer replaces it for user/<uid> and the bootstrap goes on', () => {
    const own = { 'app.ccrc.session.demo-a.plist': desktopJob('app.ccrc.session.demo-a') };
    const r = overSsh(file, own, 'rc=0; _svc_start claude-session@demo-a.service || rc=$?; printf "rc=%s\\n" "$rc"');
    expect(r.out).toContain('rc=0');
    expect(readFileSync(join(agentsOf(r.home), 'app.ccrc.session.demo-a.plist'), 'utf8')).toContain(SESSION_TYPE_LINE);
    expect(r.calls).toContain(`bootstrap user/${UID} ${join(agentsOf(r.home), 'app.ccrc.session.demo-a.plist')}`);
  });
});

describe('D-9639 in ccd/ccd: ccd start and ccd enable say the refusal and its file (review 5922 F2)', () => {
  it('W3 _supervised_start (ccd start) and _resupervise_live (ccd enable on a live pane) name the file, not "unit installed? lingering?"', () => {
    const stubs = '_have_systemctl() { return 0; }; _svc_reset_failed() { :; }; _session_state() { printf unsupervised; }; '
      + '_spawn_mode() { :; }; _spawn_start() { :; }; _reg_claim() { :; }; _spawn_settle() { return 0; }; SPAWN_FROMSWAP=';
    const r = overSsh('ccd/ccd', DESKTOP_BOX, `${stubs}\n_supervised_start demo-a; _resupervise_live demo-a`);
    const warns = r.out.split('\n').filter((l) => l.startsWith('ccd: warn:'));
    expect(warns, r.out).toHaveLength(2);
    for (const w of warns) {
      expect(w).toContain(`${join(agentsOf(r.home), 'app.ccrc.ccrc.plist')} admits the desktop`);
      expect(w).not.toContain('lingering');
    }
    expectUnchanged(r.home, DESKTOP_BOX);
  });
});

describe('D-9639 in ccd/ccrc: the console\'s and the DuckDNS job\'s writers, the installer\'s bootstrap, and --purge (review 5922)', () => {
  it('C1 the console\'s job over ssh beside a desktop session job: the install stops before the write, with the file named, and the job file is as it was', () => {
    const r = overSsh('ccd/ccrc', DESKTOP_BOX, 'INST_ROLE=server; ( _inst_units_darwin ); printf "rc=%s\\n" "$?"');
    expectUnchanged(r.home, DESKTOP_BOX);
    expect(r.out).toContain('rc=1');
    expect(r.out).toContain(`${join(agentsOf(r.home), 'app.ccrc.session.demo-a.plist')} admits the desktop`);
    // Review 5936 F3: asked here, after the tree and the bins moved, "Nothing was written" would be false; the install
    // asks before its first step (P1 below), and this guard says only what is true of its own file.
    expect(r.out).toContain('The job file was not written.');
    expect(r.out).not.toContain('Nothing was written');
    expect(r.calls).toEqual([]);
  });

  it('E1 the installer\'s bootstrap refused: it stops at once with the file named, before any launchctl call, with no wait, no second bootstrap and no "launchctl bootstrap failed"', () => {
    const jobs = { 'app.ccrc.ccrc.plist': userJob('app.ccrc.ccrc'), 'app.ccrc.session.demo-a.plist': desktopJob('app.ccrc.session.demo-a') };
    const r = overSsh('ccd/ccrc', jobs, 'INST_ROLE=server; CCRC_BOOTOUT_WAIT_S=2; ( _inst_enable_darwin ); printf "rc=%s\\n" "$?"');
    expect(r.out).toContain('rc=1');
    expect(r.out).toContain(`${join(agentsOf(r.home), 'app.ccrc.session.demo-a.plist')} admits the desktop`);
    expect(r.out).not.toContain('launchctl bootstrap failed');
    // Review 5936 F4: the refusal is asked BEFORE the bootout and the enable, so a refusal makes no launchctl call at
    // all and cannot leave the console booted out with nothing to start it again.
    expect(r.calls, 'no launchctl call at all: no bootout, no enable, no bootstrap, no wait on the label').toEqual([]);
    expectUnchanged(r.home, jobs);
  });

  it('D1 the DuckDNS job over ssh on a desktop install: not placed, its file as it was, and DEGRADED names the refusal and the file with no launchctl line', () => {
    const jobs = { ...DESKTOP_BOX, 'app.ccrc.ccrc-ddns.plist': desktopJob('app.ccrc.ccrc-ddns') };
    const r = overSsh('ccd/ccrc', jobs, '_exp_ddns_units; printf "rc=%s\\n" "$?"');
    expectUnchanged(r.home, jobs);
    expect(r.out).toContain('rc=0');
    expect(r.out).toContain(`expose: DEGRADED — app.ccrc.ccrc-ddns was not placed: ${join(agentsOf(r.home), 'app.ccrc.ccrc-ddns.plist')} was not started in user/${UID}`);
    expect(r.out).toContain(`${join(agentsOf(r.home), 'app.ccrc.ccrc.plist')} admits the desktop`);
    expect(r.out).not.toMatch(/launchctl bootstrap/);
    expect(r.calls).toEqual([]);
  });

  it.each([[true, 'kept, and said'], [false, 'removed']] as const)('F4 uninstall --purge with a session job file standing=%s: the record is %s', (standing, _how) => {
    const jobs: Record<string, string> = standing ? { 'app.ccrc.session.demo-a.plist': userJob('app.ccrc.session.demo-a') } : {};
    const r = overSsh('ccd/ccrc', jobs, 'mkdir -p "$HOME/.ccrc"; printf "user\\n" > "$HOME/.ccrc/launchd-domain"; _uninst_purge 0 0');
    expect(existsSync(join(r.home, '.ccrc', 'launchd-domain'))).toBe(standing);
    if (standing) expect(r.out).toContain('kept: ~/.ccrc/launchd-domain, since a ccrc job file still stands');
    else expect(r.out).not.toContain('launchd-domain');
  });
});

// Review 5936 (effortless install wave 14, task C). F1: update's restore arm 3 copies a desktop-era console job file back
// beside a record that says `user`, so it clears the record (through the one writer) before its restart and says why a
// refused restart was refused. F2: no printed hand `launchctl bootstrap` (R7 above scans for it). F3: the install asks
// the refusal before its first step. F5: every caller of the platform's start verbs says the refusal. F9: the guards
// that no earlier test could turn red. F10, F11: the record has one remover and goes with the last job file.
describe('review 5936 in ccd/ccrc: the install and update paths', () => {
  it('P1 a Mac installed at the desktop, reached over ssh: the install refuses before its first step, names the file and the way out, and says only what is true', () => {
    const jobs = { 'app.ccrc.session.demo-a.plist': desktopJob('app.ccrc.session.demo-a') };
    const stubs = [
      'node() { :; }; launchctl() { :; }; tmux() { :; }; flock() { :; }; python3() { :; }',
      '_pn_preflight() { :; }; _inst_entry_python() { return 0; }; _inst_migrate_resume() { :; }; _ccrc_ask_names() { :; }',
      '_inst_cleanup_arms() { :; }; _inst_step() { echo "STEP $1"; exit 17; }',
    ].join('\n');
    const r = overSsh('ccd/ccrc', jobs, `${stubs}\n( cmd_install --role server ); printf 'rc=%s\\n' "$?"`);
    expect(r.out, 'the first step never ran').not.toContain('STEP ');
    expect(r.out).toContain('rc=1');
    expect(r.out).toContain(`${join(agentsOf(r.home), 'app.ccrc.session.demo-a.plist')} admits the desktop`);
    expect(r.out).toContain('Nothing on this box was written or changed.');
    expect(existsSync(join(r.home, '.ccrc', 'install-step'))).toBe(false);
    expectUnchanged(r.home, jobs);
    expect(r.calls).toEqual([]);
  });

  it('P2 the same box with the console\'s own job file only (the exclusion): the install goes on to its first step', () => {
    const jobs = { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc') };
    const stubs = [
      'node() { :; }; launchctl() { :; }; tmux() { :; }; flock() { :; }; python3() { :; }',
      '_pn_preflight() { :; }; _inst_entry_python() { return 0; }; _inst_migrate_resume() { :; }; _ccrc_ask_names() { :; }',
      '_inst_cleanup_arms() { :; }; _inst_step() { echo "STEP $1"; exit 17; }',
    ].join('\n');
    const r = overSsh('ccd/ccrc', jobs, `${stubs}\n( cmd_install --role server ); printf 'rc=%s\\n' "$?"`);
    expect(r.out).toContain('STEP _inst_banner');
    expect(r.out).not.toContain('admits the desktop');
  });

  it('P3 a refused install with --private-node fetches no Node first: the refusal comes before `_pn_preflight`, so "nothing was written" is true (review 5951 F11)', () => {
    const jobs = { 'app.ccrc.session.demo-a.plist': desktopJob('app.ccrc.session.demo-a') };
    const stubs = [
      'node() { :; }; launchctl() { :; }; tmux() { :; }; flock() { :; }; python3() { :; }',
      '_pn_preflight() { echo PREFLIGHT; mkdir -p "$HOME/.ccrc/node"; }; _inst_entry_python() { return 0; }; _inst_migrate_resume() { :; }; _ccrc_ask_names() { :; }',
      '_inst_cleanup_arms() { :; }; _inst_step() { echo "STEP $1"; exit 17; }',
    ].join('\n');
    const r = overSsh('ccd/ccrc', jobs, `${stubs}\n( cmd_install --role server --private-node ); printf 'rc=%s\\n' "$?"`);
    expect(r.out).toContain('rc=1');
    expect(r.out).toContain('admits the desktop');
    expect(r.out).toContain('Nothing on this box was written or changed.');
    expect(r.out, 'the private Node was not fetched').not.toContain('PREFLIGHT');
    expect(existsSync(join(r.home, '.ccrc', 'node'))).toBe(false);
  });

  // Review 5958 F1: an updater from before this wave clears the record and the caps, then runs this tree's install under
  // `CCRC_UPDATE_SPINE`. It puts both back only when the step marker names a step before `_inst_tree` (the classifier
  // below, `_upd_spine_step` and `_upd_step_moved`, which that updater carries too); no marker beside an unmoved stamp
  // reads "not known", and it puts back neither. So the refused staged install names the spine's first step, and nothing
  // else: the first step itself never runs.
  it('P4 a refused install under an update\'s spine names the spine\'s first step, which reads as "nothing was replaced", and runs no step (review 5958 F1)', () => {
    const jobs = { 'app.ccrc.session.demo-a.plist': desktopJob('app.ccrc.session.demo-a') };
    const stubs = [
      'node() { :; }; launchctl() { :; }; tmux() { :; }; flock() { :; }; python3() { :; }',
      '_pn_preflight() { echo PREFLIGHT; }; _inst_entry_python() { return 0; }; _inst_migrate_resume() { :; }; _ccrc_ask_names() { :; }',
      '_inst_cleanup_arms() { :; }; _inst_banner() { echo "STEP RAN"; exit 17; }',
    ].join('\n');
    const after = 's="$(_upd_spine_step)"; printf "step=%s\\n" "$s"; if _upd_step_moved "$s"; then echo moved=1; else echo moved=0; fi';
    const r = overSsh('ccd/ccrc', jobs, `${stubs}\n( export CCRC_UPDATE_SPINE=4242; cmd_install --role server ); printf 'rc=%s\\n' "$?"\n${after}`);
    expect(r.out).toContain('rc=1');
    expect(r.out).toContain('admits the desktop');
    expect(r.out).toContain('Nothing on this box was written or changed but the update step marker, ~/.ccrc/install-step.');
    expect(r.out, 'no step ran, and the private Node was not fetched').not.toMatch(/STEP RAN|PREFLIGHT/);
    expect(readFileSync(join(r.home, '.ccrc', 'install-step'), 'utf8')).toBe('_inst_banner\n');
    expect(r.out).toContain('step=_inst_banner');
    expect(r.out, 'the classifier the updater runs reads: before the tree').toContain('moved=0');
    expectUnchanged(r.home, jobs);
    expect(r.calls).toEqual([]);
  });

  // Review 5951 F1: `cmd_update` cleared the completed-install record, the step marker and the caps before its staged
  // spine asked the refusal, so a refused update read as one that may have replaced the tree and kept none of them. It
  // asks first now, for the recorded role. Driven through `cmd_update` itself; only its network and install halves are
  // stubbed, and `_upd_backup` stops the run, so reaching it proves the refusal let the update through.
  const UPDATE_STUBS = [
    '_ccrc_ask_names() { :; }; _upd_lock() { :; }; _upd_unlock() { :; }; _upd_last_report() { :; }; _inst_migrate_resume() { :; }',
    '_ver_layout() { VER_LAYOUT=linked; VER_CURRENT=v1.0.0; }; curl() { :; }; tar() { :; }; gzip() { :; }; jq() { :; }',
    '_box_build_fields() { BOX_BUILD=(0123abcd main 2026-12-14T00:00:00Z false v1.0.0 "<absent>"); return 0; }',
    '_upd_fleet_warn() { :; }; _upd_phase() { echo "PHASE $1"; }; _upd_target() { UPD_TARGET=v1.0.0; UPD_TARGET_VIA="--to v1.0.0"; }',
    '_upd_resolve() { UPD_VERSION=v1.0.0; }; _upd_floor_check() { :; }; _upd_fetch() { UPD_TREE="$HOME/staged"; }',
    '_upd_converged() { return 1; }; _upd_cap_floor_check() { :; }; _upd_write_previous() { :; }; _upd_marker_unsigned() { return 1; }',
    '_upd_backup() { echo BACKUP; exit 42; }',
    'mkdir -p "$HOME/.ccrc" "$HOME/staged/ccd"; printf "0123abcd\\nverified\\n" > "$HOME/.ccrc/installed"; printf "verify\\n" > "$HOME/.ccrc/ccrc-caps"',
    'printf "#!/bin/bash\\necho STAGED; exit 1\\n" > "$HOME/staged/ccd/ccrc"',
  ].join('\n');
  const updateOn = (role: string, jobs: Record<string, string>) => overSsh('ccd/ccrc', jobs,
    `${UPDATE_STUBS}\nprintf "CCRC_ROLE=${role}\\n" > "$HOME/.ccrc/ccrc.env"\n( cmd_update --to v1.0.0 --force ); printf 'rc=%s\\n' "$?"`);

  it('U2 a refused update (a fleet box beside the console\'s desktop job file) keeps the record and the caps, runs no staged spine, and says nothing was replaced (review 5951 F1)', () => {
    const jobs = { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc') };
    const r = updateOn('fleet', jobs);
    expect(r.out).toContain('rc=1');
    // The update's messages are redacted, so the job file is named under `~`.
    expect(r.out).toContain('update: ~/Library/LaunchAgents/app.ccrc.ccrc-agent.plist was not started in');
    expect(r.out).toContain('~/Library/LaunchAgents/app.ccrc.ccrc.plist admits the desktop');
    expect(r.out).toContain('Nothing on this box was replaced: its completed-install record and capabilities stand');
    expect(r.out, 'nothing was backed up or installed').not.toMatch(/BACKUP|STAGED/);
    expect(readFileSync(join(r.home, '.ccrc', 'installed'), 'utf8')).toBe('0123abcd\nverified\n');
    expect(readFileSync(join(r.home, '.ccrc', 'ccrc-caps'), 'utf8')).toBe('verify\n');
    expectUnchanged(r.home, jobs);
    expect(r.calls).toEqual([]);
  });

  it('U3 the same file on a server box is the update\'s own (the exclusion, D-9669): the update goes on to its backup', () => {
    const r = updateOn('server', { 'app.ccrc.ccrc.plist': desktopJob('app.ccrc.ccrc') });
    expect(r.out).toContain('BACKUP');
    expect(r.out).not.toContain('admits the desktop');
  });

  it('A1 update\'s arm 3 puts a desktop-era console job file back: the record goes, the restart is refused with its reason and no launchd start', () => {
    const live = { 'app.ccrc.ccrc.plist': userJob('app.ccrc.ccrc') };   // what the failed update's spine wrote
    const body = [
      '_upd_cap_floor_check() { :; }; _ver_layout() { VER_LAYOUT=flat; VER_CURRENT=""; }; _upd_phase() { echo "PHASE $*"; }; _upd_redact() { printf %s "$1"; }',
      'BOX_INSTALLED_FILE="$HOME/.ccrc/installed"; UPD_BACKUP_DIR="$HOME/backup"; UPD_VERSION=v1.0.0; UPD_STAGED_SHA=',
      'mkdir -p "$HOME/backup" "$HOME/.ccrc"; printf "user\\n" > "$HOME/.ccrc/launchd-domain"',
      `printf %s '${desktopJob('app.ccrc.ccrc')}' > "$HOME/backup/console.plist"`,
      '_upd_backup_pairs() { printf "tree\\t%s\\t%s\\n" "$HOME/Library/LaunchAgents/app.ccrc.ccrc.plist" console.plist; }',
      '_upd_restore_arm3 server "the health gate failed" "" "" 0',
    ].join('\n');
    const r = overSsh('ccd/ccrc', live, body);
    expect(readFileSync(join(agentsOf(r.home), 'app.ccrc.ccrc.plist'), 'utf8'), 'the backup\'s file is back').toBe(desktopJob('app.ccrc.ccrc'));
    expect(existsSync(join(r.home, '.ccrc', 'launchd-domain')), 'the record does not outlive the file that said user').toBe(false);
    expect(r.out).toContain(`${join(agentsOf(r.home), 'app.ccrc.ccrc.plist')} admits the desktop`);
    expect(r.out).toContain('Log in at this Mac\'s desktop');
    expect(r.calls.filter((c) => c.startsWith('bootstrap ') || c.startsWith('kickstart ')), 'launchd is asked to start nothing').toEqual([]);
    expect(r.calls, 'the loaded job is booted out of the domain the record named, before the record goes').toEqual([`bootout user/${UID}/app.ccrc.ccrc`]);
  });

  it('A2 arm 3 puts back a console job file that carries the session line: the record stays, and the restart goes on', () => {
    const live = { 'app.ccrc.ccrc.plist': userJob('app.ccrc.ccrc') };
    const body = [
      '_upd_cap_floor_check() { :; }; _ver_layout() { VER_LAYOUT=flat; VER_CURRENT=""; }; _upd_phase() { echo "PHASE $*"; }; _upd_redact() { printf %s "$1"; }',
      'BOX_INSTALLED_FILE="$HOME/.ccrc/installed"; UPD_BACKUP_DIR="$HOME/backup"; UPD_VERSION=v1.0.0; UPD_STAGED_SHA=',
      'mkdir -p "$HOME/backup" "$HOME/.ccrc"; printf "user\\n" > "$HOME/.ccrc/launchd-domain"',
      `printf %s '${userJob('app.ccrc.ccrc')}' > "$HOME/backup/console.plist"`,
      '_upd_backup_pairs() { printf "tree\\t%s\\t%s\\n" "$HOME/Library/LaunchAgents/app.ccrc.ccrc.plist" console.plist; }',
      '_upd_restore_arm3 server "the health gate failed" "" "" 0',
    ].join('\n');
    const r = overSsh('ccd/ccrc', live, body);
    expect(readFileSync(join(r.home, '.ccrc', 'launchd-domain'), 'utf8')).toBe('user\n');
    expect(r.calls.some((c) => c.startsWith('bootstrap '))).toBe(true);
    expect(r.out).not.toContain('admits the desktop');
  });

  it('X1 expose\'s DuckDNS bootstrap failing for launchd\'s own reason prints a command that goes through the writer, not a hand `launchctl bootstrap`', () => {
    const jobs = { 'app.ccrc.ccrc.plist': userJob('app.ccrc.ccrc') };
    const r = overSsh('ccd/ccrc', jobs, '_svc_launchctl() { printf "%s\\n" "$*" >> "$HOME/launchctl-calls"; case "$1" in bootstrap) return 1 ;; esac; return 0; }\n_exp_ddns_units; printf "rc=%s\\n" "$?"');
    expect(r.out).toContain('expose: DEGRADED — could not bootstrap app.ccrc.ccrc-ddns');
    expect(r.out).not.toMatch(/launchctl bootstrap/);
    expect(r.out).toContain('run: ccrc expose duckdns');
  });

  it('H1 the doctor\'s services remedy on a Mac names the install\'s own door, not a hand `launchctl bootstrap`', () => {
    const r = overSsh('ccd/ccrc', {}, '. "$CCRC_HERE/ccrc-doctor-checks" 2>/dev/null; _dr_enable_now_hint ccrc.service; echo; _dr_enable_now_hint ccrc-agent.service');
    expect(r.out).not.toMatch(/launchctl bootstrap/);
    const lines = r.out.split('\n').filter((l) => l !== '');
    expect(lines).toHaveLength(2);
    // No stamp to read: the bare form, which follows the newest stable (review 5951 F6).
    for (const l of lines) expect(l).toMatch(/ update --force$/);
  });

  it('H2 with a stamp that names a release, the Mac remedy keeps the version this box runs: --to <its tag> --downgrade --force (review 5951 F6)', () => {
    const stamp = 'mkdir -p "$HOME/.ccrc"; printf \'{"sha":"0123abcd","ref":"main","builtAt":"2026-12-14T00:00:00Z","dirty":false,"version":"v1.2.3"}\\n\' > "$HOME/.ccrc/build.json"';
    const r = overSsh('ccd/ccrc', {}, `${stamp}\n. "$CCRC_HERE/ccrc-doctor-checks" 2>/dev/null; _dr_enable_now_hint ccrc.service; echo; _dr_pn_remedy; echo`);
    const lines = r.out.split('\n').filter((l) => l !== '');
    expect(lines[0]).toMatch(/ update --to v1\.2\.3 --downgrade --force$/);
    expect(lines[1], 'one writer of the words for both remedies').toMatch(/ update --to v1\.2\.3 --downgrade --private-node --force$/);
  });

  it('U1 --purge asks the record\'s one writer, with `none`, and never sweeps it itself (review 5936 F10)', () => {
    const r = overSsh('ccd/ccrc', {}, '_svc_record_domain() { printf "writer:%s\\n" "$*"; }\nmkdir -p "$HOME/.ccrc"; printf "user\\n" > "$HOME/.ccrc/launchd-domain"; _uninst_purge 0 0');
    expect(r.out).toContain('writer:none');
    expect(existsSync(join(r.home, '.ccrc', 'launchd-domain')), 'the writer did not remove it, and the purge does not either').toBe(true);
  });

  /** `rm` recording its arguments to `~/rm-calls`, then running for real, less a Mac's `-x` (GNU rm has none); and the
   *  recorded lines that name `~/.cache/ccrc/tmp`. */
  const RM_REC = 'rm() { printf "%s\\n" "$*" >> "$HOME/rm-calls"; local a=() x; for x in "$@"; do [ "$x" = -x ] || a+=("$x"); done; command rm "${a[@]}"; }';
  const tmpRm = (home: string): string[] => readFileSync(join(home, 'rm-calls'), 'utf8').split('\n').filter((l) => l.includes('.cache/ccrc/tmp'));

  it('U4 --purge removes the session temp root a tmpfs box moved to disk, on its own file system only, then an empty ~/.cache/ccrc, leaving the rest of ~/.cache (review 5951 F4, 5958 F11)', () => {
    const body = [
      'CCD_OS=linux',   // the moved root is a Linux tmpfs box's, and the test box's rm is GNU rm
      RM_REC,
      'mkdir -p "$HOME/.cache/ccrc/tmp/claude-1/-w-a" "$HOME/.cache/other"; : > "$HOME/.cache/ccrc/tmp/loose.txt"; : > "$HOME/.cache/other/keep"',
      '_uninst_purge 0 0',
    ].join('\n');
    const r = overSsh('ccd/ccrc', {}, body);
    expect(existsSync(join(r.home, '.cache', 'ccrc', 'tmp')), r.out).toBe(false);
    expect(existsSync(join(r.home, '.cache', 'ccrc')), 'the empty ~/.cache/ccrc goes too').toBe(false);
    expect(existsSync(join(r.home, '.cache', 'other', 'keep'))).toBe(true);
    expect(tmpRm(r.home)).toEqual([`-rf --one-file-system -- ${join(r.home, '.cache', 'ccrc', 'tmp')}`]);
  });

  it('U5 a ~/.cache/ccrc holding anything else stays; on a Mac the purge asks rm for -x, its spelling of one file system (review 5958 F11)', () => {
    const body = [
      RM_REC,
      'mkdir -p "$HOME/.cache/ccrc/tmp/claude-1" "$HOME/.cache/ccrc/other"',
      '_uninst_purge 0 0',
    ].join('\n');
    const r = overSsh('ccd/ccrc', {}, body);
    expect(existsSync(join(r.home, '.cache', 'ccrc', 'tmp')), r.out).toBe(false);
    expect(existsSync(join(r.home, '.cache', 'ccrc', 'other')), r.out).toBe(true);
    expect(tmpRm(r.home)).toEqual([`-rf -x -- ${join(r.home, '.cache', 'ccrc', 'tmp')}`]);
  });

  it('U6 cmd_update reads the recorded role once, normalised, above the desktop refusal (review 5958 F9)', () => {
    const src = readFileSync(join(REPO, 'ccd/ccrc'), 'utf8');
    const body = src.slice(src.indexOf('\ncmd_update() {'), src.indexOf('\n}\n', src.indexOf('\ncmd_update() {')));
    const code = body.split('\n').filter((l) => !/^\s*#/.test(l));
    const reads = code.filter((l) => l.includes('CCRC_ROLE)'));
    expect(reads, 'one read of CCRC_ROLE').toHaveLength(1);
    const norm = code.findIndex((l) => l.includes('case "$role" in server|fleet|both) ;; *) role="" ;; esac'));
    const refusal = code.findIndex((l) => l.includes('INST_ROLE="$role" _inst_desktop_refusal'));
    expect(norm, 'the normalisation').toBeGreaterThan(-1);
    expect(refusal, 'the refusal asks the normalised role').toBeGreaterThan(norm);
  });
});

describe('review 5936 in ccd/ccd: the supervisor\'s paths say the refusal, and the record goes with the last job file', () => {
  it('S1 _ws_supervise on a desktop install over ssh prints the refusal\'s reason, not only "could not enable unit"', () => {
    const r = overSsh('ccd/ccd', DESKTOP_BOX, '_lc_done() { :; }; _ws_supervise demo-a');
    expect(r.out).toContain('could not enable unit claude-session@demo-a');
    expect(r.out).toContain(`${join(agentsOf(r.home), 'app.ccrc.ccrc.plist')} admits the desktop`);
    expectUnchanged(r.home, DESKTOP_BOX);
  });

  it('S2 _start_refused_say prints the reason for the refusal\'s status and nothing for any other, and always answers 0', () => {
    const r = overSsh('ccd/ccd', {}, '_SVC_REFUSED_WHY="the reason"; _start_refused_say 210; echo "rc=$?"; _start_refused_say 1; echo "rc=$?"; _start_refused_say 0; echo "rc=$?"');
    expect(r.out.split('\n').filter((l) => l !== '')).toEqual(['ccd: warn: the reason', 'rc=0', 'rc=0', 'rc=0']);
  });

  it('S3 every caller of _svc_start, _svc_enable and _svc_enable_now on a session unit says the refusal (the supervisor\'s self-heal, the swap and revival fallbacks through cmd_ensure, the start paths)', () => {
    const lines = readFileSync(join(REPO, 'ccd/ccd'), 'utf8').split('\n');
    const sites: number[] = [];
    lines.forEach((l, i) => { if (!/^\s*#/.test(l) && /\b_svc_(start|enable|enable_now) "(claude-session@\$(id|1)|\$unit)"/.test(l)) sites.push(i); });
    expect(sites.length, 'the call sites are found').toBeGreaterThanOrEqual(7);
    for (const i of sites) {
      const stmt = lines.slice(i, i + 6).join('\n');   // the statement, and the `if` that reports its status
      // Review 5951 F9: a bare warning goes through the helper; only a caller that composes the reason into its own
      // message (from the status it kept in `erc`) names `_SVC_REFUSED_WHY` itself.
      expect(stmt, `line ${i + 1}: ${lines[i]!.trim()}`).toMatch(/_start_refused_say "\$\?"|"\$erc" -(eq|ne) "\$_SVC_REFUSED"[^\n]*_SVC_REFUSED_WHY/);
    }
    // No inline copy of the helper's body: its one warning line is written once, in `_start_refused_say`.
    const body = lines.filter((l) => !/^\s*#/.test(l) && l.includes('echo "ccd: warn: $_SVC_REFUSED_WHY"'));
    expect(body, 'the helper\'s line, and no copy of it').toHaveLength(1);
    expect(body[0]).toMatch(/^\s*\[ "\$1" -ne "\$_SVC_REFUSED" \] \|\| echo/);
  });

  it('K1 ccd start on a live pane whose boot persistence is refused says why (cmd_start\'s boot-persistence message)', () => {
    const body = [
      'mkdir -p "$HOME/projects/demo"; : > "$HOME/pane-up"; sleep() { :; }',
      'launchctl() { return 0; }; _have_systemctl() { return 0; }; _alive() { return 0; }; _resupervise_live() { return 1; }',
      'cmd_start claude-a demo',
    ].join('\n');
    const r = overSsh('ccd/ccd', DESKTOP_BOX, body);
    expect(r.out).toMatch(/ccd: warn: could not enable boot-persistence for claude-a-demo: .*app\.ccrc\.ccrc\.plist admits the desktop/);
  });

  it.each([
    ['the session\'s is the last job file', { 'app.ccrc.session.demo-a.plist': userJob('app.ccrc.session.demo-a') }, false],
    ['the console\'s job file stands too', { 'app.ccrc.session.demo-a.plist': userJob('app.ccrc.session.demo-a'), 'app.ccrc.ccrc.plist': userJob('app.ccrc.ccrc') }, true],
  ] as const)('D1 ccd stop removing a session\'s job file takes the record away only when no job file that runs in user/<uid> is left: %s (review 5936 F11)', (_name, jobs, kept) => {
    const r = overSsh('ccd/ccd', jobs, 'mkdir -p "$HOME/.ccrc"; printf "user\\n" > "$HOME/.ccrc/launchd-domain"; _svc_disable_now claude-session@demo-a; echo "rc=$?"');
    expect(r.out).toContain('rc=0');
    expect(existsSync(join(agentsOf(r.home), 'app.ccrc.session.demo-a.plist'))).toBe(false);
    expect(existsSync(join(r.home, '.ccrc', 'launchd-domain'))).toBe(kept);
  });
});
