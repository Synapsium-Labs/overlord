// The removal helper rescues a leaf's scratch repositories first (temp-root cleanup spec §4.1.1, D-9254). Before
// `_ws_leaf_remove` removes a temp root, each repository in it holding history on none of its own remotes is rescued
// into the project's attic through the G3 rescue (`_ws_nested_rescue`), at `refs/ccrc/attic/<id>/tmproot/<run>/<pathhex>/`.
// It runs only when the caller names the project (`_WS_LEAF_RESCUE`) and `$REG/nested-rescue-live` stands; otherwise
// the removal is today's. Unborn and clean, pushed repositories are skipped; a rescue that fails, or too many, keeps the
// leaf. The reclaim tail and the collector both name the project. FIXTURE HOME only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { inheritedEnv } from './gitEnvStrip.js';
import { CHILD_ID, CHILD_RUN, childReclaimVerb, evalOf, makeChild } from './childReclaimFixture.js';
import { COL_ID, COL_RUN, collectToken, collectVerb, docOf, inoAt, makeOrphan } from './wsCollectFixture.js';
import { eventsOf } from './lifecycleHelpers.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-leaf-rescue-'); });
afterEach(() => { h.cleanup(); });

const ID = 'demo-calm-cove';
const RUN = '41';
const hex = (s: string): string => Buffer.from(s).toString('hex');
const MARKER = (): string => path.join(h.home, '.cc-sessions', 'nested-rescue-live');
const arm = (): void => { fs.writeFileSync(MARKER(), ''); };
const rootOf = (): string => path.join(h.home, 'root');
const leafOf = (): string => path.join(rootOf(), ID);

/** A repository at `<leaf>/<rel>` with `commits` commits on no remote and one untracked file. */
const plant = (leaf: string, rel: string, commits = 2): { dir: string; tip: string } => {
  const dir = path.join(leaf, rel);
  fs.mkdirSync(dir, { recursive: true });
  h.git(dir, 'init', '-q', '-b', 'main');
  for (let i = 1; i <= commits; i++) {
    fs.writeFileSync(path.join(dir, `f${i}.txt`), `work ${i}\n`);
    h.git(dir, 'add', `f${i}.txt`);
    h.git(dir, 'commit', '-q', '-m', `work ${i}`);
  }
  fs.writeFileSync(path.join(dir, 'untracked.txt'), 'not committed\n');
  return { dir, tip: commits > 0 ? h.git(dir, 'rev-parse', 'HEAD') : '' };
};
const remove = (main: string | null, pre = ''): { rc: string; why: string; word: string } => {
  const env = main === null ? '' : `_WS_LEAF_RESCUE='${main} ${ID} ${RUN}'`;
  const [rc = '', why = '', word = ''] = h.sh(`${pre} ${env} _ws_leaf_remove "${rootOf()}" "${ID}"; rc=$?;`
    + ' printf \'%s\\x1f%s\\x1f%s\' "$rc" "$_WS_LEAF_WHY" "${_WS_LEAF_WORD-}"').split('\x1f');
  return { rc, why, word };
};
/** The raw attic (`$REG/tmproot-attic`), and the archives of `<leaf>/<rel>` for this id and run. */
const atticRoot = (): string => path.join(h.home, '.cc-sessions', 'tmproot-attic');
const archives = (rel: string): string[] => {
  const d = path.join(atticRoot(), ID, RUN);
  return fs.existsSync(d) ? fs.readdirSync(d).filter((n) => n.startsWith(`${hex(rel)}.`) && n.endsWith('.tar.gz')).map((n) => path.join(d, n)) : [];
};
/** The HEAD commit an archive's git directory names, read back from a fresh extraction. */
const headOf = (tgz: string): string => {
  const x = fs.mkdtempSync(path.join(h.home, 'x-'));
  execFileSync('tar', ['-xzf', tgz, '-C', x]);
  return h.git(x, '--git-dir', path.join(x, '.git'), 'rev-parse', 'HEAD');
};
/** A shallow clone at `<leaf>/shallow` with one commit of its own: a shape the fetch cannot carry. */
const shallow = (): string => {
  const up = path.join(h.home, 'up2');
  plant(path.dirname(up), path.basename(up), 2);
  fs.mkdirSync(leafOf(), { recursive: true });
  const sh = path.join(leafOf(), 'shallow');
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${up}`, sh], { env: { ...inheritedEnv(), HOME: h.home } });
  fs.writeFileSync(path.join(sh, 'local.txt'), 'local\n');
  h.git(sh, 'add', 'local.txt');
  h.git(sh, 'commit', '-q', '-m', 'local');
  return sh;
};
/** A deliberately BROKEN fixture: a repository at `<leaf>/<rel>` whose first commit's tree object is gone, as a test
 *  that corrupts a store leaves it; its HEAD still resolves, but no fetch can read it. */
const plantBroken = (leaf: string, rel: string): { dir: string; tip: string } => {
  const r = plant(leaf, rel, 2);
  const tree = h.git(r.dir, 'rev-parse', 'HEAD~1^{tree}');
  fs.rmSync(path.join(r.dir, '.git', 'objects', tree.slice(0, 2), tree.slice(2)));
  return r;
};
const broken = (rel: string): { dir: string; tip: string } => plantBroken(leafOf(), rel);
const attic = (main: string, id = ID): string[] =>
  h.git(main, 'for-each-ref', '--format=%(refname)', `refs/ccrc/attic/${id}/`).split('\n').filter(Boolean);

describe('_ws_leaf_remove rescues before it removes', () => {
  it('a clone with history on no remote: its commits and its WIP land under the attic, then the leaf goes', () => {
    const main = h.makeRepo('demo');
    const r = plant(leafOf(), 'scratch/r');
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf()), 'the leaf').toBe(false);
    const base = `refs/ccrc/attic/${ID}/tmproot/${RUN}/${hex('scratch/r')}`;
    expect(h.git(main, 'rev-parse', `${base}/refs/heads/main`), 'the branch tip').toBe(r.tip);
    expect(h.git(main, 'rev-parse', `${base}/head`)).toBe(r.tip);
    const wip = h.git(main, 'rev-parse', `${base}/wip`);
    expect(h.git(main, 'ls-tree', '-r', '--name-only', wip).split('\n'), 'the untracked file is in the WIP').toContain('untracked.txt');
  }, 90_000);

  it('two repositories with one base name land apart: the attic path is the path in the leaf', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'a/pkg', 1);
    plant(leafOf(), 'b/pkg', 1);
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    const heads = attic(main).filter((r) => r.endsWith('/head'));
    expect(heads.sort()).toEqual([
      `refs/ccrc/attic/${ID}/tmproot/${RUN}/${hex('a/pkg')}/head`,
      `refs/ccrc/attic/${ID}/tmproot/${RUN}/${hex('b/pkg')}/head`,
    ]);
  }, 90_000);

  it('an UNBORN repository holds no history: nothing is rescued, and the leaf goes', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'fixture', 0);
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf())).toBe(false);
    expect(attic(main)).toEqual([]);
  }, 60_000);

  it('a clean clone whose every commit is on its remote: nothing is rescued, and the leaf goes', () => {
    const main = h.makeRepo('demo');
    h.makeRepo('up');
    fs.mkdirSync(leafOf(), { recursive: true });
    execFileSync('git', ['clone', '-q', path.join(h.home, 'origins', 'up.git'), path.join(leafOf(), 'clone')],
      { env: { ...inheritedEnv(), HOME: h.home } });
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf())).toBe(false);
    expect(attic(main)).toEqual([]);
  }, 60_000);

  it('CONTROL — without the marker, or with no project named, the removal is today’s: no ref, the leaf goes', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'scratch/r');
    expect(remove(main).rc).toBe('0');
    expect(attic(main)).toEqual([]);
    plant(leafOf(), 'scratch/r');
    arm();
    expect(remove(null).rc).toBe('0');
    expect(attic(main)).toEqual([]);
    expect(fs.existsSync(leafOf())).toBe(false);
  }, 90_000);

  it('a rescue that cannot be done (a shallow clone with a local commit) is ARCHIVED raw, then the leaf goes', () => {
    const main = h.makeRepo('demo');
    const sh = shallow();
    const local = h.git(sh, 'rev-parse', 'HEAD');
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf()), 'the leaf').toBe(false);
    expect(attic(main), 'no ref landed: the fetch could not carry it').toEqual([]);
    const [tgz] = archives('shallow');
    expect(tgz, 'one archive').toBeDefined();
    expect(headOf(tgz!), 'the archive holds the local commit').toBe(local);
  }, 90_000);

  it('a BROKEN fixture repository (an object gone, so no fetch reads it) is archived raw, 0600 in 0700, and the leaf goes', () => {
    const main = h.makeRepo('demo');
    const r = broken('fixture-zeros-1234/git');
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf()), 'the leaf').toBe(false);
    const [tgz] = archives('fixture-zeros-1234/git');
    expect(tgz, 'one archive').toBeDefined();
    expect(fs.statSync(tgz!).mode & 0o777, 'the archive').toBe(0o600);
    for (const d of [atticRoot(), path.join(atticRoot(), ID), path.dirname(tgz!)]) expect(fs.statSync(d).mode & 0o777, d).toBe(0o700);
    expect(headOf(tgz!)).toBe(r.tip);
  }, 90_000);

  it('a git directory over the raw cap KEEPS the leaf `rescue-kept`, its size named, and nothing is archived', () => {
    const main = h.makeRepo('demo');
    const r = broken('fixture');
    arm();
    const a = remove(main, 'WS_LEAF_RAW_MAX_KB=1;');
    expect(a.rc, a.why).toBe('1');
    expect(a.word).toBe('rescue-kept');
    expect(a.why).toMatch(/^a git directory of \d+ MiB, over the 0 MiB a raw archive keeps, stands at /);
    expect(a.why).toContain(fs.realpathSync(r.dir));
    expect(fs.existsSync(path.join(r.dir, 'f1.txt')), 'the leaf and its repository stand').toBe(true);
    expect(archives('fixture')).toEqual([]);
  }, 90_000);

  it.each([
    ['its size cannot be measured', 'du() { return 1; };', /could not be measured/],
    ['the attic is a link', '', /not this uid's own directory/],
    ['tar fails', 'tar() { return 2; };', /could not be archived/],
    ['the archive does not read back', 'tar() { [[ $1 == -tzf ]] && return 2; command tar "$@"; };', /could not be archived/],
  ])('FAIL-CLOSED — %s: the leaf is KEPT `rescue-kept`, and no archive stands', (_n, pre, why) => {
    const main = h.makeRepo('demo');
    const r = broken('fixture');
    arm();
    if (pre === '') { fs.mkdirSync(path.join(h.home, 'elsewhere')); fs.symlinkSync(path.join(h.home, 'elsewhere'), atticRoot()); }
    const a = remove(main, pre);
    expect(a.rc, a.why).toBe('1');
    expect(a.word).toBe('rescue-kept');
    expect(a.why).toMatch(why);
    expect(fs.existsSync(path.join(r.dir, 'f1.txt')), 'the repository stands').toBe(true);
    if (pre === '') expect(fs.readdirSync(path.join(h.home, 'elsewhere')), 'nothing written through the link').toEqual([]);
    expect(archives('fixture')).toEqual([]);
  }, 90_000);

  it('a removal that succeeds, or refuses for another reason, sets no rescue word', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'scratch/r', 1);
    arm();
    expect(remove(main).word).toBe('');
  }, 60_000);

  it('RETENTION — an archive older than 30 days goes with the next archive’s write; a younger one stays', () => {
    const main = h.makeRepo('demo');
    const old = path.join(atticRoot(), 'other-id', '7', 'abcd.1.1.tar.gz');
    const young = path.join(atticRoot(), 'other-id', '8', 'abcd.2.2.tar.gz');
    const half = path.join(atticRoot(), 'other-id', '8', '.abcd.3.tmp');
    for (const f of [old, young, half]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); }
    const t = Date.now() / 1000;
    for (const f of [old, half]) fs.utimesSync(f, t - 32 * 86_400, t - 32 * 86_400);
    fs.utimesSync(young, t - 20 * 86_400, t - 20 * 86_400);
    broken('fixture');
    arm();
    expect(remove(main).rc).toBe('0');
    expect(fs.existsSync(old), 'the old archive').toBe(false);
    expect(fs.existsSync(path.dirname(old)), 'the directory it left empty').toBe(false);
    expect(fs.existsSync(young), 'the young archive').toBe(true);
    expect(fs.existsSync(half), 'an old half-written archive').toBe(false);
    expect(archives('fixture').length).toBe(1);
  }, 90_000);

  it('more repositories to rescue than WS_LEAF_RESCUE_MAX keeps the leaf, unmeasured: rc 2', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'one', 1);
    plant(leafOf(), 'two', 1);
    arm();
    const a = remove(main, 'WS_LEAF_RESCUE_MAX=1;');
    expect(a.rc, a.why).toBe('2');
    expect(a.why).toContain('more than 1 repositor');
    expect(fs.existsSync(path.join(leafOf(), 'two')), 'nothing was removed').toBe(true);
  }, 90_000);
});

describe.skipIf(process.platform === 'darwin')('the reclaim tail names the project (off Darwin, where the tail removes the root)', () => {
  it('a reclaimed child’s temp root: its scratch clone lands under the attic, and the root is gone', () => {
    const c = makeChild(h);
    const root = path.join(h.home, '.cc-tmp', CHILD_ID);
    const r = plant(root, 'scratch/r');
    arm();
    const a = evalOf(h);
    expect(a.verdict, a.detail).toBe('reclaimable');
    const v = childReclaimVerb(h, a.token);
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(fs.existsSync(root), 'the temp root').toBe(false);
    expect(h.git(c.main, 'rev-parse', `refs/ccrc/attic/${CHILD_ID}/tmproot/${CHILD_RUN}/${hex('scratch/r')}/head`)).toBe(r.tip);
  }, 120_000);
});

describe.skipIf(process.platform !== 'linux')('the collector names the project from the tombstone', () => {
  const tomb = (project: string, childOf: number): void => {
    const d = path.join(h.home, '.cc-sessions', '.reaped');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, `${COL_ID}.json`), JSON.stringify({ id: COL_ID, project, childOf }));
  };
  it('a tombstone naming the witness’s run: the leaf’s clone lands under the attic before the leaf goes', () => {
    const main = h.makeRepo('demo');
    const o = makeOrphan(h);
    const r = plant(o.leaf, 'scratch/r');
    tomb('demo', COL_RUN);
    arm();
    const v = collectVerb(h, collectToken(h));
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(fs.existsSync(o.leaf)).toBe(false);
    expect(h.git(main, 'rev-parse', `refs/ccrc/attic/${COL_ID}/tmproot/${COL_RUN}/${hex('scratch/r')}/head`)).toBe(r.tip);
  }, 120_000);

  it('a BROKEN fixture repository: archived raw, and the collection completes', () => {
    h.makeRepo('demo');
    const o = makeOrphan(h);
    const r = plantBroken(o.leaf, 'fixture-hostile-1/git');
    tomb('demo', COL_RUN);
    arm();
    const v = collectVerb(h, collectToken(h));
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(docOf(v.stdout)['refused'], v.stdout).toBeUndefined();
    expect(fs.existsSync(o.leaf)).toBe(false);
    const d = path.join(h.home, '.cc-sessions', 'tmproot-attic', COL_ID, String(COL_RUN));
    const tgz = fs.readdirSync(d).filter((n) => n.startsWith(`${hex('fixture-hostile-1/git')}.`));
    expect(tgz.length, 'one archive').toBe(1);
    expect(r.tip).toMatch(/^[0-9a-f]{40}$/);
  }, 120_000);

  it('one over the raw cap: the root goes back, refused `rescue-kept` (never containment-unproven), journaled so', () => {
    h.makeRepo('demo');
    const o = makeOrphan(h);
    const r = plantBroken(o.leaf, 'fixture');
    tomb('demo', COL_RUN);
    arm();
    const v = collectVerb(h, collectToken(h), { pre: 'WS_LEAF_RAW_MAX_KB=1;' });
    expect(v.code, v.stdout + v.stderr).toBe(0);
    const doc = docOf(v.stdout);
    expect(doc['refused'], v.stdout).toBe('rescue-kept');
    expect(String(doc['detail'])).toMatch(/was moved back to .* removed: a git directory of \d+ MiB, over the 0 MiB/);
    expect(inoAt(o.leaf), 'the leaf is back where it was').toBe(o.ino);
    expect(fs.existsSync(path.join(r.dir, 'f1.txt'))).toBe(true);
    const refused = eventsOf(h.home, 'collect').filter((e) => e['outcome'] === 'refused');
    expect(refused.map((e) => [e['refusal'], typeof e['tx']])).toEqual([['rescue-kept', 'string']]);
  }, 120_000);

  it('a tombstone of ANOTHER run names no project: the removal is today’s, no ref', () => {
    const main = h.makeRepo('demo');
    const o = makeOrphan(h);
    plant(o.leaf, 'scratch/r');
    tomb('demo', COL_RUN + 1);
    arm();
    const v = collectVerb(h, collectToken(h));
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(attic(main, COL_ID)).toEqual([]);
  }, 120_000);
});
