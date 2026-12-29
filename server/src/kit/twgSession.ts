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
import { ensureTwgSlot, readTwgBinary, type TwgBinaryState } from './twgBinary.js';
import { twgGroupsOf, type TwgGroup, type TwgGroupDeps } from './twgGroup.js';
import { twgAnswerOf, twgOutcomeOf, twgSignInStepOf } from './twgOutcome.js';
import { twgArgvOf, twgEnvOf, twgExecOf } from './twgPolicy.js';

export type TwgSignInWord = Extract<TwgRefusal,
  'twg-busy' | 'twg-sign-in-unreadable' | 'twg-binary-unplaced' | 'twg-binary-mismatch' | 'twg-unreadable'
  | 'twg-upgrade-required' | 'twg-platform-unsupported'>;

export interface TwgPty {
  pid: number;
  onData(listener: (d: string) => void): { dispose(): void };
  onExit(listener: (e: { exitCode: number; signal?: number }) => void): { dispose(): void };
  write(d: string): void;
  kill(signal?: string): void;
}

export interface TwgSignInDeps extends TwgGroupDeps {
  slot: string;
  pin: { version: string; sha256: string };
  /** The server's one pty spawner when absent. */
  spawnPty?: (file: string, args: readonly string[], opts: { name: string; cols: number; rows: number; env: Readonly<Record<string, string>> }) => TwgPty;
  now?: () => number;
  /** How long `start` waits for the device prompt: 15 000 ms when absent. */
  promptMs?: number;
  /** The whole flow's bound: 330 000 ms when absent (the grant polls for 300 s, measured). */
  flowMs?: number;
  /** The command's builder, the runner's own: `twgExecOf` when absent. */
  exec?: typeof twgExecOf;
  /** The measure of the binary a sign-in starts, just before it does: the slot's own when absent. The staging run starts the one its box
   *  checked, where it stands, because its slot is under `/run`, which a system may mount so that nothing runs from it. */
  readBinary?: () => Promise<TwgBinaryState>;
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
   *  a start still being prepared is refused `twg-busy`, and `act` waits until each sign-in counts as gone: its leader has exited
   *  and no process of its group is left, one that ended by itself included. `busy`: one did not count as gone in time, and `act`
   *  did not run. */
  withNone<T>(act: () => Promise<T>): Promise<{ kind: 'done'; value: T } | { kind: 'busy' }>;
}

/** How long a device code works once shown: wave 22 measured `twg login` counting down 300 s (w5a-twg-measure.md, 4d). */
export const TWG_DEVICE_WINDOW_MS = 300_000;
/** Once the device prompt is answered and the n sent, only the tail is kept: it classifies the exit. */
const TAIL_CHARS = 4096;
/** The most terminal states kept at once (one per console session). */
const MAX_KEPT = 32;

interface Flow {
  owner: string;
  pty: TwgPty;
  /** Its process group, and whether anything of it is left. */
  group: TwgGroup;
  callDir: string;
  /** When the flow's own bound ends it. */
  endsAt: number;
  /** When the device code stops working; null until the prompt was read. */
  expiresAt: number | null;
  transcript: string;
  device: boolean;
  nSent: boolean;
  ended: boolean;
  /** Settles `start` once; null after it settled. */
  settleStart: ((s: TwgSignInStart) => void) | null;
  promptTimer: ReturnType<typeof setTimeout> | null;
  flowTimer: ReturnType<typeof setTimeout> | null;
}

/** An outcome that is not signed-in or timed-out, as the word a console is told. */
function wordOfRun(exit: number | null, transcript: string): TwgSignInWord {
  const o = twgOutcomeOf({ act: 'login', exit, stdout: transcript, stderr: '', timedOut: false, tooLarge: false });
  const a = twgAnswerOf(o, { paths: [] });
  if (a.kind === 'answer') return 'twg-sign-in-unreadable';
  return a.word === 'twg-upgrade-required' ? a.word : 'twg-unreadable';
}

export function makeTwgSignIn(deps: TwgSignInDeps): TwgSignIn {
  const { slot, pin } = deps;
  const spawnPty = deps.spawnPty ?? ((f, a, o) => ptySpawn(f, a, o));
  const execOf = deps.exec ?? twgExecOf;
  const now = deps.now ?? Date.now;
  const promptMs = deps.promptMs ?? 15_000;
  const flowMs = deps.flowMs ?? 330_000;

  /** The start that holds the one slot, set synchronously, so two starts in one tick cannot both pass; null when its flow ends or
   *  never began. A start frees only its own hold. */
  let occupied: symbol | null = null;
  let active: Flow | null = null;
  /** Every sign-in's process group until it is measured gone, an ended one included. */
  const groups = twgGroupsOf(deps);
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
    if (stop) f.group.stop();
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
    // What a sign-in that ended by itself left in its group is stopped, as a cancelled one's is.
    const left = f.group.leaderEnded();
    if (f.ended) return;
    const exit = e.signal !== undefined && e.signal !== 0 ? null : e.exitCode;
    if (!f.device) {
      // Exit before the device prompt: what the run means, as a word. Exit 0 with no prompt is an unreadable sign-in.
      const word: TwgSignInWord = exit === 0 ? 'twg-sign-in-unreadable' : wordOfRun(exit, f.transcript);
      end(f, { state: 'failed', word }, { kind: 'refused', word }, left);
      return;
    }
    if (exit === 0) { end(f, { state: 'signed-in' }, null, left); return; }
    const o = twgOutcomeOf({ act: 'login', exit, stdout: f.transcript, stderr: '', timedOut: false, tooLarge: false });
    if (o.class === 'login-timeout') { end(f, { state: 'timed-out' }, null, left); return; }
    end(f, { state: 'failed', word: wordOfRun(exit, f.transcript) }, null, left);
  }

  async function begin(owner: string): Promise<TwgSignInStart> {
    const prepared = epoch;
    const made = await ensureTwgSlot(slot);
    if (!made.ok) return { kind: 'refused', word: 'twg-unreadable' };
    const bin = await (deps.readBinary?.() ?? readTwgBinary(slot, pin));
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
      const f: Flow = {
        owner, pty, group: groups.add(pty.pid), callDir, endsAt: now() + flowMs, expiresAt: null, transcript: '', device: false, nSent: false, ended: false,
        settleStart: resolve, promptTimer: null, flowTimer: null,
      };
      active = f;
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
        if (!(await groups.endAll())) return { kind: 'busy' };
        return { kind: 'done', value: await act() };
      } finally { holds--; }
    },
  };
}
