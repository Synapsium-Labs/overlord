// Run notice fault characterisations through isolated stores and the production end-request route.
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { Bus } from '../src/bus.js';
import { buildServer } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { NotifyLog } from '../src/notifylog.js';
import { HIBERNATE_DISABLED_MARKER } from '../src/coord/hibernate.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { routeReviewReleases, type ReviewReleaseSighting } from '../src/coord/reviewRelease.js';
import { routeRefusals, type RefusedClose } from '../src/coord/runCloseRefusals.js';
import { closeRun } from '../src/coord/close.js';
import { dispatchRun } from '../src/coord/dispatch.js';
import { abandonDeadDispatches } from '../src/coord/abandonDeadDispatch.js';
import { configDirFor } from '../src/config.js';
import { clearSender } from '../src/inject/send.js';
import { Tmux, type Runner } from '../src/exec.js';
import type { ChildReclaimSweepVerdict } from '../src/childReclaimSweep.js';
import { childReclaimStaleTold } from '../src/coord/childReclaimStale.js';
import { CHILD_RECLAIM_FEED_QUIET_NONE, reclaimChild, type ChildReclaimRequest } from '../src/coord/childReclaim.js';
import { RECLAIM_STALE_CAP } from '../src/ccdargv.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { seedRoster, testDeps } from './helpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { COORD, WORKER, CONTROL_HEAD_SHA, LANDING_HC, LP, countsOf, landingMerging, landingStore, mergingRun, newStore, workingRun } from './runNoticeFixture.js';

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; vi.restoreAllMocks(); removeTmpFixtures(); });
const NOW = 1_790_000_000_000;
type Fault = 'mail' | 'read' | 'before' | 'after';
const modes: Fault[] = ['read', 'before', 'after'];
function inject(s: CoordStore, fault: Fault): void {
  if (fault === 'mail') vi.spyOn(s, 'insertMail').mockImplementation(() => { throw new Error('injected mail failure'); });
  else if (fault === 'read') vi.spyOn(s, 'runNoticeAnchor').mockImplementation(() => { throw new Error('injected anchor failure'); });
  else s.db.exec(`CREATE TRIGGER test_notice_fault ${fault === 'before' ? 'BEFORE' : 'AFTER'} INSERT ON admission_wake_mail BEGIN SELECT RAISE(ABORT, 'injected evidence failure'); END`);
}
function clear(s: CoordStore, fault: Fault): void {
  if (fault === 'before' || fault === 'after') s.db.exec('DROP TRIGGER test_notice_fault');
  else vi.restoreAllMocks();
}
const itemCount = (s: CoordStore): number => (s.db.prepare('SELECT count(*) AS n FROM operator_items').get() as { n: number }).n;
function expectNothing(s: CoordStore, before: ReturnType<typeof countsOf>): void {
  expect(countsOf(s)).toEqual(before);
  expect(itemCount(s)).toBe(0);
}

async function routeRig(): Promise<{ s: CoordStore; run: number; ask: () => Promise<{ statusCode: number; body: string }> }> {
  const home = mkTmp('ccrc-notice-fault-route-');
  for (const id of [COORD, WORKER]) seedRow(home, id, { project: 'project-a' });
  const s = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const deps = { ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord: s, push: { notify: async () => {} } as never };
  const bus = new Bus();
  const watcher = quietAtTestEnd(new FleetWatcher(deps, bus, 10_000));
  app = await buildServer(deps, bus, watcher);
  const run = workingRun(s);
  return { s, run, ask: () => app!.inject({ method: 'POST', url: `/api/runs/${run}/end-request`,
    headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN }, payload: { byId: WORKER, byUuid: `u-${WORKER}`, why: 'Cannot finish.' } }) };
}

describe('end request raise route faults', () => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: error response, item and mail rolled back`, async () => {
      const r = await routeRig();
      const before = countsOf(r.s);
      inject(r.s, fault);
      const response = await r.ask();
      expect(response.statusCode).toBe(500);
      expectNothing(r.s, before);
    });
  }
});

function reviewRig() {
  const s = newStore('ccrc-notice-fault-review-');
  const work = workingRun(s);
  const opened = s.openRun({ program: 'prog-a', title: 'review', project: 'project-a', wave: 1, waveOf: null,
    claimedBy: COORD, kind: 'review', reviews: work });
  if (!('id' in opened)) throw new Error('fixture review open refused');
  const review = opened.id;
  s.markDispatched(review, 'reviewer-a', 'reviewer-a', 'ws/reviewer-a', false);
  for (const to of ['dispatched', 'working', 'done'] as const) expect(s.advance(review, to, 'test').ok).toBe(true);
  const sighting: ReviewReleaseSighting = { sessionId: 'reviewer-a', reviewRunId: review, reviewedRunId: work };
  const verdict: ChildReclaimSweepVerdict = { eligible: false, why: 'review-report-stale', runId: review };
  const run = () => routeReviewReleases({ coord: s }, [sighting], new Map([['reviewer-a', verdict]]), NOW);
  return { s, run };
}
function closeRig() {
  const s = newStore('ccrc-notice-fault-close-');
  const id = workingRun(s);
  const run = () => {
    const row = s.runCloseRuns().find((r) => r.id === id)!;
    const refusal: RefusedClose = { run: row, row: 'never-started', reason: 'child-marker-unreadable', claimant: COORD, lives: true, held: true };
    return routeRefusals({ coord: s, abandonRefusal: () => null }, [refusal], NOW);
  };
  return { s, run };
}

function seedSession(home: string, id: string): void {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = { wrapper: 'claude-a', project: 'project-a', workdir: `/w/${id}`, uuid: `u-${id}`,
    started: '1', workspace: id, branch: `ws/${id}`, base: 'origin/main' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
}
function dispatchRig() {
  const home = mkTmp('ccrc-notice-fault-dispatch-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const s = newStore('ccrc-notice-fault-dispatch-store-');
  const runner: Runner = async (_cmd, args) => {
    if (args[0] === 'ws-add') seedSession(home, 'project-a-fresh');
    if (args[0] === 'ensure') return { ran: true, code: 0, stdout: `alive: ${args[1] ?? ''}\n`, stderr: '' };
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, runner);
  const deps = { ...base, coord: s, fleetState: { connected: true, downSince: null,
    ccdVerbs: ['ws-add', 'ensure', 'ws-hold', 'actor-flags-v1', 'route-argv-v1', 'route-default-v1', 'route-v1'], rosterFp: null, build: null },
    configDir: (w: string) => configDirFor(base.cfg, w), turnVerdict: async () => 'idle' as const,
    sendClear: (async () => ({ ok: true as const })) as unknown as ReturnType<typeof clearSender> };
  const opened = s.openRun({ program: 'prog-a', title: 't', project: 'project-a', wave: 1, waveOf: 3, claimedBy: COORD });
  if (!('id' in opened)) throw new Error('fixture dispatch open refused');
  return { s, id: opened.id, run: () => dispatchRun(deps, opened.id, 'go', undefined) };
}

describe('dispatch brief faults', () => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: throws after dispatch commit`, async () => {
      const r = dispatchRig();
      inject(r.s, fault);
      await expect(r.run()).rejects.toThrow('injected');
      expect(r.s.run(r.id)).toMatchObject({ ok: true, run: { state: 'dispatched', sessionId: 'project-a-fresh' } });
      expect(countsOf(r.s)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
      expect(itemCount(r.s)).toBe(0);
    });
  }
});

function abandonRig() {
  const home = mkTmp('ccrc-notice-fault-abandon-');
  seedRoster(home);
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const runner: Runner = async (cmd, args) => {
    if (path.basename(cmd) === 'tmux') {
      const id = (args[2] ?? '').replace(/^=cc-/, '').replace(/:$/, '');
      return id === COORD ? { ran: true, code: 0, stdout: '', stderr: '' } : { ran: true, code: 1, stdout: '', stderr: `can't find session: cc-${id}` };
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, runner);
  for (const [f, v] of Object.entries({ uuid: `u-${COORD}`, wrapper: 'claude', project: 'project-a', workdir: `/w/${COORD}`,
    started: '1', supervised: String(Math.floor(NOW / 1000)) })) writeFileSync(path.join(reg, `${COORD}.${f}`), v);
  const s = newStore('ccrc-notice-fault-abandon-store-');
  const opened = s.openRun({ program: 'prog-a', title: 't', project: 'project-a', wave: 1, waveOf: 1, claimedBy: COORD });
  if (!('id' in opened)) throw new Error('fixture abandon open refused');
  s.markDispatchStarted(opened.id, NOW - base.cfg.dispatchAbandonMs - 1000);
  const run = () => abandonDeadDispatches({ coord: s, io: base.io, cfg: base.cfg, tmux: new Tmux(runner), runCcd: base.runCcd, now: () => NOW,
    serial: (cc, fn) => fn((runId, claimedBy, stillStuck, extra) =>
      closeRun({ coord: cc, io: base.io, cfg: base.cfg, runCcd: base.runCcd }, runId, { intent: 'abandon' }, 'sweep', { claimedBy, stillStuck, ...extra })) });
  return { s, id: opened.id, run };
}

describe('abandon notice faults', () => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: failure is caught, abandonment stands, no second send`, async () => {
      const r = abandonRig();
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
      inject(r.s, fault);
      const first = await r.run();
      expect(first.abandoned).toHaveLength(1);
      expect(r.s.run(r.id)).toMatchObject({ ok: true, run: { state: 'failed' } });
      expect(countsOf(r.s)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
      expect(warning.mock.calls.length).toBeGreaterThan(0);
      clear(r.s, fault);
      expect((await r.run()).abandoned).toEqual([]);
      expect(countsOf(r.s)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
    });
  }
});

function landingSweepRig(word: 'merged' | 'dequeued') {
  const home = mkTmp('ccrc-notice-fault-sweep-');
  const id = 'demo-quiet-basin';
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = { uuid: `u-${id}`, wrapper: 'claude', workdir: `/w/${id}`, project: 'demo',
    workspace: 'quiet-basin', branch: `ws/${id}`, base: 'origin/main' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
  writeFileSync(path.join(reg, HIBERNATE_DISABLED_MARKER), '');
  const s = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const run = mergingRun(s).runId;
  s.setSession(run, id);
  const line = JSON.stringify({ id, project: 'demo', repo: 'o/r', branch: `ws/${id}`, base: 'origin/main', baseShort: 'main',
    tip: 'f'.repeat(40), ahead: 1, dirty: 0, commits: [], template: null,
    rows: [{ number: 42, state: word === 'merged' ? 'MERGED' : 'OPEN', headRefName: `ws/${id}`, headRefOid: 'deadbee',
      baseRefName: 'main', isCrossRepository: false, mergedAt: word === 'merged' ? '2026-09-23T12:30:00Z' : null,
      mergeCommit: word === 'merged' ? { oid: '7a68ca0' } : null, url: 'u', title: 't', isDraft: false, statusCheckRollup: null, ours: true }],
    phase: word === 'merged' ? 'merged' : 'open', number: 42, checkedAt: 1785300000000, reason: null,
    ...(word === 'dequeued' ? { queue: 'dequeued', queueAt: '2026-09-23T11:30:00Z' } : {}) });
  const runner: Runner = async (_cmd, args) => ({ ran: true, code: 0,
    stdout: args[0] === 'pr-state' ? line : args[0] === 'list-panes' ? '4242\n' : '', stderr: '' });
  const watcher = quietAtTestEnd(new FleetWatcher({ ...testDeps(home, runner), coord: s, notifyLog: new NotifyLog(path.join(home, 'notify.json')),
    push: { notify: async () => {} } as never, viewers: { isVisible: () => false } as never }, new Bus(), 10_000));
  const sweep = async () => { watcher.kick('pr'); await watcher.tick(); await vi.waitFor(() => expect(watcher.inFlight('pr')).toBeNull()); };
  return { s, sweep, stop: () => watcher.stop() };
}

describe.each(['merged', 'dequeued'] as const)('landing sweep %s fault', (word) => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: next pass sends once`, async () => {
      const r = landingSweepRig(word);
      inject(r.s, fault);
      await r.sweep();
      expect(countsOf(r.s)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
      clear(r.s, fault);
      await r.sweep();
      expect(countsOf(r.s)).toMatchObject({ mails: 1, deliveries: 1 });
      await r.sweep();
      expect(countsOf(r.s).mails).toBe(1);
      r.stop();
    });
  }
});

function landingDoorRig() {
  const s = landingStore();
  landingMerging(s, 'coord-a');
  const first = s.readLanding(LP);
  if (!first.ok) throw new Error('fixture landing read refused');
  const entry = first.facts.entries.find((e) => e.pr === 7)!;
  const second = s.openRun({ program: 'prog-b', title: 't', project: LP, wave: 1, waveOf: 2, claimedBy: 'coord-b' });
  if (!('id' in second)) throw new Error('fixture dependent open refused');
  s.setSession(second.id, 'lane-b-project-a-ws2');
  for (const to of ['dispatched', 'working', 'awaiting-review'] as const) expect(s.advance(second.id, to, 'test').ok).toBe(true);
  expect(s.advanceLanding({ runId: second.id, to: 'merging', causedBy: 'coordinator',
    landing: { kind: 'pin', head: CONTROL_HEAD_SHA, pr: 8, mode: 'off', handoffCommit: LANDING_HC } }).ok).toBe(true);
  expect(s.writeLandingAuthority({ kind: 'order', project: LP, pr: 8, setBy: 'lane-b', afterIds: [entry.id] }, 5000).ok).toBe(true);
  const command = { kind: 'withdraw' as const, project: LP, pr: 7, pinnedAt: entry.pinnedAt, setBy: 'operator' as const, actor: 'flag-off' };
  return { s, run: () => s.writeLandingAuthority(command, 9000) };
}
function injectDoor(s: CoordStore, fault: Fault, nth: number): void {
  if (nth === 1) return inject(s, fault);
  if (fault === 'mail') {
    const original = s.insertMail.bind(s); let calls = 0;
    vi.spyOn(s, 'insertMail').mockImplementation((m) => { if (++calls === 2) throw new Error('injected mail failure'); return original(m); });
  } else if (fault === 'read') {
    const original = s.runNoticeAnchor.bind(s); let calls = 0;
    vi.spyOn(s, 'runNoticeAnchor').mockImplementation((id) => { if (++calls === 2) throw new Error('injected anchor failure'); return original(id); });
  } else {
    s.db.exec(`CREATE TRIGGER test_notice_fault ${fault === 'before' ? 'BEFORE' : 'AFTER'} INSERT ON admission_wake_mail WHEN NEW.notice = 'landing-held' BEGIN SELECT RAISE(ABORT, 'injected evidence failure'); END`);
  }
}

describe.each([['withdrawn', 1], ['held', 2]] as const)('landing door %s faults', (_word, nth) => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: fences after append and replay sends nothing`, () => {
      const r = landingDoorRig();
      const before = countsOf(r.s);
      injectDoor(r.s, fault, nth);
      expect(r.run()).toMatchObject({ ok: false });
      expectNothing(r.s, before);
      expect(r.run()).toMatchObject({ ok: false, error: 'landing-fenced' });
      clear(r.s, fault);
      expect(r.s.replayLandingJournal()).toMatchObject({ ok: true });
      expectNothing(r.s, before);
    });
  }
});

function closeClaimRig(kind: 'work' | 'review') {
  const home = mkTmp('ccrc-notice-fault-claim-');
  const projects = mkTmp('ccrc-notice-fault-git-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = { wrapper: 'claude', project: 'project-a', workdir: `/w/${WORKER}`,
    uuid: `u-${WORKER}`, started: '1', workspace: WORKER, branch: `ws/${WORKER}`, base: 'origin/main' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${WORKER}.${k}`), v);
  const refs = path.join(projects, 'project-a', '.git', 'refs', 'heads', 'ws');
  mkdirSync(refs, { recursive: true });
  writeFileSync(path.join(refs, WORKER), `${'b'.repeat(40)}\n`);
  const s = newStore('ccrc-notice-fault-claim-store-');
  const work = workingRun(s);
  let id = work;
  if (kind === 'review') {
    const opened = s.openRun({ program: 'prog-a', title: 'review', project: 'project-a', wave: 1, waveOf: null,
      claimedBy: COORD, kind: 'review', reviews: work });
    if (!('id' in opened)) throw new Error('fixture review open refused');
    id = opened.id;
    s.markDispatched(id, 'reviewer-a', 'reviewer-a', 'ws/reviewer-a', false);
    for (const to of ['dispatched', 'working'] as const) expect(s.advance(id, to, 'test').ok).toBe(true);
  }
  const base = testDeps(home, async () => ({ ran: true, code: 0, stdout: '', stderr: '' }));
  const deps = { coord: s, io: base.io, cfg: { ...base.cfg, projectsRoot: projects }, runCcd: base.runCcd };
  const tip = 'a'.repeat(40);
  const body = kind === 'work' ? { fingerprint: { branchTip: tip, prNumber: 7, prPhase: 'open', handoffCommit: tip }, final: true }
    : { fingerprint: { reviewedTip: tip, report: '/abs/report.md' } };
  return { s, id, run: () => closeRun(deps, id, body, 'coordinator') };
}

describe.each(['work', 'review'] as const)('%s close refusal faults', (kind) => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: throws after recording the refusal`, async () => {
      const r = closeClaimRig(kind);
      const before = countsOf(r.s);
      inject(r.s, fault);
      await expect(r.run()).rejects.toThrow('injected');
      expectNothing(r.s, before);
      expect(r.s.db.prepare('SELECT count(*) AS n FROM mail_rejections WHERE runId = ?').get(r.id)).toEqual({ n: 1 });
      expect(r.s.run(r.id)).toMatchObject({ ok: true, run: { state: 'working' } });
    });
  }
});

describe('stale child notice faults', () => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: catches and logs, with no mail transaction writes`, async () => {
      const s = newStore('ccrc-notice-fault-stale-');
      const id = workingRun(s);
      expect(s.advance(id, 'failed', 'test').ok).toBe(true);
      const before = countsOf(s);
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
      inject(s, fault);
      const request = { sessionId: WORKER, runId: id, stale: { word: 'terminal', holdDigest: null, holdText: null } } as unknown as ChildReclaimRequest;
      const deps = { coord: s, runCcd: async () => ({ ran: true, ok: true, code: 0, stdout: '', stderr: '' }) } as never;
      await expect(childReclaimStaleTold(deps, request)).resolves.toBeUndefined();
      expectNothing(s, before);
      expect(warning.mock.calls.map((c) => String(c[0])).some((line) => line.includes('reclaim stands'))).toBe(true);
      expect(s.run(id)).toMatchObject({ ok: true, run: { state: 'failed' } });
      // No second send: the told step holds no memory, so the no-resend is the executor's. Once the reclaim finished the
      // child's registry row is gone, and `reclaimChild` meets the same child as `gone`, which never reaches the told step.
      clear(s, fault);
      const home = mkTmp('ccrc-notice-fault-stale-gone-');
      mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
      const calls: string[][] = [];
      const base = testDeps(home, async (_cmd, args) => { calls.push(args); return { ran: true, code: 0, stdout: '', stderr: '' }; });
      const again = await reclaimChild({ coord: s, io: base.io, cfg: base.cfg, runCcd: base.runCcd, viewers: { isVisible: () => false },
        notifyLog: new NotifyLog(path.join(home, 'notify.json')),
        fleetState: { connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: ['ws-audit', 'ws-reclaim', 'reclaim-v1', 'actor-flags-v1', 'ws-attic'] } },
      { ...request, trigger: 'close', deferExpired: false, deferredSinceMs: null, feedQuiet: CHILD_RECLAIM_FEED_QUIET_NONE, licenceGeneration: { kind: 'none' } });
      expect(again).toEqual({ kind: 'gone', sessionId: WORKER });
      expect(calls).toEqual([]);
      expectNothing(s, before);
    });
  }
});

describe('stale child notice: the act answering gone', () => {
  it('a reclaim whose act answers no-such-session is gone, and tells nobody (F4c)', async () => {
    const home = mkTmp('ccrc-notice-fault-stale-act-gone-');
    const s = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const id = workingRun(s);
    expect(s.advance(id, 'failed', 'test').ok).toBe(true);
    seedSession(home, WORKER);
    writeFileSync(path.join(home, '.cc-sessions', `${WORKER}.child`), String(id));
    const before = countsOf(s);
    const calls: string[][] = [];
    const run: Runner = async (_cmd, args) => {
      calls.push(args);
      if (args[0] === 'ws-audit') return { ran: true, code: 0, stdout: JSON.stringify({ id: WORKER, mode: 'reclaim', childOf: id, verdict: 'reclaimable', token: 'a'.repeat(64), detail: '' }), stderr: '' };
      if (args[0] === 'ws-reclaim') return { ran: true, code: 0, stdout: JSON.stringify({ refused: 'no-such-session', detail: 'raced with a purge', paths: [] }), stderr: '' };
      return { ran: true, code: 1, stdout: '', stderr: `unscripted ${args[0]}` };
    };
    const base = testDeps(home, run);
    const out = await reclaimChild({ coord: s, io: base.io, cfg: base.cfg, runCcd: base.runCcd, viewers: { isVisible: () => false },
      notifyLog: new NotifyLog(path.join(home, 'notify.json')),
      fleetState: { connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: ['ws-audit', 'ws-reclaim', 'ws-attic', 'reclaim-v1', 'actor-flags-v1', RECLAIM_STALE_CAP] } },
    { sessionId: WORKER, runId: id, trigger: 'sweep', deferExpired: false, deferredSinceMs: null, feedQuiet: CHILD_RECLAIM_FEED_QUIET_NONE,
      licenceGeneration: { kind: 'absent' }, stale: { word: 'review', holdDigest: null, holdText: null } });
    expect(out).toEqual({ kind: 'gone', sessionId: WORKER });
    expect(calls.map((c) => c[0])).toContain('ws-reclaim');
    expectNothing(s, before);
  });
});

describe.each([['review kept', reviewRig], ['close refused', closeRig]] as const)('%s lane faults', (_name, rig) => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: rollback, warn, then next pass sends once`, () => {
      const r = rig();
      const before = countsOf(r.s);
      const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
      inject(r.s, fault);
      expect(r.run().raised).toEqual([]);
      expectNothing(r.s, before);
      expect(warning.mock.calls.map((c) => String(c[0])).some((s) => s.includes('next pass'))).toBe(true);
      clear(r.s, fault);
      expect(r.run().raised).toHaveLength(1);
      expect(itemCount(r.s)).toBe(1);
      expect(countsOf(r.s).mails).toBe(before.mails + 1);
      expect(r.run().raised).toEqual([]);
      expect(countsOf(r.s).mails).toBe(before.mails + 1);
    });
  }
});

// ---- the advance refusal and the two end request answers, through their routes (PR B, Task 9) -------------------------------
// Each fault is characterised first on main with the mail insert made to throw (`mail`, the baseline): the route answers an
// error and nothing from the mail's own transaction is kept. The three anchor faults (the read, the evidence insert refused
// before and after its write) must end the same way. The advance's rejection row is written ahead of its mail's transaction
// and stands, as it does today (F-12); the item moves of a withdraw and a decline roll back with their mail.
const OTHER_TIP = 'b'.repeat(40);
const CLAIM = { branchTip: 'a'.repeat(40), prNumber: 7, prPhase: 'open', handoffCommit: 'a'.repeat(40) };
const HEADERS = { 'x-ccrc-mail-token': ID_GATE_TOKEN };
const as = (who: string): { byId: string; byUuid: string } => ({ byId: who, byUuid: `u-${who}` });
const itemState = (s: CoordStore, id: number): string => s.itemById(id)!.state;

/** A working run of `WORKER` for `COORD`, its branch somewhere other than the claim (so an advance is refused `stale-tip`), over
 *  the production routes. */
async function answerRig() {
  const home = mkTmp('ccrc-notice-fault-answers-');
  for (const id of [COORD, WORKER]) seedRow(home, id, { project: 'project-a' });
  const projects = mkTmp('ccrc-notice-fault-answers-git-');
  const refs = path.join(projects, 'project-a', '.git', 'refs', 'heads', 'ws');
  mkdirSync(refs, { recursive: true });
  writeFileSync(path.join(refs, WORKER), `${OTHER_TIP}\n`);
  const s = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home, recorder().run);
  const deps = { ...base, cfg: { ...base.cfg, projectsRoot: projects }, mailToken: ID_GATE_TOKEN, coord: s, push: { notify: async () => {} } as never };
  const bus = new Bus();
  const watcher = quietAtTestEnd(new FleetWatcher(deps, bus, 10_000));
  app = await buildServer(deps, bus, watcher);
  const run = workingRun(s);
  const post = (url: string, payload?: Record<string, unknown>) => app!.inject({ method: 'POST', url, headers: HEADERS, ...(payload === undefined ? {} : { payload }) });
  const raise = async (by: string): Promise<number> => {
    const res = await post(`/api/runs/${run}/end-request`, { ...as(by), why: 'Cannot finish.' });
    expect(res.statusCode, res.body).toBe(200);
    return (res.json() as { id: number }).id;
  };
  return { s, run, raise,
    advance: () => post(`/api/runs/${run}/advance`, { to: 'awaiting-review', fingerprint: CLAIM }),
    withdraw: (id: number) => post(`/api/items/${id}/withdraw`, as(COORD)),
    decline: (id: number) => app!.inject({ method: 'POST', url: `/api/items/${id}/decline` }) };
}

describe('advance refusal route faults', () => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: error response, no mail kept, the rejection row stands`, async () => {
      const r = await answerRig();
      const before = countsOf(r.s);
      inject(r.s, fault);
      const response = await r.advance();
      expect(response.statusCode).toBe(500);
      expect(countsOf(r.s)).toEqual(before);
      expect(r.s.db.prepare('SELECT count(*) AS n FROM mail_rejections WHERE runId = ?').get(r.run)).toEqual({ n: 1 });
      expect(r.s.run(r.run)).toMatchObject({ ok: true, run: { state: 'working' } });
    });
  }
});

describe.each([['withdraw', WORKER, (r: Awaited<ReturnType<typeof answerRig>>, id: number) => r.withdraw(id)],
  ['decline', COORD, (r: Awaited<ReturnType<typeof answerRig>>, id: number) => r.decline(id)]] as const)('end request %s route faults', (_name, asker, answer) => {
  for (const fault of ['mail', ...modes] as Fault[]) {
    it(`${fault === 'mail' ? 'baseline' : 'anchor fault'} ${fault}: error response, the item and its mail roll back together`, async () => {
      const r = await answerRig();
      const id = await r.raise(asker);
      const before = countsOf(r.s);
      const state = itemState(r.s, id);
      inject(r.s, fault);
      const response = await answer(r, id);
      expect(response.statusCode).toBe(500);
      expect(countsOf(r.s)).toEqual(before);
      expect(itemState(r.s, id)).toBe(state);
    });
  }
});
