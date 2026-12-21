// The pinned shellcheck's installer picks the tarball for the runner's architecture (plan P3.3, D-9686): the spot
// runners are arm64, the hosted ones x64, and each tarball has its own pinned digest in shellcheck-baseline.json.
//
// Measured: the real `.github/ci/shellcheck-install.sh` is copied into a fixture tree with a fixture baseline, and run
// with `curl`, `shasum` and `tar` stubbed on PATH, which record what they were asked. Nothing is downloaded.
import { describe, expect, it } from 'vitest';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp } from './tmpHelpers.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const X64_SUM = 'a'.repeat(64);
const ARM_SUM = 'b'.repeat(64);


/** Runs the installer in a fixture tree under `arch` (undefined: RUNNER_ARCH unset); returns its exit, the URL curl
 *  was asked for, and the digest line shasum was asked to check. */
function install(arch: string | undefined): { status: number | null; url: string | null; checked: string | null; stderr: string } {
  const root = mkTmp('ccrc-sc-arch-');
  mkdirSync(join(root, 'tree/.github/ci'), { recursive: true });
  mkdirSync(join(root, 'tree/server/test'), { recursive: true });
  copyFileSync(join(REPO, '.github/ci/shellcheck-install.sh'), join(root, 'tree/.github/ci/shellcheck-install.sh'));
  writeFileSync(join(root, 'tree/server/test/shellcheck-baseline.json'),
    JSON.stringify({ shellcheckVersion: '9.9.9', shellcheckSha256: X64_SUM, shellcheckSha256Aarch64: ARM_SUM, files: {} }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const log = join(root, 'log');
  const stub = (name: string, body: string): void => { writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  // curl: the last argument is the URL; `-o <file>` names where to write.
  stub('curl', `out=""; prev=""; for a in "$@"; do [ "$prev" = -o ] && out="$a"; prev="$a"; done; echo "url ${'$'}{@: -1}" >> "${log}"; : > "$out"`);
  stub('shasum', `read -r line; echo "check $line" >> "${log}"`);
  stub('tar', 'exit 0');
  for (const tool of ['jq', 'bash', 'dirname', 'mkdir', 'cat', 'printf']) {
    const real = ['/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].map((d) => join(d, tool)).find((p) => existsSync(p));
    if (real) stub(tool, `exec "${real}" "$@"`);
  }
  const env: Record<string, string> = { PATH: bin, RUNNER_TEMP: join(root, 'tmp'), GITHUB_PATH: join(root, 'ghpath') };
  if (arch !== undefined) env.RUNNER_ARCH = arch;
  mkdirSync(env.RUNNER_TEMP!);
  const r = spawnSyncGroup(join(bin, 'bash'), ['--noprofile', '--norc', join(root, 'tree/.github/ci/shellcheck-install.sh')],
    { env, encoding: 'utf8', timeout: 30_000 });
  const text = existsSync(log) ? readFileSync(log, 'utf8') : '';
  return {
    status: r.status,
    url: /^url (.+)$/m.exec(text)?.[1] ?? null,
    checked: /^check (.+)$/m.exec(text)?.[1] ?? null,
    stderr: r.stderr,
  };
}

describe('shellcheck-install.sh picks the runner\'s architecture (P3.3)', () => {
  it('X64 fetches linux.x86_64 and checks it against the x86_64 pin', () => {
    const r = install('X64');
    expect(r.status, r.stderr).toBe(0);
    expect(r.url).toBe('https://github.com/koalaman/shellcheck/releases/download/v9.9.9/shellcheck-v9.9.9.linux.x86_64.tar.xz');
    expect(r.checked).toBe(`${X64_SUM}  shellcheck-v9.9.9.linux.x86_64.tar.xz`);
  });

  it('ARM64 fetches linux.aarch64 and checks it against its own pin, never the x86_64 one', () => {
    const r = install('ARM64');
    expect(r.status, r.stderr).toBe(0);
    expect(r.url).toBe('https://github.com/koalaman/shellcheck/releases/download/v9.9.9/shellcheck-v9.9.9.linux.aarch64.tar.xz');
    expect(r.checked).toBe(`${ARM_SUM}  shellcheck-v9.9.9.linux.aarch64.tar.xz`);
  });

  it('RUNNER_ARCH unset reads as X64 (the hosted image always sets it; a local run need not)', () => {
    const r = install(undefined);
    expect(r.status, r.stderr).toBe(0);
    expect(r.url).toMatch(/linux\.x86_64\.tar\.xz$/);
  });

  it('another architecture refuses before any download', () => {
    const r = install('ARM');
    expect(r.status).not.toBe(0);
    expect(r.url).toBeNull();
    expect(r.stderr).toMatch(/RUNNER_ARCH/);
  });
});
