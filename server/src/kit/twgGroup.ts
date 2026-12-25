// L3 adapter, context C12 (Kit): one process group the pinned `twg` was started in, and whether anything of it is left (Kit wave 23
// PR B, spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 7.2). The sign-in and the gateway's runner each
// make one per process they start, and sign-out acts only once every one of them is gone.
//
// A group is looked at from its leader's end until nothing of it is left, and never again: its number may then be another
// program's, so this file signals nothing after that look. While one member stands, the number cannot be given away.
//
// That holds for every signal of the sign-in's, since this file sends them all. It does not hold for a runner's call stopped at
// its bound or for its output: the shared spawner stops that one and sends the SIGKILL it owes whatever has ended (D-5621).

/** SIGTERM to SIGKILL on a stopped group. */
const GROUP_KILL_GRACE_MS = 2000;
/** Between two looks at a group whose leader has ended. */
const GROUP_LOOK_MS = 50;
/** How long `endAll` waits, after its SIGKILL, for every group to be measured gone. */
const GROUPS_GONE_MS = 3000;

export interface TwgGroup {
  /** Settles once the leader has ended and no process of the group is left. */
  readonly gone: Promise<void>;
  /** SIGTERM to the whole group, then SIGKILL after the grace. The leader's end does not call the SIGKILL off, since a member that
   *  ignores SIGTERM outlives its leader (D-5621, as `shared/spawn.mjs`); only an empty group does. */
  stop(): void;
  /** SIGKILL now, in place of one still owed. */
  kill(): void;
  /** Told once by whoever started the leader, at its end. True when a process of the group is left behind. */
  leaderEnded(): boolean;
}

export interface TwgGroupDeps {
  /** Signals a process group: `process.kill(-pid, sig)` when absent. */
  killGroup?: (pid: number, sig: NodeJS.Signals) => void;
}

/** The groups of one adapter's processes, each kept until it is measured gone, its leader's end notwithstanding. */
export interface TwgGroups {
  /** Keeps the group led by `pid`, which was started as a group's leader. */
  add(pid: number): TwgGroup;
  /** Kills every group kept and answers whether all of them are gone in time. False: the ones that stand are kept, to be asked about
   *  again. */
  endAll(): Promise<boolean>;
}

/** Whether any process of the group is left. Only "no such process" says none is: a group this server may not signal still stands. */
function groupStands(pid: number): boolean {
  try { process.kill(-pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code !== 'ESRCH'; }
}

function twgGroupOf(pid: number, deps: TwgGroupDeps): TwgGroup {
  const killGroup = deps.killGroup ?? ((p: number, sig: NodeJS.Signals) => { process.kill(-p, sig); });
  let over = false;
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  let setGone = (): void => undefined;
  const gone = new Promise<void>((r) => { setGone = r; });

  const send = (sig: NodeJS.Signals): void => { try { killGroup(pid, sig); } catch { /* the next look says whether it is gone */ } };
  const kill = (): void => {
    if (over) return;
    clearTimeout(killTimer);
    killTimer = undefined;
    send('SIGKILL');
  };
  const look = (): void => {
    if (groupStands(pid)) { setTimeout(look, GROUP_LOOK_MS).unref(); return; }
    over = true;
    clearTimeout(killTimer);
    setGone();
  };
  return {
    gone,
    kill,
    stop() {
      if (over) return;
      send('SIGTERM');
      if (killTimer === undefined) {
        killTimer = setTimeout(kill, GROUP_KILL_GRACE_MS);
        killTimer.unref();
      }
    },
    leaderEnded() { look(); return !over; },
  };
}

/** Settles true once `p` has, false when it has not within `ms`. */
export async function settledWithin(p: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((r) => { timer = setTimeout(() => r(false), ms); });
  try { return await Promise.race([p.then(() => true), late]); } finally { clearTimeout(timer); }
}

export function twgGroupsOf(deps: TwgGroupDeps): TwgGroups {
  const kept = new Set<TwgGroup>();
  return {
    add(pid) {
      const g = twgGroupOf(pid, deps);
      kept.add(g);
      void g.gone.then(() => kept.delete(g));
      return g;
    },
    async endAll() {
      const all = [...kept];
      for (const g of all) g.kill();
      return settledWithin(Promise.all(all.map((g) => g.gone)), GROUPS_GONE_MS);
    },
  };
}
