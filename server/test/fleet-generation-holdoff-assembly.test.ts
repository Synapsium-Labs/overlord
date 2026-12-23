// The hold-off on the fleet frame, assembled (wave 410, fix round 1 of review 6536, F1, F4 and F5): a stored generation whose
// accumulator the real generations lane advanced on a FRACTIONAL clock, a real `setHoldOff`, the watcher's clock sample of that
// pass, and `assembleFleet` reading the row. Red on b2eaf0a4: the end there was `nowMs` plus the observed time left, a fraction
// the one reader drops (so the row read no hold-off), and it moved with every frame's clock. Removing the `generationLane`
// wiring in `fleet.ts` or the watcher's sample reds it too. Fixture home and ids only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FleetSession } from '../../shared/api.js';
import { HOLD_OFF_MS, RENEWAL_LANE_PERIOD_MS } from '../../shared/continuity.js';
import { sessionGenerationOf } from '../../shared/sessionGeneration.js';
import { Bus } from '../src/bus.js';
import { loadConfig } from '../src/config.js';
import { genExpectOf, type MintInput } from '../src/continuity/continuityStore.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Tmux } from '../src/exec.js';
import { assembleFleet } from '../src/fleet.js';
import { localIO } from '../src/io.js';
import { liveStateReaderOver } from '../src/livestate.js';
import { FleetWatcher } from '../src/watch.js';
import { fakeTime, FAKE_T0 } from './fakeTime.js';
import { DEFAULT_TEST_ROSTER, seedRoster, testDeps } from './helpers.js';
import { quietWatcher } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const ID = 'claude-demo';
const NOW = FAKE_T0;
const FRACTION_MS = 30_000.4183;
const dead = new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' }));

const seedSession = (home: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields = { wrapper: 'claude', project: 'demo', workdir: `/data/projects/${ID}`, uuid: '1'.repeat(36), started: '1' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${ID}.${k}`), v);
};

/** A watcher on a fake clock over a fixture home with one live coordinator generation of `ID`, whose accumulator the lane has
 *  advanced to `FRACTION_MS` over two passes, and a hold-off set on it by the store's own writer. */
async function withHoldOff(run: (o: { w: FleetWatcher; coord: CoordStore; home: string; advance: (ms: number) => void }) => Promise<void>): Promise<void> {
  const home = mkTmp('ccrc-holdoff-asm-');
  seedRoster(home, DEFAULT_TEST_ROSTER);
  seedSession(home);
  const cfg = loadConfig({ CCRC_HOME: home, CCRC_PROJECTS_ROOT: mkTmp('ccrc-projects-') } as never);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const time = fakeTime({ wallMs: NOW, monoMs: 1_000_000.125 });
  let mono = 1_000_000_000;
  const deps = { ...testDeps(home), cfg, coord, time: time.ports, monotonicMs: () => mono };
  const w = new FleetWatcher(deps as never, new Bus(), 10_000);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const start = coord.insertStart({ sessionId: ID, reportId: 'r-holdoff-1', uuid: '11111111-2222-3333-4444-555555555555',
      source: 'startup', model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: NOW, receivedAt: NOW });
    if (!start.ok) throw new Error('start not recorded');
    const mint: MintInput = { identity: ID, sessionId: ID, role: 'coordinator', term: 1, rowIncarnation: null, startId: start.id,
      startReportedAt: NOW, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'crashed', mono: 1_000,
      proc: 'proc-before', now: NOW };
    if (!coord.mintGeneration(mint, null, false).ok) throw new Error('mint');
    // The first pass re-anchors the stamp on this process; the second, a fractional lane period later, observes that much.
    await w.sweepGenerations([], NOW);
    time.advance(FRACTION_MS);
    mono += RENEWAL_LANE_PERIOD_MS;
    await w.sweepGenerations([], NOW + FRACTION_MS);
    const listed = coord.liveGenerations();
    if (!listed.ok) throw new Error(listed.detail);
    const g = listed.rows[0]!;
    expect(g.observed.ms).toBeCloseTo(FRACTION_MS, 6);
    expect(Number.isInteger(g.observed.ms)).toBe(false);
    if (!coord.setHoldOff(g.id, genExpectOf(g)).changed) throw new Error('hold-off not set');
    await run({ w, coord, home, advance: (ms) => time.advance(ms) });
  } finally {
    warn.mockRestore();
    await quietWatcher(w);
    coord.db.close();
  }
}

const rowOf = (fleet: FleetSession[]): FleetSession => fleet.find((s) => s.id === ID)!;
const assemble = (home: string, coord: CoordStore, w: FleetWatcher, nowS: number): Promise<FleetSession[]> =>
  assembleFleet(localIO, loadConfig({ CCRC_HOME: home }), dead, liveStateReaderOver(localIO), nowS, {
    coord, generationHeadroom: w.currentGenerationHeadroom(), generationLane: w.currentGenerationLane(),
  });

describe('the hold-off reaches the console through the assembly (F1, F4)', { timeout: 60_000 }, () => {
  it('a hold-off set on a fractional accumulator reads, by the one reader, as a whole-ms end the lane observation anchors', async () => {
    await withHoldOff(async ({ w, coord, home }) => {
      const sample = w.currentGenerationLane();
      expect(sample).not.toBeNull();
      const g = sessionGenerationOf(rowOf(await assemble(home, coord, w, Math.floor((NOW + FRACTION_MS) / 1000))));
      expect(g.kind).toBe('live');
      if (g.kind !== 'live') return;
      // The pass's mode rides with it: this fixture's continuity row is not armed, so the pass, and the frame, are in shadow.
      expect(sample!.live).toBe(false);
      expect(g.lane).toBe('shadow');
      expect(g.holdOff).not.toBeNull();
      expect(Number.isSafeInteger(g.holdOff!.until)).toBe(true);
      // Observed 30 000.4183 ms at wall NOW + 30 000.4183, and the store set the end at the whole 30 000 + HOLD_OFF_MS.
      expect(g.holdOff!.until).toBe(NOW + 30_000 + HOLD_OFF_MS);
    });
  });
});

describe('the end does not move from frame to frame between lane passes (F5)', { timeout: 60_000 }, () => {
  it('two frames built 2 s apart within one lane period carry the same end', async () => {
    await withHoldOff(async ({ w, coord, home, advance }) => {
      const nowS = Math.floor((NOW + FRACTION_MS) / 1000);
      const first = rowOf(await assemble(home, coord, w, nowS)).generation;
      advance(2_000);
      const second = rowOf(await assemble(home, coord, w, nowS + 2)).generation;
      expect(first).toHaveProperty('holdOff');
      expect(second).toEqual(first);
    });
  });
});
