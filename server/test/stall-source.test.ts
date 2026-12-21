// D-9702: where the box's memory stall sits. `/proc/pressure/memory` counts every stalled task on the box, so one pane
// scope at its `memory.high` holding most of the runnable tasks (a runaway that keeps forking) read as a fleet-wide
// stall while every other session ran freely. The agent sends the session slice's most stalled scopes; the server's pure
// decider (`stallSourceOf`) says whether one session, several or none of them is the stall; `FleetHealth.psi.source`
// carries it, through the lane and L0's one reader. Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import { EMPTY_PRESSURE, pressureBlock, stallSourceOf, type PressureState } from '../src/pressure.js';
import { PressureLane } from '../src/pressureLane.js';
import { createIo } from '../src/remote/io.js';
import type { FleetClient } from '../src/remote/client.js';
import { PRESSURE_OP } from '../../shared/agent-protocol.js';
import {
  PSI_WARN_FULL_PCT, SCOPE_STALLS_MAX, readHostPressure, readScopeStalls, type HostPsi, type ScopeStall, type ScopeStallReading,
} from '../../shared/pressure.js';

const T = 1_800_000_000_000;
const GiB = 2 ** 30;
const psi = (memFull: number): HostPsi => ({
  memory: { some: { avg10: memFull, avg60: memFull }, full: { avg10: memFull, avg60: memFull } },
  io: { some: { avg10: 0, avg60: 0 }, full: { avg10: 0, avg60: 0 } },
});
const scope = (unit: string, fullAvg10: number, session: string | null = null): ScopeStall =>
  ({ unit, session, fullAvg10, currentBytes: 9 * GiB, highBytes: 8 * GiB });
const measured = (...scopes: ScopeStall[]): ScopeStallReading => ({ kind: 'measured', scopes });
const fresh = (scopes?: ScopeStallReading): NonNullable<PressureState['last']> => ({ at: T, psi: psi(60), ...(scopes ? { scopes } : {}) });

describe('readScopeStalls, the one reader of the reply\'s scopes', () => {
  it('a list of scopes is measured, an empty list included', () => {
    expect(readScopeStalls({ scopes: [scope('a.scope', 3, 'project-a-one')] })).toEqual(measured(scope('a.scope', 3, 'project-a-one')));
    expect(readScopeStalls({ scopes: [] })).toEqual(measured());
  });

  it('no key is an older agent; null, no list, too many or anything that is no scope is a read that failed', () => {
    expect(readScopeStalls({})).toEqual({ kind: 'unmeasured', why: 'agent-older' });
    expect(readScopeStalls({ scopes: null })).toEqual({ kind: 'unmeasured', why: 'read-failed' });
    expect(readScopeStalls({ scopes: 'a' })).toEqual({ kind: 'unmeasured', why: 'read-failed' });
    const many = Array.from({ length: SCOPE_STALLS_MAX + 1 }, (_, i) => scope(`s${i}.scope`, 1));
    expect(readScopeStalls({ scopes: many })).toEqual({ kind: 'unmeasured', why: 'read-failed' });
    for (const bad of [{ ...scope('a.scope', 101) }, { ...scope('a.scope', 1), currentBytes: -1 }, { ...scope('a.scope', 1), highBytes: 0 },
      { ...scope('', 1) }, { ...scope('a.scope', 1), session: '' }]) {
      expect(readScopeStalls({ scopes: [bad] }), JSON.stringify(bad)).toEqual({ kind: 'unmeasured', why: 'read-failed' });
    }
    expect(readScopeStalls(null)).toEqual({ kind: 'unmeasured', why: 'read-failed' });
  });
});

describe('stallSourceOf, the decider', () => {
  it('exactly one scope at or above the warn line is that one session, with its figures', () => {
    expect(stallSourceOf(fresh(measured(scope('p.scope', 83.1, 'project-a-two'), scope('q.scope', PSI_WARN_FULL_PCT - 0.1)))))
      .toEqual({ kind: 'one-session', session: 'project-a-two', unit: 'p.scope', fullPct: 83.1, currentBytes: 9 * GiB, highBytes: 8 * GiB });
    expect(stallSourceOf(fresh(measured(scope('p.scope', PSI_WARN_FULL_PCT))))).toMatchObject({ kind: 'one-session', session: null });
  });

  it('more than one is several, with how many; none is outside the sessions', () => {
    expect(stallSourceOf(fresh(measured(scope('p.scope', 40), scope('q.scope', 12), scope('r.scope', 1))))).toEqual({ kind: 'several-sessions', count: 2 });
    expect(stallSourceOf(fresh(measured(scope('p.scope', 4))))).toEqual({ kind: 'outside-sessions' });
    expect(stallSourceOf(fresh(measured()))).toEqual({ kind: 'outside-sessions' });
  });

  it('no fresh reading, a reading with no scopes and a failed read are unmeasured, each with its reason', () => {
    expect(stallSourceOf(null)).toEqual({ kind: 'unmeasured', why: 'no-reading' });
    expect(stallSourceOf(fresh())).toEqual({ kind: 'unmeasured', why: 'agent-older' });
    expect(stallSourceOf(fresh({ kind: 'unmeasured', why: 'read-failed' }))).toEqual({ kind: 'unmeasured', why: 'read-failed' });
  });

  it('pressureBlock carries it from the fresh reading only, and L0\'s reader takes the block back whole', () => {
    const s: PressureState = { ...EMPTY_PRESSURE, last: fresh(measured(scope('p.scope', 83, 'project-a-two'))) };
    const block = pressureBlock(s, true, T + 1);
    expect(block.source).toMatchObject({ kind: 'one-session', session: 'project-a-two' });
    expect(readHostPressure({ psi: JSON.parse(JSON.stringify(block)) })).toEqual(block);
    expect(pressureBlock(s, true, T + 10 * 60_000).source).toEqual({ kind: 'unmeasured', why: 'no-reading' });
  });

  it('a source from an older server is absent, and a malformed one reads as nothing to say (null)', () => {
    const base = { at: 1, level: 'warn', link: 'answering', memory: null, io: null };
    expect(readHostPressure({ psi: base })?.source).toBeNull();
    expect(readHostPressure({ psi: { ...base, source: { kind: 'one-session', unit: 'p.scope', session: null, fullPct: 140, currentBytes: 1, highBytes: null } } })?.source).toBeNull();
    expect(readHostPressure({ psi: { ...base, source: { kind: 'several-sessions', count: 0 } } })?.source).toBeNull();
    expect(readHostPressure({ psi: { ...base, source: { kind: 'unmeasured', why: 'later' } } })?.source).toBeNull();
    expect(readHostPressure({ psi: { ...base, source: { kind: 'outside-sessions' } } })?.source).toEqual({ kind: 'outside-sessions' });
  });
});

describe('the remote adapter and the lane carry the scopes', () => {
  const client = (reply: unknown): FleetClient => ({
    state: { agentOps: [PRESSURE_OP] }, request: async () => reply,
  }) as unknown as FleetClient;

  it('the reply\'s scopes reach the lane\'s held reading, read by the one reader; a reply without them is an older agent', async () => {
    const reply = { ...psi(60), scopes: [scope('p.scope', 70, 'project-a-two')] };
    const io = createIo(client(reply));
    const m = await io.pressureMeasured();
    expect(m).toMatchObject({ ok: true, scopes: measured(scope('p.scope', 70, 'project-a-two')) });
    const older = await createIo(client(psi(60))).pressureMeasured();
    expect(older).toMatchObject({ ok: true, scopes: { kind: 'unmeasured', why: 'agent-older' } });
    const lane = new PressureLane(() => ({ io: { pressureMeasured: async () => m } }) as never, () => T);
    await lane.sweep();
    expect(lane.block(true)?.source).toMatchObject({ kind: 'one-session', session: 'project-a-two', fullPct: 70 });
  });
});
