// fleet-tick-catch-1 (effortless install wave 19): the fleet watcher's tick catches its own errors, so one bad read cannot
// end the server process. `start()` dispatches every tick, the first and each interval's, through one wrapper that catches
// the tick's rejection, warns once per episode of failure, and re-arms when a tick that ran completes; `tick()`'s own
// `finally` releases the re-entrancy guard, so a failed tick never blocks the next one.
//
// The throw is injected where a real one would come from: the fleet io's registry listing, which the tick awaits. Only
// `setInterval` is faked (the watcher's own interval), so the tick's real reads and the lanes it starts run on real
// timers. Fixture HOMEs only, no agent.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import type { FleetIO } from '../src/io.js';
import { testDeps } from './helpers.js';
import { quietWatcher } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const INTERVAL_MS = 60_000;
const WARN = 'a fleet watcher tick failed';

interface Rig {
  readonly w: FleetWatcher;
  /** While true, the registry listing throws. */
  failing: boolean;
  /** How many listings of the registry threw. */
  readonly thrown: () => number;
  /** Every dispatched tick's own promise, in call order. Recorded by a plain wrapper that attaches no handler: a
   *  `vi.spyOn` spy settles the promises it records, which would mark a rejection handled and hide the defect. */
  readonly ticks: Promise<void>[];
  readonly unhandled: unknown[];
  readonly warns: () => string[];
}

const ticking = (w: FleetWatcher): boolean => (w as unknown as { ticking: boolean }).ticking;

/** Real macrotask turns, so an unhandled rejection has had its chance to be reported (Node reports them after the
 *  microtask queue drains). `setImmediate` is not faked here. */
const turns = async (n = 3): Promise<void> => { for (let i = 0; i < n; i++) await new Promise<void>((r) => setImmediate(r)); };

/** Resolves once the `calls`-th dispatched tick has finished: the spy has seen that many calls and none is in flight. */
const tickDone = async (r: Rig, calls: number): Promise<void> => {
  await vi.waitFor(() => {
    expect(r.ticks.length).toBeGreaterThanOrEqual(calls);
    expect(ticking(r.w)).toBe(false);
  }, { timeout: 20_000, interval: 5 });
  await turns();
};

let rig: Rig | null = null;
let onUnhandled: ((reason: unknown) => void) | null = null;
let warnSpy: ReturnType<typeof vi.spyOn> | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});

afterEach(async () => {
  if (onUnhandled !== null) process.off('unhandledRejection', onUnhandled);
  onUnhandled = null;
  if (rig !== null) {
    rig.failing = false;
    rig.w.stop();
    await quietWatcher(rig.w);
  }
  rig = null;
  warnSpy?.mockRestore();
  warnSpy = null;
  vi.useRealTimers();
  removeTmpFixtures();
});

function build(): Rig {
  const home = mkTmp('ccrc-fleet-tick-catch-');
  const deps = testDeps(home);
  mkdirSync(deps.cfg.registryDir, { recursive: true });
  let thrown = 0;
  const base = deps.io;
  const state = { failing: true };
  const io: FleetIO = {
    ...base,
    readdir: (p: string) => {
      if (state.failing && path.resolve(p) === path.resolve(deps.cfg.registryDir)) {
        thrown += 1;
        return Promise.reject(new Error('injected: the registry listing threw'));
      }
      return base.readdir(p);
    },
  };
  const unhandled: unknown[] = [];
  onUnhandled = (reason: unknown) => { unhandled.push(reason); };
  process.on('unhandledRejection', onUnhandled);
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const w = new FleetWatcher({ ...deps, io } as never, new Bus(), INTERVAL_MS);
  const ticks: Promise<void>[] = [];
  const realTick = w.tick.bind(w);
  w.tick = (): Promise<void> => { const p = realTick(); ticks.push(p); return p; };
  const spy = warnSpy;
  const r: Rig = {
    w,
    get failing() { return state.failing; },
    set failing(v: boolean) { state.failing = v; },
    thrown: () => thrown,
    ticks,
    unhandled,
    warns: () => spy.mock.calls.map((c) => String(c[0])).filter((m) => m.includes(WARN)),
  };
  rig = r;
  return r;
}

describe("the fleet watcher's tick dispatch catches its own errors (fleet-tick-catch-1)", () => {
  it('a tick whose registry read throws rejects to no one: no unhandled rejection, and `ticking` is released', async () => {
    const r = build();
    r.w.start();
    await tickDone(r, 1);
    expect(r.thrown()).toBe(1);
    expect(r.unhandled).toEqual([]);
    // The tick itself did fail: the throw reached `tick()`'s promise, not a guard inside it. Asked only after the
    // unhandled check, since asking attaches a handler.
    await expect(r.ticks[0]!).rejects.toThrow('injected: the registry listing threw');
    // Characterization as it stands: `tick()`'s `finally` releases the re-entrancy guard after a throw.
    expect(ticking(r.w)).toBe(false);
  });

  it("the next interval's tick still runs and succeeds after a failed one", async () => {
    const r = build();
    r.w.start();
    await tickDone(r, 1);
    r.failing = false;
    vi.advanceTimersByTime(INTERVAL_MS);
    await tickDone(r, 2);
    expect(r.ticks.length).toBe(2);
    expect(r.unhandled).toEqual([]);
    await expect(r.ticks[1]!).resolves.toBeUndefined();
    expect(ticking(r.w)).toBe(false);
  });

  it('warns once for two failing ticks in a row, and once more after a success then a failure', async () => {
    const r = build();
    r.w.start();
    await tickDone(r, 1);
    vi.advanceTimersByTime(INTERVAL_MS);
    await tickDone(r, 2);
    expect(r.thrown()).toBe(2);
    expect(r.warns()).toHaveLength(1);
    expect(r.warns()[0]).toMatch(/^ccrc-server: /);

    r.failing = false;
    vi.advanceTimersByTime(INTERVAL_MS);
    await tickDone(r, 3);
    expect(r.warns()).toHaveLength(1);

    r.failing = true;
    vi.advanceTimersByTime(INTERVAL_MS);
    await tickDone(r, 4);
    expect(r.thrown()).toBe(3);
    expect(r.warns()).toHaveLength(2);
    expect(r.unhandled).toEqual([]);
  });
});
