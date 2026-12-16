// Coordinator unattended work, wave C2, Task C2-1 (plan 2026-12-12-coordinator-unattended-work; spec
// 2026-12-12-coordinator-unattended-work-design.md §9.2, Table 14): a coordinator's soft renewal of the `wave-boundary` or
// `new-install` row waits while its bound programme has a step that stands ready and that nobody holds, at most
// `READY_WAIT_MAX_MS` from the due's `dueSince`. `probe-failed`, every hard row and every other role never wait, and an unmeasured
// reading never waits (the module's stated departure).
//
// Two halves. The decider (`softRenewal.ts#softRenewalMay` and `readyWaitApplies`), pure. Then the lane, pass-driven: the
// unattended stall pass (`World.pass`, over `helpers/unattendedGateFixture.ts`'s real `coord.db`) opens the episodes and reads the
// coordinator's words live, and only then does `generationsPass` take the soft reading (`generationsLane.ts#softInputsOf`), through
// `GenerationsCoord`'s `activeBoundProgrammesOf` and `stepWordsAt`, counted by `unattended.ts#openUnsuspendedCountOf`. The due is
// handed in through `GenerationsDeps.decide.renewalDue` (the trigger rows' own readings are pinned elsewhere), and the real
// `softRenewalMay` is wrapped to record each input it is asked.
//
// Neutral names only (this repository is public). Raw SQL, said where used: `prog-b` and its one planned run, which makes the lane
// read the session as a coordinator (as `continuity-renewal-momentum.test.ts` does), and the generation's role for the Overlord case.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  generationsPass, type EmptyTries, type GenerationsDeps, type GenerationsInput, type GenerationsResult, type GenReadings, type RegistryFacts,
} from '../src/continuity/generationsLane.js';
import { genExpectOf, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import { READY_WAIT_MAX_MS, readyWaitApplies, softRenewalMay, type SoftInputs } from '../src/continuity/softRenewal.js';
import { RENEWAL_ROWS, TRIGGER_CLASS, type RenewalDue } from '../src/continuity/renewalDue.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { UsageRead } from '../src/usage.js';
import type { CoordStore } from '../src/coord/store.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import { LEAST_AGE_MS, ON_SCHEDULE_WAIT_MS, RENEWAL_LANE_PERIOD_MS, RENEWAL_TRIGGERS, type RenewalTrigger } from '../../shared/continuity.js';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import { STALL_SWEEP_MS } from '../src/laneSchedule.js';
import { fakeTime } from './fakeTime.js';
import { softBase } from './sim/renewalDeciderSets.js';
import { COORD, COORD_PID, COORD_UUID, F_PLAN, H, MIN, PROG, PROJECT, T0, World, at, type PlanSpec } from './helpers/unattendedGateFixture.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const M = (value: boolean) => ({ kind: 'measured', value }) as const;
const UNMEASURED = { kind: 'unmeasured', why: 'x' } as const;
const NA = { kind: 'not-applicable' } as const;

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The decider
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('softRenewalMay: the ready-unheld wait (spec §9.2)', () => {
  const base: SoftInputs = { ...softBase('coordinator'), readyUnheld: M(true) };

  it('ready work unheld waits `ready-unheld`; none, unmeasured or not applicable starts', () => {
    expect(softRenewalMay(base)).toEqual({ start: false, waitFor: 'ready-unheld' });
    expect(softRenewalMay({ ...base, readyUnheld: M(false) })).toEqual({ start: true });
    expect(softRenewalMay({ ...base, readyUnheld: UNMEASURED })).toEqual({ start: true });   // the stated departure: never waits
    expect(softRenewalMay({ ...base, readyUnheld: NA })).toEqual({ start: true });
  });

  it('the ceiling: it waits up to READY_WAIT_MAX_MS (2 hours) from the due, and goes on at it', () => {
    expect(READY_WAIT_MAX_MS).toBe(2 * H);
    expect(softRenewalMay({ ...base, dueSinceObservedMs: READY_WAIT_MAX_MS - 1 })).toEqual({ start: false, waitFor: 'ready-unheld' });
    expect(softRenewalMay({ ...base, dueSinceObservedMs: READY_WAIT_MAX_MS })).toEqual({ start: true });
    // A due time that is not a number never makes it wait.
    expect(softRenewalMay({ ...base, dueSinceObservedMs: Number.NaN })).toEqual({ start: true });
  });

  it('it is read before the on-schedule early start: the 30-minute start waits for it too', () => {
    const sched: SoftInputs = { ...base, mode: 'on-schedule', dueSinceObservedMs: ON_SCHEDULE_WAIT_MS, hibernateHold: { held: true, reason: 'pane' } };
    expect(softRenewalMay(sched)).toEqual({ start: false, waitFor: 'ready-unheld' });
    expect(softRenewalMay({ ...sched, readyUnheld: M(false) })).toEqual({ start: true });
    expect(softRenewalMay({ ...sched, dueSinceObservedMs: READY_WAIT_MAX_MS })).toEqual({ start: true });
  });

  it('it comes after least age, hold-off, budget and the Overlord first, and before the hold, readers and the break', () => {
    expect(softRenewalMay({ ...base, generationAgeObservedMs: 0 })).toEqual({ start: false, waitFor: 'least-age' });
    expect(softRenewalMay({ ...base, softRenewalsInWindow: 3 })).toEqual({ start: false, waitFor: 'budget' });
    expect(softRenewalMay({ ...base, overlordOutsideActive: true })).toEqual({ start: false, waitFor: 'overlord-first' });
    expect(softRenewalMay({ ...base, hibernateHold: { held: true, reason: 'pane' } })).toEqual({ start: false, waitFor: 'ready-unheld' });
    expect(softRenewalMay({ ...base, readersRunning: { kind: 'measured', value: 1 } })).toEqual({ start: false, waitFor: 'ready-unheld' });
    expect(softRenewalMay({ ...base, operatorQuietObservedMs: { kind: 'measured', value: 0 } })).toEqual({ start: false, waitFor: 'ready-unheld' });
  });
});

describe('readyWaitApplies: Table 14, which soft rows wait', () => {
  it('a coordinator\'s wave-boundary and new-install, and nothing else of any role', () => {
    const waiting: string[] = [];
    for (const role of FLEET_ROLE_NAMES) {
      for (const why of [...RENEWAL_TRIGGERS, null] as const) if (readyWaitApplies(role, why)) waiting.push(`${role} ${why}`);
    }
    expect(waiting.sort()).toEqual(['coordinator new-install', 'coordinator wave-boundary']);
  });

  it('probe-failed and every hard row of the coordinator never wait', () => {
    expect(readyWaitApplies('coordinator', 'probe-failed')).toBe(false);
    const hard = RENEWAL_ROWS.coordinator.filter((t) => TRIGGER_CLASS[t] === 'hard');
    expect(hard.length).toBeGreaterThan(0);
    for (const t of hard) expect(readyWaitApplies('coordinator', t), t).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The lane, pass-driven
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

const OTHER_PROG = 'prog-b';
/** A second coordinator and its own programme (review 6094 F1's case). Neutral names. */
const THIRD_PROG = 'prog-c';
const OTHER_COORD = 'coord-b';
const OTHER_UUID = 'd'.repeat(36);
const OTHER_PID = 4242;
const FREE: DrainRead = { held: false };
const usage: UsageRead = { kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens: 10_000, ctxWindow: 1_000_000, cost: null, cacheExpiresAt: null, stale: false,
} };
/** A young conversation nowhere near a due, its drain free: the due is handed in by `decide.renewalDue`. */
const calm: GenReadings = { usage, compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never, behind: { kind: 'measured', value: false }, drain: FREE };

interface LaneOpts {
  /** The plan of `prog-a` (default F's: phase 1 lists `ta` and `tb`). */
  plan?: PlanSpec;
  /** The due the lane is handed on every pass (default a soft `wave-boundary`). */
  why?: RenewalTrigger;
  /** The store reads that throw while named here (set after the rig is built). */
  fail?: Set<string>;
}

interface Lane {
  readonly world: World;
  readonly s: CoordStore;
  /** Every input the real `softRenewalMay` was asked, in order. */
  readonly asked: SoftInputs[];
  wall(): number;
  /** One generations pass now (its waits are the answer). */
  pass(): GenerationsResult;
  /** One judged unattended stall pass now, a whole sweep after the last. */
  stall(): Promise<void>;
  gen(): GenRow;
}

/** A coordinator bound to `prog-a` (no open run there), its live generation active and proven, the continuity row live. The lane
 *  reads the session as a coordinator by the planned run it claims in `prog-b`, which is not bound to it. */
async function lane(o: LaneOpts = {}): Promise<Lane> {
  const world = await World.create();
  const s = world.coord;
  world.addSession({ id: COORD, uuid: COORD_UUID, pid: COORD_PID });
  world.startProgramme(PROG, COORD, COORD_UUID, T0 - 5 * H);
  world.putPlan(PROG, o.plan ?? F_PLAN, T0 - 5 * H + MIN);
  // RAW SQL: `prog-b` and its one `planned` run claimed by the coordinator (the store's open refuses a claimant that owns `prog-a`).
  s.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES (?, 'P', 1, 'active')").run(OTHER_PROG);
  s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES (?, 1, 2, ?, 'planned', ?, 1, 'work')")
    .run(OTHER_PROG, PROJECT, COORD);
  at(T0 - 2 * H);
  world.setIdle(COORD, T0 - 2 * H - 5 * MIN);
  s.setLaneArm(CONTINUITY_LANE, 'live', 1);

  const wall = (): number => Date.now();
  const asked: SoftInputs[] = [];
  const fail = o.fail ?? new Set<string>();
  const coord = new Proxy(s, {
    get(target, k, recv) {
      if (typeof k === 'string' && fail.has(k)) return () => { throw new Error(`fixture: ${k} failed`); };
      const v = Reflect.get(target, k, recv);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  const why = o.why ?? 'wave-boundary';
  const due = (): RenewalDue => ({ due: true, cls: TRIGGER_CLASS[why], why, blind: [] });
  let duesOn = false;
  const deps: GenerationsDeps = {
    coord, clock: { wall, mono: wall }, entropy: fakeTime().ports.entropy, proc: 'p1', log: () => {}, retried: new Set(), emptyTries: new Map() as EmptyTries,
    decide: {
      renewalDue: () => (duesOn ? due() : { due: false, blind: [] }),
      softRenewalMay: (i) => { asked.push(i); return softRenewalMay(i); },
    },
  } as GenerationsDeps;
  const registry: RegistryFacts[] = [{ id: COORD, uuid: COORD_UUID, lane: 'lane-a', child: { kind: 'none' } }];
  const liveRows = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows; };
  const pass = (): GenerationsResult => {
    const m = new Map<number, GenReadings>();
    for (const g of liveRows()) m.set(g.id, calm);
    return generationsPass(deps, { registry, readings: m, listedAt: wall() + 1, canRenew: true, names: [] } as GenerationsInput);
  };
  const r: Lane = {
    world, s, asked, wall, pass, gen: () => liveRows()[0]!,
    stall: async () => { at(wall() + STALL_SWEEP_MS); await world.pass((wall() - T0) / MIN); },
  };
  // The first generation: a start, one pass to mint it, stepped to `active` as a proven generation; then aged past its least age
  // one lane period at a time (observed time advances at most two periods a pass), with no due yet.
  const st = s.insertStart({ sessionId: COORD, reportId: 'r-1', uuid: COORD_UUID, source: 'startup', model: 'claude-opus-5-5', rowIncarnation: 'inc-1',
    reportedAt: wall(), receivedAt: wall() });
  if (!st.ok) throw new Error('fixture: start not recorded');
  pass();
  const g = r.gen();
  if (!s.stepGeneration(g.id, genExpectOf(g), GEN_ACTIVE, true, wall()).changed) throw new Error('fixture: the generation did not step');
  while (r.gen().observed.ms - r.gen().mintedObservedMs < LEAST_AGE_MS) { at(wall() + RENEWAL_LANE_PERIOD_MS); pass(); }
  duesOn = true;
  return r;
}

/** The soft reading the newest soft decision was asked. */
const lastReading = (r: Lane): SoftInputs['readyUnheld'] => r.asked.at(-1)!.readyUnheld;

describe('the lane takes the soft reading from the bound programmes\' episodes (generationsLane.ts#softInputsOf)', () => {
  it('a step that stands ready and nobody holds: the reading is measured true and the renewal waits `ready-unheld`', async () => {
    const r = await lane();
    await r.stall();
    expect(r.world.episodes().length).toBeGreaterThan(0);
    expect(r.world.episodes().every((e) => e.stepWord === null)).toBe(true);
    const res = r.pass();
    expect(lastReading(r)).toEqual(M(true));
    expect(res.waits).toEqual({ 'ready-unheld': 1 });
  });

  it('new-install waits the same', async () => {
    const r = await lane({ why: 'new-install' });
    await r.stall();
    const res = r.pass();
    expect(lastReading(r)).toEqual(M(true));
    expect(res.waits).toEqual({ 'ready-unheld': 1 });
  });

  it('a bound programme with no open run still waits (the open-run claims are not its programmes)', async () => {
    const r = await lane();
    await r.stall();
    expect(r.s.db.prepare("SELECT COUNT(*) AS n FROM runs WHERE program = ?").get(PROG)).toEqual({ n: 0 });
    r.pass();
    expect(lastReading(r)).toEqual(M(true));
  });

  it('every open episode carries a step-side word (a programme block): the reading is measured false and the renewal goes on', async () => {
    const r = await lane();
    r.s.insertCall(PROG, COORD, { class: 'block', runId: null, question: null, options: null, chosen: 'wait for the shared build',
      why: 'the build is running', reversible: true, wakeOn: 'disk' }, null, r.wall());
    await r.stall();
    expect(r.world.episodes().length).toBeGreaterThan(0);
    expect(r.world.episodes().every((e) => e.stepWord === 'block')).toBe(true);
    const res = r.pass();
    expect(lastReading(r)).toEqual(M(false));
    expect(res.waits['ready-unheld']).toBeUndefined();
  });

  it('another coordinator\'s programme with ready work unheld is not this one\'s: measured false (review 6094 F1, the session filter)', async () => {
    const r = await lane();
    // This coordinator's own programme: every episode blocked.
    r.s.insertCall(PROG, COORD, { class: 'block', runId: null, question: null, options: null, chosen: 'wait for the shared build',
      why: 'the build is running', reversible: true, wakeOn: 'disk' }, null, r.wall());
    // A second ACTIVE programme bound to another session, its plan with a current phase, nothing blocked.
    r.world.addSession({ id: OTHER_COORD, uuid: OTHER_UUID, pid: OTHER_PID });
    r.world.startProgramme(THIRD_PROG, OTHER_COORD, OTHER_UUID, r.wall());
    r.world.putPlan(THIRD_PROG, { tickets: ['tc', 'td'], phases: [{ key: 'q1', refs: ['tc', 'td'] }] }, r.wall(), 'e3');
    r.world.setIdle(OTHER_COORD, r.wall() - 5 * MIN);
    await r.stall();
    expect(r.s.activeBoundProgrammesOf().find((b) => b.program === THIRD_PROG)?.coordinator).toBe(OTHER_COORD);
    expect(r.world.episodes().length).toBeGreaterThan(0);
    expect(r.world.episodes().every((e) => e.stepWord === 'block')).toBe(true);
    const others = r.world.episodes({ program: THIRD_PROG });
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((e) => e.stepWord === null && e.endedOff === null)).toBe(true);
    const res = r.pass();
    expect(lastReading(r)).toEqual(M(false));
    expect(res.waits['ready-unheld']).toBeUndefined();
  });

  it('a plan with no current phase opens no episode: measured false', async () => {
    const r = await lane({ plan: { tickets: ['ta', 'tb'], phases: [] } });
    await r.stall();
    expect(r.world.episodes()).toEqual([]);
    r.pass();
    expect(lastReading(r)).toEqual(M(false));
  });

  it('an unmeasured read never waits', async () => {
    const fail = new Set<string>();
    const r = await lane({ fail });
    await r.stall();
    fail.add('stepWordsAt');
    const res = r.pass();
    expect(lastReading(r).kind).toBe('unmeasured');
    expect(res.waits['ready-unheld']).toBeUndefined();
  });

  it('probe-failed reads not applicable', async () => {
    const r = await lane({ why: 'probe-failed' });
    await r.stall();
    const res = r.pass();
    expect(lastReading(r)).toEqual(NA);
    expect(res.waits['ready-unheld']).toBeUndefined();
  });

  it('a hard row is never asked the soft question, and is fed', async () => {
    const r = await lane({ why: 'hard-cap' });
    await r.stall();
    const before = r.asked.length;
    const res = r.pass();
    expect(r.asked.length).toBe(before);
    expect(res.waits).toEqual({});
  });

  it('another role (the Overlord) reads not applicable', async () => {
    const r = await lane();
    await r.stall();
    // RAW SQL: the live generation's role, as an Overlord's would read.
    r.s.db.prepare("UPDATE continuity_generations SET role = 'overlord' WHERE id = ?").run(r.gen().id);
    r.pass();
    expect(lastReading(r)).toEqual(NA);
  });

  it('it goes on past READY_WAIT_MAX_MS from the due', async () => {
    const r = await lane();
    await r.stall();
    expect(r.pass().waits).toEqual({ 'ready-unheld': 1 });
    let res = r.pass();
    while (res.waits['ready-unheld'] === 1) { at(r.wall() + 2 * RENEWAL_LANE_PERIOD_MS); res = r.pass(); }
    const last = r.asked.at(-1)!;
    expect(last.readyUnheld).toEqual(M(true));
    expect(last.dueSinceObservedMs).toBeGreaterThanOrEqual(READY_WAIT_MAX_MS);
    expect(r.asked.at(-2)!.dueSinceObservedMs).toBeLessThan(READY_WAIT_MAX_MS);
    expect(res.waits['ready-unheld']).toBeUndefined();
  });
});

// The coordinator-side words (spec §9.2): each is read live by the stall pass and stored nowhere, so a step whose coordinator reads
// one still stands ready, and the renewal waits for it. Each word is driven through a judged pass, then the soft reading is taken.
describe('a coordinator-side word does not lower the count: the renewal still waits', () => {
  it('busy (a working marker and a busy live word, judged a whole sweep after the last pass)', async () => {
    const r = await lane();
    await r.stall();
    r.world.setBusy(COORD, r.wall());
    await r.stall();
    expect(r.world.programmeRow()?.lastJudgedAt).toBe(r.wall());
    expect(r.world.episodes().every((e) => e.stepWord === null)).toBe(true);
    r.pass();
    expect(lastReading(r)).toEqual(M(true));
  });

  it('limit (the session stranded on its account limit)', async () => {
    const r = await lane();
    await r.stall();
    r.world.strand(COORD, r.wall());
    await r.stall();
    expect(r.world.programmeRow()?.lastJudgedAt).toBe(r.wall());
    expect(r.world.episodes().every((e) => e.stepWord === null)).toBe(true);
    r.pass();
    expect(lastReading(r)).toEqual(M(true));
  });

  it('renewing (the generation in its walk at the stall pass, then back at rest)', async () => {
    const r = await lane();
    await r.stall();
    const g = r.gen();
    if (!r.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft' }, true, r.wall()).changed) throw new Error('fixture: step');
    await r.stall();
    expect(r.world.programmeRow()?.lastJudgedAt).toBe(r.wall());
    const g2 = r.gen();
    if (!r.s.stepGeneration(g2.id, genExpectOf(g2), GEN_ACTIVE, true, r.wall()).changed) throw new Error('fixture: step back');
    expect(r.world.episodes().every((e) => e.stepWord === null)).toBe(true);
    r.pass();
    expect(lastReading(r)).toEqual(M(true));
  });
});
