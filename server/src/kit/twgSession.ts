// L4 delivery, context C12 (Kit), by the timers a flow keeps on its record: the twg sign-in's small state machine (Kit wave 23, Task 6; plan
// docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Point 4, ruling A1, Review Focus 4). One `twg login` under the server's one
// pty spawner (`../pty.ts`), reached through the system env program so the binary sees exactly the seven names. What the
// transcript means is `twgSignInStepOf`'s (L1); what a finished run means is `twgOutcomeOf`'s and `twgAnswerOf`'s. This module
// reads the pty, acts on those answers, and keeps the flow's three facts apart: running, ended with a state, and never started.
//
// The address and the code go to the one caller of `start` and nowhere else: not a log line, not `state`, not a field that
// outlives the flow. A server log line, if any, names a reason word only (this module writes none).
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import type { TwgRefusal } from '../../../shared/refusal.js';
import { ptySpawn } from '../pty.js';
import { ensureTwgSlot, readTwgBinary } from './twgBinary.js';
import { twgAnswerOf, twgOutcomeOf, twgSignInStepOf } from './twgOutcome.js';
import { twgArgvOf, twgEnvOf, twgExecOf } from './twgPolicy.js';

export type TwgSignInWord = Extract<TwgRefusal,
  'twg-busy' | 'twg-sign-in-unreadable' | 'twg-binary-unplaced' | 'twg-binary-mismatch' | 'twg-unreadable'
  | 'twg-upgrade-required' | 'twg-usage' | 'twg-platform-unsupported'>;

export interface TwgPty {
  pid: number;
  onData(listener: (d: string) => void): { dispose(): void };
  onExit(listener: (e: { exitCode: number; signal?: number }) => void): { dispose(): void };
  write(d: string): void;
  kill(signal?: string): void;
}

export interface TwgSignInDeps {
  slot: string;
  pin: { version: string; sha256: string };
  /** The server's one pty spawner when absent. */
  spawnPty?: (file: string, args: readonly string[], opts: { name: string; cols: number; rows: number; env: Readonly<Record<string, string>> }) => TwgPty;
  now?: () => number;
  /** How long `start` waits for the device prompt: 15 000 ms when absent. */
  promptMs?: number;
  /** The whole flow's bound: 330 000 ms when absent (the grant polls for 300 s, measured). */
  flowMs?: number;
  /** Stops a process group: `process.kill(-pid, sig)` when absent. */
  killGroup?: (pid: number, sig: NodeJS.Signals) => void;
  /** The command's builder, the runner's own: `twgExecOf` when absent. */
  exec?: typeof twgExecOf;
}

export type TwgSignInStart =
  | { kind: 'device'; url: string; code: string; expiresAt: number }
  | { kind: 'refused'; word: TwgSignInWord };

/** `expiresAt` is when the device code stops working (`TWG_DEVICE_WINDOW_MS`), never the flow's own later bound; null until the
 *  prompt was read, when no code exists yet. */
export type TwgSignInState =
  | { state: 'none' }
  | { state: 'waiting'; expiresAt: number | null }
  | { state: 'signed-in' }
  | { state: 'timed-out' }
  | { state: 'failed'; word: TwgSignInWord };

export interface TwgSignIn {
  /** `owner` is the console session's own key: only that owner's `state` sees the flow. */
  start(owner: string): Promise<TwgSignInStart>;
  state(owner: string): TwgSignInState;
  /** True when a flow of that owner was running and is now stopped; the owner then reads `none`. */
  cancel(owner: string): boolean;
  /** Runs `act` while no sign-in runs and none can begin (sign-out's hold): every flow still running is ended whoever began it,
   *  its whole group signalled, a start still being prepared is refused `twg-busy`, and `act` waits until each sign-in counts as
   *  gone: its leader has exited and no SIGKILL is still owed to its group. One that ended by itself counts as gone at its leader's
   *  exit, its group neither signalled nor probed (PR B, Task 12b). `busy`: one did not count as gone in time, and `act` did not
   *  run. */
  withNone<T>(act: () => Promise<T>): Promise<{ kind: 'done'; value: T } | { kind: 'busy' }>;
}

/** How long a device code works once shown: wave 22 measured `twg login` counting down 300 s (w5a-twg-measure.md, 4d). */
export const TWG_DEVICE_WINDOW_MS = 300_000;
/** SIGTERM to SIGKILL on a stopped group. */
const KILL_GRACE_MS = 2000;
/** How long `withNone` waits for the groups it killed to be gone. */
const GONE_MS = 3000;
/** Once the device prompt is answered and the n sent, only the tail is kept: it classifies the exit. */
const TAIL_CHARS = 4096;
/** The most terminal states kept at once (one per console session). */
const MAX_KEPT = 32;

interface Flow {
  owner: string;
  pty: TwgPty;
  callDir: string;
  /** When the flow's own bound ends it. */
  endsAt: number;
  /** When the device code stops working; null until the prompt was read. */
  expiresAt: number | null;
  transcript: string;
  device: boolean;
  nSent: boolean;
  ended: boolean;
  /** The leader has exited. With no SIGKILL still owed to its group, the flow counts as gone; its group is not probed. */
  exited: boolean;
  gone: Promise<void>;
  setGone: () => void;
  /** Settles `start` once; null after it settled. */
  settleStart: ((s: TwgSignInStart) => void) | null;
  promptTimer: ReturnType<typeof setTimeout> | null;
  flowTimer: ReturnType<typeof setTimeout> | null;
  killTimer: ReturnType<typeof setTimeout> | null;
}

/** An outcome that is not signed-in or timed-out, as the word a console is told. */
function wordOfRun(exit: number | null, transcript: string): TwgSignInWord {
  const o = twgOutcomeOf({ act: 'login', exit, stdout: transcript, stderr: '', timedOut: false, tooLarge: false });
  const a = twgAnswerOf(o, { paths: [] });
  if (a.kind === 'answer') return 'twg-sign-in-unreadable';
  if (a.word === 'twg-upgrade-required' || a.word === 'twg-usage') return a.word;
  return 'twg-unreadable';
}

export function makeTwgSignIn(deps: TwgSignInDeps): TwgSignIn {
  const { slot, pin } = deps;
  const spawnPty = deps.spawnPty ?? ((f, a, o) => ptySpawn(f, a, o));
  const execOf = deps.exec ?? twgExecOf;
  const now = deps.now ?? Date.now;
  const promptMs = deps.promptMs ?? 15_000;
  const flowMs = deps.flowMs ?? 330_000;
  const killGroup = deps.killGroup ?? ((pid: number, sig: NodeJS.Signals) => { process.kill(-pid, sig); });

  /** The start that holds the one slot, set synchronously, so two starts in one tick cannot both pass; null when its flow ends or
   *  never began. A start frees only its own hold. */
  let occupied: symbol | null = null;
  let active: Flow | null = null;
  /** Every flow that does not yet count as gone (`goneIfDone`), an ended one included. */
  const live = new Set<Flow>();
  /** `withNone` calls running now, and how many there have been: a start prepared across one never spawns. */
  let holds = 0;
  let epoch = 0;
  /** Each owner's last ended flow, kept until that owner's next start. */
  const kept = new Map<string, TwgSignInState>();

  const keep = (owner: string, s: TwgSignInState): void => {
    kept.delete(owner);
    kept.set(owner, s);
    while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  };

  const send = (f: Flow, sig: NodeJS.Signals): void => { try { killGroup(f.pty.pid, sig); } catch { /* the group is gone */ } };

  function goneIfDone(f: Flow): void {
    if (!f.exited || f.killTimer !== null) return;
    live.delete(f);
    f.setGone();
  }

  /** The SIGKILL owed after a SIGTERM, or sent at once by `withNone`. */
  function killNow(f: Flow): void {
    if (f.killTimer !== null) clearTimeout(f.killTimer);
    f.killTimer = null;
    send(f, 'SIGKILL');
    goneIfDone(f);
  }

  /** SIGTERM to the whole group, then SIGKILL after the grace. The SIGKILL is never called off once the SIGTERM went, the leader's
   *  exit included: a member that ignores SIGTERM outlives its leader (D-5621, as `shared/spawn.mjs`). */
  function stopGroup(f: Flow): void {
    send(f, 'SIGTERM');
    if (f.killTimer === null) {
      f.killTimer = setTimeout(() => killNow(f), KILL_GRACE_MS);
      f.killTimer.unref();
    }
  }

  /** Ends the flow once, on every path: the facts are dropped, the call directory removed, the timers cleared; the group is
   *  stopped when `stop`. `state` is what the owner reads afterwards (null: nothing, a cancel). `answer` settles a `start`
   *  still waiting. */
  function end(f: Flow, state: TwgSignInState | null, answer: TwgSignInStart | null, stop: boolean): void {
    if (f.ended) return;
    f.ended = true;
    if (f.promptTimer !== null) clearTimeout(f.promptTimer);
    if (f.flowTimer !== null) clearTimeout(f.flowTimer);
    f.promptTimer = null;
    f.flowTimer = null;
    f.transcript = '';
    if (f.settleStart !== null) {
      const settle = f.settleStart;
      f.settleStart = null;
      settle(answer ?? { kind: 'refused', word: 'twg-sign-in-unreadable' });
    }
    if (stop) stopGroup(f);
    active = null;
    occupied = null;
    keep(f.owner, state ?? { state: 'none' });
    void rm(f.callDir, { recursive: true, force: true }).catch(() => undefined);
  }

  function onChunk(f: Flow, d: string): void {
    if (f.ended) return;
    if (f.nSent) { f.transcript = (f.transcript + d).slice(-TAIL_CHARS); return; }
    f.transcript += d;
    const step = twgSignInStepOf(f.transcript);
    if (step.step === 'reading') return;
    if (step.step === 'unreadable') {
      end(f, { state: 'failed', word: 'twg-sign-in-unreadable' }, { kind: 'refused', word: 'twg-sign-in-unreadable' }, true);
      return;
    }
    if (!f.device) {
      f.device = true;
      if (f.promptTimer !== null) clearTimeout(f.promptTimer);
      f.promptTimer = null;
      f.expiresAt = Math.min(now() + TWG_DEVICE_WINDOW_MS, f.endsAt);
      const settle = f.settleStart;
      f.settleStart = null;
      settle?.({ kind: 'device', url: step.url, code: step.code, expiresAt: f.expiresAt });
    }
    if (step.browserPrompt && !f.nSent) {
      f.nSent = true;
      f.transcript = f.transcript.slice(-TAIL_CHARS);
      try { f.pty.write('n\r'); } catch { /* the exit handler reads what follows */ }
    }
  }

  function onExit(f: Flow, e: { exitCode: number; signal?: number }): void {
    f.exited = true;
    goneIfDone(f);
    if (f.ended) return;
    const exit = e.signal !== undefined && e.signal !== 0 ? null : e.exitCode;
    if (!f.device) {
      // Exit before the device prompt: what the run means, as a word. Exit 0 with no prompt is an unreadable sign-in.
      const word: TwgSignInWord = exit === 0 ? 'twg-sign-in-unreadable' : wordOfRun(exit, f.transcript);
      end(f, { state: 'failed', word }, { kind: 'refused', word }, false);
      return;
    }
    if (exit === 0) { end(f, { state: 'signed-in' }, null, false); return; }
    const o = twgOutcomeOf({ act: 'login', exit, stdout: f.transcript, stderr: '', timedOut: false, tooLarge: false });
    if (o.class === 'login-timeout') { end(f, { state: 'timed-out' }, null, false); return; }
    end(f, { state: 'failed', word: wordOfRun(exit, f.transcript) }, null, false);
  }

  async function begin(owner: string): Promise<TwgSignInStart> {
    const prepared = epoch;
    const made = await ensureTwgSlot(slot);
    if (!made.ok) return { kind: 'refused', word: 'twg-unreadable' };
    const bin = await readTwgBinary(slot, pin);
    if (bin.kind === 'unplaced') return { kind: 'refused', word: 'twg-binary-unplaced' };
    if (bin.kind === 'mismatch') return { kind: 'refused', word: 'twg-binary-mismatch' };
    if (bin.kind === 'unmeasured') return { kind: 'refused', word: 'twg-unreadable' };
    let callDir: string;
    try {
      callDir = await mkdtemp(path.join(slot, 'tmp', 'call-'));
    } catch { return { kind: 'refused', word: 'twg-unreadable' }; }
    let pty: TwgPty;
    try {
      await chmod(callDir, 0o700);
      // Nothing is awaited between this check and the spawn, so no sign-out can come between them.
      if (prepared !== epoch) {
        await rm(callDir, { recursive: true, force: true });
        return { kind: 'refused', word: 'twg-busy' };
      }
      const env = twgEnvOf(slot, callDir);
      const exec = execOf(bin.path, env, callDir, twgArgvOf({ kind: 'act', act: 'login' }));
      pty = spawnPty(exec.file, exec.argv, { name: 'xterm-256color', cols: 100, rows: 30, env });
    } catch {
      await rm(callDir, { recursive: true, force: true }).catch(() => undefined);
      return { kind: 'refused', word: 'twg-unreadable' };
    }
    return new Promise<TwgSignInStart>((resolve) => {
      let setGone = (): void => undefined;
      const gone = new Promise<void>((r) => { setGone = r; });
      const f: Flow = {
        owner, pty, callDir, endsAt: now() + flowMs, expiresAt: null, transcript: '', device: false, nSent: false, ended: false,
        exited: false, gone, setGone, settleStart: resolve, promptTimer: null, flowTimer: null, killTimer: null,
      };
      active = f;
      live.add(f);
      f.promptTimer = setTimeout(() => {
        end(f, { state: 'failed', word: 'twg-sign-in-unreadable' }, { kind: 'refused', word: 'twg-sign-in-unreadable' }, true);
      }, promptMs);
      f.flowTimer = setTimeout(() => end(f, { state: 'timed-out' }, null, true), flowMs);
      pty.onData((d) => onChunk(f, d));
      pty.onExit((e) => onExit(f, e));
    });
  }

  return {
    async start(owner) {
      if (occupied !== null || holds > 0) return { kind: 'refused', word: 'twg-busy' };
      const mine = Symbol('start');
      occupied = mine;
      keep(owner, { state: 'none' });
      let answer: TwgSignInStart;
      try { answer = await begin(owner); } catch { answer = { kind: 'refused', word: 'twg-unreadable' }; }
      // A refusal before any process ran frees the slot; a flow that began frees it itself, at its end.
      if (occupied === mine && active === null) occupied = null;
      return answer;
    },
    state(owner) {
      if (active !== null && !active.ended && active.owner === owner) return { state: 'waiting', expiresAt: active.expiresAt };
      return kept.get(owner) ?? { state: 'none' };
    },
    cancel(owner) {
      const f = active;
      if (f === null || f.ended || f.owner !== owner) return false;
      end(f, null, null, true);
      return true;
    },
    async withNone(act) {
      holds++;
      epoch++;
      try {
        if (active !== null) end(active, null, { kind: 'refused', word: 'twg-busy' }, true);
        // A sign-in that finished is over too: no console session goes on reading it as signed in.
        kept.clear();
        const standing = [...live];
        for (const f of standing) killNow(f);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<'late'>((r) => { timer = setTimeout(() => r('late'), GONE_MS); });
        const won = await Promise.race([Promise.all(standing.map((f) => f.gone)), late]);
        clearTimeout(timer);
        if (won === 'late') return { kind: 'busy' };
        return { kind: 'done', value: await act() };
      } finally { holds--; }
    },
  };
}
