// Run notice provenance, second slice (desktop polish wave 254, spec 2026-12-15 section 4, the Race row). Every lane that sends a
// run notice reads its recipient, then writes the notice in one transaction. The observation writer now checks that recipient
// (`ObservedRunExpect`), so a recipient that changed between the lane's read and its write answers `recipient-changed`, and each
// lane must treat that as NOT SENT: nothing mailed, nothing latched, and the next pass reads the run again and sends once to the
// fresh recipient with one evidence row.
//
// Each case drives the lane's REAL pass the way its existing suite does (`stall-sweep.test.ts`, `brief-landed.test.ts`,
// `landing-checks-lane.test.ts`, `landing-next-mail.test.ts`, `stop-done-working-idle.test.ts`; their harnesses are copied, since
// those files export nothing), with a wrapped port from `runNoticeFixture.ts`: a Proxy over the real store that rewrites the run's
// claimant or worker once, on the first (or nth) observation insert that CARRIES an expectation, and never on an unmailed row written
// earlier in the same pass (S2). The landing cue's wrapper is unbound, so the store's own `this.` calls inside its apply reach it (M3).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import type { Runner } from '../src/exec.js';
import type { Deps } from '../src/server.js';
import { FleetWatcher, STALL_SWEEP_MS, type StallTick } from '../src/watch.js';
import type { SessionRecord } from '../src/registry.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { queueSystemMail, queueStallNotice } from '../src/coord/rundefsTx.js';
import { MAIL_STUCK_MS, STALL_ESCALATE_MS, STALL_QUIET_MS, STALL_RESTARTED_PREFIX, parseStallDetail, stallDetail } from '../src/coord/stall.js';
import { mergingAtDetail } from '../../shared/landing.js';
import type { PushPayload } from '../src/push.js';
import type { FleetSession } from '../../shared/api.js';
import { stopDonePass, type StopDoneMemory, type StopDoneSweepDeps } from '../src/sleepLane.js';
import type { StopDoneRow } from '../src/stopDone.js';
import { WORKING_IDLE_SLEEP_LANE } from '../../shared/lane-arm.js';
import { VIEWER_OPEN_TTL_MS } from '../../shared/api.js';
import type { FleetState } from '../src/fleetstate.js';
import { ACTOR_FLAGS_CAP, HIBERNATE_HOLD_OK_CAP } from '../src/ccdargv.js';
import {
  applyCue, cueMails, cueObservations, evidenceRows, eventsOf, landingMerging, landingStore, operatorMail, rebindTo, reclaimTo,
  rewriteBeforeExpectingInsert, wrapStore, once,
} from './runNoticeFixture.js';
import { testDeps, withFakeClock } from './helpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { boxPane } from './inputBoxPane.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); removeTmpFixtures(); });

type Rewriter = (s: CoordStore, runId: number) => void;
const fire = (rewrite: Rewriter, nth = 1) => (real: CoordStore) => rewriteBeforeExpectingInsert(real, rewrite, nth);

// ---- the stall watch ------------------------------------------------------------------------------------------------------
describe('the stall watch: a recipient that changed between the lane\'s read and its write', () => {
  const WORKER = 'demo-quiet-mesa';
  const OTHER_WORKER = 'demo-swift-hollow';
  const COORD = 'demo-coordinator';
  const COORD_B = 'demo-coordinator-b';
  const UUID = 'a'.repeat(36);
  const COORD_UUID = 'c'.repeat(36);
  const COORD_B_UUID = 'd'.repeat(36);
  const PID = 4242;
  const DISPATCHED_AT = Date.parse('2026-09-28T12:00:00Z');
  const WORKER_MAIL_AT = Date.parse('2026-09-28T21:17:43Z');
  const INBOUND_AT = Date.parse('2026-09-28T21:19:17Z');
  const IDLE_AT = Date.parse('2026-09-28T21:56:31Z');
  const KEY = WORKER_MAIL_AT;
  const R1_AT = IDLE_AT + STALL_QUIET_MS;
  const R2_AT = R1_AT + STALL_ESCALATE_MS;
  const PRIME_AT = DISPATCHED_AT - 7_200_000;
  const RESTART_AT = Date.parse('2026-09-28T22:30:00Z');
  const LIVE: readonly string[] = ['stall-watch-live'];
  const ARMED: readonly string[] = ['stall-watch-live', 'stall-watch-escalate'];
  const W2: readonly string[] = [...ARMED, 'stall-watch-w2-live'];
  const at = (ms: number): void => { vi.setSystemTime(ms); };

  beforeEach(() => { vi.setSystemTime(PRIME_AT); });

  const seedRegistry = (home: string, id: string, uuid = UUID): void => {
    const reg = path.join(home, '.cc-sessions');
    mkdirSync(reg, { recursive: true });
    const fields = { wrapper: 'claude', project: 'demo', workdir: '/w/demo', uuid, started: '1' };
    for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
  };
  const seedLiveState = (home: string, over: Record<string, unknown> = {}): void => {
    const dir = path.join(home, '.claude', 'sessions');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `${PID}.json`), JSON.stringify({
      pid: PID, sessionId: UUID, cwd: '/w/demo', name: null, nameSource: null,
      status: 'idle', statusUpdatedAt: IDLE_AT, version: '2.1.284', ...over,
    }));
  };
  const seedTurnMark = (home: string, id: string, over: Record<string, unknown> = {}): void => {
    writeFileSync(path.join(home, '.cc-sessions', `${id}.turn.json`), JSON.stringify({
      v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: IDLE_AT, turnAt: IDLE_AT - 600_000, stopAt: IDLE_AT,
      bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '', ...over,
    }));
  };
  const fleetRow = (id: string, over: Partial<FleetSession> = {}): FleetSession => ({
    hibernatedAt: null,
    id, wrapper: 'claude', home: '/home/u', project: 'demo', workdir: '/w/demo',
    workspace: `${id}-ws`, name: null, title: null, status: 'idle', statusUpdatedAt: IDLE_AT, limits: null,
    dialogPending: false, version: null, model: null, effort: null, ultracode: false,
    branch: null, ctxPct: null, paneCols: null, tasks: null, pr: null, archivedAt: null, archivedBytes: null,
    hookState: null, askSummary: null, subagents: null, background: null, lastEnd: null, graphQueries: null, graphGateDenials: null, held: null, bucket: 'idle', bucketSince: null,
    unmeasured: [], statusUnmeasured: false, lifecycle: 'running', stoppedBy: null, swapBlocked: null, stranded: null, limitWait: null, substrate: null,
    started: true, spawnState: null, ask: null, usage: null, boardProject: null, route: null, child: { kind: 'none' }, role: 'coordinator', releasedFrom: null, withCoordinator: null,
    ...over,
  });
  const regRow = (id: string, uuid: string = UUID, over: Partial<SessionRecord> = {}): SessionRecord => ({
    hibernatedAt: null,
    namedByOperator: false, title: null,
    id, wrapper: 'claude', project: 'demo', projectEvidence: 'measured', workdir: '/w/demo', uuid,
    started: true, home: null, pool: null, lastswap: null,
    workspace: `${id}-ws`, branch: null, branchEvidence: 'absent', base: null,
    prPhase: null, prNumber: null, prCheckedAt: null, archivedAt: null, archivedBytes: null, held: null,
    substrate: null, stopped: null, supervisedAt: null, swapBlocked: null, stranded: null, spawn: null, lastEnd: null, lifecycleUnmeasured: [],
    unmeasured: [], route: null, child: { kind: 'none' },
    ...over,
  });
  const tickOf = (rows: readonly SessionRecord[] = [regRow(WORKER)]): StallTick => ({
    panePids: new Map(rows.map((r): [string, number | null] => [r.id, PID])), records: rows, refused: new Set(),
  });

  const rig = async (opts: { rewrite: Rewriter; nth?: number; throwOnEvidence?: boolean }) => {
    const home = mkTmp('ccrc-run-notice-stall-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'has-session') return { ran: true as const, code: 0, stdout: '', stderr: '' };
      if (args[0] === 'list-panes') return { ran: true as const, code: 0, stdout: `${PID}\n`, stderr: '' };
      if (args[0] === 'capture-pane') return { ran: true as const, code: 0, stdout: '❯ \n', stderr: '' };
      return { ran: true as const, code: 1, stdout: '', stderr: '' };
    };
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const hook = rewriteBeforeExpectingInsert(coord, opts.rewrite, opts.nth ?? 1);
    const sent: PushPayload[] = [];
    // A fault rig wraps the real store's evidence writer to throw once; its rewrite never fires (the wrapped port replaces the hook's).
    const port = opts.throwOnEvidence === true ? wrapStore(coord, { insertRunNoticeMail: once(() => { throw new Error('boom'); }) }) : hook.store;
    const deps: Deps = { ...testDeps(home, run), coord: port, push: { notify: async (p: PushPayload) => { sent.push(p); } } as never };
    const w = quietAtTestEnd(new FleetWatcher(withFakeClock(deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
    await w.tick();
    seedRegistry(home, WORKER);
    seedLiveState(home);
    return { home, coord, w, hook, sent };
  };

  /** One dispatched work run of `COORD` with S4's two mails. */
  const seedRun = (coord: CoordStore, worker = WORKER): number => {
    at(DISPATCHED_AT);
    const opened = coord.openRun({ program: 'demo-program', title: 'demo-program', project: 'demo', wave: 9, waveOf: 9, claimedBy: COORD });
    if (!('id' in opened)) throw new Error(`openRun refused: ${JSON.stringify(opened)}`);
    coord.markDispatched(opened.id, worker, `${worker}-ws`, `ws/${worker}`, false, DISPATCHED_AT);
    if (!coord.advance(opened.id, 'dispatched', 'coordinator').ok) throw new Error('advance refused');
    at(WORKER_MAIL_AT);
    coord.insertMail({ fromId: worker, fromUuid: UUID, toId: 'coordinator', runId: opened.id, kind: 'status', subject: 'progress', body: 'b', artifacts: [] });
    at(INBOUND_AT);
    coord.insertMail({ fromId: COORD, fromUuid: COORD_UUID, toId: worker, runId: opened.id, kind: 'answer', subject: 'go on', body: 'b', artifacts: [] });
    return opened.id;
  };
  const stallRows = (coord: CoordStore, runId: number): { id: number; detail: string }[] =>
    eventsOf(coord, runId).filter((e) => parseStallDetail(e.detail) !== null);
  const mailTo = (coord: CoordStore, id: string) => operatorMail(coord).filter((m) => m.toId === id);

  it('the stall check to a worker that was rebound after the read (run arm, recipient sessionId): nothing sent or recorded; the next pass sends once to the new worker', async () => {
    const { home, coord, w, hook } = await rig({ rewrite: rebindTo(OTHER_WORKER) });
    seedRegistry(home, OTHER_WORKER);
    const runId = seedRun(coord);
    const sessions = [fleetRow(WORKER), fleetRow(OTHER_WORKER)];
    const tick = tickOf([regRow(WORKER), regRow(OTHER_WORKER)]);
    at(R1_AT);
    await w.sweepStalls(sessions, LIVE, tick);
    expect(hook.fired()).toBe(true);
    expect(operatorMail(coord)).toEqual([]);
    expect(stallRows(coord, runId)).toEqual([]);
    expect(evidenceRows(coord)).toEqual([]);

    at(R1_AT + STALL_SWEEP_MS);
    await w.sweepStalls(sessions, LIVE, tick);
    const mail = operatorMail(coord);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ toId: OTHER_WORKER, runId });
    const rows = stallRows(coord, runId);
    expect(rows).toHaveLength(1);
    expect(evidenceRows(coord)).toEqual([{ mailId: mail[0]!.id, runId, program: 'demo-program', eventId: rows[0]!.id, notice: 'stall' }]);
    at(R1_AT + 2 * STALL_SWEEP_MS);
    await w.sweepStalls(sessions, LIVE, tick);
    expect(operatorMail(coord)).toHaveLength(1);
  });

  it('a thrown evidence insert on one pass leaves nothing; the next pass sends the stall check exactly once (the fault row\'s lane clause)', async () => {
    const { coord, w } = await rig({ rewrite: rebindTo(OTHER_WORKER), throwOnEvidence: true });
    const runId = seedRun(coord);
    const sessions = [fleetRow(WORKER)];
    const tick = tickOf();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    at(R1_AT);
    await w.sweepStalls(sessions, LIVE, tick);
    expect(warn.mock.calls.map((c) => String(c[0])).some((l) => l.includes(`stall-watch run ${runId} (${WORKER}) failed (boom)`))).toBe(true);
    expect(mailTo(coord, WORKER)).toEqual([]);
    expect(operatorMail(coord)).toEqual([]);
    expect(stallRows(coord, runId)).toEqual([]);
    expect(evidenceRows(coord)).toEqual([]);

    at(R1_AT + STALL_SWEEP_MS);
    await w.sweepStalls(sessions, LIVE, tick);
    const mail = mailTo(coord, WORKER);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ runId });
    const rows = stallRows(coord, runId);
    expect(rows).toHaveLength(1);
    expect(evidenceRows(coord)).toEqual([{ mailId: mail[0]!.id, runId, program: 'demo-program', eventId: rows[0]!.id, notice: 'stall' }]);
    at(R1_AT + 2 * STALL_SWEEP_MS);
    await w.sweepStalls(sessions, LIVE, tick);
    expect(mailTo(coord, WORKER)).toHaveLength(1);
    expect(evidenceRows(coord)).toHaveLength(1);
  });

  it('the stall report to a coordinator that was replaced after the read (run arm, recipient claimedBy): nothing sent; the next pass sends once to the new coordinator', async () => {
    const { home, coord, w, hook } = await rig({ rewrite: reclaimTo(COORD_B), nth: 2 });
    seedRegistry(home, COORD, COORD_UUID);
    seedRegistry(home, COORD_B, COORD_B_UUID);
    const runId = seedRun(coord);
    at(R1_AT);
    await w.sweepStalls([fleetRow(WORKER)], ARMED, tickOf());
    expect(hook.fired(), 'the first expecting insert (r1) is not the one that fires').toBe(false);
    expect(mailTo(coord, WORKER)).toHaveLength(1);
    at(R2_AT);
    await w.sweepStalls([fleetRow(WORKER)], ARMED, tickOf());
    expect(hook.fired()).toBe(true);
    expect(mailTo(coord, COORD)).toEqual([]);
    expect(mailTo(coord, COORD_B)).toEqual([]);
    expect(stallRows(coord, runId).map((r) => r.detail)).toEqual([stallDetail('live', 'quiet', 1, KEY)]);
    expect(evidenceRows(coord)).toHaveLength(1);

    at(R2_AT + STALL_SWEEP_MS);
    await w.sweepStalls([fleetRow(WORKER)], ARMED, tickOf());
    const report = mailTo(coord, COORD_B);
    expect(report).toHaveLength(1);
    expect(report[0]).toMatchObject({ runId });
    expect(mailTo(coord, COORD)).toEqual([]);
    expect(evidenceRows(coord).map((r) => [r.mailId, r.notice])).toEqual([[mailTo(coord, WORKER)[0]!.id, 'stall'], [report[0]!.id, 'stall']]);
    at(R2_AT + 2 * STALL_SWEEP_MS);
    await w.sweepStalls([fleetRow(WORKER)], ARMED, tickOf());
    expect(mailTo(coord, COORD_B)).toHaveLength(1);
  });

  describe('the session arm: the restarted arm over lost background tasks (rung 1 to the worker, rung 2 to its coordinator)', () => {
    const seedCaseD = (home: string): void => {
      seedLiveState(home, { statusUpdatedAt: RESTART_AT + 60_000, startedAt: RESTART_AT - 5_000 });
      seedTurnMark(home, WORKER, {
        sessionId: UUID, event: 'SessionStart', at: RESTART_AT, turnAt: RESTART_AT - 900_000,
        stopAt: RESTART_AT - 600_000, restartAt: RESTART_AT, lostBg: 2, lostKinds: 'workflow,subagent', lostIds: 'wf1,bag2',
      });
    };
    const restartedTo = (coord: CoordStore, id: string) => mailTo(coord, id).filter((m) => m.subject.startsWith(STALL_RESTARTED_PREFIX));

    it('rung 1 to a worker that was rebound after the read: nothing sent to it, and the heads-up to the coordinator is not sent in that pass; the next pass judges the run afresh', async () => {
      const { home, coord, w, hook } = await rig({ rewrite: rebindTo(OTHER_WORKER) });
      seedRegistry(home, COORD, COORD_UUID);
      const runId = seedRun(coord);
      seedCaseD(home);
      at(RESTART_AT + 2 * 60_000);
      await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      expect(hook.fired()).toBe(true);
      expect(restartedTo(coord, WORKER)).toEqual([]);
      expect(restartedTo(coord, OTHER_WORKER)).toEqual([]);
      expect(restartedTo(coord, COORD)).toEqual([]);
      expect(stallRows(coord, runId)).toEqual([]);
      // The pass judged the run's old worker: its heartbeat (the stall sweep's board) holds that worker's marker, and the one
      // expecting insert (rung 1's) is the only one the rewrite has seen.
      expect(w.workerSeen.of(runId)).toEqual({ lastSeen: RESTART_AT, turn: { state: 'done', startedAt: RESTART_AT - 900_000, endedAt: RESTART_AT - 600_000 } });
      expect(hook.calls()).toBe(1);

      at(RESTART_AT + 2 * 60_000 + STALL_SWEEP_MS);
      await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      // The second sweep ran and judged the run afresh: the run names OTHER_WORKER, which has no marker, so the board holds no
      // heartbeat for the run any more; it tried no further expecting insert, wrote no stall row and sent no notice at all.
      expect(w.workerSeen.of(runId)).toBeNull();
      expect(hook.calls()).toBe(1);
      expect(stallRows(coord, runId)).toEqual([]);
      expect(operatorMail(coord)).toEqual([]);
      expect(restartedTo(coord, COORD).filter((m) => m.subject.includes(WORKER))).toEqual([]);
      expect(restartedTo(coord, WORKER)).toEqual([]);
    });

    it('a refused rung 1 stops only the restarted pair: the mail-stuck arm still applies in the same pass', async () => {
      const { home, coord, w, hook } = await rig({ rewrite: rebindTo(OTHER_WORKER) });
      seedRegistry(home, COORD, COORD_UUID);
      const runId = seedRun(coord);
      seedCaseD(home);
      // A mail queued to the worker (a delivery the gate has not landed) has waited MAIL_STUCK_MS past the pane's idle start, so the arm is due beside rung 1.
      at(INBOUND_AT);
      const queued = queueSystemMail(coord, { program: 'demo-program', wave: 9, waveOf: 9 }, { fromId: 'coordinator', toId: WORKER, runId, kind: 'answer', subject: 'queued for the worker', body: 'b' });
      if (!queued.queued) throw new Error('mail not queued');
      const stuckId = queued.deliveryId;
      at(RESTART_AT + 60_000 + MAIL_STUCK_MS + 60_000);
      await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      expect(hook.fired()).toBe(true);
      expect(restartedTo(coord, WORKER)).toEqual([]);
      expect(restartedTo(coord, OTHER_WORKER)).toEqual([]);
      expect(restartedTo(coord, COORD)).toEqual([]);
      expect(stallRows(coord, runId).map((r) => r.detail)).toEqual([stallDetail('live', 'mail-stuck', 1, stuckId)]);
    });

    it('rung 2 to a coordinator replaced after the read: not sent within the pass and nothing latched; while the marker still reads as the candidate the next pass sends once to the new coordinator', async () => {
      const { home, coord, w, hook } = await rig({ rewrite: reclaimTo(COORD_B), nth: 2 });
      seedRegistry(home, COORD, COORD_UUID);
      seedRegistry(home, COORD_B, COORD_B_UUID);
      const runId = seedRun(coord);
      seedCaseD(home);
      at(RESTART_AT + 2 * 60_000);
      await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      expect(hook.fired()).toBe(true);
      expect(restartedTo(coord, WORKER)).toHaveLength(1);
      expect(restartedTo(coord, COORD)).toEqual([]);
      expect(restartedTo(coord, COORD_B)).toEqual([]);
      expect(stallRows(coord, runId).map((r) => r.detail)).toEqual([stallDetail('live', 'restarted', 1, RESTART_AT)]);

      at(RESTART_AT + 2 * 60_000 + STALL_SWEEP_MS);
      await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      expect(restartedTo(coord, COORD)).toEqual([]);
      expect(restartedTo(coord, COORD_B)).toHaveLength(1);
      expect(restartedTo(coord, WORKER)).toHaveLength(1);
      at(RESTART_AT + 2 * 60_000 + 2 * STALL_SWEEP_MS);
      await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      expect(restartedTo(coord, COORD_B)).toHaveLength(1);
      expect(evidenceRows(coord).map((r) => r.notice)).toEqual(['stall', 'stall']);
    });

    it('rung 2 refused and the worker takes its turn before the next pass: the heads-up is lost, as a run-gone one is, and is never resent', async () => {
      const { home, coord, w } = await rig({ rewrite: reclaimTo(COORD_B), nth: 2 });
      seedRegistry(home, COORD, COORD_UUID);
      seedRegistry(home, COORD_B, COORD_B_UUID);
      seedRun(coord);
      seedCaseD(home);
      at(RESTART_AT + 2 * 60_000);
      await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      expect(restartedTo(coord, COORD)).toEqual([]);
      seedTurnMark(home, WORKER, {
        sessionId: UUID, event: 'Stop', at: RESTART_AT + 5 * 60_000, turnAt: RESTART_AT + 3 * 60_000,
        stopAt: RESTART_AT + 5 * 60_000, restartAt: RESTART_AT, lostBg: 0, lostKinds: '', lostIds: '',
      });
      for (let i = 1; i <= 3; i += 1) {
        at(RESTART_AT + 2 * 60_000 + i * STALL_SWEEP_MS);
        await w.sweepStalls([fleetRow(WORKER)], W2, tickOf());
      }
      expect(restartedTo(coord, COORD)).toEqual([]);
      expect(restartedTo(coord, COORD_B)).toEqual([]);
    });
  });
});

// ---- the brief lane -------------------------------------------------------------------------------------------------------
describe('the brief lane: a claimant replaced between the read and the notice', () => {
  const WORKER = 'project-a-quiet-basin';
  const COORD = 'project-a-calm-mesa';
  const COORD_B = 'project-a-calm-reef';
  const UUID = 'a'.repeat(36);
  const PID = 4242;
  const NOW = 1_800_000_000_000;
  const MAIL_QUIET_MS = 60_000;
  const BRIEF_RETRY_MS = 5 * 60_000;
  const BRIEF_NOTICE_MS = 10 * 60_000;

  beforeEach(() => { vi.setSystemTime(NOW); });

  it('the brief-not-taken notice to a replaced claimant writes nothing and pushes nothing; the next sweep tells the new claimant once, with one evidence row', async () => {
    const st = { box: 'a human line' };
    const home = mkTmp('ccrc-run-notice-brief-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'has-session') return { ran: true, code: 0, stdout: '', stderr: '' };
      if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: `${PID}\n`, stderr: '' };
      if (args[0] === 'capture-pane') return { ran: true, code: 0, stdout: boxPane([st.box]), stderr: '' };
      return { ran: true, code: 0, stdout: '', stderr: '' };
    };
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const hook = rewriteBeforeExpectingInsert(coord, reclaimTo(COORD_B));
    const sent: PushPayload[] = [];
    const deps: Deps = { ...testDeps(home, run), coord: hook.store, push: { notify: async (p: PushPayload) => { sent.push(p); } } as never };
    const w = new FleetWatcher(withFakeClock(deps), new Bus(), 2000);
    await w.tick();
    const reg = path.join(home, '.cc-sessions');
    for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'project-a', workdir: '/w/project-a', uuid: UUID, started: '1' })) {
      writeFileSync(path.join(reg, `${WORKER}.${k}`), v);
    }
    writeFileSync(path.join(reg, `${WORKER}.hookstate.json`), JSON.stringify({
      v: 1, state: 'done', sessionId: UUID, pid: PID, event: null, updatedAt: NOW - 61_000, ask: null, subagents: [],
    }));
    const live = path.join(home, '.claude', 'sessions');
    mkdirSync(live, { recursive: true });
    writeFileSync(path.join(live, `${PID}.json`), JSON.stringify({
      pid: PID, sessionId: UUID, cwd: '/w/project-a', name: null, nameSource: null,
      status: 'idle', statusUpdatedAt: NOW - MAIL_QUIET_MS - 1_000, version: '2.1.220',
    }));
    const opened = coord.openRun({ program: 'prog-a', title: 'prog-a', project: 'project-a', wave: 1, waveOf: 2, claimedBy: COORD });
    if (!('id' in opened)) throw new Error('openRun refused');
    coord.markDispatched(opened.id, WORKER, `${WORKER}-ws`, `ws/${WORKER}`, false, Date.now());
    expect(coord.advance(opened.id, 'dispatched', 'coordinator').ok).toBe(true);
    const brief = queueSystemMail(coord, { program: 'prog-a', wave: 1, waveOf: 2 }, { fromId: 'coordinator', toId: WORKER, runId: opened.id, kind: 'status', subject: 'wave-brief', body: 'the wave brief' });
    if (!brief.queued) throw new Error('brief not queued');
    const notices = () => operatorMail(coord).filter((m) => m.subject.startsWith('brief not taken'));
    const rowsOf = (detail: string): number => (coord.db.prepare('SELECT COUNT(*) AS n FROM run_events WHERE runId = ? AND detail = ?').get(opened.id, detail) as { n: number }).n;
    const pushes = () => sent.filter((p) => p.tag === `brief-not-taken-${opened.id}`);

    for (let t = 0; t < BRIEF_NOTICE_MS - 60_000; t += 60_000) { await w.sweepMail(); vi.setSystemTime(Date.now() + 60_000); }
    expect(rowsOf('brief-retry'), 'the retry row is an unmailed row: written, and it does not fire the rewrite').toBe(1);
    expect(hook.fired()).toBe(false);
    vi.setSystemTime(Date.now() + 60_000);
    await w.sweepMail();
    expect(hook.fired()).toBe(true);
    expect(notices()).toEqual([]);
    expect(rowsOf('brief-not-taken')).toBe(0);
    expect(pushes()).toEqual([]);
    expect(evidenceRows(coord)).toEqual([]);

    vi.setSystemTime(Date.now() + BRIEF_RETRY_MS);
    await w.sweepMail();
    const told = notices();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ toId: COORD_B, runId: opened.id });
    expect(rowsOf('brief-not-taken')).toBe(1);
    expect(pushes()).toHaveLength(1);
    const row = eventsOf(coord, opened.id).find((e) => e.detail === 'brief-not-taken')!;
    expect(evidenceRows(coord)).toEqual([{ mailId: told[0]!.id, runId: opened.id, program: 'prog-a', eventId: row.id, notice: 'stall' }]);
    vi.setSystemTime(Date.now() + BRIEF_RETRY_MS);
    await w.sweepMail();
    expect(notices()).toHaveLength(1);
    expect(pushes()).toHaveLength(1);
  }, 40_000);

  it('a thrown evidence insert on one sweep leaves nothing and pushes nothing; the next sweep tells the claimant exactly once (the fault row\'s lane clause)', async () => {
    const home = mkTmp('ccrc-run-notice-brief-fault-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'has-session') return { ran: true, code: 0, stdout: '', stderr: '' };
      if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: `${PID}\n`, stderr: '' };
      if (args[0] === 'capture-pane') return { ran: true, code: 0, stdout: boxPane(['a human line']), stderr: '' };
      return { ran: true, code: 0, stdout: '', stderr: '' };
    };
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const port = wrapStore(coord, { insertRunNoticeMail: once(() => { throw new Error('boom'); }) });
    const sent: PushPayload[] = [];
    const deps: Deps = { ...testDeps(home, run), coord: port, push: { notify: async (p: PushPayload) => { sent.push(p); } } as never };
    const w = new FleetWatcher(withFakeClock(deps), new Bus(), 2000);
    await w.tick();
    const reg = path.join(home, '.cc-sessions');
    for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'project-a', workdir: '/w/project-a', uuid: UUID, started: '1' })) {
      writeFileSync(path.join(reg, `${WORKER}.${k}`), v);
    }
    writeFileSync(path.join(reg, `${WORKER}.hookstate.json`), JSON.stringify({
      v: 1, state: 'done', sessionId: UUID, pid: PID, event: null, updatedAt: NOW - 61_000, ask: null, subagents: [],
    }));
    const live = path.join(home, '.claude', 'sessions');
    mkdirSync(live, { recursive: true });
    writeFileSync(path.join(live, `${PID}.json`), JSON.stringify({
      pid: PID, sessionId: UUID, cwd: '/w/project-a', name: null, nameSource: null,
      status: 'idle', statusUpdatedAt: NOW - MAIL_QUIET_MS - 1_000, version: '2.1.220',
    }));
    const opened = coord.openRun({ program: 'prog-a', title: 'prog-a', project: 'project-a', wave: 1, waveOf: 2, claimedBy: COORD });
    if (!('id' in opened)) throw new Error('openRun refused');
    coord.markDispatched(opened.id, WORKER, `${WORKER}-ws`, `ws/${WORKER}`, false, Date.now());
    expect(coord.advance(opened.id, 'dispatched', 'coordinator').ok).toBe(true);
    const brief = queueSystemMail(coord, { program: 'prog-a', wave: 1, waveOf: 2 }, { fromId: 'coordinator', toId: WORKER, runId: opened.id, kind: 'status', subject: 'wave-brief', body: 'the wave brief' });
    if (!brief.queued) throw new Error('brief not queued');
    const notices = () => operatorMail(coord).filter((m) => m.subject.startsWith('brief not taken'));
    const rowsOf = (detail: string): number => (coord.db.prepare('SELECT COUNT(*) AS n FROM run_events WHERE runId = ? AND detail = ?').get(opened.id, detail) as { n: number }).n;
    const pushes = () => sent.filter((p) => p.tag === `brief-not-taken-${opened.id}`);

    for (let t = 0; t < BRIEF_NOTICE_MS - 60_000; t += 60_000) { await w.sweepMail(); vi.setSystemTime(Date.now() + 60_000); }
    expect(rowsOf('brief-retry')).toBe(1);
    vi.setSystemTime(Date.now() + 60_000);
    // The brief pass has no catch of its own: the throw leaves `sweepMail`, and the tick's `void this.sweepMail().catch(...)` drops it.
    await expect(w.sweepMail()).rejects.toThrow('boom');
    expect(notices()).toEqual([]);
    expect(rowsOf('brief-not-taken')).toBe(0);
    expect(pushes()).toEqual([]);
    expect(evidenceRows(coord)).toEqual([]);

    vi.setSystemTime(Date.now() + BRIEF_RETRY_MS);
    await w.sweepMail();
    const told = notices();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ toId: COORD, runId: opened.id });
    expect(rowsOf('brief-not-taken')).toBe(1);
    expect(pushes()).toHaveLength(1);
    const row = eventsOf(coord, opened.id).find((e) => e.detail === 'brief-not-taken')!;
    expect(evidenceRows(coord)).toEqual([{ mailId: told[0]!.id, runId: opened.id, program: 'prog-a', eventId: row.id, notice: 'stall' }]);
    vi.setSystemTime(Date.now() + BRIEF_RETRY_MS);
    await w.sweepMail();
    expect(notices()).toHaveLength(1);
    expect(pushes()).toHaveLength(1);
    expect(evidenceRows(coord)).toHaveLength(1);
  }, 40_000);
});

// ---- the checks lane ------------------------------------------------------------------------------------------------------
describe('the checks lane: a claimant replaced between the read and the notice', () => {
  const COORD = 'demo-coordinator';
  const COORD_B = 'demo-coordinator-b';
  const HEAD = 'a'.repeat(40);
  const HEAD2 = 'b'.repeat(40);
  const T0 = Date.parse('2026-10-24T10:00:00Z');
  const SEC = 1_000;
  const at = (ms: number): void => { vi.setSystemTime(T0 + ms); };
  beforeEach(() => { vi.setSystemTime(T0); });

  const line = (id: string, word: 'pending' | 'green' | 'red', o: Record<string, unknown> = {}): Record<string, unknown> => ({
    id, bound: true, number: 42, state: 'OPEN', isDraft: false, base: 'main', head: HEAD,
    required: [{ name: 'ci', appId: null, state: word === 'green' ? 'success' : word === 'red' ? 'failure' : '', checkId: 101, runId: 7 }],
    requiredCut: false, rulesNamed: ['ci'], protectionNamed: [], pinnedNames: [], unmeasured: [], ...o,
  });

  function setup(rewrite: Rewriter) {
    const home = mkTmp('ccrc-run-notice-checks-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const hook = rewriteBeforeExpectingInsert(coord, rewrite);
    const answers = new Map<string, Record<string, unknown>>();
    const records: SessionRecord[] = [];
    const runner: Runner = async (_cmd, args) => {
      if (args[0] !== 'pr-landing') return { ran: true, code: 0, stdout: '', stderr: '' };
      const ids = args[args.indexOf('--sessions') + 1]!.split(',').map((p) => p.split(':')[0]!);
      return { ran: true, code: 0, stdout: ids.map((id) => JSON.stringify(answers.get(id) ?? line(id, 'pending'))).join('\n') + '\n', stderr: '' };
    };
    const deps ={ ...testDeps(home, runner), coord: hook.store, fleetState: { ccdVerbs: ['pr-landing-v1'] } as never };
    const w = new FleetWatcher(deps, new Bus(), 10_000);
    const sid = 'demo-ws-a';
    const opened = coord.openRun({ program: 'landing', title: 't', project: 'demo', wave: 1, waveOf: 999, claimedBy: COORD });
    if (!('id' in opened)) throw new Error('fixture openRun refused');
    coord.setSession(opened.id, sid);
    for (const s of ['dispatched', 'working', 'awaiting-review'] as const) expect(coord.advance(opened.id, s, 'test').ok, s).toBe(true);
    expect(coord.advance(opened.id, 'merging', 'coordinator', mergingAtDetail(HEAD, 42, 'live')).ok).toBe(true);
    records.push({ id: sid, project: 'demo', workspace: 'w-' + sid } as unknown as SessionRecord);
    const sweep = async (ms: number): Promise<void> => { at(ms); await w.sweepLandingChecks([], records); };
    const checksRows = (): string[] => coord.runEvents(opened.id).map((r) => r.detail).filter((d): d is string => d !== null && /^landing(-shadow)?:checks:/.test(d));
    return { coord, hook, answers, sid, runId: opened.id, e: coord.currentEpisode(opened.id)!.e, sweep, checksRows };
  }

  it('a checks end notice (moved) to a replaced claimant: nothing sent, nothing latched; the next pass tells the new claimant once, with one evidence row', async () => {
    const h = setup(reclaimTo(COORD_B));
    h.answers.set(h.sid, line(h.sid, 'green', { head: HEAD2 }));
    await h.sweep(30 * SEC);
    expect(h.hook.fired()).toBe(true);
    expect(operatorMail(h.coord)).toEqual([]);
    expect(h.checksRows()).toEqual([]);
    expect(evidenceRows(h.coord)).toEqual([]);

    // An ended episode is read again at the slow cadence (the existing suite's `left` case reads it at 400 s): the end is not latched.
    await h.sweep(400 * SEC);
    const mail = operatorMail(h.coord);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ toId: COORD_B, runId: h.runId, subject: `checks:#42:${h.e}.0:moved@aaaaaaa` });
    const row = eventsOf(h.coord, h.runId).find((r) => r.detail.includes(':moved'))!;
    expect(evidenceRows(h.coord)).toEqual([{ mailId: mail[0]!.id, runId: h.runId, program: 'landing', eventId: row.id, notice: 'landing' }]);
    await h.sweep(430 * SEC);
    await h.sweep(900 * SEC);
    expect(operatorMail(h.coord)).toHaveLength(1);
    expect(evidenceRows(h.coord)).toHaveLength(1);
  });

  it('a checks edge notice (green) to a replaced claimant: the fold\'s unmailed rows are written, the run is not marked gone and the reading is not latched; the next pass mails once', async () => {
    const h = setup(reclaimTo(COORD_B));
    h.answers.set(h.sid, line(h.sid, 'green'));
    await h.sweep(30 * SEC);
    expect(h.hook.fired()).toBe(true);
    expect(operatorMail(h.coord)).toEqual([]);
    expect(h.checksRows(), 'the unmailed open row of the fold stands, and no edge row').toEqual([`landing:checks:${h.e}:0:open`]);
    expect(evidenceRows(h.coord)).toEqual([]);

    await h.sweep(60 * SEC);
    const mail = operatorMail(h.coord);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ toId: COORD_B, runId: h.runId, subject: `checks:#42:${h.e}.0:green@aaaaaaa` });
    expect(h.checksRows()).toHaveLength(2);
    const edge = eventsOf(h.coord, h.runId).find((r) => r.detail.includes(':green@'))!;
    expect(evidenceRows(h.coord)).toEqual([{ mailId: mail[0]!.id, runId: h.runId, program: 'landing', eventId: edge.id, notice: 'landing' }]);
    await h.sweep(90 * SEC);
    await h.sweep(150 * SEC);
    expect(operatorMail(h.coord)).toHaveLength(1);
  });

  it('a thrown evidence insert on one pass leaves nothing; the next pass mails exactly once (the fault row\'s lane clause)', async () => {
    const home = mkTmp('ccrc-run-notice-checks-fault-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const answers = new Map<string, Record<string, unknown>>();
    const runner: Runner = async (_cmd, args) => {
      if (args[0] !== 'pr-landing') return { ran: true, code: 0, stdout: '', stderr: '' };
      const ids = args[args.indexOf('--sessions') + 1]!.split(',').map((p) => p.split(':')[0]!);
      return { ran: true, code: 0, stdout: ids.map((id) => JSON.stringify(answers.get(id) ?? line(id, 'pending'))).join('\n') + '\n', stderr: '' };
    };
    const port = wrapStore(coord, { insertRunNoticeMail: once(() => { throw new Error('boom'); }) });
    const w = new FleetWatcher({ ...testDeps(home, runner), coord: port, fleetState: { ccdVerbs: ['pr-landing-v1'] } as never }, new Bus(), 10_000);
    const sid = 'demo-ws-a';
    const opened = coord.openRun({ program: 'landing', title: 't', project: 'demo', wave: 1, waveOf: 999, claimedBy: COORD });
    if (!('id' in opened)) throw new Error('fixture openRun refused');
    coord.setSession(opened.id, sid);
    for (const s of ['dispatched', 'working', 'awaiting-review'] as const) expect(coord.advance(opened.id, s, 'test').ok, s).toBe(true);
    expect(coord.advance(opened.id, 'merging', 'coordinator', mergingAtDetail(HEAD, 42, 'live')).ok).toBe(true);
    const records = [{ id: sid, project: 'demo', workspace: 'w-' + sid } as unknown as SessionRecord];
    answers.set(sid, line(sid, 'green'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    at(30 * SEC);
    await w.sweepLandingChecks([], records);
    expect(warn.mock.calls.map((c) => String(c[0])).some((l) => l.includes(`landing checks run ${opened.id} failed (boom)`))).toBe(true);
    expect(operatorMail(coord)).toEqual([]);
    expect(evidenceRows(coord)).toEqual([]);
    at(60 * SEC);
    await w.sweepLandingChecks([], records);
    expect(operatorMail(coord)).toHaveLength(1);
    expect(evidenceRows(coord)).toHaveLength(1);
    at(90 * SEC);
    await w.sweepLandingChecks([], records);
    expect(operatorMail(coord)).toHaveLength(1);
  });
});

// ---- the next-to-land cue -------------------------------------------------------------------------------------------------
describe('the next-to-land cue: a claimant replaced inside the apply', () => {
  it('the apply answers no-send recipient-changed (never duplicate or episode-changed), writes nothing, and the next apply cues the new claimant once, with one evidence row', () => {
    const real = landingStore();
    const runId = landingMerging(real);
    const hook = rewriteBeforeExpectingInsert(real, reclaimTo('coordinator-b'), 1, 'unbound');
    expect(applyCue(hook.store)).toEqual({ kind: 'no-send', reason: 'recipient-changed', holdChanged: false });
    expect(hook.fired()).toBe(true);
    expect(cueMails(real)).toEqual([]);
    expect(cueObservations(real)).toEqual([]);
    expect(evidenceRows(real)).toEqual([]);
    expect(real.readLanding('project-a')).toMatchObject({ ok: true });

    expect(applyCue(real)).toMatchObject({ kind: 'queued' });
    const [mail] = cueMails(real);
    const [obs] = cueObservations(real);
    expect(mail).toMatchObject({ toId: 'coordinator-b', runId });
    expect(evidenceRows(real)).toEqual([{ mailId: mail!.id, runId, program: 'prog-a', eventId: obs!.id, notice: 'landing' }]);
    expect(applyCue(real)).toMatchObject({ kind: 'duplicate' });
  });
});

// ---- the sleep notice -----------------------------------------------------------------------------------------------------
describe('the sleep notice: the waiting worker\'s coordinator, told once per sleep', () => {
  const NOW = 1_800_000_000_000;
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const WORKER = 'project-a-quiet-basin';
  const COORDINATOR = 'lane-a-project-a';

  const runAt = (s: CoordStore): number => {
    const r = s.openRun({ program: 'programme-a', title: 'programme-a title', programmeTitle: 'programme-a title', project: 'project-a', wave: 1, waveOf: 3, claimedBy: COORDINATOR });
    if (!('id' in r)) throw new Error('openRun refused');
    s.bindSession(r.id, WORKER);
    s.db.prepare("UPDATE runs SET state = 'working' WHERE id = ?").run(r.id);
    return r.id;
  };
  const sleepFleetRow = (runId: number): FleetSession => ({
    id: WORKER, child: { kind: 'child', runId }, archivedAt: null, held: null, stoppedBy: null, unmeasured: [],
    statusUnmeasured: false, dialogPending: false, background: null, subagents: null, stranded: null, swapBlocked: null,
    substrate: null, bucket: 'idle',
  }) as unknown as FleetSession;
  const rec = (id: string): SessionRecord => ({ id, uuid: `uuid-${id}` }) as unknown as SessionRecord;

  /** The deps of the run-done pass over `port`: its notice path is the real `queueStallNotice` over the wrapped store. */
  const deps = (port: CoordStore, notices: { n: number }): StopDoneSweepDeps => ({
    coord: port,
    runCcd: async () => ({ ran: true, ok: true, stdout: '', stderr: '', killed: false, signal: null }),
    fleetState: { ccdVerbs: ['hibernate', ACTOR_FLAGS_CAP, HIBERNATE_HOLD_OK_CAP] } as unknown as FleetState,
    viewers: { isOpen: () => false },
    notifyLog: {
      epoch: 'e', record: (e: object) => ({ ...e, seq: 1, at: NOW }), flush: async () => undefined,
    } as unknown as StopDoneSweepDeps['notifyLog'],
    liveWord: async () => ({ ok: true, word: 'idle', since: null }),
    turnVerdict: async () => 'idle',
    mark: async () => ({ ok: true as const, state: 'done', bg: 0, crons: 0, turnAt: NOW - 7 * HOUR - MIN, stopAt: NOW - 7 * HOUR, restartAt: null }),
    rowAtAct: async (r) => ({ ok: true, row: { ...sleepFleetRow(0), id: r.id } as unknown as StopDoneRow }),
    serial: async (fn) => fn(),
    queueRun: async (_id, fn) => fn(),
    listing: async () => [],
    stallNotice: (run, n) => { notices.n += 1; return queueStallNotice(port, run, n); },
    startedAt: NOW - VIEWER_OPEN_TTL_MS - MIN,
    now: () => NOW,
  });
  const mem = (): StopDoneMemory => ({ retryAt: new Map() });
  const mailedTo = (s: CoordStore, id: string) => operatorMail(s).filter((m) => m.toId === id && m.subject.startsWith('worker-asleep'));

  it('a thrown evidence insert is logged and the notice is not resent in the pass; the next pass (the worker sleeps again) sends it once with one evidence row', async () => {
    const real = newCoord();
    const id = runAt(real);
    real.setLaneArm(WORKING_IDLE_SLEEP_LANE, 'live', NOW - HOUR);
    const port = wrapStore(real, { insertRunNoticeMail: once(() => { throw new Error('boom'); }) });
    const notices = { n: 0 };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await stopDonePass(deps(port, notices), mem(), [sleepFleetRow(id)], [rec(WORKER)], []);
    expect(notices.n).toBe(1);
    expect(warn.mock.calls.map((c) => String(c[0])).some((l) => l.includes(`telling run ${id}'s coordinator that ${WORKER} sleeps failed (boom)`))).toBe(true);
    expect(mailedTo(real, COORDINATOR)).toEqual([]);
    expect(evidenceRows(real)).toEqual([]);

    await stopDonePass(deps(port, notices), mem(), [sleepFleetRow(id)], [rec(WORKER)], []);
    const mail = mailedTo(real, COORDINATOR);
    expect(mail).toHaveLength(1);
    const row = eventsOf(real, id).find((e) => e.detail.startsWith('worker-asleep'))!;
    expect(evidenceRows(real)).toEqual([{ mailId: mail[0]!.id, runId: id, program: 'programme-a', eventId: row.id, notice: 'stall' }]);
    await stopDonePass(deps(port, notices), mem(), [sleepFleetRow(id)], [rec(WORKER)], []);
    expect(mailedTo(real, COORDINATOR)).toHaveLength(1);
  });

  it('a coordinator replaced after the read: the notice is refused and not resent in the pass; the next sleep notice goes to the new coordinator once', async () => {
    const real = newCoord();
    const id = runAt(real);
    real.setLaneArm(WORKING_IDLE_SLEEP_LANE, 'live', NOW - HOUR);
    const hook = rewriteBeforeExpectingInsert(real, reclaimTo('lane-b-project-a'));
    const notices = { n: 0 };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await stopDonePass(deps(hook.store, notices), mem(), [sleepFleetRow(id)], [rec(WORKER)], []);
    expect(hook.fired()).toBe(true);
    expect(notices.n).toBe(1);
    expect(operatorMail(real)).toEqual([]);
    expect(evidenceRows(real)).toEqual([]);
    await stopDonePass(deps(hook.store, notices), mem(), [sleepFleetRow(id)], [rec(WORKER)], []);
    expect(mailedTo(real, 'lane-b-project-a')).toHaveLength(1);
    expect(mailedTo(real, COORDINATOR)).toEqual([]);
    expect(evidenceRows(real)).toHaveLength(1);
  });

  const newCoord = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-run-notice-sleep-'), '.ccrc', 'coord.db')));
});
