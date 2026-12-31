// The momentum release gate, red by behaviour (coordinator unattended work, plan 2026-12-12-coordinator-unattended-work, Task M2-0;
// spec 2026-12-12-coordinator-unattended-work-design.md §10.2 to §10.4, §11.4, §13). A coordinator renews softly; its fresh conversation
// reads its card and passes its probes; then, when the session reads idle with no queued delivery, no open ask and work in its
// next steps, the renewal lane types ONE `renewal-continue-nudge` through `SessionHost.deliver`, once per generation and edge.
//
// WHAT IT DRIVES. The lane's public passes only: `generationsPass` (generationsLane.ts) and `runRenewalActs` (renewalActs.ts), over
// the real `coord.db` of `helpers/unattendedGateFixture.ts`'s `World` (the programme made active with its coordinator bound, the plan
// put through the real plan store, runs, mail, asks, notes, calls and items through their real writers), a fake `SessionHost`, and
// a clock that reads the fixture's faked `Date`. The unattended stall pass (`World.pass`) runs beside it where a case needs the
// coordinator's episodes written, so a wake that read a coordinator-side word for one of its holds finds the step word null.
//
// WHAT IT READS. Only surfaces that exist on `main` today (the host's delivered log and the mailed asks), so on `main` the lane types
// no nudge, and each case that expects one fails on its ASSERTION, never on a missing module or a setup error. The cases that
// expect nothing typed pass today: they are the controls the lane must keep green. The two additions the feature makes to the
// lane's public surface are handed through casts, since vitest does not typecheck: `GenerationsDeps.readyListOf` (bound as production
// binds it, over `unattendedWiring.ts#readyListFor`) and `GenerationsInput.names` (the registry's marker names this pass).
//
// Neutral names only (this repository is public). Raw SQL, each said where it is used: the second programme's planned run (a claimant
// that owns a programme cannot open a run of a new slug through the store), and `proven = 0` of a generation (as
// `continuity-renewal-acts.test.ts` writes it).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  generationsPass, type EmptyTries, type GenerationsDeps, type GenerationsInput, type GenerationsResult, type GenReadings, type RegistryFacts,
} from '../src/continuity/generationsLane.js';
import { runRenewalActs } from '../src/continuity/renewalActs.js';
import { wakeNoticeOf } from '../src/continuity/renewalWiring.js';
import { genExpectOf, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import { RENEWAL_HANDOVER_SUBJECT } from '../src/continuity/renewalFeed.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import { cardShown } from './sim/cardShown.js';
import type { DeliverResult, ReceiptRead, RenewalPrompt, RenewResult, SessionHost } from '../src/continuity/sessionHost.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { UsageRead } from '../src/usage.js';
import type { CoordStore } from '../src/coord/store.js';
import { COORDINATOR_PAUSE_MARKER } from '../src/coord/rundefs.js';
import { insertSystemMailTx } from '../src/coord/rundefsTx.js';
import { tx } from '../src/coord/tx.js';
import { verdictsReadOf } from '../src/coord/workMap.js';
import { NO_PLAN_CHANGES, applyPlanChanges, writePhaseRef } from '../src/coord/planStore.js';
import { readyListFor } from '../src/unattendedWiring.js';
import { IDLE_NUDGE_DISABLED_MARKER } from '../../shared/switches.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import { RENEWAL_LANE_PERIOD_MS, STATE_DEADLINE_S } from '../../shared/continuity.js';
import { STALL_SWEEP_MS } from '../src/laneSchedule.js';
import { fakeTime } from './fakeTime.js';
import {
  COORD, COORD_PID, COORD_UUID, F_PLAN, H, MIN, PROG, PROJECT, T0, WORKER, WORKER_PID, WORKER_UUID, World, at, type PlanSpec,
} from './helpers/unattendedGateFixture.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const PERIOD = RENEWAL_LANE_PERIOD_MS;
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const NUDGE = 'renewal-continue-nudge';
const OTHER_PROG = 'prog-b';
const FREE: DrainRead = { held: false };
const HELD: DrainRead = { held: true, reason: 'live-word' };

// ── readings ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const usage = (ctxTokens: number, ctxWindow: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow, cost: null, cacheExpiresAt: null, stale: false,
} });
/** A coordinator past its hard cap: the first generation's walk is fed with it (as `continuity-renewal-acts.test.ts` feeds a soft walk). */
const hardCap = (drain: DrainRead = FREE): GenReadings => ({
  usage: usage(260_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
  behind: { kind: 'measured', value: false }, drain,
});
/** A young conversation that is nowhere near a due: only its drain reading matters. */
const calm = (drain: DrainRead): GenReadings => ({
  usage: usage(10_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
  behind: { kind: 'measured', value: false }, drain,
});

const SNAPSHOT_FACTS: CardFacts = {
  sessionId: COORD, role: 'coordinator', roleWhy: 'it claims a run', at: 0,
  runs: { kind: 'read', value: [{ id: 41, programme: OTHER_PROG, wave: 1, waveOf: 2, state: 'planned', planPath: null, kind: 'work' }] },
  ledger: { kind: 'read', value: [] }, claims: { kind: 'read', value: [] }, intent: { kind: 'read', value: true },
  itemsRaised: { kind: 'read', value: [{ id: 7, programme: PROG, kind: 'decide', state: 'open', neededBy: 'soon', at: 1, text: 'i', everTicked: false, held: false }] },
  mailOutstanding: { kind: 'read', value: [] }, mailMore: false, notes: { kind: 'read', value: [] }, checkpoint: { kind: 'read', value: null },
  history: { kind: 'read', value: { verb: 'ccrc history describe', node: null } }, timers: { kind: 'read', value: [] },
};

// ── the fake port ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** `renew` answers from a script (default `started`), and a `started` lands the fresh conversation's start report; the receipt reads
 *  the store's starts as the adapter does. `delivered` is `"<session>: <key>"`, one line per typed prompt. */
class FakeHost implements SessionHost {
  readonly renews: string[] = [];
  readonly delivered: string[] = [];
  answers: RenewResult[] = [];
  constructor(private readonly f: { s: CoordStore; land: () => void }) {}
  async renew(id: string, n: number): Promise<RenewResult> {
    this.renews.push(`${id} n=${n}`);
    const a = this.answers.shift() ?? { kind: 'started' };
    if (a.kind === 'started') this.f.land();
    return a;
  }
  async deliver(id: string, prompt: RenewalPrompt): Promise<DeliverResult> { this.delivered.push(`${id}: ${prompt}`); return { kind: 'sent' }; }
  async contextUsage(): Promise<never> { throw new Error('not read here'); }
  async receipt(id: string, since: number): Promise<ReceiptRead> {
    const r = this.f.s.startsOf(id, 50);
    if (!r.ok) return { kind: 'unreadable', detail: r.detail };
    const ended = r.rows.find((s) => s.id === since)?.uuid ?? null;
    const hit = r.rows.find((s) => s.id > since && s.source === 'startup' && s.uuid !== ended);
    return hit === undefined ? { kind: 'none' } : { kind: 'started', startId: hit.id, uuid: hit.uuid };
  }
}

// ── the rig ────────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Rig {
  readonly world: World;
  readonly s: CoordStore;
  readonly host: FakeHost;
  /** The handover asks and spot notices the acts mailed, `"<to> <subject>: <body>"`. */
  readonly mails: string[];
  /** The registry's marker names handed to every pass (and to the stall pass). */
  readonly names: string[];
  readonly registry: RegistryFacts[];
  wall(): number;
  advance(ms: number): void;
  pass(readings?: (g: GenRow) => GenReadings | undefined, canRenew?: boolean): GenerationsResult;
  /** One pass, then (live) its acts. */
  cycle(readings?: (g: GenRow) => GenReadings | undefined): Promise<GenerationsResult>;
  /** One judged unattended stall pass at this instant. */
  stall(): Promise<void>;
  /** The server restarts: the acts' memo and the pass's memos are this process's alone. */
  restart(): void;
  gen(): GenRow;
  /** Called before every stall pass (a case's moving worker keeps producing). */
  beforeStall: () => void;
}

interface RigOpts {
  /** The plan of `prog-a`; `null`: none put (the case's `setup` puts it). Default: F's, phase 1 listing tickets `ta` and `tb`. */
  plan?: PlanSpec | null;
  /** A live thread note of the programme in the coordinator's next steps (default true). */
  thread?: boolean;
  /** The first generation is not proven (`degrade()` on a failed walk, not `back()`). */
  unproven?: boolean;
  /** Runs between the plan and the first generation, at times before it. */
  setup?: (world: World) => void;
}

/** `readyListOf` as production binds it (plan Task M2-3): over `unattendedWiring.ts#readyListFor`, with the pause marker from `names`. */
const readyListBound = (world: World, names: readonly string[]) => (_session: string, program: string, now: number) =>
  readyListFor(world.coord as never, { plan: world.plan, verdicts: verdictsReadOf(undefined), pause: names.includes(COORDINATOR_PAUSE_MARKER) ? 'set' : 'clear' }, program, now);

/** A live coordinator at rest, proven, with its programme bound and (by default) one live thread note. Its generation is minted by
 *  the lane from a start, then stepped to `active`, as `continuity-renewal-acts.test.ts#atRest` does. The lane reads the session as a
 *  coordinator by the open run it claims in ANOTHER programme (`prog-b`): `prog-a` itself has no open run. */
async function rig(o: RigOpts = {}): Promise<Rig> {
  const world = await World.create();
  const s = world.coord;
  world.addSession({ id: COORD, uuid: COORD_UUID, pid: COORD_PID });
  world.startProgramme(PROG, COORD, COORD_UUID, T0 - 5 * H);
  if (o.plan !== null) world.putPlan(PROG, o.plan ?? F_PLAN, T0 - 5 * H + MIN);
  // RAW SQL: `prog-b` and its one `planned` run claimed by the coordinator. The store's open refuses it (`owns-another-programme`: the
  // claimant owns `prog-a`), and the generations lane reads the role from `openCoordinatorIds`, the claims of runs not terminal.
  s.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES (?, 'P', 1, 'active')").run(OTHER_PROG);
  s.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind) VALUES (?, 1, 2, ?, 'planned', ?, 1, 'work')")
    .run(OTHER_PROG, PROJECT, COORD);
  o.setup?.(world);
  at(T0 - 2 * H);
  world.setIdle(COORD, T0 - 2 * H - 5 * MIN);
  s.setLaneArm(CONTINUITY_LANE, 'live', 1);

  const wall = (): number => Date.now();
  const clock = { wall, mono: wall };
  const entropy = fakeTime().ports.entropy;
  const logs: string[] = [];
  const mails: string[] = [];
  const names: string[] = [];
  world.names = names;
  const registry: RegistryFacts[] = [{ id: COORD, uuid: COORD_UUID, lane: 'lane-a', child: { kind: 'none' } }];
  const uuids = [U2, U3];
  let starts = 0;
  const land = (source: string, uuid: string): void => {
    starts += 1;
    const r = s.insertStart({ sessionId: COORD, reportId: `r-${starts}`, uuid, source, model: 'claude-opus-5-5', rowIncarnation: 'inc-1', reportedAt: wall(), receivedAt: wall() });
    if (!r.ok) throw new Error('fixture: start not recorded');
    registry[0] = { ...registry[0]!, uuid };
  };
  const host = new FakeHost({ s, land: () => land('startup', uuids.shift()!) });
  let memo = new Set<string>();
  let deps: GenerationsDeps = freshDeps();
  function freshDeps(): GenerationsDeps {
    const retried = new Set<number>(); const empties: EmptyTries = new Map();
    return { coord: s, clock, entropy, proc: 'p1', log: (l: string) => logs.push(l), retried, emptyTries: empties,
      readyListOf: readyListBound(world, names) } as GenerationsDeps;
  }
  const liveRows = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows; };
  const pass: Rig['pass'] = (readings = () => undefined, canRenew = true) => {
    const m = new Map<number, GenReadings>();
    for (const g of liveRows()) { const x = readings(g); if (x !== undefined) m.set(g.id, x); }
    return generationsPass(deps, { registry, readings: m, listedAt: wall() + 1, canRenew, names: [...names] } as GenerationsInput);
  };
  // The wake's once-only record, bound as production binds it (`renewalWiring.ts#wakeNoticeOf`), over the world's notify log.
  const act = (planned: GenerationsResult['planned']) => runRenewalActs({
    coord: s, host, now: wall, log: (l) => logs.push(l), memo, notice: wakeNoticeOf({ notifyLog: world.notifyLog }, s),
    mail: (toId, subject, body) => { mails.push(`${toId} ${subject}: ${body}`); return true; },
  }, planned);
  const r: Rig = {
    world, s, host, mails, names, registry, wall, pass, gen: () => liveRows()[0]!, beforeStall: () => undefined,
    advance: (ms) => { at(wall() + ms); },
    cycle: async (readings) => { const res = pass(readings); if (res.live) await act(res.planned); return res; },
    stall: async () => {
      r.beforeStall();
      const now = wall();
      await world.pass((now - T0) / MIN);
      at(Math.max(now, wall()));   // a fractional minute may land a millisecond early
    },
    restart: () => { memo = new Set(); deps = freshDeps(); },
  };

  // The first generation: a start, one pass to mint it, then stepped to `active` as a proven generation.
  land('startup', COORD_UUID);
  pass();
  const g = r.gen();
  if (!s.stepGeneration(g.id, genExpectOf(g), GEN_ACTIVE, true, wall()).changed) throw new Error('fixture: the generation did not step');
  if (o.unproven === true) s.db.prepare('UPDATE continuity_generations SET proven = 0 WHERE id = ?').run(g.id);   // RAW SQL, as the renewal acts' own test
  r.advance(PERIOD);
  if (o.thread !== false) world.threadNote(wall());
  r.advance(PERIOD);
  return r;
}

// ── driving one renewal ────────────────────────────────────────────────────────────────────────────────────────────────

let snaps = 0;
/** Serve the card and record a full read of it by the session's current conversation. */
function readCard(r: Rig): void {
  snaps += 1;
  const id = `snap-m${snaps}`; const hash = `${'d'.repeat(60)}${String(1000 + snaps)}`;
  const at0 = r.wall();
  if (!r.s.insertSnapshot({ id, sessionId: COORD, at: at0, facts: snapshotFactsJson(SNAPSHOT_FACTS), hash }).ok) throw new Error('fixture: snapshot');
  if (!r.s.insertCardRead({ sessionId: COORD, uuid: r.registry[0]!.uuid!, snapshotId: id, hash, pages: 1, at: at0, shown: cardShown(snapshotFactsJson(SNAPSHOT_FACTS)) }).ok) throw new Error('fixture: card read');
}
/** Answer the open round with every question graded `grade`. */
function answer(r: Rig, grade: 'pass' | 'fail'): void {
  const open = r.s.openProbeRound(COORD);
  if (!open.ok || open.rows.length === 0) throw new Error('fixture: no open round');
  const w = r.s.answerRound(open.rows[0]!.roundId, COORD, open.rows.map((q) => ({ qid: q.qid, answer: 'x', grade })), 'unmeasured', r.wall());
  if (!w.ok) throw new Error(w.kind);
}

/** An active generation, a soft due the permit lets start: draining with class soft, then checkpointed (the handover ask mailed),
 *  clearing, and the renew call, answered by `answers` (default: started, which lands the fresh conversation's start report). */
async function softWalkToRenew(r: Rig, answers: RenewResult[] = []): Promise<void> {
  const g = r.gen();
  r.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft', proven: g.proven }, true, r.wall());
  await r.cycle(() => hardCap(FREE));
  expect(r.gen().state).toBe('checkpointed');
  // The pass past the checkpointed deadline moves the walk to `clearing` and its act makes the renew call: the answer is scripted first.
  r.host.answers = answers;
  r.advance(STATE_DEADLINE_S.checkpointed * 1000);
  await r.cycle();
  expect(r.host.renews).toEqual([`${COORD} n=1`]);
}

/** The soft renewal to the fresh conversation's mint: generation 2 at `carded`, its first prompt typed. */
async function softRenewalToCarded(r: Rig): Promise<void> {
  await r.stall();   // before the walk: the coordinator is idle, its episodes open with no step word
  await softWalkToRenew(r);
  await r.stall();   // during the walk: the generation reads `renewing`
  r.advance(PERIOD);
  await r.cycle();
  expect(r.gen()).toMatchObject({ n: 2, state: 'carded' });
}

/** The probe turn of generation 2: busy while it reads its card and answers its probes, then idle at the pass that sees them
 *  passed. `during` runs inside the turn, after the start (so a move it makes is made since the generation started). */
async function probeTurn(r: Rig, during?: () => void | Promise<void>, o: { idle?: boolean } = {}): Promise<void> {
  r.world.setBusy(COORD, r.wall());
  r.advance(1_000);
  await r.stall();   // a pass during the probe turn reads the coordinator busy
  await during?.();
  r.advance(1_000);
  readCard(r);
  r.advance(5_000);
  await r.cycle(() => calm(HELD));
  expect(r.gen().state).toBe('probing');
  r.advance(1_000);
  await r.stall();
  answer(r, 'pass');
  r.advance(5_000);
  if (o.idle !== false) r.world.setIdle(COORD, r.wall() - 2_000);   // the turn ends with the probes passed
  await r.cycle(() => calm(o.idle === false ? HELD : FREE));
  expect(r.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
}

/** Quiet passes after the edge: the lane has had every chance to wake, and to wake twice. */
async function settle(r: Rig, n = 3): Promise<void> {
  for (let i = 0; i < n; i += 1) { r.advance(PERIOD); await r.cycle(() => calm(FREE)); }
}

/** The programme's ready list as the lane reads it now (the same composition production binds), for a case's own preconditions. */
function readyOf(r: Rig): { keys: string[]; hasCurrentPhase: boolean; unsequenced: number } {
  const l = readyListFor(r.s as never, { plan: r.world.plan, verdicts: verdictsReadOf(undefined), pause: 'clear' }, PROG, r.wall());
  if (l.kind !== 'read') throw new Error(`fixture: the ready list reads ${l.kind}`);
  return { keys: l.ready.map((s) => s.ticketKey), hasCurrentPhase: l.hasCurrentPhase, unsequenced: l.counts.unsequenced };
}

const typed = (r: Rig): string[] => r.host.delivered.filter((l) => l.endsWith(`: ${NUDGE}`));
const firstPrompts = (r: Rig): string[] => r.host.delivered.filter((l) => !l.endsWith(`: ${NUDGE}`));
const WAKE_SAYS = `${COORD}: ${NUDGE}`;

/** The whole main flow: soft renewal, probe turn, the quiet passes after. */
async function mainFlow(r: Rig, during?: () => void | Promise<void>): Promise<void> {
  await softRenewalToCarded(r);
  await probeTurn(r, during);
  await settle(r);
}

// ── the moves a case makes in the probe turn, through the stores' own writers ────────────────────────────────────────────

/** The incarnation the programme's binding names: a run of the programme is opened by that conversation. */
const bindingUuid = (r: Rig): string => (r.s.programmeLifecycleRow(PROG) as { coordinatorUuid?: string | null } | null)?.coordinatorUuid ?? COORD_UUID;

/** The coordinator opens a run of `program` holding `ticket` and dispatches it to `worker` (a ready-step move: spec §2). */
function dispatchRun(r: Rig, ticket: string, worker: string, wave: number, program: string = PROG): number {
  if (!r.world.sessions.has(worker)) r.world.addSession({ id: worker, uuid: worker === WORKER ? WORKER_UUID : `${worker.slice(-1)}`.repeat(36), pid: worker === WORKER ? WORKER_PID : 4500 + wave });
  const now = r.wall();
  at(now);
  const opened = r.s.openRun({ program, title: `run of ${ticket}`, project: PROJECT, wave, waveOf: 4, claimedBy: COORD, claimedByUuid: bindingUuid(r), homeProject: PROJECT,
    ticket: { kind: 'existing', id: r.world.tid(ticket), epicId: r.world.epicIds.get(program)!, reproject: null } });
  if (!('id' in opened)) throw new Error(`fixture: openRun refused ${JSON.stringify(opened)}`);
  at(now + 1_000);
  r.s.markDispatched(opened.id, worker, `${worker}-ws`, `ws/${worker}`, false, now + 1_000);
  for (const to of ['dispatched', 'working'] as const) {
    const adv = r.s.advance(opened.id, to, 'coordinator');
    if (!adv.ok) throw new Error(`fixture: advance ${to} refused ${JSON.stringify(adv)}`);
  }
  return opened.id;
}

/** A ready-step run finished before the first generation: opened, dispatched, advanced to `done` (the ticket closes with its evidence). */
function doneRun(world: World, ticket: string, worker: string, wave: number, now: number): void {
  world.addSession({ id: worker, uuid: `${wave}`.repeat(36), pid: 4600 + wave });
  const id = world.openRun({ ticket, wave, worker, dispatchedAt: now, state: 'working', workerMailAt: null, waitAt: null });
  // `working -> done` is not an edge of a work run: it closes through `closing`, and the ticket closes with its evidence at `done`.
  for (const to of ['closing', 'done'] as const) {
    const adv = world.coord.advance(id, to, 'coordinator');
    if (!adv.ok) throw new Error(`fixture: advance ${to} refused ${JSON.stringify(adv)}`);
  }
}

/** A live programme block of the programme (a step-side suspension, `block`), recorded by the call record's own writer. */
function programmeBlock(r: Rig): void {
  r.s.insertCall(PROG, COORD, { class: 'block', runId: null, question: null, options: null, chosen: 'wait for the shared build', why: 'the build is running',
    reversible: true, wakeOn: 'disk' }, null, r.wall());
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The main flow
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('a coordinator with a ready step and a live thread note renews softly (spec §10.2 to §10.4)', () => {
  it('M1: the handover ask mailed is the coordinator\'s own: it names the turn-close check and resume (§10.2)', async () => {
    const r = await rig();
    await softWalkToRenew(r);
    const asks = r.mails.filter((m) => m.startsWith(`${COORD} ${RENEWAL_HANDOVER_SUBJECT}: `));
    expect(asks).toHaveLength(1);
    expect(asks[0]).toContain('turn-close check');
    expect(asks[0]).toContain('resume');
  });

  it('M2: the first prompt typed after the mint is coordinator-renewal-first-prompt, and only that (§10.3)', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    expect(firstPrompts(r)).toEqual([`${COORD}: coordinator-renewal-first-prompt`]);
  });

  it('M3: once the probes pass and the session reads idle with no queued delivery, ONE continue nudge is typed, and a later pass types none (§10.4)', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    // The ready tickets' step-side word is null. The stall pass inside the soft walk comes a whole sweep (`STALL_SWEEP_MS`, 180 s)
    // after the one before it, so the stalls lane judges it (the generation `clearing`), and it reads `renewing`, a
    // coordinator-side word that leaves the step word null; only the probe turn's two passes come less than a sweep after it and
    // are skipped (review 6070 F2, measured: the programme's `lastJudgedAt` is the walk's pass after each of them). The other
    // coordinator-side words are driven, each judged a whole sweep apart, by K1 to K3 below (follow-up
    // uw-m2-coordinator-side-words).
    await probeTurn(r);
    const opened = r.world.episodes();
    expect(opened.length).toBeGreaterThan(0);
    expect(opened.map((e) => e.stepWord)).toEqual(opened.map(() => null));
    expect(typed(r)).toEqual([WAKE_SAYS]);
    const before = r.host.delivered.length;
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
    expect(r.host.delivered).toHaveLength(before);
  });

  it('M4: the wake is owed only at its edge: the generation busy at every pass types none while it stays busy', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    await probeTurn(r, undefined, { idle: false });
    for (let i = 0; i < 3; i += 1) { r.advance(PERIOD); await r.cycle(() => calm(HELD)); }
    expect(typed(r)).toEqual([]);
  });
});

// Follow-up uw-m2-coordinator-side-words (plan M2-3 Step 1, the two words M3 does not drive): the coordinator reads a
// coordinator-side word on the unattended stall pass, live, while the renewal lane reads it idle to the wake. With no thread
// note and no handover resume, the ready steps are the block's only work, so a word that reached the count, or the wake's holds,
// would type nothing. The stall pass's reading of each word from these fields is pinned by `stall-unattended-decide.test.ts`
// (an unstamped live word, and the account limit, whose stranded arm `stall.ts#stallLimited` reads).
describe('a ready step whose coordinator reads a coordinator-side word still counts as ready, and the wake types one', () => {
  /** Generation 2 proven and active, held through its probe turn; then the word, one stall pass, and quiet passes idle. */
  async function wordThenWake(r: Rig, word: () => void): Promise<void> {
    await softRenewalToCarded(r);
    await probeTurn(r, undefined, { idle: false });
    expect(typed(r)).toEqual([]);
    r.world.setIdle(COORD, r.wall() - 2_000);
    word();
    // A whole sweep after the last stall pass, so the stalls lane's cadence (`STALL_SWEEP_MS`, on the faked clock) runs this one.
    r.advance(STALL_SWEEP_MS);
    const judgedAt = r.wall();
    await r.stall();   // the stall pass reads the word live
    expect(r.world.programmeRow()?.lastJudgedAt).toBe(judgedAt);   // the lane judged the programme at this pass
    const opened = r.world.episodes();
    expect(opened.length).toBeGreaterThan(0);
    expect(opened.map((e) => e.stepWord)).toEqual(opened.map(() => null));
    await settle(r);
  }

  it('K1: coordinator-unmeasured (the live word carries no stamp): one nudge', async () => {
    const r = await rig({ thread: false });
    await wordThenWake(r, () => { r.world.setLiveWordOnly(COORD, 'idle', null); });
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('K2: limit (the account-limit hold: the session is stranded, its marker in the registry names): one nudge', async () => {
    const r = await rig({ thread: false });
    await wordThenWake(r, () => { r.world.strand(COORD, r.wall()); });
    expect(r.names).toContain(`${COORD}.stranded`);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('K3: busy (a working marker and a busy live word, judged a whole sweep after the last pass): one nudge', async () => {
    const r = await rig({ thread: false });
    await wordThenWake(r, () => { r.world.setBusy(COORD, r.wall()); });
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('CONTROL: no word, the same flow: one nudge', async () => {
    const r = await rig({ thread: false });
    await wordThenWake(r, () => undefined);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

describe('a failed walk goes back, and a late proof leaves degraded: both wake a generation that is at work again (§10.4)', () => {
  it('F1: a renew ccd refused before the first half, of a PROVEN generation, goes back to active: one nudge', async () => {
    const r = await rig();
    await softWalkToRenew(r, [{ kind: 'refused', reason: 'x' }]);
    expect(r.gen()).toMatchObject({ n: 1, state: 'active', proven: true });
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('F2: the same refusal of an UNPROVEN generation leaves it at work and unproven, as it was: one nudge too (#5670)', async () => {
    const r = await rig({ unproven: true });
    await softWalkToRenew(r, [{ kind: 'refused', reason: 'x' }]);
    expect(r.gen()).toMatchObject({ n: 1, state: 'active', proven: false });
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('F3: an UNPROVEN generation whose host cannot renew at all is degraded, and types none', async () => {
    const r = await rig({ unproven: true });
    await softWalkToRenew(r, [{ kind: 'capability-missing' }]);
    expect(r.gen()).toMatchObject({ n: 1, state: 'degraded', proven: false });
    await settle(r);
    expect(typed(r)).toEqual([]);
  });

  it('L1: a degraded generation that reads its current card and passes a start round goes active: one nudge', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    r.advance(r.gen().deadlineAt! - r.wall());
    await r.cycle();
    expect(r.gen()).toMatchObject({ n: 2, state: 'degraded', proven: false });
    expect(typed(r)).toEqual([]);
    r.advance(PERIOD);
    readCard(r);
    r.advance(1_000);
    await r.cycle();
    answer(r, 'pass');
    r.advance(1_000);
    await r.cycle(() => calm(FREE));
    expect(r.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Variants that type none (the controls)
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('variants that type none', () => {
  it('N1: an empty next-steps block: no handover resume, no thread note and no ready step', async () => {
    const r = await rig({ thread: false, setup: (w) => { w.dropTicket('ta', T0 - 4 * H); w.dropTicket('tb', T0 - 4 * H); } });
    expect(readyOf(r)).toEqual({ keys: [], hasCurrentPhase: false, unsequenced: 0 });   // no work at all: nothing to take, no phase to ask for
    await mainFlow(r);
    expect(typed(r)).toEqual([]);
  });

  it('N2: only ready steps with a step-side word (a live programme block) and no carried act', async () => {
    const r = await rig({ thread: false });
    programmeBlock(r);
    await mainFlow(r);
    expect(r.world.episodes().map((e) => e.stepWord)).toContain('block');
    expect(typed(r)).toEqual([]);
  });

  it('N3: a delivery to the coordinator is queued', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    // A system mail queued to the coordinator and not delivered: the mail nudge is then the wake.
    await probeTurn(r, () => { tx(r.s.db, () => insertSystemMailTx(r.s, null, { fromId: 'operator', toId: COORD, runId: null, kind: 'status', subject: 'notice: for you', body: 'b' })); });
    expect(r.s.db.prepare("SELECT COUNT(*) AS c FROM mail_deliveries WHERE state = 'queued'").get()).toEqual({ c: 1 });
    await settle(r);
    expect(typed(r)).toEqual([]);
  });

  it('N4: an ask of the coordinator is open', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    await probeTurn(r, () => {
      r.s.insertAsk({ childId: COORD, parentId: 'operator', runId: null, askKey: 'k', askAt: r.wall(), dialogId: 'd', question: 'which one?', options: ['a', 'b'], now: r.wall() });
    });
    await settle(r);
    expect(r.s.currentAsksFor([COORD])).toMatchObject({ ok: true });
    expect([...(r.s.currentAsksFor([COORD]) as { asks: Map<string, { state: string }> }).asks.values()].map((a) => a.state)).toEqual(['held']);
    expect(typed(r)).toEqual([]);
  });

  it('N5: the coordinator-paused marker stands', async () => {
    const r = await rig();
    r.names.push(COORDINATOR_PAUSE_MARKER);
    await mainFlow(r);
    expect(typed(r)).toEqual([]);
  });

  it('N6: the idle nudge\'s kill switch stands (written through shared/switches.ts, never as a literal)', async () => {
    const r = await rig();
    r.names.push(IDLE_NUDGE_DISABLED_MARKER);
    await mainFlow(r);
    expect(typed(r)).toEqual([]);
  });

  it('N7: a ready step was moved in the probe turn: a run of the programme holding a ready ticket, opened and dispatched by the coordinator', async () => {
    const r = await rig();
    await mainFlow(r, () => { dispatchRun(r, 'ta', WORKER, 1); });
    expect(typed(r)).toEqual([]);
  });
});

describe('a restart of the lane after the wake', () => {
  it('R1: a fresh acts memo and a fresh pass type no second nudge: one in total, the notice being durable', async () => {
    const r = await rig();
    await mainFlow(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
    r.restart();
    await settle(r);
    r.restart();
    await settle(r, 1);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Variants that still type one: none is a move (spec §2)
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('variants that still type one: housekeeping in the probe turn is no move', () => {
  it('S1: a wait: mail from the coordinator to a worker', async () => {
    const r = await rig();
    await mainFlow(r, () => {
      r.s.insertMail({ fromId: COORD, fromUuid: bindingUuid(r), toId: WORKER, runId: null, kind: 'answer', subject: 'wait: parked on review', body: 'b', artifacts: [] });
    });
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('S2: a call record of the coordinator (a routine call)', async () => {
    const r = await rig();
    await mainFlow(r, () => {
      r.s.insertCall(PROG, COORD, { class: 'routine', runId: null, question: null, options: null, chosen: 'carry on', why: 'nothing else is ready', reversible: true, wakeOn: null }, null, r.wall());
    });
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('S3: an operator item the coordinator raised', async () => {
    const r = await rig();
    await mainFlow(r, () => {
      r.s.raiseItem({ program: PROG, runId: null, raisedBy: COORD, kind: 'do', title: 'A decision that can wait', why: 'w', how: ['h'], options: null, neededBy: 'soon',
        soonLabel: 'later', secretSlot: null, operatorClass: 'O5' }, r.wall(), 'coordinator');
    });
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('S4: a follow-up filed for a parked run: a reference added on ANOTHER ticket', async () => {
    const r = await rig();
    await mainFlow(r, () => {
      const now = r.wall();
      applyPlanChanges(r.s.db, PROG, { ...NO_PLAN_CHANGES(), tickets: { insert: [{ program: PROG, epicKey: 'e1', checkpointKey: null, key: 'tf', kind: 'follow-up',
        title: 'tf', body: 'b', project: PROJECT, source: 'plan' }], update: [], drop: [] } }, COORD, now, null);
      const tf = (r.s.db.prepare('SELECT t.id AS id FROM plan_tickets t JOIN plan_epics e ON e.id = t.epicId WHERE e.program = ? AND t.key = ?').get(PROG, 'tf') as { id: number }).id;
      writePhaseRef(r.s.db, { kind: 'insert', phaseId: r.world.phaseIds.get('p1')!, refKind: 'ticket', refId: tf }, COORD, now);
    });
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The phase wake: keyed once a generation (wake:<genId>:phase)
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('the phase wake: a bound programme with no ready step and `unsequenced` above 0 types one (§10.4)', () => {
  const NO_THREAD = { thread: false } as const;

  it('P1: no phases at all, candidates left', async () => {
    const r = await rig({ ...NO_THREAD, plan: { tickets: ['ta', 'tb'], phases: [] } });
    await mainFlow(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('P2: every phase finished and a candidate left in an ACTIVE epic', async () => {
    const r = await rig({ ...NO_THREAD, plan: { tickets: ['ta', 'tb'], phases: [{ key: 'p1', refs: ['ta'] }] },
      setup: (w) => { doneRun(w, 'ta', 'worker-d', 1, T0 - 4 * H); } });
    await mainFlow(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('P3: no current phase, and its only unsequenced candidate is outside any active epic (`unsequencedActiveEpic` 0)', async () => {
    const r = await rig({ ...NO_THREAD, plan: null,
      setup: (w) => {
        w.putPlan(PROG, { tickets: ['ta'], phases: [{ key: 'p1', refs: ['ta'] }] }, T0 - 5 * H + MIN);
        doneRun(w, 'ta', 'worker-d', 1, T0 - 4 * H);
        w.putPlan(PROG, { tickets: ['tx'], phases: [] }, T0 - 3 * H, 'e2');
      } });
    await mainFlow(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Scope variants: the stored scope finds the move (review round 4's F1)
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('two scope variants type none, each because the scope stored at the mint finds the move', () => {
  it('V1: a phase declared in the probe turn, after a mint with no current phase and a candidate left', async () => {
    const r = await rig({ thread: false, plan: { tickets: ['ta'], phases: [] } });
    expect(readyOf(r)).toEqual({ keys: [], hasCurrentPhase: false, unsequenced: 1 });   // the mint reads no current phase and a candidate left
    await mainFlow(r, () => {
      applyPlanChanges(r.s.db, PROG, { ...NO_PLAN_CHANGES(), phases: {
        phases: { insert: [{ key: 'p1', ordinal: 0, title: 'p1', summary: 's' }], update: [], drop: [] },
        refs: [{ phaseKey: 'p1', kind: 'ticket', key: 'ta' }],
      } }, COORD, r.wall(), null);
    });
    expect(readyOf(r)).toEqual({ keys: ['ta'], hasCurrentPhase: true, unsequenced: 0 });   // the phase stands now, holding the candidate
    expect(typed(r)).toEqual([]);
  });

  it('V2: a ticket that stood ready at the mint with no episode (another run of the programme was moving), dispatched in the probe turn', async () => {
    const r = await rig({
      setup: (w) => {
        w.addSession({ id: 'worker-b', uuid: 'b'.repeat(36), pid: 4444 });
        w.openRun({ ticket: 'ta', wave: 1, worker: 'worker-b', dispatchedAt: T0 - 3 * H, state: 'working', workerMailAt: null, waitAt: null });
      },
    });
    expect(readyOf(r).keys).toEqual(['tb']);   // `ta` is held by the other run: `tb` is the one ready step at the mint
    // The other run's worker produced minutes ago at every stall pass: the programme is moving, so `tb` has no episode.
    r.beforeStall = () => { r.world.setIdle('worker-b', r.wall() - 40_000, { producedAt: r.wall() - 45_000 }); };
    await softRenewalToCarded(r);
    expect(r.world.episodes()).toEqual([]);
    await probeTurn(r, () => { dispatchRun(r, 'tb', 'worker-c', 2); });
    await settle(r);
    expect(typed(r)).toEqual([]);
  });
});
