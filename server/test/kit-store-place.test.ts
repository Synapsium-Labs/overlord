// Kit W25, Task 6: `_kit_store_place <src dir> <name> <version>` (ccd/lib/ccrc-kit-store.sh), the store library's placing of ONE checked
// package for `ccrc testbox-admin kit-pull`. It prints `staged`, `kept` or `not staged — <word>`; rc 0 for staged or kept, 1 for a
// refusal and 4 for a stop. It writes nothing itself (`_kit_store_put` is the one writer) and a version already present is compared
// by its size listing and then its digest, never rewritten. Everything runs in a FIXTURE HOME, never the live one.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

removeTmpFixturesEachTest();

const ROOT = path.resolve(__dirname, '../..');
const LIB = path.join(ROOT, 'ccd/lib/ccrc-kit-store.sh');
const CCRC_TEXT = fs.readFileSync(path.join(ROOT, 'ccd/ccrc'), 'utf8');
const DASH = '\u2014';

/** A top-level shell function's text, `name() {` to the closing `}` at column 0. */
function fnText(src: string, name: string): string {
  const open = src.indexOf(`\n${name}() {`);
  if (open < 0) throw new Error(`${name} is not in the file`);
  const close = src.indexOf('\n}\n', open);
  if (close < 0) throw new Error(`${name} has no closing brace`);
  return src.slice(open + 1, close + 3);
}

interface Rig { home: string; store: string }
function rig(): Rig {
  const home = mkTmp('kit-place-');
  fs.mkdirSync(path.join(home, '.ccrc', 'kit'), { recursive: true, mode: 0o700 });
  return { home, store: path.join(home, '.ccrc', 'kit') };
}

/** A tree of files under a fresh directory (never in the store). */
function tree(r: Rig, files: { [rel: string]: string }, links: { [rel: string]: string } = {}): string {
  const dir = mkTmp('kit-place-src-');
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  for (const [rel, target] of Object.entries(links)) fs.symlinkSync(target, path.join(dir, rel));
  void r;
  return dir;
}

const dfAvail = (avail: number): string => `#!/bin/bash\nprintf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfixture 1000000000 1 ${avail} 1%% /\\n'\n`;
function stubDir(files: { [name: string]: string }): string {
  const dir = mkTmp('kit-place-stub-');
  for (const [n, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), body, { mode: 0o755 });
  return dir;
}

interface Out { code: number | null; out: string; err: string }
/** Runs `body` with the library and ccrc's platform helpers loaded; a `df` of ample space is first on the PATH unless told otherwise. */
function bash(r: Rig, body: string, first: string[] = []): Out {
  const dirs = first.length > 0 ? first : [stubDir({ df: dfAvail(999_999_999) })];
  const script = [
    fnText(CCRC_TEXT, '_plat_sha256'), fnText(CCRC_TEXT, '_plat_mv_notdir'), fnText(CCRC_TEXT, '_plat_timeout'), fnText(CCRC_TEXT, '_set_df'),
    'CCD_OS=linux', `. ${JSON.stringify(LIB)}`, body,
  ].join('\n');
  const p = spawnSyncGroup('bash', ['-c', script], {
    encoding: 'utf8', env: { PATH: `${dirs.join(':')}:${process.env.PATH ?? ''}`, HOME: r.home, TMPDIR: r.home }, timeout: 120_000,
  });
  return { code: p.status, out: p.stdout, err: p.stderr };
}
/** `_kit_store_place`'s own words and rc. */
const place = (r: Rig, src: string, name: string, version: string, first: string[] = []): { rc: number | null; said: string; err: string } => {
  const o = bash(r, `_kit_store_place ${JSON.stringify(src)} ${JSON.stringify(name)} ${JSON.stringify(version)}; echo "rc=$?"`, first);
  const m = /^([\s\S]*?)\nrc=(\d+)\n$/.exec(o.out);
  return { rc: m === null ? null : Number(m[2]), said: m === null ? o.out : m[1]!, err: o.err };
};

/** Every file, directory and link under `dir` with each file's content hash: for "nothing changed" comparisons. */
function hashTree(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { out.push(`d ${p}`); walk(p); }
      else if (e.isSymbolicLink()) out.push(`l ${p} ${fs.readlinkSync(p)}`);
      else out.push(`f ${p} ${createHash('sha256').update(fs.readFileSync(p)).digest('hex')}`);
    }
  };
  walk(dir);
  return out;
}

const NAME = 'pkg-a@market-a';
const V = 'abcdef012345';
const FILES = { 'a.txt': 'alpha\n', 'skills/x/SKILL.md': '---\nname: x\n---\n', '.claude-plugin/plugin.json': '{"name":"pkg-a"}\n' };

describe('_kit_store_place', () => {
  it('stages a package at name/version with both sidecars, prints only `staged`, and the digest recorded is the tree\'s', () => {
    const r = rig();
    const src = tree(r, FILES, { 'link-a': 'a.txt' });
    const p = place(r, src, NAME, V);
    expect(p).toEqual({ rc: 0, said: 'staged', err: '' });
    expect(fs.readFileSync(path.join(r.store, NAME, V, 'a.txt'), 'utf8')).toBe('alpha\n');
    expect(fs.readlinkSync(path.join(r.store, NAME, V, 'link-a'))).toBe('a.txt');
    const digest = bash(r, `_kit_tree_digest ${JSON.stringify(src)}`).out.trim();
    expect(fs.readFileSync(path.join(r.store, NAME, `.${V}.sha256`), 'utf8')).toBe(`${digest}\n`);
    const list = bash(r, `_kit_tree_listing ${JSON.stringify(path.join(r.store, NAME, V))}`).out;
    expect(fs.readFileSync(path.join(r.store, NAME, `.${V}.list`), 'utf8')).toBe(list);
    // `_kit_store_place` writes through `_kit_store_put` only: no stage or work area is left behind
    expect(fs.readdirSync(path.join(r.store, NAME)).sort()).toEqual([V, `.${V}.list`, `.${V}.sha256`].sort());
  });

  it('a second place of the same tree is `kept`, and the store is byte for byte as it was', () => {
    const r = rig();
    const src = tree(r, FILES);
    expect(place(r, src, NAME, V).said).toBe('staged');
    const before = hashTree(r.store);
    expect(place(r, src, NAME, V)).toEqual({ rc: 0, said: 'kept', err: '' });
    expect(hashTree(r.store)).toEqual(before);
  });

  it('a version present with other files is `not staged — store-differs` (rc 1) and is never rewritten', () => {
    const r = rig();
    expect(place(r, tree(r, FILES), NAME, V).said).toBe('staged');
    const before = hashTree(r.store);
    const other = place(r, tree(r, { ...FILES, 'b.txt': 'beta\n' }), NAME, V);
    expect(other).toEqual({ rc: 1, said: `not staged ${DASH} store-differs`, err: '' });
    expect(hashTree(r.store)).toEqual(before);
  });

  it('the same listing with other bytes of the same size is store-differs too: the digest is compared after the listing', () => {
    const r = rig();
    expect(place(r, tree(r, FILES), NAME, V).said).toBe('staged');
    const before = hashTree(r.store);
    const same = place(r, tree(r, { ...FILES, 'a.txt': 'ALPHA\n' }), NAME, V);
    expect(same.said).toBe(`not staged ${DASH} store-differs`);
    expect(same.rc).toBe(1);
    expect(hashTree(r.store)).toEqual(before);
  });

  it('M2: a present version whose source cannot be listed or digested is `copy-unreadable` (unmeasured), never store-differs', () => {
    const r = rig();
    const src = tree(r, FILES);
    expect(place(r, src, NAME, V).said).toBe('staged');
    const before = hashTree(r.store);
    const broken = place(r, src, NAME, V, [stubDir({ df: dfAvail(999_999_999), find: '#!/bin/bash\nexit 1\n' })]);
    expect(broken).toEqual({ rc: 1, said: `not staged ${DASH} copy-unreadable`, err: '' });
    expect(hashTree(r.store)).toEqual(before);
    // the same version, read again with a working source, is still kept
    expect(place(r, src, NAME, V).said).toBe('kept');
  });

  it('a version whose sidecars are missing reads store-differs, never `kept`', () => {
    const r = rig();
    expect(place(r, tree(r, FILES), NAME, V).said).toBe('staged');
    fs.rmSync(path.join(r.store, NAME, `.${V}.sha256`));
    expect(place(r, tree(r, FILES), NAME, V)).toMatchObject({ rc: 1, said: `not staged ${DASH} store-differs` });
  });

  it.each([
    ['a name that starts with a dash', '-pkg', V, 'name-outside-grammar'],
    ['a name that starts with a dot', '.pkg', V, 'name-outside-grammar'],
    ['a version that is not concrete', NAME, 'latest', 'version-not-concrete'],
    ['a version with a dot-dot', NAME, '1.0-..', 'version-not-concrete'],
  ])('%s is refused (rc 1) and nothing is written', (_n, name, version, word) => {
    const r = rig();
    expect(place(r, tree(r, FILES), name, version)).toEqual({ rc: 1, said: `not staged ${DASH} ${word}`, err: '' });
    expect(fs.readdirSync(r.store)).toEqual([]);
  });

  it('a store that is missing, or is a link, is `store-missing` (rc 1)', () => {
    const r = rig();
    fs.rmSync(r.store, { recursive: true });
    expect(place(r, tree(r, FILES), NAME, V)).toMatchObject({ rc: 1, said: `not staged ${DASH} store-missing` });
    fs.symlinkSync(mkTmp('kit-place-elsewhere-'), r.store);
    expect(place(r, tree(r, FILES), NAME, V)).toMatchObject({ rc: 1, said: `not staged ${DASH} store-missing` });
  });

  it('the floor: too little free space is `disk-low` and an unreadable `df` is `disk-unmeasured`, both a stop (rc 4) with nothing written', () => {
    const r = rig();
    const src = tree(r, FILES);
    expect(place(r, src, NAME, V, [stubDir({ df: dfAvail(1000) })])).toEqual({ rc: 4, said: `not staged ${DASH} disk-low`, err: '' });
    expect(place(r, src, NAME, V, [stubDir({ df: '#!/bin/bash\nexit 1\n' })])).toEqual({ rc: 4, said: `not staged ${DASH} disk-unmeasured`, err: '' });
    expect(fs.readdirSync(r.store)).toEqual([]);
  });

  it('a failed copy is a stop (rc 4), reported as `copy-failed`, and leaves no stage directory', () => {
    const r = rig();
    const p = place(r, tree(r, FILES), NAME, V, [stubDir({ df: dfAvail(999_999_999), cp: '#!/bin/bash\nexit 1\n' })]);
    expect(p).toEqual({ rc: 4, said: `not staged ${DASH} copy-failed`, err: '' });
    expect(fs.readdirSync(path.join(r.store, NAME))).toEqual([]);
  });

  it('prints nothing but its own word: staging\'s `install: kit store:` lines stay with staging', () => {
    const r = rig();
    const o = bash(r, `set -u; _kit_store_place ${JSON.stringify(tree(r, FILES))} ${NAME} ${V}`);
    expect(o.out).toBe('staged\n');
    // and `_kit_store_say` outside it still prints as before
    expect(bash(r, '_kit_store_say pkg@1 kept').out).toBe('install: kit store: pkg@1 kept\n');
  });
});
