// The server suite's per-run temp parent (#316): one `ccrc-testrun-XXXXXX` directory per vitest run, every
// fixture inside it, removed at teardown, on a signal, or by the next run under the same TMPDIR.
//
// WHY THIS FILE EXISTS. Before it, only hooks inside the WORKER processes removed fixtures, and nothing that
// outlives a killed worker owned them. Measured on a Mac: `timeout 25 vitest run test/ccrc-doctor-codex.test.ts` under
// a scratch TMPDIR left 11 entries and 15 MB behind (rc 124), and #316 counted 1,551 directories and 5.74 GiB
// from five timed-out shards in one morning. A killed run is the ordinary case on a box that runs this suite
// under `timeout`, Ctrl-C, a tmux hangup and the OOM killer.
//
// WHAT IS PINNED HERE, by group:
//   - `probeRun`: the six verdicts a later run reads off a run directory, never folded into one another. Each is
//     produced by a REAL owner (a bare `node` child that called `openRun`), killed or stopped as the case says.
//   - `condemn`: rename first, then remove; a second actor gets `gone`; a failure is reported, never thrown.
//   - `reapRuns`: what the NEXT run removes — only a run-named, real, own directory whose owner is dead (or
//     absent) and that has been quiet for the window, through any spelling of the base, never throwing.
//   - `armSignals`: the main process's own collector on SIGTERM, SIGINT, SIGHUP and `exit` — persistent, so a
//     second SIGTERM mid-removal cannot kill it, always exiting 128+n, and gone again once disarmed.
//   - The wiring (T1): THIS run is inside its own run directory, whose owner answers.
//   - End to end (T5): a real nested vitest under the `globalSetup` DERIVED from `vitest.config.ts`, killed every
//     way a run is killed, and refused under a TMPDIR too long for a socket.
//   - A TMPDIR inside a work tree (T7, D-6636): the run's parent moves to `CCRC_SESSION_TMPDIR` when that is outside
//     every tree, else to `/tmp`, nothing is created inside the tree, and a TMPDIR outside a tree is unchanged.
//   - `setup()` and its teardown (T6), in a bare `node` child: a run removed under it says so, a run whose rename
//     failed is left collectible, an inherited refusal is dropped, and a malformed quiet window keeps the default.
//   - The short root (T8, the host-pairing control-path spec's section 2.4): each run also opens `ccrcs-XXXXXX` under
//     the real `/tmp` at 0700, which teardown and the arm remove with the run; each reap takes only its own anchored
//     name; and `mkShortTmp` makes `<root>/<prefix><n>` there, or throws when the run has none.
//
// Every process signalled is one this file started. `afterEach` signals a straggler only through the handle Node
// keeps for it, which is inert once the child has exited, so a reused pid is never hit — or, for a detached
// group, by the group id its leader was given. A case signals by pid only a child it has just seen running (it
// printed its line, or T2d's grandchild measured alive a line earlier). Socket bases live under a
// short `/tmp/ccrc-rt-XXXXXX` — a `mkTmp` path is too long for `sun_path` on macOS (104 bytes), the same reason
// `delegation-rig.test.ts` uses a short `/tmp` base — and each is removed after its test.
import { describe, it, expect, afterEach } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import type { Readable } from 'node:stream';
import {
  chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync,
  rmdirSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import type { Server } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  DEAD_SUFFIX, RUN_DIR_ENV, RUN_OWNER, RUN_PREFIX, RUN_QUIET_ENV, RUN_QUIET_S, RUN_REFUSED_ENV, RUN_SOCKET,
  RUN_SUN_PATH_MAX, RUN_TMP, SHORT_BASE, SHORT_DIR_ENV, SHORT_NAME_RE, SHORT_PREFIX, SHORT_REFUSED_ENV, condemn, condemnOwned, openRun,
  probeRun, reapRuns, removeOwnedDir,
} from './run-tmp.globalsetup.mjs';
import { mkShortTmp, mkTmp, removeTmpFixtures, removeTmpFixturesSince, tmpMark } from './tmpHelpers.js';
import { platformDeadline } from './timeScale.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MOD_URL = pathToFileURL(path.join(here, 'run-tmp.globalsetup.mjs')).href;
const isRoot = process.getuid?.() === 0;

/** Every child this file started. `afterEach` SIGKILLs the ones still running; nothing else is ever signalled. */
const spawned: ChildProcess[] = [];
/** The ones started `detached: true`, each the leader of a process group of its own. */
const groups: ChildProcess[] = [];
const bases: string[] = [];

const running = (c: ChildProcess): boolean => c.exitCode === null && c.signalCode === null;

/** Signal a group this file made: the group (which outlives its leader while orphan workers run in it), and the
 *  leader through its handle. Refuses anything that could be pid 0, 1 or a typo. */
function killGroup(c: ChildProcess, signal: NodeJS.Signals): void {
  const pid = c.pid;
  if (pid === undefined || !Number.isInteger(pid) || pid <= 1) throw new Error(`killGroup refuses pid ${pid}`);
  try { process.kill(-pid, signal); } catch { /* the group is empty */ }
  if (running(c)) c.kill(signal);
}

afterEach(() => {
  for (const c of groups.splice(0)) killGroup(c, 'SIGKILL');
  for (const c of spawned.splice(0)) {
    if (running(c)) { c.kill('SIGCONT'); c.kill('SIGKILL'); }
  }
  for (const b of bases.splice(0)) rmSync(b, { recursive: true, force: true });
});

/** A short socket base, real-pathed (macOS's `/tmp` is a link to `/private/tmp`), removed after the test. */
function socketBase(): string {
  const b = realpathSync(mkdtempSync('/tmp/ccrc-rt-'));
  bases.push(b);
  return b;
}

type Exit = { code: number | null; signal: NodeJS.Signals | null };

/** The first line a child prints, as JSON — or a rejection naming its exit when it dies first. `exit` settles on the
 *  child's `close`: `exit` itself can come before the data event of a line the child did print. */
function firstJsonLine<T>(out: Readable, exit: Promise<Exit>): Promise<T> {
  return new Promise((resolve, reject) => {
    let buf = '';
    out.setEncoding('utf8');
    out.on('data', (d: string) => {
      buf += d;
      const nl = buf.indexOf('\n');
      if (nl >= 0) resolve(JSON.parse(buf.slice(0, nl)) as T);
    });
    void exit.then((e) => reject(new Error(`the child exited before it printed a line: ${JSON.stringify(e)}`)));
  });
}

/** A child that idles; its own clock ends it if every kill below were somehow missed. */
const IDLE_SRC = 'setInterval(() => {}, 1000); setTimeout(() => process.exit(0), 120000);';

interface Owner { pid: number; run: string; childPid?: number; exit: Promise<Exit> }

/** A real run owner: a bare `node` child that calls `openRun(base)` and idles. With `forkChild` it also starts
 *  a child of its own over an `ipc` slot, the way vitest forks its workers, to show the listening socket is not
 *  inherited. */
async function startOwner(base: string, opts: { forkChild?: boolean; prefix?: string } = {}): Promise<Owner> {
  const src = [
    "import { spawn } from 'node:child_process';",
    `import { openRun } from ${JSON.stringify(MOD_URL)};`,
    'const o = await openRun(process.argv[1], process.argv[2] || undefined);',
    opts.forkChild
      ? `const childPid = spawn(process.execPath, ['-e', ${JSON.stringify(IDLE_SRC)}], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }).pid;`
      : 'const childPid = undefined;',
    'console.log(JSON.stringify({ run: o.run, refused: o.refused, childPid }));',
    IDLE_SRC,
  ].join('\n');
  const c = spawn(process.execPath, ['--input-type=module', '-e', src, base, opts.prefix ?? ''], { stdio: ['ignore', 'pipe', 'inherit'] });
  spawned.push(c);
  const exit = new Promise<Exit>((r) => c.once('close', (code, signal) => r({ code, signal })));
  const line = await firstJsonLine<{ run?: string; refused?: string; childPid?: number }>(c.stdout!, exit);
  expect(line.refused, 'the owner\'s openRun refused').toBeUndefined();
  return { pid: c.pid!, run: line.run!, childPid: line.childPid, exit };
}

async function killOwner(o: Owner): Promise<void> {
  process.kill(o.pid, 'SIGKILL');
  await o.exit;
}

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

describe('probeRun — six verdicts, never folded', () => {
  it('T2a: a live owner answers live', async () => {
    const o = await startOwner(socketBase());
    expect(await probeRun(o.run)).toBe('live');
  });

  it('T2b: a SIGSTOPped owner still answers live — the kernel accepts, the process need not run', async () => {
    // While its listen queue has room, that is: past 128 probes on macOS it reads `dead`, past 512 on Linux
    // `unmeasurable:EAGAIN` (measured) — the module header's KNOWN LIMITATION. One probe is far inside both.
    const o = await startOwner(socketBase());
    process.kill(o.pid, 'SIGSTOP');
    try {
      expect(await probeRun(o.run)).toBe('live');
    } finally {
      process.kill(o.pid, 'SIGCONT');
    }
  });

  it('T2c: a SIGKILLed owner is dead', async () => {
    const o = await startOwner(socketBase());
    await killOwner(o);
    expect(await probeRun(o.run)).toBe('dead');
  });

  it('T2d: dead while a child it forked over ipc is still alive — workers do not inherit the listening fd', async () => {
    const o = await startOwner(socketBase(), { forkChild: true });
    expect(o.childPid, 'the owner printed no child pid').toBeTruthy();
    await killOwner(o);
    try {
      expect(alive(o.childPid!), 'the forked child died with its parent, so this case proves nothing').toBe(true);
      expect(await probeRun(o.run)).toBe('dead');
    } finally {
      // Measured alive just above, and it idles until its own clock ends it: this pid is still the grandchild.
      if (alive(o.childPid!)) process.kill(o.childPid!, 'SIGKILL');
    }
  });

  it('T2e: a connecting socket is authoritative — live even with owner.json gone', async () => {
    const o = await startOwner(socketBase());
    unlinkSync(path.join(o.run, RUN_OWNER));
    expect(await probeRun(o.run)).toBe('live');
  });

  it('T2f: a refusing socket and no owner.json is unowned, not dead', async () => {
    const o = await startOwner(socketBase());
    await killOwner(o);
    unlinkSync(path.join(o.run, RUN_OWNER));
    expect(await probeRun(o.run)).toBe('unowned');
  });

  it('T2g: owner.json present and no socket is unmeasurable, not unowned', async () => {
    const o = await startOwner(socketBase());
    await killOwner(o);
    unlinkSync(path.join(o.run, RUN_SOCKET));
    expect(await probeRun(o.run)).toBe('unmeasurable:ENOENT');
  });

  it('T2h: a regular file where the socket was is exactly not-a-socket, on every platform', async () => {
    // Without the lstat check, macOS says ENOTSOCK and Linux says ECONNREFUSED — which would read as `dead`
    // and be condemned. The exact string is asserted so the case is red on both.
    const o = await startOwner(socketBase());
    await killOwner(o);
    unlinkSync(path.join(o.run, RUN_SOCKET));
    writeFileSync(path.join(o.run, RUN_SOCKET), 'not a socket\n');
    expect(await probeRun(o.run)).toBe('unmeasurable:not-a-socket');
  });

  it('T2i: a spelling too long for sun_path is unmeasurable:EINVAL, never dead; the short spelling still is', async () => {
    const base = socketBase();
    const o = await startOwner(base);
    await killOwner(o);
    const longLink = path.join(base, 'x'.repeat(90));
    symlinkSync(base, longLink);
    const longRun = path.join(longLink, path.basename(o.run));
    expect(Buffer.byteLength(path.join(longRun, RUN_SOCKET))).toBeGreaterThan(RUN_SUN_PATH_MAX);
    expect(await probeRun(longRun)).toBe('unmeasurable:EINVAL');
    expect(await probeRun(o.run)).toBe('dead');
  });

  it('T2j: openRun under a base too long for sun_path refuses with EINVAL and leaves nothing behind', async () => {
    const longBase = path.join(socketBase(), 'x'.repeat(90));
    mkdirSync(longBase);
    const r = await openRun(longBase);
    expect(r).toEqual({ refused: 'EINVAL' });
    expect(readdirSync(longBase), 'the refused run left its directory').toEqual([]);
  });

  it('T2k: the envelope — a socket path of exactly RUN_SUN_PATH_MAX bytes opens and answers; one byte more refuses', async () => {
    // Past `sun_path` Node 24+ fails EINVAL, but Node 22 silently TRUNCATES and binds at the shorter name
    // (measured on Linux, 22.23.3), so the module checks the length itself. This pins that check to the
    // platform's own limit: not one byte stricter, not one byte laxer.
    const root = socketBase();
    const sockBytes = (base: string): number => Buffer.byteLength(path.join(base, `${RUN_PREFIX}XXXXXX`, RUN_SOCKET));
    const padded = (n: number): string => { const b = path.join(root, 'p'.repeat(n)); mkdirSync(b); return b; };
    const exact = padded(RUN_SUN_PATH_MAX - sockBytes(root) - 1);
    expect(sockBytes(exact)).toBe(RUN_SUN_PATH_MAX);
    const r = await openRun(exact);
    expect(r, 'a socket path of exactly the limit was refused').not.toHaveProperty('refused');
    const { run, server } = r as { run: string; server: { close: () => void } };
    try {
      expect(await probeRun(run)).toBe('live');
    } finally {
      server.close();
      condemn(run);
    }
    const over = padded(RUN_SUN_PATH_MAX - sockBytes(root));
    expect(sockBytes(over)).toBe(RUN_SUN_PATH_MAX + 1);
    expect(await openRun(over)).toEqual({ refused: 'EINVAL' });
    expect(readdirSync(over)).toEqual([]);
  });

  it('T2l: a listening server that errors LATER keeps its run — the refusal handler goes once listening', async () => {
    // A `net.Server` emits `error` after `listen` when `accept` fails (EMFILE or ENFILE past libuv's reserve fd,
    // ENOMEM, ENOBUFS). The handler `openRun` registers for `listen` itself answers with a refusal, and a refusal
    // removes the run, so left registered it would delete a live run's whole TMPDIR mid-run.
    const r = await openRun(socketBase());
    expect(r, 'openRun refused').not.toHaveProperty('refused');
    const { run, server } = r as { run: string; server: Server };
    try {
      server.emit('error', Object.assign(new Error('accept failed'), { code: 'EMFILE', syscall: 'accept' }));
      expect(existsSync(run), 'an error after listen removed the live run').toBe(true);
      expect(await probeRun(run)).toBe('live');
    } finally {
      server.close();
      condemn(run);
    }
  });
});

describe('condemn', () => {
  it('C1: renames, then removes a directory with content', () => {
    const dir = path.join(mkTmp('ccrc-runtmp-condemn-'), 'run');
    mkdirSync(path.join(dir, RUN_TMP), { recursive: true });
    writeFileSync(path.join(dir, RUN_TMP, 'f'), 'x');
    expect(condemn(dir)).toBe('removed');
    expect(existsSync(dir)).toBe(false);
    expect(existsSync(dir + DEAD_SUFFIX)).toBe(false);
  });

  it('C2: a second condemn of the same directory is gone, not an error — two reapers race on the rename', () => {
    const dir = path.join(mkTmp('ccrc-runtmp-condemn-'), 'run');
    mkdirSync(dir);
    expect(condemn(dir)).toBe('removed');
    expect(condemn(dir)).toBe('gone');
  });

  it.skipIf(isRoot)('C3: a removal that fails is reported as left:<code>, after the rename — never thrown', () => {
    const dir = path.join(mkTmp('ccrc-runtmp-condemn-'), 'run');
    const locked = path.join(dir, 'locked');
    mkdirSync(locked, { recursive: true });
    writeFileSync(path.join(locked, 'f'), 'x');
    chmodSync(locked, 0o500);
    try {
      // The code is the platform's: EACCES from Linux's unlink, ENOTEMPTY from Node 26's rm on macOS (measured).
      expect(condemn(dir)).toMatch(/^left:E[A-Z]+$/);
      expect(existsSync(dir), 'the rename did not come first').toBe(false);
      expect(existsSync(dir + DEAD_SUFFIX)).toBe(true);
    } finally {
      if (existsSync(dir + DEAD_SUFFIX)) chmodSync(path.join(dir + DEAD_SUFFIX, 'locked'), 0o700);
      if (existsSync(locked)) chmodSync(locked, 0o700);
    }
    // A `.dead` name is removed as it stands: any later actor finishes the job without probing.
    expect(condemn(dir + DEAD_SUFFIX)).toBe('removed');
    expect(existsSync(dir + DEAD_SUFFIX)).toBe(false);
  });

  it('C4: a .dead name another actor already removed is gone, not removed — the job was not this caller\'s', () => {
    // `rm`'s `force` ignores ENOENT, so without the check a vanished `.dead` read as `removed` and was counted.
    const dir = path.join(mkTmp('ccrc-runtmp-condemn-'), 'run');
    expect(condemn(dir + DEAD_SUFFIX)).toBe('gone');
  });
});

describe('reapRuns — only dead, quiet, ours, by name', () => {
  /** A `now` past the default window, so every dead run made just now is quiet. */
  const later = (): number => Date.now() + (RUN_QUIET_S + 1) * 1000;
  /** A run directory nobody listens on: `mkdtemp` with the run's prefix, plus its `tmp/`. */
  const unowned = (base: string): string => {
    const d = mkdtempSync(path.join(base, RUN_PREFIX));
    mkdirSync(path.join(d, RUN_TMP));
    return d;
  };
  const deadOwner = async (base: string): Promise<string> => {
    const o = await startOwner(base);
    await killOwner(o);
    return o.run;
  };
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const name = (d: string): string => path.basename(d);
  const ctimeOf = (p: string): number => lstatSync(p).ctimeMs;

  it('T3a: a live run is left, as live', async () => {
    const base = socketBase();
    const o = await startOwner(base);
    const r = await reapRuns(base, { now: later() });
    expect(r.left).toContainEqual([name(o.run), 'live']);
    expect(r.removed).toEqual([]);
    expect(existsSync(o.run)).toBe(true);
  });

  it('T3b: a dead, quiet run is removed — the directory and any .dead twin', async () => {
    const base = socketBase();
    const run = await deadOwner(base);
    const r = await reapRuns(base, { now: later() });
    expect(r.removed).toEqual([[name(run), 'dead:removed']]);
    expect(existsSync(run) || existsSync(run + DEAD_SUFFIX)).toBe(false);
  });

  it('T3c: a dead run that is not yet quiet is left — orphan workers outlive their main process', async () => {
    const base = socketBase();
    const run = await deadOwner(base);
    const r = await reapRuns(base, { now: Date.now() });
    expect(r.left).toEqual([[name(run), 'dead:not-quiet']]);
    expect(existsSync(run)).toBe(true);
  });

  it('T3d: an unowned run is removed once quiet, and a fresh one — a run still being made — is left', async () => {
    const base = socketBase();
    const old = unowned(base);
    await sleep(1100);
    const fresh = unowned(base);
    const r = await reapRuns(base, { now: ctimeOf(path.join(fresh, RUN_TMP)) + 500, quietS: 1 });
    expect(r.removed).toEqual([[name(old), 'unowned:removed']]);
    expect(r.left).toEqual([[name(fresh), 'unowned:not-quiet']]);
    expect(existsSync(fresh)).toBe(true);
  });

  it('T3e: a .dead directory is an interrupted removal and is finished without probing', () => {
    // It carries an owner.json and no socket, which a probe would call `unmeasurable:ENOENT` and leave forever.
    const base = socketBase();
    const dead = path.join(base, `${RUN_PREFIX}abcdef${DEAD_SUFFIX}`);
    mkdirSync(path.join(dead, RUN_TMP), { recursive: true });
    writeFileSync(path.join(dead, RUN_OWNER), '{}\n');
    writeFileSync(path.join(dead, RUN_TMP, 'f'), 'x');
    return reapRuns(base, { now: later() }).then((r) => {
      expect(r.removed).toEqual([[name(dead), 'dead-suffix:removed']]);
      expect(existsSync(dead)).toBe(false);
    });
  });

  it('T3f: a symlink named like a run is left, and so is everything it points at', async () => {
    const base = socketBase();
    const victim = mkTmp('ccrc-runtmp-victim-');
    writeFileSync(path.join(victim, 'keep'), 'not the reaper\'s\n');
    const link = path.join(base, `${RUN_PREFIX}abcdef`);
    symlinkSync(victim, link);
    const r = await reapRuns(base, { now: later() });
    expect(r.left).toEqual([[name(link), 'not-a-directory']]);
    expect(lstatSync(link).isSymbolicLink(), 'the link itself was moved').toBe(true);
    expect(existsSync(path.join(victim, 'keep')), 'the reaper followed the link').toBe(true);
  });

  it('T3g: a directory another uid owns is left, whatever its verdict would be', async () => {
    const base = socketBase();
    const run = await deadOwner(base);
    const loose = unowned(base);
    const dead = path.join(base, `${RUN_PREFIX}abcdef${DEAD_SUFFIX}`);
    mkdirSync(dead);
    const r = await reapRuns(base, { now: later(), uid: process.getuid!() + 1 });
    expect(r.removed).toEqual([]);
    expect(r.left).toEqual([run, loose, dead].map((d) => [name(d), 'foreign-uid']).sort());
    for (const d of [run, loose, dead]) expect(existsSync(d), d).toBe(true);
  });

  it('T3h: a name that only STARTS like a run is not the reaper\'s — `mkTmp(\'ccrc-testrun-signals-\')` shapes', async () => {
    const base = socketBase();
    const near = path.join(base, `${RUN_PREFIX}signals-abcdef`);
    mkdirSync(near);
    const r = await reapRuns(base, { now: later() });
    expect(r).toEqual({ removed: [], left: [] });
    expect(existsSync(near)).toBe(true);
  });

  it('T3i: quiet is measured on tmp/ as well as the run dir — a worker still writing keeps its run', async () => {
    const base = socketBase();
    const run = await deadOwner(base);
    await sleep(1100);
    mkdirSync(path.join(run, RUN_TMP, 'x'));
    const tmpCtime = ctimeOf(path.join(run, RUN_TMP));
    expect(tmpCtime - ctimeOf(run), 'the run dir itself must be quiet for this case to mean anything').toBeGreaterThan(1000);
    const r = await reapRuns(base, { now: tmpCtime + 500, quietS: 1 });
    expect(r.left).toEqual([[name(run), 'dead:not-quiet']]);
    expect(existsSync(run)).toBe(true);
  });

  it.skipIf(isRoot)('T3j: a removal that fails is left:<errno>, and the walk goes on to the next entry', async () => {
    const base = socketBase();
    const stuck = path.join(base, `${RUN_PREFIX}lockdd${DEAD_SUFFIX}`);
    const locked = path.join(stuck, 'locked');
    mkdirSync(locked, { recursive: true });
    writeFileSync(path.join(locked, 'f'), 'x');
    chmodSync(locked, 0o500);
    try {
      const run = await deadOwner(base);
      const r = await reapRuns(base, { now: later() });
      expect(r.left).toEqual([[name(stuck), expect.stringMatching(/^left:E[A-Z]+$/)]]);
      expect(r.removed).toEqual([[name(run), 'dead:removed']]);
    } finally {
      chmodSync(locked, 0o700);
    }
  });

  describe('T3k: through another spelling of the base, a dead run is removed and a live one left', () => {
    // The fleet reaches one directory by more than one path (a bind mount, a volume mounted whole). A reaper
    // that insisted the path it was given be the CANONICAL one would skip every run it reached another way.
    const reapThrough = async (spell: (base: string) => string): Promise<void> => {
      const base = socketBase();
      const live = await startOwner(base);
      const dead = await deadOwner(base);
      const r = await reapRuns(spell(base), { now: later() });
      expect(r.removed).toEqual([[name(dead), 'dead:removed']]);
      expect(r.left).toEqual([[name(live.run), 'live']]);
      expect(existsSync(dead)).toBe(false);
      expect(existsSync(live.run)).toBe(true);
    };

    it('a symlink to the base', async () => {
      const alias = path.join(socketBase(), 'b');
      await reapThrough((base) => { symlinkSync(base, alias); return alias; });
    });

    const DATA = '/System/Volumes/Data';
    it.skipIf(process.platform !== 'darwin' || !existsSync(path.join(DATA, 'private', 'tmp')))(
      'macOS: the /System/Volumes/Data firmlink (same dev and ino; realpath does not unify the two)', async () => {
        await reapThrough((base) => path.join(DATA, base));
      });

    const canUnshare = process.platform === 'linux' && spawnSync('unshare', ['-Urm', 'true']).status === 0;
    it.skipIf(!canUnshare)('Linux: a bind mount (unshare -Urm, mount --bind) — skipped where user namespaces are refused', async () => {
      const base = socketBase();
      const alt = socketBase();
      const live = await startOwner(base);
      const dead = await deadOwner(base);
      // Inside the namespace this uid is root and so is every file it owns, which is the reaper's own default.
      const src = [
        `import { reapRuns } from ${JSON.stringify(MOD_URL)};`,
        'console.log(JSON.stringify(await reapRuns(process.argv[1], { now: Number(process.argv[2]) })));',
      ].join('\n');
      const r = spawnSync('unshare', ['-Urm', 'sh', '-c',
        'mount --bind "$0" "$1" && exec "$2" --input-type=module -e "$3" "$1" "$4"',
        base, alt, process.execPath, src, String(later())], { encoding: 'utf8', timeout: 30_000 });
      expect(r.status, r.stderr).toBe(0);
      const out = JSON.parse(r.stdout) as { removed: string[][]; left: string[][] };
      expect(out.removed).toEqual([[name(dead), 'dead:removed']]);
      expect(out.left).toEqual([[name(live.run), 'live']]);
      expect(existsSync(dead)).toBe(false);
      expect(existsSync(live.run)).toBe(true);
    });
  });

  it.skipIf(isRoot)('T3l: an entry that throws is recorded as error:<code>, each one, and the call still resolves', async () => {
    // `condemn` and `probeRun` never throw, so the throw an entry can raise is its own lstat: a base that can be
    // listed but not searched (0400) raises it for every entry. Two, so a single outer `try` is red too.
    const base = socketBase();
    const a = unowned(base);
    const b = unowned(base);
    chmodSync(base, 0o400);
    try {
      const r = await reapRuns(base, { now: later() });
      expect(r.removed).toEqual([]);
      expect(r.left).toEqual([a, b].map((d) => [name(d), 'error:EACCES']).sort());
    } finally {
      chmodSync(base, 0o700);
    }
  });

  it('T3m: an unmeasurable verdict is never condemned, however quiet', async () => {
    // (a) A LIVE owner read through a spelling of its base too long to connect: `unmeasurable:EINVAL`. setup()
    // reaps before it opens, so a too-long base is walked even by the run that then refuses.
    const base = socketBase();
    const live = await startOwner(base);
    const longLink = path.join(base, 'x'.repeat(90));
    symlinkSync(base, longLink);
    expect(await reapRuns(longLink, { now: later() })).toEqual({ removed: [], left: [[name(live.run), 'unmeasurable:EINVAL']] });
    expect(existsSync(live.run), 'a live run was condemned on an unmeasurable verdict').toBe(true);
    // (b) A dead owner whose socket is now a regular file: `unmeasurable:not-a-socket`.
    const base2 = socketBase();
    const run = await deadOwner(base2);
    unlinkSync(path.join(run, RUN_SOCKET));
    writeFileSync(path.join(run, RUN_SOCKET), 'not a socket\n');
    expect(await reapRuns(base2, { now: later() })).toEqual({ removed: [], left: [[name(run), 'unmeasurable:not-a-socket']] });
    expect(existsSync(run)).toBe(true);
  });

  it('T3n: an entry another actor removes mid-walk is gone — neither an error nor counted as reaped', async () => {
    // `reapRuns` lists, then runs synchronously up to its first await, the live run's connect; the removal below
    // therefore lands between the listing and the later entry's lstat, every time.
    const base = socketBase();
    const live = await startOwner(base);
    const vanishing = path.join(base, `${RUN_PREFIX}zzzzzz`);
    mkdirSync(path.join(vanishing, RUN_TMP), { recursive: true });
    expect(name(live.run) < name(vanishing), 'the vanishing entry must sort after the live one').toBe(true);
    const pending = reapRuns(base, { now: later() });
    rmSync(vanishing, { recursive: true });
    expect(await pending).toEqual({ removed: [], left: [[name(live.run), 'live'], [name(vanishing), 'gone']] });
  });

  it('T3o: quiet is measured by ctime — an mtime set into the past (utimes, tar -x, cp -p) does not make a run quiet', async () => {
    const base = socketBase();
    const run = await deadOwner(base);
    const past = new Date(Date.now() - 3_600_000);
    utimesSync(run, past, past);
    utimesSync(path.join(run, RUN_TMP), past, past);
    expect(lstatSync(run).mtimeMs, 'the mtime was not rewound, so this case proves nothing').toBeLessThan(Date.now() - 3_000_000);
    const r = await reapRuns(base, { now: Date.now() + 500, quietS: 60 });
    expect(r.left).toEqual([[name(run), 'dead:not-quiet']]);
    expect(existsSync(run)).toBe(true);
  });
});

describe('armSignals — a persistent arm that collects the run and always exits', () => {
  // The harness child disarms BEFORE it prints the run, never after: a SIGTERM that arrives between the print
  // and the disarm is caught by libuv and then dropped once the last listener goes, and the child hangs
  // (measured). Every child also has a 15 s kill-after watchdog, so a mutant that never exits reads as SIGKILL.
  type Variant = 'wait' | 'slowexit' | 'throw' | 'disarm' | 'noarm' | 'failed' | 'sameturn';
  interface Armed { child: ChildProcess; pid: number; run: string; exit: Promise<Exit> }

  async function armed(base: string, variant: Variant): Promise<Armed> {
    const src = [
      `import * as m from ${JSON.stringify(MOD_URL)};`,
      'const o = await m.openRun(process.argv[1]);',
      // T4d's child only: its exit is deferred 3 s by wrapping `process.exit` (the arm itself is untouched), so
      // the window between the first SIGTERM being handled and the exit is wide whatever the load. The arguments
      // are passed on as given: `process.exit(undefined)` is not `process.exit()`, and would exit 0 (measured).
      variant === 'slowexit'
        ? 'const realExit = process.exit.bind(process); process.exit = (...a) => { setTimeout(() => realExit(...a), 3000); };'
        : '',
      variant === 'noarm' ? '' : 'const disarm = m.armSignals(o.run);',
      variant === 'disarm' ? 'disarm();' : '',
      // T4h's children: the exit code a run has by the time the signal lands, and the one its own ending writes in the
      // signal's turn. vitest does the second when a group signal kills a worker: a worker's death ends the run, exit 1.
      variant === 'failed' ? 'process.exitCode = 1;' : '',
      variant === 'sameturn' ? "process.on('SIGHUP', () => { process.exitCode = 1; });" : '',
      'console.log(JSON.stringify({ run: o.run }));',
      variant === 'throw' ? "setTimeout(() => { throw new Error('a crash of the main process'); }, 50);" : '',
      IDLE_SRC,
    ].join('\n');
    const c = spawn(process.execPath, ['--input-type=module', '-e', src, base], { stdio: ['ignore', 'pipe', 'pipe'] });
    spawned.push(c);
    let stderr = '';
    c.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
    const watchdog = setTimeout(() => { try { c.kill('SIGKILL'); } catch { /* gone */ } }, 15_000);
    const exit = new Promise<Exit>((r) => c.once('close', (code, signal) => { clearTimeout(watchdog); r({ code, signal }); }));
    const line = await firstJsonLine<{ run: string }>(c.stdout!, exit)
      .catch((e: Error) => { throw new Error(`${e.message}\n--- child stderr ---\n${stderr}`); });
    return { child: c, pid: c.pid!, run: line.run, exit };
  }

  const clean = (run: string): boolean => !existsSync(run) && !existsSync(run + DEAD_SUFFIX);

  it('T4a: SIGTERM collects the run and exits 143', async () => {
    const a = await armed(socketBase(), 'wait');
    process.kill(a.pid, 'SIGTERM');
    expect(await a.exit).toEqual({ code: 143, signal: null });
    expect(clean(a.run)).toBe(true);
  });

  it('T4b: SIGINT collects the run and exits 130', async () => {
    const a = await armed(socketBase(), 'wait');
    process.kill(a.pid, 'SIGINT');
    expect(await a.exit).toEqual({ code: 130, signal: null });
    expect(clean(a.run)).toBe(true);
  });

  it('T4c: SIGHUP — vitest installs no handler for it — collects the run and exits 129', async () => {
    const a = await armed(socketBase(), 'wait');
    process.kill(a.pid, 'SIGHUP');
    expect(await a.exit).toEqual({ code: 129, signal: null });
    expect(clean(a.run)).toBe(true);
  });

  it('T4d: a second SIGTERM after the first was handled (GNU timeout\'s shape) cannot take the default action', async () => {
    // GNU timeout signals its child, then the child's group, so main gets SIGTERM twice. Two sent back to back
    // merge into one pending signal, which a `once` arm passes (measured); the real window — the first handler's
    // `rm` — is a few milliseconds on Linux, too narrow to hit reliably under load. So
    // this child defers its exit 3 s, and the second SIGTERM goes once the first has been handled: the run
    // renamed away, the child still running.
    const a = await armed(socketBase(), 'slowexit');
    process.kill(a.pid, 'SIGTERM');
    const t0 = Date.now();
    while (existsSync(a.run) && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 2));
    expect(existsSync(a.run), 'the first SIGTERM was never handled').toBe(false);
    expect(running(a.child), 'the child exited before the second signal, so this case proves nothing').toBe(true);
    process.kill(a.pid, 'SIGTERM');
    expect(await a.exit).toEqual({ code: 143, signal: null });
    expect(clean(a.run)).toBe(true);
  });

  it.each(['failed', 'sameturn'] as const)('T4h (%s): the signal decides the exit code, whatever the run had or writes in the same turn', async (variant) => {
    // Measured in CI: a group SIGHUP, the worker dead of it, and vitest's own ending inside the arm's old 1 ms exit
    // timer: exit 1, and teardown blaming another actor for the run the arm had just collected.
    const a = await armed(socketBase(), variant);
    process.kill(a.pid, 'SIGHUP');
    expect(await a.exit).toEqual({ code: 129, signal: null });
    expect(clean(a.run)).toBe(true);
  });

  it('T4e: a crash of the main process collects the run through the exit listener', async () => {
    const a = await armed(socketBase(), 'throw');
    expect(await a.exit).toEqual({ code: 1, signal: null });
    expect(clean(a.run)).toBe(true);
  });

  it('T4f: once disarmed, a SIGTERM takes its default action and leaves the run alone', async () => {
    const a = await armed(socketBase(), 'disarm');
    process.kill(a.pid, 'SIGTERM');
    expect(await a.exit).toEqual({ code: null, signal: 'SIGTERM' });
    expect(existsSync(a.run)).toBe(true);
  });

  it('T4g: the positive control — a run that was never armed is left by a SIGTERM', async () => {
    // Without it, T4a's "clean" would also be the reading if the harness removed the run some other way.
    const a = await armed(socketBase(), 'noarm');
    process.kill(a.pid, 'SIGTERM');
    expect(await a.exit).toEqual({ code: null, signal: 'SIGTERM' });
    expect(existsSync(a.run)).toBe(true);
  });
});

describe('removeOwnedDir — vitest\'s tmpDir on a signal (D-6623)', () => {
  it('T5g: a directory goes, a symbolic link at the path is left and never followed, absent is fine', () => {
    const base = socketBase();
    const dir = path.join(base, 'd');
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'f'), 'x');
    removeOwnedDir(dir);
    expect(existsSync(dir)).toBe(false);
    const victim = path.join(base, 'victim');
    mkdirSync(victim);
    writeFileSync(path.join(victim, 'keep'), 'x');
    const link = path.join(base, 'link');
    symlinkSync(victim, link);
    removeOwnedDir(link);
    expect(existsSync(path.join(victim, 'keep')), 'the link was followed').toBe(true);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    removeOwnedDir(path.join(base, 'absent'));
    removeOwnedDir(victim, -2);
    expect(existsSync(path.join(victim, 'keep')), 'a foreign-uid directory was removed').toBe(true);
  });
});

describe('this run is wired (T1)', () => {
  it('runs inside its own run directory, and that directory\'s owner answers', async () => {
    const refused = process.env[RUN_REFUSED_ENV];
    expect(refused, `the per-run temp dir was refused (${refused}); EINVAL means this TMPDIR is too long for a unix `
      + 'socket (sun_path) — see the header of test/run-tmp.globalsetup.mjs').toBeUndefined();
    const run = process.env[RUN_DIR_ENV];
    expect(run, 'no run directory: test/run-tmp.globalsetup.mjs is not wired as globalSetup in vitest.config.ts')
      .toBeTruthy();
    expect(realpathSync(tmpdir())).toBe(path.join(run!, RUN_TMP));
    expect(mkTmp('ccrc-runtmp-wire-').startsWith(path.join(run!, RUN_TMP) + path.sep)).toBe(true);
    expect(await probeRun(run!)).toBe('live');
  });
});

describe('end to end: a nested real vitest under the real globalSetup (T5)', () => {
  // `agent/test/contain-path.test.ts`'s idiom: the child runs whatever `vitest.config.ts` ACTUALLY names, read
  // from its text, so unwiring the entry reds every case here instead of quietly narrowing what they cover.
  //
  // THE NESTED RUN'S DEADLINES (D-8398), Linux's numbers, read through `platformDeadline` so macOS gets its own:
  // the case (120 s), the watchdog that kills a nested run (90 s), the wait for its first record (60 s), a state
  // wait (30 s), the fixture's own test clock (60 s) and its `sleep` mode (30 s), which must outlast the record
  // and the signal that follows it (T5d). Every one scales by the same factor, so their order holds on both.
  const CASE_MS = platformDeadline(120_000);
  const WATCHDOG_MS = platformDeadline(90_000);
  const RECORD_WAIT_MS = platformDeadline(60_000);
  const UNTIL_MS = platformDeadline(30_000);
  const FX_TEST_MS = platformDeadline(60_000);
  const FX_SLEEP_MS = platformDeadline(30_000);
  const serverRoot = path.resolve(here, '..');
  const VITEST = path.resolve(path.dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');

  const globalSetupEntries = (): string[] => {
    const cfg = readFileSync(path.join(serverRoot, 'vitest.config.ts'), 'utf8')
      .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    const m = /globalSetup:\s*\[([^\]]*)\]/.exec(cfg);
    expect(m, 'globalSetup is not wired in vitest.config.ts').toBeTruthy();
    const files = [...m![1]!.matchAll(/'([^']+)'/g)].map((x) => path.resolve(serverRoot, x[1]!));
    expect(files.length, 'globalSetup names no files').toBeGreaterThan(0);
    return files;
  };

  /** The fixture test: makes a fixture the raw way (`mkdtemp` under `tmpdir()`), records what the run handed
   *  its worker, then does what `FX_MODE` says. */
  const FX_TEST = [
    "import { appendFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync } from 'node:fs';",
    "import { tmpdir } from 'node:os';",
    "import path from 'node:path';",
    'const env = process.env;',
    "it('records its run, then does what FX_MODE says', async () => {",
    "  mkdtempSync(path.join(tmpdir(), 'ccrc-fx-'));",
    '  appendFileSync(env.FX_RECORD, JSON.stringify({ pid: process.pid, tmpdir: tmpdir(),',
    `    runDir: env[${JSON.stringify(RUN_DIR_ENV)}], refused: env[${JSON.stringify(RUN_REFUSED_ENV)}],`,
    `    short: env[${JSON.stringify(SHORT_DIR_ENV)}],`,
    '    baseListing: readdirSync(env.FX_BASE) }) + "\\n");',
    // A case that fails after making a fixture in the short root: teardown must still remove that root.
    "  if (env.FX_MODE === 'fail-short') {",
    `    mkdirSync(path.join(env[${JSON.stringify(SHORT_DIR_ENV)}], 'fx0'));`,
    "    throw new Error('a failing case');",
    '  }',
    '  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));',
    `  if (env.FX_MODE === 'sleep') await sleep(${FX_SLEEP_MS});`,
    `  if (env.FX_MODE === 'untilquiet') await sleep(lstatSync(path.join(env.FX_DEAD, ${JSON.stringify(RUN_TMP)})).ctimeMs`,
    '    + Number(env.FX_Q) * 1000 + 500 - Date.now());',
    "  if (env.FX_MODE === 'die') process.kill(process.pid, 'SIGKILL');",
    '});',
    '',
  ].join('\n');

  interface Record { pid: number; tmpdir: string; runDir?: string; refused?: string; short?: string; baseListing: string[] }
  interface Nested { child: ChildProcess; pid: number; fx: string; exit: Promise<Exit>; output: () => string }

  /** A PLAIN-OBJECT config (it lives outside the package, so it may import nothing) naming the real
   *  `globalSetup` by absolute path, one fixture test, and a record file. */
  function fixture(): string {
    const fx = mkTmp('ccrc-runtmp-e2e-');
    // `plant.mjs` runs first and, when FX_PLANT is set, makes vitest's REAL `project.tmpDir` (it may not exist yet) with a
    // file inside and records the path: the arm must remove that very directory on a signal, leaving the base empty.
    writeFileSync(path.join(fx, 'plant.mjs'), [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      'export default function plant(project) {',
      '  if (!process.env.FX_PLANT) return;',
      '  const p = project.tmpDir;',
      "  mkdirSync(p, { recursive: true });",
      "  writeFileSync(p + '/x', 'x');",
      "  writeFileSync(process.env.FX_RECORD + '.planted', p);",
      '}',
      '',
    ].join('\n'));
    const config = { test: { globals: true, include: ['*.fx.test.mjs'], testTimeout: FX_TEST_MS,
      globalSetup: [path.join(fx, 'plant.mjs'), ...globalSetupEntries()] } };
    writeFileSync(path.join(fx, 'vitest.config.mjs'), `export default ${JSON.stringify(config)};\n`);
    writeFileSync(path.join(fx, 'run.fx.test.mjs'), FX_TEST);
    return fx;
  }

  /** A nested `vitest run` under `base` as its TMPDIR, in a process group of its own. THIS process runs under the
   *  outer run, so the run's env names are deleted unless a case sets them — inherited, they would point the
   *  child's reading at the outer run. */
  function nested(base: string, mode: string, extra: { [k: string]: string } = {}): Nested {
    const fx = fixture();
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const k of [RUN_DIR_ENV, RUN_REFUSED_ENV, RUN_QUIET_ENV, SHORT_DIR_ENV, SHORT_REFUSED_ENV]) delete env[k];
    Object.assign(env, { TMPDIR: base, CI: '1', FX_BASE: base, FX_RECORD: path.join(fx, 'record.jsonl'), FX_MODE: mode }, extra);
    const c = spawn(process.execPath, [VITEST, 'run', '--root', fx], { cwd: fx, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    groups.push(c);
    let out = '';
    c.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; });
    c.stderr!.setEncoding('utf8').on('data', (d: string) => { out += d; });
    const watchdog = setTimeout(() => killGroup(c, 'SIGKILL'), WATCHDOG_MS);
    const exit = new Promise<Exit>((r) => c.once('close', (code, signal) => { clearTimeout(watchdog); r({ code, signal }); }));
    return { child: c, pid: c.pid!, fx, exit, output: () => out };
  }

  const records = (n: Nested): Record[] => {
    const f = path.join(n.fx, 'record.jsonl');
    return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record) : [];
  };

  /** The fixture's first record — the moment its worker is inside the run — or a failure naming the output. */
  async function firstRecord(n: Nested): Promise<Record> {
    let done = false;
    void n.exit.then(() => { done = true; });
    const t0 = Date.now();
    while (Date.now() - t0 < RECORD_WAIT_MS) {
      const r = records(n);
      if (r.length > 0) return r[0]!;
      if (done) break;
      await new Promise((res) => setTimeout(res, 50));
    }
    throw new Error(`the nested run wrote no record\n--- nested output ---\n${n.output()}`);
  }

  /** The real `project.tmpDir` the fixture planted, read back from its record; it must sit under the base. */
  const plantedDir = (n: Nested, base: string): string => {
    const p = readFileSync(`${path.join(n.fx, 'record.jsonl')}.planted`, 'utf8');
    expect(p.startsWith(`${base}${path.sep}`), 'vitest\'s tmpDir is not under the base').toBe(true);
    return p;
  };

  const runsIn = (base: string): string[] => readdirSync(base).filter((f) => f.startsWith(RUN_PREFIX));

  /** A process's `ps` state letters, empty once it is gone. */
  const psState = (pid: number): string =>
    spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();

  async function until(ok: () => boolean, failure: string): Promise<void> {
    const t0 = Date.now();
    while (!ok()) {
      if (Date.now() - t0 > UNTIL_MS) throw new Error(failure);
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  /** A run killed the one way no arm can answer: SIGKILL to main, then its orphan workers. */
  async function killedRun(base: string): Promise<string> {
    const n = nested(base, 'sleep');
    const rec = await firstRecord(n);
    process.kill(n.pid, 'SIGKILL');
    await n.exit;
    killGroup(n.child, 'SIGKILL');
    expect(rec.runDir, 'the killed run recorded no run directory').toBeTruthy();
    return rec.runDir!;
  }

  it('T5a: GNU timeout\'s double SIGTERM — main, then its group — exits 143 and leaves nothing', async () => {
    const base = socketBase();
    const n = nested(base, 'sleep', { FX_PLANT: '1' });
    const rec = await firstRecord(n);
    const planted = plantedDir(n, base);
    expect(existsSync(planted), 'the plant never happened, so this case proves nothing').toBe(true);
    process.kill(n.pid, 'SIGTERM');      // GNU timeout signals its child first...
    process.kill(-n.pid, 'SIGTERM');     // ...then its process group: main's second SIGTERM, after vitest's `once`
    expect(await n.exit, n.output()).toEqual({ code: 143, signal: null });
    expect(rec.tmpdir).toMatch(new RegExp(`^${base}/${RUN_PREFIX}[A-Za-z0-9]{6}/${RUN_TMP}$`));
    expect(runsIn(base)).toEqual([]);
    expect(existsSync(planted), 'vitest\'s tmpDir survived the signal').toBe(false);
    expect(readdirSync(base), 'the base is not empty after the signal').toEqual([]);
  }, CASE_MS);

  it('T5b: a worker that dies outright — teardown still collects the fixture it left', async () => {
    const base = socketBase();
    const n = nested(base, 'die');
    const e = await n.exit;
    expect(e.code, n.output()).not.toBe(0);
    expect(e.code).not.toBeNull();
    expect(records(n)[0]?.runDir, 'the fixture never ran inside a run directory').toBeTruthy();
    expect(runsIn(base)).toEqual([]);
  }, CASE_MS);

  it('T5h: a run whose case fails after making a short fixture still removes its own short root at teardown, and only that', async () => {
    // A sibling it did not make (fresh, so never quiet) and the base it lives in must both outlive the run.
    const tmp = realpathSync(SHORT_BASE);
    const sibling = mkdtempSync(path.join(tmp, SHORT_PREFIX));
    try {
      const n = nested(socketBase(), 'fail-short');
      const e = await n.exit;
      expect(e.code, n.output()).toBe(1);
      expect(n.output()).toContain('a failing case');
      const short = records(n)[0]?.short;
      expect(short, 'the fixture never saw a short root').toBeTruthy();
      expect(path.dirname(short!)).toBe(tmp);
      expect(existsSync(short!), 'a failing case left its short root behind').toBe(false);
      expect(existsSync(sibling), 'teardown removed a short root it did not make').toBe(true);
    } finally {
      rmSync(sibling, { recursive: true, force: true });
    }
  }, CASE_MS);

  it('T5c: a run SIGKILLed outright is dead, left by the next run while fresh, and removed once quiet', async () => {
    const base = socketBase();
    const run = await killedRun(base);
    expect(existsSync(run)).toBe(true);
    expect(await probeRun(run)).toBe('dead');
    // The quiet gate's positive control: a run under the default window leaves it.
    const fresh = nested(base, 'pass');
    expect((await fresh.exit).code, fresh.output()).toBe(0);
    expect(records(fresh)[0]?.baseListing).toContain(path.basename(run));
    expect(existsSync(run), 'a dead run younger than the quiet window was reaped').toBe(true);
    // And a run whose window is zero collects it — at SETUP: its worker never sees it.
    const reaping = nested(base, 'pass', { [RUN_QUIET_ENV]: '0' });
    expect((await reaping.exit).code, reaping.output()).toBe(0);
    expect(records(reaping)[0]?.baseListing, 'setup did not reap the quiet dead run').not.toContain(path.basename(run));
    expect(runsIn(base)).toEqual([]);
  }, CASE_MS);

  it('T5d: SIGHUP to the group — a closed terminal or tmux pane — exits 129 and leaves nothing', async () => {
    const base = socketBase();
    const n = nested(base, 'sleep', { FX_PLANT: '1' });
    await firstRecord(n);
    const planted = plantedDir(n, base);
    expect(existsSync(planted), 'the plant never happened, so this case proves nothing').toBe(true);
    process.kill(-n.pid, 'SIGHUP');
    expect(await n.exit, n.output()).toEqual({ code: 129, signal: null });
    expect(runsIn(base)).toEqual([]);
    expect(existsSync(planted), 'vitest\'s tmpDir survived the signal').toBe(false);
    expect(readdirSync(base), 'the base is not empty after the signal').toEqual([]);
  }, CASE_MS);

  it.each([['SIGHUP', 129], ['SIGTERM', 143]] as const)('T5d2: %s to the group while main is busy still exits %i and leaves nothing, whichever of it and the worker\'s death main reads first', async (signal, code) => {
    // What a loaded box does to T5d by chance, done on purpose: main is stopped, so the signal waits while the worker
    // dies of it, and both reach main's loop together once it continues. A dead worker ends the run through vitest's own
    // path (exit code 1, teardown), which the arm must beat, in either order. Measured under load with the arm's old exit
    // timer and first-thing disarm, 20 runs each: SIGHUP exited 1 in 19, SIGTERM in 11, with nothing left behind.
    const base = socketBase();
    const n = nested(base, 'sleep', { FX_PLANT: '1' });
    const rec = await firstRecord(n);
    const planted = plantedDir(n, base);
    expect(existsSync(planted), 'the plant never happened, so this case proves nothing').toBe(true);
    process.kill(n.pid, 'SIGSTOP');
    await until(() => psState(n.pid).startsWith('T'), 'main never stopped');
    process.kill(-n.pid, signal);
    // Nothing reaps the worker while main is stopped, so dead reads as a zombie here.
    await until(() => psState(rec.pid).startsWith('Z'), `the worker did not die of the ${signal}`);
    process.kill(n.pid, 'SIGCONT');
    expect(await n.exit, n.output()).toEqual({ code, signal: null });
    expect(n.output()).not.toContain('already gone at teardown');
    expect(runsIn(base)).toEqual([]);
    expect(existsSync(planted), 'vitest\'s tmpDir survived the signal').toBe(false);
    expect(readdirSync(base), 'the base is not empty after the signal').toEqual([]);
  }, CASE_MS);

  it('T5e: a dead run that is not quiet at setup is reaped at TEARDOWN once it is', async () => {
    // Margin-based, not timing-based: the only requirement is a nested startup under the 8 s window.
    const base = socketBase();
    const dead = await killedRun(base);
    mkdirSync(path.join(dead, RUN_TMP, 'poke'));
    rmdirSync(path.join(dead, RUN_TMP, 'poke'));
    const n = nested(base, 'untilquiet', { [RUN_QUIET_ENV]: '8', FX_Q: '8', FX_DEAD: dead });
    const rec = await firstRecord(n);
    expect(rec.baseListing, 'setup reaped a run that was not yet quiet').toContain(path.basename(dead));
    expect((await n.exit).code, n.output()).toBe(0);
    expect(existsSync(dead), 'teardown did not reap the run once it was quiet').toBe(false);
    expect(runsIn(base)).toEqual([]);
  }, CASE_MS);

  it('T5f: a TMPDIR too long for a socket refuses loudly and keeps today\'s behaviour', async () => {
    const longBase = path.join(socketBase(), 'x'.repeat(90));
    mkdirSync(longBase);
    const n = nested(longBase, 'pass', { [RUN_DIR_ENV]: '/inherited/never' });
    expect((await n.exit).code, n.output()).toBe(0);
    const rec = records(n)[0];
    expect(rec, n.output()).toBeTruthy();
    expect(rec!.tmpdir).toBe(longBase);
    expect(rec!.runDir, 'an inherited run directory survived the refusal').toBeUndefined();
    expect(rec!.refused).toBe('EINVAL');
    expect(n.output()).toContain('ccrc-test: per-run temp dir refused (EINVAL)');
    expect(runsIn(longBase)).toEqual([]);
  }, CASE_MS);
});

describe('setup() and its teardown, in a bare node child (T6)', () => {
  // The `globalSetup` contract without vitest: the child calls the default export under `TMPDIR=base`, does what
  // the case says between setup and teardown, runs the teardown, and prints what setup handed its workers.
  type Between = 'nothing' | 'vanish' | 'block-rename' | 'signal' | 'signal-only' | 'inspect-short'
    | 'link-inside-short' | 'swap-short' | 'swap-short-signal' | 'replace-short' | 'replace-short-signal';
  const SIGNALLED: ReadonlySet<Between> = new Set<Between>(['signal', 'signal-only', 'swap-short-signal', 'replace-short-signal']);
  interface ShortSeen { mode: number; uid: number; verdict: string }
  interface Seen { run?: string; refused?: string; short?: string; shortSeen?: ShortSeen; stderr: string }

  async function setupChild(base: string, between: Between, extra: { [k: string]: string } = {}): Promise<Seen> {
    const src = [
      `import setup, { DEAD_SUFFIX, RUN_DIR_ENV, RUN_REFUSED_ENV, SHORT_DIR_ENV, probeRun } from ${JSON.stringify(MOD_URL)};`,
      "import { lstatSync, mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';",
      "import path from 'node:path';",
      'const teardown = await setup();',
      'const run = process.env[RUN_DIR_ENV];',
      'const refused = process.env[RUN_REFUSED_ENV];',
      'const short = process.env[SHORT_DIR_ENV];',
      // The short root as a worker sees it while the run lives: its mode, its owner and its owner's answer.
      'let shortSeen;',
      between === 'inspect-short'
        ? 'if (short) { const st = lstatSync(short); shortSeen = { mode: st.mode & 0o777, uid: st.uid, verdict: await probeRun(short) }; }'
        : '',
      // Another actor removes this run while it is live (a reaper that read it as dead).
      between === 'vanish' ? 'rmSync(run, { recursive: true, force: true });' : '',
      // A non-empty `<run>.dead` makes teardown's rename fail (ENOTEMPTY or EEXIST), so the run keeps its name.
      between === 'block-rename' ? "mkdirSync(path.join(run + DEAD_SUFFIX, 'x'), { recursive: true });" : '',
      // A signal caught just before teardown: libuv has it, this loop has not read it yet. Printed first: it never returns.
      between === 'signal' ? "console.log(JSON.stringify({ run, refused, short })); process.kill(process.pid, 'SIGHUP');" : '',
      // A link inside the short root, to a directory the case names (FX_VICTIM): teardown must remove the link only.
      between === 'link-inside-short' ? "symlinkSync(process.env.FX_VICTIM, path.join(short, 'out'));" : '',
      // The short root moved aside and a link to FX_VICTIM put at its path, before teardown or before a signal.
      between === 'swap-short' || between === 'swap-short-signal'
        ? "renameSync(short, short + '.moved'); symlinkSync(process.env.FX_VICTIM, short);"
        : '',
      // The short root moved aside and ANOTHER real directory of this uid made at its path, holding a file to keep.
      between === 'replace-short' || between === 'replace-short-signal'
        ? "renameSync(short, short + '.moved'); mkdirSync(short, { mode: 0o700 }); writeFileSync(path.join(short, 'keep'), 'not this run\\'s\\n');"
        : '',
      between === 'swap-short-signal' || between === 'replace-short-signal'
        ? "console.log(JSON.stringify({ run, refused, short })); process.kill(process.pid, 'SIGHUP'); await new Promise((r) => setTimeout(r, 30000));"
        : '',
      // A signal while the run idles, long before any teardown: only the arm can collect what the run made.
      between === 'signal-only'
        ? "console.log(JSON.stringify({ run, refused, short })); process.kill(process.pid, 'SIGHUP'); await new Promise((r) => setTimeout(r, 30000));"
        : '',
      'await teardown();',
      'console.log(JSON.stringify({ run, refused, short, shortSeen }));',
    ].join('\n');
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const k of [RUN_DIR_ENV, RUN_REFUSED_ENV, RUN_QUIET_ENV, SHORT_DIR_ENV, SHORT_REFUSED_ENV]) delete env[k];
    Object.assign(env, { TMPDIR: base }, extra);
    const c = spawn(process.execPath, ['--input-type=module', '-e', src], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    spawned.push(c);
    let out = '';
    let stderr = '';
    c.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; });
    c.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
    const exit = await new Promise<Exit>((r) => c.once('close', (code, signal) => r({ code, signal })));
    expect(exit, stderr).toEqual({ code: SIGNALLED.has(between) ? 129 : 0, signal: null });
    return { ...(JSON.parse(out.trim().split('\n').pop()!) as Omit<Seen, 'stderr'>), stderr };
  }

  it('T6a: a run whose directory another actor removed says so at teardown', async () => {
    // The reaper's known limitation (the module header): on macOS a paused owner reads `dead` once its listen
    // queue is full, so a later run can condemn a live, paused one. Its own teardown is the one place that learns.
    const base = socketBase();
    const seen = await setupChild(base, 'vanish');
    expect(seen.run).toBeTruthy();
    expect(seen.stderr).toContain(`ccrc-test: ${seen.run} was already gone at teardown`);
  });

  it('T6b: a teardown whose rename fails leaves a run a later one collects, as its warning says', async () => {
    // The socket goes whatever teardown does (its close, or Node's handle cleanup at exit), and owner.json with no
    // socket is `unmeasurable:ENOENT`, which no reaper acts on and no report names: the run would leak for good
    // while its warning said "the next run retries". Teardown drops owner.json instead, so the run is `unowned`.
    const base = socketBase();
    const seen = await setupChild(base, 'block-rename');
    expect(seen.stderr).toMatch(new RegExp(`ccrc-test: could not remove ${seen.run} \\(left:E[A-Z]+\\)`));
    expect(existsSync(seen.run!), 'the rename was not blocked, so this case proves nothing').toBe(true);
    expect(await probeRun(seen.run!)).toBe('unowned');
    const r = await reapRuns(base, { now: Date.now() + (RUN_QUIET_S + 1) * 1000 });
    expect(r.removed).toEqual([[path.basename(seen.run!), 'unowned:removed']]);
  });

  it('T6c: a run that inherits a refusal but opens its own parent drops it — and a clean run prints nothing', async () => {
    // Inherited, CCRC_TEST_RUN_REFUSED would reach every worker and turn T1 red with a false EINVAL.
    const base = socketBase();
    const seen = await setupChild(base, 'nothing', { [RUN_REFUSED_ENV]: 'EINVAL' });
    expect(seen.refused, 'an inherited refusal survived a run that opened its own parent').toBeUndefined();
    expect(seen.run).toBeTruthy();
    expect(existsSync(seen.run!)).toBe(false);
    expect(seen.stderr).not.toContain('ccrc-test:');
  });

  it('T6e: a signal caught as teardown starts still exits 128+n: teardown\'s disarm comes last and does not drop it', async () => {
    const base = socketBase();
    const seen = await setupChild(base, 'signal');
    expect(seen.run).toBeTruthy();
    expect(existsSync(seen.run!)).toBe(false);
    expect(readdirSync(base)).toEqual([]);
  });

  it('T6d: a quiet window that is not a whole number of seconds warns and keeps the default — a fresh dead run survives', async () => {
    // `Number('10m')` is NaN, and `now - quietSince < NaN` is never true: the gate would silently turn off.
    const base = socketBase();
    const o = await startOwner(base);
    await killOwner(o);
    const seen = await setupChild(base, 'nothing', { [RUN_QUIET_ENV]: '10m' });
    expect(seen.stderr).toContain(`${RUN_QUIET_ENV}="10m" is not a whole number of seconds; using ${RUN_QUIET_S}`);
    expect(existsSync(o.run), 'a fresh dead run was reaped: the quiet gate was off').toBe(true);
  });

  describe('T7: a TMPDIR inside a work tree is never the run parent (D-6636)', () => {
    /** A fixture work tree under a short base, with `<tree>/a/.tmp-step0` as the agent-chosen TMPDIR. `gitAsFile`
     *  spells `.git` as a linked worktree does. */
    function tree(gitAsFile = false): { root: string; tmp: string } {
      const root = socketBase();
      if (gitAsFile) writeFileSync(path.join(root, '.git'), 'gitdir: /nonexistent\n'); else mkdirSync(path.join(root, '.git'));
      const tmp = path.join(root, 'a', '.tmp-step0');
      mkdirSync(tmp, { recursive: true });
      return { root, tmp };
    }
    const none = { CCRC_SESSION_TMPDIR: '' };

    it('T7a: with CCRC_SESSION_TMPDIR outside every tree, the run parent is built there, and the tree stays empty', async () => {
      const t = tree();
      const session = socketBase();
      const seen = await setupChild(t.tmp, 'nothing', { CCRC_SESSION_TMPDIR: session });
      expect(path.dirname(seen.run!)).toBe(session);
      expect(seen.stderr).toContain(`ccrc-test: TMPDIR ${t.tmp} is inside a work tree; the run's temp moved to ${session}`);
      expect(readdirSync(t.tmp), 'something was created inside the work tree').toEqual([]);
    });

    it('T7b: without it, the run parent is /tmp, and the tree stays empty', async () => {
      const t = tree();
      const seen = await setupChild(t.tmp, 'nothing', none);
      expect(path.dirname(seen.run!)).toBe(realpathSync('/tmp'));
      expect(seen.stderr).toContain(`the run's temp moved to ${realpathSync('/tmp')}`);
      expect(readdirSync(t.tmp)).toEqual([]);
    });

    it('T7c: a CCRC_SESSION_TMPDIR that is itself inside a tree (a .git file counts) is not used', async () => {
      const t = tree(true);
      const inner = path.join(t.root, 'a', 'session');
      mkdirSync(inner);
      const seen = await setupChild(t.tmp, 'nothing', { CCRC_SESSION_TMPDIR: inner });
      expect(path.dirname(seen.run!)).toBe(realpathSync('/tmp'));
      expect(readdirSync(inner)).toEqual([]);
      expect(readdirSync(t.tmp)).toEqual([]);
    });

    it('T7d: a TMPDIR outside every tree is unchanged — the parent is in it and nothing is said', async () => {
      const base = socketBase();
      const session = socketBase();
      const seen = await setupChild(base, 'nothing', { CCRC_SESSION_TMPDIR: session });
      expect(path.dirname(seen.run!)).toBe(base);
      expect(seen.stderr).not.toContain('work tree');
    });
  });

  describe('T8: the short root under /tmp, for a fixture whose subject is a path\'s length (control-path spec 2.4)', () => {
    const later = (): number => Date.now() + (RUN_QUIET_S + 1) * 1000;

    it('T8a: setup opens one under the real /tmp by its anchored name, 0700, this uid, its owner live; teardown removes it and says nothing', async () => {
      const seen = await setupChild(socketBase(), 'inspect-short');
      expect(seen.short, seen.stderr).toBeTruthy();
      expect(path.dirname(seen.short!)).toBe(realpathSync(SHORT_BASE));
      expect(path.basename(seen.short!)).toMatch(SHORT_NAME_RE);
      expect(seen.shortSeen).toEqual({ mode: 0o700, uid: process.getuid!(), verdict: 'live' });
      expect(existsSync(seen.short!) || existsSync(seen.short! + DEAD_SUFFIX), 'teardown left the short root').toBe(false);
      // Nothing said about its own root. (The real /tmp is shared, so a reap of another run's quiet leftover may speak.)
      expect(seen.stderr).not.toContain(seen.short!);
      expect(seen.stderr).not.toContain('short fixture root refused');
    });

    it('T8b: a signal while the run idles collects the short root with the run, through the one arm (no teardown runs)', async () => {
      const seen = await setupChild(socketBase(), 'signal-only');
      expect(seen.short).toBeTruthy();
      expect(existsSync(seen.short!), 'the arm left the short root').toBe(false);
      expect(existsSync(seen.run!)).toBe(false);
    });

    it('T8c: each reap matches its own anchored name only: a dead quiet short root goes, a run parent, a look-alike and a fresh one stay', async () => {
      const base = socketBase();
      const deadShort = await startOwner(base, { prefix: SHORT_PREFIX });
      await killOwner(deadShort);
      const deadRun = await startOwner(base);
      await killOwner(deadRun);
      const lookAlike = mkdtempSync(path.join(base, SHORT_PREFIX + 'pair-'));
      const r = await reapRuns(base, { now: later(), nameRe: SHORT_NAME_RE });
      expect(r.removed).toEqual([[path.basename(deadShort.run), 'dead:removed']]);
      expect(existsSync(deadRun.run), 'the short reap took a run parent').toBe(true);
      expect(existsSync(lookAlike), 'the short reap took a name that only starts like it').toBe(true);
      const fresh = await startOwner(base, { prefix: SHORT_PREFIX });
      await killOwner(fresh);
      const r2 = await reapRuns(base, { now: later() });
      expect(r2.removed, 'the run parent\'s reap took a short root').toEqual([[path.basename(deadRun.run), 'dead:removed']]);
      const r3 = await reapRuns(base, { nameRe: SHORT_NAME_RE });
      expect(r3.left).toContainEqual([path.basename(fresh.run), 'dead:not-quiet']);
      expect(existsSync(fresh.run)).toBe(true);
    });

    it('T8d: mkShortTmp makes <root>/<prefix><n> at 0700 in this run\'s short root, passes an n that stands, and its fixtures go with mkTmp\'s', () => {
      const root = process.env[SHORT_DIR_ENV];
      expect(root, `this run has no short root (refused: ${process.env[SHORT_REFUSED_ENV] ?? 'no'})`).toBeTruthy();
      expect(path.dirname(root!)).toBe(realpathSync(SHORT_BASE));
      const p = 't8d' + String(process.pid);   // this worker's own, so no other file's fixture is in the way
      const standing = path.join(root!, p + '0');
      mkdirSync(standing);
      const mark = tmpMark();
      try {
        const a = mkShortTmp(p);
        const b = mkShortTmp(p);
        expect([a, b]).toEqual([path.join(root!, p + '1'), path.join(root!, p + '2')]);
        expect(lstatSync(a).mode & 0o777).toBe(0o700);
        removeTmpFixturesSince(mark);
        expect(existsSync(a) || existsSync(b), 'a short fixture outlived the removal of this file\'s fixtures').toBe(false);
      } finally {
        rmSync(standing, { recursive: true, force: true });
      }
    });

    it('T8e: with no short root, mkShortTmp throws and says why, and never hands out a long path', () => {
      const keep = { dir: process.env[SHORT_DIR_ENV], refused: process.env[SHORT_REFUSED_ENV] };
      const put = (k: string, v: string | undefined): void => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
      try {
        put(SHORT_DIR_ENV, undefined);
        put(SHORT_REFUSED_ENV, undefined);
        expect(() => mkShortTmp('t8e')).toThrow(`${SHORT_DIR_ENV} is unset`);
        put(SHORT_REFUSED_ENV, 'EINVAL');
        expect(() => mkShortTmp('t8e')).toThrow('refused (EINVAL)');
      } finally {
        put(SHORT_DIR_ENV, keep.dir);
        put(SHORT_REFUSED_ENV, keep.refused);
      }
    });

    // LIVE SIBLINGS. Another run's short root carries the same uid and prefix: only its owner's answer and its quiet
    // window keep it, and another uid's is never this sweep's.
    it('T8f: the sweep leaves a live short root of this uid, a dead one not yet quiet, and any of another uid', async () => {
      const base = socketBase();
      const live = await startOwner(base, { prefix: SHORT_PREFIX });
      const fresh = await startOwner(base, { prefix: SHORT_PREFIX });
      await killOwner(fresh);
      const both = [live.run, fresh.run].map((d) => path.basename(d));
      const now = await reapRuns(base, { nameRe: SHORT_NAME_RE });
      expect(now.removed).toEqual([]);
      expect(now.left).toHaveLength(2);
      expect(now.left).toEqual(expect.arrayContaining([[both[0], 'live'], [both[1], 'dead:not-quiet']]));
      const other = await reapRuns(base, { now: later(), nameRe: SHORT_NAME_RE, uid: process.getuid!() + 1 });
      expect(other.removed).toEqual([]);
      expect(other.left).toEqual(expect.arrayContaining([[both[0], 'foreign-uid'], [both[1], 'foreign-uid']]));
      const quiet = await reapRuns(base, { now: later(), nameRe: SHORT_NAME_RE });
      expect(quiet.left).toEqual([[both[0], 'live']]);
      expect(existsSync(live.run), 'a live short root was swept').toBe(true);
    });

    it('T8g: a run\'s setup and teardown leave another run\'s live short root, and a dead one not yet quiet, in the real /tmp', async () => {
      const tmp = realpathSync(SHORT_BASE);
      const live = await startOwner(tmp, { prefix: SHORT_PREFIX });
      const fresh = await startOwner(tmp, { prefix: SHORT_PREFIX });
      await killOwner(fresh);
      try {
        const seen = await setupChild(socketBase(), 'nothing');
        expect(seen.short).toBeTruthy();
        expect(existsSync(seen.short!), 'this run\'s own short root was left').toBe(false);
        expect(existsSync(live.run), 'a live sibling was swept').toBe(true);
        expect(existsSync(fresh.run), 'a dead sibling not yet quiet was swept').toBe(true);
      } finally {
        await killOwner(live);
        condemn(live.run);
        condemn(fresh.run);
      }
    });

    // SYMBOLIC LINKS. Nothing here follows a link or removes through one: the sweep reads `lstat`, and teardown and the
    // arm act on the short root's path only while it is still this uid's real directory (`condemnOwned`).
    const victim = (): string => {
      const v = mkTmp('ccrc-runtmp-victim-');
      writeFileSync(path.join(v, 'keep'), 'not the sweep\'s\n');
      return v;
    };

    it('T8h: a symbolic link named exactly like a short root is left by the sweep, and nothing it points at is touched', async () => {
      const base = socketBase();
      const v = victim();
      const link = path.join(base, `${SHORT_PREFIX}abcdef`);
      symlinkSync(v, link);
      const r = await reapRuns(base, { now: later(), nameRe: SHORT_NAME_RE });
      expect(r.left).toEqual([[path.basename(link), 'not-a-directory']]);
      expect(lstatSync(link).isSymbolicLink(), 'the link itself was moved').toBe(true);
      expect(readdirSync(v), 'the sweep followed the link').toEqual(['keep']);
    });

    it('T8i: teardown removes a link inside the short root as a link, and never what it points at', async () => {
      const v = victim();
      const seen = await setupChild(socketBase(), 'link-inside-short', { FX_VICTIM: v });
      expect(existsSync(seen.short!), 'teardown left the short root').toBe(false);
      expect(readdirSync(v), 'teardown removed through the link').toEqual(['keep']);
    });

    for (const [id, between] of [['T8j', 'swap-short'], ['T8k', 'swap-short-signal']] as const) {
      it(`${id}: a short root swapped for a symbolic link is refused ${between === 'swap-short' ? 'at teardown' : 'by the arm, on a signal'}: the link and what it points at are left`, async () => {
        const v = victim();
        const seen = await setupChild(socketBase(), between, { FX_VICTIM: v });
        try {
          expect(lstatSync(seen.short!).isSymbolicLink(), 'the link at the short root\'s path was moved or removed').toBe(true);
          expect(readdirSync(v), 'a removal went through the link').toEqual(['keep']);
          if (between === 'swap-short') {
            expect(seen.stderr).toContain(`ccrc-test: ${seen.short} is no longer this run's directory (not-a-directory); left as it is`);
          }
        } finally {
          if (lstatSync(seen.short!, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(seen.short!);
          condemn(seen.short! + '.moved');
        }
      });
    }

    it('T8m: teardown\'s removal leaves a root another uid owns and a link at the root\'s path, and removes this uid\'s own', () => {
      const base = socketBase();
      const mine = path.join(base, `${SHORT_PREFIX}mine01`);
      mkdirSync(mine);
      writeFileSync(path.join(mine, 'x'), 'x');
      expect(condemnOwned(mine, process.getuid!() + 1)).toBe('left:foreign-uid');
      expect(readdirSync(mine), 'a root of another uid was touched').toEqual(['x']);
      const v = victim();
      const link = path.join(base, `${SHORT_PREFIX}link01`);
      symlinkSync(v, link);
      expect(condemnOwned(link)).toBe('left:not-a-directory');
      expect(lstatSync(link).isSymbolicLink(), 'the link was moved').toBe(true);
      expect(readdirSync(v), 'a removal went through the link').toEqual(['keep']);
      expect(condemnOwned(mine)).toBe('removed');
      expect(existsSync(mine) || existsSync(mine + DEAD_SUFFIX)).toBe(false);
      expect(condemnOwned(mine)).toBe('gone');
    });

    it('T8l: mkShortTmp refuses a short root that is a symbolic link, and makes nothing through it', () => {
      const keep = process.env[SHORT_DIR_ENV];
      const v = mkTmp('ccrc-runtmp-victim-');
      const link = path.join(socketBase(), 'root-link');
      symlinkSync(v, link);
      try {
        process.env[SHORT_DIR_ENV] = link;
        expect(() => mkShortTmp('t8l')).toThrow('is not this user\'s real directory');
        expect(readdirSync(v), 'mkShortTmp made a directory through the link').toEqual([]);
      } finally {
        if (keep === undefined) delete process.env[SHORT_DIR_ENV]; else process.env[SHORT_DIR_ENV] = keep;
      }
    });

    // REPLACED, NOT LINKED. Another real directory of this uid put at the short root's path passes every lstat-shape
    // check; only the identity the run recorded at `openRun` (device and inode) tells it is not the run's.
    for (const [id, between] of [['T8n', 'replace-short'], ['T8o', 'replace-short-signal']] as const) {
      it(`${id}: a short root replaced by another directory of this uid is refused ${between === 'replace-short' ? 'at teardown' : 'by the arm, on a signal'}: both directories are left`, async () => {
        const seen = await setupChild(socketBase(), between);
        try {
          expect(readFileSync(path.join(seen.short!, 'keep'), 'utf8'), 'the directory put in the root\'s place was removed')
            .toBe('not this run\'s\n');
          expect(existsSync(seen.short! + '.moved'), 'the moved root was removed').toBe(true);
          if (between === 'replace-short') {
            expect(seen.stderr).toContain(`ccrc-test: ${seen.short} is no longer this run's directory (replaced); left as it is`);
          }
        } finally {
          condemn(seen.short!);
          condemn(seen.short! + '.moved');
        }
      });
    }

    it('T8p: condemnOwned with the recorded identity removes that directory and leaves another of this uid', () => {
      const base = socketBase();
      const dir = path.join(base, `${SHORT_PREFIX}ident1`);
      mkdirSync(dir);
      const st = lstatSync(dir, { bigint: true });
      const id = { dev: st.dev, ino: st.ino };
      renameSync(dir, dir + '.aside');
      mkdirSync(dir);
      writeFileSync(path.join(dir, 'keep'), 'x');
      expect(condemnOwned(dir, undefined, id)).toBe('left:replaced');
      expect(readdirSync(dir), 'a directory that is not the recorded one was touched').toEqual(['keep']);
      rmSync(path.join(dir, 'keep'));
      rmdirSync(dir);
      renameSync(dir + '.aside', dir);
      expect(condemnOwned(dir, undefined, id)).toBe('removed');
      expect(existsSync(dir) || existsSync(dir + DEAD_SUFFIX)).toBe(false);
    });

    // WORKER CLEANUP. Each short fixture is bound at `mkShortTmp` to the directory it made (its device and inode at the
    // real path it handed out, and its root's device and inode), and both cleanups re-measure it before the scan and any
    // removal. The root here is a stand-in (a socket base named in the env for the case), never the run's own short
    // root, which the run's other files use at the same time. Its victim holds a directory of the fixture's own name,
    // with a file to keep and a poison record: a removal through the root would take the first, and a scan through it
    // would throw on the second instead of the refusal.
    const standIn = (): { root: string; restore: () => void } => {
      const keep = process.env[SHORT_DIR_ENV];
      const root = socketBase();
      process.env[SHORT_DIR_ENV] = root;
      return { root, restore: () => { if (keep === undefined) delete process.env[SHORT_DIR_ENV]; else process.env[SHORT_DIR_ENV] = keep; } };
    };
    const lure = (name: string): string => {
      const v = socketBase();
      mkdirSync(path.join(v, name));
      writeFileSync(path.join(v, name, 'keep'), 'not the cleanup\'s\n');
      writeFileSync(path.join(v, name, 'gh-poison'), 'a record no scan of this fixture may read\n');
      return v;
    };
    const lureIntact = (v: string, name: string): void => {
      expect(readdirSync(path.join(v, name)).sort(), 'the cleanup removed through the root').toEqual(['gh-poison', 'keep']);
    };
    const REFUSED = 'short fixture(s) no longer the directory mkShortTmp made; nothing was scanned or removed through them';

    for (const [id, how] of [['T9a', 'since'], ['T9b', 'all']] as const) {
      it(`${id}: worker cleanup (${how === 'since' ? 'removeTmpFixturesSince' : 'removeTmpFixtures'}) refuses a short fixture whose root was swapped for a symbolic link`, () => {
        const { root, restore } = standIn();
        try {
          const mark = tmpMark();
          const other = mkTmp('ccrc-runtmp-other-');
          const fx = mkShortTmp('w');
          const name = path.basename(fx);
          const v = lure(name);
          renameSync(root, root + '.moved');
          symlinkSync(v, root);
          expect(() => (how === 'since' ? removeTmpFixturesSince(mark) : removeTmpFixtures()))
            .toThrow(`${REFUSED}:\n  ${fx} (root is not a directory)`);
          lureIntact(v, name);
          expect(existsSync(path.join(root + '.moved', name)), 'the fixture itself was removed').toBe(true);
          expect(lstatSync(root).isSymbolicLink(), 'the link was moved').toBe(true);
          expect(existsSync(other), 'a fixture that still holds was not removed').toBe(false);
          expect(tmpMark(), 'a refused fixture was kept for the afterAll').toBe(how === 'since' ? mark : 0);
        } finally {
          restore();
          rmSync(root + '.moved', { recursive: true, force: true });
        }
      });
    }

    it('T9c: worker cleanup refuses a short fixture whose root was replaced by another directory of this uid', () => {
      const { root, restore } = standIn();
      try {
        const fx = mkShortTmp('w');
        const name = path.basename(fx);
        renameSync(root, root + '.moved');
        mkdirSync(root);
        mkdirSync(fx);
        writeFileSync(path.join(fx, 'keep'), 'x');
        writeFileSync(path.join(fx, 'gh-poison'), 'x');
        expect(() => removeTmpFixtures()).toThrow(`${REFUSED}:\n  ${fx} (root replaced)`);
        lureIntact(root, name);
        expect(existsSync(path.join(root + '.moved', name)), 'the fixture itself was removed').toBe(true);
        expect(tmpMark(), 'a refused fixture was kept for the afterAll').toBe(0);
      } finally {
        restore();
        rmSync(root + '.moved', { recursive: true, force: true });
      }
    });

    it('T9d: worker cleanup refuses a short fixture replaced by another directory of this uid under its unchanged root', () => {
      const { root, restore } = standIn();
      try {
        const mark = tmpMark();
        const fx = mkShortTmp('w');
        renameSync(fx, fx + '.moved');
        mkdirSync(fx);
        writeFileSync(path.join(fx, 'keep'), 'x');
        writeFileSync(path.join(fx, 'gh-poison'), 'x');
        expect(() => removeTmpFixturesSince(mark)).toThrow(`${REFUSED}:\n  ${fx} (replaced)`);
        lureIntact(root, path.basename(fx));
        expect(existsSync(fx + '.moved'), 'the fixture itself was removed').toBe(true);
      } finally {
        restore();
      }
    });

    it('T9e: a short fixture that still holds is removed by both cleanups, and one the test removed itself is no refusal', () => {
      const { restore } = standIn();
      try {
        const mark = tmpMark();
        const a = mkShortTmp('w');
        const gone = mkShortTmp('w');
        rmdirSync(gone);
        removeTmpFixturesSince(mark);
        expect(existsSync(a)).toBe(false);
        const b = mkShortTmp('w');
        removeTmpFixtures();
        expect(existsSync(b)).toBe(false);
        expect(tmpMark()).toBe(0);
      } finally {
        restore();
      }
    });

    it('T9f: mkShortTmp refuses a prefix holding a path separator, and makes nothing', () => {
      const { root, restore } = standIn();
      try {
        mkdirSync(path.join(root, 'a'));
        for (const p of ['a/b', '../x', 'a\\b']) {
          expect(() => mkShortTmp(p), p).toThrow(`mkShortTmp takes a name prefix, not a path: ${JSON.stringify(p)} holds a separator`);
        }
        expect(readdirSync(root), 'a refused prefix made something').toEqual(['a']);
        expect(readdirSync(path.join(root, 'a'))).toEqual([]);
      } finally {
        restore();
      }
    });

    it('T9g: mkTmp is unchanged: a resolved mkdtemp under tmpdir(), a prefix with a separator still taken, removed by the mark', () => {
      const mark = tmpMark();
      const parent = mkTmp('ccrc-runtmp-sub-');
      expect(path.dirname(parent)).toBe(realpathSync(tmpdir()));
      const inner = mkTmp(`${path.basename(parent)}/x-`);
      expect(path.dirname(inner)).toBe(parent);
      expect(path.basename(inner)).toMatch(/^x-[A-Za-z0-9]{6}$/);
      expect(tmpMark()).toBe(mark + 2);
      removeTmpFixturesSince(mark);
      expect(existsSync(parent)).toBe(false);
      expect(tmpMark()).toBe(mark);
    });
  });
});
