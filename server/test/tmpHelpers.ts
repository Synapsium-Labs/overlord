// Every fixture directory this suite makes, removed when the file that made it
// finishes.
//
// `mkdtempSync(path.join(tmpdir(), 'ccrc-'))` with no matching `rmSync` was the
// shape in 17 of the 23 files this replaces the call in: one full run leaked
// 140 directories, measured, and a mutation sweep runs the suite 50-120 times.
// /tmp held 7,830 of them when this landed, five weeks after the 47k/1.4 GiB
// failure CONSTRAINTS already paid for, on the box whose OOM/disk incident
// history is the reason this project exists.
//
// The sentence that used to end this paragraph — "`trap 'rm -rf "$TMPHOME"'
// EXIT` is the same rule on the ccd side of the harness" — was FALSE and is
// removed (critic2, gates Cannot-verify 3; declined twice as out-of-lane, made
// zero times). `TMPHOME` appears nowhere in this repository except that
// sentence: `grep -rn TMPHOME infra/` returns exactly one hit, the comment
// itself, and `ccd` arms no such trap. Whether it was ever true is unknown; it
// was cited by a review as corroboration for this file's discipline, which is
// how a false comment does damage. The discipline stands on its own — it is the
// `afterAll` below, and its ccd-side counterpart is whatever the ccd tests
// actually do, which is not this.
//
// A file-scoped `afterAll` rather than a global sweep of `/tmp/ccrc-*`: test
// FILES run in parallel processes, so removing everything that matches the
// prefix would delete another file's live fixture mid-test. Each module
// registry is per test file (vitest isolates by default), so `made` holds
// exactly what this file made, and the hook registers on this file's root
// suite when it imports the module.
import { lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach } from 'vitest';
import { assertNoPoisonLeft } from './containedTools.js';
import { SHORT_DIR_ENV, SHORT_REFUSED_ENV } from './run-tmp.globalsetup.mjs';

const made: string[] = [];

/** What a short fixture was when `mkShortTmp` made it: its own device and inode, and its root's (both from `lstat`, as
 *  bigints, so no inode loses precision), keyed by the real path it was handed out as. A short root is shared by every
 *  file of the run and sits in the world-writable `/tmp`, so the path alone is not proof: a root swapped for a symbolic
 *  link would send a recursive removal (or the poison scan) through the link, into whatever it points at. */
interface ShortIdentity { dev: bigint; ino: bigint; root: string; rootDev: bigint; rootIno: bigint }
const shortMade = new Map<string, ShortIdentity>();

/** Why a short fixture is no longer the directory `mkShortTmp` made, or null while it still is (absent, under an
 *  unchanged root, is still it: a test that removed its own fixture is the normal case). Re-measured before any scan
 *  and any removal, at the real path recorded: the root by `lstat` (a link or another directory at its path refuses),
 *  then the fixture by `lstat` (another directory at its path refuses). No `realpath` comparison follows: with the
 *  root's identity and the fixture's both unchanged, the recorded path cannot resolve anywhere else short of a
 *  directory hard link or a bind mount, so a third check could never refuse. */
function shortDrift(dir: string, id: ShortIdentity): string | null {
  let root;
  try { root = lstatSync(id.root, { bigint: true }); } catch (e) { return `root ${(e as NodeJS.ErrnoException).code ?? 'lstat'}`; }
  if (!root.isDirectory()) return 'root is not a directory';
  if (root.dev !== id.rootDev || root.ino !== id.rootIno) return 'root replaced';
  let st;
  try { st = lstatSync(dir, { bigint: true }); } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === 'ENOENT' ? null : `${code ?? 'lstat'}`;
  }
  if (!st.isDirectory()) return 'not a directory';
  if (st.dev !== id.dev || st.ino !== id.ino) return 'replaced';
  return null;
}

/** Split `dirs` into those a cleanup may scan and remove, and the short fixtures it must refuse. A refused fixture's
 *  identity is forgotten with it; one that passes keeps its identity until it is removed (`removed`), so a fixture
 *  whose removal throws and is kept for the `afterAll` is judged again there. */
function judge(dirs: readonly string[]): { ok: string[]; refused: string[] } {
  const ok: string[] = [];
  const refused: string[] = [];
  for (const dir of dirs) {
    const id = shortMade.get(dir);
    const why = id === undefined ? null : shortDrift(dir, id);
    if (why === null) { ok.push(dir); continue; }
    shortMade.delete(dir);
    refused.push(`${dir} (${why})`);
  }
  return { ok, refused };
}

/** `removeDir`, then forget the short identity of what it removed. */
function removeAndForget(dir: string): void {
  removeDir(dir);
  shortMade.delete(dir);
}

const refusal = (refused: readonly string[]): Error => new Error(
  `short fixture(s) no longer the directory mkShortTmp made; nothing was scanned or removed through them:\n  ${refused.join('\n  ')}`);

/** The errors a recursive remove meets when something still writes into the tree it is removing: a store's
 *  unawaited write landing between the walk and the `rmdir` (ENOTEMPTY, measured on the Linux CI runner in
 *  run-close-lane's fixture, D-8394), or a handle not yet let go. */
const RETRYABLE_RM = new Set(['ENOTEMPTY', 'EBUSY', 'EPERM', 'EMFILE', 'ENFILE']);

/** `rmSync(dir, { recursive, force })`, as main always removed a fixture, made robust to a late writer (D-8394):
 *  Node's own `maxRetries`, and then the WHOLE recursive remove again, up to four times with a short pause, because
 *  the JS rimraf some Node versions run retries only the final `rmdir` and never re-reads a child that landed after
 *  its walk. Any other error, or the last attempt's, is thrown. */
function removeDir(dir: string): void {
  for (let attempt = 1; ; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 20 });
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? '';
      if (attempt >= 4 || !RETRYABLE_RM.has(code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * attempt);
    }
  }
}

/** `mkdtempSync` under `os.tmpdir()`, remembered for removal. Same signature as
 *  the call it replaces — a prefix, not a path — so nothing about what a test
 *  asserts can change by adopting it. */
export function mkTmp(prefix: string): string {
  // RESOLVED, and that is not cosmetic. `os.tmpdir()` answers `/var/folders/…`
  // on macOS, where `/var` is a symlink to `/private/var` — so a fixture home
  // handed out unresolved does not match what ccd reports back. ccd resolves
  // deliberately (`_ws_realpath`, `pwd -P`), so every assertion built from an
  // unresolved home compares two spellings of one directory and fails on that
  // platform alone, for a reason that has nothing to do with the subject.
  //
  // Resolving HERE fixes the whole class at its source rather than at each
  // assertion, and it is a no-op wherever the temp root holds no symlink —
  // which is every Linux box this suite has ever run on.
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), prefix)));
  made.push(dir);
  return dir;
}

/** A fixture directory in this run's SHORT ROOT (`run-tmp.globalsetup.mjs`, THE SHORT ROOT), for a case whose
 *  subject is a path's length: `<root>/<prefix><n>`, made by an exclusive `mkdir` at mode 0700 with the first free
 *  `n` (base 36), never `mkdtemp`, whose six characters a 90-byte socket path cannot spare on macOS. Remembered and
 *  removed with `mkTmp`'s, but only while it is still the directory made here (`shortDrift`); the root itself goes with
 *  the run. A run with no short root THROWS, naming why: a case that needs a short path fails rather than running on a
 *  long one or skipping. A prefix holding a path separator is refused: the fixture is one name in the root. */
export function mkShortTmp(prefix: string): string {
  if (/[\\/]/.test(prefix)) throw new Error(`mkShortTmp takes a name prefix, not a path: ${JSON.stringify(prefix)} holds a separator`);
  const root = process.env[SHORT_DIR_ENV];
  if (!root) {
    const why = process.env[SHORT_REFUSED_ENV];
    throw new Error(why ? `this run's short fixture root was refused (${why})`
      : `this run has no short fixture root: ${SHORT_DIR_ENV} is unset (is test/run-tmp.globalsetup.mjs the globalSetup?)`);
  }
  // `lstat`, so a symbolic link at the root's path is refused, never made through: the root must be this uid's own
  // real directory, as the run made it.
  const st = lstatSync(root, { throwIfNoEntry: false, bigint: true });
  if (!st?.isDirectory() || st.uid !== BigInt(process.getuid?.() ?? -1)) {
    throw new Error(`this run's short fixture root ${root} is not this user's real directory; nothing was made in it`);
  }
  for (let n = 0; ; n += 1) {
    const dir = path.join(root, prefix + n.toString(36));
    try {
      mkdirSync(dir, { mode: 0o700 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue;
      throw e;
    }
    const real = realpathSync(dir);
    const own = lstatSync(real, { bigint: true });
    shortMade.set(real, { dev: own.dev, ino: own.ino, root: path.dirname(real), rootDev: st.dev, rootIno: st.ino });
    made.push(real);
    return real;
  }
}

/** Remove every directory `mkTmp` made in this file, and forget them. Exported
 *  so the hook below has something a test can call: an `afterAll` cannot be
 *  observed from inside the file it runs for. */
export function removeTmpFixtures(): void {
  // `force` because a fixture the test already removed itself is the normal
  // case, not an error — several files own their own cleanup and this is the
  // net underneath them.
  // A short fixture that is no longer the directory `mkShortTmp` made is refused before the scan, and neither scanned
  // nor removed: the rest still are, and the refusal is thrown after the leak.
  const { ok: dirs, refused } = judge(made.splice(0));
  // Scanned BEFORE removal: a poison record is read off the directory it lies in (D-8394). Every directory is then
  // removed whatever the scan found, and whatever an earlier removal threw; the leak is reported first.
  let leak: unknown = null;
  try { assertNoPoisonLeft(dirs); } catch (e) { leak = e; }
  let rmErr: unknown = null;
  for (const dir of dirs) {
    try { removeAndForget(dir); } catch (e) { shortMade.delete(dir); rmErr ??= e; }
  }
  if (leak !== null) throw leak;
  if (refused.length > 0) throw refusal(refused);
  if (rmErr !== null) throw rmErr;
}

/** How many directories this file's `mkTmp` has made and not yet removed: the mark `removeTmpFixturesSince`
 *  takes (centralised-update wave 13, R20a). */
export function tmpMark(): number {
  return made.length;
}

/** Remove every directory `mkTmp` made at or after `mark` (a `tmpMark()`), and forget it. A
 *  removal that throws keeps its directory for the `afterAll` below, which removes it or fails loudly, so a
 *  directory is never forgotten unremoved (centralised-update wave 13, R20a). */
export function removeTmpFixturesSince(mark: number): void {
  const kept: string[] = [];
  // A refused short fixture is forgotten, never kept for the `afterAll`: it would be refused again there.
  const { ok: dirs, refused } = judge(made.splice(mark));
  // Scanned BEFORE removal: a poison record is read off the directory it lies in (D-8394).
  let leak: unknown = null;
  try { assertNoPoisonLeft(dirs); } catch (e) { leak = e; }
  for (const dir of dirs) {
    try { removeAndForget(dir); } catch { kept.push(dir); }
  }
  made.push(...kept);
  if (leak !== null) throw leak;
  if (refused.length > 0) throw refusal(refused);
}

/** OPT-IN, for a file whose one end-of-file sweep is too big for one hook: called at a file's top level, it
 *  registers a root `beforeEach` that marks `made.length` and a root `afterEach` that removes what the test
 *  made from that mark on. R20a measured `ccrc-update-*.test.ts`: about 650 directories and 2.5 GB in its one
 *  `afterAll`, which overran vitest's 20 s hook timeout on two CI shards while every test passed. A directory
 *  made BEFORE the mark (at collection time, or in a `beforeAll`) is left for the `afterAll`. A root
 *  `afterEach` runs after every describe-level one (vitest runs a test's after-hooks innermost first), so a
 *  describe's own teardown still sees its home. */
export function removeTmpFixturesEachTest(): void {
  let mark = -1;
  beforeEach(() => { mark = tmpMark(); });
  afterEach(() => {
    if (mark >= 0) removeTmpFixturesSince(mark);
    mark = -1;
  });
}

// THE RUN PARENT (#316). Every directory `mkTmp` makes now lands inside the run's own `$TMPDIR/ccrc-testrun-XXXXXX/tmp`
// (`run-tmp.globalsetup.mjs`, vitest's `globalSetup`), which the run removes at teardown or on a signal, and which a
// later run under the same TMPDIR removes once it is quiet after a SIGKILL, so a KILLED run leaves one parent behind
// until then, not hundreds. The hook below and R20a above both stay: they bound the peak disk use WITHIN a run (R20a's
// file made about 650 directories and 2.5 GB), and the parent goes only when the whole run ends.
afterAll(removeTmpFixtures);

// THE POISON TEARDOWN (D-8394, residue R35(e)). After every test, a contained tool's poison that was hit and whose
// record the test did not take (`takePoisonRecord`) fails THAT test, by `containedTools.ts`'s ledger, so a HOME the
// test removed itself cannot hide it; and each directory removed above is scanned for any `*-poison` file first,
// which catches a hand-written poison too. Before it, a test that met a poison and stayed green left one record,
// removed unread (review 535 F3's coverage half). The ledger lies under the run's TMPDIR, which the run removes.
afterEach(() => { assertNoPoisonLeft(); });
