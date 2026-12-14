// The install proof's machinery (effortless install wave 11, task 3a, call 5008, D-9450, D-9470): the pieces under
// `.github/e2e/` that a hosted runner runs, tested here as far as they can be without a container, a macOS user or a
// build. Hermetic: temp directories, 127.0.0.1 only, no docker, no `tc`, no `sysadminctl`.
//   - times.mjs merge: the schema it holds each leg's file to, the platform it refuses twice, the empty directory;
//   - serve.mjs: bytes and Content-Length, the served-bytes total, every path that tries to leave the root, the methods;
//   - serve-release.sh: its argument refusals only (a build needs a release build);
//   - the stub installer's URL fallback, with a stub `curl` first on PATH;
//   - static pins over boot-linux.sh, macos-user.sh and the three Containerfiles: the lines the legs depend on;
//   - fix round 3 (D-9597, D-9598; D-9667): the doctor verdict's expected WARNs (D-9598's tmpfs-only disk allowance is
//     gone: session temp lives on disk on a tmpfs box, so no leg expects a disk WARN), the /tmp filesystem parser
//     (`tmpFsType`, `tmpAllowance`), the ssh argv of both platforms (`sshBoxArgv`), the static pins over macos-user.sh's
//     ssh login (RUNNER_TEMP refusal, key, authorized_keys, sshd, config, proof, Intel node check) and over drive.mjs
//     (`boxCommand`, the `--user-env` keys, `measureTmpFs` before the doctor, no `sudo -iu` anywhere);
//   - fix round 3 addendum (D-9599, call 5168): the doctor's macOS filevault WARN, allowed only when the leg read
//     `fdesetup status` as exactly "FileVault is Off." and the WARN is the "FileVault is Off, so the secrets stored in"
//     line (`fileVaultState`, `fileVaultAllowance`, the `fileVaultOff` flag), and the driver asking it on macOS legs only.
// The pins are text reads on purpose: those scripts only run on a CI runner, so a red here is the only warning that a
// line the leg depends on went missing.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import * as lib from '../../.github/e2e/lib.mjs';

removeTmpFixturesEachTest();

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E2E = path.join(REPO, '.github', 'e2e');
const STUB_DIR = path.join(REPO, 'server', 'test', 'fixtures', 'stub-claude');
const text = (file: string): string => readFileSync(path.join(E2E, file), 'utf8');
/** A script's code: its comment lines removed (the headers name the same commands the pins look for). */
const codeOf = (file: string): string => text(file).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
/** The `RUN … install …` instruction(s) of a Containerfile, continuation lines included, and nothing else. */
const installLines = (containerfile: string): string => (containerfile.match(/^RUN (?:[^\n]*\\\n)*[^\n]*/gm) ?? []).filter((r) => /\binstall\b/.test(r)).join('\n');

describe('times.mjs merge', () => {
  const good = (platform: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({ platform, seconds: 120.5, shaped: true, bytes: 1000, ...over });
  const put = (dir: string, name: string, value: unknown): void => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  };
  const merge = (dir: string, out: string) => spawnSync('node', [path.join(E2E, 'times.mjs'), 'merge', dir, out], { encoding: 'utf8' });

  it('writes a sorted array of two valid files, one object per platform', () => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-ubuntu-24.04.json', good('ubuntu-24.04'));
    put(dir, 'sub/install-times-darwin-arm64.json', good('darwin-arm64', { shaped: false, seconds: 7 }));
    const run = merge(dir, out);
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([
      { platform: 'darwin-arm64', seconds: 7, shaped: false, bytes: 1000 },
      { platform: 'ubuntu-24.04', seconds: 120.5, shaped: true, bytes: 1000 },
    ]);
  });

  it.each([
    ['an extra key', { ...good('x'), extra: 1 }],
    ['a missing key', { platform: 'x', seconds: 1, shaped: true }],
    ['a wrong type', good('x', { seconds: '12' })],
    ['a wrong type for shaped', good('x', { shaped: 'yes' })],
    ['a negative bytes', good('x', { bytes: -1 })],
    ['a fractional bytes', good('x', { bytes: 1.5 })],
    ['an array', [good('x')]],
  ])('refuses %s, naming the file', (_name, value) => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-ok.json', good('ok'));
    put(dir, 'install-times-bad.json', value);
    const run = merge(dir, out);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('install-times-bad.json');
    expect(existsSync(out)).toBe(false);
  });

  it.skipIf(process.getuid?.() === 0)('refuses an unreadable subdirectory in one line naming it, not a stack trace', () => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-ok.json', good('ok'));
    const closed = path.join(dir, 'closed');
    mkdirSync(closed);
    chmodSync(closed, 0o000);
    try {
      const run = merge(dir, out);
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('closed');
      expect(run.stderr.trim().split('\n')).toHaveLength(1);
      expect(run.stderr).not.toMatch(/\n\s+at /);
      expect(existsSync(out)).toBe(false);
    } finally {
      chmodSync(closed, 0o755);
    }
  });

  it('refuses a file that is not JSON, naming it', () => {
    const dir = mkTmp('e2e-times-');
    put(dir, 'install-times-bad.json', '{not json');
    const run = merge(dir, path.join(dir, 'merged.json'));
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('install-times-bad.json');
  });

  it('refuses two files for one platform', () => {
    const dir = mkTmp('e2e-times-');
    const out = path.join(dir, 'merged.json');
    put(dir, 'install-times-a.json', good('same'));
    put(dir, 'sub/install-times-b.json', good('same'));
    const run = merge(dir, out);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('same');
    expect(existsSync(out)).toBe(false);
  });

  it('writes nothing and exits 0 for a directory with no times file, or no directory', () => {
    const dir = mkTmp('e2e-times-');
    put(dir, 'other.json', good('x'));
    const out = path.join(dir, 'merged.json');
    const empty = merge(dir, out);
    expect(empty.status).toBe(0);
    expect(empty.stdout).toContain('nothing written');
    expect(existsSync(out)).toBe(false);
    const missing = merge(path.join(dir, 'no-such-dir'), out);
    expect(missing.status).toBe(0);
    expect(existsSync(out)).toBe(false);
  });
});

describe('serve.mjs', () => {
  let child: ChildProcess | undefined;
  afterEach(() => { child?.kill('SIGKILL'); child = undefined; });

  /** Start it on a free port (0) over a root that sits inside a parent holding a file it must never serve. */
  async function start(): Promise<{ port: number; root: string; parent: string; logDir: string }> {
    const parent = mkTmp('e2e-serve-');
    const root = path.join(parent, 'root');
    mkdirSync(path.join(root, 'releases'), { recursive: true });
    writeFileSync(path.join(parent, 'secret.txt'), 'TOP-SECRET');
    writeFileSync(path.join(root, 'releases', 'a.txt'), 'hello world\n');
    writeFileSync(path.join(root, 'b.bin'), Buffer.alloc(5000, 7));
    symlinkSync(path.join(parent, 'secret.txt'), path.join(root, 'link.txt'));
    const logDir = path.join(parent, 'log');
    child = spawn('node', [path.join(E2E, 'serve.mjs'), root, '0', logDir], { stdio: ['ignore', 'pipe', 'pipe'] });
    const port = await new Promise<number>((resolve, reject) => {
      let seen = '';
      const timer = setTimeout(() => reject(new Error(`serve.mjs did not listen: ${seen}`)), 15_000);
      child!.stdout!.on('data', (chunk: Buffer) => {
        seen += chunk.toString();
        const m = /listening on (\d+)/.exec(seen);
        if (m) { clearTimeout(timer); resolve(Number(m[1])); }
      });
      child!.on('exit', () => { clearTimeout(timer); reject(new Error(`serve.mjs exited: ${seen}`)); });
    });
    return { port, root, parent, logDir };
  }

  function request(port: number, method: string, rawPath: string): Promise<{ status: number; body: Buffer; length: string | undefined }> {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path: rawPath }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), length: res.headers['content-length'] }));
      });
      req.on('error', reject);
      req.end();
    });
  }

  async function servedBytes(logDir: string, want: number): Promise<number> {
    const file = path.join(logDir, 'served-bytes');
    for (let i = 0; i < 100; i += 1) {
      const n = Number(readFileSync(file, 'utf8').trim());
      if (n === want) return n;
      await new Promise((r) => setTimeout(r, 50));
    }
    return Number(readFileSync(file, 'utf8').trim());
  }

  it('serves a file with a matching Content-Length and keeps the served-bytes total', async () => {
    const { port, logDir } = await start();
    const a = await request(port, 'GET', '/releases/a.txt');
    expect(a.status).toBe(200);
    expect(a.body.toString()).toBe('hello world\n');
    expect(a.length).toBe(String(a.body.length));
    const b = await request(port, 'GET', '/b.bin');
    expect(b.status).toBe(200);
    expect(b.body.length).toBe(5000);
    expect(b.length).toBe('5000');
    expect(await servedBytes(logDir, 12 + 5000)).toBe(12 + 5000);
    const log = readFileSync(path.join(logDir, 'requests.log'), 'utf8').trim().split('\n');
    expect(log).toHaveLength(2);
    expect(log[0]).toMatch(/^\d{4}-\d\d-\d\dT\S+ GET \/releases\/a\.txt 200 12$/);
    expect(log[1]).toMatch(/ GET \/b\.bin 200 5000$/);
  });

  it.each([
    ['a dot-dot path', '/../secret.txt'],
    ['an encoded dot-dot path', '/%2e%2e/secret.txt'],
    ['a deeper escape', '/releases/../../secret.txt'],
    ['an encoded slash escape', '/releases/..%2f..%2fsecret.txt'],
    ['a backslash escape', '/..%5csecret.txt'],
    ['a NUL byte', '/releases/a.txt%00'],
    ['a symlink out of the root', '/link.txt'],
    ['a bad escape sequence', '/%zz'],
  ])('answers 404 and reads nothing outside the root for %s', async (_name, rawPath) => {
    const { port } = await start();
    const res = await request(port, 'GET', rawPath);
    expect(res.status).toBe(404);
    expect(res.body.toString()).not.toContain('TOP-SECRET');
  });

  it('answers 404 for a missing file and a directory, and 405 for a POST', async () => {
    const { port } = await start();
    expect((await request(port, 'GET', '/nope.txt')).status).toBe(404);
    expect((await request(port, 'GET', '/releases')).status).toBe(404);
    const post = await request(port, 'POST', '/releases/a.txt');
    expect(post.status).toBe(405);
    expect(post.body.toString()).not.toContain('hello');
  });

  // A file that cannot be opened after the path resolved (it vanished, or is unreadable) must answer 404 and leave the
  // server up. Root opens anything, so the unreadable-file stand-in only holds for another user.
  it.skipIf(process.getuid?.() === 0)('answers 404, and keeps serving, for a file that cannot be opened after it resolved', async () => {
    const { port, root } = await start();
    const closed = path.join(root, 'closed.txt');
    writeFileSync(closed, 'nobody reads this');
    chmodSync(closed, 0o000);
    const res = await request(port, 'GET', '/closed.txt');
    expect(res.status).toBe(404);
    expect(res.body.toString()).not.toContain('nobody');
    expect((await request(port, 'GET', '/releases/a.txt')).status).toBe(200);
  });

  it('answers HEAD with the length and no body', async () => {
    const { port } = await start();
    const res = await request(port, 'HEAD', '/b.bin');
    expect(res.status).toBe(200);
    expect(res.length).toBe('5000');
    expect(res.body.length).toBe(0);
  });
});

describe('serve-release.sh arguments', () => {
  const run = (...args: string[]) => spawnSync('bash', [path.join(E2E, 'serve-release.sh'), ...args], { encoding: 'utf8' });

  it('refuses no subcommand and an unknown one with usage and exit 2', () => {
    for (const args of [[], ['frobnicate'], ['build'], ['serve', 'only-one']]) {
      const res = run(...args);
      expect(res.status, args.join(' ')).toBe(2);
      expect(res.stderr).toContain('usage: serve-release.sh build');
    }
  });

  it('refuses `serve` over a directory with no site, in one line, exit 1', () => {
    const dir = mkTmp('e2e-release-');
    const res = run('serve', path.join(dir, 'missing'), path.join(dir, 'env'));
    expect(res.status).toBe(1);
    expect(res.stderr.trim().split('\n')).toHaveLength(1);
    expect(res.stderr).toContain('run build first');
    expect(existsSync(path.join(dir, 'env'))).toBe(false);
  });
});

describe('the stub installer\'s URL fallback', () => {
  /** A fixture HOME, a stub `curl` first on PATH, and a copy of the installer with or without `claude` beside it. */
  function rig(withClaude: boolean) {
    const root = mkTmp('e2e-stub-');
    const home = path.join(root, 'home');
    const bin = path.join(root, 'bin');
    const script = path.join(root, 'script');
    for (const d of [home, bin, script]) mkdirSync(d);
    copyFileSync(path.join(STUB_DIR, 'install-claude.sh'), path.join(script, 'install-claude.sh'));
    if (withClaude) copyFileSync(path.join(STUB_DIR, 'claude'), path.join(script, 'claude'));
    const calls = path.join(root, 'curl-calls');
    writeFileSync(path.join(bin, 'curl'), [
      '#!/usr/bin/env bash',
      'printf "%s\\n" "$*" >> "$CURL_CALLS"',
      'out=""',
      'while [ "$#" -gt 0 ]; do if [ "$1" = -o ]; then out="$2"; shift; fi; shift; done',
      'printf "#!/bin/sh\\necho fetched-stub\\n" > "$out"',
      '',
    ].join('\n'));
    chmodSync(path.join(bin, 'curl'), 0o755);
    const run = (extra: Record<string, string>) => spawnSync('bash', [path.join(script, 'install-claude.sh')], {
      encoding: 'utf8',
      env: { HOME: home, PATH: `${bin}:${process.env.PATH}`, CURL_CALLS: calls, ...extra },
    });
    return { home, calls, run, placed: path.join(home, '.local', 'bin', 'claude') };
  }

  it('fetches the stub from CCRC_E2E_STUB_CLAUDE_URL when none sits beside it', () => {
    const r = rig(false);
    const res = r.run({ CCRC_E2E_STUB_CLAUDE_URL: 'http://127.0.0.1:1/claude/claude' });
    expect(res.status, res.stderr).toBe(0);
    expect(statSync(r.placed).mode & 0o777).toBe(0o755);
    expect(readFileSync(r.placed, 'utf8')).toContain('fetched-stub');
    expect(readFileSync(r.calls, 'utf8')).toContain('http://127.0.0.1:1/claude/claude');
  });

  it('refuses in one line naming the variable, and never calls curl, when the variable is empty', () => {
    const r = rig(false);
    const res = r.run({});
    expect(res.status).not.toBe(0);
    expect(res.stderr.trim().split('\n')).toHaveLength(1);
    expect(res.stderr).toContain('CCRC_E2E_STUB_CLAUDE_URL');
    expect(existsSync(r.calls)).toBe(false);
    expect(existsSync(r.placed)).toBe(false);
  });

  it('copies the one beside it and never calls curl', () => {
    const r = rig(true);
    const res = r.run({ CCRC_E2E_STUB_CLAUDE_URL: 'http://127.0.0.1:1/claude/claude' });
    expect(res.status, res.stderr).toBe(0);
    expect(readFileSync(r.placed, 'utf8')).toBe(readFileSync(path.join(STUB_DIR, 'claude'), 'utf8'));
    expect(statSync(r.placed).mode & 0o777).toBe(0o755);
    expect(existsSync(r.calls)).toBe(false);
  });
});

describe('static pins over the legs\' scripts', () => {
  it('boot-linux.sh runs a privileged, host-cgroup container that is removed on exit', () => {
    const line = /docker run\b(?:[^\n]*\\\n)*[^\n]*/.exec(text('boot-linux.sh'))?.[0] ?? '';
    expect(line).toMatch(/docker run\b/);
    expect(line).toContain('--rm');
    expect(line).toContain('--privileged');
    expect(line).toContain('--cgroupns=host');
  });

  it('boot-linux.sh shapes the link to 50 Mbit/s', () => {
    expect(text('boot-linux.sh')).toMatch(/tc qdisc replace dev "\$veth" root tbf rate 50mbit burst 256kb latency 400ms/);
  });

  it('boot-linux.sh checks the user manager and reports a missing one as an error, with no workaround', () => {
    const script = text('boot-linux.sh');
    expect(script).toContain('systemctl --user');
    expect(script).toContain('::error::no systemd user manager');
    expect(script).toMatch(/::error::no systemd user manager[^\n]*\n\s*exit 1/);
    expect(script.indexOf('::error::no systemd user manager')).toBeLessThan(script.indexOf('tc qdisc replace'));
  });

  it('macos-user.sh uninstalls exactly the formulae the bootstrap installs', () => {
    const script = text('macos-user.sh');
    expect(script).toContain('for formula in git bash tmux flock jq coreutils gh; do');
    expect(script).toContain('brew uninstall --ignore-dependencies --force');
  });

  it('macos-user.sh masks the password before anything uses it', () => {
    // Code only: the header comment names the same commands.
    const script = text('macos-user.sh').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const mask = script.indexOf('echo "::add-mask::$password"');
    expect(mask).toBeGreaterThan(-1);
    expect(mask).toBeLessThan(script.indexOf('sysadminctl -addUser'));
    expect(mask).toBeLessThan(script.indexOf('E2E_PASSWORD='));
  });

  it.each(['ubuntu-24.04', 'debian-12', 'fedora'])('Containerfile.%s is a systemd machine with the user and the packages the legs need', (distro) => {
    const file = text(`Containerfile.${distro}`);
    // The install command only: the header comment names the same packages (a dropped one must not stay green).
    const install = installLines(file);
    for (const pkg of ['systemd', 'sudo', 'openssh-server', 'curl']) expect(install, pkg).toMatch(new RegExp(`\\b${pkg}\\b`));
    expect(file).toMatch(/useradd\b[^\n]*\be2e-user\b/);
    expect(file).toContain('e2e-user ALL=(ALL) NOPASSWD:ALL');
    expect(file).toContain('/etc/sudoers.d/e2e-user');
    expect(file).toMatch(/chmod 0440 \/etc\/sudoers\.d\/e2e-user/);
    expect(file).toContain('CMD ["/lib/systemd/systemd"]');
    expect(file).toContain('STOPSIGNAL SIGRTMIN+3');
    expect(file).toContain('ENV container=docker');
    expect(file).toMatch(distro === 'fedora' ? /systemctl enable sshd/ : /systemctl enable ssh\b/);
  });

  it('the Debian-family images carry the pam and dbus packages a user manager needs; Fedora swaps curl', () => {
    for (const distro of ['ubuntu-24.04', 'debian-12']) expect(installLines(text(`Containerfile.${distro}`)), distro).toMatch(/libpam-systemd[^\n]*dbus|dbus[^\n]*libpam-systemd/);
    expect(installLines(text('Containerfile.fedora'))).toContain('dnf install -y --allowerasing');
  });

  it('boot-linux.sh reads the container address from the networks list, not the deprecated field, and refuses an empty one', () => {
    const script = text('boot-linux.sh');
    expect(script).toContain('{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}');
    expect(script).not.toMatch(/\{\{\s*\.NetworkSettings\.IPAddress\s*\}\}/);
    expect(script).toMatch(/\[ -n "\$addr" \] \|\| fail "[^"]*address/);
  });

  it('boot-linux.sh waits for systemd under a 120 s deadline and reports the last answer on timeout', () => {
    const code = codeOf('boot-linux.sh');
    const at = code.indexOf('is-system-running');
    expect(at).toBeGreaterThan(-1);
    const loop = /deadline=\$\(\(SECONDS \+ 120\)\)\nstate=""\nwhile \[ "\$SECONDS" -lt "\$deadline" \]; do[\s\S]*?\ndone\n/.exec(code);
    expect(loop, 'a SECONDS loop of 120 s around the systemd question').not.toBeNull();
    expect(loop![0]).toContain('is-system-running');
    expect(loop![0]).toMatch(/running \| degraded\) .*break/);
    const after = code.slice(loop!.index + loop![0].length);
    expect(after).toMatch(/fail "systemd did not come up within 120 s[^\n]*\$state/);
  });

  it('boot-linux.sh waits for ssh under a 60 s deadline, not a count of tries', () => {
    const code = codeOf('boot-linux.sh');
    expect(code).toMatch(/deadline=\$\(\(SECONDS \+ 60\)\)\nready=""\nwhile \[ "\$SECONDS" -lt "\$deadline" \]; do/);
    expect(code).not.toMatch(/seq 1 60/);
  });

  it('boot-linux.sh captures the qdisc listing before testing it, so no pipe can end early under pipefail', () => {
    const code = codeOf('boot-linux.sh');
    expect(code).toMatch(/shaper="\$\(sudo tc qdisc show dev "\$veth"\)"/);
    expect(code).not.toMatch(/tc qdisc show[^\n]*\|\s*grep/);
  });

  it('boot-linux.sh cites call 5008 only, not the macOS rulings', () => {
    const header = text('boot-linux.sh').split('\n').slice(0, 9).join('\n');
    expect(header).toContain('call 5008');
    expect(header).not.toMatch(/D-9450|D-9470/);
  });

  it('the image build context holds the Containerfiles and nothing else (no node_modules from the driver install)', () => {
    const lines = text('.dockerignore').split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'));
    expect(lines).toEqual(['*', '!Containerfile.*']);
  });

  it('macos-user.sh checks the user exists right after sysadminctl and before anything else uses it', () => {
    const code = codeOf('macos-user.sh');
    const add = code.indexOf('sudo sysadminctl -addUser');
    const check = code.indexOf('id "$user" > /dev/null');
    expect(check).toBeGreaterThan(add);
    expect(check).toBeLessThan(code.indexOf('sudo createhomedir'));
    expect(code).toMatch(/id "\$user" > \/dev\/null[^\n]*\|\| \{[^}]*::error::[^}]*exit 1/);
  });

  // Fix round 3: a process reached through sudo stays in the runner's login session, where launchd refuses the install's
  // user units. The fresh user is reached through an ssh login to localhost instead, which is what an ssh-only Mac is.
  describe('macos-user.sh reaches the fresh user through an ssh login to localhost', () => {
    const code = codeOf('macos-user.sh');
    const at = (needle: string | RegExp): number => (typeof needle === 'string' ? code.indexOf(needle) : code.search(needle));

    // Review fix M2: the key and the config live under RUNNER_TEMP, so a script run without it says so before any use.
    it('refuses to run without RUNNER_TEMP, with an ::error:: and exit 1, before anything uses it', () => {
      const refusal = at(/\[ -n "\$\{RUNNER_TEMP:-\}" \] \|\| \{[^}]*::error::[^}]*exit 1[^}]*\}/);
      expect(refusal, 'a RUNNER_TEMP refusal').toBeGreaterThan(-1);
      expect(refusal).toBeLessThan(at('$RUNNER_TEMP/'));
      expect(refusal).toBeLessThan(at('sudo sysadminctl -addUser'));
    });

    it('makes an ed25519 key pair under RUNNER_TEMP with a 0600 private key', () => {
      expect(code).toContain('key="$RUNNER_TEMP/');
      expect(code).toMatch(/ssh-keygen -q -t ed25519 -N '' [^\n]*-f "\$key"/);
      expect(code).toContain('chmod 600 "$key"');
    });

    it('installs the public key as the user\'s authorized_keys: a 0700 directory and a 0600 file, owned by the user', () => {
      expect(code).toContain('sudo mkdir -p "$home/.ssh"');
      expect(code).toContain('sudo cp "$key.pub" "$home/.ssh/authorized_keys"');
      expect(code).toMatch(/sudo chown -R "\$user:[^\n]*" "\$home\/\.ssh"/);
      expect(code).toContain('sudo chmod 0700 "$home/.ssh"');
      expect(code).toContain('sudo chmod 0600 "$home/.ssh/authorized_keys"');
      expect(at('sudo chown -R "$user:')).toBeLessThan(at('sudo chmod 0700 "$home/.ssh"'));
    });

    it('turns Remote Login on when 127.0.0.1:22 does not answer, tolerates launchctl\'s status, judges by the port and waits 30 s', () => {
      expect(code).toContain('sudo launchctl enable system/com.openssh.sshd');
      expect(code).toContain('sudo launchctl bootstrap system /System/Library/LaunchDaemons/ssh.plist');
      for (const verb of ['enable system/com.openssh.sshd', 'bootstrap system /System/Library/LaunchDaemons/ssh.plist']) {
        expect(code, verb).toMatch(new RegExp(`sudo launchctl ${verb.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} \\|\\| `));
      }
      expect(code).toMatch(/deadline=\$\(\(SECONDS \+ 30\)\)\n\s*while ! sshd_up/);
      expect(code).toMatch(/sshd_up \|\| \{[^}]*::error::[^}]*exit 1/);
      expect(at('sudo launchctl enable')).toBeLessThan(at('sudo launchctl bootstrap'));
      expect(at('sudo launchctl bootstrap')).toBeLessThan(at(/sshd_up \|\| \{/));
    });

    it('adds the user to com.apple.access_ssh when that group exists', () => {
      expect(code).toMatch(/if dseditgroup -o read com\.apple\.access_ssh[^\n]*; then\n\s*sudo dseditgroup -o edit -a "\$user" -t user com\.apple\.access_ssh\n\s*fi/);
    });

    it('writes an ssh config of boot-linux.sh\'s shape with BatchMode yes, so a key failure never waits at a password prompt', () => {
      for (const line of ['Host $host', '  HostName 127.0.0.1', '  User $user', '  IdentityFile $key', '  StrictHostKeyChecking no', '  UserKnownHostsFile /dev/null', '  LogLevel ERROR', '  BatchMode yes']) {
        expect(code, line).toContain(`echo "${line}"`);
      }
      expect(code).toContain('host=e2e-mac');
      expect(code).toContain('cfg="$RUNNER_TEMP/');
      expect(code).toMatch(/\} > "\$cfg"/);
    });

    it('proves the login with `true` before the env file is written, and a failed login is an ::error:: with ssh\'s own words and exit 1', () => {
      const proof = at(/ssh -F "\$cfg"[^\n]*"\$host" true/);
      expect(proof).toBeGreaterThan(-1);
      expect(proof).toBeGreaterThan(at('} > "$cfg"'));
      expect(proof).toBeLessThan(at('echo "E2E_SSH_CONFIG='));
      expect(proof).toBeLessThan(at('> "$envout"'));
      expect(code).toMatch(/measured="\$\(ssh -F "\$cfg"[^\n]*"\$host" true 2>&1\)"/);
      expect(code).toMatch(/if \[ -z "\$proved" \]; then\n\s*echo "::error::[^\n]*\$\(printf '%s' "\$measured"[^\n]*\n\s*exit 1\n\s*fi/);
    });

    it('writes E2E_SSH_CONFIG and E2E_SSH_HOST beside the user and the password', () => {
      expect(code).toContain('echo "E2E_USER=$user"');
      expect(code).toContain('echo "E2E_PASSWORD=$password"');
      expect(code).toContain('echo "E2E_SSH_CONFIG=$cfg"');
      expect(code).toContain('echo "E2E_SSH_HOST=$host"');
      expect(at('echo "E2E_SSH_HOST=$host"')).toBeLessThan(at('> "$envout"'));
    });

    it('the Intel node check asks through the same ssh login, after the ssh setup, and the error names where the Node directory is mentioned', () => {
      const check = /found="\$\(ssh -F "\$cfg" -o ConnectTimeout=10 "\$host" "\/bin\/bash -lc 'command -v node \|\| true'"\)"/.exec(code);
      expect(check, 'the check goes through ssh -F "$cfg" "$host", with a connect timeout').not.toBeNull();
      // Review fix M5: a failure of this ssh is its own ::error:: and exit 1, not a silent stop under set -e.
      expect(code.slice(check!.index)).toMatch(/^[^\n]*\|\| \{[^}]*::error::macos-user\.sh: the Intel node check's ssh login failed[^}]*exit 1[^}]*\}/);
      expect(check!.index).toBeGreaterThan(at(/ssh -F "\$cfg"[^\n]*"\$host" true/));
      expect(code).toContain("::error::Node is on the fresh user's PATH ($found)");
      const block = code.slice(check!.index);
      for (const file of ['/etc/paths ', '/etc/paths.d/*', '/etc/profile', '/etc/zprofile', '/etc/bashrc', '"$home"/.zshrc', '"$home"/.bash_profile']) expect(block, file).toContain(file);
      expect(block).toContain('sudo grep -qsF -- "$nodedir" "$f"');
    });

    it('uses neither sudo -iu nor launchctl asuser anywhere in its code, and runs nothing of the installer as root', () => {
      expect(code).not.toMatch(/sudo\s+-iu|sudo\s+-u\b|launchctl\s+asuser/);
      expect(code).not.toMatch(/ssh [^\n]*root@/);
    });

    it('its header lists the ssh login and the two new variables, and no longer says the user is reached with sudo -iu', () => {
      const header = text('macos-user.sh').split('\n').filter((l) => /^#/.test(l)).join('\n');
      expect(header).toContain('E2E_SSH_CONFIG');
      expect(header).toContain('E2E_SSH_HOST');
      expect(header).toContain('authorized_keys');
      expect(header).toContain('com.openssh.sshd');
      expect(header).not.toContain('sudo -iu');
    });

    it('stays in the bash 3.2 subset (no mapfile, no local -A, no ${x,,})', () => {
      expect(code).not.toMatch(/\bmapfile\b|\breadarray\b|local -A|\$\{[A-Za-z_]+(,,|\^\^)\}/);
    });
  });

  it('serve.mjs says why it binds every interface', () => {
    const header = text('serve.mjs').split('\n').filter((l) => l.startsWith('//')).join('\n');
    expect(header).toMatch(/0\.0\.0\.0 on purpose/);
    expect(header).toMatch(/ephemeral/);
  });
});

// Task 3b: the driver's pure decisions (`.github/e2e/lib.mjs`). drive.mjs itself runs on a hosted runner only (it drives a
// container or a fresh macOS user), so here it is only syntax-checked; every rule it applies is lib.mjs's and tested below.
describe('the install driver: lib.mjs', () => {
  const PASSWORD = 'pw-0123456789abcdef';
  /** The one command's terminal, in the order the finish asks (consent, stub sign-in, GitHub, name, email, the two project prompts). */
  const SESSION: string[] = [
    'install.sh: proceed with this plan? [y/N] ',
    '\u001b[1mInstalling\u001b[0m the tools…\r\n',
    '\u001b[32mSigning in to Claude\u001b[0m (follow the steps below).\r\nOpen this URL to sign in: https://claude.example.invalid/stub-login\r\n',
    'Signed in.\r\nSign in to GitHub now? [Y/n] ',
    'Your name for git commits: ',
    'Your email for git commits: ',
    'Repository URL (Enter for an empty project): ',
    'Project name [first-project]: ',
    'Console: http://127.0.0.1:7788/\r\nFrom your own computer, reach it with: ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box\r\n',
  ];
  const ANSWERS = ['y\r', 'e2e-stub-code\r', 'n\r', 'E2E Runner\r', 'e2e@example.invalid\r', '\r', '\r'];
  const run = (chunks: string[], options: { password?: string } = {}, startMs = 1000) => {
    const responder = lib.createResponder(options);
    const answers: string[] = [];
    const notes: string[] = [];
    const failures: string[] = [];
    chunks.forEach((chunk, i) => {
      const r = responder.feed(chunk, startMs + i * 1000);
      answers.push(...r.answers);
      notes.push(...r.notes);
      failures.push(...r.failures);
    });
    return { responder, answers, notes, failures, captures: responder.captures() };
  };

  describe('stripAnsi and redact', () => {
    it('removes colours, cursor moves, titles and charset escapes, and turns CRLF into LF', () => {
      expect(lib.stripAnsi('\u001b[1;32mok\u001b[0m \u001b[2K\u001b[1Gdone\u001b]0;title\u0007 \u001b(Bx\r\n')).toBe('ok done x\n');
      expect(lib.stripAnsi('a\u001b]8;;http://x\u001b\\link\u001b]8;;\u001b\\b\u0007')).toBe('alinkb');
    });
    it('redact replaces every occurrence of a secret and leaves a too-short one alone', () => {
      expect(lib.redact(`x ${PASSWORD} y ${PASSWORD}`, PASSWORD)).toBe('x *** y ***');
      expect(lib.redact('abc', 'abc')).toBe('abc');
      expect(lib.redact('abc', undefined)).toBe('abc');
    });
  });

  describe('the responder', () => {
    it('answers the one command in order, with the first-question time and the console and tunnel captures', () => {
      const r = run(SESSION);
      expect(r.answers).toEqual(ANSWERS);
      expect(r.failures).toEqual([]);
      // the "Signing in to Claude" chunk is the third feed: startMs 1000 + 2 * 1000
      expect(r.captures.firstQuestionMs).toBe(3000);
      expect(r.captures.consoleUrl).toBe('http://127.0.0.1:7788/');
      expect(r.captures.tunnelLine).toBe('ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box');
    });

    it('feeding the same terminal one character at a time gives the same answers, each once, and the same captures', () => {
      const whole = SESSION.join('');
      const r = run([...whole]);
      expect(r.answers).toEqual(ANSWERS);
      expect(r.captures.consoleUrl).toBe('http://127.0.0.1:7788/');
      expect(r.captures.tunnelLine).toBe('ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box');
    });

    it('a prompt cut across two feeds matches once, when it is whole (and an escape cut in two is not half-stripped)', () => {
      const r = run(['install.sh: proceed with th', 'is plan? [y/N] ', 'Your name for git comm', 'its: ']);
      expect(r.answers).toEqual(['y\r', 'E2E Runner\r']);
      // an escape sequence cut inside a prompt: held back, so the prompt still reads whole once the escape is complete
      expect(run(['Project name \u001b[1', 'm[first-project]:']).answers).toEqual(['\r']);
      expect(run(['Project name \u001b', '[1m[first-project]:']).answers).toEqual(['\r']);
      const split = run(['Console: http://127.0.0.1:77', '88/\r\n']);
      expect(split.captures.consoleUrl).toBe('http://127.0.0.1:7788/');
      const early = run(['Console: http://127.0.0.1:77']);
      expect(early.captures.consoleUrl).toBeNull();
    });

    it('the earliest match after the cursor wins, so several prompts in one feed are answered in the order they appear', () => {
      const r = run(['Your email for git commits: Your name for git commits: Sign in to GitHub now? [Y/n] ']);
      expect(r.answers).toEqual(['e2e@example.invalid\r', 'E2E Runner\r', 'n\r']);
    });

    it('does not answer a prompt twice when more text arrives after it', () => {
      const r = run(['install.sh: proceed with this plan? [y/N] ', 'one more line\r\n', 'and another\r\n']);
      expect(r.answers).toEqual(['y\r']);
    });

    it('the project chooser prompt is answered with Enter when it shows', () => {
      const r = run(['Use one of them (type its name), or Enter to add a new one: ', 'Repository URL (Enter for an empty project): ', 'Project name [first-project]: ']);
      expect(r.answers).toEqual(['\r', '\r', '\r']);
    });

    it('without "Signing in to Claude" the first GitHub, name or project prompt stands in for the first question', () => {
      const r = run(['install.sh: proceed with this plan? [y/N] ', 'noise\r\n', 'Your name for git commits: ', 'Sign in to GitHub now? [Y/n] ']);
      expect(r.captures.firstQuestionMs).toBe(3000);
      const none = run(['install.sh: proceed with this plan? [y/N] ']);
      expect(none.captures.firstQuestionMs).toBeNull();
    });

    it('the sign-in retry prompt is a failure, answered n', () => {
      const r = run(['Open this URL to sign in: https://claude.example.invalid/stub-login\r\n', 'Claude is not signed in. Try again? [Y/n] ']);
      expect(r.answers).toEqual(['e2e-stub-code\r', 'n\r']);
      expect(r.failures).toEqual(['stub sign-in did not take']);
      expect(r.captures.failures).toEqual(['stub sign-in did not take']);
    });

    it('the password rule answers a prompt that ends the buffer, at most 3 times, and never returns the password in a loggable field', () => {
      const prompts = ['[sudo] password for e2e-user: ', 'Password: ', 'Password:', 'Password: '];
      const r = run(prompts, { password: PASSWORD });
      expect(r.answers).toEqual([`${PASSWORD}\r`, `${PASSWORD}\r`, `${PASSWORD}\r`]);
      // the fourth prompt is an immediate, named failure (not a wait), and is not answered
      expect(r.failures).toEqual(['sudo asked for the password a fourth time']);
      expect(r.captures.failures).toEqual(['sudo asked for the password a fourth time']);
      const loggable = JSON.stringify({ notes: r.notes, failures: r.failures, captures: r.captures });
      expect(loggable).not.toContain(PASSWORD);
      expect(loggable).toContain('value withheld');
    });

    it('the repository-URL and project-name prompts are answered at most 3 times each; a 4th ask is a named failure', () => {
      const url = 'Repository URL (Enter for an empty project): ';
      const name = 'Project name [first-project]: ';
      const a = run([url, name, url, name, url, name, url]);
      expect(a.answers).toEqual(['\r', '\r', '\r', '\r', '\r', '\r']);
      expect(a.failures).toEqual(['the finish asked for the repository URL a 4th time']);
      const b = run([name, name, name, name]);
      expect(b.answers).toHaveLength(3);
      expect(b.failures).toEqual(['the finish asked for the project name a 4th time']);
      // the other prompts stay uncapped
      expect(run(Array(5).fill('Your name for git commits: ')).answers).toHaveLength(5);
    });

    it('the password rule needs the prompt at the end of the text, and is absent without a password', () => {
      expect(run(['the Password: policy is strong\r\nnext line\r\n'], { password: PASSWORD }).answers).toEqual([]);
      expect(run(['Password: '], {}).answers).toEqual([]);
      // answered once per prompt: the text after the answered prompt does not re-fire it
      const r = run(['Password: ', 'Sorry, try again.\r\n', 'Password: '], { password: PASSWORD });
      expect(r.answers).toHaveLength(2);
    });
  });

  describe('parseEnvFile and parseArgs', () => {
    it('reads KEY=value lines: the first = splits, comments and blank lines are skipped, CR is dropped, a later line wins', () => {
      expect(lib.parseEnvFile('# c\n\nE2E_PORT=8765\r\nE2E_X=a=b=c\nbad line\nE2E_PORT=9000\nE2E_EMPTY=\n')).toEqual({ E2E_PORT: '9000', E2E_X: 'a=b=c', E2E_EMPTY: '' });
    });
    it('missingKeys names the keys that are absent or empty', () => {
      expect(lib.missingKeys({ A: '1', B: '' }, ['A', 'B', 'C'])).toEqual(['B', 'C']);
    });
    it('parseArgs takes the documented flags, and refuses an unknown one, a missing one, both or neither env, and a bad case', () => {
      const base = ['--platform', 'debian-12', '--case', 'pipe', '--serve-env', 's.env', '--boot-env', 'b.env', '--out', 'o', '--logs', 'l'];
      expect(lib.parseArgs(base)).toEqual({ ok: true, args: { platform: 'debian-12', caseName: 'pipe', serveEnv: 's.env', bootEnv: 'b.env', userEnv: null, out: 'o', logs: 'l' } });
      expect(lib.parseArgs(['--platform', 'darwin-arm64', '--case', 'one-command', '--serve-env', 's', '--user-env', 'u', '--out', 'o', '--logs', 'l'])).toMatchObject({ ok: true, args: { bootEnv: null, userEnv: 'u' } });
      expect(lib.parseArgs([...base, '--user-env', 'u'])).toMatchObject({ ok: false });
      expect(lib.parseArgs(base.filter((_, i) => i < 4 || i > 5))).toMatchObject({ ok: false });
      expect(lib.parseArgs([...base, '--extra', 'x'])).toMatchObject({ ok: false });
      expect(lib.parseArgs(base.slice(0, 8))).toMatchObject({ ok: false });
      expect(lib.parseArgs(base.map((a) => (a === 'pipe' ? 'both' : a)))).toMatchObject({ ok: false });
    });
  });

  describe('doctorVerdict', () => {
    const lines = (...l: string[]) => `${l.join('\n')}\n`;
    const ok = lines('PASS tmux: /usr/bin/tmux', 'WARN gh_auth: gh is not signed in', '  remedy: run gh auth login', 'SKIP x: not here');
    it('exit 0 with gh_auth the only WARN is ok', () => {
      expect(lib.doctorVerdict(0, ok)).toMatchObject({ ok: true, reason: '', warnNames: ['gh_auth'] });
    });
    it('gh_auth plus approval-key-colocated (expected on a one-box install) is ok; without gh_auth it is not', () => {
      const v = lib.doctorVerdict(0, ok + 'WARN approval-key-colocated: the approval key sits on the server box\n');
      expect(v).toMatchObject({ ok: true, reason: '', warnNames: ['approval-key-colocated', 'gh_auth'] });
      const lone = lib.doctorVerdict(0, lines('PASS tmux: ok', 'WARN approval-key-colocated: x'));
      expect(lone.ok).toBe(false);
      expect(lone.reason).toContain('gh_auth');
    });
    it('a venv "building" WARN is not ok and is listed', () => {
      const v = lib.doctorVerdict(0, ok + 'WARN code_map: the code map\'s venv is building\n');
      expect(v.ok).toBe(false);
      expect(v.reason).toContain("WARN code_map: the code map's venv is building");
    });
    it('any other WARN is not ok and is listed', () => {
      const v = lib.doctorVerdict(0, ok + 'WARN sizing: not applied\n');
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('WARN sizing: not applied');
    });
    it('exit 1 is not ok, naming the exit and the FAIL lines', () => {
      const v = lib.doctorVerdict(1, ok + 'FAIL server: not answering\n');
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('doctor exited 1');
      expect(v.reason).toContain('FAIL server: not answering');
    });
    it('no gh_auth WARN at all is not ok', () => {
      const v = lib.doctorVerdict(0, lines('PASS gh_auth: authenticated', 'PASS tmux: ok'));
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('gh_auth');
    });
    it('an indented note that looks like a verdict does not count; ANSI colour does not hide a WARN', () => {
      expect(lib.doctorVerdict(0, ok + '  WARN other: a note under a verdict\n').ok).toBe(true);
      expect(lib.doctorVerdict(0, ok + '\u001b[33mWARN other: coloured\u001b[0m\n').ok).toBe(false);
    });

    // Fix round 3 (D-9597): the snapshot question is the operator's own, which no fresh box can answer.
    const SNAPSHOT = 'WARN snapshot-posture: not stated: whether the provider keeps backups or snapshots of this box, which would hold ~/.cc-secrets, is the operator\'s answer, and doctor does not guess it\n';
    it('snapshot-posture is expected beside gh_auth (D-9597); gh_auth stays required and an unknown WARN stays unexpected', () => {
      expect(lib.doctorVerdict(0, ok + SNAPSHOT)).toMatchObject({ ok: true, reason: '', warnNames: ['gh_auth', 'snapshot-posture'] });
      const lone = lib.doctorVerdict(0, lines('PASS tmux: ok', SNAPSHOT.trim()));
      expect(lone.ok).toBe(false);
      expect(lone.reason).toContain('gh_auth');
      const other = lib.doctorVerdict(0, ok + SNAPSHOT + 'WARN snapshot-postures: a different check\n');
      expect(other.ok).toBe(false);
      expect(other.reason).toContain('WARN snapshot-postures: a different check');
      expect(other.reason).not.toContain('WARN snapshot-posture:');
    });

    // D-9667 (closing D-9598's allowance): session temp lives on disk on a box whose /tmp is a tmpfs, and the doctor
    // measures that root, so a disk WARN is expected on NO leg, a tmpfs one included. D-9598 had allowed the
    // "<n> GiB free on /tmp (" line there, because session temp was RAM.
    const DISK_TMP = 'WARN disk: 7 GiB free on /tmp (claude-tmp), 0% of bytes and 0% of inodes used — getting tight (a ccd workspace is a full clone, and every deploy leaves another ~/ccrc-backups/<ts>/)\n';
    it.each([
      ['no third argument', undefined],
      ['an empty object', {}],
      ['a leg that measured /tmp as a tmpfs (D-9598 allowed it; D-9667 does not)', { tmpIsTmpfs: true, measured: '/tmp is tmpfs' } as never],
      ['tmpIsTmpfs false', { tmpIsTmpfs: false } as never],
      ['tmpIsTmpfs null (the probe failed)', { tmpIsTmpfs: null } as never],
    ])('a disk WARN naming /tmp is unexpected with %s', (_name, allow) => {
      const v = lib.doctorVerdict(0, ok + DISK_TMP, allow);
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('unexpected warning: WARN disk: 7 GiB free on /tmp');
    });
    // Every other disk WARN is unexpected too (the other mounts, the UNKNOWN line), tmpfs leg or not.
    it.each([
      ['the root', 'WARN disk: 7 GiB free on / (home, claude-tmp), 40% of bytes and 1% of inodes used — getting tight (a ccd workspace)'],
      ['another mount', 'WARN disk: 9 GiB free on /mnt/data (home), 80% of bytes and 1% of inodes used — getting tight'],
      ['/var/tmp, which only contains the letters', 'WARN disk: 7 GiB free on /var/tmp (x), 0% of bytes — getting tight'],
      ['a name that only starts with /tmp', 'WARN disk: 7 GiB free on /tmpfs-data (x), 0% of bytes — getting tight'],
      ['a mount below /tmp', 'WARN disk: 7 GiB free on /tmp/x (claude-tmp), 0% of bytes — getting tight'],
      ['no path at all', 'WARN disk: df printed nothing this check could read'],
      ['the UNKNOWN line, which names a session-temp path under /tmp and an unreadable home', 'WARN disk: df printed nothing this check could read for home (/home/e2e-user), claude-tmp (/tmp/claude-1000), so free space was never measured there'],
      ['the UNKNOWN line for /tmp itself', 'WARN disk: df printed nothing this check could read for claude-tmp (/tmp), so free space was never measured there'],
    ])('a disk WARN that is not the "free on /tmp (" line is unexpected too: %s', (_name, line) => {
      const v = lib.doctorVerdict(0, `${ok}${line}\n`, { measured: '/tmp is tmpfs' });
      expect(v.ok).toBe(false);
      expect(v.reason).toContain(`unexpected warning: ${line}`);
    });
    it('what the leg measured of /tmp is added beside an unexpected disk WARN, and only then', () => {
      const red = lib.doctorVerdict(0, ok + DISK_TMP, { measured: 'the filesystem of /tmp could not be measured: df -P /tmp exited 255' });
      expect(red.ok).toBe(false);
      expect(red.reason).toContain('unexpected warning: WARN disk:');
      expect(red.reason).toContain('what was measured of /tmp: the filesystem of /tmp could not be measured: df -P /tmp exited 255');
      // nothing to add when no disk WARN stands
      expect(lib.doctorVerdict(0, ok, { measured: '/tmp is tmpfs' }).reason).toBe('');
    });
    it('the other verdict rules are unchanged: a FAIL disk line, a failing exit and a missing gh_auth still stand', () => {
      const failDisk = lib.doctorVerdict(1, ok + 'FAIL disk: 1024 MiB free on /tmp (claude-tmp), 90% of bytes used — past the FAIL line\n');
      expect(failDisk.ok).toBe(false);
      expect(failDisk.reason).toContain('failing check: FAIL disk:');
      expect(lib.doctorVerdict(0, lines('PASS tmux: ok', 'PASS disk: 90 GiB free on /home/e2e-user (home), 3% of bytes and 0% of inodes used')).reason).toContain('gh_auth');
    });
    // Fix round 3 addendum (D-9599, call 5168): hosted macOS runners run with FileVault off, so the doctor's darwin check
    // WARNs there. The driver allows that one WARN only when it read `fdesetup status` on the leg and the first line was
    // exactly "FileVault is Off." AND the WARN line is the "FileVault is Off, so the secrets stored in" shape.
    const FV_OFF = 'WARN filevault: FileVault is Off, so the secrets stored in ~/.cc-secrets, ~/.ccrc/linear sit unencrypted and any copy of this disk holds them\n  remedy: turn FileVault on in System Settings\n';
    const FV_OTHER: Array<[string, string]> = [
      ['FileVault is turning off', 'WARN filevault: FileVault is turning off (fdesetup status: Decryption in progress), so the secrets stored in ~/.cc-secrets will sit unencrypted'],
      ['fdesetup is not on PATH', 'WARN filevault: fdesetup is not on PATH, so whether FileVault is on was not measured'],
      ['fdesetup status answered something else', "WARN filevault: fdesetup status answered 'nothing', so whether FileVault is on was not measured"],
      ['the Off sentence only further into the line', 'WARN filevault: note: FileVault is Off, so the secrets stored in ~/.cc-secrets sit unencrypted'],
    ];
    it('a filevault WARN of the "FileVault is Off" shape is expected only when the leg read FileVault as Off (D-9599)', () => {
      expect(lib.doctorVerdict(0, ok + FV_OFF, { fileVaultOff: true })).toMatchObject({ ok: true, reason: '', warnNames: ['filevault', 'gh_auth'] });
    });
    it.each([
      ['no third argument', undefined],
      ['an empty object', {}],
      ['fileVaultOff false', { fileVaultOff: false }],
      ['fileVaultOff null (the probe failed)', { fileVaultOff: null }],
      ['a truthy word that is not true', { fileVaultOff: 'Off' as never }],
      ['only the tmpfs flag (no longer an option at all)', { tmpIsTmpfs: true } as never],
    ])('the Off filevault WARN is unexpected with %s', (_name, allow) => {
      const v = lib.doctorVerdict(0, ok + FV_OFF, allow);
      expect(v.ok).toBe(false);
      expect(v.reason).toContain('unexpected warning: WARN filevault: FileVault is Off');
    });
    it.each(FV_OTHER)('every other filevault WARN stays unexpected even when the box reads Off: %s', (_name, line) => {
      const v = lib.doctorVerdict(0, `${ok}${line}\n`, { fileVaultOff: true });
      expect(v.ok).toBe(false);
      expect(v.reason).toContain(`unexpected warning: ${line}`);
    });
    it('the filevault allowance does not reach the disk WARN, and a tmpfs leg does not allow the filevault WARN', () => {
      expect(lib.doctorVerdict(0, ok + DISK_TMP, { fileVaultOff: true }).ok).toBe(false);
      expect(lib.doctorVerdict(0, ok + FV_OFF, { measured: '/tmp is tmpfs' } as never).ok).toBe(false);
      expect(lib.doctorVerdict(0, ok + DISK_TMP + FV_OFF, { fileVaultOff: true }).ok).toBe(false);
      expect(lib.doctorVerdict(0, ok + FV_OFF, { fileVaultOff: true })).toMatchObject({ ok: true, reason: '' });
    });
    it('what the leg measured of FileVault is added beside an unexpected filevault WARN, and only then', () => {
      const failed = lib.doctorVerdict(0, ok + FV_OFF, { fileVaultOff: false, fileVaultMeasured: 'the state of FileVault could not be measured: fdesetup status exited 1' });
      expect(failed.ok).toBe(false);
      expect(failed.reason).toContain('what was measured of FileVault: the state of FileVault could not be measured: fdesetup status exited 1');
      expect(lib.doctorVerdict(0, ok + FV_OFF, { fileVaultOff: true, fileVaultMeasured: 'FileVault is Off' }).reason).toBe('');
      expect(lib.doctorVerdict(0, ok, { fileVaultOff: false, fileVaultMeasured: 'FileVault is On' }).reason).toBe('');
    });
    it('lib.mjs cites D-9599 and call 5168 where it allows the filevault WARN', () => {
      const source = text('lib.mjs');
      expect(source).toContain('D-9599');
      expect(source).toContain('call 5168');
    });
    it('lib.mjs says why the snapshot warning is expected (D-9597) and why no disk warning is (D-9667, closing D-9598)', () => {
      const source = text('lib.mjs');
      expect(source).toContain('D-9597');
      expect(source).toContain('D-9598');
      expect(source).toContain('D-9667');
      expect(source).not.toMatch(/Fedora's done-when 3 is not met by this allowance/);
      expect(source, 'the disk allowance is gone: no per-mount line shape is read any more').not.toContain('FREE_ON_TMP');
      // Review fix M3: the snapshot check is measured on the Linux legs; on macOS it SKIPs.
      expect(source).toContain('every Linux leg prints this WARN');
      expect(source).not.toMatch(/every leg prints/);
    });
  });

  // Fix round 3 (D-9598): the filesystem type of /tmp, read from the box's own `df -P /tmp` and `mount`.
  describe('tmpFsType and tmpAllowance', () => {
    const DF_HEADER = 'Filesystem     1024-blocks    Used Available Capacity Mounted on';
    const LINUX_MOUNTS = [
      'proc on /proc type proc (rw,nosuid,nodev,noexec,relatime)',
      'tmpfs on /run type tmpfs (rw,nosuid,nodev,seclabel,size=3266304k,nr_inodes=819200,mode=755)',
    ];
    it('reads tmpfs from a Linux mount line', () => {
      const df = `${DF_HEADER}\ntmpfs              8165752       4   8165748       1% /tmp\n`;
      const mount = [...LINUX_MOUNTS, 'overlay on / type overlay (rw,relatime,lowerdir=/a:/b,upperdir=/c,workdir=/d)', 'tmpfs on /tmp type tmpfs (rw,nosuid,nodev,seclabel,nr_inodes=1048576)'].join('\n');
      expect(lib.tmpFsType(df, `${mount}\n`)).toEqual({ type: 'tmpfs', reason: '' });
    });
    it('reads ext4 and overlay when /tmp has no mount of its own (df names the root)', () => {
      const df = `${DF_HEADER}\n/dev/vda1         41152812 9876543  31276269      25% /\n`;
      const ext4 = ['/dev/vda1 on / type ext4 (rw,relatime,discard,errors=remount-ro)', ...LINUX_MOUNTS].join('\n');
      expect(lib.tmpFsType(df, ext4)).toEqual({ type: 'ext4', reason: '' });
      const dfOverlay = `${DF_HEADER}\noverlay            41152812 9876543  31276269      25% /\n`;
      const overlay = ['overlay on / type overlay (rw,relatime,lowerdir=/a,upperdir=/c,workdir=/d)', ...LINUX_MOUNTS].join('\n');
      expect(lib.tmpFsType(dfOverlay, overlay)).toEqual({ type: 'overlay', reason: '' });
    });
    it('reads apfs from a macOS mount line, where /tmp is a link df follows to the data volume', () => {
      const df = 'Filesystem   512-blocks      Used Available Capacity  Mounted on\n/dev/disk3s5  965595304 215423720 612345678    26%    /System/Volumes/Data\n';
      const mount = [
        '/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)',
        'devfs on /dev (devfs, local, nobrowse)',
        '/dev/disk3s5 on /System/Volumes/Data (apfs, local, journaled, nobrowse, protect, root data)',
        'map auto_home on /System/Volumes/Data/home (autofs, automounted, nobrowse)',
      ].join('\n');
      expect(lib.tmpFsType(df, `${mount}\n`)).toEqual({ type: 'apfs', reason: '' });
    });
    it('a later mount of the same point shadows an earlier one, and only the exact mount point counts', () => {
      const df = `${DF_HEADER}\ntmpfs 100 1 99 1% /tmp\n`;
      expect(lib.tmpFsType(df, '/dev/vda1 on /tmp type ext4 (rw)\ntmpfs on /tmp type tmpfs (rw)\n').type).toBe('tmpfs');
      expect(lib.tmpFsType(df, 'tmpfs on /tmp type tmpfs (rw)\n/dev/vda1 on /tmp type ext4 (rw)\n').type).toBe('ext4');
      // /tmp/sub and /tmpfs are other mounts, not /tmp
      const other = lib.tmpFsType(df, 'tmpfs on /tmp/sub type tmpfs (rw)\ntmpfs on /tmpfs type tmpfs (rw)\n');
      expect(other.type).toBeNull();
      expect(other.reason).toContain('/tmp');
    });
    it('a mount point with a space in it is read whole', () => {
      const df = `${DF_HEADER}\n/dev/sdb1 100 1 99 1% /mnt/my disk\n`;
      expect(lib.tmpFsType(df, '/dev/sdb1 on /mnt/my disk type ext4 (rw)\n').type).toBe('ext4');
    });
    it.each([
      ['empty text', '', '', 'no second line'],
      ['garbage', 'not a df table at all\nnor this line\n', 'tmpfs on /tmp type tmpfs (rw)\n', 'df -P /tmp'],
      ['only the header', `${DF_HEADER}\n`, 'tmpfs on /tmp type tmpfs (rw)\n', 'no second line'],
      ['a df row with no mount point', `${DF_HEADER}\ntmpfs 100 1 99 1%\n`, 'tmpfs on /tmp type tmpfs (rw)\n', 'df -P /tmp'],
      ['an empty mount table', `${DF_HEADER}\ntmpfs 100 1 99 1% /tmp\n`, '', 'no line of the mount table'],
      ['a mount table that does not name the mount point', `${DF_HEADER}\ntmpfs 100 1 99 1% /tmp\n`, 'garbage\nmore garbage\n', 'no line of the mount table'],
      ['a mount line whose type cannot be read', `${DF_HEADER}\ntmpfs 100 1 99 1% /tmp\n`, 'tmpfs on /tmp type\n', 'no line of the mount table'],
    ])('answers null with a reason for %s', (_name, df, mount, reason) => {
      const r = lib.tmpFsType(df, mount);
      expect(r.type).toBeNull();
      expect(r.reason).toContain(reason);
    });
    it('answers null with a reason for text that is not text at all', () => {
      expect(lib.tmpFsType(undefined as never, null as never)).toMatchObject({ type: null });
      expect(lib.tmpFsType(undefined as never, null as never).reason).not.toBe('');
    });

    it('tmpAllowance: the leg\'s log line (D-9667) says no disk WARN is expected on any /tmp, and every answer says what was measured', () => {
      expect(lib.tmpAllowance({ type: 'tmpfs', reason: '' })).toEqual({
        tmpIsTmpfs: true,
        measured: '/tmp is tmpfs',
        line: '/tmp is tmpfs; session temp is on disk (D-9667), so no disk WARN is expected',
      });
      const ext4 = lib.tmpAllowance({ type: 'ext4', reason: '' });
      expect(ext4.tmpIsTmpfs).toBe(false);
      expect(ext4.measured).toBe('/tmp is ext4');
      expect(ext4.line).toBe('/tmp is ext4, not tmpfs, so no disk WARN is expected (D-9667)');
      const failed = lib.tmpAllowance({ type: null, reason: 'df -P /tmp exited 255' });
      expect(failed.tmpIsTmpfs).toBe(false);
      expect(failed.measured).toBe('the filesystem of /tmp could not be measured: df -P /tmp exited 255');
      expect(failed.line).toContain('df -P /tmp exited 255');
      expect(failed.line).toContain('no disk WARN is expected');
    });
  });

  // Fix round 3 addendum (D-9599, call 5168): what `fdesetup status` said on a macOS leg.
  describe('fileVaultState and fileVaultAllowance', () => {
    it('reads On and Off from the first line, which must be exactly "FileVault is On." or "FileVault is Off."', () => {
      expect(lib.fileVaultState('FileVault is On.\n')).toEqual({ state: 'on', reason: '' });
      expect(lib.fileVaultState('FileVault is Off.\n')).toEqual({ state: 'off', reason: '' });
      // CRLF, a colour escape and leading blank lines do not change the first line
      expect(lib.fileVaultState('\r\n\u001b[1mFileVault is Off.\u001b[0m\r\n')).toEqual({ state: 'off', reason: '' });
      // a later line does not change it either: Off with a deferred-enablement note is still Off
      expect(lib.fileVaultState('FileVault is Off.\nDeferred enablement appears to be active for user "x".\n').state).toBe('off');
    });
    it('answers null with the reason when decryption is in progress, wherever the line stands (the doctor reads it first)', () => {
      for (const t of ['FileVault is Off.\nDecryption in progress: "Decrypting" 42%\n', 'FileVault is On.\nDecryption in progress: 7%\n']) {
        const r = lib.fileVaultState(t);
        expect(r.state, t).toBeNull();
        expect(r.reason).toContain('Decryption in progress');
      }
    });
    it.each([
      ['empty text', '', 'printed nothing'],
      ['blank lines only', '\n  \n', 'printed nothing'],
      ['garbage', 'zsh: command not found: fdesetup\n', 'answered'],
      ['the Off sentence without its full stop', 'FileVault is Off\n', 'answered'],
      ['the Off sentence with more on its line', 'FileVault is Off. (maybe)\n', 'answered'],
      ['the right sentence on a later line only', 'warning: something\nFileVault is Off.\n', 'answered'],
    ])('answers null with a reason for %s', (_name, input, reason) => {
      const r = lib.fileVaultState(input);
      expect(r.state).toBeNull();
      expect(r.reason).toContain(reason);
    });
    it('answers null with a reason for text that is not text at all', () => {
      expect(lib.fileVaultState(undefined as never)).toMatchObject({ state: null });
      expect(lib.fileVaultState(null as never).reason).not.toBe('');
    });

    it('fileVaultAllowance: only a measured Off allows the filevault WARN, and every answer says what was measured', () => {
      expect(lib.fileVaultAllowance({ state: 'off', reason: '' })).toEqual({
        fileVaultOff: true,
        measured: 'FileVault is Off',
        line: "FileVault is Off, so the doctor's filevault WARN is expected (D-9599)",
      });
      const on = lib.fileVaultAllowance({ state: 'on', reason: '' });
      expect(on.fileVaultOff).toBe(false);
      expect(on.measured).toBe('FileVault is On');
      expect(on.line).toBe("FileVault is On, so the doctor's filevault WARN is not expected (D-9599)");
      const failed = lib.fileVaultAllowance({ state: null, reason: 'fdesetup status exited 1' });
      expect(failed.fileVaultOff).toBe(false);
      expect(failed.measured).toBe('the state of FileVault could not be measured: fdesetup status exited 1');
      expect(failed.line).toContain('fdesetup status exited 1');
      expect(failed.line).toContain('not expected');
    });
  });

  // Fix round 3: macOS is reached the way an ssh-only Mac is, through an ssh login to localhost.
  describe('sshBoxArgv', () => {
    it('Linux: ssh -F <config> (-tt|-T) <host> <the command as one word>', () => {
      expect(lib.sshBoxArgv({ config: '/r/e2e-ssh-config', host: 'e2e-box', tty: true, cmd: 'curl -fsSL x | bash' })).toEqual(['-F', '/r/e2e-ssh-config', '-tt', 'e2e-box', 'curl -fsSL x | bash']);
      expect(lib.sshBoxArgv({ config: '/r/e2e-ssh-config', host: 'e2e-box', tty: false, cmd: 'true' })).toEqual(['-F', '/r/e2e-ssh-config', '-T', 'e2e-box', 'true']);
    });
    it.each([[true, '-tt'], [false, '-T']])('macOS (tty %s): ssh -F <config> %s <host> /bin/bash -l <script file>, never sudo', (tty, flag) => {
      const argv = lib.sshBoxArgv({ config: '/r/e2e-mac-ssh-config', host: 'e2e-mac', tty, cmd: 'echo hi; curl x | bash', scriptFile: '/tmp/e2e-drive-AbC123/run.sh' });
      expect(argv).toEqual(['-F', '/r/e2e-mac-ssh-config', flag, 'e2e-mac', '/bin/bash', '-l', '/tmp/e2e-drive-AbC123/run.sh']);
      // the command itself is in the script file, never on the ssh line
      expect(argv.join(' ')).not.toContain('curl');
      for (const word of argv) expect(word).not.toMatch(/sudo|^-iu$|asuser/);
    });
  });

  describe('what the box must say', () => {
    it('isRunning is `$1 == id && $3 == "running"`', () => {
      const ls = 'acct-first-project  claude  running  idle\nother  claude  stopped  x\n';
      expect(lib.isRunning(ls, 'acct-first-project')).toBe(true);
      expect(lib.isRunning(ls, 'other')).toBe(false);
      expect(lib.isRunning(ls, 'acct')).toBe(false);
      expect(lib.isRunning('x acct-first-project running\n', 'acct-first-project')).toBe(false);
      expect(lib.isRunning('acct-first-project claude stopped running\n', 'acct-first-project')).toBe(false);
      expect(lib.isRunning(ls, '')).toBe(false);
    });
    it('sessionIdOf reads session.id from setup.json, and null for anything else', () => {
      expect(lib.sessionIdOf('{"session":{"id":"a-first-project"}}')).toBe('a-first-project');
      expect(lib.sessionIdOf('{"session":"skipped"}')).toBeNull();
      expect(lib.sessionIdOf('not json')).toBeNull();
    });
    it('setupOpen needs claude "open" and a non-empty claudeCommand', () => {
      expect(lib.setupOpen('{"claude":"open","claudeCommand":"claude auth login"}')).toBe(true);
      expect(lib.setupOpen('{"claude":"open","claudeCommand":""}')).toBe(false);
      expect(lib.setupOpen('{"claude":"done","claudeCommand":"x"}')).toBe(false);
      expect(lib.setupOpen('<html>')).toBe(false);
    });
    it('consolePort reads the port of a 127.0.0.1 console URL only', () => {
      expect(lib.consolePort('http://127.0.0.1:7788/')).toBe(7788);
      expect(lib.consolePort('http://127.0.0.1:7788')).toBe(7788);
      expect(lib.consolePort('http://example.com:7788/')).toBeNull();
      expect(lib.consolePort('http://127.0.0.1:99999/')).toBeNull();
      expect(lib.consolePort(null)).toBeNull();
    });
  });

  describe('tunnelArgv', () => {
    it('turns the exact line into the runner-side argv, with -F <cfg> -N -o ExitOnForwardFailure=yes after ssh', () => {
      expect(lib.tunnelArgv('ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box', '/tmp/cfg')).toEqual({
        ok: true,
        port: 7788,
        argv: ['ssh', '-F', '/tmp/cfg', '-N', '-o', 'ExitOnForwardFailure=yes', '-L', '7788:127.0.0.1:7788', 'e2e-user@e2e-box'],
      });
    });
    it.each([
      ['a wrong user', 'ssh -L 7788:127.0.0.1:7788 root@e2e-box'],
      ['a wrong host', 'ssh -L 7788:127.0.0.1:7788 e2e-user@other'],
      ['different ports', 'ssh -L 7788:127.0.0.1:7789 e2e-user@e2e-box'],
      ['a wrong local address', 'ssh -L 7788:0.0.0.0:7788 e2e-user@e2e-box'],
      ['an extra word', 'ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box -o ProxyCommand=x'],
      ['a leading word', 'sudo ssh -L 7788:127.0.0.1:7788 e2e-user@e2e-box'],
      ['port 0', 'ssh -L 0:127.0.0.1:0 e2e-user@e2e-box'],
      ['a port too large', 'ssh -L 70000:127.0.0.1:70000 e2e-user@e2e-box'],
    ])('refuses %s', (_name, line) => {
      expect(lib.tunnelArgv(line, '/tmp/cfg')).toMatchObject({ ok: false });
    });
    it('refuses a line that was never captured', () => {
      expect(lib.tunnelArgv(null, '/tmp/cfg')).toMatchObject({ ok: false });
    });
  });

  describe('the byte counters', () => {
    it('parseTcSent reads the first `Sent <n> bytes`', () => {
      const tc = 'qdisc tbf 8001: root refcnt 2 rate 50Mbit burst 256Kb lat 400ms \n Sent 1234567 bytes 987 pkt (dropped 0, overlimits 12 requeues 0) \n backlog 0b 0p requeues 0\n';
      expect(lib.parseTcSent(tc)).toBe(1234567);
      expect(lib.parseTcSent('qdisc noqueue 0: root\n')).toBeNull();
    });
    it('parseNetstatIbytes reads the <Link#…> row, with or without an Address column', () => {
      const withAddress = [
        'Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll',
        'en0       1500  192.168.64    192.168.64.5       1200345     -  111111111   800123     -  222222222     -',
        'en0       1500  <Link#6>      f2:18:98:aa:bb:cc  1200345     0  987654321   800123     0  123456789     0',
      ].join('\n');
      expect(lib.parseNetstatIbytes(withAddress)).toBe(987654321);
      const noAddress = [
        'Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll',
        'utun3     1380  <Link#9>                         12     0       4096       10     0       2048     0',
      ].join('\n');
      expect(lib.parseNetstatIbytes(noAddress)).toBe(4096);
      const header = 'Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll';
      expect(lib.parseNetstatIbytes(`${header}\nen0 1500 192.168.64 192.168.64.5 1 - 5 1 - 5 -\n`)).toBeNull();
      expect(lib.parseNetstatIbytes('en0 1500 <Link#6> aa:bb 1 0 5 1 0 5 0\n')).toBeNull();
    });
    it('parseDefaultInterface and parseServedBytes', () => {
      expect(lib.parseDefaultInterface('   route to: default\ndestination: default\n  interface: en0\n      flags: <UP>\n')).toBe('en0');
      expect(lib.parseDefaultInterface('no route\n')).toBeNull();
      expect(lib.parseServedBytes('12345\n')).toBe(12345);
      expect(lib.parseServedBytes('12 34')).toBeNull();
      expect(lib.parseServedBytes('')).toBeNull();
    });
  });

  describe('the times record and the 300 s gate', () => {
    it('Linux: seconds = (tFirst - t0)/1000 to one decimal, shaped true, exactly the four keys', () => {
      const r = lib.timesRecord({ platform: 'ubuntu-24.04', shaped: true, t0Ms: 1000, tFirstMs: 121234, bytes: 5000 });
      expect(r).toEqual({ platform: 'ubuntu-24.04', seconds: 120.2, shaped: true, bytes: 5000 });
      expect(Object.keys(r).sort()).toEqual(['bytes', 'platform', 'seconds', 'shaped']);
    });
    it('macOS: wall + bytes*8/50e6 to one decimal, shaped false', () => {
      const r = lib.timesRecord({ platform: 'darwin-arm64', shaped: false, t0Ms: 0, tFirstMs: 10000, bytes: 1_000_000_000 });
      expect(r).toEqual({ platform: 'darwin-arm64', seconds: 170, shaped: false, bytes: 1_000_000_000 });
      expect(lib.timesRecord({ platform: 'p', shaped: false, t0Ms: 0, tFirstMs: 1050, bytes: 1_234_567 }).seconds).toBe(1.2);
      expect(Object.keys(r).sort()).toEqual(['bytes', 'platform', 'seconds', 'shaped']);
    });
    it('bytes is an integer of at least 0', () => {
      expect(lib.timesRecord({ platform: 'p', shaped: true, t0Ms: 0, tFirstMs: 1000, bytes: -5 }).bytes).toBe(0);
      expect(lib.timesRecord({ platform: 'p', shaped: true, t0Ms: 0, tFirstMs: 1000, bytes: 10.6 }).bytes).toBe(11);
    });
    it('the gate fails only a shaped record over 300 s', () => {
      expect(lib.timesGate({ platform: 'p', seconds: 300, shaped: true, bytes: 0 }).ok).toBe(true);
      const over = lib.timesGate({ platform: 'p', seconds: 300.1, shaped: true, bytes: 0 });
      expect(over.ok).toBe(false);
      expect(over.reason).toContain('300');
      expect(lib.timesGate({ platform: 'p', seconds: 900, shaped: false, bytes: 0 }).ok).toBe(true);
    });
    it('what the record holds is what times.mjs accepts', () => {
      const dir = mkTmp('e2e-drive-times-');
      const rec = lib.timesRecord({ platform: 'fedora', shaped: true, t0Ms: 0, tFirstMs: 90000, bytes: 42 });
      writeFileSync(path.join(dir, 'install-times-fedora.json'), JSON.stringify(rec));
      const out = path.join(dir, 'merged.json');
      const merged = spawnSync('node', [path.join(E2E, 'times.mjs'), 'merge', dir, out], { encoding: 'utf8' });
      expect(merged.status, merged.stderr).toBe(0);
      expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual([rec]);
    });
  });

  describe('the commands and URLs', () => {
    const urls = lib.urlsFor({ hostAddr: '172.17.0.1', port: '8765' });
    it('the three URLs and the NAME=value words', () => {
      expect(urls.base).toBe('http://172.17.0.1:8765');
      expect(urls.words).toBe('CCRC_RELEASE_BASE_URL=http://172.17.0.1:8765/releases CCRC_CLAUDE_INSTALLER_URL=http://172.17.0.1:8765/claude/install-claude.sh CCRC_E2E_STUB_CLAUDE_URL=http://172.17.0.1:8765/claude/claude');
      expect(lib.urlsFor({ hostAddr: undefined, port: '8765' }).base).toBe('http://127.0.0.1:8765');
    });
    it('the one command pipes the served install.sh into bash with the three variables', () => {
      expect(lib.oneCommand(urls)).toBe(`curl -fsSL http://172.17.0.1:8765/install.sh | ${urls.words} bash`);
    });
    it('the fallback saves the file and runs it with --yes and the git identity; the pipe case closes stdin first', () => {
      const fallback = lib.fallbackInstall(urls);
      expect(fallback).toContain('curl -fsSL -o "$HOME/install.sh" http://172.17.0.1:8765/install.sh && ');
      expect(fallback).toContain("CCRC_SETUP_GIT_NAME='E2E Runner' CCRC_SETUP_GIT_EMAIL=e2e@example.invalid bash \"$HOME/install.sh\" --yes");
      const pipe = lib.pipeInstall(urls);
      expect(pipe.startsWith('exec 0<&-; curl -fsSL http://172.17.0.1:8765/install.sh | ')).toBe(true);
      expect(pipe).toContain("CCRC_SETUP_GIT_NAME='E2E Runner' CCRC_SETUP_GIT_EMAIL=e2e@example.invalid bash -s -- --yes");
    });
    it('a probe puts the installed tools on PATH first', () => {
      expect(lib.probeScript('git config --global user.email')).toBe('export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; git config --global user.email');
    });
  });

  // Fix round 1 (G2): the bootstrap's exit is its final doctor's, run before the finish while Claude is not signed in.
  describe('bootstrapVerdict', () => {
    it('the one command must exit 0', () => {
      expect(lib.bootstrapVerdict('one-command', 0)).toEqual({ ok: true, failure: null, notice: null });
      expect(lib.bootstrapVerdict('one-command', 1)).toEqual({ ok: false, failure: 'the one command exited 1', notice: null });
    });
    it.each(['fallback', 'pipe'])('in the %s case a non-zero exit is a notice, not a failure', (c) => {
      expect(lib.bootstrapVerdict(c, 0)).toEqual({ ok: true, failure: null, notice: null });
      expect(lib.bootstrapVerdict(c, 1)).toEqual({ ok: true, failure: null, notice: 'bootstrap exited 1 (its final doctor, run before the finish)' });
      expect(lib.bootstrapVerdict(c, 3).notice).toBe('bootstrap exited 3 (its final doctor, run before the finish)');
    });
    it.each(['fallback', 'pipe'])('in the %s case a failed connection (ssh 255, no exit at all) is still a failure', (c) => {
      expect(lib.bootstrapVerdict(c, 255)).toMatchObject({ ok: false, notice: null });
      expect(lib.bootstrapVerdict(c, 255).failure).toContain('255');
      expect(lib.bootstrapVerdict(c, -1)).toMatchObject({ ok: false });
    });
  });

  // Fix round 1 (G3): a session that came up after the finish's own 30 s wait has no id in setup.json.
  describe('deriveSessionId and the account probe', () => {
    const none = JSON.stringify({ version: 1, project: { name: 'first-project', at: 1 }, session: null });
    it('the recorded id wins', () => {
      expect(lib.deriveSessionId('{"session":{"id":"acct-a-first-project"},"project":{"name":"first-project"}}', 'acct-b\n')).toEqual({ ok: true, id: 'acct-a-first-project', source: 'setup.json' });
    });
    it('without one it is <account>-<project>, from the roster\'s first account and setup.json\'s project', () => {
      expect(lib.deriveSessionId(none, 'acct-b\n')).toEqual({ ok: true, id: 'acct-b-first-project', source: 'derived' });
      expect(lib.deriveSessionId(none, '\nacct-b\nsecond\n')).toMatchObject({ ok: false });
    });
    it.each([
      ['no project', '{"version":1,"project":null,"session":null}', 'acct-b'],
      ['an unreadable setup.json', 'not json', 'acct-b'],
      ['no account', none, ''],
      ['an account with odd characters', none, 'acct b; rm'],
      ['a project with odd characters', '{"project":{"name":"a b"},"session":null}', 'acct-b'],
    ])('names the reason when there is %s', (_n, setup, account) => {
      const d = lib.deriveSessionId(setup, account);
      expect(d.ok).toBe(false);
      expect(typeof d.reason).toBe('string');
      expect(d.reason).not.toBe('');
    });
    it('the account probe reads the first home-able account of the roster projection, as the finish does', () => {
      expect(lib.ACCOUNT_PROBE).toContain('$HOME/.ccrc/accounts.sh');
      expect(lib.ACCOUNT_PROBE).toContain('CCRC_HOME_ABLE[0]');
    });
  });

  // Fix round 1 (m1): the venv build's marker, its log and the state a bound that passed reports.
  describe('the venv marker', () => {
    const unit = 'unit=run-r1234.service\nlog=/home/e2e-user/.ccrc/graphify-venv.log\nenv=/home/e2e-user/.ccrc/x.env\n';
    it('parseMarker reads unit, pid and log', () => {
      expect(lib.parseMarker(unit)).toEqual({ unit: 'run-r1234.service', pid: null, log: '/home/e2e-user/.ccrc/graphify-venv.log' });
      expect(lib.parseMarker('pid=4242\nlog=/Users/e2e-user/.ccrc/graphify-venv.log\n')).toMatchObject({ unit: null, pid: 4242 });
      expect(lib.parseMarker('')).toEqual({ unit: null, pid: null, log: null });
    });
    it('the alive probe asks systemd for a unit and kill -0 for a pid, and refuses to splice an odd value', () => {
      expect(lib.venvAliveProbe(unit)).toContain("systemctl --user is-active 'run-r1234.service'");
      expect(lib.venvAliveProbe('pid=4242\n')).toBe('kill -0 4242');
      expect(lib.venvAliveProbe('log=/x\n')).toBeNull();
      expect(lib.venvAliveProbe("unit=a'; rm -rf x\n")).toBeNull();
    });
    it('the log word is the marker\'s log= path, else the default path', () => {
      expect(lib.venvLogWord(unit)).toBe("'/home/e2e-user/.ccrc/graphify-venv.log'");
      expect(lib.venvLogWord('pid=1\n')).toBe('"$HOME/.ccrc/graphify-venv.log"');
      expect(lib.venvLogWord("log=/x'; echo\n")).toBe('"$HOME/.ccrc/graphify-venv.log"');
      expect(lib.venvLogWord(null)).toBe('"$HOME/.ccrc/graphify-venv.log"');
    });
    const BASE = "the code map's venv build did not finish within 15 minutes";
    it('the bound failure names a dead job, a slow one, and a missing venv', () => {
      expect(lib.venvBoundFailure({ marker: unit, alive: false })).toBe(`${BASE}; its job is dead: the marker stands, naming unit run-r1234.service, and that job is gone`);
      expect(lib.venvBoundFailure({ marker: 'pid=4242\n', alive: false })).toContain('naming pid 4242');
      expect(lib.venvBoundFailure({ marker: 'log=/x\n', alive: false })).toContain('naming neither a unit nor a pid');
      expect(lib.venvBoundFailure({ marker: unit, alive: true })).toBe(`${BASE}; its job is still running (slow, not dead)`);
      expect(lib.venvBoundFailure({ marker: null, alive: null })).toBe(`${BASE}; no marker stands, so the venv itself is missing`);
    });

    // Final fix wave (m-B): a build whose job is gone never writes the venv, so the wait stops at once and names it.
    it('the wait stops after two "gone" readings in a row, fails by name, and never at one', () => {
      const gone = { ready: false, marker: unit, alive: false };
      const first = lib.venvWaitStep(0, gone);
      expect(first).toEqual({ done: false, failure: null, dead: 1 });
      const second = lib.venvWaitStep(first.dead, gone);
      expect(second.done).toBe(true);
      expect(second.failure).toBe("the code map's venv build died before it finished (the wait stopped at once, not at the 15 minute bound): the marker stands, naming unit run-r1234.service, and that job is gone");
      expect(lib.venvWaitStep(0, { ready: false, marker: 'pid=4242\n', alive: false }).dead).toBe(1);
      expect(lib.venvWaitStep(1, { ready: false, marker: 'pid=4242\n', alive: false }).failure).toContain('naming pid 4242');
    });

    it('the wait keeps going while the job is alive, unread, or has no marker, and starts the count again after such a reading', () => {
      expect(lib.venvWaitStep(1, { ready: false, marker: unit, alive: true })).toEqual({ done: false, failure: null, dead: 0 });
      expect(lib.venvWaitStep(1, { ready: false, marker: unit, alive: null })).toEqual({ done: false, failure: null, dead: 0 });
      expect(lib.venvWaitStep(1, { ready: false, marker: null, alive: false })).toEqual({ done: false, failure: null, dead: 0 });
      expect(lib.venvWaitStep(1, { ready: false, marker: '  \n', alive: false })).toEqual({ done: false, failure: null, dead: 0 });
    });

    // Final fix re-review (minor): only the test's own answers are a reading; a failed ssh (255) or a timed-out probe (-1)
    // is unread, so two connection failures never read as "the build died".
    it('the alive reading is the test\'s own exit only: 0 alive, 1 gone, anything else (ssh 255, timeout -1) unread', () => {
      expect(lib.venvAliveReading(0)).toBe(true);
      expect(lib.venvAliveReading(1)).toBe(false);
      expect(lib.venvAliveReading(255)).toBeNull();
      expect(lib.venvAliveReading(-1)).toBeNull();
      expect(lib.venvAliveReading(127)).toBeNull();
      expect(lib.venvAliveReading(null)).toBeNull();
      expect(text('drive.mjs')).toContain('alive = lib.venvAliveReading((await probe(ctx, test)).code)');
      expect(text('drive.mjs')).toContain('alive = test === null ? false : lib.venvAliveReading((await probe(ctx, test)).code)');
      expect(lib.venvBoundFailure({ marker: unit, alive: null })).toBe(`${BASE}; whether its job is alive could not be read (the probe got no answer from the job's own test)`);
    });

    it('the venv standing ends the wait with no failure, whatever else was read', () => {
      expect(lib.venvWaitStep(1, { ready: true, marker: unit, alive: false })).toEqual({ done: true, failure: null, dead: 0 });
    });

    it('drive.mjs feeds every poll of the venv wait through lib.venvWaitStep and keeps the build\'s log when it stops early', () => {
      const source = text('drive.mjs');
      const at = source.indexOf('async function assertVenv');
      expect(at).toBeGreaterThan(-1);
      const body = source.slice(at, source.indexOf('async function assertDoctor'));
      expect(body).toContain('lib.venvWaitStep(');
      expect(body).toContain('keepVenvLog(');
    });
  });

  // Fix round 1 (m3, G1): the byte counter and the times record's outcome, before the assertions run.
  describe('bytesDelta and timesOutcome', () => {
    it('bytesDelta needs both readings, in order', () => {
      expect(lib.bytesDelta(100, 350)).toEqual({ ok: true, bytes: 250 });
      expect(lib.bytesDelta(null, 350)).toMatchObject({ ok: false });
      expect(lib.bytesDelta(100, null)).toMatchObject({ ok: false });
      expect(lib.bytesDelta(500, 100)).toMatchObject({ ok: false });
    });
    const base = { platform: 'debian-12', shaped: true, t0Ms: 0, tFirstMs: 100000, before: 10, after: 5010 };
    it('measured and within the gate: the record, no failure', () => {
      expect(lib.timesOutcome(base)).toEqual({ record: { platform: 'debian-12', seconds: 100, shaped: true, bytes: 5000 }, failures: [], notes: ['times: {"platform":"debian-12","seconds":100,"shaped":true,"bytes":5000}'] });
    });
    it('over the 300 s gate: the record is still returned (to be written first), with the gate failure beside it', () => {
      const o = lib.timesOutcome({ ...base, tFirstMs: 400000 });
      expect(o.record).toMatchObject({ seconds: 400 });
      expect(o.failures).toHaveLength(1);
      expect(o.failures[0]).toContain('300');
    });
    it('an unmeasured counter: no record, one failure naming it, and the run goes on', () => {
      const o = lib.timesOutcome({ ...base, before: null });
      expect(o.record).toBeNull();
      expect(o.failures).toHaveLength(1);
      expect(o.failures[0]).toContain('bytes unmeasured');
      expect(o.failures[0]).toContain('no times file');
    });
    it('no first question: no record, one failure', () => {
      const o = lib.timesOutcome({ ...base, tFirstMs: null });
      expect(o.record).toBeNull();
      expect(o.failures).toEqual(['the finish never asked a question, so there is no time to record']);
    });
  });

  // Fix round 1 (m5): an argument error still ends with the usual FAIL line.
  describe('argTag', () => {
    it('reads the platform and the case from a broken argument list, or ?', () => {
      expect(lib.argTag(['--platform', 'debian-12', '--case', 'pipe', '--bogus'])).toBe('debian-12 pipe');
      expect(lib.argTag(['--case', 'pipe'])).toBe('? pipe');
      expect(lib.argTag([])).toBe('? ?');
      expect(lib.argTag(['--platform'])).toBe('? ?');
    });
  });

  describe('drive.mjs', () => {
    it('is valid JavaScript (node --check)', () => {
      const check = spawnSync('node', ['--check', path.join(E2E, 'drive.mjs')], { encoding: 'utf8' });
      expect(check.status, check.stderr).toBe(0);
    });
    it('writes its transcript through redact, and carries no password into any line it prints', () => {
      const source = text('drive.mjs');
      expect(source).toContain('lib.redact(data, ctx.password)');
      const printed = source.split('\n').filter((l) => /\b(say|console\.(log|error))\(/.test(l));
      expect(printed.filter((l) => /password/i.test(l))).toEqual([]);
    });
    it('fix round 1: the times file is written before the assertions run, from lib.timesOutcome, and a dead interactive run is killed hard', () => {
      const source = text('drive.mjs');
      const write = source.indexOf('install-times-${ctx.args.platform}.json');
      expect(write).toBeGreaterThan(-1);
      expect(source).toContain('lib.timesOutcome(');
      // the record is written inside installOneCommand, which runs before the assertions of runCase
      expect(source.indexOf('async function installOneCommand')).toBeLessThan(write);
      expect(write).toBeLessThan(source.indexOf("check(failures, 'a:"));
      // a child that ignores the first kill is killed hard about 10 s later
      expect(source).toMatch(/proc\.kill\(\);\s*setTimeout\(\(\) => \{[\s\S]{0,300}'SIGKILL'[\s\S]{0,200}\}, 10 \* 1000\)/);
      // the bootstrap's exit is judged by lib.bootstrapVerdict; a failed byte counter is a failure, not a throw
      expect(source).toContain('lib.bootstrapVerdict(');
      expect(source).toContain('lib.deriveSessionId(');
      expect(source).toContain('lib.venvBoundFailure(');
      expect(source).toContain('lib.argTag(');
    });

    // Fix round 3: macOS is an ssh login to localhost (macos-user.sh), not a sudo hop.
    it('fix round 3: the macOS arm of boxCommand is the ssh argv from lib.sshBoxArgv with the script file, and no sudo is left', () => {
      const source = text('drive.mjs');
      const start = source.indexOf('function boxCommand');
      expect(start).toBeGreaterThan(-1);
      const body = source.slice(start, source.indexOf('const plain = '));
      expect(body).toContain('lib.sshBoxArgv(');
      expect(body).toContain('scriptFile: scriptFile(cmd)');
      expect(body).toContain('ctx.user.E2E_SSH_CONFIG');
      expect(body).toContain('ctx.user.E2E_SSH_HOST');
      expect(body).not.toMatch(/sudo/);
      expect(body).not.toContain("'-iu'");
      // no comment of the file still says the user is reached with sudo
      expect(source).not.toContain('sudo -iu');
      expect(source).not.toMatch(/launchctl asuser/);
    });

    it('fix round 3: --user-env must hold the ssh config and host too, and --boot-env still holds its own four', () => {
      const source = text('drive.mjs');
      expect(source).toMatch(/readEnv\(args\.userEnv, \['E2E_USER', 'E2E_PASSWORD', 'E2E_SSH_CONFIG', 'E2E_SSH_HOST'\], 'user'\)/);
      expect(source).toContain("readEnv(args.bootEnv, ['E2E_SSH_CONFIG', 'E2E_SSH_HOST', 'E2E_HOST_ADDR', 'E2E_VETH'], 'boot')");
    });

    it('fix round 3 (D-9598, D-9667): /tmp\'s filesystem is measured once, before the doctor runs, logged, and only what was measured reaches doctorVerdict (no allowance)', () => {
      const source = text('drive.mjs');
      const start = source.indexOf('async function assertDoctor');
      expect(start).toBeGreaterThan(-1);
      const body = source.slice(start, source.indexOf('// ───', start));
      const measure = body.indexOf('measureTmpFs(ctx)');
      expect(measure).toBeGreaterThan(-1);
      expect(measure).toBeLessThan(body.indexOf('doctor\', 5 * MIN)'));
      expect(body).toMatch(/lib\.doctorVerdict\(run\.code, run\.stdout, \{ measured: \w+\.measured, [^}]*\}\)/);
      expect(body, 'no leg allows the disk WARN (D-9667)').not.toContain('tmpIsTmpfs');
      expect(body).toMatch(/say\(\w+\.line\)/);
      // the measurement is the box's own df and mount, read through lib.tmpFsType, never decided from a name
      const fn = source.slice(source.indexOf('async function measureTmpFs'), start);
      expect(fn).toContain("'df -P /tmp'");
      expect(fn).toContain("'mount'");
      expect(fn).toContain('lib.tmpFsType(');
      expect(fn).toContain('lib.tmpAllowance(');
      expect(fn).not.toMatch(/ctx\.linux|process\.platform|ctx\.args\.platform/);
    });

    // Fix round 3 addendum (D-9599, call 5168): FileVault is asked on macOS legs only, before the doctor.
    it('fix round 3 (D-9599): `fdesetup status` is asked once, on macOS legs only, before the doctor runs, and its allowance reaches doctorVerdict', () => {
      const source = text('drive.mjs');
      const start = source.indexOf('async function assertDoctor');
      expect(start).toBeGreaterThan(-1);
      const body = source.slice(start, source.indexOf('// ───', start));
      // the call site decides the platform: Linux gets null, and no question is asked there
      const call = body.indexOf('ctx.linux ? null : await measureFileVault(ctx)');
      expect(call, 'the macOS-only call').toBeGreaterThan(-1);
      expect(call).toBeLessThan(body.indexOf('doctor\', 5 * MIN)'));
      expect(body).toMatch(/say\(\w+\.line\)/);
      expect(body).toMatch(/fileVaultOff: \w+\?\.fileVaultOff === true, fileVaultMeasured: \w+\?\.measured \?\? ''/);
      // the one place the command is written is measureFileVault, through the same probe as every other question
      const fnStart = source.indexOf('async function measureFileVault');
      expect(fnStart).toBeGreaterThan(-1);
      const fn = source.slice(fnStart, start);
      expect(fn).toContain("probe(ctx, 'fdesetup status')");
      expect(fn).toContain('lib.fileVaultState(');
      expect(fn).toContain('lib.fileVaultAllowance(');
      const codeLines = source.split('\n').filter((l) => !/^\s*(\/\/|\/?\*)/.test(l));
      expect(codeLines.filter((l) => l.includes("'fdesetup status'"))).toHaveLength(1);
      // a failed or non-Off reading is an answer that allows nothing and says why, never a throw
      expect(fn).not.toContain('throw');
    });

    it('the package pins node-pty 1.1.0 exactly, and nothing else', () => {
      const pkg = JSON.parse(text('package.json'));
      expect(pkg).toEqual({ name: 'ccrc-install-e2e', private: true, type: 'module', license: 'AGPL-3.0-only', dependencies: { 'node-pty': '1.1.0' } });
      const lock = JSON.parse(text('package-lock.json'));
      expect(lock.packages['node_modules/node-pty'].version).toBe('1.1.0');
    });
  });
});
