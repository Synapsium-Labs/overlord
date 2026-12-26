// Context C12 Kit, L3 (Kit W25, Task 4; plan docs/superpowers/plans/2026-12-18-kit-w25-install.md, decisions 4, 5, 8 and 13). An ADAPTER
// (git, tar and the work tree are its I/O; its one timer, the run's deadline, is a local of the call, so it is not a scheduler). The test
// box's kit runner: it fetches one GitHub repository at a pinned commit, reads the checked-out tree into a `KitTree`, asks the shared
// decider (`shared/kitCheck.ts#checkKitTree`) which packages it holds, packs the checked packages into ONE tar and answers the check.
// It decides nothing itself: every verdict is the decider's, and every refusal word is the shared vocabulary's.
//
// Working directory: `<root>/captures/kit/<installId>/`. A run leaves `package.tar` and `checked-at` there (the reaper and the
// release act, `kitDesk.ts`, read them) and nothing else; a refused run leaves nothing.
//
// NOTHING FROM THE PACKAGE RUNS ON THE BOX (decision 13). Every git process runs through ONE wrapper (`KIT_GIT_SCRIPT`):
//   - under a per-file write cap (`ulimit -f`), so a pack or a checked-out file past it stops the process. `/bin/sh -c` counts that
//     limit in 512-byte blocks (measured on dash, and on bash in its POSIX mode, which is what `sh` is; a bash that is not invoked as
//     `sh` counts 1024-byte blocks, so the unit is never left to the caller's shell: `testbox-kit-fetch.test.ts` measures it).
//     A process killed by the limit exits 128 + SIGXFSZ (153), or, when git's child was the one killed, git says `died of signal 25`
//     and exits 128: both read as `over-size`;
//   - in an environment built from EMPTY (`env -i`), with an empty `HOME` of the run's own, no system or global config, no terminal
//     prompt and no LFS smudge, whatever the caller's `exec` carried: the caller's environment never reaches git;
//   - with the repository's hooks off (`git init --template=`, `core.hooksPath=/dev/null`), no protocol but https, no credential
//     helper, `transfer.fsckObjects`, and no submodule recursion (a gitlink is left out of the package and named in the check's detail).
// Before any checkout, `git ls-tree -r -l -z` of the pinned commit is read: more than `KIT_INSTALL_MAX_FILES` entries, or more than
// `KIT_INSTALL_MAX_BYTES` of regular-file blob bytes, is `over-size` with nothing checked out.
import { createHash } from 'node:crypto';
import {
  chmodSync, closeSync, copyFileSync, constants as fsConstants, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync,
  readlinkSync, readSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { TESTBOX_KIT_DEADLINE_MS } from '../../../shared/agent-protocol.js';
import { checkKitTree, KIT_INSTALL_MAX_BYTES, KIT_INSTALL_MAX_FILES, type KitCheckResult, type KitTree, type KitTreeEntry } from '../../../shared/kitCheck.js';
import {
  KIT_CHECK_LIMITS, kitListingText, readKitCheck, type KitCheck, type KitFetchRefusal, type KitInstallSource, type KitRepoInstallSource, type KitStateFrame,
} from '../../../shared/kitInstall.js';
import { SERVICE_PATH, type Exec, type ExecResult } from './exec.js';
import { Refuse, sayable, showablePath } from './kitRefuse.js';
import { realGit, type Git } from './mirror.js';
import { captureTwg, type TwgDeps } from './twgCapture.js';
import { twgContentId } from './twgPackage.js';

/** The per-file write cap on every git process: a pack or a checked-out file past it stops the process (decision 13). */
export const KIT_FETCH_MAX_FILE_BYTES = 256 * 1024 * 1024;
/** `ulimit -f` under `/bin/sh -c` counts blocks of this many bytes (measured; see the header). */
export const KIT_ULIMIT_BLOCK_BYTES = 512;
/** The text the check is given of a `.json` file: the whole file when it is at most this many bytes, no text otherwise. */
export const KIT_TEXT_JSON_MAX_BYTES = 64 * 1024;
/** The text the check is given of every `.md` file: its first this many bytes (a frontmatter is read from them). */
export const KIT_TEXT_MD_HEAD_BYTES = 4096;
/** The one directory of the working tree that is never walked, never listed and never packed. */
export const KIT_WALK_EXCLUDE = '.git';
/** Where installs wait, under the box's root. */
export const kitDirsRoot = (root: string): string => path.join(root, 'captures', 'kit');
export const kitInstallDir = (root: string, installId: string): string => path.join(kitDirsRoot(root), installId);
export const KIT_INSTALL_ID_RE = /^[0-9a-f]{32}$/;
/** The three top-level names `_kit_tree_entries` prunes from a listing (`ccd/lib/ccrc-kit-store.sh`). */
export const KIT_LISTING_MARKERS: readonly string[] = ['.in_use', '.links_materialized', '.orphaned_at'];

/** The box's GitHub URL for a repository (`owner/repo`). A test passes its own, a `file://` fixture. */
export const githubUrlOf = (repo: string): string => `https://github.com/${repo}.git`;

/** The runner's shell: the service's exec of `/bin/sh`, through which every git process is run (`KIT_GIT_SCRIPT`). Reuses `realGit`. */
export const kitShell = (exec: Exec): Git => realGit(exec, '/bin/sh');

/** The wrapper's script: the cap first, then git in an empty environment. Arguments are passed, never interpolated: `$1` is the
 *  cap in blocks, the rest is `env -i NAME=value… git …`. */
export const KIT_GIT_SCRIPT = 'ulimit -f "$1" && shift && exec /usr/bin/env -i "$@"';

export interface KitFetchDeps {
  /** The service's exec of `/bin/sh` (`kitShell`). Its own environment never reaches git (`KIT_GIT_SCRIPT`). */
  readonly shell: Git;
  readonly remoteUrlOf: (repo: string) => string;
  /** `CCRC_TESTBOX_ROOT`. */
  readonly root: string;
  /** The service's exec; `tar` is run through it. */
  readonly tar: Exec;
  readonly now: () => number;
  /** The per-file write cap, in bytes (default `KIT_FETCH_MAX_FILE_BYTES`). */
  readonly maxFileBytes: number;
  /** The whole run's bound (default `TESTBOX_KIT_DEADLINE_MS`). */
  readonly deadlineMs?: number;
  /** A test seam: also allow the `file` protocol, so a fixture repository can be fetched. Never set by the service. */
  readonly allowFile?: boolean;
  /** The Atlassian CLI's release source (Kit wave 23); absent, that source is refused and a repository is fetched as before. */
  readonly twg?: TwgDeps;
}

const HEX40 = /^[0-9a-f]{40}$/;
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbb53904';

/** Whether a git process was stopped by the write cap: its own exit by SIGXFSZ, or git reporting a child that was. */
export function stoppedByCap(r: ExecResult): boolean {
  return r.status === 128 + 25 || /died of signal 25\b|File size limit exceeded|File too large/.test(r.stderr);
}

/** The git environment as `NAME=value` words for `env -i`: nothing of the caller's. */
export function kitGitEnv(home: string): string[] {
  return [
    `HOME=${home}`, `PATH=${SERVICE_PATH}`, 'LANG=C', 'GIT_CONFIG_NOSYSTEM=1', 'GIT_CONFIG_GLOBAL=/dev/null', 'GIT_TERMINAL_PROMPT=0',
    'GIT_LFS_SKIP_SMUDGE=1', 'GIT_NO_LAZY_FETCH=1',
  ];
}

/** The `-c` options of every git call. */
export function kitGitConfig(allowFile: boolean): string[] {
  const c = [
    'core.hooksPath=/dev/null', 'protocol.allow=never', 'protocol.https.allow=always', 'credential.helper=', 'transfer.fsckObjects=true',
    'submodule.recurse=false', 'advice.detachedHead=false',
    // A fetched pack is indexed, never exploded into loose objects (one pack file under the per-file cap), and no redirect is followed.
    'fetch.unpackLimit=1', 'http.followRedirects=false',
  ];
  if (allowFile) c.push('protocol.file.allow=always');
  return c.flatMap((x) => ['-c', x]);
}

interface LsEntry { mode: string; type: string; bytes: number | null; path: string }

/** `git ls-tree -r -l -z` output: `<mode> <type> <oid> <size>\t<path>\0` per entry (size is `-` for a gitlink). */
export function parseLsTree(out: string): LsEntry[] | null {
  const res: LsEntry[] = [];
  for (const rec of out.split('\0')) {
    if (rec === '') continue;
    const m = /^(\d{6}) (\w+) [0-9a-f]+ +(-|\d+)\t([\s\S]+)$/.exec(rec);
    if (m === null) return null;
    res.push({ mode: m[1]!, type: m[2]!, bytes: m[3] === '-' ? null : Number(m[3]), path: m[4]! });
  }
  return res;
}

/** The listing lines of one package directory, as `_kit_tree_listing` prints them (unsorted): `<path> <bytes>` for a regular file and
 *  `<path> -> <target>` for a link, relative paths, the three top-level markers pruned, nothing else listed. */
export function listingLinesOf(dir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const d of readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel === '' ? d.name : `${rel}/${d.name}`;
      if (rel === '' && KIT_LISTING_MARKERS.includes(d.name)) continue;
      const full = path.join(dir, r);
      if (d.isSymbolicLink()) out.push(`${r} -> ${readlinkSync(full)}`);
      else if (d.isDirectory()) walk(r);
      else if (d.isFile()) out.push(`${r} ${lstatSync(full).size}`);
    }
  };
  walk('');
  return out;
}

/** The checked-out tree as the decider reads it, and the texts it needs. Only regular files and links are entries; no link is
 *  followed; `.git` at the top is never walked. A path with a control character or a replacement character is refused. */
export function readKitTree(work: string): KitTree {
  const entries: KitTreeEntry[] = [];
  const texts = new Map<string, string>();
  const walk = (rel: string): void => {
    for (const d of readdirSync(path.join(work, rel), { withFileTypes: true })) {
      const r = rel === '' ? d.name : `${rel}/${d.name}`;
      if (rel === '' && d.name === KIT_WALK_EXCLUDE) continue;
      if (/[\u0000-\u001f\u007f\uFFFD]/.test(r)) throw new Refuse('unholdable', `a path holds a control or non-text character: ${sayable(r).slice(0, 80)}`);
      const full = path.join(work, r);
      if (d.isSymbolicLink()) { entries.push({ path: r, kind: 'link', bytes: 0, exec: false, target: readlinkSync(full) }); continue; }
      if (d.isDirectory()) { walk(r); continue; }
      if (!d.isFile()) { entries.push({ path: r, kind: 'other', bytes: 0, exec: false, target: null }); continue; }
      const st = lstatSync(full);
      entries.push({ path: r, kind: 'file', bytes: st.size, exec: (st.mode & 0o111) !== 0, target: null });
      if (r.endsWith('.json') && st.size <= KIT_TEXT_JSON_MAX_BYTES) texts.set(r, readFileSync(full, 'utf8'));
      else if (r.endsWith('.md')) texts.set(r, readHead(full, KIT_TEXT_MD_HEAD_BYTES));
    }
  };
  walk('');
  return { entries, texts };
}

/** The first `n` bytes of a regular file, as text. */
function readHead(file: string, n: number): string {
  const fd = openSync(file, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
  try {
    if (!fstatSync(fd).isFile()) return '';
    const buf = Buffer.alloc(n);
    const got = readSync(fd, buf, 0, n, 0);
    return buf.subarray(0, got).toString('utf8');
  } finally { closeSync(fd); }
}

/** One package's directory under `pkg/`: its scope's files and links, in the tree's own places; a wrapped skill goes under
 *  `skills/<skill>/` with a generated manifest (compact JSON and one newline). */
function buildPackageDir(work: string, dest: string, root: string, entries: readonly KitTreeEntry[], wrap: { skill: string; version: string } | null): void {
  const prefix = root === '' ? '' : `${root}/`;
  const base = wrap === null ? dest : path.join(dest, 'skills', wrap.skill);
  mkdirSync(dest, { recursive: true, mode: 0o755 });
  chmodSync(dest, 0o755);
  const made = new Set<string>();
  const ensure = (dir: string): void => {
    if (made.has(dir)) return;
    mkdirSync(dir, { recursive: true, mode: 0o755 });
    // Every directory the build made is 0755, whatever the umask: the tar records it.
    for (let d = dir; d.startsWith(dest) && d !== dest && !made.has(d); d = path.dirname(d)) { chmodSync(d, 0o755); made.add(d); }
  };
  for (const e of entries) {
    if (e.kind !== 'file' && e.kind !== 'link') continue;
    if (!e.path.startsWith(prefix)) continue;
    const to = path.join(base, e.path.slice(prefix.length));
    ensure(path.dirname(to));
    if (e.kind === 'link') symlinkSync(e.target ?? '', to);
    else { copyFileSync(path.join(work, e.path), to, fsConstants.COPYFILE_EXCL); chmodSync(to, e.exec ? 0o755 : 0o644); }
  }
  if (wrap !== null) {
    const manifest = path.join(dest, '.claude-plugin');
    ensure(manifest);
    writeFileSync(path.join(manifest, 'plugin.json'), `${JSON.stringify({ name: wrap.skill, version: wrap.version })}\n`, { flag: 'wx', mode: 0o644 });
  }
}

async function sha256File(file: string): Promise<string> {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

type Verdict = Extract<KitCheckResult, { ok: true }>;
type Packed = Pick<KitCheck, 'tarSha256' | 'tarBytes' | 'listing' | 'listingSha256'>;

/** The checked packages of a tree in ONE tar, with fixed times, owners and order, and the listing of exactly what it holds. */
async function packTree(deps: KitFetchDeps, dir: string, work: string, tree: KitTree, verdict: Verdict, isExpired: () => boolean): Promise<Packed> {
  // The packages' directories, `pkg/<name>/…`, and the listing of exactly those directories.
  const pkg = path.join(dir, 'pkg');
  mkdirSync(pkg, { mode: 0o755 });
  // The tar's `./` is this directory: its mode is the build's, never the process umask's.
  chmodSync(pkg, 0o755);
  const perPackage: { name: string; lines: string[] }[] = [];
  for (const p of verdict.packages) {
    const dest = path.join(pkg, p.name);
    // The check decided where each package lives; the build never re-derives it.
    const root = Object.hasOwn(verdict.roots, p.name) ? verdict.roots[p.name]! : null;
    if (root === null) throw new Refuse('fetch-failed', `the check names no directory for ${p.name}`);
    buildPackageDir(work, dest, root, tree.entries, p.wrapped ? { skill: p.plugin, version: p.version } : null);
    perPackage.push({ name: p.name, lines: listingLinesOf(dest) });
  }
  const listing = kitListingText(perPackage);

  const tarFile = path.join(dir, 'package.tar');
  const packed = await (async (): Promise<ExecResult> => {
    if (isExpired()) throw new Refuse('fetch-failed', 'the fetch passed its time bound');
    return deps.tar('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '--format=gnu', '-cf', tarFile, '-C', pkg, '.']);
  })();
  if (packed.status !== 0 || packed.killed) throw new Refuse('fetch-failed', `tar failed: ${sayable(packed.stderr).slice(-300)}`);
  chmodSync(tarFile, 0o640);
  const tarSha256 = await sha256File(tarFile);
  const tarBytes = statSync(tarFile).size;
  return { tarSha256, tarBytes, listing, listingSha256: createHash('sha256').update(listing).digest('hex') };
}

/** The check held to the server's own reader, then the install left as the desk expects it: the tar, and when it was checked. */
function settle(deps: KitFetchDeps, dir: string, check: KitCheck): void {
  // The server reads a check through the same reader; one it would refuse is refused here, with the word that says why.
  if (readKitCheck(check) === null) throw new Refuse('unholdable', `the check is outside the bounds the server reads (a line over ${KIT_CHECK_LIMITS.lineChars} characters, or a name it does not hold)`);

  for (const d of ['work', 'home', 'pkg']) rmSync(path.join(dir, d), { recursive: true, force: true });
  writeFileSync(path.join(dir, 'checked-at'), `${deps.now()}\n`, { mode: 0o640 });
}

/** The Atlassian CLI's release (Kit wave 23): captured, laid out as a tree, then judged and packed as a repository's is. The id is a hash
 *  over the archive, so the tree is judged once to know what to pack, and again under the id the archive gave. */
async function twgBody(deps: KitFetchDeps, twg: TwgDeps, dir: string, installId: string, manifest: string, signal: AbortSignal): Promise<KitStateFrame> {
  const { files, record } = await captureTwg(twg, deps.tar, deps.root, dir, manifest, signal);
  const work = path.join(dir, 'work');
  for (const f of files) {
    const to = path.join(work, f.path);
    mkdirSync(path.dirname(to), { recursive: true, mode: 0o750 });
    writeFileSync(to, f.bytes, { flag: 'wx', mode: 0o640 });
  }
  const tree = readKitTree(work);
  const source = { kind: 'twg-release', manifest } as const;
  const judged = (commit: string): Verdict => {
    const v = checkKitTree(source, commit, tree);
    if (!v.ok) throw new Refuse(v.refusal, v.detail);
    return v;
  };
  const packed = await packTree(deps, dir, work, tree, judged('0'.repeat(40)), () => signal.aborted);
  const commit = twgContentId(record.manifest, record.sha256, packed.tarSha256);
  const verdict = judged(commit);
  const check: KitCheck = { commit, source: { name: verdict.sourceName, location: manifest }, packages: verdict.packages, ...packed, twg: record };
  settle(deps, dir, check);
  return { t: 'kit.state', installId, state: 'ended', refusal: null, detail: verdict.detail === null ? null : sayable(verdict.detail), check };
}

/** Fetch, check and pack one source. Answers an `ended` state carrying a check, or one carrying a refusal; it never throws for a
 *  refusal. The whole run is bounded by `deps.deadlineMs`. */
export async function runKitFetch(deps: KitFetchDeps, installId: string, source: KitInstallSource): Promise<KitStateFrame> {
  const ended = (refusal: KitFetchRefusal | null, detail: string | null, check: KitCheck | null): KitStateFrame =>
    ({ t: 'kit.state', installId, state: 'ended', refusal, detail: detail === null ? null : sayable(detail), check });
  if (!KIT_INSTALL_ID_RE.test(installId)) return ended('fetch-failed', 'the install id is not an id', null);
  // A service wired without the release's parts (an ordinary checkout, a test) takes no such source: said, never a repository fetch.
  const twg = deps.twg;
  if (source.kind === 'twg-release' && twg === undefined) return ended('fetch-failed', 'this service is not wired to capture the Atlassian CLI', null);
  const dir = kitInstallDir(deps.root, installId);
  let expired = false;
  const stop = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const bound = new Promise<KitStateFrame>((resolve) => {
    timer = setTimeout(() => { expired = true; stop.abort(); resolve(ended('fetch-failed', 'the fetch passed its time bound', null)); }, deps.deadlineMs ?? TESTBOX_KIT_DEADLINE_MS);
    timer.unref();
  });
  const task = (async (): Promise<KitStateFrame> => {
    try {
      mkdirSync(kitDirsRoot(deps.root), { recursive: true, mode: 0o750 });
      try { mkdirSync(dir, { mode: 0o750 }); } catch { return ended('fetch-failed', 'that install id is already in use', null); }
      const done = source.kind === 'twg-release'
        ? await twgBody(deps, twg!, dir, installId, source.manifest, stop.signal)
        : await body(deps, dir, installId, source, () => expired);
      if (done.refusal !== null) rmSync(dir, { recursive: true, force: true });
      return done;
    } catch (e) {
      rmSync(dir, { recursive: true, force: true });
      if (e instanceof Refuse) return ended(e.refusal, e.detail, null);
      return ended('fetch-failed', e instanceof Error ? e.message : String(e), null);
    }
  })();
  try { return await Promise.race([task, bound]); } finally {
    clearTimeout(timer);
    // A run past its bound ends at its next step; its directory goes with it.
    if (expired) void task.finally(() => { rmSync(dir, { recursive: true, force: true }); });
  }
}

async function body(deps: KitFetchDeps, dir: string, installId: string, source: KitRepoInstallSource, isExpired: () => boolean): Promise<KitStateFrame> {
  const work = path.join(dir, 'work');
  const home = path.join(dir, 'home');
  mkdirSync(work, { mode: 0o750 });
  mkdirSync(home, { mode: 0o700 });
  const blocks = String(Math.ceil(deps.maxFileBytes / KIT_ULIMIT_BLOCK_BYTES));
  const config = kitGitConfig(deps.allowFile === true);
  /** One git call under the wrapper; `at` is the repository it runs in, or none. */
  const git = async (args: readonly string[], at: string | null = null): Promise<ExecResult> => {
    if (isExpired()) throw new Refuse('fetch-failed', 'the fetch passed its time bound');
    const r = await deps.shell(['-c', KIT_GIT_SCRIPT, 'sh', blocks, ...kitGitEnv(home), 'git', ...config, ...(at === null ? [] : ['-C', at]), ...args]);
    if (r.killed) throw new Refuse('fetch-failed', 'a git call passed its time bound');
    return r;
  };
  const failed = (r: ExecResult, what: string): Refuse =>
    stoppedByCap(r) ? new Refuse('over-size', `${what} wrote a file past the per-file cap`) : new Refuse('fetch-failed', `${what} failed: ${sayable(r.stderr).slice(-300)}`);

  const url = deps.remoteUrlOf(source.repo);
  /** Whether `sha` is the tip of an advertised branch or tag, or an ancestor of one. Only heads and tags are read (never a pull or
   *  other hidden ref). A tip needs no history; otherwise the advertised heads and tags are fetched treeless (commits only) into a
   *  scratch repository, and a ref whose history holds the sha must exist there. The scratch repository's remote is then pointed
   *  nowhere, so no lazy fetch of the missing sha can reach the remote (`GIT_NO_LAZY_FETCH` already says so on a git that has it). */
  const inOwnHistory = async (sha: string): Promise<boolean> => {
    const ls = await git(['ls-remote', '--heads', '--tags', url]);
    if (ls.status !== 0) throw failed(ls, 'git ls-remote');
    for (const l of ls.stdout.split('\n')) if (new RegExp(`^${sha}\\t`).test(l)) return true;
    const verify = path.join(dir, 'verify');
    mkdirSync(verify, { mode: 0o750 });
    const vinit = await git(['init', '--template=', '--quiet', verify]);
    if (vinit.status !== 0) throw failed(vinit, 'git init');
    const vremote = await git(['remote', 'add', 'origin', url], verify);
    if (vremote.status !== 0) throw failed(vremote, 'git remote add');
    const fetched = await git(['fetch', '--quiet', '--no-recurse-submodules', '--no-tags', '--filter=tree:0', 'origin',
      '+refs/heads/*:refs/remotes/origin/*', '+refs/tags/*:refs/tags/*'], verify);
    if (fetched.status !== 0) throw failed(fetched, 'git fetch of the heads and tags');
    const nowhere = await git(['config', 'remote.origin.url', 'file:///kit-verify-no-lazy-fetch'], verify);
    if (nowhere.status !== 0) throw failed(nowhere, 'git config');
    const holds = await git(['for-each-ref', '--count=1', '--format=%(refname)', '--contains', sha, 'refs/remotes/origin', 'refs/tags'], verify);
    rmSync(verify, { recursive: true, force: true });
    return holds.status === 0 && holds.stdout.trim() !== '';
  };
  const init = await git(['init', '--template=', '--quiet', work]);
  if (init.status !== 0) throw failed(init, 'git init');
  const remote = await git(['remote', 'add', 'origin', url], work);
  if (remote.status !== 0) throw failed(remote, 'git remote add');

  // The ref: a 40-hex one as given; anything else through `ls-remote`, a branch before a tag, an annotated tag peeled.
  let commit: string;
  const ref = source.ref;
  if (ref !== null && HEX40.test(ref)) {
    commit = ref;
  } else {
    if (ref !== null && ref.startsWith('refs/') && !ref.startsWith('refs/heads/') && !ref.startsWith('refs/tags/')) {
      throw new Refuse('not-found', 'only branches and tags are read');
    }
    const want = ref === null ? ['HEAD'] : ref.startsWith('refs/') ? [ref, `${ref}^{}`] : [`refs/heads/${ref}`, `refs/tags/${ref}`, `refs/tags/${ref}^{}`];
    const ls = await git(['ls-remote', url, ...want]);
    if (ls.status !== 0) throw failed(ls, 'git ls-remote');
    const found = new Map<string, string>();
    for (const l of ls.stdout.split('\n')) {
      const m = /^([0-9a-f]{40})\t(\S+)$/.exec(l);
      if (m !== null) found.set(m[2]!, m[1]!);
    }
    const pick = ref === null ? found.get('HEAD')
      : ref.startsWith('refs/') ? (found.get(`${ref}^{}`) ?? found.get(ref))
        : (found.get(`refs/heads/${ref}`) ?? found.get(`refs/tags/${ref}^{}`) ?? found.get(`refs/tags/${ref}`));
    if (pick === undefined) throw new Refuse('not-found', ref === null ? 'the repository has no default branch to read' : `no branch or tag named ${ref}`);
    commit = pick;
  }
  // GitHub serves any commit of a repository's fork network by its sha, and advertises `refs/pull/*` that point at forks' commits:
  // a stranger's commit could be pinned under this repository's name. Every resolved commit is taken only when it is, or lies
  // under, a branch or a tag (`refs/heads/*`, `refs/tags/*`, peeled tags too, no other namespace) this repository advertises.
  if (!(await inOwnHistory(commit))) throw new Refuse('not-found', "the commit is not in this repository's own history");

  const fetch = await git(['fetch', '--quiet', '--depth', '1', '--no-recurse-submodules', '--no-tags', 'origin', commit], work);
  if (fetch.status !== 0) {
    if (!stoppedByCap(fetch) && /not our ref|couldn't find remote ref|unadvertised object|no such remote ref/i.test(fetch.stderr)) throw new Refuse('not-found', `the commit ${commit} is not in the repository`);
    throw failed(fetch, 'git fetch');
  }
  const head = await git(['rev-parse', '--verify', '--quiet', 'FETCH_HEAD^{commit}'], work);
  if (head.status !== 0 || !HEX40.test(head.stdout.trim())) throw failed(head, 'git rev-parse');
  commit = head.stdout.trim();

  // The bound before any byte of a work tree: entries and blob bytes of the pinned commit (decision 13).
  const lsTree = await git(['ls-tree', '-r', '-l', '-z', commit], work);
  if (lsTree.status !== 0) throw failed(lsTree, 'git ls-tree');
  let listed = parseLsTree(lsTree.stdout);
  if (listed === null) throw new Refuse('fetch-failed', 'git ls-tree answered something this box does not read');
  if (lsTree.stdout === '') {
    // The spawner answers an empty text past its output cap: an empty answer is a tree of no files only when git says it is one.
    const tree = await git(['rev-parse', `${commit}^{tree}`], work);
    if (tree.status !== 0) throw failed(tree, 'git rev-parse');
    if (tree.stdout.trim() !== EMPTY_TREE) throw new Refuse('over-size', 'the tree is too long to list within the bound');
    listed = [];
  }
  if (listed.length > KIT_INSTALL_MAX_FILES) throw new Refuse('over-size', `the commit holds ${listed.length} entries, over ${KIT_INSTALL_MAX_FILES}`);
  const blobBytes = listed.filter((e) => e.type === 'blob' && (e.mode === '100644' || e.mode === '100755')).reduce((n, e) => n + (e.bytes ?? 0), 0);
  if (blobBytes > KIT_INSTALL_MAX_BYTES) throw new Refuse('over-size', `the commit holds ${blobBytes} bytes of files, over ${KIT_INSTALL_MAX_BYTES}`);
  const gitlinks = listed.filter((e) => e.type === 'commit').map((e) => e.path);

  const checkout = await git(['checkout', '--quiet', '--detach', commit], work);
  if (checkout.status !== 0) throw failed(checkout, 'git checkout');

  const tree = readKitTree(work);
  const verdict = checkKitTree(source, commit, tree);
  if (!verdict.ok) throw new Refuse(verdict.refusal, verdict.detail);

  const packed = await packTree(deps, dir, work, tree, verdict, isExpired);
  const check: KitCheck = { commit, source: { name: verdict.sourceName, location: source.repo }, packages: verdict.packages, ...packed };
  settle(deps, dir, check);

  const notes = [
    ...(gitlinks.length === 0 ? [] : [`Left out: ${gitlinks.length} submodule${gitlinks.length === 1 ? '' : 's'} (${gitlinks.slice(0, 5).map(showablePath).join(', ')}${gitlinks.length > 5 ? ', …' : ''}) are not fetched.`]),
    ...(verdict.detail === null ? [] : [verdict.detail]),
  ];
  return { t: 'kit.state', installId, state: 'ended', refusal: null, detail: notes.length === 0 ? null : sayable(notes.join(' ')), check };
}
