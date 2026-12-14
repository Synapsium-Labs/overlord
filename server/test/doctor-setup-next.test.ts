// D-9668: `ccrc install`'s closing doctor, which install.sh runs BEFORE the setup step, defers the three checks the setup step
// settles (or a new terminal's PATH does) when install.sh says the setup step follows: CCRC_SETUP_NEXT=1.
//
// The fixture is the real check table with its table replaced by a short one and the deferred checks' bodies replaced by stubs
// that answer from the environment (`T_<name>` = fail|warn|pass), so the decider (`_dr_setup_defers`, the real one, sourced from
// the shipped file) and the loop (`cmd_doctor`, the real one) are what is under test, and no check measures the box.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { installDoctorHooks, BASH, CHECKS_SRC, doctorEnv, healthy, runDoctor, shq, writeChecks } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

const DEFERRED = ['git_email', 'credentials', 'graphify-path'] as const;

/** The real table file, then a short table and stubs after it (a later definition wins). */
function plantTable(home: string): void {
  const real = readFileSync(CHECKS_SRC, 'utf8');
  const stub = (name: string, env: string): string => [
    `_check_${name}() {`,
    `  case "\${${env}:-pass}" in`,
    `    fail) printf 'FAIL ${name}: the measured text of ${name}\\n  remedy: do the thing for ${name}\\n'; return 1 ;;`,
    `    fail2) printf 'FAIL ${name}: the first text of ${name}\\n  remedy: r1\\nFAIL ${name}: the second text\\n  remedy: r2\\n'; return 1 ;;`,
    `    warn) printf 'WARN ${name}: the warning of ${name}\\n  remedy: look at ${name}\\n'; return 2 ;;`,
    `    *) printf 'PASS ${name}: fine\\n'; return 0 ;;`,
    '  esac',
    '}',
  ].join('\n');
  writeChecks(home, [
    real,
    '',
    'CCRC_DOCTOR_CHECKS=(git_email credentials graphify-path node)',
    stub('git_email', 'T_GIT'),
    stub('credentials', 'T_CRED'),
    stub('graphify-path', 'T_GRAPHIFY'),
    stub('node', 'T_NODE'),
    '',
  ].join('\n'));
}

const run = (home: string, env: NodeJS.ProcessEnv, args: string[] = ['doctor']) => runDoctor(home, args, env);
const ALL_FAIL = { T_GIT: 'fail', T_CRED: 'fail', T_GRAPHIFY: 'fail' };

describe('D-9668: CCRC_SETUP_NEXT=1 defers the checks the setup step settles', () => {
  it('a FAIL of each of the three prints one SKIP line naming the measured text, no FAIL, and the doctor exits 0', () => {
    const home = healthy('doctor-setup-next-');
    plantTable(home);
    const r = run(home, { ...ALL_FAIL, CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).not.toMatch(/^FAIL /m);
    for (const n of DEFERRED) {
      expect(r.stdout, n).toContain(`SKIP ${n}: measured after the setup step, which runs next: the measured text of ${n}\n`);
      // one line: the FAIL's remedy line is not printed
      expect(r.stdout, n).not.toContain(`do the thing for ${n}`);
    }
    expect(r.stdout).toMatch(/^PASS node: fine$/m);
    expect(r.stdout).toMatch(/^summary: 4 checks \(3 skipped\), 1 verdicts — 1 passed, 0 warned, 0 failed$/m);
    expect(r.code, r.stdout).toBe(0);
  });

  it('the SKIP line carries the check\'s FIRST FAIL line only', () => {
    const home = healthy('doctor-setup-next-first-');
    plantTable(home);
    const r = run(home, { T_GIT: 'fail2', CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).toContain('SKIP git_email: measured after the setup step, which runs next: the first text of git_email\n');
    expect(r.stdout).not.toContain('the second text');
    expect(r.stdout).not.toMatch(/^FAIL /m);
    expect(r.code, r.stdout).toBe(0);
  });

  it('without the variable the same three FAIL, and the doctor exits 1', () => {
    const home = healthy('doctor-setup-next-off-');
    plantTable(home);
    const r = run(home, ALL_FAIL);
    for (const n of DEFERRED) expect(r.stdout, n).toContain(`FAIL ${n}: the measured text of ${n}\n`);
    expect(r.stdout).not.toMatch(/^SKIP /m);
    expect(r.stdout).toMatch(/^summary: 4 checks \(0 skipped\), 4 verdicts — 1 passed, 0 warned, 3 failed$/m);
    expect(r.code).toBe(1);
  });

  for (const v of ['0', '', 'yes', '11', ' 1', 'true']) {
    it(`CCRC_SETUP_NEXT=${JSON.stringify(v)} (anything but exactly 1) defers nothing`, () => {
      const home = healthy('doctor-setup-next-other-');
      plantTable(home);
      const r = run(home, { ...ALL_FAIL, CCRC_SETUP_NEXT: v });
      for (const n of DEFERRED) expect(r.stdout, n).toContain(`FAIL ${n}: the measured text of ${n}\n`);
      expect(r.stdout).not.toMatch(/^SKIP /m);
      expect(r.code).toBe(1);
    });
  }

  it('another check\'s FAIL is never deferred, and still fails the doctor', () => {
    const home = healthy('doctor-setup-next-node-');
    plantTable(home);
    const r = run(home, { ...ALL_FAIL, T_NODE: 'fail', CCRC_SETUP_NEXT: '1' });
    expect(r.stdout).toContain('FAIL node: the measured text of node\n');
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
      '  printf "FAIL git_email: not set\\n  remedy: r\\n"; return 1',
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

describe('D-9668: _dr_setup_defers is a pure decider', () => {
  const ask = (home: string, name: string, rc: string, env: NodeJS.ProcessEnv): number | null => {
    const r = spawnSync(BASH, ['-c', `. ${shq(CHECKS_SRC)}; _dr_setup_defers ${shq(name)} ${shq(rc)}`],
      { env: { ...doctorEnv(home), ...env }, encoding: 'utf8' });
    expect(r.stdout, 'a pure decider prints nothing').toBe('');
    return r.status;
  };

  it('answers 0 for exactly the three names at rc 1 under CCRC_SETUP_NEXT=1, and 1 for everything else', () => {
    const home = healthy('doctor-setup-next-decider-');
    for (const n of DEFERRED) expect(ask(home, n, '1', { CCRC_SETUP_NEXT: '1' }), n).toBe(0);
    for (const n of DEFERRED) {
      for (const rc of ['0', '2', '3']) expect(ask(home, n, rc, { CCRC_SETUP_NEXT: '1' }), `${n} rc ${rc}`).toBe(1);
      expect(ask(home, n, '1', {}), `${n} unset`).toBe(1);
      expect(ask(home, n, '1', { CCRC_SETUP_NEXT: '0' }), `${n} 0`).toBe(1);
    }
    for (const n of ['node', 'gh', 'git', 'disk', 'git_email2', 'xgit_email']) {
      expect(ask(home, n, '1', { CCRC_SETUP_NEXT: '1' }), n).toBe(1);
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
