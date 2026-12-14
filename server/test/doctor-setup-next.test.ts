// D-9668: `ccrc install`'s closing doctor, which install.sh runs BEFORE the setup step, defers a FAIL the setup step settles
// (or a new terminal's PATH does) when install.sh says the setup step follows: CCRC_SETUP_NEXT=1. By cause, not by name
// (review 5951 F8): any other FAIL of the same checks keeps its FAIL and its remedy.
//
// The fixture is the real check table with its table replaced by a short one and the deferred checks' bodies replaced by stubs
// that answer from the environment (`T_<name>` = fail|fail2|warn|pass, `T_<name>_TEXT` the FAIL's detail), so the decider
// (`_dr_setup_defers`, the real one, sourced from the shipped file) and the loop (`cmd_doctor`, the real one) are what is under
// test, and no check measures the box. Every detail a stub prints is one the real check prints: `the texts are the checks' own`
// below reads them in the shipped file.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { installDoctorHooks, BASH, CHECKS_SRC, doctorEnv, healthy, runDoctor, shq, writeChecks } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

const DEFERRED = ['git_email', 'credentials', 'graphify-path'] as const;
type Deferred = typeof DEFERRED[number];
const ENV: Record<Deferred | 'node', string> = { git_email: 'T_GIT', credentials: 'T_CRED', 'graphify-path': 'T_GRAPHIFY', node: 'T_NODE' };

/** The FAIL each check prints for the cause the setup step (or a new terminal's PATH) cures. */
const CURED: Record<Deferred, string> = {
  git_email: 'not set for this box, and no per-repository policy declared (nothing in ~/.gitconfig or /etc/gitconfig) — a commit in any repository that does not set its own would be refused',
  credentials: 'claude has no readable token at $HOME/.cc-secrets/claude-oauth.env',
  'graphify-path': "nothing on $PATH answers 'graphify' — the pinned engine at /e/graphify-venv/bin/graphify is reachable only by absolute path, so every bare invocation a session makes fails",
};
/** FAILs of the same checks that no setup step cures: each keeps its FAIL and its remedy (review 5951 F8). */
const KEPT: Array<[Deferred, string]> = [
  ['git_email', "git is not on PATH, so this box's commit identity cannot be read"],
  ['credentials', 'node is not on PATH, so $HOME/.ccrc/accounts.json cannot be read'],
  ['credentials', 'claude has an invalid declared setup-token credential path'],
  ['graphify-path', "2 sessions with nothing on PATH that answers 'graphify', and there is no pinned engine at /e/graphify-venv/bin/graphify either (their environment)"],
  // Review 5958 F7: no engine and no session PATH to read (every fresh Mac, and Linux with no sessions).
  ['graphify-path', "nothing on $PATH answers 'graphify', and there is no pinned engine at /e/graphify-venv/bin/graphify either"],
];
/** Where each text above is written in the shipped check file, its variables as the source spells them. */
const SOURCE_FRAGMENTS = [
  CURED.git_email,
  'has no readable token at \\$HOME/$rel',
  "nothing on \\$PATH answers 'graphify' — the pinned engine at $engine is reachable only by absolute path, so every bare invocation a session makes fails",
  "git is not on PATH, so this box's commit identity cannot be read",
  '_dr_fail credentials "node is not on PATH, so \\$HOME/.ccrc/accounts.json cannot be read"',
  'has an invalid declared setup-token credential path',
  "with nothing on PATH that answers 'graphify', and there is no pinned engine at $engine either",
  "nothing on \\$PATH answers 'graphify', and there is no pinned engine at $engine either",
];

/** The real table file, then a short table and stubs after it (a later definition wins). */
function plantTable(home: string): void {
  const real = readFileSync(CHECKS_SRC, 'utf8');
  const stub = (name: string, env: string): string => [
    `_check_${name}() {`,
    `  case "\${${env}:-pass}" in`,
    `    fail) printf 'FAIL ${name}: %s\\n  remedy: do the thing for ${name}\\n' "\${${env}_TEXT:-the measured text of ${name}}"; return 1 ;;`,
    `    fail2) printf 'FAIL ${name}: %s\\n  remedy: r1\\nFAIL ${name}: the second text\\n  remedy: r2\\n' "\${${env}_TEXT:-the first text of ${name}}"; return 1 ;;`,
    `    warn) printf 'WARN ${name}: the warning of ${name}\\n  remedy: look at ${name}\\n'; return 2 ;;`,
    `    *) printf 'PASS ${name}: fine\\n'; return 0 ;;`,
    '  esac',
    '}',
  ].join('\n');
  writeChecks(home, [
    real,
    '',
    'CCRC_DOCTOR_CHECKS=(git_email credentials graphify-path node)',
    stub('git_email', ENV.git_email),
    stub('credentials', ENV.credentials),
    stub('graphify-path', ENV['graphify-path']),
    stub('node', ENV.node),
    '',
  ].join('\n'));
}

const run = (home: string, env: NodeJS.ProcessEnv, args: string[] = ['doctor']) => runDoctor(home, args, env);
/** Each of the three FAILs for its cured cause. */
const ALL_CURED: NodeJS.ProcessEnv = Object.fromEntries(DEFERRED.flatMap((n) => [[ENV[n], 'fail'], [`${ENV[n]}_TEXT`, CURED[n]]]));
const skipLine = (n: string, text: string, remedy: string): string =>
  `SKIP ${n}: measured after the setup step, which runs next: ${text} — if it still fails then: ${remedy}\n`;

describe('D-9668: CCRC_SETUP_NEXT=1 defers the FAILs the setup step settles', () => {
  it('the texts are the checks\' own: every detail these cases print is written in the shipped check file', () => {
    const src = readFileSync(CHECKS_SRC, 'utf8');
    for (const f of SOURCE_FRAGMENTS) expect(src, f).toContain(f);
  });

  it('a cured FAIL of each of the three prints one SKIP line naming the measured text and its remedy, no FAIL, and the doctor exits 0', () => {
    const home = healthy('doctor-setup-next-');
    plantTable(home);
    const r = run(home, { ...ALL_CURED, CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).not.toMatch(/^FAIL /m);
    for (const n of DEFERRED) {
      // Review 5951 F8: the FAIL's remedy is not dropped; it rides in the SKIP's detail (a SKIP has no remedy line).
      expect(r.stdout, n).toContain(skipLine(n, CURED[n], `do the thing for ${n}`));
      expect(r.stdout, n).not.toMatch(new RegExp(`^  remedy: do the thing for ${n}`, 'm'));
    }
    expect(r.stdout).toMatch(/^PASS node: fine$/m);
    expect(r.stdout).toMatch(/^summary: 4 checks \(3 skipped\), 1 verdicts — 1 passed, 0 warned, 0 failed$/m);
    expect(r.code, r.stdout).toBe(0);
  });

  it.each(KEPT)('a FAIL of %s that no setup step cures keeps its FAIL and its remedy, and fails the doctor: %s (review 5951 F8)', (n, text) => {
    const home = healthy('doctor-setup-next-kept-');
    plantTable(home);
    const r = run(home, { [ENV[n]]: 'fail', [`${ENV[n]}_TEXT`]: text, CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).toContain(`FAIL ${n}: ${text}\n  remedy: do the thing for ${n}\n`);
    expect(r.stdout).not.toMatch(new RegExp(`^SKIP ${n}: `, 'm'));
    expect(r.code, r.stdout).toBe(1);
  });

  it('the real graphify-path check, with no engine and no session PATH to read, keeps its FAIL before the setup step (review 5958 F7)', () => {
    // Not a stub: the shipped check measures a box with neither the pinned venv nor a `graphify` on PATH, and no session
    // running whose PATH it could read, so it answers from its own `-z "$found"` arm, the arm a fresh Mac's doctor reaches.
    const home = healthy('doctor-setup-next-noengine-');
    rmSync(join(home, '.ccrc', 'graphify-venv'), { recursive: true, force: true });
    rmSync(join(home, '.local', 'bin', 'graphify'), { force: true });
    writeChecks(home, `${readFileSync(CHECKS_SRC, 'utf8')}\nCCRC_DOCTOR_CHECKS=(graphify-path)\n`);
    const r = run(home, { CCRC_SETUP_NEXT: '1' });
    const engine = join(home, '.ccrc', 'graphify-venv', 'bin', 'graphify');
    expect(r.stdout).toContain(`FAIL graphify-path: nothing on $PATH answers 'graphify', and there is no pinned engine at ${engine} either\n`);
    expect(r.stdout).not.toMatch(/^SKIP graphify-path: /m);
    expect(r.code, r.stdout).toBe(1);
  });

  it('the SKIP line carries the check\'s FIRST FAIL line and its remedy only', () => {
    const home = healthy('doctor-setup-next-first-');
    plantTable(home);
    const r = run(home, { T_GIT: 'fail2', T_GIT_TEXT: CURED.git_email, CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).toContain(skipLine('git_email', CURED.git_email, 'r1'));
    expect(r.stdout).not.toContain('the second text');
    expect(r.stdout).not.toContain('r2');
    expect(r.stdout).not.toMatch(/^FAIL /m);
    expect(r.code, r.stdout).toBe(0);
  });

  it('without the variable the same three FAIL, and the doctor exits 1', () => {
    const home = healthy('doctor-setup-next-off-');
    plantTable(home);
    const r = run(home, ALL_CURED);
    for (const n of DEFERRED) expect(r.stdout, n).toContain(`FAIL ${n}: ${CURED[n]}\n`);
    expect(r.stdout).not.toMatch(/^SKIP /m);
    expect(r.stdout).toMatch(/^summary: 4 checks \(0 skipped\), 4 verdicts — 1 passed, 0 warned, 3 failed$/m);
    expect(r.code).toBe(1);
  });

  for (const v of ['0', '', 'yes', '11', ' 1', 'true']) {
    it(`CCRC_SETUP_NEXT=${JSON.stringify(v)} (anything but exactly 1) defers nothing`, () => {
      const home = healthy('doctor-setup-next-other-');
      plantTable(home);
      const r = run(home, { ...ALL_CURED, CCRC_SETUP_NEXT: v });
      for (const n of DEFERRED) expect(r.stdout, n).toContain(`FAIL ${n}: ${CURED[n]}\n`);
      expect(r.stdout).not.toMatch(/^SKIP /m);
      expect(r.code).toBe(1);
    });
  }

  it('another check\'s FAIL is never deferred, whatever its text, and still fails the doctor', () => {
    const home = healthy('doctor-setup-next-node-');
    plantTable(home);
    const r = run(home, { ...ALL_CURED, T_NODE: 'fail', T_NODE_TEXT: CURED.git_email, CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).toContain(`FAIL node: ${CURED.git_email}\n`);
    expect(r.stdout).not.toMatch(/^SKIP node/m);
    expect(r.stdout).toMatch(/^SKIP git_email: /m);
    expect(r.code).toBe(1);
  });

  it('a WARN of a deferred check is printed as measured, and so is a PASS', () => {
    const home = healthy('doctor-setup-next-warn-');
    plantTable(home);
    const r = run(home, { T_GIT: 'warn', T_CRED: 'warn', T_GRAPHIFY: 'pass', CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).toContain('WARN git_email: the warning of git_email\n  remedy: look at git_email\n');
    expect(r.stdout).toContain('WARN credentials: the warning of credentials\n');
    expect(r.stdout).toContain('PASS graphify-path: fine\n');
    expect(r.stdout).not.toMatch(/^SKIP /m);
    expect(r.code, r.stdout).toBe(0);
  });

  it('--fix keeps its say first: a fixer that cures the FAIL leaves the measured PASS, never a SKIP', () => {
    const home = healthy('doctor-setup-next-fix-');
    plantTable(home);
    const real = readFileSync(CHECKS_SRC, 'utf8');
    writeChecks(home, [
      real,
      'CCRC_DOCTOR_CHECKS=(git_email)',
      '_check_git_email() {',
      '  if [ -e "$HOME/cured" ]; then printf "PASS git_email: cured\\n"; return 0; fi',
      `  printf "FAIL git_email: %s\\n  remedy: r\\n" ${shq(CURED.git_email)}; return 1`,
      '}',
      '_fix_git_email() { : > "$HOME/cured"; echo "FIX git_email: cured it"; }',
      '',
    ].join('\n'));
    const r = run(home, { CCRC_SETUP_NEXT: '1' }, ['doctor', '--fix']);
    expect(r.stdout).toContain('PASS git_email: cured');
    expect(r.stdout).not.toMatch(/^SKIP /m);
    expect(r.code, r.stdout).toBe(0);
  });
});

describe('D-9668: _dr_setup_defers is a pure decider, by cause', () => {
  const ask = (home: string, name: string, rc: string, text: string, env: NodeJS.ProcessEnv): number | null => {
    const r = spawnSync(BASH, ['-c', `. ${shq(CHECKS_SRC)}; _dr_setup_defers ${shq(name)} ${shq(rc)} ${shq(text)}`],
      { env: { ...doctorEnv(home), ...env }, encoding: 'utf8' });
    expect(r.stdout, 'a pure decider prints nothing').toBe('');
    return r.status;
  };

  it('answers 0 for exactly the three cured causes at rc 1 under CCRC_SETUP_NEXT=1, and 1 for everything else', () => {
    const home = healthy('doctor-setup-next-decider-');
    for (const n of DEFERRED) expect(ask(home, n, '1', CURED[n], { CCRC_SETUP_NEXT: '1' }), n).toBe(0);
    for (const n of DEFERRED) {
      for (const rc of ['0', '2', '3']) expect(ask(home, n, rc, CURED[n], { CCRC_SETUP_NEXT: '1' }), `${n} rc ${rc}`).toBe(1);
      expect(ask(home, n, '1', CURED[n], {}), `${n} unset`).toBe(1);
      expect(ask(home, n, '1', CURED[n], { CCRC_SETUP_NEXT: '0' }), `${n} 0`).toBe(1);
      expect(ask(home, n, '1', '', { CCRC_SETUP_NEXT: '1' }), `${n} no text`).toBe(1);
    }
    for (const [n, text] of KEPT) expect(ask(home, n, '1', text, { CCRC_SETUP_NEXT: '1' }), `${n}: ${text}`).toBe(1);
    // A cause is its own check's: another check's cured text, or another name with that text, is not deferred.
    expect(ask(home, 'git_email', '1', CURED.credentials, { CCRC_SETUP_NEXT: '1' })).toBe(1);
    for (const n of ['node', 'gh', 'git', 'disk', 'git_email2', 'xgit_email']) {
      expect(ask(home, n, '1', CURED.git_email, { CCRC_SETUP_NEXT: '1' }), n).toBe(1);
    }
  });

  it('the three names are entries of the shipped check table (a rename cannot leave a dead name)', () => {
    const home = healthy('doctor-setup-next-names-');
    const r = spawnSync(BASH, ['-c', `. ${shq(CHECKS_SRC)}; printf '%s\\n' "\${CCRC_DOCTOR_CHECKS[@]}"`],
      { env: doctorEnv(home), encoding: 'utf8' });
    const table = r.stdout.split('\n');
    for (const n of DEFERRED) expect(table, n).toContain(n);
  });
});
