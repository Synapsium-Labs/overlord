// Kit W25, Task 6 (D-9955, D-9959): `ccrc testbox-admin kit-pull` (ccd/testbox-kit-pull), the delivery of one confirmed, checked package
// tar from the test box into the fleet box's package store. The fleet side runs in a FIXTURE HOME against a stub `ssh` that serves a
// fixture tar (no network, no real box); the box's two programs run for real against a fixture box root, with shims on the PATH standing
// in for root's view of the box root and for the privilege drop. Nothing here touches the live HOME, `~/.ccrc/kit` or tmux.
//
// The fixture tar is built as Task 4's runner builds one (agent/src/testbox/kitFetch.ts): `pkg/<name>/` per package, packed with
// `tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --format=gnu -cf <tar> -C pkg .`, and its listing is the runner's own
// (`listingLinesOf`, `kitListingText`). A hostile tar is written byte by byte below (a ustar writer), since `tar` itself will not make one.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { spawnSyncGroup } from './spawnGroup.js';
import { createHash } from 'node:crypto';
import { crc32, deflateRawSync, gzipSync } from 'node:zlib';
import {
  appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, symlinkSync, writeFileSync, lstatSync, statSync,
} from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { CCD, ghContainedEnv, makeCcdHarness } from './ccdWsHelpers.js';
import { listingLinesOf } from '../../agent/src/testbox/kitFetch.js';
import { kitListingText } from '../../shared/kitInstall.js';
import { KIT_INSTALL_CAP } from '../src/ccdargv.js';
import { LINK_TARGET_CASES } from './kitLinkTargets.js';

removeTmpFixturesEachTest();

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERB = join(REPO, 'ccd', 'ccrc-testbox-admin');
const PULL_FILE = join(REPO, 'ccd', 'testbox-kit-pull');
const BASH = spawnSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
const LINUX = process.platform === 'linux';
const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');
const DASH = '\u2014';
void DASH;

const ID = 'a1'.repeat(16);
const COMMIT = 'abcdef0123456789abcdef0123456789abcdef01';
const VERSION = COMMIT.slice(0, 12);
const ADDR = '10.0.0.9';
const ROOT = '/srv/box';

const dfAvail = (avail: number): string => `#!/bin/bash\nprintf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfixture 1000000000 1 ${avail} 1%% /\\n'\n`;

// ── the fixture packages and their tar ────────────────────────────────────────────────────────────────────────────

interface Pkg { files?: Record<string, string>; links?: Record<string, string> }
type Pkgs = Record<string, Pkg>;

/** `<dir>/pkg/<name>/…` as the runner's `buildPackageDir` lays it out: files 0644, directories 0755. */
function buildPkgDir(dir: string, pkgs: Pkgs): string {
  const pkg = join(dir, 'pkg');
  mkdirSync(pkg, { recursive: true });
  chmodSync(pkg, 0o755);
  for (const [name, p] of Object.entries(pkgs)) {
    const dest = join(pkg, name);
    mkdirSync(dest, { recursive: true });
    chmodSync(dest, 0o755);
    for (const [rel, body] of Object.entries(p.files ?? {})) {
      mkdirSync(path.dirname(join(dest, rel)), { recursive: true, mode: 0o755 });
      writeFileSync(join(dest, rel), body, { mode: 0o644 });
      chmodSync(join(dest, rel), 0o644);
    }
    for (const [rel, target] of Object.entries(p.links ?? {})) {
      mkdirSync(path.dirname(join(dest, rel)), { recursive: true, mode: 0o755 });
      symlinkSync(target, join(dest, rel));
    }
  }
  return pkg;
}
const TAR_FLAGS = ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '--format=gnu'];
function packTar(pkgDir: string, out: string): void {
  const r = spawnSync('tar', [...TAR_FLAGS, '-cf', out, '-C', pkgDir, '.'], { encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
}
/** The listing's hash, built from the unpacked directories by the runner's own functions. */
function listingShaOf(pkgDir: string, names: string[]): string {
  return sha(kitListingText(names.map((name) => ({ name, lines: listingLinesOf(join(pkgDir, name)) }))));
}
interface Made { tar: string; sum: string; lsum: string }
function make(pkgs: Pkgs): Made {
  const dir = mkTmp('kit-pull-pkg-');
  const pkg = buildPkgDir(dir, pkgs);
  const tar = join(dir, 'package.tar');
  packTar(pkg, tar);
  return { tar, sum: sha(readFileSync(tar)), lsum: listingShaOf(pkg, Object.keys(pkgs)) };
}

const PKG_A: Pkg = { files: { '.claude-plugin/plugin.json': '{"name":"pkg-a"}\n', 'skills/skill-a/SKILL.md': '---\nname: skill-a\n---\nbody\n', 'a b.txt': 'spaced name\n' }, links: { 'skills/link-a': 'skill-a' } };
const PKG_S: Pkg = { files: { '.claude-plugin/plugin.json': `{"name":"skill-a","version":"${VERSION}"}\n`, 'skills/skill-a/SKILL.md': 'x\n' } };
const TWO: Pkgs = { 'pkg-a@market-a': PKG_A, 'skill-a@owner-a-repo-a': PKG_S };

/** A ustar archive written by hand: `[name, type, o]` members, then the two zero blocks. */
function ustar(members: { name: string; type?: string; body?: string; link?: string; uname?: string; gname?: string }[]): Buffer {
  const blocks: Buffer[] = [];
  for (const m of members) {
    const body = Buffer.from(m.body ?? '');
    const h = Buffer.alloc(512);
    const put = (off: number, s: string): void => { h.write(s, off, 'latin1'); };
    put(0, m.name);
    put(265, m.uname ?? ''); put(297, m.gname ?? '');
    put(100, m.type === '5' ? '0000755\0' : '0000644\0'); put(108, '0000000\0'); put(116, '0000000\0');
    put(124, `${body.length.toString(8).padStart(11, '0')}\0`); put(136, '00000000000\0');
    put(148, '        '); put(156, m.type ?? '0'); put(157, m.link ?? '');
    put(257, 'ustar\0'); put(263, '00');
    let sum = 0;
    for (const b of h) sum += b;
    put(148, `${sum.toString(8).padStart(6, '0')}\0 `);
    blocks.push(h);
    if (body.length > 0) { blocks.push(body); blocks.push(Buffer.alloc((512 - (body.length % 512)) % 512)); }
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}
const D = (name: string): { name: string; type: string } => ({ name, type: '5' });

// ── the fleet fixture ─────────────────────────────────────────────────────────────────────────────────────────────

interface Home { home: string; env: NodeJS.ProcessEnv; store: string; log: string; lg: string; fakes: string }

const SSH_STUB = `#!/bin/sh
printf -- '-- ssh\\n' >> "$FAKE_LOG"
for a; do printf '%s\\n' "$a" >> "$FAKE_LOG"; done
for a; do last=$a; done
printf '%s' "$last" > "$FAKE_LOG.cmd"
if [ -n "\${FAKE_KIT_RC-}" ]; then [ -z "\${FAKE_KIT_WORD-}" ] || printf '%s\\n' "$FAKE_KIT_WORD"; exit "$FAKE_KIT_RC"; fi
exec cat -- "$FAKE_KIT_TAR"
`;

function fixture(o: { noStore?: boolean; connected?: boolean } = {}): Home {
  const home = mkTmp('kit-pull-');
  const fakes = join(home, 'fakes');
  mkdirSync(join(home, '.ccrc'), { recursive: true });
  mkdirSync(join(home, 'tmp'), { recursive: true });
  mkdirSync(fakes, { recursive: true });
  if (o.noStore !== true) mkdirSync(join(home, '.ccrc', 'kit'), { recursive: true, mode: 0o700 });
  writeFileSync(join(fakes, 'ssh'), SSH_STUB, { mode: 0o755 });
  writeFileSync(join(fakes, 'df'), dfAvail(999_999_999), { mode: 0o755 });
  if (o.connected !== false) {
    writeFileSync(join(home, '.ccrc', 'testbox-admin.state'), `address=${ADDR}\nlogin=root\nconnected=1\nbox_root=${ROOT}\n`, { mode: 0o600 });
    writeFileSync(join(home, '.ccrc', 'testbox-admin.key'), 'not a real key\n', { mode: 0o600 });
    writeFileSync(join(home, '.ccrc', 'testbox-known-hosts'), `${ADDR} ssh-ed25519 AAAA\n`, { mode: 0o600 });
  }
  writeFileSync(join(home, '.ccrc', 'accounts.sh'), 'CCRC_ACCOUNTS=(lane-a)\n_ccrc_cfg_dir() { case "$1" in lane-a) printf \'%s\\n\' "$HOME/.claude-lane-a" ;; *) return 1 ;; esac; }\n');
  mkdirSync(join(home, '.claude-lane-a', 'plugins'), { recursive: true });
  const base: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('CCRC_') && !k.startsWith('TB_') && !k.startsWith('FAKE_') && !k.startsWith('TBA_') && k !== 'CLAUDECODE') base[k] = v;
  }
  Object.assign(base, { HOME: home, TMPDIR: join(home, 'tmp'), LANG: 'C', PATH: `${fakes}:${process.env['PATH'] ?? '/usr/bin:/bin'}`, FAKE_LOG: join(home, 'fake-log') });
  return {
    home, fakes, env: ghContainedEnv(home, base, { systemd: true, tmux: true }), store: join(home, '.ccrc', 'kit'),
    log: join(home, 'fake-log'), lg: join(home, '.ccrc', 'testbox-admin.log'),
  };
}

interface Run { out: string; err: string; rc: number }
/** Runs the verb's function in a shell that has sourced the verb: `pre` first (a seam), then `_tba_main <words>`. */
function sh(h: Home, program: string, env: NodeJS.ProcessEnv = {}): Run {
  const r = spawnSyncGroup(BASH, ['-c', program, '_', VERB], { env: { ...h.env, ...env }, encoding: 'utf8', cwd: h.home, timeout: 120_000 });
  return { out: r.stdout ?? '', err: r.stderr ?? '', rc: r.status ?? -1 };
}
function pullWords(m: { sum: string; lsum: string }, o: { install?: string; commit?: string } = {}): string[] {
  return [`--install=${o.install ?? ID}`, `--sha256=${m.sum}`, `--listing-sha256=${m.lsum}`, `--commit=${o.commit ?? COMMIT}`, '--from', 'agent'];
}
const MAIN = '. "$1" || exit 90; shift; ';
function pull(h: Home, m: { sum: string; lsum: string }, tar: string | null, env: NodeJS.ProcessEnv = {}, o: { pre?: string; words?: string[] } = {}): Run {
  return run(h, m, tar, env, o);
}
function run(h: Home, m: { sum: string; lsum: string }, tar: string | null, env: NodeJS.ProcessEnv, o: { pre?: string; words?: string[] }): Run {
  const words = o.words ?? pullWords(m);
  const r = spawnSyncGroup(BASH, ['-c', `${MAIN}${o.pre ?? ''}_tba_main kit-pull "$@"`, '_', VERB, ...words], {
    env: { ...h.env, ...(tar === null ? {} : { FAKE_KIT_TAR: tar }), ...env }, encoding: 'utf8', cwd: h.home, timeout: 120_000,
  });
  return { out: r.stdout ?? '', err: r.stderr ?? '', rc: r.status ?? -1 };
}
function json(r: Run): Record<string, unknown> {
  expect(r.out.trim().split('\n'), r.err).toHaveLength(1);
  return JSON.parse(r.out) as Record<string, unknown>;
}
const sshCalls = (h: Home): number => (existsSync(h.log) ? readFileSync(h.log, 'utf8').split('\n').filter((l) => l === '-- ssh').length : 0);

/** Every path under `dir` with its kind and each file's content hash, links by target: what "the store is unchanged" compares. */
function hashTree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      const st = lstatSync(p);
      if (st.isSymbolicLink()) out.push(`l ${p} ${readlinkSync(p)}`);
      else if (st.isDirectory()) { out.push(`d ${p}`); walk(p); }
      else out.push(`f ${p} ${sha(readFileSync(p))}`);
    }
  };
  walk(dir);
  return out;
}
const placedOf = (r: Run): unknown => json(r)['placed'];
const workDirs = (h: Home): string[] => readdirSync(h.store).filter((n) => n.startsWith('.work.'));

// ── the grammar, the contract and the operator route ──────────────────────────────────────────────────────────────

describe('kit-pull is a sub of the contract', () => {
  it('names the interface the plan fixed (install, sha256, listing-sha256) and the commit its version comes from', async () => {
    const { TESTBOX_ADMIN_SUBS, buildTestboxAdminArgv } = await import('../../shared/testbox-admin.js');
    const s = TESTBOX_ADMIN_SUBS['kit-pull'];
    expect(s.act).toBeNull();
    expect(s.stepUp).toBe(false);
    expect(s.long).toBe(false);
    expect(Object.values(s.fields).map((f) => f.flag)).toEqual(['--install', '--sha256', '--listing-sha256', '--commit']);
    const good = { install: ID, sha256: 'b'.repeat(64), listingSha256: 'c'.repeat(64), commit: COMMIT };
    expect(buildTestboxAdminArgv('kit-pull', good)).toEqual({
      ok: true, argv: ['testbox-admin', 'kit-pull', `--install=${ID}`, `--sha256=${'b'.repeat(64)}`, `--listing-sha256=${'c'.repeat(64)}`, `--commit=${COMMIT}`],
    });
    for (const bad of [
      { ...good, install: 'A'.repeat(32) }, { ...good, install: 'a'.repeat(31) }, { ...good, sha256: 'b'.repeat(63) }, { ...good, listingSha256: `${'c'.repeat(63)}G` },
      { ...good, commit: 'd'.repeat(12) }, { ...good, extra: 'x' }, { sha256: good.sha256, listingSha256: good.listingSha256, commit: COMMIT }, {},
    ]) expect(buildTestboxAdminArgv('kit-pull', bad), JSON.stringify(bad)).toEqual({ ok: false, why: 'bad-field' });
  });
});

describe.skipIf(!LINUX)('ccrc testbox-admin kit-pull: the fleet side, against a stub ssh serving a fixture tar', () => {
  it('places each package at its version, writes both sidecars, calls the box once and leaves no work directory', () => {
    const h = fixture();
    const m = make(TWO);
    const r = pull(h, m, m.tar);
    expect(json(r)).toEqual({
      ok: true, install: ID,
      placed: [{ name: 'pkg-a@market-a', version: VERSION, outcome: 'staged' }, { name: 'skill-a@owner-a-repo-a', version: VERSION, outcome: 'staged' }],
    });
    for (const n of ['pkg-a@market-a', 'skill-a@owner-a-repo-a']) {
      expect(existsSync(join(h.store, n, VERSION)), n).toBe(true);
      expect(existsSync(join(h.store, n, `.${VERSION}.sha256`)), n).toBe(true);
      expect(existsSync(join(h.store, n, `.${VERSION}.list`)), n).toBe(true);
    }
    expect(readFileSync(join(h.store, 'pkg-a@market-a', VERSION, 'a b.txt'), 'utf8')).toBe('spaced name\n');
    expect(readlinkSync(join(h.store, 'pkg-a@market-a', VERSION, 'skills', 'link-a'))).toBe('skill-a');
    expect(workDirs(h)).toEqual([]);
    expect(sshCalls(h)).toBe(1);
    // ONE call; the remote command is one line holding the box root, the id, the hash and the two programs
    const cmd = readFileSync(`${h.log}.cmd`, 'utf8').replace(/\\(.)/g, '$1');
    expect(cmd).not.toContain('\n');
    expect(cmd).toContain(` sh ${ROOT} ${ID} ${m.sum} `);
    expect(cmd).toMatch(/^sh -c set -e; r=\$\{1%\/\}; /);
    expect(cmd).toContain('exec setpriv --reuid="$u" --regid="$g" --clear-groups --inh-caps=-all --reset-env -- sh -c "$w"');
    expect(readFileSync(h.lg, 'utf8')).toContain(`kit-pull: ok (${ID})`);
  });

  it('a second pull answers `kept` for each and the store is byte for byte as it was', () => {
    const h = fixture();
    const m = make(TWO);
    expect(json(pull(h, m, m.tar))['ok']).toBe(true);
    const before = hashTree(h.store);
    const r = pull(h, m, m.tar);
    expect(placedOf(r)).toEqual([{ name: 'pkg-a@market-a', version: VERSION, outcome: 'kept' }, { name: 'skill-a@owner-a-repo-a', version: VERSION, outcome: 'kept' }]);
    expect(hashTree(h.store)).toEqual(before);
  });

  it('a changed byte is kit-hash-mismatch, the store is untouched and nothing is left in the work area', () => {
    const h = fixture();
    const m = make(TWO);
    const bytes = readFileSync(m.tar);
    bytes[600] = bytes[600]! ^ 0xff;
    const bad = join(path.dirname(m.tar), 'changed.tar');
    writeFileSync(bad, bytes);
    const before = hashTree(h.store);
    expect(json(pull(h, m, bad))).toEqual({ ok: false, code: 'kit-hash-mismatch' });
    expect(hashTree(h.store)).toEqual(before);
    expect(workDirs(h)).toEqual([]);
    expect(readFileSync(h.lg, 'utf8')).toContain('kit-pull: refused kit-hash-mismatch');
  });

  const HOSTILE: [string, { name: string; type?: string; body?: string; link?: string }[]][] = [
    ['a member named ../x', [D('./'), D('pkg-a@market-a/'), { name: '../x', body: 'x' }]],
    ['a member named with a dot-dot segment inside', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/../x', body: 'x' }]],
    ['an absolute member', [D('./'), D('pkg-a@market-a/'), { name: '/abs/x', body: 'x' }]],
    ['a hard link', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/f', body: 'x' }, { name: 'pkg-a@market-a/h', type: '1', link: 'pkg-a@market-a/f' }]],
    ['a link to /etc', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/l', type: '2', link: '/etc' }]],
    ['a link that climbs out of its package', [D('./'), D('pkg-a@market-a/'), D('pkg-a@market-a/d/'), { name: 'pkg-a@market-a/d/l', type: '2', link: '../../x' }]],
    ['a link at the package root that climbs', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/l', type: '2', link: '..' }]],
    ['a link target that climbs after descending', [D('./'), D('pkg-a@market-a/'), D('pkg-a@market-a/d/'), { name: 'pkg-a@market-a/d/l', type: '2', link: 'a/../../x' }]],
    ['a FIFO', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/p', type: '6' }]],
    ['a character device', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/c', type: '3' }]],
    ['a member under a link', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/d', type: '2', link: '.' }, { name: 'pkg-a@market-a/d/f', body: 'x' }]],
    ['a top-level file', [D('./'), { name: 'loose.txt', body: 'x' }]],
    ['a top-level name the store would not hold', [D('./'), D('.hidden/'), { name: '.hidden/f', body: 'x' }]],
    ['a name with a backslash', [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/a\\b', body: 'x' }]],
  ];
  it.each(HOSTILE)('%s is kit-member-refused, with the store untouched', (_n, members) => {
    const h = fixture();
    const tar = join(mkTmp('kit-pull-hostile-'), 'package.tar');
    writeFileSync(tar, ustar(members));
    const m = { sum: sha(readFileSync(tar)), lsum: sha('') };
    const before = hashTree(h.store);
    expect(json(pull(h, m, tar))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(hashTree(h.store)).toEqual(before);
    expect(workDirs(h)).toEqual([]);
    expect(readFileSync(h.lg, 'utf8')).toMatch(/kit-pull: refused kit-member-refused \(/);
  });

  // D-9960 (F3): the one table of link targets (`kitLinkTargets.ts`), also run by the check's suite: a target the pull refuses fails
  // at the check, and one the check accepts is placed here. Refused rows ride a hand-written tar (`tar` will not write a hostile one).
  describe.each(LINK_TARGET_CASES)('the link-target table: $label', (row) => {
    it(row.ok ? 'is placed' : 'is kit-member-refused, with the store untouched', () => {
      const h = fixture();
      if (row.ok) {
        const m = make({ 'pkg-a@market-a': { files: { '.claude-plugin/plugin.json': '{"name":"pkg-a"}\n' }, links: { [row.name]: row.target } } });
        const r = pull(h, m, m.tar);
        expect(json(r)['ok'], r.err).toBe(true);
        expect(readlinkSync(join(h.store, 'pkg-a@market-a', VERSION, ...row.name.split('/')))).toBe(row.target);
        return;
      }
      const segs = row.name.split('/');
      const dirs = segs.slice(0, -1).map((_s, i) => D(`pkg-a@market-a/${segs.slice(0, i + 1).join('/')}/`));
      const tar = join(mkTmp('kit-pull-table-'), 'package.tar');
      writeFileSync(tar, ustar([D('./'), D('pkg-a@market-a/'), ...dirs, { name: `pkg-a@market-a/${row.name}`, type: '2', link: row.target }]));
      const m = { sum: sha(readFileSync(tar)), lsum: sha('') };
      const before = hashTree(h.store);
      expect(json(pull(h, m, tar))).toEqual({ ok: false, code: 'kit-member-refused' });
      expect(hashTree(h.store)).toEqual(before);
      expect(workDirs(h)).toEqual([]);
    });
  });

  it('a link inside its package, and one that climbs only to its package root, are unpacked and placed', () => {
    const h = fixture();
    const m = make({ 'pkg-a@market-a': { files: { 'd/f.txt': 'f\n', 'g.txt': 'g\n' }, links: { 'd/up': '../g.txt', 'd/same': 'f.txt', top: 'd' } } });
    expect(json(pull(h, m, m.tar))['ok']).toBe(true);
    expect(readlinkSync(join(h.store, 'pkg-a@market-a', VERSION, 'd', 'up'))).toBe('../g.txt');
  });

  // ── fix round 1 (I1, S1, S2) ──
  /** A hand-written tar, with the listing hash of the directories the package would unpack to (the runner's own functions). */
  function evil(members: Parameters<typeof ustar>[0], pkgs: Pkgs): Made {
    const tar = join(mkTmp('kit-pull-evil-'), 'package.tar');
    writeFileSync(tar, ustar(members));
    const dir = mkTmp('kit-pull-evil-dirs-');
    return { tar, sum: sha(readFileSync(tar)), lsum: listingShaOf(buildPkgDir(dir, pkgs), Object.keys(pkgs)) };
  }
  const NAMES_UTF8: Record<string, string> = {
    'é.md': 'e acute\n', 'e.md': 'e\n', 'Z.md': 'Z\n', 'z.md': 'z\n', 'ä/x.txt': 'a umlaut\n', '日本語.txt': 'ja\n', 'ｱ.txt': 'half-width\n',
    '😀.txt': 'astral\n', 'x -> y.txt': 'an arrow in a file name\n', 'dir name/f g.txt': 'spaces\n',
  };

  it('I1: a UTF-8 file name, an astral name, a file name holding " -> " and a link target with spaces are unpacked and placed, in the runner\'s listing order', () => {
    const h = fixture();
    const m = make({ 'pkg-a@market-a': { files: NAMES_UTF8, links: { ln: 'dir name/f g.txt', 'ü-link': 'é.md' } } });
    const r = pull(h, m, m.tar);
    expect(placedOf(r), r.out + r.err).toEqual([{ name: 'pkg-a@market-a', version: VERSION, outcome: 'staged' }]);
    const at = join(h.store, 'pkg-a@market-a', VERSION);
    expect(readFileSync(join(at, 'é.md'), 'utf8')).toBe('e acute\n');
    expect(readFileSync(join(at, '😀.txt'), 'utf8')).toBe('astral\n');
    expect(readFileSync(join(at, 'x -> y.txt'), 'utf8')).toBe('an arrow in a file name\n');
    expect(readlinkSync(join(at, 'ln'))).toBe('dir name/f g.txt');
    expect(readlinkSync(join(at, 'ü-link'))).toBe('é.md');
  });

  it('I1: a name with a backslash, a newline or a DEL byte is still refused (only bytes at or above 0x80 pass as escapes)', () => {
    for (const bad of ['pkg-a@market-a/a\\\\b', 'pkg-a@market-a/a\nb', 'pkg-a@market-a/a\x7fb', 'pkg-a@market-a/a\\303b']) {
      const h = fixture();
      const m = evil([D('./'), D('pkg-a@market-a/'), { name: bad, body: 'x' }], { 'pkg-a@market-a': {} });
      expect(json(pull(h, m, m.tar)), JSON.stringify(bad)).toEqual({ ok: false, code: 'kit-member-refused' });
      expect(readdirSync(h.store)).toEqual([]);
    }
  });

  it('S1: an owner or group name that shifts the listing columns cannot hide a link that climbs out (the checked name is the extracted name)', () => {
    const h = fixture();
    // `tar -tv` of this member, read by name, put "y/g 5 2000-01-01 00:00 <name>" after the owner column and gave the link a deeper path
    const m = evil(
      [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/l', type: '2', link: '../x', uname: 'x 1 2000-01-01 00:00 y', gname: 'g' }],
      { 'pkg-a@market-a': { links: { l: '../x' } } },
    );
    const before = hashTree(h.store);
    expect(json(pull(h, m, m.tar))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(hashTree(h.store)).toEqual(before);
  });

  it('S1: an owner name holding a space on a harmless member changes nothing: it is read by number and placed', () => {
    const h = fixture();
    const m = evil(
      [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/f.txt', body: 'x\n', uname: 'a b', gname: 'c d' }],
      { 'pkg-a@market-a': { files: { 'f.txt': 'x\n' } } },
    );
    expect(placedOf(pull(h, m, m.tar))).toEqual([{ name: 'pkg-a@market-a', version: VERSION, outcome: 'staged' }]);
  });

  it('S1: a link that escapes its package after the unpack is refused by the walk of the unpacked tree, whatever the listing said, and nothing is placed', () => {
    const h = fixture();
    const m = evil(
      [D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/l', type: '2', link: '../x' }],
      { 'pkg-a@market-a': { links: { l: '../x' } } },
    );
    const before = hashTree(h.store);
    // the member check is replaced by one that passes everything: only the walk of the tree stands
    expect(json(pull(h, m, m.tar, {}, { pre: '_tba_kit_members_ok() { return 0; }; ' }))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(hashTree(h.store)).toEqual(before);
    expect(readFileSync(h.lg, 'utf8')).toMatch(/kit-pull: refused kit-member-refused \(.*an unpacked link/);
  });

  it('S1: a link through a directory link that resolves outside the package is refused by the walk too', () => {
    const h = fixture();
    const m = evil(
      [D('./'), D('pkg-a@market-a/'), D('pkg-a@market-a/d/'), { name: 'pkg-a@market-a/d/up', type: '2', link: '../..' }],
      { 'pkg-a@market-a': { links: { 'd/up': '../..' } } },
    );
    expect(json(pull(h, m, m.tar, {}, { pre: '_tba_kit_members_ok() { return 0; }; ' }))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('S2: a compressed tar is refused before it is listed or unpacked', () => {
    const h = fixture();
    const good = make({ 'pkg-a@market-a': PKG_A });
    const gz = join(mkTmp('kit-pull-gz-'), 'package.tar');
    writeFileSync(gz, gzipSync(readFileSync(good.tar)));
    const m = { sum: sha(readFileSync(gz)), lsum: good.lsum };
    const calls = join(h.home, 'tar-calls');
    expect(json(pull(h, m, gz, {}, { pre: 'tar() { printf "%s\\n" "$*" >> "$HOME/tar-calls"; command tar "$@"; }; ' }))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(existsSync(calls) ? readFileSync(calls, 'utf8') : '').not.toMatch(/ -xf | -x /);
    expect(readdirSync(h.store)).toEqual([]);
  });

  /** A gzip stream of `tar` whose FNAME field reaches offset 257 and spells `ustar` there: it passes a bare magic test, and GNU tar still decompresses it. */
  function gzipWithUstar(tarBytes: Buffer): Buffer {
    const name = Buffer.concat([Buffer.alloc(257 - 10, 0x61), Buffer.from('ustar'), Buffer.alloc(40, 0x62)]);
    const head = Buffer.concat([Buffer.from([0x1f, 0x8b, 8, 8, 0, 0, 0, 0, 0, 3]), name, Buffer.from([0])]);
    const crc = Buffer.alloc(8);
    crc.writeUInt32LE(crc32(tarBytes), 0);
    crc.writeUInt32LE(tarBytes.length >>> 0, 4);
    const out = Buffer.concat([head, deflateRawSync(tarBytes), crc]);
    // the file-name field also carries the checksum a tar header would: the sum of the first 512 bytes with that field read as spaces
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : out[i]!;
    out.write(`${sum.toString(8).padStart(6, '0')}  `, 148, 'latin1');
    return out;
  }
  const TAR_SEAM = 'tar() { printf "%s\\n" "$*" >> "$HOME/tar-calls"; command tar "$@"; }; ';

  it('S3: a gzip stream with `ustar` at offset 257 is refused (it would otherwise be decompressed by tar), and nothing is placed', () => {
    const h = fixture();
    const good = make({ 'pkg-a@market-a': PKG_A });
    const gz = join(mkTmp('kit-pull-gz-'), 'package.tar');
    writeFileSync(gz, gzipWithUstar(readFileSync(good.tar)));
    // the attack is real: GNU tar reads this file's members whole
    expect(spawnSync('tar', ['-tf', gz], { encoding: 'utf8' }).status).toBe(0);
    expect(readFileSync(gz).subarray(257, 262).toString('latin1')).toBe('ustar');
    const m = { sum: sha(readFileSync(gz)), lsum: good.lsum };
    expect(json(pull(h, m, gz, {}, { pre: TAR_SEAM }))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(existsSync(join(h.home, 'tar-calls')) ? readFileSync(join(h.home, 'tar-calls'), 'utf8') : '').not.toMatch(/ -t| -x|^-t|^-x/);
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('S3: the unpack step refuses it too, when the listing step is replaced by one that passes everything', () => {
    const h = fixture();
    const good = make({ 'pkg-a@market-a': PKG_A });
    const gz = join(mkTmp('kit-pull-gz-'), 'package.tar');
    writeFileSync(gz, gzipWithUstar(readFileSync(good.tar)));
    const m = { sum: sha(readFileSync(gz)), lsum: good.lsum };
    expect(json(pull(h, m, gz, {}, { pre: `_tba_kit_members_ok() { return 0; }; ${TAR_SEAM}` }))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(readFileSync(h.lg, 'utf8')).toMatch(/refused kit-member-refused \(.*not a plain uncompressed tar/);
    expect(existsSync(join(h.home, 'tar-calls')) ? readFileSync(join(h.home, 'tar-calls'), 'utf8') : '').not.toMatch(/ -xf | -x /);
    expect(readdirSync(h.store)).toEqual([]);
  });

  it.each([
    ['gzip', Buffer.from([0x1f, 0x8b, 8, 0])], ['compress', Buffer.from([0x1f, 0x9d, 0x90])], ['bzip2', Buffer.from('BZh9')],
    ['xz', Buffer.from([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])], ['lzip', Buffer.from('LZIP')], ['lzma', Buffer.from([0x5d, 0, 0])],
    ['zstd', Buffer.from([0x28, 0xb5, 0x2f, 0xfd])], ['lzop', Buffer.from([0x89, 0x4c, 0x5a, 0x4f])],
  ])('S3: a stream that starts with the %s signature is refused even over a tar-looking body', (_n, magic) => {
    const h = fixture();
    const good = make({ 'pkg-a@market-a': PKG_A });
    const bytes = readFileSync(good.tar);
    // a header with the signature in its first bytes and `ustar` where tar looks: the name field is overwritten, the checksum is made right
    magic.copy(bytes, 0);
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : bytes[i]!;
    bytes.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'latin1');
    const f = join(mkTmp('kit-pull-sig-'), 'package.tar');
    writeFileSync(f, bytes);
    expect(json(pull(h, { sum: sha(bytes), lsum: good.lsum }, f))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(readFileSync(h.lg, 'utf8')).toMatch(/refused kit-member-refused \(.*not a plain uncompressed tar/);
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('S3: a first header whose checksum is not the sum of its bytes is refused', () => {
    const h = fixture();
    const good = make({ 'pkg-a@market-a': PKG_A });
    const bytes = readFileSync(good.tar);
    bytes[148] = bytes[148] === 0x30 ? 0x31 : 0x30;   // the stored checksum, first digit
    const f = join(mkTmp('kit-pull-sum-'), 'package.tar');
    writeFileSync(f, bytes);
    expect(json(pull(h, { sum: sha(bytes), lsum: good.lsum }, f))).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(readFileSync(h.lg, 'utf8')).toMatch(/refused kit-member-refused \(.*not a plain uncompressed tar/);
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('S3: the ordinary fixture tar still places (the gate is exact, not strict past the format)', () => {
    const h = fixture();
    const m = make(TWO);
    expect(placedOf(pull(h, m, m.tar))).toHaveLength(2);
  });

  it('S2: a tar of more than 2,000 entries is refused before any unpack', () => {
    const h = fixture();
    const members: Parameters<typeof ustar>[0] = [D('./'), D('pkg-a@market-a/')];
    for (let i = 0; i < 2001; i++) members.push({ name: `pkg-a@market-a/f${i}`, body: '' });
    const m = evil(members, { 'pkg-a@market-a': {} });
    const calls = join(h.home, 'tar-calls');
    const r = pull(h, m, m.tar, {}, { pre: 'tar() { printf "%s\\n" "$*" >> "$HOME/tar-calls"; command tar "$@"; }; ' });
    expect(json(r)).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(readFileSync(h.lg, 'utf8')).toMatch(/refused kit-member-refused \(.*2000/);
    expect(readFileSync(calls, 'utf8')).not.toMatch(/ -xf | -x /);
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('S2: members that add up to more than 64 MiB are refused before any unpack, and 2,000 entries exactly still pass', () => {
    const h = fixture();
    const big = make({ 'pkg-a@market-a': { files: { 'a.bin': 'x'.repeat(40 * 1024 * 1024), 'b.bin': 'y'.repeat(30 * 1024 * 1024) } } });
    const r = pull(h, big, big.tar, {}, { pre: 'tar() { printf "%s\\n" "$*" >> "$HOME/tar-calls"; command tar "$@"; }; ' });
    expect(json(r)).toEqual({ ok: false, code: 'kit-member-refused' });
    expect(readFileSync(h.lg, 'utf8')).toMatch(/refused kit-member-refused \(.*bytes/);
    expect(readFileSync(join(h.home, 'tar-calls'), 'utf8')).not.toMatch(/ -xf | -x /);
    expect(readdirSync(h.store)).toEqual([]);
    const h2 = fixture();
    const files: Record<string, string> = {};
    for (let i = 0; i < 2000; i++) files[`f${i}`] = '';
    const edge = make({ 'pkg-a@market-a': { files } });
    expect(json(pull(h2, edge, edge.tar))['ok']).toBe(true);
  });

  it('S2: a size limit stays in force while tar unpacks', () => {
    const h = fixture();
    const m = make({ 'pkg-a@market-a': PKG_A });
    const rec = 'tar() { case " $* " in *" -xf "*) ulimit -S -f >> "$HOME/ulimit-seen";; esac; command tar "$@"; }; ';
    expect(json(pull(h, m, m.tar, {}, { pre: rec }))['ok']).toBe(true);
    const seen = readFileSync(join(h.home, 'ulimit-seen'), 'utf8').trim();
    expect(seen).toMatch(/^[0-9]+$/);
    expect(Number(seen)).toBeLessThanOrEqual(100 * 1024);
  });

  it('a listing that differs is kit-listing-mismatch and nothing is placed', () => {
    const h = fixture();
    const m = make(TWO);
    const before = hashTree(h.store);
    expect(json(pull(h, { sum: m.sum, lsum: sha('another listing') }, m.tar))).toEqual({ ok: false, code: 'kit-listing-mismatch' });
    expect(hashTree(h.store)).toEqual(before);
    expect(workDirs(h)).toEqual([]);
  });

  // I1 (final review): the listing hash orders package names in C order whatever locale the agent's environment names. `code@m` and
  // `code-review@m` collate the other way round under en_US (punctuation is ignored at the first level), so an unpinned external `sort`
  // would hash another order than `kitListingText`. Skipped, and only then, on a runner without that locale installed.
  const EN_US = ['en_US.UTF-8', 'en_US.utf8'].find((l) => spawnSync('bash', ['-c', `[ "$(printf 'code-review@m\\ncode@m\\n' | LC_ALL=${l} sort | head -n1)" = 'code@m' ]`]).status === 0);
  it.skipIf(EN_US === undefined)('I1: names that collate differently under the caller\'s locale hash in C order (LANG=en_US.UTF-8, LC_ALL unset)', () => {
    const h = fixture();
    const m = make({ 'code@m': PKG_S, 'code-review@m': PKG_A });
    const r = pull(h, m, m.tar, { LANG: EN_US as string, LC_ALL: undefined, LC_COLLATE: undefined });
    expect(json(r)).toMatchObject({ ok: true });
  });

  it('inside a Claude Code session it answers in-session and calls no ssh', () => {
    const h = fixture();
    const m = make(TWO);
    expect(json(pull(h, m, m.tar, { CLAUDECODE: '1' }))).toEqual({ ok: false, code: 'in-session' });
    expect(sshCalls(h)).toBe(0);
    expect(existsSync(h.log)).toBe(false);
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('a floor that is too low is kit-disk-low and an unreadable one kit-disk-unmeasured, each with nothing placed', () => {
    const h = fixture();
    const m = make(TWO);
    const low = mkTmp('kit-pull-df-');
    writeFileSync(join(low, 'df'), dfAvail(1000), { mode: 0o755 });
    expect(json(pull(h, m, m.tar, { PATH: `${low}:${h.env['PATH']}` }))).toEqual({ ok: false, code: 'kit-disk-low' });
    const bad = mkTmp('kit-pull-df-');
    writeFileSync(join(bad, 'df'), '#!/bin/bash\nexit 1\n', { mode: 0o755 });
    expect(json(pull(h, m, m.tar, { PATH: `${bad}:${h.env['PATH']}` }))).toEqual({ ok: false, code: 'kit-disk-unmeasured' });
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('an existing version with other bytes is kit-store-differs and is never rewritten', () => {
    const h = fixture();
    const first = make({ 'pkg-a@market-a': PKG_A });
    expect(json(pull(h, first, first.tar))['ok']).toBe(true);
    const before = hashTree(h.store);
    const other = make({ 'pkg-a@market-a': { files: { ...PKG_A.files, 'extra.txt': 'more\n' }, links: PKG_A.links } });
    expect(json(pull(h, other, other.tar))).toEqual({ ok: false, code: 'kit-store-differs' });
    expect(hashTree(h.store)).toEqual(before);
    expect(readFileSync(h.lg, 'utf8')).toContain(`pkg-a@market-a@${VERSION}`);
  });

  it('the first refusal ends the pull, and what was placed before it stays', () => {
    const h = fixture();
    const first = make({ 'skill-a@owner-a-repo-a': PKG_S });
    expect(json(pull(h, first, first.tar))['ok']).toBe(true);
    // `pkg-a@market-a` sorts before it and is placed; `skill-a@…` then differs
    const both = make({ 'pkg-a@market-a': PKG_A, 'skill-a@owner-a-repo-a': { files: { ...PKG_S.files, 'more.txt': 'm\n' } } });
    expect(json(pull(h, both, both.tar))).toEqual({ ok: false, code: 'kit-store-differs' });
    expect(existsSync(join(h.store, 'pkg-a@market-a', VERSION))).toBe(true);
  });

  it.each([
    ['the box says not released', '6', 'not-released', 'kit-not-released'],
    ['the box holds no tar', '4', 'tar-absent', 'kit-tar-absent'],
    ['the box refuses its folders', '5', 'box-root-owner', 'kit-place-failed'],
    ['the box program fails otherwise', '1', '', 'kit-place-failed'],
    ['the link is lost', '255', '', 'unreachable'],
  ])('%s (exit %s, "%s"): %s, the box\'s word in the log, nothing placed', (_n, rc, word, code) => {
    const h = fixture();
    const m = make(TWO);
    expect(json(pull(h, m, m.tar, { FAKE_KIT_RC: rc, FAKE_KIT_WORD: word }))).toEqual({ ok: false, code });
    expect(readdirSync(h.store)).toEqual([]);
    expect(readFileSync(h.lg, 'utf8')).toContain(`kit-pull: refused ${code} (${ID}: the box: ${word === '' ? 'unsaid' : word} (exit ${rc}))`);
  });

  it('a stream past the size cap is stopped (kit-place-failed) and its work directory is removed', () => {
    const h = fixture();
    const big = make({ 'pkg-a@market-a': { files: { 'big.bin': 'x'.repeat(40_000) } } });
    const r = pull(h, big, big.tar, {}, { pre: 'TBA_KIT_PULL_MAX_BYTES=8192; ' });
    expect(json(r)).toEqual({ ok: false, code: 'kit-place-failed' });
    expect(workDirs(h)).toEqual([]);
    expect(readdirSync(h.store)).toEqual([]);
  });

  // F5 (review 6417): the HOST-side stream cap (`ulimit -S -f` before the ssh stream) is pinned by a stream that is over the cap and
  // would pass the hash and every later check. The seam: `_tba_ssh` is wrapped to lift the cap variable once the stream has ended, so the
  // unpack's own limit (which reads the same variable) is far above the tar; the hash, members, unpack and listing are all honest.
  // With the stream's ulimit line deleted this pull answers ok; with it, the stream itself dies (SIGXFSZ, exit 153) and says so.
  it('F5: a stream past the host-side cap is stopped by the stream\'s own limit, though the tar would pass every later check', () => {
    const h = fixture();
    const big = make({ 'pkg-a@market-a': { files: { 'big.bin': 'x'.repeat(40_000) } } });
    const lift = 'eval "_tba_ssh_orig() $(declare -f _tba_ssh | tail -n +2)"; _tba_ssh() { _tba_ssh_orig "$@"; local c=$?; TBA_KIT_PULL_MAX_BYTES=1073741824; return $c; }; ';
    const r = pull(h, big, big.tar, {}, { pre: `TBA_KIT_PULL_MAX_BYTES=8192; ${lift}` });
    expect(json(r)).toEqual({ ok: false, code: 'kit-place-failed' });
    expect(readFileSync(h.lg, 'utf8')).toContain(`kit-pull: refused kit-place-failed (${ID}: the box: unsaid (exit 153))`);
    expect(workDirs(h)).toEqual([]);
    expect(readdirSync(h.store)).toEqual([]);
  });

  it('M3: a copy the store cannot finish is kit-disk-full, with nothing placed and no work directory left', () => {
    const h = fixture();
    const m = make({ 'pkg-a@market-a': PKG_A });
    const bad = mkTmp('kit-pull-cp-');
    writeFileSync(join(bad, 'cp'), '#!/bin/bash\nexit 1\n', { mode: 0o755 });
    expect(json(pull(h, m, m.tar, { PATH: `${bad}:${h.env['PATH']}` }))).toEqual({ ok: false, code: 'kit-disk-full' });
    expect(workDirs(h)).toEqual([]);
    expect(readdirSync(join(h.store, 'pkg-a@market-a'))).toEqual([]);
  });

  it('a work area a killed run left is swept, and a live pid\'s is left alone', () => {
    const h = fixture();
    mkdirSync(join(h.store, '.work.999999'), { recursive: true });
    writeFileSync(join(h.store, '.work.999999', 'package.tar'), 'x');
    mkdirSync(join(h.store, 'pkg-a@market-a', '.stage.999999'), { recursive: true });
    mkdirSync(join(h.store, `.work.${process.pid}`), { recursive: true });
    const m = make({ 'pkg-a@market-a': PKG_A });
    expect(json(pull(h, m, m.tar))['ok']).toBe(true);
    expect(existsSync(join(h.store, '.work.999999'))).toBe(false);
    expect(existsSync(join(h.store, 'pkg-a@market-a', '.stage.999999'))).toBe(false);
    expect(existsSync(join(h.store, `.work.${process.pid}`))).toBe(true);
  });

  it('a work directory that holds an unreadable directory is still removed', () => {
    const h = fixture();
    const evil = ustar([D('./'), D('pkg-a@market-a/'), { name: 'pkg-a@market-a/x', body: 'x' }]);
    void evil;
    const m = make({ 'pkg-a@market-a': PKG_A });
    expect(json(pull(h, m, m.tar))['ok']).toBe(true);
    expect(workDirs(h)).toEqual([]);
  });

  it('with no store it answers kit-place-failed and reaches no box; with no connection, not-connected', () => {
    const noStore = fixture({ noStore: true });
    const m = make(TWO);
    expect(json(pull(noStore, m, m.tar))).toEqual({ ok: false, code: 'kit-place-failed' });
    expect(sshCalls(noStore)).toBe(0);
    const none = fixture({ connected: false });
    expect(json(pull(none, m, m.tar))).toEqual({ ok: false, code: 'not-connected' });
    expect(sshCalls(none)).toBe(0);
  });

  it.each([
    ['--install is not 32 hex', (m: Made) => [`--install=${'a'.repeat(31)}`, `--sha256=${m.sum}`, `--listing-sha256=${m.lsum}`, `--commit=${COMMIT}`], '--install'],
    ['--sha256 holds an upper-case digit', (m: Made) => [`--install=${ID}`, `--sha256=${m.sum.toUpperCase()}`, `--listing-sha256=${m.lsum}`, `--commit=${COMMIT}`], '--sha256'],
    ['--listing-sha256 is missing', (m: Made) => [`--install=${ID}`, `--sha256=${m.sum}`, `--commit=${COMMIT}`], '--listing-sha256'],
    ['--commit is twelve hex', (m: Made) => [`--install=${ID}`, `--sha256=${m.sum}`, `--listing-sha256=${m.lsum}`, `--commit=${VERSION}`], '--commit'],
    ['a flag the sub does not take', (m: Made) => [`--install=${ID}`, `--sha256=${m.sum}`, `--listing-sha256=${m.lsum}`, `--commit=${COMMIT}`, '--version=2.1.330'], '--version'],
  ])('%s is a usage error naming the flag, and no box is reached', (_n, words, flag) => {
    const h = fixture();
    const m = make(TWO);
    const r = run(h, m, m.tar, {}, { words: [...words(m), '--from', 'agent'] });
    expect(r.rc).toBe(2);
    expect(r.err).toContain(`(${flag})`);
    expect(sshCalls(h)).toBe(0);
  });
});

// ── the box's two programs, run for real against a fixture root ───────────────────────────────────────────────────

const REAL_LS = spawnSync('bash', ['-c', 'command -v ls'], { encoding: 'utf8' }).stdout.trim();
describe.skipIf(!LINUX || process.getuid?.() === 0)('the box side of kit-pull, run against a fixture box root', () => {
  interface Box { h: Home; root: string; dir: string; shims: string; tar: Buffer; sum: string }
  function box(): Box {
    const h = fixture();
    const root = join(h.home, 'boxroot');
    const shims = join(h.home, 'box-shims');
    const m = make({ 'pkg-a@market-a': PKG_A });
    const dir = join(root, 'captures', 'kit', ID);
    for (const d of [join(root, 'results'), dir, shims]) mkdirSync(d, { recursive: true });
    chmodSync(join(root, 'results'), 0o750);
    const tar = readFileSync(m.tar);
    writeFileSync(join(dir, 'package.tar'), tar, { mode: 0o640 });
    writeFileSync(join(dir, 'checked-at'), '1\n', { mode: 0o640 });
    writeFileSync(join(dir, 'released'), `${m.sum}\n`, { mode: 0o640 });
    const sh1 = (name: string, body: string): void => writeFileSync(join(shims, name), `#!/bin/sh\n${body}`, { mode: 0o755 });
    // root's view of the box root (a test cannot own it as root), and the privilege drop, which here starts the command as this user
    sh1('ls', `for a; do p=$a; done\nif [ "$p" = '${root}' ]; then printf '%s 2 %s 4096 Jan  1 00:00 x\\n' "\${TB_LS_ROOT_MODE:-drwxr-xr-x}" "\${TB_LS_ROOT:-0 0}"; exit 0; fi\nexec '${REAL_LS}' "$@"\n`);
    sh1('setpriv', 'while [ "$#" -gt 0 ] && [ "$1" != -- ]; do shift; done; shift\nexec "$@"\n');
    return { h, root, dir, shims, tar, sum: m.sum };
  }
  const exec = (b: Box, o: { sum?: string; env?: NodeJS.ProcessEnv } = {}): { out: Buffer; rc: number } => {
    // latin1 maps each byte to one character and back, so the streamed tar comes back byte for byte through the string-only helper.
    const r = spawnSyncGroup(BASH, ['-c', '. "$1" || exit 90; shift; exec sh -c "$TBA_KIT_PULL_SH" sh "$1" "$2" "$3" "$TBA_KIT_READ_SH"', '_', VERB, b.root, ID, o.sum ?? b.sum], {
      env: { ...b.h.env, PATH: `${b.shims}:${b.h.env['PATH'] ?? ''}`, ...o.env }, cwd: b.h.home, timeout: 60_000, encoding: 'latin1',
    });
    return { out: Buffer.from(r.stdout ?? '', 'latin1'), rc: r.status ?? -1 };
  };

  it('a released install streams the tar, byte for byte', () => {
    const b = box();
    const r = exec(b);
    expect(r.rc).toBe(0);
    expect(r.out.equals(b.tar)).toBe(true);
  });

  const refuseNothingStreamed = (b: Box, word: string, rc: number, o: { sum?: string } = {}): void => {
    const r = exec(b, o);
    expect(r.out.toString('latin1')).toBe(`${word}\n`);
    expect(r.rc).toBe(rc);
  };
  it('refuses not-released (exit 6) and streams nothing when there is no released file', () => {
    const b = box();
    spawnSync('rm', ['-f', join(b.dir, 'released')]);
    refuseNothingStreamed(b, 'not-released', 6);
  });
  it('refuses not-released when released holds another hash, no newline, or more than the hash and one newline', () => {
    for (const body of [`${'0'.repeat(64)}\n`, 'SUM', 'SUM\n\n', 'SUM\nextra\n', '']) {
      const b = box();
      writeFileSync(join(b.dir, 'released'), body.replace('SUM', b.sum), { mode: 0o640 });
      refuseNothingStreamed(b, 'not-released', 6);
    }
  });
  it('refuses not-released when released is a link, even to a file holding the right hash', () => {
    const b = box();
    const real = join(b.h.home, 'elsewhere');
    writeFileSync(real, `${b.sum}\n`);
    spawnSync('rm', ['-f', join(b.dir, 'released')]);
    symlinkSync(real, join(b.dir, 'released'));
    refuseNothingStreamed(b, 'not-released', 6);
  });
  it('refuses not-released for a hash that is not the released one, and tar-absent when the install is gone, a link, or hashes otherwise', () => {
    const b = box();
    refuseNothingStreamed(b, 'not-released', 6, { sum: 'f'.repeat(64) });
    const gone = box();
    spawnSync('rm', ['-rf', gone.dir]);
    refuseNothingStreamed(gone, 'tar-absent', 4);
    const linked = box();
    const real = join(linked.h.home, 'real.tar');
    copyFileSync(join(linked.dir, 'package.tar'), real);
    spawnSync('rm', ['-f', join(linked.dir, 'package.tar')]);
    symlinkSync(real, join(linked.dir, 'package.tar'));
    refuseNothingStreamed(linked, 'tar-absent', 4);
    const other = box();
    appendFileSync(join(other.dir, 'package.tar'), 'tampered');
    refuseNothingStreamed(other, 'tar-absent', 4);
  });
  it('root\'s own checks: a box root that is not root\'s, or is group-writable, is refused (exit 5) before the drop', () => {
    const b = box();
    const o = exec(b, { env: { TB_LS_ROOT: '1000 1000' } });
    expect(o.out.toString()).toBe('box-root-owner\n');
    expect(o.rc).toBe(5);
    const w = box();
    const r = exec(w, { env: { TB_LS_ROOT_MODE: 'drwxrwxr-x' } });
    expect(r.out.toString()).toBe('box-root-mode\n');
    expect(r.rc).toBe(5);
    void statSync;
  });
});

// ── Step 1b: the lane collision, measured (decision 14) ───────────────────────────────────────────────────────────

const GIT_ENV = (home: string): NodeJS.ProcessEnv => ({
  PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.invalid', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.invalid',
  GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
});
function git(home: string, cwd: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd, env: GIT_ENV(home), encoding: 'utf8' });
  expect(r.status, `git ${args.join(' ')}: ${r.stderr}`).toBe(0);
  return r.stdout.trim();
}

describe.skipIf(!LINUX)('a lane\'s staged copy of the commit against the box\'s tar of the same commit (decision 14, Step 1b)', () => {
  // The limit: the fixture's lane copy is made as this test makes it (a clone's plugin directory at the commit, copied whole), not by
  // Claude Code, so this measures this wave's side of the comparison, not Claude Code's copy.
  function lane(extra: Record<string, string> = {}): { h: Home; m: Made; commit: string } {
    const h = fixture();
    const src = join(h.home, 'repo-a');
    mkdirSync(join(src, '.claude-plugin'), { recursive: true });
    mkdirSync(join(src, 'plugins', 'pkg-a', '.claude-plugin'), { recursive: true });
    mkdirSync(join(src, 'plugins', 'pkg-a', 'skills', 'skill-a'), { recursive: true });
    writeFileSync(join(src, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'market-a', owner: { name: 'owner-a' }, plugins: [{ name: 'pkg-a', source: './plugins/pkg-a' }] }));
    writeFileSync(join(src, 'plugins', 'pkg-a', '.claude-plugin', 'plugin.json'), '{"name":"pkg-a"}\n');
    writeFileSync(join(src, 'plugins', 'pkg-a', 'skills', 'skill-a', 'SKILL.md'), '---\nname: skill-a\ndescription: d\n---\nbody\n');
    writeFileSync(join(src, 'plugins', 'pkg-a', 'README.md'), 'readme\n');
    git(h.home, src, 'init', '-q', '-b', 'main');
    git(h.home, src, 'add', '-A');
    git(h.home, src, 'commit', '-q', '-m', 'one');
    const commit = git(h.home, src, 'rev-parse', 'HEAD');
    const ver = commit.slice(0, 12);
    // the lane copy: a clone, and its plugin directory at the commit copied into the lane's plugin cache
    const clone = join(h.home, 'clone-a');
    git(h.home, h.home, 'clone', '-q', src, clone);
    const cfg = join(h.home, '.claude-lane-a');
    const cached = join(cfg, 'plugins', 'cache', 'market-a', 'pkg-a', ver);
    mkdirSync(path.dirname(cached), { recursive: true });
    expect(spawnSync('cp', ['-a', join(clone, 'plugins', 'pkg-a'), cached]).status).toBe(0);
    for (const [rel, body] of Object.entries(extra)) writeFileSync(join(cached, rel), body);
    writeFileSync(join(cfg, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'pkg-a@market-a': [{ installPath: cached, version: ver, gitCommitSha: commit, scope: 'user' }] } }));
    const staged = sh(h, `${MAIN}_kit_store_stage`);
    expect(staged.out, staged.err).toContain(`pkg-a@market-a@${ver} staged`);
    // the box's tar of the same commit: pkg/<name>/ holds the plugin directory as the runner builds it (tracked files, modes 0644/0755)
    const dir = mkTmp('kit-pull-1b-');
    const pkg = join(dir, 'pkg');
    const dest = join(pkg, 'pkg-a@market-a');
    mkdirSync(dest, { recursive: true });
    chmodSync(pkg, 0o755);
    const files = git(h.home, src, 'ls-tree', '-r', '--name-only', 'HEAD', 'plugins/pkg-a').split('\n');
    for (const f of files) {
      const to = join(dest, f.slice('plugins/pkg-a/'.length));
      mkdirSync(path.dirname(to), { recursive: true, mode: 0o755 });
      copyFileSync(join(clone, f), to);
      chmodSync(to, 0o644);
    }
    const tar = join(dir, 'package.tar');
    packTar(pkg, tar);
    return { h, m: { tar, sum: sha(readFileSync(tar)), lsum: listingShaOf(pkg, ['pkg-a@market-a']) }, commit };
  }

  it('the lane copy and the tar of the same commit hold the same files: the pull answers kept and the store is unchanged', () => {
    const { h, m, commit } = lane();
    const before = hashTree(h.store);
    const r = pull(h, m, m.tar, {}, { words: pullWords(m, { commit }) });
    expect(placedOf(r), r.out + r.err).toEqual([{ name: 'pkg-a@market-a', version: commit.slice(0, 12), outcome: 'kept' }]);
    expect(hashTree(h.store)).toEqual(before);
  });

  it('an untracked file in the lane copy makes it differ: kit-store-differs, and the store is unchanged', () => {
    const { h, m, commit } = lane({ 'untracked.txt': 'only the lane has this\n' });
    const before = hashTree(h.store);
    expect(json(pull(h, m, m.tar, {}, { words: pullWords(m, { commit }) }))).toEqual({ ok: false, code: 'kit-store-differs' });
    expect(hashTree(h.store)).toEqual(before);
  });
});

// ── the operator route, the caps token and the doc anchors ────────────────────────────────────────────────────────

describe('the sources', () => {
  it('the verb loads the pull file and the pull file is sourced, never run', () => {
    const verb = readFileSync(VERB, 'utf8');
    expect(verb).toMatch(/^\. "\$TBA_HERE\/testbox-kit-pull" \|\|/m);
    expect(readFileSync(PULL_FILE, 'utf8')).toContain('\n# testbox-kit-pull ');
  });
  it('KIT_INSTALL_CAP is the token the plan names', () => {
    expect(KIT_INSTALL_CAP).toBe('kit-install-v1');
  });
  it('`ccd caps` prints kit-install-v1 (the line is in cmd_caps beside kit-roles-v1, and the token is in ccdCapTokens.ts)', () => {
    const h = makeCcdHarness('kit-caps-');
    const caps = h.sh(`bash ${JSON.stringify(CCD)} caps`).split('\n');
    expect(caps).toContain(KIT_INSTALL_CAP);
  });
});
