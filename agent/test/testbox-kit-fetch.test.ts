// Kit W25, Task 4 (plan docs/superpowers/plans/2026-12-18-kit-w25-install.md; decisions 4, 5, 8, 13): the test box's kit runner, against
// local fixture repositories reached as `file://` URLs through the test seam that allows the file protocol. No network.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KIT_INSTALL_MAX_FILES, KIT_INSTALL_MAX_BYTES } from '../../shared/kitCheck.js';
import { kitListingText, readKitCheck, type KitInstallSource, type KitStateFrame } from '../../shared/kitInstall.js';
import { boundedExec, SERVICE_PATH, type Exec, type ExecResult } from '../src/testbox/exec.js';
import {
  KIT_FETCH_MAX_FILE_BYTES, KIT_GIT_SCRIPT, KIT_TEXT_JSON_MAX_BYTES, KIT_ULIMIT_BLOCK_BYTES, kitInstallDir, kitShell, readKitTree, runKitFetch,
  type KitFetchDeps,
} from '../src/testbox/kitFetch.js';
import { mkTmp } from './tmpHelpers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STORE_LIB = path.resolve(HERE, '..', '..', 'ccd', 'lib', 'ccrc-kit-store.sh');
const ID = (n: number): string => n.toString(16).padStart(32, '0');
const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

afterEach(() => { vi.unstubAllEnvs(); });

/** The fixture world: a base directory holding `<owner>/<repo>` repositories, a box root, and an empty caller HOME. */
function world(): { base: string; root: string; home: string } {
  const base = mkTmp('kit-fetch-');
  const home = path.join(base, 'caller-home');
  mkdirSync(home, { recursive: true });
  return { base, root: path.join(base, 'box'), home };
}

const GIT_ENV = (home: string): Record<string, string> => ({
  PATH: SERVICE_PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.test', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.test',
});
const git = (cwd: string, home: string, ...args: string[]): string => execFileSync('git', args, { cwd, env: GIT_ENV(home), encoding: 'utf8' }).trim();

type Files = Record<string, string | Buffer | { link: string } | { exec: string }>;

/** A fixture repository at `<base>/<repo>` with one commit of `files` on `main`; returns its directory and tip. */
function repoWith(w: { base: string; home: string }, repo: string, files: Files): { dir: string; commit: string } {
  const dir = path.join(w.base, repo);
  mkdirSync(dir, { recursive: true });
  git(dir, w.home, 'init', '-q', '-b', 'main', '.');
  git(dir, w.home, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  return { dir, commit: commitFiles(w, dir, files, 'first') };
}

function commitFiles(w: { home: string }, dir: string, files: Files, msg: string): string {
  for (const [rel, v] of Object.entries(files)) {
    const f = path.join(dir, rel);
    mkdirSync(path.dirname(f), { recursive: true });
    if (typeof v === 'object' && !Buffer.isBuffer(v) && 'link' in v) symlinkSync(v.link, f);
    else if (typeof v === 'object' && !Buffer.isBuffer(v)) writeFileSync(f, v.exec, { mode: 0o755 });
    else writeFileSync(f, v);
  }
  git(dir, w.home, 'add', '-A');
  git(dir, w.home, 'commit', '-q', '-m', msg);
  return git(dir, w.home, 'rev-parse', 'HEAD');
}

const SRC = (over: Partial<Extract<KitInstallSource, { kind: 'repo' }>> = {}): KitInstallSource =>
  ({ kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: 'main', ...over });
const PLUGIN: Files = {
  '.claude-plugin/plugin.json': JSON.stringify({ name: 'pkg-a' }),
  'skills/skill-a/SKILL.md': '# skill a\n',
  'README.md': '# readme\n',
};

interface Rig { deps: KitFetchDeps; calls: string[][]; world: ReturnType<typeof world> }

/** The runner's deps over a fixture world. `callerEnv` is the exec's own environment (the caller's, which must never reach git). */
function rig(w: ReturnType<typeof world>, over: Partial<KitFetchDeps> = {}, callerEnv: Record<string, string> = {}): Rig {
  const calls: string[][] = [];
  const exec = boundedExec({ PATH: SERVICE_PATH, LANG: 'C', HOME: w.home, ...callerEnv }, 120_000);
  const recording: Exec = async (file, args) => { calls.push([...args]); return exec(file, args); };
  const deps: KitFetchDeps = {
    git: kitShell(recording), remoteUrlOf: (repo) => `file://${path.join(w.base, repo)}`, root: w.root, tar: exec, now: () => 1_700_000_000_000,
    maxFileBytes: KIT_FETCH_MAX_FILE_BYTES, allowFile: true, ...over,
  };
  return { deps, calls, world: w };
}

const ended = (s: KitStateFrame): NonNullable<KitStateFrame['check']> => {
  expect(s.refusal, s.detail ?? '').toBeNull();
  expect(s.state).toBe('ended');
  return s.check!;
};
const tarNames = (tar: string): string[] => execFileSync('tar', ['-tf', tar], { encoding: 'utf8' }).split('\n').filter((x) => x !== '');
const bash = (script: string, ...args: string[]): string => execFileSync('bash', ['-c', `CCD_OS=linux; source "${STORE_LIB}"; ${script}`, 'bash', ...args], { encoding: 'utf8' });

describe('the runner resolves a ref and records the commit', () => {
  it('a branch ref resolves to the full commit, and the answer is a check the server reads', async () => {
    const w = world(); const { commit } = repoWith(w, 'owner-a/repo-a', PLUGIN);
    const r = rig(w);
    const s = await runKitFetch(r.deps, ID(1), SRC());
    const check = ended(s);
    expect(check.commit).toBe(commit);
    expect(check.source).toEqual({ name: 'owner-a-repo-a', location: 'owner-a/repo-a' });
    expect(check.packages.map((p) => p.name)).toEqual(['pkg-a@owner-a-repo-a']);
    expect(check.packages[0]!.version).toBe(commit.slice(0, 12));
    expect(readKitCheck(JSON.parse(JSON.stringify(check)))).toEqual(check);
    // Only the tar and the check's time stay.
    expect(readdirSync(kitInstallDir(w.root, ID(1))).sort()).toEqual(['checked-at', 'package.tar']);
    expect(readFileSync(path.join(kitInstallDir(w.root, ID(1)), 'checked-at'), 'utf8')).toBe('1700000000000\n');
    const tar = path.join(kitInstallDir(w.root, ID(1)), 'package.tar');
    expect(check.tarSha256).toBe(sha(readFileSync(tar)));
    expect(check.tarBytes).toBe(statSync(tar).size);
    expect(check.listingSha256).toBe(sha(check.listing));
  });

  it('a null ref reads the default branch, and a tag is peeled', async () => {
    const w = world(); const { dir, commit } = repoWith(w, 'owner-a/repo-a', PLUGIN);
    git(dir, w.home, 'tag', '-a', 'v1', '-m', 'one');
    const next = commitFiles(w, dir, { 'more.txt': 'x' }, 'second');
    expect(ended(await runKitFetch(rig(w).deps, ID(1), SRC({ ref: null }))).commit).toBe(next);
    expect(ended(await runKitFetch(rig(w).deps, ID(2), SRC({ ref: 'v1' }))).commit).toBe(commit);
  });

  it('a 40-hex ref fetches that commit, an earlier one as well', async () => {
    const w = world(); const { dir, commit } = repoWith(w, 'owner-a/repo-a', PLUGIN);
    commitFiles(w, dir, { 'later.txt': 'x' }, 'second');
    const check = ended(await runKitFetch(rig(w).deps, ID(1), SRC({ ref: commit })));
    expect(check.commit).toBe(commit);
    expect(tarNames(path.join(kitInstallDir(w.root, ID(1)), 'package.tar'))).not.toContain('./later.txt');
  });

  it('a missing branch is not-found, and a 40-hex ref the remote lacks is not-found', async () => {
    const w = world(); repoWith(w, 'owner-a/repo-a', PLUGIN);
    expect((await runKitFetch(rig(w).deps, ID(1), SRC({ ref: 'no-such-branch' }))).refusal).toBe('not-found');
    expect((await runKitFetch(rig(w).deps, ID(2), SRC({ ref: 'a'.repeat(40) }))).refusal).toBe('not-found');
    expect(existsSync(kitInstallDir(w.root, ID(1)))).toBe(false);
  });

  it('an unreachable remote is fetch-failed, and leaves nothing', async () => {
    const w = world();
    const s = await runKitFetch(rig(w).deps, ID(1), SRC({ repo: 'owner-a/nowhere' }));
    expect(s.refusal).toBe('fetch-failed');
    expect(s.check).toBeNull();
    expect(existsSync(kitInstallDir(w.root, ID(1)))).toBe(false);
  });

  it('the commit moves after the check and the tar is unchanged', async () => {
    const w = world(); const { dir, commit } = repoWith(w, 'owner-a/repo-a', PLUGIN);
    const check = ended(await runKitFetch(rig(w).deps, ID(1), SRC()));
    commitFiles(w, dir, { 'moved.txt': 'x' }, 'moved');
    const tar = path.join(kitInstallDir(w.root, ID(1)), 'package.tar');
    expect(sha(readFileSync(tar))).toBe(check.tarSha256);
    expect(check.commit).toBe(commit);
    // The same ref now reads another commit, with another tar.
    const again = ended(await runKitFetch(rig(w).deps, ID(2), SRC()));
    expect(again.commit).not.toBe(commit);
    expect(again.tarSha256).not.toBe(check.tarSha256);
  });

  it('a run past its bound is fetch-failed and leaves nothing', async () => {
    const w = world(); repoWith(w, 'owner-a/repo-a', PLUGIN);
    const s = await runKitFetch(rig(w, { deadlineMs: 1 }).deps, ID(1), SRC());
    expect(s.refusal).toBe('fetch-failed');
    await vi.waitFor(() => expect(existsSync(kitInstallDir(w.root, ID(1)))).toBe(false), { timeout: 15_000 });
  });
});

describe('the tar', () => {
  it('holds no .git, and is deterministic over the same commit', async () => {
    const w = world(); repoWith(w, 'owner-a/repo-a', PLUGIN);
    const a = ended(await runKitFetch(rig(w).deps, ID(1), SRC()));
    const b = ended(await runKitFetch(rig(w).deps, ID(2), SRC()));
    const names = tarNames(path.join(kitInstallDir(w.root, ID(1)), 'package.tar'));
    expect(names.filter((n) => /(^|\/)\.git(\/|$)/.test(n))).toEqual([]);
    expect(names).toContain('./pkg-a@owner-a-repo-a/skills/skill-a/SKILL.md');
    expect(a.tarSha256).toBe(b.tarSha256);
  });

  it('the listing is exactly what _kit_tree_listing prints over the unpacked pkg/ (links, markers, spaces, empty trees)', async () => {
    const w = world();
    repoWith(w, 'owner-a/market-a', {
      '.claude-plugin/marketplace.json': JSON.stringify({ name: 'market-a', plugins: [{ name: 'pkg-a', source: './pkgs/a' }, { name: 'pkg-b', source: './pkgs/b' }] }),
      'pkgs/a/.claude-plugin/plugin.json': JSON.stringify({ name: 'pkg-a' }),
      'pkgs/a/skills/skill-a/SKILL.md': 'one\n',
      'pkgs/a/a file with spaces.txt': 'sp\n',
      'pkgs/a/scripts/run.sh': { exec: '#!/bin/sh\n' },
      'pkgs/a/lnk': { link: 'skills/skill-a/SKILL.md' },
      'pkgs/a/.in_use': 'marker',
      'pkgs/b/.claude-plugin/plugin.json': JSON.stringify({ name: 'pkg-b' }),
      'pkgs/b/agents/helper.md': 'agent\n',
    });
    const check = ended(await runKitFetch(rig(w).deps, ID(1), { kind: 'marketplace', repo: 'owner-a/market-a', ref: 'main' }));
    expect(check.packages.map((p) => p.name)).toEqual(['pkg-a@market-a', 'pkg-b@market-a']);
    const out = path.join(w.base, 'unpacked');
    mkdirSync(out);
    execFileSync('tar', ['-xf', path.join(kitInstallDir(w.root, ID(1)), 'package.tar'), '-C', out]);
    expect(readdirSync(out).sort()).toEqual(['pkg-a@market-a', 'pkg-b@market-a']);
    const per = readdirSync(out).sort().map((name) => ({
      name, lines: bash('_kit_tree_listing "$1"', path.join(out, name)).split('\n').filter((l) => l !== ''),
    }));
    expect(per[0]!.lines).toContain('lnk -> skills/skill-a/SKILL.md');
    expect(per[0]!.lines.some((l) => l.startsWith('.in_use'))).toBe(false);
    expect(per[0]!.lines).toContain('a file with spaces.txt 3');
    expect(check.listing).toBe(kitListingText(per));
    expect(check.listingSha256).toBe(sha(kitListingText(per)));
  });

  it('a plain skill folder is wrapped: skills/<skill>/ and a generated manifest, with the 12-hex version', async () => {
    const w = world(); const { commit } = repoWith(w, 'owner-a/repo-a', { 'SKILL.md': '# a skill\n', 'helper.sh': { exec: '#!/bin/sh\n' } });
    const check = ended(await runKitFetch(rig(w).deps, ID(1), SRC()));
    expect(check.packages[0]).toMatchObject({ name: 'repo-a@owner-a-repo-a', plugin: 'repo-a', wrapped: true });
    const out = path.join(w.base, 'unpacked');
    mkdirSync(out);
    execFileSync('tar', ['-xf', path.join(kitInstallDir(w.root, ID(1)), 'package.tar'), '-C', out]);
    const dir = path.join(out, 'repo-a@owner-a-repo-a');
    expect(readFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), 'utf8')).toBe(`${JSON.stringify({ name: 'repo-a', version: commit.slice(0, 12) })}\n`);
    expect(readFileSync(path.join(dir, 'skills', 'repo-a', 'SKILL.md'), 'utf8')).toBe('# a skill\n');
    expect(statSync(path.join(dir, 'skills', 'repo-a', 'helper.sh')).mode & 0o111).not.toBe(0);
    expect(existsSync(path.join(dir, 'SKILL.md'))).toBe(false);
    expect(check.listing.split('\n').filter((l) => l !== '').sort()).toEqual(
      bash('_kit_tree_listing "$1"', dir).split('\n').filter((l) => l !== '').map((l) => `repo-a@owner-a-repo-a/${l}`).sort());
  });

  it('a repository path names one package inside the repository', async () => {
    const w = world(); repoWith(w, 'owner-a/repo-a', { 'inner/.claude-plugin/plugin.json': JSON.stringify({ name: 'pkg-a' }), 'inner/x.txt': 'x', 'outer.txt': 'y' });
    const check = ended(await runKitFetch(rig(w).deps, ID(1), SRC({ path: 'inner' })));
    expect(check.listing).toBe('pkg-a@owner-a-repo-a/.claude-plugin/plugin.json 16\npkg-a@owner-a-repo-a/x.txt 1\n');
  });
});

describe('the texts the check is given', () => {
  it('hooks in a command, a nested agent and a nested skill are read, because every .md head is supplied', async () => {
    const w = world();
    const fm = (ev: string): string => `---\nname: x\nhooks:\n  ${ev}:\n    - hooks: []\n---\nbody\n`;
    repoWith(w, 'owner-a/repo-a', { ...PLUGIN, 'commands/dir/c.md': fm('Stop'), 'agents/team/a.md': fm('PreToolUse'), 'skills/skill-a/deep/SKILL.md': fm('SessionStart') });
    const check = ended(await runKitFetch(rig(w).deps, ID(1), SRC()));
    expect(check.packages[0]!.parts.hookEvents).toEqual(['PreToolUse', 'SessionStart', 'Stop']);
  });

  it('a frontmatter that does not close in the first 4 KiB is refused, never shown as fewer hooks', async () => {
    const w = world();
    repoWith(w, 'owner-a/repo-a', { ...PLUGIN, 'commands/c.md': `---\nname: x\n${'# pad\n'.repeat(1000)}---\nhooks: here\n` });
    expect((await runKitFetch(rig(w).deps, ID(1), SRC())).refusal).toBe('manifest-unreadable');
  });

  it('readKitTree carries a .json file of at most 64 KiB whole, no larger one, and the head of each .md', () => {
    const w = world(); const dir = path.join(w.base, 'tree'); mkdirSync(path.join(dir, '.git'), { recursive: true });
    writeFileSync(path.join(dir, '.git', 'config.json'), '{}');
    writeFileSync(path.join(dir, 'small.json'), 'x'.repeat(KIT_TEXT_JSON_MAX_BYTES));
    writeFileSync(path.join(dir, 'big.json'), 'x'.repeat(KIT_TEXT_JSON_MAX_BYTES + 1));
    writeFileSync(path.join(dir, 'a.md'), 'y'.repeat(9000));
    symlinkSync('small.json', path.join(dir, 'lnk.json'));
    const t = readKitTree(dir);
    expect([...t.texts.keys()].sort()).toEqual(['a.md', 'small.json']);
    expect(t.texts.get('a.md')!.length).toBe(4096);
    expect(t.entries.map((e) => `${e.path}:${e.kind}`).sort()).toEqual(['a.md:file', 'big.json:file', 'lnk.json:link', 'small.json:file']);
  });
});

describe('the bounds', () => {
  it('ulimit -f under /bin/sh counts 512-byte blocks: the cap itself writes, one byte more is stopped', async () => {
    const w = world();
    const exec = boundedExec({ PATH: SERVICE_PATH, LANG: 'C' }, 60_000);
    const cap = 100 * 1024;
    const blocks = String(Math.ceil(cap / KIT_ULIMIT_BLOCK_BYTES));
    const write = async (bytes: number): Promise<ExecResult> => exec('/bin/sh', ['-c', 'ulimit -f "$1" && head -c "$2" /dev/zero > "$3"', 'sh', blocks, String(bytes), path.join(w.base, `f${bytes}`)]);
    expect((await write(cap)).status).toBe(0);
    expect(statSync(path.join(w.base, `f${cap}`)).size).toBe(cap);
    const over = await write(cap + 1);
    expect(over.status).toBe(128 + 25);
    expect(statSync(path.join(w.base, `f${cap + 1}`)).size).toBe(cap);
  });

  it('a 300 KiB file under a 100 KiB per-file cap is over-size, whichever git process it stops', async () => {
    const w = world(); repoWith(w, 'owner-a/repo-a', { ...PLUGIN, 'blob.bin': Buffer.from(Array.from({ length: 300 * 1024 }, (_, i) => (i * 2654435761 >>> 7) & 255)) });
    const s = await runKitFetch(rig(w, { maxFileBytes: 100 * 1024 }).deps, ID(1), SRC());
    expect(s.refusal).toBe('over-size');
    expect(existsSync(kitInstallDir(w.root, ID(1)))).toBe(false);
    // The same fixture under the real cap checks.
    expect(ended(await runKitFetch(rig(w).deps, ID(2), SRC())).packages).toHaveLength(1);
  });

  it('one entry too many is over-size with nothing checked out', async () => {
    const w = world();
    const files: Files = { ...PLUGIN };
    for (let i = 0; i < KIT_INSTALL_MAX_FILES; i++) files[`f/${i}.txt`] = 'x';
    repoWith(w, 'owner-a/repo-a', files);
    const r = rig(w);
    const s = await runKitFetch(r.deps, ID(1), SRC());
    expect(s.refusal).toBe('over-size');
    expect(r.calls.some((a) => a.includes('checkout'))).toBe(false);
    expect(s.detail).toMatch(/entries/);
  });

  it('more than 64 MiB of blob bytes is over-size with nothing checked out', async () => {
    const w = world();
    repoWith(w, 'owner-a/repo-a', { ...PLUGIN, 'zeros.bin': Buffer.alloc(KIT_INSTALL_MAX_BYTES + 1) });
    const r = rig(w);
    const s = await runKitFetch(r.deps, ID(1), SRC());
    expect(s.refusal).toBe('over-size');
    expect(r.calls.some((a) => a.includes('checkout'))).toBe(false);
    expect(s.detail).toMatch(/bytes of files/);
  });
});

describe('nothing from the package runs on the box', () => {
  it('a .gitattributes filter the caller\'s own git config defines is never run (the caller\'s HOME and config never reach git)', async () => {
    const w = world();
    const marker = path.join(w.base, 'smudge-ran');
    writeFileSync(path.join(w.home, '.gitconfig'), `[filter "probe"]\n\tsmudge = touch ${marker} && cat\n\tclean = cat\n`);
    repoWith(w, 'owner-a/repo-a', { ...PLUGIN, '.gitattributes': 'probe.txt filter=probe\n', 'probe.txt': 'probe\n' });
    // The caller's whole environment names that config: its HOME, and its global file.
    vi.stubEnv('HOME', w.home);
    const r = rig(w, {}, { GIT_CONFIG_GLOBAL: path.join(w.home, '.gitconfig'), XDG_CONFIG_HOME: w.home });
    ended(await runKitFetch(r.deps, ID(1), SRC()));
    expect(existsSync(marker)).toBe(false);
    // Control: git does run that filter for the caller's own config, so the marker above says something.
    const control = path.join(w.base, 'control');
    execFileSync('git', ['clone', '-q', path.join(w.base, 'owner-a/repo-a'), control], { env: { ...GIT_ENV(w.home), GIT_CONFIG_GLOBAL: path.join(w.home, '.gitconfig') } });
    expect(existsSync(marker)).toBe(true);
  });

  it('a submodule entry checks, and its package holds no directory for it and the detail names it', async () => {
    const w = world(); const { dir } = repoWith(w, 'owner-a/repo-a', PLUGIN);
    git(dir, w.home, 'update-index', '--add', '--cacheinfo', `160000,${'b'.repeat(40)},vendor-sub`);
    git(dir, w.home, 'commit', '-q', '-m', 'gitlink');
    const s = await runKitFetch(rig(w).deps, ID(1), SRC());
    const check = ended(s);
    expect(s.detail).toMatch(/vendor-sub/);
    expect(check.listing).not.toMatch(/vendor-sub/);
    expect(tarNames(path.join(kitInstallDir(w.root, ID(1)), 'package.tar')).filter((n) => n.includes('vendor-sub'))).toEqual([]);
  });

  it('the git wrapper starts git with an empty environment and one named cap (the script is pinned)', () => {
    expect(KIT_GIT_SCRIPT).toBe('ulimit -f "$1" && shift && exec /usr/bin/env -i "$@"');
  });
});
