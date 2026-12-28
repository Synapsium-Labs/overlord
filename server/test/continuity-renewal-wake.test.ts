// The wakes of a renewed or returned coordinator and the start scope record behind them (coordinator unattended work, plan
// 2026-12-12-coordinator-unattended-work, Task M2-3, Step 1; spec 2026-12-12-coordinator-unattended-work-design.md §10.4, §11.4, §13).
// M2-0's gate (`continuity-renewal-momentum.test.ts`) drives the main flow; this file holds what that gate does not: the pure tables
// (`startKeyOf`, `wakeOwed`, `wakeKeyOf`, `operatorTypedAfter`, the tail reader's new field), the start scope record's writes through
// `generationsPass` on a real `coord.db`, the compaction wake, and the act. Each case is named after the plan's words.
// The rig is the gate's, copied (the gate does not export it): the lane's public passes over `helpers/unattendedGateFixture.ts`'s World.
// Raw SQL, each said where it is used. Neutral names only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generationsPass, wakeFactsOf, type EmptyTries, type GenerationsDeps, type GenerationsInput, type GenerationsResult, type GenReadings, type RegistryFacts,
} from '../src/continuity/generationsLane.js';
import { runRenewalActs } from '../src/continuity/renewalActs.js';
import { wakeNoticeOf } from '../src/continuity/renewalWiring.js';
import { genExpectOf, type GenRow } from '../src/continuity/continuityStore.js';
import { GEN_ACTIVE } from '../src/continuity/generationMachine.js';
import { operatorTypedAfter, wakeKeyOf } from '../src/continuity/renewalFeed.js';
import * as feed from '../src/continuity/renewalFeed.js';
import { startKeyOf, MINT_START_KIND_MAP } from '../src/coord/moveScope.js';
import { snapshotFactsJson } from '../src/continuity/card.js';
import { cardShown } from './sim/cardShown.js';
import type { CompactionLine } from '../src/continuity/compactions.js';
import type { DeliverResult, ReceiptRead, RenewalPrompt, RenewResult, SessionHost } from '../src/continuity/sessionHost.js';
import type { DrainRead } from '../src/continuity/renewalDrain.js';
import type { UsageRead } from '../src/usage.js';
import type { CoordStore } from '../src/coord/store.js';
import { verdictsReadOf } from '../src/coord/workMap.js';
import { NO_PLAN_CHANGES, applyPlanChanges, writePhaseRef } from '../src/coord/planStore.js';
import { readyListFor } from '../src/unattendedWiring.js';
import { decideIdleCompactNudge, isIdleCompaction, readCompactionTail, type CompactionUserEntry, type IdleNudgeFacts } from '../src/idlenudge.js';
import { sourceOfSymbol } from './scan/symbols.js';
import { GENERATION_OUTCOMES } from '../../shared/continuity.js';
import { CONTINUITY_LANE } from '../../shared/lane-arm.js';
import type { CardFacts } from '../../shared/continuity-card.js';
import { RENEWAL_LANE_PERIOD_MS, STATE_DEADLINE_S } from '../../shared/continuity.js';
import { fakeTime } from './fakeTime.js';
import { IDLE_TAIL, ROW, T_BOUNDARY, jsonl } from './idleNudgeFixtures.js';
import { wakeOwedCases } from './sim/renewalActSets.js';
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

const run = (cases: Record<string, () => void | Promise<void>>): void => { for (const [name, fn] of Object.entries(cases)) it(name, fn); };

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The pure tables
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('startKeyOf (review round 5\'s A1): one case per outcome word, and one each for compaction and turn', () => {
  const KIND_OF: Record<string, string> = {
    renewed: 'renewal', swapped: 'swap', crashed: 'restart', woken: 'wake', 'woken-elsewhere': 'wake', cleared: 'clear', unmeasured: 'unmeasured', retired: 'unmeasured',
  };
  it('the table names every outcome word the generation vocabulary has, and no other', () => {
    expect(Object.keys(MINT_START_KIND_MAP).sort()).toEqual([...GENERATION_OUTCOMES].sort());
    expect(Object.keys(KIND_OF).sort()).toEqual([...GENERATION_OUTCOMES].sort());
  });
  for (const outcome of GENERATION_OUTCOMES) {
    it(`a mint after a generation that ended ${outcome} reads ${KIND_OF[outcome]}, at its startReportedAt`, () => {
      expect(startKeyOf({ by: 'mint', outcome, startReportedAt: 777 })).toEqual({ startKind: KIND_OF[outcome], at: 777 });
    });
  }
  it('a first mint (no outcome) reads unmeasured', () => {
    expect(startKeyOf({ by: 'mint', outcome: null, startReportedAt: 5 })).toEqual({ startKind: 'unmeasured', at: 5 });
  });
  it('a compaction reads compaction at the journal line\'s time', () => {
    expect(startKeyOf({ by: 'compaction', lineAt: 123 })).toEqual({ startKind: 'compaction', at: 123 });
  });
  it('a turn reads turn at the marker\'s turnAt', () => {
    expect(startKeyOf({ by: 'turn', turnAt: 456 })).toEqual({ startKind: 'turn', at: 456 });
  });
});

describe('wakeOwed: one case per condition of spec §10.4, the phase wake and its once-a-generation key included', () => run(wakeOwedCases(feed)));

describe('wakeKeyOf: the three forms', () => {
  it('a stay in active is keyed by its generation and the stay\'s entry time (D-9724)', () => {
    expect(wakeKeyOf({ by: 'stay', genId: 7, enteredAt: 1234 })).toBe('wake:7:1234');
  });
  it('a compaction is keyed by its journal line\'s time', () => {
    expect(wakeKeyOf({ by: 'compaction', lineAt: 99 })).toBe('wake:compact:99');
  });
  it('the phase wake is keyed once a generation', () => {
    expect(wakeKeyOf({ by: 'phase', genId: 7 })).toBe('wake:7:phase');
  });
});

describe('operatorTypedAfter (the coordinator\'s ruling): ccd\'s own echo and output are set aside, nothing else', () => {
  const E = 'compact-echo', O = 'command-output', X = 'other';
  const table: [string, CompactionUserEntry[], boolean][] = [
    ['no entry', [], false],
    ['the echo then the output', [E, O], false],
    ['the echo alone', [E], false],
    ['the echo, the output, then another entry', [E, O, X], true],
    ['an output with no echo before it', [O], true],
    ['two echoes', [E, E], true],
    ['the echo, the output, then a second output', [E, O, O], true],
    ['another entry alone', [X], true],
  ];
  for (const [name, entries, typed] of table) it(`${name} -> ${typed}`, () => { expect(operatorTypedAfter(entries)).toBe(typed); });
});

// ── readCompactionTail's new field ──────────────────────────────────────────────────────────────────────────────────────

const iso = (ms: number): string => new Date(ms).toISOString();
const manualBoundaryAt = (ms: number, uuid = 'b1'): object => ({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', level: 'info', uuid,
  isSidechain: false, compactMetadata: { trigger: 'manual', preTokens: 201796, postTokens: 38994, durationMs: 68059 }, timestamp: iso(ms) });
const echoRow = { type: 'user', uuid: 'e1', isSidechain: false, timestamp: iso(T_BOUNDARY + 800),
  message: { role: 'user', content: '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>' } };
const outputRow = { type: 'user', uuid: 'o1', isSidechain: false, timestamp: iso(T_BOUNDARY + 900),
  message: { role: 'user', content: '<local-command-stdout>Compacted</local-command-stdout>' } };
const metaRow = { type: 'user', isMeta: true, uuid: 'm1', isSidechain: false, timestamp: iso(T_BOUNDARY + 700),
  message: { role: 'user', content: 'Caveat: the messages below were generated by the user while running local commands.' } };
const manualTail = (...after: object[]): string => jsonl([ROW.endTurn, ROW.stopHook, manualBoundaryAt(T_BOUNDARY), ROW.summary, metaRow, ...after]);

describe('readCompactionTail: userEntries, the one new field', () => {
  it('a MANUAL compaction (boundary, summary, isMeta, ccd\'s echo, its output): userEntries is the pair, and every other field reads as on main', () => {
    const c = readCompactionTail(manualTail(echoRow, outputRow));
    expect(c).toMatchObject({ kind: 'compaction', userEntries: ['compact-echo', 'command-output'] });
    // The fields main's reader answers, byte for byte (`continuity-renewal-wake-characterization.test.ts` runs the same fixtures on main).
    expect(c).toEqual({ kind: 'compaction', key: 'b1', at: T_BOUNDARY, trigger: 'manual', notice: false, finishedBefore: true, turnAfter: false, userAfter: true,
      userEntries: ['compact-echo', 'command-output'] });
  });
  it('the idle nudge reads that manual compaction exactly as on main: not an idle compaction, and the nudge holds not-idle-compaction', () => {
    const c = readCompactionTail(manualTail(echoRow, outputRow));
    expect(isIdleCompaction(c)).toBe(false);
    const f: IdleNudgeFacts = {
      disabled: false, durable: true, unmeasured: false, lifecycle: 'running', archived: false, status: 'idle', dialogPending: false, askSummary: null, ask: null,
      now: T_BOUNDARY + 600_000, live: { ok: true, word: 'idle', since: T_BOUNDARY }, mark: { ok: true, state: 'done', bg: 0 },
      tasks: { ok: true, open: 2, touchedAt: T_BOUNDARY }, openRun: null, compaction: c, alreadyNudged: () => false,
    };
    expect(decideIdleCompactNudge(f)).toEqual({ act: 'hold', reason: 'not-idle-compaction' });
  });
  it('a typed entry reads other, a queued command reads other, and no entry reads an empty list', () => {
    expect(readCompactionTail(manualTail(echoRow, outputRow, ROW.operator))).toMatchObject({ userEntries: ['compact-echo', 'command-output', 'other'] });
    const queued = { type: 'attachment', uuid: 'q1', attachment: { type: 'queued_command', prompt: 'x', commandMode: 'prompt' } };
    expect(readCompactionTail(manualTail(queued))).toMatchObject({ userEntries: ['other'], userAfter: true });
    expect(readCompactionTail(jsonl(IDLE_TAIL))).toMatchObject({ userEntries: [], userAfter: false });
  });
  it('an auto compaction followed by a turn answers no entry', () => {
    expect(readCompactionTail(jsonl([...IDLE_TAIL, ROW.resumed]))).toMatchObject({ userEntries: [], turnAfter: true });
  });
});

describe('one reader: `userEntries` is read only by generationsLane.ts#wakeFactsOf and written only in idlenudge.ts', () => {
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
  const filesOf = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? filesOf(p) : n.endsWith('.ts') && !n.startsWith('__') ? [p] : [];
  });
  /** Code with comments and string literals blanked, so a prose mention is no use. */
  const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const uses = (text: string): number => (code(text).match(/\buserEntries\b/g) ?? []).length;
  it('no other file of server/src names it', () => {
    const holders = filesOf(SRC).filter((f) => uses(readFileSync(f, 'utf8')) > 0).map((f) => path.relative(SRC, f)).sort();
    expect(holders).toEqual(['continuity/generationsLane.ts', 'idlenudge.ts']);
  });
  it('every use in generationsLane.ts sits inside wakeFactsOf', () => {
    const lane = path.join(SRC, 'continuity/generationsLane.ts');
    const inside = uses(sourceOfSymbol(lane, 'wakeFactsOf'));
    expect(inside).toBeGreaterThan(0);
    expect(uses(readFileSync(lane, 'utf8'))).toBe(inside);
  });
  it('the reader (operatorTypedAfter) is the only thing wakeFactsOf does with it', () => {
    const lane = path.join(SRC, 'continuity/generationsLane.ts');
    expect(code(sourceOfSymbol(lane, 'wakeFactsOf'))).toMatch(/operatorTypedAfter\(t\.tail\.userEntries\)/);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The rig (the momentum gate's, copied)
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

const PERIOD = RENEWAL_LANE_PERIOD_MS;
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const NUDGE = 'renewal-continue-nudge';
const OTHER_PROG = 'prog-b';
const FREE: DrainRead = { held: false };
const HELD: DrainRead = { held: true, reason: 'live-word' };

const usage = (ctxTokens: number, ctxWindow: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow, cost: null, cacheExpiresAt: null, stale: false,
} });
const hardCap = (drain: DrainRead = FREE): GenReadings => ({
  usage: usage(260_000, 1_000_000), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
  behind: { kind: 'measured', value: false }, drain,
});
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

interface Rig {
  readonly world: World;
  readonly s: CoordStore;
  readonly host: FakeHost;
  readonly names: string[];
  readonly registry: RegistryFacts[];
  /** Every `noteStartScope` call the lane made, and every `firstMoveSince` query it asked. */
  readonly noted: { startKind: string; at: number; program: string; scopeReadAt: number }[];
  readonly moveQueries: { session: string; program: string; from: number; until: number | null; scope: unknown }[];
  readonly logs: string[];
  /** The lane's deps as the next pass gets them (the spied store, the bound ready list). */
  deps(): GenerationsDeps;
  /** While true the store answers every mint `superseded`. */
  supersede: boolean;
  wall(): number;
  advance(ms: number): void;
  pass(readings?: (g: GenRow) => GenReadings | undefined): GenerationsResult;
  cycle(readings?: (g: GenRow) => GenReadings | undefined): Promise<GenerationsResult>;
  stall(): Promise<void>;
  restart(): void;
  gen(): GenRow;
  /** The acts of a planned list, run as production runs them (the notice bound as `renewalWiring.ts#wakeNoticeOf`), or with `notice` withheld. */
  acts(planned: GenerationsResult['planned'], o?: { notice?: boolean }): ReturnType<typeof runRenewalActs>;
}

interface RigOpts {
  plan?: PlanSpec | null;
  thread?: boolean;
  setup?: (world: World) => void;
  /** `readyListOf` is not bound (an older wiring). */
  noReadyList?: boolean;
  /** Stop after the first start has landed: no generation is minted yet. */
  bare?: boolean;
  /** Store reads that throw while named here (review 6023 F5: a failed read), set after the rig is built. */
  fail?: Set<string>;
}

const readyListBound = (world: World, names: readonly string[]) => (_session: string, program: string, now: number) =>
  readyListFor(world.coord as never, { plan: world.plan, verdicts: verdictsReadOf(undefined), pause: names.includes('coordinator-paused') ? 'set' : 'clear' }, program, now);

async function rig(o: RigOpts = {}): Promise<Rig> {
  const world = await World.create();
  const s = world.coord;
  world.addSession({ id: COORD, uuid: COORD_UUID, pid: COORD_PID });
  world.startProgramme(PROG, COORD, COORD_UUID, T0 - 5 * H);
  if (o.plan !== null) world.putPlan(PROG, o.plan ?? F_PLAN, T0 - 5 * H + MIN);
  // RAW SQL: `prog-b` and its one `planned` run claimed by the coordinator (as the gate does): the lane reads the role from the open claim.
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
  const noted: Rig['noted'] = [];
  const moveQueries: Rig['moveQueries'] = [];
  const state = { supersede: false };
  // The store, spied: the lane's writes of the scope record and its reads of moves are recorded, and a mint can be answered `superseded`.
  const coord = new Proxy(s, {
    get(t, k) {
      const v = Reflect.get(t, k, t) as unknown;
      if (typeof v !== 'function') return v;
      if (typeof k === 'string' && o.fail?.has(k) === true) return () => { throw new Error(`fixture: ${k} failed`); };
      if (k === 'noteStartScope') return (row: Rig['noted'][number]) => { noted.push({ startKind: row.startKind, at: row.at, program: row.program, scopeReadAt: row.scopeReadAt }); return (v as (r: unknown) => unknown).call(t, row); };
      if (k === 'firstMoveSince') return (q: Rig['moveQueries'][number]) => { moveQueries.push(q); return (v as (q: unknown) => unknown).call(t, q); };
      if (k === 'mintGeneration') return (...a: unknown[]) => (state.supersede ? { ok: false, kind: 'superseded' } : (v as (...x: unknown[]) => unknown).apply(t, a));
      return (v as (...x: unknown[]) => unknown).bind(t);
    },
  }) as unknown as CoordStore;
  let deps: GenerationsDeps = freshDeps();
  function freshDeps(): GenerationsDeps {
    const retried = new Set<number>(); const empties: EmptyTries = new Map();
    return { coord, clock, entropy, proc: 'p1', log: (l: string) => logs.push(l), retried, emptyTries: empties,
      ...(o.noReadyList === true ? {} : { readyListOf: readyListBound(world, names) }) } as GenerationsDeps;
  }
  const liveRows = (): GenRow[] => { const r = s.liveGenerations(); if (!r.ok) throw new Error(r.detail); return r.rows; };
  const pass: Rig['pass'] = (readings = () => undefined) => {
    const m = new Map<number, GenReadings>();
    for (const g of liveRows()) { const x = readings(g); if (x !== undefined) m.set(g.id, x); }
    return generationsPass(deps, { registry, readings: m, listedAt: wall() + 1, canRenew: true, names: [...names] } as GenerationsInput);
  };
  const acts: Rig['acts'] = (planned, opt = {}) => runRenewalActs({
    coord: s, host, now: wall, log: (l) => logs.push(l), memo,
    ...(opt.notice === false ? {} : { notice: wakeNoticeOf({ notifyLog: world.notifyLog }, s) }),
    mail: () => true,
  }, planned);
  const r: Rig = {
    world, s, host, names, registry, noted, moveQueries, logs, get supersede() { return state.supersede; }, set supersede(v: boolean) { state.supersede = v; },
    wall, pass, acts, gen: () => liveRows()[0]!, deps: () => deps,
    advance: (ms) => { at(wall() + ms); },
    cycle: async (readings) => { const res = pass(readings); if (res.live) await acts(res.planned); return res; },
    stall: async () => {
      const now = wall();
      await world.pass((now - T0) / MIN);
      at(Math.max(now, wall()));
    },
    restart: () => { memo = new Set(); deps = freshDeps(); },
  };
  land('startup', COORD_UUID);
  if (o.bare === true) return r;
  pass();
  const g = r.gen();
  if (!s.stepGeneration(g.id, genExpectOf(g), GEN_ACTIVE, true, wall()).changed) throw new Error('fixture: the generation did not step');
  r.advance(PERIOD);
  if (o.thread !== false) world.threadNote(wall());
  r.advance(PERIOD);
  return r;
}

let snaps = 0;
function readCard(r: Rig): void {
  snaps += 1;
  const id = `snap-w${snaps}`; const hash = `${'d'.repeat(60)}${String(2000 + snaps)}`;
  const at0 = r.wall();
  if (!r.s.insertSnapshot({ id, sessionId: COORD, at: at0, facts: snapshotFactsJson(SNAPSHOT_FACTS), hash }).ok) throw new Error('fixture: snapshot');
  if (!r.s.insertCardRead({ sessionId: COORD, uuid: r.registry[0]!.uuid!, snapshotId: id, hash, pages: 1, at: at0, shown: cardShown(snapshotFactsJson(SNAPSHOT_FACTS)) }).ok) throw new Error('fixture: card read');
}
function answer(r: Rig, grade: 'pass' | 'fail'): void {
  const open = r.s.openProbeRound(COORD);
  if (!open.ok || open.rows.length === 0) throw new Error('fixture: no open round');
  const w = r.s.answerRound(open.rows[0]!.roundId, COORD, open.rows.map((q) => ({ qid: q.qid, answer: 'x', grade })), 'unmeasured', r.wall());
  if (!w.ok) throw new Error(w.kind);
}

async function softWalkToRenew(r: Rig): Promise<void> {
  const g = r.gen();
  r.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft', proven: g.proven }, true, r.wall());
  await r.cycle(() => hardCap(FREE));
  expect(r.gen().state).toBe('checkpointed');
  r.advance(STATE_DEADLINE_S.checkpointed * 1000);
  await r.cycle();
  expect(r.host.renews).toEqual([`${COORD} n=1`]);
}
async function softRenewalToCarded(r: Rig, o: { stall?: boolean } = {}): Promise<void> {
  if (o.stall !== false) await r.stall();
  await softWalkToRenew(r);
  r.advance(PERIOD);
  await r.cycle();
  expect(r.gen()).toMatchObject({ n: 2, state: 'carded' });
}
async function probeTurn(r: Rig, during?: () => void | Promise<void>): Promise<void> {
  r.world.setBusy(COORD, r.wall());
  r.advance(1_000);
  await r.stall();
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
  r.world.setIdle(COORD, r.wall() - 2_000);
  await r.cycle(() => calm(FREE));
  expect(r.gen()).toMatchObject({ n: 2, state: 'active', proven: true });
}
async function settle(r: Rig, n = 3): Promise<void> {
  for (let i = 0; i < n; i += 1) { r.advance(PERIOD); await r.cycle(() => calm(FREE)); }
}
const typed = (r: Rig): string[] => r.host.delivered.filter((l) => l.endsWith(`: ${NUDGE}`));
const WAKE_SAYS = `${COORD}: ${NUDGE}`;
const bindingUuid = (r: Rig): string => (r.s.programmeLifecycleRow(PROG) as { coordinatorUuid?: string | null } | null)?.coordinatorUuid ?? COORD_UUID;

function dispatchRun(r: Rig, ticket: string, worker: string, wave: number): number {
  if (!r.world.sessions.has(worker)) r.world.addSession({ id: worker, uuid: worker === WORKER ? WORKER_UUID : `${worker.slice(-1)}`.repeat(36), pid: worker === WORKER ? WORKER_PID : 4500 + wave });
  const now = r.wall();
  at(now);
  const opened = r.s.openRun({ program: PROG, title: `run of ${ticket}`, project: PROJECT, wave, waveOf: 4, claimedBy: COORD, claimedByUuid: bindingUuid(r), homeProject: PROJECT,
    ticket: { kind: 'existing', id: r.world.tid(ticket), epicId: r.world.epicIds.get(PROG)!, reproject: null } });
  if (!('id' in opened)) throw new Error(`fixture: openRun refused ${JSON.stringify(opened)}`);
  at(now + 1_000);
  r.s.markDispatched(opened.id, worker, `${worker}-ws`, `ws/${worker}`, false, now + 1_000);
  for (const to of ['dispatched', 'working'] as const) {
    const adv = r.s.advance(opened.id, to, 'coordinator');
    if (!adv.ok) throw new Error(`fixture: advance ${to} refused ${JSON.stringify(adv)}`);
  }
  return opened.id;
}

/** A ready ticket of the programme added to phase `p1` now (no stall pass has seen it, so it has no episode). */
function addReadyTicket(r: Rig, key: string): number {
  const now = r.wall();
  applyPlanChanges(r.s.db, PROG, { ...NO_PLAN_CHANGES(), tickets: { insert: [{ program: PROG, epicKey: 'e1', checkpointKey: null, key, kind: 'work',
    title: key, body: 'b', project: PROJECT, source: 'plan' }], update: [], drop: [] } }, COORD, now, null);
  const id = (r.s.db.prepare('SELECT t.id AS id FROM plan_tickets t JOIN plan_epics e ON e.id = t.epicId WHERE e.program = ? AND t.key = ?').get(PROG, key) as { id: number }).id;
  writePhaseRef(r.s.db, { kind: 'insert', phaseId: r.world.phaseIds.get('p1')!, refKind: 'ticket', refId: id }, COORD, now);
  return id;
}
const readyKeys = (r: Rig): string[] => {
  const l = readyListFor(r.s as never, { plan: r.world.plan, verdicts: verdictsReadOf(undefined), pause: 'clear' }, PROG, r.wall());
  if (l.kind !== 'read') throw new Error(`fixture: the ready list reads ${l.kind}`);
  return l.ready.map((x) => x.ticketKey);
};
const scopeOf = (r: Rig, kind: Parameters<CoordStore['startScopeOf']>[2], atMs: number) => r.s.startScopeOf(COORD, PROG, kind, atMs);
/** RAW SQL: every row of the start scope record of the session. */
const rowsOf = (r: Rig): { startKind: string; at: number; program: string }[] =>
  r.s.db.prepare('SELECT startKind, at, program FROM coord_start_scopes WHERE session = ? ORDER BY at, startKind').all(COORD) as never;
const ids = (r: Rig, keys: string[]): number[] => keys.map((k) => r.world.tid(k)).sort((a, b) => a - b);

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The start scope record, driven through generationsPass
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('the start scope record (review round 4\'s F1): a mint writes one row per bound programme, only for an ok answer', () => {
  it('a first mint writes one row for the one bound programme, keyed unmeasured at the start\'s time', async () => {
    const r = await rig();
    const g = r.gen();
    expect(rowsOf(r)).toEqual([{ startKind: 'unmeasured', at: g.startReportedAt, program: PROG }]);
    expect(scopeOf(r, 'unmeasured', g.startReportedAt)).toMatchObject({ scope: { tickets: ids(r, ['ta', 'tb']), noCurrentPhase: false }, readyRead: null });
    expect(r.noted).toHaveLength(1);
  });

  it('a mint the store answers superseded writes no row; the pass that mints it writes one', async () => {
    const r = await rig({ bare: true });
    r.supersede = true;
    r.pass();
    expect(r.noted).toEqual([]);
    expect(rowsOf(r)).toEqual([]);
    r.supersede = false;
    r.pass();
    expect(r.noted).toHaveLength(1);
    expect(rowsOf(r)).toHaveLength(1);
  });

  it('a renewal mint is keyed renewal at the live row\'s startReportedAt, found by the outcome stored on the generation it replaced', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    const g = r.gen();
    // RAW SQL: the outcome the replaced generation stored.
    expect((r.s.db.prepare('SELECT outcome FROM continuity_generations WHERE n = 1').get() as { outcome: string }).outcome).toBe('renewed');
    expect(g.startReportedAt).not.toBe(g.enteredAt);
    const key = startKeyOf({ by: 'mint', outcome: 'renewed', startReportedAt: g.startReportedAt });
    expect(key.startKind).toBe('renewal');
    const row = scopeOf(r, key.startKind, key.at);
    expect(row).not.toBeNull();
    expect(row!.scopeReadAt).toBeGreaterThan(g.startReportedAt);   // read at the mint's pass, which is after the start landed
    expect(rowsOf(r).filter((x) => x.startKind === 'renewal')).toEqual([{ startKind: 'renewal', at: g.startReportedAt, program: PROG }]);
  });

  it('a renewal mint\'s row holds the UNION of the ready list and the episodes open at the mint', async () => {
    const r = await rig();
    await r.stall();   // the idle coordinator's episodes open on `ta` and `tb`
    const tc = addReadyTicket(r, 'tc');   // ready at the mint, with no episode
    dispatchRun(r, 'tb', WORKER, 1);   // `tb` leaves the ready list; its episode stays open at the mint
    expect(readyKeys(r)).toEqual(['ta', 'tc']);
    expect(r.world.episodes().map((e) => e.ticket)).toEqual(['ta', 'tb']);
    await softRenewalToCarded(r, { stall: false });
    const g = r.gen();
    const row = scopeOf(r, 'renewal', g.startReportedAt)!;
    expect(row.scope.tickets).toEqual([r.world.tid('ta'), r.world.tid('tb'), tc].sort((a, b) => a - b));
    expect(row.readyRead).toBeNull();
  });

  it('a start with no stored row counts no move: a dispatch in the probe turn then types one nudge', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    // RAW SQL: the mint's rows are removed, as if the record had never been written.
    r.s.db.prepare('DELETE FROM coord_start_scopes').run();
    await probeTurn(r, () => { dispatchRun(r, 'ta', WORKER, 1); });
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('a compaction line read late writes its row with scopeReadAt the pass\'s time, once; a second pass writes none', async () => {
    const r = await rig();
    const lineAt = r.wall() - 40_000;
    const lines: CompactionLine[] = [{ at: lineAt, trigger: 'auto', phase: 'post', transcript: 't', scope: 'main' }];
    const readings = (): GenReadings => ({ ...calm(FREE), compactions: { kind: 'lines', lines, skipped: 0, eventsAbsent: false } });
    const before = r.noted.length;
    const passAt = r.wall();
    await r.cycle(readings);
    const mine = r.noted.slice(before).filter((n) => n.startKind === 'compaction');
    expect(mine).toEqual([{ startKind: 'compaction', at: lineAt, program: PROG, scopeReadAt: passAt }]);
    expect(scopeOf(r, 'compaction', lineAt)).toMatchObject({ scopeReadAt: passAt });
    expect(r.s.newestCompactionScopeAt(COORD)).toBe(lineAt);
    r.advance(PERIOD);
    await r.cycle(readings);
    expect(r.noted.slice(before).filter((n) => n.startKind === 'compaction')).toHaveLength(1);
    // A later line (manual) is new: it gets its own row, and the cursor moves to it.
    const second: CompactionLine = { at: r.wall() - 10_000, trigger: 'manual', phase: 'post', transcript: 't', scope: 'main' };
    lines.push(second);
    await r.cycle(readings);
    expect(r.noted.slice(before).filter((n) => n.startKind === 'compaction').map((n) => n.at)).toEqual([lineAt, second.at]);
    expect(r.s.newestCompactionScopeAt(COORD)).toBe(second.at);
  });

  it('an absent readyListOf: the row carries the episode half with readyRead no-ready-list, and nothing is typed', async () => {
    const r = await rig({ noReadyList: true });
    const g1 = r.gen();
    expect(scopeOf(r, 'unmeasured', g1.startReportedAt)).toMatchObject({ readyRead: 'no-ready-list', scope: { tickets: [], noCurrentPhase: false } });
    await softRenewalToCarded(r);
    const g = r.gen();
    expect(scopeOf(r, 'renewal', g.startReportedAt)).toMatchObject({ readyRead: 'no-ready-list' });
    await probeTurn(r);
    await settle(r);
    expect(typed(r)).toEqual([]);
  });
});

describe('the writer and the reader meet: a renewal mint\'s row is read by the pair startKeyOf derives from the live generation', () => {
  it('a scoped dispatch in the probe turn is the move: no nudge', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    expect(scopeOf(r, 'renewal', r.gen().startReportedAt)!.scope.tickets).toEqual(ids(r, ['ta', 'tb']));
    await probeTurn(r, () => { dispatchRun(r, 'ta', WORKER, 1); });
    await settle(r);
    expect(typed(r)).toEqual([]);
  });

  it('the same with no dispatch: one nudge', async () => {
    const r = await rig();
    await softRenewalToCarded(r);
    await probeTurn(r);
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });

  it('the until bound: the move reader is asked from the start with no upper bound, over the scope stored for that start', async () => {
    // The lane asks `firstMoveSince({ from: <start's receivedAt>, until: null, scope })`: nothing after a LATER start can be bounded
    // out, and a later start is a later generation, whose own wake is read from its own scope (see the report: the plan's sentence
    // cannot be driven by a second start while this generation is still the one judged).
    const r = await rig();
    await softRenewalToCarded(r);
    const g = r.gen();
    const start = r.s.startById(g.startId);
    if (!start.ok || start.row === null) throw new Error('fixture: start');
    r.moveQueries.length = 0;
    await probeTurn(r);
    await settle(r, 1);
    const mine = r.moveQueries.filter((q) => q.session === COORD && q.program === PROG && q.from === start.row!.receivedAt);
    expect(mine.length).toBeGreaterThan(0);
    for (const q of mine) {
      expect(q.until).toBeNull();
      expect((q.scope as { tickets: number[] }).tickets).toEqual(scopeOf(r, 'renewal', g.startReportedAt)!.scope.tickets);
    }
  });
});

describe('the writer and the reader meet for a FIRST mint (review 6023 F1, plan line 129): its row is read back through the live row', () => {
  // A first mint has no generation before it, so the writer keys its row `unmeasured` (`moveScope.ts#startKeyOf`), and the
  // wake's reader must ask that same key. A reader that asked any other key would find no row, count no move and type.
  it('a scoped dispatch after a first mint\'s start is the move: the stay wake holds, and nothing is typed', async () => {
    const r = await rig();
    const g = r.gen();
    expect(g.n).toBe(1);
    expect(r.s.outcomeBefore(g.identity, g.id)).toEqual({ ok: true, outcome: null });
    expect(scopeOf(r, 'unmeasured', g.startReportedAt)!.scope.tickets).toEqual(ids(r, ['ta', 'tb']));
    dispatchRun(r, 'ta', WORKER, 1);
    expect(readyKeys(r)).toEqual(['tb']);   // work is still owed: only the move can hold the wake
    await settle(r);
    expect(typed(r)).toEqual([]);
  });

  it('CONTROL: the same first mint with no dispatch types one nudge', async () => {
    const r = await rig();
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The wake's facts reads (review 6023 F4 and F5, follow-up uw-wake-facts-reads)
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

/** A delivery to the coordinator from a worker, queued, through the store's own writers; `acked` lands and acks it, and
 *  `landed` lands it and leaves it outstanding (delivered, not acked). */
function mailToCoord(r: Rig, subject: string, acked: boolean, landed = false): void {
  const m = r.s.insertMail({ fromId: WORKER, fromUuid: WORKER_UUID, toId: COORD, runId: null, kind: 'status', subject, body: 'b', artifacts: [] });
  const d = r.s.queueDelivery(m.id, COORD, 'envelope');
  if (acked || landed) r.s.markDelivered(d.id, r.wall());
  if (acked) r.s.markAcked(d.id, r.wall());
}
/** The stay wake's trigger of the live generation, as `wakeActsOf` builds it for a first mint. */
function stayTrigger(r: Rig): Parameters<typeof wakeFactsOf>[3] {
  const g = r.gen();
  const start = r.s.startById(g.startId);
  if (!start.ok || start.row === null) throw new Error('fixture: start');
  return { start: { by: 'mint', outcome: null, startReportedAt: g.startReportedAt }, from: start.row.receivedAt,
    key: wakeKeyOf({ by: 'stay', genId: g.id, enteredAt: g.enteredAt }), tail: null };
}
const factsNow = (r: Rig) => wakeFactsOf(r.deps(), r.gen(), calm(FREE), stayTrigger(r), [], r.wall());

describe('the queued hold reads the queued deliveries, its state test in the query (F4)', () => {
  it('a delivery queued to the coordinator BEHIND 101 newer acked deliveries still holds the wake: nothing is typed', async () => {
    const r = await rig();
    mailToCoord(r, 'old and still queued', false);
    for (let i = 0; i < 101; i += 1) mailToCoord(r, `newer ${i}`, true);
    expect(r.s.mailForRecipient(COORD, 100).some((m) => m.state === 'queued')).toBe(false);   // outside the history window
    expect(factsNow(r)?.queued).toBe(true);
    await settle(r);
    expect(typed(r)).toEqual([]);
  });

  it('a delivery queued BEHIND 101 newer OUTSTANDING (delivered, not acked) deliveries still holds the wake: the state test is in the query', async () => {
    const r = await rig();
    mailToCoord(r, 'old and still queued', false);
    for (let i = 0; i < 101; i += 1) mailToCoord(r, `newer ${i}`, false, true);
    expect(r.s.outstandingMailFor(COORD, 100).some((m) => m.state === 'queued')).toBe(false);   // outside the newest-100 window
    expect(factsNow(r)?.queued).toBe(true);
    await settle(r);
    expect(typed(r)).toEqual([]);
  });

  it('CONTROL: 102 outstanding deliveries none of them queued: queued reads false', async () => {
    const r = await rig();
    for (let i = 0; i < 102; i += 1) mailToCoord(r, `landed ${i}`, false, true);
    expect(factsNow(r)?.queued).toBe(false);
  });

  it('CONTROL: the same 102 deliveries all acked: one nudge', async () => {
    const r = await rig();
    mailToCoord(r, 'old and acked', true);
    for (let i = 0; i < 101; i += 1) mailToCoord(r, `newer ${i}`, true);
    expect(factsNow(r)?.queued).toBe(false);
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

describe('a failed read answers unmeasured, never a throw and never a reading (F5)', () => {
  it('the move reader fails: moved reads unmeasured, the wake holds moved with detail unmeasured, and a pass types none', async () => {
    const fail = new Set<string>();
    const r = await rig({ fail });
    fail.add('firstMoveSince');
    const f = factsNow(r);
    expect(f?.programmes.map((p) => p.moved)).toEqual(['unmeasured']);
    expect(feed.wakeOwed(f!)).toEqual({ kind: 'hold', why: 'moved', detail: 'unmeasured' });
    await settle(r);
    expect(typed(r)).toEqual([]);
    expect(r.logs.filter((l) => l.includes('was not judged'))).toEqual([]);
  });

  it('the mail reader fails: queued reads unmeasured, the wake holds queued with detail unmeasured, and a pass types none', async () => {
    const fail = new Set<string>();
    const r = await rig({ fail });
    fail.add('hasQueuedMailFor');
    const f = factsNow(r);
    expect(f?.queued).toBe('unmeasured');
    expect(feed.wakeOwed(f!)).toEqual({ kind: 'hold', why: 'queued', detail: 'unmeasured' });
    await settle(r);
    expect(typed(r)).toEqual([]);
    expect(r.logs.filter((l) => l.includes('was not judged'))).toEqual([]);
  });

  // Review 6070 F3: each failed read is logged with its reason, through the logger the deps pass.
  it('both readers fail: the logger the deps pass receives one line for each, naming what was read and why', async () => {
    const fail = new Set<string>();
    const r = await rig({ fail });
    fail.add('firstMoveSince');
    fail.add('hasQueuedMailFor');
    const before = r.logs.length;
    const f = factsNow(r);
    expect(f?.programmes.map((p) => p.moved)).toEqual(['unmeasured']);
    expect(f?.queued).toBe('unmeasured');
    expect(r.logs.slice(before)).toEqual([
      `ccrc-server: generations: ${COORD}'s wake read ${PROG}'s moves as unmeasured: fixture: firstMoveSince failed`,
      `ccrc-server: generations: ${COORD}'s wake read its deliveries as unmeasured: fixture: hasQueuedMailFor failed`,
    ]);
  });

  it('CONTROL: with no read failing, the same rig reads both measured and types one nudge', async () => {
    const r = await rig({ fail: new Set() });
    const f = factsNow(r);
    expect(f?.programmes.map((p) => p.moved)).toEqual([false]);
    expect(f?.queued).toBe(false);
    await settle(r);
    expect(typed(r)).toEqual([WAKE_SAYS]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The compaction wake (spec §11.4)
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('the compaction wake: a manual end in the journal of a coordinator\'s live generation, keyed wake:compact:<the line\'s time>', () => {
  const lineOf = (atMs: number): CompactionLine => ({ at: atMs, trigger: 'manual', phase: 'post', transcript: 't', scope: 'main' });
  const tailAt = (boundaryAt: number, ...after: object[]): string => jsonl([ROW.endTurn, ROW.stopHook, manualBoundaryAt(boundaryAt, `b${boundaryAt}`), ROW.summary, metaRow, ...after]);
  const readingsOf = (lines: CompactionLine[], tail: () => string | undefined) => (): GenReadings => {
    const t = tail();
    return { ...calm(FREE), compactions: { kind: 'lines', lines, skipped: 0, eventsAbsent: false }, ...(t === undefined ? {} : { compactionTail: readCompactionTail(t) }) };
  };
  /** A coordinator at rest whose generation's own stay wake has been typed, so every further nudge is the compaction's. */
  const settled = async (): Promise<Rig> => {
    const r = await rig();
    await r.cycle(() => calm(FREE));
    expect(typed(r)).toEqual([WAKE_SAYS]);
    r.advance(PERIOD);
    return r;
  };

  it('one nudge per journal line: a second pass types none, a second line types one', async () => {
    const r = await settled();
    const first = lineOf(r.wall() - 30_000);
    const lines = [first];
    let boundary = first.at - 2_000;
    const readings = readingsOf(lines, () => tailAt(boundary, echoRow, outputRow));
    await r.cycle(readings);
    expect(typed(r)).toHaveLength(2);
    r.advance(PERIOD);
    await r.cycle(readings);
    expect(typed(r)).toHaveLength(2);
    const second = lineOf(r.wall() - 20_000);
    lines.push(second);
    boundary = second.at - 2_000;
    await r.cycle(readings);
    expect(typed(r)).toHaveLength(3);
    r.restart();
    r.advance(PERIOD);
    await r.cycle(readings);
    expect(typed(r)).toHaveLength(3);
  });

  it('none when the tail after the line holds another user entry (operator-typed)', async () => {
    const r = await settled();
    const line = lineOf(r.wall() - 30_000);
    await r.cycle(readingsOf([line], () => tailAt(line.at - 2_000, echoRow, outputRow, ROW.operator)));
    expect(typed(r)).toHaveLength(1);
  });

  it('with exactly ccd\'s echo and output pair after it, one nudge', async () => {
    const r = await settled();
    const line = lineOf(r.wall() - 30_000);
    await r.cycle(readingsOf([line], () => tailAt(line.at - 2_000, echoRow, outputRow)));
    expect(typed(r)).toHaveLength(2);
    expect(typed(r)[1]).toBe(WAKE_SAYS);
  });

  it('none when the tail is absent: the line\'s scope row is written all the same, and a later pass with the tail types one', async () => {
    const r = await settled();
    const line = lineOf(r.wall() - 30_000);
    await r.cycle(readingsOf([line], () => undefined));
    expect(typed(r)).toHaveLength(1);
    expect(scopeOf(r, 'compaction', line.at)).not.toBeNull();
    r.advance(PERIOD);
    await r.cycle(readingsOf([line], () => tailAt(line.at - 2_000, echoRow, outputRow)));
    expect(typed(r)).toHaveLength(2);
  });

  it('none when the tail\'s boundary is more than one lane period from the journal line', async () => {
    const r = await settled();
    const line = lineOf(r.wall() - 30_000);
    await r.cycle(readingsOf([line], () => tailAt(line.at - PERIOD - 5_000, echoRow, outputRow)));
    expect(typed(r)).toHaveLength(1);
  });

  it('none for an automatic end, whatever the tail', async () => {
    const r = await settled();
    const line: CompactionLine = { ...lineOf(r.wall() - 30_000), trigger: 'auto' };
    await r.cycle(readingsOf([line], () => tailAt(line.at - 2_000)));
    expect(typed(r)).toHaveLength(1);
  });

  it('none when a turn follows the boundary', async () => {
    const r = await settled();
    const line = lineOf(r.wall() - 30_000);
    await r.cycle(readingsOf([line], () => tailAt(line.at - 2_000, echoRow, outputRow, ROW.resumed)));
    expect(typed(r)).toHaveLength(1);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// The act (renewalActs.ts, case 'wake')
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

describe('the act through runRenewalActs', () => {
  const plannedWake = (r: Rig, key = 'wake:test'): GenerationsResult['planned'] => {
    const g = r.gen();
    return [{ target: { genId: g.id, identity: g.identity, sessionId: g.sessionId, role: g.role, n: g.n, startId: g.startId, cls: null, episode: r.wall() }, act: { kind: 'wake', key } }];
  };

  it('it types once, and nothing on a second pass or after a restart, because the notice is durable', async () => {
    const r = await rig();
    const res = await r.acts(plannedWake(r));
    expect(res.delivered).toBe(1);
    expect(typed(r)).toEqual([WAKE_SAYS]);
    const again = await r.acts(plannedWake(r));
    expect(again).toMatchObject({ delivered: 0, skipped: 1 });
    r.restart();
    expect(await r.acts(plannedWake(r))).toMatchObject({ delivered: 0, skipped: 1 });
    expect(typed(r)).toHaveLength(1);
    // A different key is a different wake.
    expect((await r.acts(plannedWake(r, 'wake:other'))).delivered).toBe(1);
  });

  it('with no notice dep it types nothing and counts skipped', async () => {
    const r = await rig();
    const res = await r.acts(plannedWake(r), { notice: false });
    expect(res).toMatchObject({ delivered: 0, skipped: 1 });
    expect(typed(r)).toEqual([]);
  });

  it('a generation no longer active types nothing', async () => {
    const r = await rig();
    const planned = plannedWake(r);
    const g = r.gen();
    r.s.stepGeneration(g.id, genExpectOf(g), { ...GEN_ACTIVE, state: 'draining', cls: 'soft', proven: g.proven }, true, r.wall());
    const res = await r.acts(planned);
    expect(res).toMatchObject({ delivered: 0, skipped: 1 });
    expect(typed(r)).toEqual([]);
  });
});

