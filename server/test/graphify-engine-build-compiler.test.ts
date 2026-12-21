// The code map's engine build (ccd/graphify-engine-build.sh), effortless install wave 11 fix round 2 (L3), driven with stub
// interpreters so nothing is downloaded or compiled:
//   - a failed pip install whose lines show a missing C compiler names that cause and the build tools, never "the package index
//     is unreachable";
//   - a wheel that failed to build for another reason names the failed build;
//   - any other failure keeps its text;
//   - when the default python3 is 3.15 or later and a python3.13 is on the box, the venv is made with python3.13.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { mkTmp } from './tmpHelpers.js';

const SCRIPT = resolve(__dirname, '..', '..', 'ccd', 'graphify-engine-build.sh');
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();

/** A stub interpreter named `name` that reports minor `minor` and, as `-m venv <dir>`, plants a `<dir>/bin/python` whose
 *  `-m pip install` prints `pipOut` and exits `pipRc`, and which records who made the venv in `<dir>/made-by`. */
const interpreter = (bin: string, name: string, minor: number, pipOut: string, pipRc: number): void => {
  writeFileSync(join(bin, name), [
    '#!/bin/bash',
    `if [ "$1" = -c ]; then echo ${minor}; exit 0; fi`,
    'if [ "$1 $2" = "-m venv" ]; then',
    '  mkdir -p "$3/bin"',
    `  echo ${name} > "$3/made-by"`,
    `  printf '%s\\n' '#!/bin/bash' 'cat "$HOME/pip-out"' 'exit ${pipRc}' > "$3/bin/python"`,
    '  chmod +x "$3/bin/python"; exit 0',
    'fi',
    'exit 64',
  ].join('\n') + '\n', { mode: 0o755 });
};

function run(opts: { pipOut: string; pipRc?: number; defaultMinor?: number; with313?: boolean; gcc?: boolean; osId?: string }) {
  const home = mkTmp('ccrc-gfx-compiler-');
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  const marker = join(home, '.ccrc', 'graphify-venv.building');
  writeFileSync(marker, 'unit=ccrc-graphify-engine-x\nlog=x\n');
  writeFileSync(join(home, 'pip-out'), `${opts.pipOut}\n`);
  interpreter(bin, 'python3', opts.defaultMinor ?? 12, opts.pipOut, opts.pipRc ?? 1);
  if (opts.with313) interpreter(bin, 'python3.13', 13, opts.pipOut, opts.pipRc ?? 1);
  if (opts.gcc) writeFileSync(join(bin, 'gcc'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const osr = join(home, 'os-release');
  writeFileSync(osr, `NAME="x"\nID=${opts.osId ?? 'fedora'}\nVERSION_ID="1"\n`);
  const venv = join(home, '.ccrc', 'graphify-venv');
  const log = join(home, '.ccrc', 'graphify-venv.log');
  // PATH is the stubs plus the system's tools minus any compiler: a box with none is the case under test.
  const sys = spawnSync(BASH, ['-c', 'for t in awk sed head grep date rm cat sleep mkdir mv chmod tee tr dirname; do command -v "$t"; done'], { encoding: 'utf8' }).stdout.trim().split('\n');
  const tools = join(home, 'tools');
  mkdirSync(tools);
  for (const p of sys) if (p !== '') spawnSync('ln', ['-sf', p, join(tools, p.split('/').pop()!)]);
  const r = spawnSync(BASH, [SCRIPT, venv, '0.9.9', marker, log, 'graphifyy==0.9.9'], {
    env: { PATH: `${bin}:${tools}`, HOME: home, CCRC_BOOTSTRAP_OS_RELEASE: osr }, encoding: 'utf8' });
  return { code: r.status ?? -1, log: existsSync(log) ? readFileSync(log, 'utf8') : '', venv, marker };
}

const GCC_MISSING = [
  'Building wheels for collected packages: tree-sitter',
  "  error: [Errno 2] No such file or directory: 'gcc'",
  '  ERROR: Failed building wheel for tree-sitter',
].join('\n');

describe('graphify-engine-build.sh: a failed pip install names its cause', () => {
  it('a missing C compiler is named, with the build tools per distro family, not the package index', () => {
    const r = run({ pipOut: GCC_MISSING });
    expect(r.code).toBe(1);
    expect(r.log).toMatch(/FAILED: pip install graphifyy==0\.9\.9 failed in .* — a package had to be built from source and this box has no C compiler/);
    expect(r.log).toContain('Fedora: sudo dnf install gcc python3-devel');
    expect(r.log).toContain('Debian, Ubuntu: sudo apt-get install build-essential python3-dev');
    expect(r.log).not.toContain('package index is unreachable');
    expect(existsSync(r.marker), 'the marker is left, as wave 6 settled').toBe(true);
  });

  it('a wheel build that failed with a compiler present names the failed build', () => {
    const r = run({ pipOut: '  error: subprocess-exited-with-error\n  ERROR: Failed building wheel for tree-sitter', gcc: true });
    expect(r.log).toMatch(/FAILED: pip install graphifyy==0\.9\.9 failed in .* — a package failed to build from source/);
    expect(r.log).not.toContain('no C compiler');
    expect(r.log).not.toContain('package index is unreachable');
  });

  it('any other failure keeps today\'s text', () => {
    const r = run({ pipOut: 'ERROR: Could not find a version that satisfies the requirement graphifyy==0.9.9' });
    expect(r.log).toMatch(/FAILED: pip install graphifyy==0\.9\.9 failed in .* — the package index is unreachable or has no such version/);
  });

  it('pip\'s own lines still reach the log', () => {
    expect(run({ pipOut: GCC_MISSING }).log).toContain("No such file or directory: 'gcc'");
  });
});

describe('graphify-engine-build.sh: the interpreter the venv is made with', () => {
  it('a default python3 of 3.15 with a python3.13 on the box: the venv is made with python3.13', () => {
    const r = run({ pipOut: 'x', defaultMinor: 15, with313: true });
    expect(readFileSync(join(r.venv, 'made-by'), 'utf8').trim()).toBe('python3.13');
  });

  it('a default python3 of 3.15 with no python3.13: python3, as before', () => {
    const r = run({ pipOut: 'x', defaultMinor: 15, with313: false });
    expect(readFileSync(join(r.venv, 'made-by'), 'utf8').trim()).toBe('python3');
  });

  it('a default python3 with wheels (3.12) keeps python3 even when a python3.13 is installed', () => {
    const r = run({ pipOut: 'x', defaultMinor: 12, with313: true });
    expect(readFileSync(join(r.venv, 'made-by'), 'utf8').trim()).toBe('python3');
  });

  // The switch is Fedora's only: Ubuntu, Debian and macOS run exactly as before.
  for (const osId of ['ubuntu', 'debian', 'rocky']) {
    it(`${osId} with a 3.15 default and a python3.13 installed keeps python3`, () => {
      const r = run({ pipOut: 'x', defaultMinor: 15, with313: true, osId });
      expect(readFileSync(join(r.venv, 'made-by'), 'utf8').trim()).toBe('python3');
    });
  }

  it('a box with no os-release keeps python3', () => {
    const r = run({ pipOut: 'x', defaultMinor: 15, with313: true, osId: '' });
    expect(readFileSync(join(r.venv, 'made-by'), 'utf8').trim()).toBe('python3');
  });
});
