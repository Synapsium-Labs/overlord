// The release gate's world for the coordinator's unattended-work lane (plan 2026-12-12-coordinator-unattended-work, Task U1-1;
// spec 2026-12-12-coordinator-unattended-work-design.md §8, Table 12). ONE builder per world, so a case is a few lines of
// what differs from the operator's fixture F, never a copy of F.
//
// The path is the real one, and the only fakes are the clock (`Date` alone) and the session readings:
// - a fixture HOME and a real `coord.db` through `CoordStore`;
// - the programme made `active` with its coordinator bound by `programmeLifecycleStore.ts#startOwnedInTx`, inside a store
//   transaction, as the first run or a plan put on a new slug does;
// - the plan put through the real plan store (`applyPlanChanges`, `writePhaseRef`);
// - runs, mail, acks and notes through their real writers;
// - then `FleetWatcher.sweepStalls`, the stall pass's public entry, which `stall-sweep.test.ts` drives.
//
// The assertions this gate makes read ONLY surfaces that exist on `main` today: the feed archive (the lane's dedupe key, which
// the archive stores as SHA-256 hex) and the mail store. So on `main` the sweep runs and records nothing, and a case that
// expects a record fails on its assertion, never on a missing module. Fixtures use neutral ids (this repository is public).
import { vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../../src/bus.js';
import { NotifyLog } from '../../src/notifylog.js';
import type { Runner } from '../../src/exec.js';
import type { Deps } from '../../src/server.js';
import { FleetWatcher, type StallTick } from '../../src/watch.js';
import type { SessionRecord } from '../../src/registry.js';
import { openCoordDb } from '../../src/coord/db.js';
import { tx } from '../../src/coord/tx.js';
import { CoordStore } from '../../src/coord/store.js';
import { noteRunTip } from '../../src/coord/runTipStore.js';
import { NO_PLAN_CHANGES, applyPlanChanges, planStorePort, ticketById, writePhaseRef, type PlanChanges, type PlanStorePort } from '../../src/coord/planStore.js';
import { bindCoordinatorInTx, decideInTx, rebindIncarnationInTx, startOwnedInTx } from '../../src/coord/programmeLifecycleStore.js';
import { insertSystemMailTx } from '../../src/coord/rundefsTx.js';
import type { FleetSession, SessionLifecycle } from '../../../shared/api.js';
import type { PushPayload } from '../../src/push.js';
import { testDeps, withFakeClock } from '../helpers.js';
import { mkTmp } from '../tmpHelpers.js';
import { quietAtTestEnd } from '../laneQuiet.js';

export const MIN = 60_000;
export const H = 3_600_000;
/** The first pass, "+0" in Table 12. */
export const T0 = Date.parse('2026-12-14T10:00:00Z');
/** The instant of pass `n` (minutes after +0; a negative `n` is before it). */
export const min = (n: number): number => T0 + n * MIN;
export const PRIME_AT = T0 - 12 * H;
/** Every live process started well before every marker the cases seed, so no marker reads stale. */
export const LIVE_STARTED_AT = T0 - 8 * H;

export const PROG = 'prog-a';
export const PROJECT = 'project-a';
export const COORD = 'coord-a';
export const COORD_UUID = 'c'.repeat(36);
export const COORD_PID = 4343;
export const WORKER = 'worker-a';
export const WORKER_UUID = 'a'.repeat(36);
export const WORKER_PID = 4242;
export const SHA_A = 'a1'.repeat(20);

export const at = (ms: number): void => { vi.setSystemTime(ms); };

export interface Sess {
  id: string; uuid: string; pid: number | null; lifecycle: SessionLifecycle;
  /** The live word and its stamp, as the live-state file carries them (and the fleet row). `since: null` writes no stamp. */
  status: string; statusSince: number | null;
  /** The supervisor's "nowhere to move this" record (`$REG/<id>.stranded`), an account-limit hold; absent reads none. */
  stranded?: { at: number; reason: string } | null;
}

/** A COMPLETE fleet row (`stall-sweep.test.ts`'s `fleetRow`), alive and running. */
const fleetRowOf = (s: Sess): FleetSession => ({
  hibernatedAt: null,
  id: s.id, wrapper: 'claude', home: '/home/u', project: PROJECT, workdir: '/w/project-a',
  workspace: `${s.id}-ws`, name: null, title: null, status: s.status as FleetSession['status'], statusUpdatedAt: s.statusSince, limits: null,
  dialogPending: false, version: null, model: null, effort: null, ultracode: false,
  branch: null, ctxPct: null, paneCols: null, tasks: null, pr: null, archivedAt: null, archivedBytes: null,
  hookState: null, askSummary: null, subagents: null, background: null, lastEnd: null, graphQueries: null, graphGateDenials: null, held: null, bucket: 'idle', bucketSince: null,
  unmeasured: [], statusUnmeasured: false, lifecycle: s.lifecycle, stoppedBy: null, swapBlocked: null, stranded: s.stranded ?? null, limitWait: null, substrate: null,
  started: true, spawnState: null, ask: null, usage: null, boardProject: null, route: null, child: { kind: 'none' }, role: 'coordinator', releasedFrom: null, withCoordinator: null,
} as FleetSession);

/** A complete registry row (`stall-sweep.test.ts`'s `regRow`), measured; a worker's names its workspace branch. */
const regRowOf = (s: Sess): SessionRecord => ({
  hibernatedAt: null,
  namedByOperator: false, title: null,
  id: s.id, wrapper: 'claude', project: PROJECT, projectEvidence: 'measured', workdir: '/w/project-a', uuid: s.uuid,
  started: true, home: null, pool: null, lastswap: null,
  workspace: `${s.id}-ws`, branch: `ws/${s.id}`, branchEvidence: 'named', base: null,
  prPhase: null, prNumber: null, prCheckedAt: null, archivedAt: null, archivedBytes: null, held: null,
  substrate: null, stopped: null, supervisedAt: null, swapBlocked: null, stranded: s.stranded ?? null, spawn: null, lastEnd: null, lifecycleUnmeasured: [],
  unmeasured: [], route: null, child: { kind: 'none' },
} as SessionRecord);

export interface PlanSpec {
  /** Ticket keys, in the epic's order; each is a `work` ticket of source `plan`. */
  tickets: readonly string[];
  /** The phases, in order, each listing the ticket keys it references. */
  phases: readonly { key: string; refs: readonly string[] }[];
}
/** F's plan: phase 1 lists tickets A and B. */
export const F_PLAN: PlanSpec = { tickets: ['ta', 'tb'], phases: [{ key: 'p1', refs: ['ta', 'tb'] }] };

export interface RunOpts {
  ticket: string; wave: number; worker: string; dispatchedAt: number;
  /** The run's last state; `dispatched` is the first, `working` the second hop. */
  state?: 'dispatched' | 'working' | 'planned';
  /** The worker's last mail on the run, and the coordinator's `wait:` mail to the worker; null: none. */
  workerMailAt?: number | null; waitAt?: number | null;
  /** The tip row of the run's branch, seeded at dispatch (F: so a consult never stamps a fresh one) or none (C20, C21). */
  tipRow?: boolean;
  /** `claimedBy` of the run: the programme's coordinator unless a case builds another programme's. */
  claimedBy?: string; claimedByUuid?: string; program?: string;
  /** A review run (review F1): it reads the work run `reviews` and holds no ticket (`ticket` is then only the case's label). */
  kind?: 'review'; reviews?: number;
}

export interface FeedLine { round: number; ticket: string; startedOff: number; startedAt: number; at: number }

/** One episode row (Table 9) as the gate reads it: every time is minutes from +0, `null` when the column is null. */
export interface EpisodeLine {
  ticket: string; startedOff: number; endedOff: number | null; endedBy: string | null;
  r1Off: number | null; r2Off: number | null; r3Off: number | null; viaCeiling: boolean; r1Mail: string | null; delivery: string | null;
  rungsInLongTurn: number; lastBlockedOff: number | null; suspendedMs: number; blockSuspendedMs: number; stepWord: string | null;
  contextAtR1: Record<string, unknown> | null;
}

export class World {
  readonly home: string;
  readonly coord: CoordStore;
  readonly w: FleetWatcher;
  readonly notifyLog: NotifyLog;
  readonly projectsRoot: string;
  readonly sent: PushPayload[];
  readonly sessions = new Map<string, Sess>();
  /** The registry's marker names every pass is handed (`names`); `[]` leaves the stall watch's old arms shadow. */
  names: string[] = [];
  ticketIds = new Map<string, number>();
  /** The plan epic of each programme (one epic each). */
  epicIds = new Map<string, number>();
  phaseIds = new Map<string, number>();
  warns: string[] = [];
  /** Pass instants (minutes) the next `run` skips: the cases that need a gap. */
  readonly passed: number[] = [];

  readonly plan: PlanStorePort;
  private constructor(home: string, coord: CoordStore, w: FleetWatcher, notifyLog: NotifyLog, projectsRoot: string, sent: PushPayload[], plan: PlanStorePort) {
    this.home = home; this.coord = coord; this.w = w; this.notifyLog = notifyLog; this.projectsRoot = projectsRoot; this.sent = sent; this.plan = plan;
  }

  /** The primed watcher over a fixture HOME, with no registry row yet (`stall-sweep.test.ts`'s order: primed on an EMPTY
   *  registry, then the sessions are seeded). */
  static async create(): Promise<World> {
    const home = mkTmp('ccrc-unattended-gate-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'has-session') return { ran: true as const, code: 0, stdout: '', stderr: '' };
      if (args[0] === 'list-panes') return { ran: true as const, code: 0, stdout: `${WORKER_PID}\n`, stderr: '' };
      if (args[0] === 'capture-pane') return { ran: true as const, code: 0, stdout: '❯ \n', stderr: '' };
      return { ran: true as const, code: 1, stdout: '', stderr: '' };
    };
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
    const sent: PushPayload[] = [];
    at(PRIME_AT);
    const base = testDeps(home, run);
    const plan = planStorePort(coord.db);
    const deps: Deps = { ...base, coord, notifyLog, plan, push: { notify: async (p: PushPayload) => { sent.push(p); } } as never };
    const w = quietAtTestEnd(new FleetWatcher(withFakeClock(deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
    const warns: string[] = [];
    vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => { warns.push(a.map(String).join(' ')); });
    await w.tick();
    const world = new World(home, coord, w, notifyLog, base.cfg.projectsRoot, sent, plan);
    world.warns = warns;
    return world;
  }

  /** The standard world: coordinator `coord-a` of programme `prog-a`, idle; the plan `plan`; run A holding ticket `ta`,
   *  dispatched 4 hours before +0, worker `worker-a` idle since 2 hours before +0 and quiet. */
  static async standard(o: { plan?: PlanSpec | null; run?: Partial<RunOpts> | null; names?: readonly string[] } = {}): Promise<World> {
    const world = await World.create();
    world.names = [...(o.names ?? [])];
    world.addSession({ id: COORD, uuid: COORD_UUID, pid: COORD_PID });
    world.startProgramme(PROG, COORD, COORD_UUID, T0 - 5 * H);
    if (o.plan !== null) world.putPlan(PROG, o.plan ?? F_PLAN, T0 - 5 * H + MIN);   // `plan: null`: a programme with no plan, nothing to be ready
    world.setIdle(COORD, T0 - H);
    world.mintCoordGeneration(T0 - 3 * H);
    if (o.run !== null) {
      world.addSession({ id: WORKER, uuid: WORKER_UUID, pid: WORKER_PID });
      world.openRun({ ticket: 'ta', wave: 1, worker: WORKER, dispatchedAt: T0 - 4 * H, state: 'working', workerMailAt: T0 - 3 * H - 50 * MIN,
        waitAt: T0 - 3 * H - 40 * MIN, tipRow: true, ...(o.run ?? {}) });
      world.setIdle(WORKER, T0 - 2 * H);
    }
    return world;
  }

  // ── sessions ─────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Seeds the registry files, the live-state file and a `done` marker for one session. */
  addSession(o: { id: string; uuid: string; pid: number | null; lifecycle?: SessionLifecycle }): Sess {
    const reg = path.join(this.home, '.cc-sessions');
    const fields = { wrapper: 'claude', project: PROJECT, workdir: '/w/project-a', uuid: o.uuid, started: '1' };
    for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${o.id}.${k}`), v);
    const s: Sess = { id: o.id, uuid: o.uuid, pid: o.pid, lifecycle: o.lifecycle ?? 'running', status: 'idle', statusSince: T0 - 2 * H };
    this.sessions.set(o.id, s);
    this.setIdle(o.id, T0 - 2 * H);
    return s;
  }

  private writeLive(s: Sess, startedAt: number = LIVE_STARTED_AT): void {
    if (s.pid === null) return;
    const dir = path.join(this.home, '.claude', 'sessions');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${s.pid}.json`), JSON.stringify({
      pid: s.pid, sessionId: s.uuid, cwd: '/w/project-a', name: null, nameSource: null,
      status: s.status, statusUpdatedAt: s.statusSince, version: '2.1.284', startedAt,
    }));
  }
  /** `$REG/<id>.turn.json`, all sixteen keys in the writer's order (`readTurnMarkMeasured`). */
  marker(id: string, over: Record<string, unknown> = {}): void {
    const s = this.must(id);
    writeFileSync(path.join(this.home, '.cc-sessions', `${id}.turn.json`), JSON.stringify({
      v: 1, sessionId: s.uuid, state: 'done', event: 'Stop', at: T0 - 2 * H, turnAt: T0 - 2 * H - 10 * MIN, stopAt: T0 - 2 * H,
      bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', producedAt: 'none', ...over,
    }));
  }
  private must(id: string): Sess {
    const s = this.sessions.get(id);
    if (s === undefined) throw new Error(`fixture: no session ${id}`);
    return s;
  }
  /** The session's main loop is idle since `stopAt`: a `done` marker and an idle live word stamped at the Stop. */
  setIdle(id: string, stopAt: number, markerOver: Record<string, unknown> = {}): void {
    const s = this.must(id);
    s.status = 'idle'; s.statusSince = stopAt;
    this.writeLive(s);
    this.marker(id, { state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 10 * MIN, stopAt, ...markerOver });
  }
  /** The session is inside one turn that began at `turnAt`: a `working` marker and a busy live word. */
  setBusy(id: string, turnAt: number, markerOver: Record<string, unknown> = {}): void {
    const s = this.must(id);
    s.status = 'busy'; s.statusSince = turnAt;
    this.writeLive(s);
    this.marker(id, { state: 'working', event: 'UserPromptSubmit', at: turnAt, turnAt, stopAt: null, ...markerOver });
  }
  /** A live word with NO stamp (`since` null), over whatever the marker already says (C29). */
  setLiveWordOnly(id: string, status: string, since: number | null): void {
    const s = this.must(id);
    s.status = status; s.statusSince = since;
    this.writeLive(s);
  }
  /** The supervisor strands the session (`$REG/<id>.stranded`): its row carries the record and the registry's names list the
   *  marker, as the listing would. The stall pass reads it as the account-limit hold (`stall.ts#stallLimited`). */
  strand(id: string, atMs: number): void {
    this.must(id).stranded = { at: atMs, reason: 'no account in the pool can take it' };
    if (!this.names.includes(`${id}.stranded`)) this.names.push(`${id}.stranded`);
  }
  /** The session's pane is gone: no pid, the registry row stays, lifecycle `orphan` (C29a, C29b). */
  killPane(id: string): void {
    const s = this.must(id);
    s.pid = null; s.lifecycle = 'orphan';
  }

  // ── programme, plan, runs ────────────────────────────────────────────────────────────────────────────────────────

  startProgramme(slug: string, session: string, uuid: string, now: number): void {
    at(now);
    const r = tx(this.coord.db, () => startOwnedInTx(this.coord.db, {
      slug, title: slug, homeProject: PROJECT, actor: { kind: 'coordinator', id: session }, why: 'fixture', session, uuid,
    }, now));
    if (!r.ok) throw new Error(`startOwnedInTx refused: ${JSON.stringify(r)}`);
  }

  /** The plan put through the real plan store: one epic over waves 1 to 4, the tickets, then the phases and their references. */
  putPlan(slug: string, spec: PlanSpec, now: number, epicKey = 'e1'): void {
    at(now);
    const changes = (over: Partial<PlanChanges>): PlanChanges => ({ ...NO_PLAN_CHANGES(), ...over });
    applyPlanChanges(this.coord.db, slug, changes({
      epics: { insert: [{ key: epicKey, project: PROJECT, waves: [1, 2, 3, 4], ordinal: 0, title: epicKey, summary: 's' }], update: [], drop: [] },
      tickets: { insert: spec.tickets.map((key) => ({ program: slug, epicKey, checkpointKey: null, key, kind: 'work' as const, title: key, body: 'b', project: PROJECT, source: 'plan' as const })), update: [], drop: [] },
      phases: {
        phases: { insert: spec.phases.map((p, i) => ({ key: p.key, ordinal: i, title: p.key, summary: 's' })), update: [], drop: [] },
        refs: spec.phases.flatMap((p) => p.refs.map((key) => ({ phaseKey: p.key, kind: 'ticket' as const, key }))),
      },
    }), COORD, now, null);
    for (const key of spec.tickets) this.ticketIds.set(key, this.ticketId(slug, key));
    for (const p of spec.phases) this.phaseIds.set(p.key, (this.coord.db.prepare('SELECT id FROM plan_phases WHERE program = ? AND key = ?').get(slug, p.key) as { id: number }).id);
    this.epicIds.set(slug, (this.coord.db.prepare('SELECT id FROM plan_epics WHERE program = ? AND key = ?').get(slug, epicKey) as { id: number }).id);
  }
  /** The row id of the reference of ticket `key` in phase `phase` (`plan_phase_refs`), and its removal through the plan store's
   *  own writer (`plan phase-ref --remove`). */
  removeRef(phase: string, key: string, by: string, now: number): void {
    at(now);
    const r = this.coord.db.prepare("SELECT id FROM plan_phase_refs WHERE phaseId = ? AND kind = 'ticket' AND refId = ?").get(this.phaseIds.get(phase)!, this.tid(key)) as { id: number } | undefined;
    if (r === undefined) throw new Error(`fixture: no reference of ${key} in ${phase}`);
    writePhaseRef(this.coord.db, { kind: 'delete', refRowId: r.id }, by, now);
  }
  /** Every plan read now throws (C4: the plan read fails), until `mendPlan`. */
  breakPlan(): void {
    for (const k of Object.keys(this.plan)) {
      const own = (this.plan as unknown as Record<string, unknown>)[k];
      if (typeof own !== 'function') continue;
      this.mended.set(k, own);
      (this.plan as unknown as Record<string, unknown>)[k] = () => { throw new Error('fixture: the plan read fails'); };
    }
  }
  mendPlan(): void {
    for (const [k, fn] of this.mended) (this.plan as unknown as Record<string, unknown>)[k] = fn;
    this.mended.clear();
  }
  private mended = new Map<string, unknown>();

  // ── the programme's own lifecycle, through the lifecycle store ─────────────────────────────────────────────────────

  /** One stored-state move of the programme, in a store transaction (`decideInTx`). An end releases the binding. */
  moveProgramme(slug: string, to: 'active' | 'paused' | 'done' | 'abandoned' | 'unknown', edge: 'pause' | 'resume' | 'ended' | 'reopened' | 'repaired', now: number): void {
    at(now);
    const r = tx(this.coord.db, () => decideInTx(this.coord.db, { slug, to, edge, actor: { kind: 'operator', id: 'fixture' }, why: 'fixture' }, now));
    if (!r.ok) throw new Error(`decideInTx refused: ${JSON.stringify(r)}`);
  }
  /** Binds (or, with `to` null, unbinds: the hand-over gap) the programme's coordinator. */
  bindProgramme(slug: string, to: { session: string; uuid: string } | null, now: number): void {
    at(now);
    const r = tx(this.coord.db, () => bindCoordinatorInTx(this.coord.db, slug, to, { kind: 'operator', id: 'fixture' }, 'fixture', now));
    if (!r.ok) throw new Error(`bindCoordinatorInTx refused: ${JSON.stringify(r)}`);
  }
  /** The binding follows its session to a new conversation of the same session (`rebindIncarnationInTx`), the registry row
   *  taking the new uuid with an idle live file and marker of its own. */
  rebindCoordinator(newUuid: string, now: number): void {
    at(now);
    const s = this.must(COORD);
    const r = tx(this.coord.db, () => rebindIncarnationInTx(this.coord.db, { program: PROG, session: COORD, fromUuid: s.uuid, toUuid: newUuid,
      actor: { kind: 'system', id: 'fixture' }, why: 'a new conversation of the same session', cause: { kind: 'fixture' } }, now));
    if (!r.ok) throw new Error(`rebindIncarnationInTx refused: ${JSON.stringify(r)}`);
    s.uuid = newUuid;
    writeFileSync(path.join(this.home, '.cc-sessions', `${COORD}.uuid`), newUuid);
    this.setIdle(COORD, now - 20_000);
  }
  /** A session's uuid changes in the registry (a renewed conversation) without any binding moving. */
  setUuid(id: string, uuid: string): void {
    const s = this.must(id);
    s.uuid = uuid;
    writeFileSync(path.join(this.home, '.cc-sessions', `${id}.uuid`), uuid);
    this.setIdle(id, s.statusSince ?? T0 - H);
  }
  /** When the produced lane first saw the run's branch tip (`run_tip_seen.seenAt`), or null when no row stands. */
  tipSeenAt(runId: number): number | null {
    const r = this.coord.db.prepare('SELECT seenAt FROM run_tip_seen WHERE runId = ?').get(runId) as { seenAt: number } | undefined;
    return r === undefined ? null : r.seenAt;
  }
  private ticketId(slug: string, key: string): number {
    const r = this.coord.db.prepare('SELECT t.id AS id FROM plan_tickets t JOIN plan_epics e ON e.id = t.epicId WHERE e.program = ? AND t.key = ?').get(slug, key) as { id: number } | undefined;
    if (r === undefined) throw new Error(`fixture: no ticket ${key}`);
    return r.id;
  }
  tid(key: string): number {
    const id = this.ticketIds.get(key);
    if (id === undefined) throw new Error(`fixture: no ticket ${key}`);
    return id;
  }
  /** `plan phase-ref`'s carry: ticket `key` of phase `from` is carried to phase `to`. */
  carry(key: string, from: string, to: string, by: string, now: number): void {
    at(now);
    writePhaseRef(this.coord.db, { kind: 'carry', fromPhaseId: this.phaseIds.get(from)!, toPhaseId: this.phaseIds.get(to)!, ticketId: this.tid(key) }, by, now);
  }
  /** Drops a ticket (state `dropped`) through the plan store's own writer. */
  dropTicket(key: string, now: number): void {
    at(now);
    applyPlanChanges(this.coord.db, PROG, { ...NO_PLAN_CHANGES(), tickets: { insert: [], update: [], drop: [{ id: this.tid(key), why: 'fixture' }] } }, COORD, now, null);
    if (ticketById(this.coord.db, this.tid(key))?.state !== 'dropped') throw new Error('fixture: the ticket did not drop');
  }

  /** One run of a plan ticket through the store's writers; the worker's mail and the coordinator's `wait:` mail through the mail
   *  writer. Returns the run id. */
  openRun(o: RunOpts): number {
    const program = o.program ?? PROG;
    const claimedBy = o.claimedBy ?? COORD;
    const claimedByUuid = o.claimedByUuid ?? COORD_UUID;
    at(o.dispatchedAt - MIN);
    const opened = this.coord.openRun({ program, title: `run of ${o.ticket}`, project: PROJECT, wave: o.wave, waveOf: 4, claimedBy, claimedByUuid,
      homeProject: PROJECT, ...(o.kind === 'review' ? { kind: 'review' as const, reviews: o.reviews ?? null, ticket: null }
        : { ticket: { kind: 'existing' as const, id: this.tid(o.ticket), epicId: this.epicIds.get(program)!, reproject: null } }) });
    if (!('id' in opened)) throw new Error(`openRun refused: ${JSON.stringify(opened)}`);
    const state = o.state ?? 'working';
    if (state === 'planned') return opened.id;
    const branch = `ws/${o.worker}`;
    at(o.dispatchedAt);
    this.coord.markDispatched(opened.id, o.worker, `${o.worker}-ws`, branch, false, o.dispatchedAt);
    for (const to of state === 'dispatched' ? ['dispatched' as const] : ['dispatched' as const, 'working' as const]) {
      const adv = this.coord.advance(opened.id, to, 'coordinator');
      if (!adv.ok) throw new Error(`advance ${to} refused: ${JSON.stringify(adv)}`);
    }
    const worker = this.sessions.get(o.worker);
    const wuuid = worker?.uuid ?? WORKER_UUID;
    if (o.workerMailAt !== null && o.workerMailAt !== undefined) {
      at(o.workerMailAt);
      this.coord.insertMail({ fromId: o.worker, fromUuid: wuuid, toId: 'coordinator', runId: opened.id, kind: 'status', subject: 'progress', body: 'b', artifacts: [] });
    }
    if (o.waitAt !== null && o.waitAt !== undefined) {
      at(o.waitAt);
      this.coord.insertMail({ fromId: claimedBy, fromUuid: claimedByUuid, toId: o.worker, runId: opened.id, kind: 'answer', subject: 'wait: parked on review', body: 'b', artifacts: [] });
    }
    // The branch's ref file and its tip row (the produced lane reads the first, stamps the second when it is absent).
    const ref = path.join(this.projectsRoot, PROJECT, '.git', 'refs', 'heads', ...branch.split('/'));
    mkdirSync(path.dirname(ref), { recursive: true });
    writeFileSync(ref, `${SHA_A}\n`);
    if (o.tipRow !== false) noteRunTip(this.coord.db, opened.id, SHA_A, o.dispatchedAt);
    return opened.id;
  }

  // ── events between passes ────────────────────────────────────────────────────────────────────────────────────────

  /** A coordinator mail to a worker with no `wait:` (it returns the ball to the worker). */
  mailWorker(runId: number, worker: string, subject = 'probe: still on it?'): number {
    const m = this.coord.insertMail({ fromId: COORD, fromUuid: COORD_UUID, toId: worker, runId, kind: 'answer', subject, body: 'b', artifacts: [] });
    this.coord.queueDelivery(m.id, worker, 'envelope');
    this.deliver(m.id, Date.now());
    return m.id;
  }
  /** A worker mail to the coordinator. */
  mailCoordinator(runId: number, worker: string, subject = 'status'): number {
    const m = this.coord.insertMail({ fromId: worker, fromUuid: this.must(worker).uuid, toId: 'coordinator', runId, kind: 'status', subject, body: 'b', artifacts: [] });
    this.coord.queueDelivery(m.id, COORD, 'envelope');
    this.deliver(m.id, Date.now());
    return m.id;
  }
  private deliveryOf(mailId: number): number | undefined {
    return (this.coord.db.prepare('SELECT id FROM mail_deliveries WHERE mailId = ? ORDER BY id DESC LIMIT 1').get(mailId) as { id: number } | undefined)?.id;
  }
  /** The mail sweep's own move: the queued delivery lands. (No mail sweep runs here, and a delivery left queued would hold the
   *  coordinator on `queued-mail` for the whole case.) */
  deliver(mailId: number, atMs: number): void {
    const d = this.deliveryOf(mailId);
    if (d !== undefined) this.coord.markDelivered(d, atMs);
  }
  /** The recipient's ack, through the store's ack writer. */
  ack(mailId: number, atMs: number): void {
    const d = this.deliveryOf(mailId);
    if (d !== undefined) this.coord.markAcked(d, atMs);
  }
  /** The renewal's handover ask: system mail to the coordinator (the system-mail writer), subject `handover`, delivered at once. */
  renewalAsk(subject = 'handover', body = 'write your handover'): number {
    const r = tx(this.coord.db, () => insertSystemMailTx(this.coord, null, { fromId: 'operator', toId: COORD, runId: null, kind: 'status', subject, body }));
    this.deliver(r.mailId, Date.now());
    return r.mailId;
  }

  /** The coordinator's first generation, minted before +0 through the continuity writers (not live: state `active`). */
  mintCoordGeneration(now: number): number {
    at(now);
    const s = this.coord.insertStart({ sessionId: COORD, reportId: 'gate-1', uuid: COORD_UUID, source: 'clear', model: null, rowIncarnation: null, reportedAt: now, receivedAt: now });
    if (!s.ok) throw new Error('fixture: insertStart refused');
    const m = this.coord.mintGeneration({ identity: COORD, sessionId: COORD, role: 'coordinator', term: 1, rowIncarnation: null, startId: s.id, startReportedAt: now,
      resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'renewed', mono: 1, proc: 'p', now }, null, false);
    if (!m.ok) throw new Error(`fixture: mintGeneration refused ${m.kind}`);
    this.generationId = m.id;
    return m.id;
  }
  generationId = 0;
  /** The handover note the renewal asked for, through the continuity checkpoint writer. */
  handoverNote(atMs: number): void {
    at(atMs);
    this.coord.putCheckpoint({ generationId: this.generationId, notes: [], rulings: [], at: atMs,
      handover: { n: 1, dropped: 0, note: { threads: [], cautions: [], tone: 't', resume: 'carry on with the plan' } } });
  }
  /** A thread note of the programme, through the notes writer. */
  threadNote(atMs: number): void {
    at(atMs);
    const r = this.coord.appendNote({ identity: COORD, sessionId: COORD, generationId: null, key: { kind: 'programme', slug: PROG }, kind: 'thread',
      waitsOn: 'review', next: 'merge when green', revises: null, closes: false, at: atMs });
    if (!r.ok) throw new Error(`fixture: appendNote refused ${r.kind}`);
  }

  // ── the pass ─────────────────────────────────────────────────────────────────────────────────────────────────────

  tick(): StallTick {
    const rows = [...this.sessions.values()];
    return {
      panePids: new Map(rows.map((s): [string, number | null] => [s.id, s.pid])),
      records: rows.map(regRowOf), refused: new Set(),
    };
  }
  /** One judged pass at +`n` minutes (`n` may be fractional). */
  async pass(n: number): Promise<void> {
    at(min(n));
    const rows = [...this.sessions.values()].map(fleetRowOf);
    await this.w.sweepStalls(rows, this.names, this.tick());
    this.passed.push(n);
  }
  /** Passes one minute apart from `from` to `to` inclusive, except those `skip` names. `before(n)` runs half a minute before
   *  pass `n`: "between two passes". */
  async run(to: number, o: { from?: number; skip?: (n: number) => boolean; before?: (n: number) => void | Promise<void> } = {}): Promise<void> {
    for (let n = o.from ?? 0; n <= to; n += 1) {
      if (o.before !== undefined) { at(min(n) - MIN / 2); await o.before(n); }
      if (o.skip !== undefined && o.skip(n)) continue;
      await this.pass(n);
    }
  }

  // ── what the lane leaves, read from the surfaces `main` has ──────────────────────────────────────────────────────────

  /** The lane's dedupe key (`unattended:<program>:<ticketId>:<startedAt>:r<n>`), the ticket named by its numeric id (`plan_tickets.id`). */
  static keyOf(program: string, ticketId: number, startedAt: number, round: number): string {
    return `unattended:${program}:${ticketId}:${startedAt}:r${round}`;
  }
  /** Every line the lane wrote for the standard tickets, rounds 1 to 3, whose episode started in `[-10, maxOff]` minutes: found
   *  by the stored SHA-256 of its key (the numeric ticket id form only), in the feed archive, whatever kind and session the new
   *  lane files it under. */
  lines(o: { program?: string; maxOff?: number; tickets?: readonly string[] } = {}): FeedLine[] {
    const program = o.program ?? PROG;
    const hash = (k: string): string => createHash('sha256').update(k).digest('hex');
    const known = new Map<string, Omit<FeedLine, 'at'>>();
    for (const ticket of o.tickets ?? [...this.ticketIds.keys()]) {
      const id = this.ticketIds.get(ticket);
      if (id === undefined) continue;
      for (let off = -10; off <= (o.maxOff ?? 400); off += 1) {
        for (const round of [1, 2, 3]) known.set(hash(World.keyOf(program, id, min(off), round)), { round, ticket, startedOff: off, startedAt: min(off) });
      }
    }
    const rows = this.coord.db.prepare('SELECT dedupe_key AS k, at FROM feed_events WHERE dedupe_key IS NOT NULL ORDER BY id').all() as { k: string; at: number }[];
    return rows.flatMap((r) => { const hit = known.get(r.k); return hit === undefined ? [] : [{ ...hit, at: r.at }]; });
  }
  /** The lines of round `round` for `ticket`, as `{ startedOff, atOff }` in minutes from +0. */
  lineAt(round: number, ticket = 'tb', o: { maxOff?: number } = {}): { startedOff: number; atOff: number }[] {
    return this.lines({ ...(o.maxOff === undefined ? {} : { maxOff: o.maxOff }) }).filter((l) => l.round === round && l.ticket === ticket)
      .map((l) => ({ startedOff: l.startedOff, atOff: (l.at - T0) / MIN }));
  }
  // ── the lane's own record (U1-5's tables), read with plain SELECTs, times as minutes from +0 ────────────────────────

  /** The programme's episode rows (all of them, ended or not), oldest first; `ticket` is the ticket's key. */
  episodes(o: { program?: string; ticket?: string } = {}): EpisodeLine[] {
    const rows = this.coord.db.prepare('SELECT * FROM coord_unattended_episodes WHERE program = ? ORDER BY startedAt, ticketId').all(o.program ?? PROG) as unknown as Record<string, unknown>[];
    const off = (v: unknown): number | null => (v === null || v === undefined ? null : ((v as number) - T0) / MIN);
    return rows.filter((r) => o.ticket === undefined || r.ticketKey === o.ticket).map((r) => ({
      ticket: r.ticketKey as string, startedOff: off(r.startedAt)!, endedOff: off(r.endedAt), endedBy: r.endedBy as string | null,
      r1Off: off(r.r1At), r2Off: off(r.r2At), r3Off: off(r.r3At), viaCeiling: r.viaCeiling === 1, r1Mail: r.r1Mail as string | null,
      delivery: r.delivery as string | null, rungsInLongTurn: r.rungsInLongTurn as number, lastBlockedOff: off(r.lastBlockedAt),
      suspendedMs: r.suspendedMs as number, blockSuspendedMs: r.blockSuspendedMs as number, stepWord: r.stepWord as string | null,
      contextAtR1: r.contextAtR1 === null ? null : JSON.parse(r.contextAtR1 as string) as Record<string, unknown>,
    }));
  }
  /** The programme's row of counts (Table 9b), or null when the lane never counted it. */
  programmeRow(program = PROG): Record<string, unknown> | null {
    return (this.coord.db.prepare('SELECT * FROM coord_unattended_programmes WHERE program = ?').get(program) ?? null) as Record<string, unknown> | null;
  }
  /** The step-side word's history of one ticket's episodes (Table 9c), as `{ atOff, word }`, oldest first. */
  stepWords(ticket = 'tb', program = PROG): { startedOff: number; atOff: number; word: string | null }[] {
    const rows = this.coord.db.prepare(
      `SELECT w.startedAt AS startedAt, w.at AS at, w.word AS word FROM coord_unattended_step_words w
       JOIN coord_unattended_episodes e ON e.program = w.program AND e.ticketId = w.ticketId AND e.startedAt = w.startedAt
       WHERE w.program = ? AND e.ticketKey = ? ORDER BY w.startedAt, w.at`,
    ).all(program, ticket) as { startedAt: number; at: number; word: string | null }[];
    return rows.map((r) => ({ startedOff: (r.startedAt - T0) / MIN, atOff: (r.at - T0) / MIN, word: r.word }));
  }

  /** Every row of the lane's three tables and the floor's count, whole (U1-8's disabled case compares two of these). */
  unattendedSnapshot(): { episodes: unknown[]; programmes: unknown[]; stepWords: unknown[]; floor: { digests: number; programmes: number; days: number } } {
    const all = (table: string): unknown[] => this.coord.db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3`).all();
    return { episodes: all('coord_unattended_episodes'), programmes: all('coord_unattended_programmes'), stepWords: all('coord_unattended_step_words'),
      floor: this.coord.unattendedFloorRecord() };
  }

  /** A feed row whose words name the lane, whatever its key: the broad net for "nothing was said". The old arms' own shadow
   *  lines never use the word. */
  unattendedFeedText(): string[] {
    return this.coord.feedEvents(2000).filter((e) => /unattended/i.test(`${e.title}\n${e.body}`)).map((e) => e.title);
  }
  /** Mail whose subject begins `unattended:` (the lane's digest subject). */
  unattendedMail(): { id: number; subject: string; toId: string }[] {
    return this.coord.db.prepare("SELECT id, subject, toId FROM mail WHERE subject LIKE 'unattended:%' ORDER BY id").all() as never;
  }
  /** Everything the lane could have said: its lines (any round, any episode), its feed words and its mail. */
  anything(o: { maxOff?: number } = {}): { lines: string[]; text: string[]; mail: string[] } {
    return {
      lines: this.lines(o).map((l) => `r${l.round} ${l.ticket} started ${l.startedOff} at ${(l.at - T0) / MIN}`),
      text: this.unattendedFeedText(), mail: this.unattendedMail().map((m) => m.subject),
    };
  }
}
