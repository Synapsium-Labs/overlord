// Kit W24, Task 3: install creates the kit package store (`~/.ccrc/kit`, 0700) and stages every installed plugin version it can
// prove from the rostered lanes' own plugin caches. The library, ccd/lib/ccrc-kit-store.sh, decides and copies; `_inst_kit_store`
// (ccd/ccrc) is the install step that asks. Everything runs in a FIXTURE HOME with two lanes, never the live one.
//
// Condition A (the coordinator's yes): a second run copies nothing for a version the store holds and reads no kept copy's
// content, held by a lane copy made unreadable, and by the staged copy made unreadable with the digest tool counted. Condition B: no backup row names the store or `~/.ccrc` whole.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { healthy, installDoctorHooks, linkReal, runDoctor } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

const ROOT = path.resolve(__dirname, '../..');
const LIB = path.join(ROOT, 'ccd/lib/ccrc-kit-store.sh');
const CCRC_TEXT = fs.readFileSync(path.join(ROOT, 'ccd/ccrc'), 'utf8');

/** A top-level shell function's text, `name() {` to the closing `}` at column 0. */
function fnText(src: string, name: string): string {
  const open = src.indexOf(`\n${name}() {`);
  if (open < 0) throw new Error(`${name} is not in the file`);
  const close = src.indexOf('\n}\n', open);
  if (close < 0) throw new Error(`${name} has no closing brace`);
  return src.slice(open + 1, close + 3);
}

const DASH = '\u2014';
const LANES = ['lane-a', 'lane-b'] as const;
type Lane = (typeof LANES)[number];

interface Record { installPath: string; version: string; gitCommitSha?: string; scope: string }
interface Rig { home: string; store: string; recs: { [L in Lane]: { [key: string]: Record[] } } }

const cfgOf = (r: Rig, lane: Lane): string => path.join(r.home, `.claude-${lane}`);

function rig(): Rig {
  const home = mkTmp('kit-store-');
  fs.mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  const cases = LANES.map((l) => `${l}) printf '%s\\n' "$HOME/.claude-${l}" ;;`).join(' ');
  fs.writeFileSync(
    path.join(home, '.ccrc', 'accounts.sh'),
    `CCRC_ACCOUNTS=(${LANES.join(' ')})\n_ccrc_cfg_dir() { case "$1" in ${cases} *) return 1 ;; esac; }\n`,
  );
  for (const l of LANES) fs.mkdirSync(path.join(home, `.claude-${l}`, 'plugins'), { recursive: true });
  return { home, store: path.join(home, '.ccrc', 'kit'), recs: { 'lane-a': {}, 'lane-b': {} } };
}

interface Plant {
  files?: { [rel: string]: string };
  /** The manifest's version: a string states it, `null` states none, `'absent'` writes no manifest file. */
  manifest?: string | null | 'absent';
  sha?: string;
  /** Overrides the record's installPath (absolute). */
  installPath?: string;
  /** Writes no files; records only. */
  noTree?: boolean;
}

const BASE_FILES = { 'a.txt': 'alpha\n', 'hooks/hooks.json': '{"hooks":{}}\n', 'sub/.in_use': 'nested marker is content\n' };

/** One install record for `key` in `lane`, and the cache directory it names (unless told otherwise). */
function plant(r: Rig, lane: Lane, key: string, version: string, o: Plant = {}): string {
  const [plugin, market] = key.split('@') as [string, string];
  const dir = path.join(cfgOf(r, lane), 'plugins', 'cache', market, plugin, version);
  if (!o.noTree) {
    for (const [rel, body] of Object.entries(o.files ?? BASE_FILES)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), body);
    }
    fs.mkdirSync(dir, { recursive: true });
    const m = o.manifest === undefined ? version : o.manifest;
    if (m !== 'absent') {
      fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
      fs.writeFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify(m === null ? { name: plugin } : { name: plugin, version: m }));
    }
  }
  const rec: Record = { installPath: o.installPath ?? dir, version, scope: 'user' };
  if (o.sha !== undefined) rec.gitCommitSha = o.sha;
  (r.recs[lane][key] ??= []).push(rec);
  flush(r, lane);
  return dir;
}

function flush(r: Rig, lane: Lane): void {
  fs.writeFileSync(path.join(cfgOf(r, lane), 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: r.recs[lane] }));
}

interface Out { code: number | null; out: string; err: string; lines: string[] }

/** A `df` that answers `df -Pk` with one filesystem line and `avail` free KiB, whatever the box's disk holds. */
const dfAvail = (avail: number): string => `#!/bin/bash\nprintf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfixture 1000000000 1 ${avail} 1%% /\\n'\n`;

/** A directory holding a `df` of the given script. */
function dfDir(script: string): string {
  const dir = mkTmp('kit-df-');
  fs.writeFileSync(path.join(dir, 'df'), script, { mode: 0o755 });
  return dir;
}

function bash(r: Rig, body: string, pathFirst = '', extraEnv: { [k: string]: string } = {}, realDf = false): Out {
  // the free-space floor reads `df`: unless a case puts its own first on the PATH (or asks for the real one), a fixture `df` reports
  // a large free figure, so no case depends on the test box's disk
  const withDf = `${pathFirst}${pathFirst === '' ? '' : ':'}${realDf ? '' : `${dfDir(dfAvail(999_999_999))}:`}`;
  const script = [
    fnText(CCRC_TEXT, '_plat_sha256'),
    fnText(CCRC_TEXT, '_plat_mv_notdir'),
    fnText(CCRC_TEXT, '_plat_timeout'),   // `_set_df`'s deadline: it reads SECONDS and, optionally, CCD_TIMEOUT_KILL_AFTER and _CCD_TIMEOUT_K
    fnText(CCRC_TEXT, '_set_df'),
    'CCD_OS=linux',
    'INST_DEGRADED=()',
    `. ${JSON.stringify(LIB)}`,
    body,
  ].join('\n');
  const p = spawnSyncGroup('bash', ['-c', script], {
    encoding: 'utf8',
    env: { PATH: `${withDf}${process.env.PATH ?? ''}`, HOME: r.home, TMPDIR: r.home, ...extraEnv },
    timeout: 120_000,
  });
  return { code: p.status, out: p.stdout, err: p.stderr, lines: p.stdout.split('\n').filter((l) => l !== '') };
}

const stage = (r: Rig, extra = '', pathFirst = '', extraEnv: { [k: string]: string } = {}): Out =>
  bash(r, `_kit_store_create && _kit_store_stage\n${extra}`, pathFirst, extraEnv);

/** A non-C UTF-8 en_US locale the box has, if any: the records sort must not collate by it. */
const EN_US_LOCALE = (() => {
  const p = spawnSyncGroup('locale', ['-a'], { encoding: 'utf8', timeout: 10_000 });
  return String(p.stdout ?? '').split('\n').find((l) => /^en_US\.utf-?8$/i.test(l.trim()))?.trim();
})();

/** A directory holding one stub named `tool`, first on a PATH: it runs `body` (a bash snippet, which sees the real tool as `$REAL`),
 *  then (unless `body` execs or exits) the real tool. */
function stubDir(tool: string, body: string): string {
  const dir = mkTmp('kit-stub-');
  const real = (process.env.PATH ?? '').split(':').map((d) => path.join(d, tool)).find((p) => fs.existsSync(p));
  if (real === undefined) throw new Error(`${tool} is not on the PATH`);
  fs.writeFileSync(path.join(dir, tool), `#!/bin/bash\nREAL=${JSON.stringify(real)}\n${body}\nexec "$REAL" "$@"\n`, { mode: 0o755 });
  return dir;
}

const has = (o: Out, re: RegExp): boolean => o.lines.some((l) => re.test(l));
const say = (nv: string, rest: string): RegExp => new RegExp(`^install: kit store: ${nv.replace(/[.+*?^${}()|[\]\\]/g, '\\$&')} ${rest}`);

const inStore = (r: Rig, name: string, version: string, ...rel: string[]): string => path.join(r.store, name, version, ...rel);
const sidecar = (r: Rig, name: string, version: string, ext: 'sha256' | 'list'): string => path.join(r.store, name, `.${version}.${ext}`);
const mode = (p: string): number => fs.statSync(p).mode & 0o777;

/** Every file and directory under `dir`, with each file's content hash; for "nothing changed" comparisons. */
function hashTree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { out.push(`d ${p}`); walk(p); }
      else if (e.isSymbolicLink()) out.push(`l ${p} ${fs.readlinkSync(p)}`);
      else out.push(`f ${p} ${createHash('sha256').update(fs.readFileSync(p)).digest('hex')}`);
    }
  };
  walk(dir);
  return out.sort();
}

/** The summed apparent bytes of the regular files under `dir` (links and directories count 0), every file, whatever its name. */
function regularBytes(dir: string): number {
  let n = 0;
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) n += fs.statSync(p).size;
    }
  };
  walk(dir);
  return n;
}

/** A directory holding a `stat` that answers the BSD forms the darwin arm asks (`-f '%N %z'`, `-f '%N -> %Y'`, `-f '%z'`) from the
 *  box's GNU `stat -c %s` and `readlink`; anything else goes to the real `stat`. First on a PATH, it lets `CCD_OS=darwin` run here. */
function bsdStatDir(): string {
  const real = (process.env.PATH ?? '').split(':').map((d) => path.join(d, 'stat')).find((p) => fs.existsSync(p));
  if (real === undefined) throw new Error('stat is not on the PATH');
  const dir = mkTmp('kit-bsdstat-');
  fs.writeFileSync(path.join(dir, 'stat'), [
    '#!/bin/bash',
    `REAL=${JSON.stringify(real)}`,
    '[ "$1" = -f ] || exec "$REAL" "$@"',
    'fmt="$2"; shift 2',
    'for f in "$@"; do',
    '  out="$fmt"; out="${out//%N/$f}"; out="${out//%z/$("$REAL" -c %s -- "$f")}"; out="${out//%Y/$(readlink -- "$f")}"',
    '  printf \'%s\\n\' "$out"',
    'done',
    '',
  ].join('\n'), { mode: 0o755 });
  return dir;
}

/** What the spec's digest is: sha256 over the sorted `<path> <sha256>` lines of the files, the top-level markers left out. */
function expectedDigest(dir: string): string {
  const lines: string[] = [];
  const walk = (d: string, rel: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel === '' ? e.name : `${rel}/${e.name}`;
      if (rel === '' && ['.in_use', '.links_materialized', '.orphaned_at'].includes(e.name)) continue;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else lines.push(`${r} ${createHash('sha256').update(fs.readFileSync(path.join(d, e.name))).digest('hex')}`);
    }
  };
  walk(dir, '');
  lines.sort();
  return createHash('sha256').update(`${lines.join('\n')}\n`).digest('hex');
}

const canRead000 = process.getuid?.() === 0; // root reads a mode-000 file, so the unreadable-copy case cannot bite there

describe('the store and what it stages', () => {
  it('stages one proven copy of an equal pair, leaves the top-level markers out, writes the digest and the listing, and makes the store 0700', () => {
    const r = rig();
    const a = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    fs.mkdirSync(path.join(a, '.in_use'));
    fs.writeFileSync(path.join(a, '.in_use', 'x'), 'pid\n');
    fs.writeFileSync(path.join(a, '.orphaned_at'), '1\n');
    const o = stage(r);
    expect(o.code, o.err).toBe(0);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$'))).toBe(true);
    expect(mode(r.store)).toBe(0o700);
    expect(fs.readFileSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'a.txt'), 'utf8')).toBe('alpha\n');
    expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0', '.in_use'))).toBe(false);
    expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0', '.orphaned_at'))).toBe(false);
    // only the TOP-LEVEL markers are left out: a nested `.in_use` is content
    expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'sub', '.in_use'))).toBe(true);
    const digest = fs.readFileSync(sidecar(r, 'pkg-a@src-a', '1.0.0', 'sha256'), 'utf8');
    expect(digest).toMatch(/^[0-9a-f]{64}\n$/);
    expect(digest.trim()).toBe(expectedDigest(inStore(r, 'pkg-a@src-a', '1.0.0')));
    expect(digest.trim()).toBe(expectedDigest(a));
    // the listing: sorted `<path> <bytes>`, the markers left out, one line per file
    const sizes = [...Object.keys(BASE_FILES), '.claude-plugin/plugin.json']
      .map((rel) => `${rel} ${fs.statSync(path.join(a, rel)).size}`).sort();
    expect(fs.readFileSync(sidecar(r, 'pkg-a@src-a', '1.0.0', 'list'), 'utf8').split('\n').filter(Boolean)).toEqual(sizes);
    const total = sizes.reduce((n, l) => n + Number(l.split(' ').pop()), 0);
    expect(o.lines.at(-1)).toBe(`install: kit store: 1 staged (${total} bytes), 0 kept, 0 not staged at ~/.ccrc/kit (no home written)`);
    // the sidecars and the work directory are dot entries; no stage directory is left behind
    expect(fs.readdirSync(path.join(r.store, 'pkg-a@src-a')).filter((n) => n.startsWith('.stage.'))).toEqual([]);
    expect(fs.readdirSync(r.store).filter((n) => n.startsWith('.work.'))).toEqual([]);
  });

  it('copies-differ: two lanes whose copies differ stage nothing for that version, and the rest still stage', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-a', 'pkg-b@src-b', '1.0.0');
    plant(r, 'lane-b', 'pkg-b@src-b', '1.0.0', { files: { ...BASE_FILES, 'hooks/hooks.json': '{"hooks":{"x":1}}\n' } });
    const o = stage(r);
    expect(o.code).toBe(0);
    expect(has(o, say('pkg-b@src-b@1.0.0', `not staged ${DASH} copies-differ \\(lane-a, lane-b\\)`))).toBe(true);
    expect(fs.existsSync(path.join(r.store, 'pkg-b@src-b', '1.0.0'))).toBe(false);
    expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'a.txt'))).toBe(true);
    expect(o.lines.at(-1)).toMatch(/1 staged \(\d+ bytes\), 0 kept, 1 not staged at /);
  });

  it.skipIf(EN_US_LOCALE === undefined)(
    'the records sort in the C locale: under an en_US locale (skips without such a locale) two names that differ only in punctuation still group by their own copies',
    () => {
      const r = rig();
      plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
      plant(r, 'lane-a', 'pkga@src-a', '1.0.0');
      plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0', { files: { ...BASE_FILES, 'hooks/hooks.json': '{"hooks":{"x":1}}\n' } });
      // LANG only: LC_ALL is left unset in the child, so a sort that is not itself in the C locale collates by it
      const o = stage(r, '', '', { LANG: EN_US_LOCALE as string });
      expect(o.code, o.err).toBe(0);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} copies-differ \\(lane-a, lane-b\\)`))).toBe(true);
      expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$'))).toBe(false);
      expect(has(o, say('pkga@src-a@1.0.0', 'staged$'))).toBe(true);
      expect(fs.existsSync(path.join(r.store, 'pkg-a@src-a', '1.0.0'))).toBe(false);
    },
  );

  it.skipIf(EN_US_LOCALE === undefined)(
    'the listing and digest sorts in the C locale: a version staged by a run in the default locale is kept by a run under an en_US locale (skips without such a locale), for two file names that collate differently',
    () => {
      const r = rig();
      // C puts `a-c` before `ab`, en_US puts `ab` first: a sort that follows the run's locale lists and digests the two differently
      plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: { ab: 'one\n', 'a-c': 'two\n' } });
      const first = stage(r);
      expect(has(first, say('pkg-a@src-a@1.0.0', 'staged$')), first.out).toBe(true);
      const o = stage(r, '', '', { LANG: EN_US_LOCALE as string });
      expect(o.code, o.err).toBe(0);
      expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$')), o.out).toBe(true);
      expect(has(o, /store-differs/)).toBe(false);
    },
  );

  it('version-not-concrete: a version such as unknown is not staged', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-c@src-c', 'unknown', { manifest: null });
    const o = stage(r);
    expect(has(o, say('pkg-c@src-c@unknown', `not staged ${DASH} version-not-concrete`))).toBe(true);
    expect(fs.existsSync(path.join(r.store, 'pkg-c@src-c'))).toBe(false);
  });

  it('name-outside-grammar: a key outside the route grammar is not staged', () => {
    const r = rig();
    plant(r, 'lane-a', 'Pkg-X@src-x', '1.0.0', { noTree: true });
    const o = stage(r);
    expect(has(o, say('Pkg-X@src-x@1.0.0', `not staged ${DASH} name-outside-grammar`))).toBe(true);
  });

  it('manifest-version-mismatch: a manifest that states another version is refused; one that states none, or no manifest, is fine', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-d@src-d', '2.0.0', { manifest: '1.9.0' });
    plant(r, 'lane-a', 'pkg-f@src-f', '3.0.0', { manifest: null });
    plant(r, 'lane-a', 'pkg-g@src-g', '4.0.0', { manifest: 'absent' });
    const o = stage(r);
    expect(has(o, say('pkg-d@src-d@2.0.0', `not staged ${DASH} manifest-version-mismatch \\(lane-a\\)`))).toBe(true);
    expect(fs.existsSync(path.join(r.store, 'pkg-d@src-d'))).toBe(false);
    expect(has(o, say('pkg-f@src-f@3.0.0', 'staged$'))).toBe(true);
    expect(has(o, say('pkg-g@src-g@4.0.0', 'staged$'))).toBe(true);
  });

  it('commit-mismatch: a 12-to-40-hex version must be a prefix of the recorded commit', () => {
    const r = rig();
    const v = '0123456789ab';
    plant(r, 'lane-a', 'pkg-e@src-e', v, { manifest: null, sha: `${v}cdef0123456789abcdef0123456789ab` });
    plant(r, 'lane-a', 'pkg-h@src-h', v, { manifest: null, sha: 'ffffffffffffffffffffffffffffffffffffffff' });
    plant(r, 'lane-a', 'pkg-i@src-i', v, { manifest: null });
    const o = stage(r);
    expect(has(o, say(`pkg-e@src-e@${v}`, 'staged$'))).toBe(true);
    expect(has(o, say(`pkg-h@src-h@${v}`, `not staged ${DASH} commit-mismatch \\(lane-a\\)`))).toBe(true);
    expect(fs.existsSync(path.join(r.store, 'pkg-h@src-h'))).toBe(false);
    // no commit recorded: nothing to compare, so it is staged
    expect(has(o, say(`pkg-i@src-i@${v}`, 'staged$'))).toBe(true);
  });

  it('install-path-mismatch: a record whose installPath is outside plugins/cache, or not <marketplace>/<plugin>/<version>, is refused', () => {
    const r = rig();
    const out = path.join(r.home, 'elsewhere', 'pkg-j', '1.0.0');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'a.txt'), 'x');
    plant(r, 'lane-a', 'pkg-j@src-j', '1.0.0', { noTree: true, installPath: out });
    // under the cache, but one level up: it names the plugin directory, not the version's
    const wrong = path.join(cfgOf(r, 'lane-a'), 'plugins', 'cache', 'src-k', 'pkg-k');
    fs.mkdirSync(path.join(wrong, '1.0.0'), { recursive: true });
    plant(r, 'lane-a', 'pkg-k@src-k', '1.0.0', { noTree: true, installPath: wrong });
    // a link out of the cache: resolved, it lies outside
    const link = path.join(cfgOf(r, 'lane-a'), 'plugins', 'cache', 'src-l', 'pkg-l');
    fs.mkdirSync(link, { recursive: true });
    fs.symlinkSync(out, path.join(link, '1.0.0'));
    plant(r, 'lane-a', 'pkg-l@src-l', '1.0.0', { noTree: true, installPath: path.join(link, '1.0.0') });
    const o = stage(r);
    for (const nv of ['pkg-j@src-j@1.0.0', 'pkg-k@src-k@1.0.0', 'pkg-l@src-l@1.0.0']) {
      expect(has(o, say(nv, `not staged ${DASH} install-path-mismatch \\(lane-a\\)`)), nv).toBe(true);
    }
    expect(fs.readdirSync(r.store).filter((n) => !n.startsWith('.'))).toEqual([]);
  });

  it('a lane with no installed_plugins.json adds nothing; one that cannot be parsed is reported and the other lane still stages', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    fs.writeFileSync(path.join(cfgOf(r, 'lane-b'), 'plugins', 'installed_plugins.json'), '{');
    const o = stage(r);
    expect(o.code).toBe(0);
    expect(has(o, /^install: kit store: lane-unreadable: lane-b\b/)).toBe(true);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$'))).toBe(true);
    // a lane with no file at all is silent
    fs.rmSync(path.join(cfgOf(r, 'lane-b'), 'plugins', 'installed_plugins.json'));
    expect(has(stage(r), /lane-unreadable/)).toBe(false);
  });
});

describe('idempotence and what a kept copy costs (condition A)', () => {
  it('a second run keeps every staged version, copies nothing, and reads as 0 staged (0 bytes)', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-a', 'pkg-m@src-m', '2.1.0');
    stage(r);
    const dirs = ['pkg-a@src-a/1.0.0', 'pkg-m@src-m/2.1.0'].map((d) => path.join(r.store, d));
    const inos = dirs.map((d) => fs.statSync(d).ino);
    const before = hashTree(r.store);
    const o = stage(r);
    expect(o.code).toBe(0);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$'))).toBe(true);
    expect(has(o, say('pkg-m@src-m@2.1.0', 'kept$'))).toBe(true);
    expect(o.lines.at(-1)).toMatch(/^install: kit store: 0 staged \(0 bytes\), 2 kept, 0 not staged at ~\/\.ccrc\/kit \(no home written\)$/);
    expect(dirs.map((d) => fs.statSync(d).ino)).toEqual(inos);
    expect(hashTree(r.store)).toEqual(before);
  });

  it.skipIf(canRead000)('a second run with every file of the staged copy unreadable and the digest tool counted is kept with no digest call: no kept staged copy was read', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    expect(stage(r).code).toBe(0);
    const counter = path.join(mkTmp('kit-count-'), 'calls');
    fs.writeFileSync(counter, '');
    const stub = stubDir('sha256sum', `echo call >> ${JSON.stringify(counter)}`);
    const files: string[] = [];
    const walk = (d: string): void => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
    walk(path.join(r.store, 'pkg-a@src-a', '1.0.0'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) fs.chmodSync(f, 0o000);
    try {
      const o = stage(r, '', stub);
      expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$')), o.out).toBe(true);
      expect(o.lines.at(-1)).toMatch(/0 staged \(0 bytes\), 1 kept, 0 not staged/);
      expect(o.err).toBe('');
      expect(fs.readFileSync(counter, 'utf8')).toBe('');
    } finally {
      for (const f of files) fs.chmodSync(f, 0o644);
    }
  });

  it.skipIf(canRead000)('a second run with every file of the lanes\' copy unreadable (sizes unchanged) is still kept: no lane copy was read', () => {
    const r = rig();
    const a = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    stage(r);
    const files: string[] = [];
    const walk = (d: string): void => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } };
    walk(a);
    for (const f of files) fs.chmodSync(f, 0o000);
    try {
      const o = stage(r);
      expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$')), o.out).toBe(true);
      expect(o.lines.at(-1)).toMatch(/0 staged \(0 bytes\), 1 kept, 0 not staged/);
    } finally {
      for (const f of files) fs.chmodSync(f, 0o644);
    }
  });

  it('a lane copy that gains a file is digested, store-differs, and the staged directory is left as it was', () => {
    const r = rig();
    const a = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    stage(r);
    const before = hashTree(r.store);
    const ino = fs.statSync(path.join(r.store, 'pkg-a@src-a', '1.0.0')).ino;
    fs.writeFileSync(path.join(a, 'extra.txt'), 'new\n');
    const o = stage(r);
    expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} store-differs \\(lane-a\\)`))).toBe(true);
    expect(o.lines.at(-1)).toMatch(/0 staged \(0 bytes\), 0 kept, 1 not staged/);
    expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'extra.txt'))).toBe(false);
    expect(fs.statSync(path.join(r.store, 'pkg-a@src-a', '1.0.0')).ino).toBe(ino);
    expect(hashTree(r.store)).toEqual(before);
  });

  it('a lane copy whose listing differs but whose bytes equal the staged digest is kept (the digest decides)', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    stage(r);
    const list = sidecar(r, 'pkg-a@src-a', '1.0.0', 'list');
    fs.writeFileSync(list, 'something else 1\n');
    const o = stage(r);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$'))).toBe(true);
  });

  it('a staged version whose digest file no longer matches the lanes\' copy is store-differs and the directory is unchanged', () => {
    const r = rig();
    const a = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    stage(r);
    fs.writeFileSync(sidecar(r, 'pkg-a@src-a', '1.0.0', 'sha256'), `${'0'.repeat(64)}\n`);
    // a changed size makes lane-a's listing differ, so its copy is digested against the (tampered) digest
    fs.writeFileSync(path.join(a, 'a.txt'), 'alpha, longer\n');
    const before = hashTree(path.join(r.store, 'pkg-a@src-a', '1.0.0'));
    const o = stage(r);
    expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} store-differs \\(lane-a\\)`))).toBe(true);
    expect(hashTree(path.join(r.store, 'pkg-a@src-a', '1.0.0'))).toEqual(before);
  });

  it('the stated limit: a same-size change to a kept copy is not seen (listing equal, so kept), and the staged bytes stay as they were', () => {
    const r = rig();
    const a = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    stage(r);
    fs.writeFileSync(path.join(a, 'a.txt'), 'ALPHA\n');
    const o = stage(r);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$'))).toBe(true);
    expect(fs.readFileSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'a.txt'), 'utf8')).toBe('alpha\n');
  });

  it('a run after lane-a moves pkg-a to 1.1.0 stages 1.1.0 beside 1.0.0 and leaves 1.0.0 untouched', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    stage(r);
    const old = path.join(r.store, 'pkg-a@src-a', '1.0.0');
    const oldIno = fs.statSync(old).ino;
    const oldTree = hashTree(old);
    r.recs['lane-a']['pkg-a@src-a'] = [];
    plant(r, 'lane-a', 'pkg-a@src-a', '1.1.0', { files: { ...BASE_FILES, 'a.txt': 'alpha 1.1\n' } });
    const o = stage(r);
    expect(has(o, say('pkg-a@src-a@1.1.0', 'staged$'))).toBe(true);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$'))).toBe(true);
    expect(fs.readFileSync(inStore(r, 'pkg-a@src-a', '1.1.0', 'a.txt'), 'utf8')).toBe('alpha 1.1\n');
    expect(fs.statSync(old).ino).toBe(oldIno);
    expect(hashTree(old)).toEqual(oldTree);
  });
});

describe('R7: no home is written', () => {
  it('no file under either lane\'s config directory changed', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-a', 'pkg-c@src-c', 'unknown', { manifest: null });
    plant(r, 'lane-b', 'pkg-d@src-d', '2.0.0', { manifest: '1.9.0' });
    const before = LANES.map((l) => hashTree(cfgOf(r, l)));
    stage(r);
    stage(r);
    expect(LANES.map((l) => hashTree(cfgOf(r, l)))).toEqual(before);
    expect(fs.readdirSync(r.home).filter((n) => n.startsWith('kit-store.'))).toEqual([]);
  });

  it('a link inside a copy is staged as a link and counted in the digest, so two lanes with different targets differ', () => {
    const r = rig();
    const a = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    const b = plant(r, 'lane-b', 'pkg-a@src-a', '1.0.0');
    fs.symlinkSync('a.txt', path.join(a, 'link'));
    fs.symlinkSync('a.txt', path.join(b, 'link'));
    const o = stage(r);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$'))).toBe(true);
    expect(fs.readlinkSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'link'))).toBe('a.txt');
    const r2 = rig();
    const a2 = plant(r2, 'lane-a', 'pkg-a@src-a', '1.0.0');
    const b2 = plant(r2, 'lane-b', 'pkg-a@src-a', '1.0.0');
    fs.symlinkSync('a.txt', path.join(a2, 'link'));
    fs.symlinkSync('hooks/hooks.json', path.join(b2, 'link'));
    expect(has(stage(r2), say('pkg-a@src-a@1.0.0', `not staged ${DASH} copies-differ`))).toBe(true);
  });
});

describe('_kit_store_create', () => {
  it('creates the store 0700 when absent, and sets 0700 on one that stands with mode 0755', () => {
    const r = rig();
    const o = bash(r, '_kit_store_create; echo "rc=$?"');
    expect(o.out).toContain('rc=0');
    expect(mode(r.store)).toBe(0o700);
    fs.chmodSync(r.store, 0o755);
    expect(bash(r, '_kit_store_create; echo "rc=$?"').out).toContain('rc=0');
    expect(mode(r.store)).toBe(0o700);
  });

  it('answers rc 1 and a reason line when the store cannot stand as a directory', () => {
    const r = rig();
    fs.writeFileSync(r.store, 'a file where the store belongs\n');
    const o = bash(r, '_kit_store_create; echo "rc=$?"');
    expect(o.out).toContain('rc=1');
    expect(o.lines.some((l) => /^install: kit store: WARN/.test(l))).toBe(true);
  });
});

describe('_inst_kit_store', () => {
  const step = (r: Rig, role: string, pre = '', pathFirst = ''): Out =>
    bash(r, [pre, fnText(CCRC_TEXT, '_inst_kit_store'), `INST_ROLE=${role}`, '_inst_kit_store; echo "rc=$? degraded=[${INST_DEGRADED[*]-}]"'].join('\n'), pathFirst);

  it('INST_ROLE=server stages nothing and creates nothing', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    const o = step(r, 'server');
    expect(o.out).toContain('rc=0 degraded=[]');
    expect(o.out).toContain('skipped');
    expect(fs.existsSync(r.store)).toBe(false);
  });

  it('a fleet-role box stages, and the run is not degraded', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    const o = step(r, 'fleet');
    expect(o.out).toContain('rc=0 degraded=[]');
    expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$'))).toBe(true);
    expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'a.txt'))).toBe(true);
  });

  it('a store that cannot be created warns and adds kit-store to INST_DEGRADED once; it never stops the install', () => {
    const r = rig();
    fs.writeFileSync(r.store, 'blocked\n');
    const o = step(r, 'fleet');
    expect(o.out).toContain('rc=0 degraded=[kit-store]');
  });

  describe('records that cannot be written (fix round 2, F8)', () => {
    const recordsLine = (o: Out): boolean => has(o, new RegExp(`^install: kit store: WARN ${DASH} records-unwritable: .*nothing staged$`));
    const noWorkLeft = (r: Rig): boolean => fs.readdirSync(r.store).every((n) => !n.startsWith('.work.'));

    it('a sort that fails is records-unwritable (rc 3 from the stage, kit-store degraded once), not a lane that could not be read', () => {
      const r = rig();
      plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
      const stub = stubDir('sort', 'exit 1');
      const direct = stage(r, 'echo "rc=$?"', stub);
      expect(recordsLine(direct), direct.out).toBe(true);
      expect(direct.out).toContain('rc=3');
      expect(has(direct, /lane-unreadable/)).toBe(false);
      expect(has(direct, /\bstaged \(/)).toBe(false);
      expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0'))).toBe(false);
      expect(noWorkLeft(r)).toBe(true);
      const o = step(r, 'fleet', '', stub);
      expect(o.out).toContain('rc=0 degraded=[kit-store]');
      expect(recordsLine(o), o.out).toBe(true);
    });

    it.skipIf(canRead000)('a records file that cannot be created (a work directory without write permission) is records-unwritable too', () => {
      const r = rig();
      plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
      const stub = stubDir('mkdir', 'if [ "$1" = -m ] && [ "$2" = 700 ]; then shift 2; exec "$REAL" -m 500 "$@"; fi');
      const direct = stage(r, 'echo "rc=$?"', stub);
      expect(recordsLine(direct), direct.out).toBe(true);
      expect(direct.out).toContain('rc=3');
      expect(has(direct, /lane-unreadable/)).toBe(false);
      expect(noWorkLeft(r)).toBe(true);
      const o = step(r, 'fleet', '', stub);
      expect(o.out).toContain('rc=0 degraded=[kit-store]');
    });
  });

  describe('a full or low disk stops staging (fix round 4, F1)', () => {
    const FILES = { 'a.txt': 'alpha\n', 'b.txt': 'beta\n', 'c.txt': 'gamma\n', 'hooks/hooks.json': '{"hooks":{}}\n' };
    /** A `cp` that counts its calls in a file and fails, as a full disk does, on its `failOn`th call (0: never). */
    function cpCounting(r: Rig, failOn: number): { stub: string; calls: () => number } {
      const count = path.join(r.home, 'cp-calls');
      fs.rmSync(count, { force: true });
      const stub = stubDir('cp', [
        `n=$(cat ${JSON.stringify(count)} 2>/dev/null || echo 0); n=$((n + 1)); echo "$n" > ${JSON.stringify(count)}`,
        `[ "$n" != ${failOn} ] || { echo 'cp: error writing: No space left on device' >&2; exit 1; }`,
      ].join('\n'));
      return { stub, calls: () => (fs.existsSync(count) ? Number(fs.readFileSync(count, 'utf8')) : 0) };
    }
    const noStageLeft = (r: Rig): boolean => fs.readdirSync(r.store).every((n) => n.startsWith('.') || fs.readdirSync(path.join(r.store, n)).every((e) => !e.startsWith('.stage.')));
    const plantTwo = (r: Rig): void => {
      plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: FILES });
      plant(r, 'lane-a', 'pkg-b@src-b', '1.0.0', { files: FILES });
    };

    it('a copy that fails stops that version and every later one: no more copies, no stage left, rc 4, and the install step is degraded once, never stopped', () => {
      const r = rig();
      // a version already in the store and a version still to stage: both come after the failure in name order
      plant(r, 'lane-a', 'pkg-c@src-c', '1.0.0', { files: FILES });
      expect(stage(r).code).toBe(0);
      plantTwo(r);
      const cp = cpCounting(r, 2);
      const o = stage(r, 'echo "rc=$?"', cp.stub);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} copy-failed$`)), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', `not staged ${DASH} disk-full$`)), o.out).toBe(true);
      expect(has(o, say('pkg-c@src-c@1.0.0', `not staged ${DASH} disk-full$`)), o.out).toBe(true);
      expect(has(o, /: (staged|kept)$/)).toBe(false);
      expect(cp.calls()).toBe(2);
      expect(o.lines.at(-2)).toMatch(/^install: kit store: 0 staged \(0 bytes\), 0 kept, 3 not staged at /);
      expect(o.out).toContain('rc=4');
      expect(noStageLeft(r)).toBe(true);
      expect(fs.existsSync(path.join(r.store, 'pkg-a@src-a', '1.0.0'))).toBe(false);
      expect(fs.existsSync(path.join(r.store, 'pkg-b@src-b'))).toBe(false);
      const viaStep = step(r, 'fleet', '', cpCounting(r, 2).stub);
      expect(viaStep.out).toContain('rc=0 degraded=[kit-store]');
      expect(has(viaStep, say('pkg-b@src-b@1.0.0', `not staged ${DASH} disk-full$`))).toBe(true);
    });

    it('a free figure below the floor stops staging before any copy: every version not staged, disk-low, rc 4', () => {
      const r = rig();
      plantTwo(r);
      const cp = cpCounting(r, 0);
      const o = stage(r, 'echo "rc=$?"', `${cp.stub}:${dfDir(dfAvail(1000))}`);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} disk-low$`)), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', `not staged ${DASH} disk-low$`)), o.out).toBe(true);
      expect(cp.calls()).toBe(0);
      expect(o.out).toContain('rc=4');
      expect(fs.readdirSync(r.store).filter((n) => !n.startsWith('.'))).toEqual([]);
    });

    it('the floor is the version\'s regular-file bytes in KiB, rounded up, plus the headroom: one KiB under it is disk-low, the figure itself stages', () => {
      const r0 = rig();
      plant(r0, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: FILES });
      expect(stage(r0).code).toBe(0);
      const bytes = fs.readFileSync(sidecar(r0, 'pkg-a@src-a', '1.0.0', 'list'), 'utf8').split('\n').filter(Boolean)
        .reduce((n, l) => n + Number(l.split(' ').pop()), 0);
      const headroom = Number(/^KIT_STORE_HEADROOM_KB=(\d+)/m.exec(fs.readFileSync(LIB, 'utf8'))?.[1]);
      expect(headroom).toBe(2097152);
      const need = Math.ceil(bytes / 1024) + headroom;
      const under = rig();
      plant(under, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: FILES });
      expect(has(stage(under, '', dfDir(dfAvail(need - 1))), say('pkg-a@src-a@1.0.0', `not staged ${DASH} disk-low$`))).toBe(true);
      const at = rig();
      plant(at, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: FILES });
      expect(has(stage(at, '', dfDir(dfAvail(need))), say('pkg-a@src-a@1.0.0', 'staged$'))).toBe(true);
    });

    it('a size read that fails is copy-unreadable for that version, with no copy and no stop (fix round 5, F1)', () => {
      const r = rig();
      plantTwo(r);
      const cp = cpCounting(r, 0);
      const find = stubDir('find', 'case "$*" in *"-printf %s"*) exit 1 ;; esac');
      const o = stage(r, 'echo "rc=$?"', `${cp.stub}:${find}`);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} copy-unreadable$`)), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', `not staged ${DASH} copy-unreadable$`)), o.out).toBe(true);
      expect(cp.calls()).toBe(0);
      expect(o.out).toContain('rc=0');
    });

    it('a regular file whose own name holds " -> " counts its bytes: free equal to the floor without it is disk-low (fix round 5, F1)', () => {
      const r0 = rig();
      plant(r0, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: FILES });
      expect(stage(r0).code).toBe(0);
      const bytes = fs.readFileSync(sidecar(r0, 'pkg-a@src-a', '1.0.0', 'list'), 'utf8').split('\n').filter(Boolean)
        .reduce((n, l) => n + Number(l.split(' ').pop()), 0);
      const without = Math.ceil(bytes / 1024) + 2097152;   // the floor of the version without the big file
      const r = rig();
      plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: { ...FILES, 'blob -> x': 'x'.repeat(3_000_000) } });
      const cp = cpCounting(r, 0);
      const o = stage(r, '', `${cp.stub}:${dfDir(dfAvail(without))}`);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} disk-low$`)), o.out).toBe(true);
      expect(cp.calls()).toBe(0);
    });

    it('a staging case with a regular file named `blob -> x` reports the summary\'s staged bytes, every regular file counted (wave 24 review, F1)', () => {
      const r = rig();
      const dir = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: { ...FILES, 'blob -> x': 'x'.repeat(3_000_000) } });
      const o = stage(r);
      expect(o.code, o.err).toBe(0);
      expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$')), o.out).toBe(true);
      expect(regularBytes(dir)).toBeGreaterThan(3_000_000);
      expect(o.lines.at(-1)).toBe(`install: kit store: 1 staged (${regularBytes(dir)} bytes), 0 kept, 0 not staged at ~/.ccrc/kit (no home written)`);
    });

    it('a placed version whose bytes cannot be read is staged, counts no bytes, and the summary says how many went unmeasured (wave 24 review, F1)', () => {
      const r = rig();
      plantTwo(r);
      // the floor reads each lane copy and passes; the read of the placed copy, under the store, fails
      const find = stubDir('find', 'case "$*" in *"-printf %s"*) case "$(pwd -P)" in */.ccrc/kit/*) exit 1 ;; esac ;; esac');
      const o = stage(r, 'echo "rc=$?"', find);
      expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$')), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', 'staged$')), o.out).toBe(true);
      expect(o.lines.at(-2)).toBe('install: kit store: 2 staged (0 bytes, 2 unmeasured), 0 kept, 0 not staged at ~/.ccrc/kit (no home written)');
      expect(o.out).toContain('rc=0');
    });

    it('the floor reads the free space of the store\'s own filesystem: a df that answers by its path argument stages (wave 24 review, F2)', () => {
      const r = rig();
      plantTwo(r);
      // ample for a path under the store, 1000 KiB for any other path or none (a bare `df` reads `$HOME`)
      const byPath = [
        '#!/bin/bash',
        'case "${@: -1}" in "$HOME"/.ccrc/kit|"$HOME"/.ccrc/kit/*) a=999999999 ;; *) a=1000 ;; esac',
        "printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfixture 1000000000 1 %s 1%% /\\n' \"$a\"",
        '',
      ].join('\n');
      const o = stage(r, 'echo "rc=$?"', dfDir(byPath));
      expect(has(o, say('pkg-a@src-a@1.0.0', 'staged$')), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', 'staged$')), o.out).toBe(true);
      expect(o.out).toContain('rc=0');
    });

    describe('the darwin arm, run here with a `stat` stand-in (wave 24 review, F3)', () => {
      it('entries, bytes and the summary\'s bytes agree with the linux arm for one tree holding a link and a file named like one', () => {
        const r = rig();
        const dir = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: { ...FILES, 'blob -> x': 'x'.repeat(2000), 'sub/deep.txt': 'deep\n' } });
        fs.symlinkSync('a.txt', path.join(dir, 'ln'));
        const body = [
          `d=${JSON.stringify(dir)}`,
          'l=$( (CCD_OS=linux; _kit_tree_entries "$d") | LC_ALL=C sort ); m=$( (CCD_OS=darwin; _kit_tree_entries "$d") | LC_ALL=C sort )',
          '[ -n "$l" ] && [ "$l" = "$m" ] && { echo entries-agree; echo "$l"; } || { echo entries-differ; echo "$l"; echo ---; echo "$m"; }',
          'echo "bytes-linux $( (CCD_OS=linux; _kit_tree_bytes "$d") )"; echo "bytes-darwin $( (CCD_OS=darwin; _kit_tree_bytes "$d") )"',
          'echo "list-linux $( (CCD_OS=linux; _kit_tree_listing "$d") | sha256sum )"; echo "list-darwin $( (CCD_OS=darwin; _kit_tree_listing "$d") | sha256sum )"',
        ].join('\n');
        const o = bash(r, body, bsdStatDir());
        expect(o.code, o.err).toBe(0);
        expect(o.lines.filter((l) => /^entries-/.test(l)), o.out).toEqual(['entries-agree']);
        expect(o.out).toContain('ln -> a.txt');
        expect(has(o, new RegExp(`^bytes-linux ${regularBytes(dir)}$`)), o.out).toBe(true);
        expect(has(o, new RegExp(`^bytes-darwin ${regularBytes(dir)}$`)), o.out).toBe(true);
        const sums = o.lines.filter((l) => /^list-/.test(l)).map((l) => l.replace(/^list-\w+ /, ''));
        expect(sums).toHaveLength(2);
        expect(sums[0]).toBe(sums[1]);
        // the whole stage under the darwin arm: the summary carries the same bytes the linux run reports
        const rd = rig();
        const dd = plant(rd, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: { ...FILES, 'blob -> x': 'x'.repeat(2000), 'sub/deep.txt': 'deep\n' } });
        fs.symlinkSync('a.txt', path.join(dd, 'ln'));
        const s = bash(rd, 'CCD_OS=darwin\n_kit_store_create && _kit_store_stage', bsdStatDir());
        expect(has(s, say('pkg-a@src-a@1.0.0', 'staged$')), s.out).toBe(true);
        expect(s.lines.at(-1)).toBe(`install: kit store: 1 staged (${regularBytes(dd)} bytes), 0 kept, 0 not staged at ~/.ccrc/kit (no home written)`);
      });

      it.each(['linux', 'darwin'])('a version of one 1024-byte file and a link stages when free space equals the floor and is disk-low one KiB under it; the link counts 0 bytes (%s)', (os) => {
        const mk = (): Rig => {
          const r = rig();
          const d = plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0', { files: { 'f.txt': 'x'.repeat(1024) }, manifest: 'absent' });
          fs.symlinkSync('f.txt', path.join(d, 'ln'));
          return r;
        };
        const need = 1 + 2097152;   // 1024 bytes of regular file is 1 KiB; a counted link (5 bytes) would round the figure up to 2
        const run = (avail: number): Out => bash(mk(), `CCD_OS=${os}\n_kit_store_create && _kit_store_stage`, `${bsdStatDir()}:${dfDir(dfAvail(avail))}`);
        const at = run(need);
        expect(has(at, say('pkg-a@src-a@1.0.0', 'staged$')), at.out).toBe(true);
        expect(at.lines.at(-1)).toBe('install: kit store: 1 staged (1024 bytes), 0 kept, 0 not staged at ~/.ccrc/kit (no home written)');
        const under = run(need - 1);
        expect(has(under, say('pkg-a@src-a@1.0.0', `not staged ${DASH} disk-low$`)), under.out).toBe(true);
      });
    });

    it.each([
      ['exits 1 with no output', '#!/bin/bash\nexit 1\n'],
      ['answers a header and a line whose available field is not digits', "#!/bin/bash\nprintf 'Filesystem 1K-blocks Used Available Capacity Mounted on\\nfixture 1 1 - 1%% /\\n'\n"],
      ['answers only a header', "#!/bin/bash\nprintf 'Filesystem 1K-blocks Used Available Capacity Mounted on\\n'\n"],
    ])('a df that %s is never room: every version not staged, disk-unmeasured, no copy, rc 4', (_label, script) => {
      const r = rig();
      plantTwo(r);
      const cp = cpCounting(r, 0);
      const o = stage(r, 'echo "rc=$?"', `${cp.stub}:${dfDir(script)}`);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} disk-unmeasured$`)), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', `not staged ${DASH} disk-unmeasured$`)), o.out).toBe(true);
      expect(cp.calls()).toBe(0);
      expect(o.out).toContain('rc=4');
    });

    it('`_set_df` with a path answers `<available bytes> <size bytes>` for the real df on the fixture store, and rc 1 for a path df cannot read', () => {
      const r = rig();
      const o = bash(r, 'mkdir -p "$HOME/.ccrc/kit"; _set_df "$HOME/.ccrc/kit"; echo " rc=$?"; _set_df "$HOME/no/such/dir"; echo "rc=$?"', '', {}, true);
      expect(o.lines).toEqual([expect.stringMatching(/^\d+ \d+ rc=0$/), 'rc=1']);
    });

    it('a df line whose device name holds a space is never room: disk-unmeasured, no copy (fix round 5, F2: the columns are anchored)', () => {
      const r = rig();
      plantTwo(r);
      const cp = cpCounting(r, 0);
      const script = "#!/bin/bash\nprintf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nmy dev 100000000 99000000 1000000 99%% /x\\n'\n";
      const o = stage(r, 'echo "rc=$?"', `${cp.stub}:${dfDir(script)}`);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} disk-unmeasured$`)), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', `not staged ${DASH} disk-unmeasured$`)), o.out).toBe(true);
      expect(cp.calls()).toBe(0);
      expect(o.out).toContain('rc=4');
    });

    it('a df that hangs past the 10 s bound is never room: disk-unmeasured, no copy (fix round 5, F2: the read has a deadline)', () => {
      const r = rig();
      plantTwo(r);
      const cp = cpCounting(r, 0);
      // it would answer plenty of room after its sleep, so a read with no deadline stages both versions; the sleep is far past
      // the 10 s bound and the elapsed check is loose, so the case tells a deadline from none without timing a loaded box tightly
      const script = "#!/bin/bash\nsleep 300 >/dev/null\nprintf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfixture 1000000000 1 999999999 1%% /\\n'\n";
      const t0 = Date.now();
      const o = stage(r, 'echo "rc=$?"', `${cp.stub}:${dfDir(script)}`);
      expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} disk-unmeasured$`)), o.out).toBe(true);
      expect(has(o, say('pkg-b@src-b@1.0.0', `not staged ${DASH} disk-unmeasured$`)), o.out).toBe(true);
      expect(cp.calls()).toBe(0);
      expect(o.out).toContain('rc=4');
      expect(Date.now() - t0).toBeLessThan(50_000);
    }, 90_000);
  });

  it('no usable roster warns, adds kit-store to INST_DEGRADED once, and stages nothing', () => {
    const r = rig();
    fs.rmSync(path.join(r.home, '.ccrc', 'accounts.sh'));
    const o = step(r, 'fleet');
    expect(o.out).toContain('rc=0 degraded=[kit-store]');
    expect(o.lines.some((l) => /WARN/.test(l))).toBe(true);
  });
});

describe('condition B: no backup row copies the store or ~/.ccrc whole', () => {
  /** The code of `_upd_backup_set` and `_upd_backup` (comments dropped) that names the store or `~/.ccrc` as a whole source. */
  function violations(text: string): string[] {
    return text.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '')).filter((l) => /\.ccrc\/kit\b|(\$HOME|\$\{HOME\}|~)\/\.ccrc\/?["'\s]|(\$HOME|\$\{HOME\}|~)\/\.ccrc\/?$/.test(l));
  }
  const body = (): string => `${fnText(CCRC_TEXT, '_upd_backup_set')}\n${fnText(CCRC_TEXT, '_upd_backup')}`;

  it('the real backup names neither the store nor ~/.ccrc whole as a copy source', () => {
    expect(violations(body())).toEqual([]);
  });

  it('goes red when a row is added that names the store, or ~/.ccrc whole', () => {
    expect(violations(`${body()}\n  _upd_backup_copy "$HOME/.ccrc/kit" kit-store`)).toHaveLength(1);
    expect(violations(`${body()}\n  _upd_backup_copy "$HOME/.ccrc" ccrc-home`)).toHaveLength(1);
    expect(violations(`${body()}\n  cp -a "$HOME/.ccrc"/ "$UPD_BACKUP_DIR/x"`)).toHaveLength(1);
  });
});

describe('doctor kit-store (Kit W24, Task 4)', () => {
  // the fixture df first on the PATH, so no case here depends on the test box's free space (fix round 5, F8)
  const DOCTOR_ENV = (r: Rig, avail = 999_999_999): NodeJS.ProcessEnv => ({ PATH: `${dfDir(dfAvail(avail))}:${process.env.PATH ?? ''}`, HOME: r.home, LC_ALL: 'C' });
  /** Source ccrc and the check table in the rig's HOME and run `body`, as `ccrc doctor` does (the library loads with ccrc). */
  function doctor(r: Rig, body: string, avail?: number): { lines: string[]; code: number } {
    const p = spawnSyncGroup('bash', ['-c', `set -uo pipefail\n. ${JSON.stringify(path.join(ROOT, 'ccd/ccrc'))}\n. ${JSON.stringify(path.join(ROOT, 'ccd/ccrc-doctor-checks'))}\n${body}`],
      { encoding: 'utf8', env: DOCTOR_ENV(r, avail), timeout: 120_000 });
    return { lines: (p.stdout ?? '').split('\n').filter((l) => l !== ''), code: p.status ?? -1 };
  }
  const check = (r: Rig): { lines: string[]; code: number } => doctor(r, '_check_kit-store');

  it('an absent store FAILs with the sentence and the remedy', () => {
    const r = rig();
    const c = check(r);
    expect(c.lines[0]).toBe('FAIL kit-store: the kit package store ~/.ccrc/kit is absent');
    expect(c.lines[1]).toMatch(/^ {2}remedy: run 'ccrc doctor --fix'/);
    expect(c.code).toBe(1);
  });

  it('--fix creates the store (0700) and stages what the lanes prove, and the re-measure passes', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    const c = doctor(r, '_check_kit-store >/dev/null; _fix_kit-store; _check_kit-store');
    expect(c.lines.some((l) => /^FIX kit-store: /.test(l)), c.lines.join('\n')).toBe(true);
    expect(c.lines.at(-1)).toBe('PASS kit-store: the kit package store ~/.ccrc/kit holds 1 package version(s)');
    expect(c.code).toBe(0);
    expect(mode(r.store)).toBe(0o700);
    expect(fs.existsSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'a.txt'))).toBe(true);
  });

  it('--fix on a low disk says staging stopped, not that it could not run (wave 24 review, F9)', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    const c = doctor(r, '_fix_kit-store', 1000);
    expect(c.lines, c.lines.join('\n')).toContain(`install: kit store: pkg-a@src-a@1.0.0 not staged ${DASH} disk-low`);
    expect(c.lines.at(-1)).toBe('FIX kit-store: made ~/.ccrc/kit (mode 0700); staging stopped, see its line above');
    expect(fs.existsSync(path.join(r.store, 'pkg-a@src-a', '1.0.0'))).toBe(false);
  });

  it('a store with no roster still passes after --fix (created, nothing staged), and says why on its own line', () => {
    const r = rig();
    fs.rmSync(path.join(r.home, '.ccrc', 'accounts.sh'));
    const c = doctor(r, '_fix_kit-store; _check_kit-store');
    expect(c.lines.some((l) => /WARN/.test(l))).toBe(true);
    expect(c.lines.at(-1)).toBe('PASS kit-store: the kit package store ~/.ccrc/kit holds 0 package version(s)');
  });

  it('a store of mode 0755 is a WARN naming the mode, with a remedy', () => {
    const r = rig();
    fs.mkdirSync(r.store, { recursive: true });
    fs.chmodSync(r.store, 0o755);
    const c = check(r);
    expect(c.lines[0]).toBe('WARN kit-store: the kit package store ~/.ccrc/kit has mode 755, not 700');
    expect(c.lines[1]).toMatch(/^ {2}remedy: chmod 700/);
    expect(c.code).toBe(2);
  });

  it('a 0700 store counts only version directories, never the sidecars or work areas', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    plant(r, 'lane-a', 'pkg-a@src-a', '1.1.0');
    expect(stage(r).code).toBe(0);
    fs.mkdirSync(path.join(r.store, '.work.1'));
    fs.mkdirSync(path.join(r.store, 'pkg-a@src-a', '.stage.1'));
    expect(check(r)).toEqual({ lines: ['PASS kit-store: the kit package store ~/.ccrc/kit holds 2 package version(s)'], code: 0 });
  });

  it('a server-role box is skipped, store or none', () => {
    const r = rig();
    fs.writeFileSync(path.join(r.home, '.ccrc', 'ccrc.env'), 'CCRC_ROLE=server\n');
    const c = check(r);
    expect(c.lines).toHaveLength(1);
    expect(c.lines[0]).toMatch(/^SKIP kit-store: /);
    expect(c.code).toBe(3);
  });

  it('the check table names kit-store, and both functions exist', () => {
    const r = rig();
    const c = doctor(r, 'printf "%s\\n" "${CCRC_DOCTOR_CHECKS[@]}" | grep -x kit-store; declare -F _check_kit-store _fix_kit-store');
    expect(c.lines).toEqual(['kit-store', '_check_kit-store', '_fix_kit-store']);
  });

  it('`ccrc doctor --fix` on a healthy fixture box with the store removed fixes it and passes', () => {
    const home = healthy('kit-store-doctor-');
    fs.rmSync(path.join(home, '.ccrc', 'kit'), { recursive: true });
    // the fixture's contained PATH holds only what a test links in: what create and the sweep run (the check itself needs none)
    for (const tool of ['mkdir', 'chmod', 'rm']) linkReal(home, tool);
    const before = runDoctor(home, ['doctor']);
    expect(before.stdout).toContain('FAIL kit-store: the kit package store ~/.ccrc/kit is absent');
    const fixed = runDoctor(home, ['doctor', '--fix']);
    expect(fixed.stdout).toMatch(/^FIX kit-store: /m);
    expect(fixed.stdout).toMatch(/^PASS kit-store: the kit package store ~\/\.ccrc\/kit holds 0 package version\(s\)$/m);
    // the measured FAIL stays on screen, then the cure's line, then the re-measure: the tally counts the last answer only
    const seen = fixed.stdout.split('\n').filter((l) => /^(FAIL|FIX|PASS) kit-store: /.test(l)).map((l) => l.split(':')[0]);
    expect(seen).toEqual(['FAIL kit-store', 'FIX kit-store', 'PASS kit-store']);
    expect(mode(path.join(home, '.ccrc', 'kit'))).toBe(0o700);
  }, 240_000);
});

describe('crafted install records (Task 3 review follow-up c)', () => {
  /** One crafted record beside a good one: its tree stands and holds files, so only the grammar and path rules can refuse it. */
  const CRAFTED: ReadonlyArray<readonly [string, string, string, string, string]> = [
    // [label, key, version, printed name@version, the refusal]
    ['a key of two dot-dot segments', '..@..', '1.0.0', '..@..@1.0.0', 'name-outside-grammar'],
    ['a leading-dash name', '-x@src-a', '1.0.0', '-x@src-a@1.0.0', 'name-outside-grammar'],
    ['a name with a space', 'pkg a@src-a', '1.0.0', 'pkg a@src-a@1.0.0', 'name-outside-grammar'],
    ['a name with a newline', 'pkg-a\n@src-a', '1.0.0', 'pkg-a?@src-a@1.0.0', 'name-outside-grammar'],
    ['a version with a newline', 'pkg-b@src-a', '1.0.0\n9', 'pkg-b@src-a@1.0.0?9', 'version-not-concrete'],
    ['a version with a dot-dot after a dash', 'pkg-b@src-a', '1.0-..', 'pkg-b@src-a@1.0-..', 'version-not-concrete'],
  ];

  it.each(CRAFTED)('%s is refused by name with its reason, and nothing is written outside the store', (_label, key, version, printed, reason) => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    // The record names the very path its key and version spell, so rule 2 alone would not refuse it where that path stands.
    const [plugin = '', market = ''] = key.split('@');
    const dir = path.join(cfgOf(r, 'lane-a'), 'plugins', 'cache', market, plugin, version);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'a.txt'), 'alpha\n');
    (r.recs['lane-a'][key] ??= []).push({ installPath: dir, version, scope: 'user' });
    flush(r, 'lane-a');
    const outside = (): string[] => hashTree(r.home).filter((e) => !e.split(' ')[1]?.startsWith(r.store));
    const before = outside();
    const o = stage(r);
    expect(o.code, o.err).toBe(0);
    const line = o.lines.find((l) => l.startsWith(`install: kit store: ${printed} `));
    expect(line, o.out).toBe(`install: kit store: ${printed} not staged ${DASH} ${reason} (lane-a)`);
    expect(outside()).toEqual(before);
    // only the good version is in the store; no work or stage entry is left
    expect(fs.readdirSync(r.store).sort()).toEqual(['pkg-a@src-a']);
    expect(fs.readdirSync(path.join(r.store, 'pkg-a@src-a')).sort()).toEqual(['.1.0.0.list', '.1.0.0.sha256', '1.0.0']);
  });
});

describe('the rename into place refuses an existing version (Task 3 review follow-up a)', () => {
  it('a version directory that appears between the check and the rename is never nested into or changed: store-differs', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    // The race: the destination appears (with a file of its own) just before the library's rename runs.
    const racer = [
      'mv() {',
      '  local last="${!#}"',
      '  case "$last" in */pkg-a@src-a/1.0.0) mkdir -p -- "$last"; printf "theirs\\n" > "$last/keep" ;; esac',
      '  command mv "$@"',
      '}',
    ].join('\n');
    const o = bash(r, `${racer}\n_kit_store_create && _kit_store_stage`);
    expect(o.code, o.err).toBe(0);
    expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} store-differs$`))).toBe(true);
    expect(fs.readdirSync(inStore(r, 'pkg-a@src-a', '1.0.0'))).toEqual(['keep']);
    expect(fs.readFileSync(inStore(r, 'pkg-a@src-a', '1.0.0', 'keep'), 'utf8')).toBe('theirs\n');
    expect(fs.readdirSync(path.join(r.store, 'pkg-a@src-a')).filter((e) => e.startsWith('.stage.') || e.includes('.tmp.'))).toEqual([]);
  });
});

describe('stale work areas of a killed run (Task 3 review follow-up b)', () => {
  const deadPid = (): number => {
    const p = spawnSyncGroup('true', [], { encoding: 'utf8' });
    return p.pid ?? 999_999;
  };

  it('removes .work.<pid>, .stage.<pid> and temp sidecars of a dead pid, and leaves a live pid, a non-pid suffix, a link target and entries outside the store', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    expect(stage(r).code).toBe(0);
    const nd = path.join(r.store, 'pkg-a@src-a');
    const dead = deadPid();
    const dead2 = deadPid();
    const live = process.pid;
    // dead leftovers, one with a mode-000 directory inside
    fs.mkdirSync(path.join(r.store, `.work.${dead}`), { recursive: true });
    fs.writeFileSync(path.join(r.store, `.work.${dead}`, 'records'), 'x\n');
    fs.mkdirSync(path.join(nd, `.stage.${dead}`, 'locked'), { recursive: true });
    fs.writeFileSync(path.join(nd, `.stage.${dead}`, 'locked', 'f'), 'x\n');
    fs.chmodSync(path.join(nd, `.stage.${dead}`, 'locked'), 0o000);
    fs.writeFileSync(path.join(nd, `.1.0.0.sha256.tmp.${dead}`), 'x\n');
    fs.writeFileSync(path.join(nd, `.1.0.0.list.tmp.${dead}`), 'x\n');
    // a link named like a dead stage: the link goes, its target stays
    const target = path.join(r.home, 'link-target');
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, 'keep'), 'k\n');
    fs.symlinkSync(target, path.join(nd, `.stage.${dead2}`));
    // survivors
    fs.mkdirSync(path.join(r.store, `.work.${live}`));
    fs.mkdirSync(path.join(nd, `.stage.${live}`));
    fs.mkdirSync(path.join(nd, '.stage.abc'));
    fs.mkdirSync(path.join(r.home, '.ccrc', 'other', `.stage.${dead}`), { recursive: true });
    const o = stage(r);
    expect(o.code, o.err).toBe(0);
    const left = fs.readdirSync(nd).sort();
    expect(left).toEqual(['.1.0.0.list', '.1.0.0.sha256', '.stage.abc', `.stage.${live}`, '1.0.0'].sort());
    expect(fs.readdirSync(r.store).filter((e) => e.startsWith('.work.')).sort()).toEqual([`.work.${live}`]);
    expect(fs.readFileSync(path.join(target, 'keep'), 'utf8')).toBe('k\n');
    expect(fs.existsSync(path.join(r.home, '.ccrc', 'other', `.stage.${dead}`))).toBe(true);
    expect(has(o, say('pkg-a@src-a@1.0.0', 'kept$'))).toBe(true);
  });
});

describe('a link in the store is never written or swept through (final review M1)', () => {
  const deadPid = (): number => spawnSyncGroup('true', [], { encoding: 'utf8' }).pid ?? 999_999;

  it('_kit_store_create answers rc 1 when ~/.ccrc/kit is a link, and the link target keeps its mode', () => {
    const r = rig();
    const target = path.join(r.home, 'elsewhere');
    fs.mkdirSync(target, { mode: 0o755 });
    fs.chmodSync(target, 0o755);
    fs.symlinkSync(target, r.store);
    const o = bash(r, '_kit_store_create; echo "rc=$?"');
    expect(o.out).toContain('rc=1');
    expect(o.lines.some((l) => /^install: kit store: WARN/.test(l))).toBe(true);
    expect(mode(target)).toBe(0o755);
  });

  it('a name directory that is a link is refused (stage-failed) and nothing lands in its target', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    expect(bash(r, '_kit_store_create').code).toBe(0);
    const target = path.join(r.home, 'elsewhere');
    fs.mkdirSync(target);
    fs.symlinkSync(target, path.join(r.store, 'pkg-a@src-a'));
    const o = bash(r, '_kit_store_stage');
    expect(o.code, o.err).toBe(0);
    expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} stage-failed$`))).toBe(true);
    expect(fs.readdirSync(target)).toEqual([]);
  });

  it('the sweep leaves a dead stage inside a name directory that is a link', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-b@src-a', '1.0.0');
    expect(bash(r, '_kit_store_create').code).toBe(0);
    const target = path.join(r.home, 'elsewhere');
    const dead = deadPid();
    fs.mkdirSync(path.join(target, `.stage.${dead}`), { recursive: true });
    fs.symlinkSync(target, path.join(r.store, 'pkg-a@src-a'));
    const o = bash(r, '_kit_store_stage');
    expect(o.code, o.err).toBe(0);
    expect(fs.existsSync(path.join(target, `.stage.${dead}`))).toBe(true);
    expect(has(o, say('pkg-b@src-a@1.0.0', 'staged$'))).toBe(true);
  });
});

describe('the sidecars are written only after the rename (final review M2)', () => {
  it('a rename lost to a concurrent run leaves the winner\'s digest and writes no listing', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    const racer = [
      'mv() {',
      '  local last="${!#}"',
      '  case "$last" in */pkg-a@src-a/1.0.0) mkdir -p -- "$last"; printf "theirs\\n" > "$last/keep"; printf "winner\\n" > "${last%/*}/.1.0.0.sha256" ;; esac',
      '  command mv "$@"',
      '}',
    ].join('\n');
    const o = bash(r, `${racer}\n_kit_store_create && _kit_store_stage`);
    expect(o.code, o.err).toBe(0);
    expect(has(o, say('pkg-a@src-a@1.0.0', `not staged ${DASH} store-differs$`))).toBe(true);
    expect(fs.readFileSync(sidecar(r, 'pkg-a@src-a', '1.0.0', 'sha256'), 'utf8')).toBe('winner\n');
    expect(fs.existsSync(sidecar(r, 'pkg-a@src-a', '1.0.0', 'list'))).toBe(false);
    expect(fs.readdirSync(path.join(r.store, 'pkg-a@src-a')).filter((e) => e.includes('.tmp.'))).toEqual([]);
  });

  it('a normal run still writes both sidecars, equal to the staged tree\'s digest and listing', () => {
    const r = rig();
    plant(r, 'lane-a', 'pkg-a@src-a', '1.0.0');
    expect(stage(r).code).toBe(0);
    expect(fs.readFileSync(sidecar(r, 'pkg-a@src-a', '1.0.0', 'sha256'), 'utf8').trim()).toBe(expectedDigest(inStore(r, 'pkg-a@src-a', '1.0.0')));
    expect(fs.readFileSync(sidecar(r, 'pkg-a@src-a', '1.0.0', 'list'), 'utf8')).toContain('a.txt 6');
  });
});
