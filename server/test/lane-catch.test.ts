// fleet-tick-catch-1 (effortless install wave 19, D-9742): the lanes the fleet watcher's tick starts with `void` and never
// awaits catch their own errors, so one bad pass cannot end the server process through a rejection nobody handles. The
// tick's own catch (`fleet-tick-catch.test.ts`) never sees these: each lane rejects on its own promise.
//
// Each lane is driven directly with a stub io (no fixture HOME is read, no agent): the throw is injected past the
// lane's guarded reads, where nothing caught it before. Each pass must resolve, warn once per episode of failure, and
// leave the lane able to run its next pass.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PressureLane } from '../src/pressureLane.js';
import { TestboxLane } from '../src/testboxLane.js';

let warnSpy: ReturnType<typeof vi.spyOn>;
const warnsOf = (needle: string): string[] => warnSpy.mock.calls.map((c: unknown[]) => String(c[0])).filter((m: string) => m.includes(needle));

beforeEach(() => { warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { warnSpy.mockRestore(); });

describe("the host-pressure lane's pass catches a throw past its guarded read (fleet-tick-catch-1)", () => {
  const WARN = "the host-pressure lane's pass failed";
  const goodRead = () => ({ ok: false as const, reason: 'unanswered' as const, machine: { kind: 'unmeasured' as const, why: 'no-reading' as const } });
  /** An answer whose size throws when read: `machineAfter`, past the guarded ask, is where it surfaces. */
  const badRead = () => Object.defineProperty({ ok: false, reason: 'unanswered' }, 'machine', {
    get() { throw new Error('injected: the pressure answer threw'); },
  });

  function rig() {
    const state = { failing: true, asks: 0 };
    const lane = new PressureLane(() => ({
      io: { pressureMeasured: async () => { state.asks += 1; return state.failing ? badRead() : goodRead(); } } as never,
    }));
    return { lane, state };
  }

  it('resolves, warns once, and the next beat asks again (the ask is not left in flight)', async () => {
    const { lane, state } = rig();
    await expect(lane.sweep()).resolves.toBeUndefined();
    expect(state.asks).toBe(1);
    expect(warnsOf(WARN)).toHaveLength(1);
    expect(warnsOf(WARN)[0]).toMatch(/^ccrc-server: /);

    await expect(lane.sweep()).resolves.toBeUndefined();
    expect(state.asks).toBe(2);
    expect(warnsOf(WARN)).toHaveLength(1);

    state.failing = false;
    await expect(lane.sweep()).resolves.toBeUndefined();
    expect(state.asks).toBe(3);
    expect(warnsOf(WARN)).toHaveLength(1);

    state.failing = true;
    await expect(lane.sweep()).resolves.toBeUndefined();
    expect(state.asks).toBe(4);
    expect(warnsOf(WARN)).toHaveLength(2);
  });
});

describe("the test box lane's pass catches a throw outside its guarded reads (fleet-tick-catch-1)", () => {
  const WARN = "the test box lane's pass failed";

  function rig() {
    const state = { failing: true, asks: 0 };
    const io = {
      // A throw, not a rejection: the `.catch` on this read never gets the chance to see it.
      testboxMeasured: () => {
        state.asks += 1;
        if (state.failing) throw new Error('injected: the test box ask threw');
        return Promise.resolve({ ok: false as const, reason: 'unanswered' as const });
      },
      readdirMeasured: async () => ({ ok: false as const, reason: 'absent' as const }),
      readFileMeasured: async () => ({ ok: false as const, reason: 'absent' as const }),
    };
    const lane = new TestboxLane(() => ({ io: io as never, cfg: { registryDir: '<fixture-registry>' } as never }));
    return { lane, state };
  }

  it('resolves, warns once, releases its flight, and a later pass completes', async () => {
    const { lane, state } = rig();
    await expect(lane.sweep(true)).resolves.toBeUndefined();
    expect(state.asks).toBe(1);
    expect(warnsOf(WARN)).toHaveLength(1);
    expect(warnsOf(WARN)[0]).toMatch(/^ccrc-server: /);

    await expect(lane.sweep(true)).resolves.toBeUndefined();
    expect(state.asks).toBe(2);
    expect(warnsOf(WARN)).toHaveLength(1);

    state.failing = false;
    await expect(lane.sweep(true)).resolves.toBeUndefined();
    expect(state.asks).toBe(3);
    expect(lane.block()).not.toBeNull();
    expect(warnsOf(WARN)).toHaveLength(1);

    state.failing = true;
    await expect(lane.sweep(true)).resolves.toBeUndefined();
    expect(warnsOf(WARN)).toHaveLength(2);
  });
});
