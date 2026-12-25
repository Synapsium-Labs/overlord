// L3 adapter, context C12 (Kit): the gateway's twg runner (Kit wave 23, Task 4; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 2 and Decision 6). One run is one process of the pinned binary,
// started through the system env program with a call-scoped directory and exactly the seven environment names, under the one
// bounded stdin spawner, which stops the whole process group at the bound and caps stdout and stderr. It decides nothing about
// what the run means: it answers the evidence (`TwgRun`) and the mask, and the classifier (`twgOutcome.ts`) reads them.
//
// Every outcome stays apart: busy (no slot free), the binary's own state when it is not placed, not-started (nothing ran) and
// ran. The call directory is removed on every path, and a server log line, if any, names a reason word only.
//
// Sign-out holds it (`withNone`; PR B, spec 2026-12-23-kit-twg-test-box-design.md, section 7.2): no run is admitted, the ones in
// flight end by themselves or at their own bound, and whatever is left of a run's process group is killed and looked for.
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { boundedStdinSpawn } from '../../../shared/spawn.mjs';
import type { StdinSpawnHost } from '../../../shared/spawn.mjs';
import { readTwgBinary, type TwgBinaryState } from './twgBinary.js';
import { settledWithin, twgGroupsOf, type TwgGroup, type TwgGroupDeps } from './twgGroup.js';
import { PASSTHROUGH_ANSWER_BUDGET_MS } from './oauthSession.js';
import type { TwgMask, TwgRun } from './twgOutcome.js';
import { twgArgvOf, twgEnvOf, twgExecOf } from './twgPolicy.js';

/** SIGTERM to SIGKILL once the bound is reached. */
export const TWG_KILL_GRACE_MS = 2000;
/** The most stdout a run may write: one byte more answers `tooLarge`. */
export const TWG_MAX_STDOUT_BYTES = 4 * 1024 * 1024;
/** The drain deadline after the kill. */
export const TWG_DRAIN_MS = 1000;
/** The most stderr kept of a run. */
export const TWG_MAX_STDERR_BYTES = 64 * 1024;

const DEFAULT_MAX_CONCURRENT = 4;
/** What a stopped run may still take to answer past its bound, its kill and its drain: the removal of its call directory. */
const RUN_END_SLACK_MS = 3000;

export interface TwgRunnerDeps extends TwgGroupDeps {
  /** Made by `ensureTwgSlot`. */
  slot: string;
  pin: { version: string; sha256: string };
  /** The real host in production (`{ spawn, signals }`); the tests pass the real one too. */
  host: StdinSpawnHost;
  /** The run's bound: `PASSTHROUGH_ANSWER_BUDGET_MS` when absent. */
  boundMs?: number;
  /** Runs in flight at once: 4 when absent. */
  maxConcurrent?: number;
  /** The binary's check: `readTwgBinary` when absent. */
  readBinary?: typeof readTwgBinary;
  /** The command's builder: `twgExecOf` when absent. The run digest is taken over the same one (`twgPolicy.ts#twgRunDigestOf`). */
  exec?: typeof twgExecOf;
}

export type TwgRunResult =
  | { kind: 'busy' }
  | { kind: 'binary'; state: Exclude<TwgBinaryState, { kind: 'placed' }> }
  | { kind: 'not-started' }
  | { kind: 'ran'; run: TwgRun; mask: TwgMask };

export interface TwgRunner {
  run(x: Parameters<typeof twgArgvOf>[0]): Promise<TwgRunResult>;
}

/** The runner as sign-out asks it. */
export interface TwgHeldRunner extends TwgRunner {
  /** Runs `act` while no other run is under way and none can begin: each later `run`, and one that had not started its process yet,
   *  answers `busy`. Runs in flight finish or are stopped at their own bound; then every process they left is killed, and `act`
   *  begins once each run's whole group is gone. `act` is handed the one way to run in the hold, which answers `busy` when its own
   *  group will not end. `busy`: a process still stands, or another hold does, and `act` did not run. */
  withNone<T>(act: (run: TwgRunner['run']) => Promise<T>): Promise<{ kind: 'done'; value: T } | { kind: 'busy' }>;
}

/** The runner as its composition holds it. */
export interface MadeTwgRunner extends TwgHeldRunner {
  /** Forgets that the binary was measured placed, so the next run checks the file again. A check already under way is answered to
   *  its own run and not kept. */
  forget(): void;
}

export function makeTwgRunner(deps: TwgRunnerDeps): MadeTwgRunner {
  const { slot, pin, host } = deps;
  const boundMs = deps.boundMs ?? PASSTHROUGH_ANSWER_BUDGET_MS;
  const maxConcurrent = deps.maxConcurrent ?? DEFAULT_MAX_CONCURRENT;
  const readBinary = deps.readBinary ?? readTwgBinary;
  const execOf = deps.exec ?? twgExecOf;
  /** The runs that have not answered yet. */
  const inFlight = new Set<Promise<unknown>>();
  /** Every run's process group until it is measured gone, a run that has answered included. */
  const groups = twgGroupsOf(deps);
  let held = false;
  /** The binary's path once measured placed; null until then, and again after `forget`. */
  let placedPath: string | null = null;
  /** How many times the file was forgotten: a check begun before the last of them is never kept. */
  let forgotten = 0;

  async function binaryOf(): Promise<{ path: string } | { state: Exclude<TwgBinaryState, { kind: 'placed' }> }> {
    if (placedPath !== null) return { path: placedPath };
    const begun = forgotten;
    const state = await readBinary(slot, pin);
    if (state.kind !== 'placed') return { state };
    if (begun === forgotten) placedPath = state.path;
    return { path: state.path };
  }

  async function runOne(x: Parameters<typeof twgArgvOf>[0], inHold: boolean): Promise<TwgRunResult> {
    const bin = await binaryOf();
    if (!('path' in bin)) return { kind: 'binary', state: bin.state };
    // A call directory that cannot be made means nothing ran: answered, never thrown.
    let callDir: string;
    try { callDir = await mkdtemp(path.join(slot, 'tmp', 'call-')); } catch { return { kind: 'not-started' }; }
    try {
      await chmod(callDir, 0o700);
      const env = twgEnvOf(slot, callDir);
      const exec = execOf(bin.path, env, callDir, twgArgvOf(x));
      // Nothing is awaited between this check and the spawn, so no hold can come between them.
      if (held && !inHold) return { kind: 'busy' };
      const started: TwgGroup[] = [];
      const watched: StdinSpawnHost = {
        signals: host.signals,
        spawn: (file, args, o) => {
          const child = host.spawn(file, args, o);
          if (child.pid !== undefined) started.push(groups.add(child.pid));
          return child;
        },
      };
      const out = await boundedStdinSpawn(watched, exec.file, exec.argv, null, {
        env, timeoutMs: boundMs, killGraceMs: TWG_KILL_GRACE_MS, maxOutputBytes: TWG_MAX_STDOUT_BYTES, drainMs: TWG_DRAIN_MS,
        maxStderrBytes: TWG_MAX_STDERR_BYTES,
      });
      // The answer comes at the leader's end, or after the kill it was owed. What it left behind is looked for from here.
      for (const g of started) g.leaderEnded();
      if (out.kind === 'not-started') return { kind: 'not-started' };
      const act: TwgRun['act'] = x.kind === 'op' ? 'op' : x.act;
      const mask: TwgMask = { paths: [slot, path.join(slot, 'home'), bin.path, callDir] };
      const run: TwgRun = out.kind === 'exited'
        ? { act, exit: out.code, stdout: out.stdout, stderr: out.stderr, timedOut: false, tooLarge: false }
        : { act, exit: null, stdout: '', stderr: '', timedOut: out.kind === 'timeout', tooLarge: out.kind === 'too-large' };
      return { kind: 'ran', run, mask };
    } finally {
      await rm(callDir, { recursive: true, force: true });
    }
  }

  async function admit(x: Parameters<typeof twgArgvOf>[0], inHold: boolean): Promise<TwgRunResult> {
    const mine = runOne(x, inHold);
    inFlight.add(mine);
    try { return await mine; } finally { inFlight.delete(mine); }
  }

  return {
    async run(x) {
      if (held || inFlight.size >= maxConcurrent) return { kind: 'busy' };
      return admit(x, false);
    },
    async withNone(act) {
      if (held) return { kind: 'busy' };
      held = true;
      try {
        const answered = await settledWithin(Promise.allSettled(inFlight), boundMs + TWG_KILL_GRACE_MS + TWG_DRAIN_MS + RUN_END_SLACK_MS);
        if (!answered || !(await groups.endAll())) return { kind: 'busy' };
        const value = await act(async (x) => {
          const mine = admit(x, true);
          await mine.catch(() => undefined);
          return (await groups.endAll()) ? mine : { kind: 'busy' };
        });
        return { kind: 'done', value };
      } finally { held = false; }
    },
    forget() { forgotten++; placedPath = null; },
  };
}
