// The unattended lane's wiring (plan `2026-12-12-coordinator-unattended-work.md` Task U1-7, step 3a; spec §3.6, §6.1): what
// `unattendedWiring.ts` hands the lane. The cap fact first (today's count, then the armed read only on a full pass, never
// `room`), the fill's one row read, the step's hand-over, and one case over a real store and the real watcher. Neutral names only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CoordStore } from '../src/coord/store.js';
import type { FleetIO } from '../src/io.js';
import type { SessionRecord } from '../src/registry.js';
import type { StallArming, StallSessionInput, StallWorker } from '../src/coord/stall.js';
import type { WorkerFacts } from '../src/coord/dispatchDecide.js';
import { STOP_DONE_PARKED_IDLE_MS } from '../src/stopDone.js';
import { CAP_COUNTS_WORKING_LANE } from '../../shared/lane-arm.js';
import { unattendedCapOf, unattendedFillRow, unattendedStep, type FillReads } from '../src/unattendedWiring.js';
import * as lane from '../src/coord/unattendedLane.js';
import { H, MIN, T0, PROG, World, min } from './helpers/unattendedGateFixture.js';

vi.mock('../src/coord/unattendedLane.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/coord/unattendedLane.js')>();
  return { ...actual, unattendedPass: vi.fn(actual.unattendedPass) };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

type CapCoord = Parameters<typeof unattendedCapOf>[0];
/** A cap coordinator over fixed answers: `limit` (the stored number, an override so the host is not asked), the counted runs, and the
 *  `cap-counts-working` row's choice. A `throws` marker makes `caps` fail, as a store that cannot be read does. */
function capCoord(o: { limit: number; counted: readonly { runId: number; sessionId: string | null }[]; live?: boolean; throws?: boolean }): CapCoord {
  return {
    caps: () => { if (o.throws === true) throw new Error('fixture: the caps cannot be read'); return { maxConcurrentWorkers: o.limit }; },
    capMode: () => 'override',
    capsCountedRuns: () => o.counted,
    adaptiveCapRead: () => ({ kind: 'absent' }),
    laneArmSetting: (lane: string) => (o.live === true && lane === CAP_COUNTS_WORKING_LANE
      ? { kind: 'row', choice: 'live', updatedAt: T0 - H, importedAt: null, imported: null } : { kind: 'absent' }),
  } as unknown as CapCoord;
}
const counted = (n: number): { runId: number; sessionId: string }[] => Array.from({ length: n }, (_, i) => ({ runId: i + 1, sessionId: `worker-${i + 1}` }));
/** A worker the armed read measures `waiting`: awake and idle, quiet for the parked-idle bound, nothing running. */
const WAITING: WorkerFacts = {
  kind: 'awake', turn: 'idle', rowBusy: false,
  mark: {
    ok: true, sessionId: 'u', state: 'done', event: 'Stop', at: T0 - STOP_DONE_PARKED_IDLE_MS - MIN, turnAt: T0 - STOP_DONE_PARKED_IDLE_MS - 2 * MIN,
    stopAt: T0 - STOP_DONE_PARKED_IDLE_MS - MIN, bg: 0, bgKinds: [], bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [],
    crons: 0, graceUntil: null,
  },
};

describe('unattendedCapOf: the cap as the lane receives it', () => {
  it('answers full at the cap and room under it, and reads no worker for either when the row is not Live', async () => {
    const workerFacts = vi.fn(async () => WAITING);
    expect(await unattendedCapOf(capCoord({ limit: 2, counted: counted(2) }), undefined, undefined, workerFacts)).toEqual({ kind: 'full', freedSlot: false });
    expect(await unattendedCapOf(capCoord({ limit: 3, counted: counted(2) }), undefined, undefined, workerFacts)).toEqual({ kind: 'room' });
    expect(workerFacts).not.toHaveBeenCalled();
  });

  it('answers room under the cap with the row Live and still reads no worker (the armed read comes only on a full count)', async () => {
    const workerFacts = vi.fn(async () => WAITING);
    expect(await unattendedCapOf(capCoord({ limit: 3, counted: counted(2), live: true }), undefined, undefined, workerFacts)).toEqual({ kind: 'room' });
    expect(workerFacts).not.toHaveBeenCalled();
  });

  it('answers unmeasured when the caps or the counted runs cannot be read', async () => {
    const workerFacts = vi.fn(async () => WAITING);
    const failing = await unattendedCapOf(capCoord({ limit: 2, counted: counted(2), throws: true }), undefined, undefined, workerFacts);
    expect(failing.kind).toBe('unmeasured');
    const counting = { ...capCoord({ limit: 2, counted: [] }), capsCountedRuns: () => { throw new Error('fixture: the runs cannot be read'); } } as unknown as CapCoord;
    expect((await unattendedCapOf(counting, undefined, undefined, workerFacts)).kind).toBe('unmeasured');
  });

  it('with cap-counts-working Live, a full count and one counted worker waiting: full with a freed slot, never room', async () => {
    const facts = new Map<string, WorkerFacts>([['worker-1', WAITING], ['worker-2', { kind: 'awake', turn: 'busy', rowBusy: false, mark: WAITING.kind === 'awake' ? WAITING.mark : { ok: false, reason: 'absent' } }]]);
    const workerFacts = vi.fn(async (id: string) => facts.get(id)!);
    const out = await unattendedCapOf(capCoord({ limit: 2, counted: counted(2), live: true }), undefined, undefined, workerFacts);
    expect(out).toEqual({ kind: 'full', freedSlot: true });
    // One read per counted session, taken only on this pass.
    expect(workerFacts).toHaveBeenCalledTimes(2);
  });

  it('with the row not Live at the same count: full, no freed slot, no worker read', async () => {
    const workerFacts = vi.fn(async () => WAITING);
    expect(await unattendedCapOf(capCoord({ limit: 2, counted: counted(2), live: false }), undefined, undefined, workerFacts)).toEqual({ kind: 'full', freedSlot: false });
    expect(workerFacts).not.toHaveBeenCalled();
  });

  it('with the row Live and every counted worker busy: full and no freed slot', async () => {
    const busy: WorkerFacts = { kind: 'awake', turn: 'busy', rowBusy: false, mark: WAITING.kind === 'awake' ? WAITING.mark : { ok: false, reason: 'absent' } };
    expect(await unattendedCapOf(capCoord({ limit: 2, counted: counted(2), live: true }), undefined, undefined, async () => busy)).toEqual({ kind: 'full', freedSlot: false });
  });
});

describe('unattendedFillRow: a bound coordinator the judges never reach', () => {
  const ARMING: StallArming = { disabled: false, live: false, escalate: false } as StallArming;
  const row = (over: Partial<SessionRecord> = {}): SessionRecord =>
    ({ id: 'lane-a-coord', wrapper: 'claude-a', project: 'project-a', workdir: '/w/project-a', uuid: 'u-1', unmeasured: [], ...over }) as unknown as SessionRecord;
  const turnJson = (uuid: string): string => JSON.stringify({
    v: 1, sessionId: uuid, state: 'done', event: 'Stop', at: T0 - H, turnAt: T0 - H - MIN, stopAt: T0 - H, bg: 0, bgKinds: '', bgIds: '', err: null,
    restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', producedAt: 'none',
  });
  const reads = (o: { content?: string | null; mail?: boolean; pane?: number | null } = {}): FillReads => ({
    io: { readFileMeasured: async () => (o.content === null ? { ok: false, reason: 'absent' } : { ok: true, content: o.content ?? turnJson('u-1') }) } as unknown as FleetIO,
    registryDir: '/reg',
    store: { stallMailFor: () => (o.mail === false ? { ok: false, kind: 'unreadable', detail: 'fixture' } : { ok: true, mail: [], deliveries: [] }) } as unknown as FillReads['store'],
    sessions: [{ id: 'lane-a-coord', wrapper: 'claude-a' } as never],
    panePids: new Map([['lane-a-coord', o.pane === undefined ? 4343 : o.pane]]),
    now: T0, arming: ARMING, paused: false,
    live: async () => ({ live: { ok: false, reason: 'no-pane' } as never, startedAt: 1234 }),
    worker: (): StallWorker => ({ present: false }),
  });
  const build = vi.fn((id: string, worker: StallWorker, mark: unknown, liveStartedAt: number | null, read: { mail: unknown; deliveries: unknown }, arming: StallArming, paused: boolean): StallSessionInput =>
    ({ sessionId: id, role: 'other', run: null, worker, mark, liveStartedAt, markUnreadableSince: null, mail: read.mail, deliveries: read.deliveries, notices: [], arming, coordinationPaused: paused }) as unknown as StallSessionInput);

  it('answers the row\'s input, built from the closures it was handed', async () => {
    const si = await unattendedFillRow(row(), reads(), build as never);
    expect(si).toMatchObject({ sessionId: 'lane-a-coord', role: 'other', run: null, liveStartedAt: 1234, coordinationPaused: false, notices: [] });
    expect(si!.mark).toMatchObject({ ok: true, state: 'done' });
  });

  it('answers none for a row whose identity is unmeasured, whose pane is gone, whose mail cannot be read, or whose reads throw', async () => {
    expect(await unattendedFillRow(row({ unmeasured: ['uuid'] } as never), reads(), build as never)).toBeNull();
    expect(await unattendedFillRow(row(), reads({ pane: null }), build as never)).toBeNull();
    expect(await unattendedFillRow(row(), reads({ mail: false }), build as never)).toBeNull();
    const throwing = { ...reads(), live: async () => { throw new Error('fixture: the live read failed'); } } as FillReads;
    expect(await unattendedFillRow(row(), throwing, build as never)).toBeNull();
  });
});

describe('unattendedStep: what it hands the lane', () => {
  it('hands the lane the cap fact and the work map\'s verdicts reading, over the pass\'s own inputs', async () => {
    const world = await World.standard({ run: null });
    const judged = { runs: new Map(), sessions: new Map() };
    const verdicts = new Map([[7, { stuck: null, blockedBy: null }]]);
    const pass = vi.mocked(lane.unattendedPass);
    pass.mockImplementationOnce(() => undefined);
    await unattendedStep({ plan: world.plan, notifyLog: world.notifyLog }, world.coord, judged, {
      paused: false, arming: { disabled: false, live: false, escalate: false } as StallArming, now: min(3), gapMs: 150_000,
      runVerdicts: { all: () => verdicts as never }, hostMachine: undefined, adaptiveLanePass: undefined, workerFacts: undefined,
    });
    expect(pass).toHaveBeenCalledTimes(1);
    const args = pass.mock.calls[0]![3];
    expect(args).toMatchObject({ paused: false, now: min(3), gapMs: 150_000 });
    expect(args.verdicts).toEqual(new Map([[7, { stuck: false, blockedBy: null }]]));
    expect(args.cap.kind === 'full' || args.cap.kind === 'room' || args.cap.kind === 'unmeasured').toBe(true);
    expect(pass.mock.calls[0]![2]).toBe(judged);
  });
});

describe('one read of a programme\'s work runs per pass (D-9885)', () => {
  it('the work map and the run facts share one programmeWorkRuns read for each programme the pass judges', async () => {
    const world = await World.standard();
    const pass = vi.mocked(lane.unattendedPass);
    await world.run(3);
    const last = pass.mock.calls.at(-1)!;
    const reads = vi.spyOn(world.coord, 'programmeWorkRuns');
    await unattendedStep({ plan: world.plan, notifyLog: world.notifyLog }, world.coord, last[2], {
      paused: false, arming: last[3].arming, now: min(4), gapMs: 150_000, runVerdicts: { all: () => new Map() },
      hostMachine: undefined, adaptiveLanePass: undefined, workerFacts: undefined,
    });
    const perProgramme = new Map<string, number>();
    for (const [program] of reads.mock.calls) perProgramme.set(program, (perProgramme.get(program) ?? 0) + 1);
    expect(perProgramme.get(PROG)).toBe(1);
    expect([...perProgramme.values()].every((n) => n === 1)).toBe(true);
  });
});

describe('over a real store and the real watcher: a full cap with a freed slot', () => {
  /** The real watcher's passes to +3 (B's episode open, cap room), then ONE wiring call over a Proxy of the same store that
   *  answers a cap of one, the counted run's worker and the `cap-counts-working` row as the case says, with the judged inputs
   *  the last real pass handed the lane. */
  const stepAt4 = async (live: boolean): Promise<{ world: World; admit: ReturnType<typeof vi.spyOn> }> => {
    const world = await World.standard();
    const admit = vi.spyOn(world.w, 'admitFreedSlot');
    const pass = vi.mocked(lane.unattendedPass);
    await world.run(3);
    const last = pass.mock.calls.at(-1)!;
    const over: Record<string, unknown> = {
      caps: () => ({ maxConcurrentWorkers: 1 }),
      capMode: () => 'override',
      capsCountedRuns: () => [{ runId: 1, sessionId: 'worker-a' }],
      laneArmSetting: (l: string) => (live && l === CAP_COUNTS_WORKING_LANE
        ? { kind: 'row', choice: 'live', updatedAt: T0 - H, importedAt: null, imported: null } : { kind: 'absent' }),
    };
    const proxied = new Proxy(world.coord, {
      get: (t, k) => { if (typeof k === 'string' && k in over) return over[k]; const v = (t as never as Record<string | symbol, unknown>)[k]; return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v; },
    });
    vi.setSystemTime(min(4));
    await unattendedStep({ plan: world.plan, notifyLog: world.notifyLog }, proxied, last[2], {
      paused: false, arming: last[3].arming, now: min(4), gapMs: 150_000, runVerdicts: { all: () => new Map() },
      hostMachine: undefined, adaptiveLanePass: undefined, workerFacts: async () => WAITING,
    });
    return { world, admit };
  };

  it('counts the programme\'s capFullFreedSlot with a waiting worker under a Live row, answers full and never room, and never asks the freed-slot window', async () => {
    const { world, admit } = await stepAt4(true);
    const pass = vi.mocked(lane.unattendedPass);
    expect(pass.mock.calls.at(-1)![3].cap).toEqual({ kind: 'full', freedSlot: true });
    expect(admit).not.toHaveBeenCalled();
    expect(Number(world.programmeRow(PROG)?.capFullFreedSlot ?? 0)).toBe(1);
    // The episode is suspended for the cap, never ended by it.
    expect(world.episodes({ ticket: 'tb' })).toHaveLength(1);
    expect(world.episodes({ ticket: 'tb' })[0]).toMatchObject({ endedBy: null, stepWord: 'cap-full' });
  });

  it('with the row not Live at the same count, the programme counts no freed slot', async () => {
    const { world, admit } = await stepAt4(false);
    expect(vi.mocked(lane.unattendedPass).mock.calls.at(-1)![3].cap).toEqual({ kind: 'full', freedSlot: false });
    expect(admit).not.toHaveBeenCalled();
    expect(Number(world.programmeRow(PROG)?.capFullFreedSlot ?? 0)).toBe(0);
  });
});

// Keeps the store type import used by the cap fake's casts.
export type { CoordStore };
