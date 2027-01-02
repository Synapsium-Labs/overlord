// The provider-failure ladder's beat, through the real watcher (plan docs/superpowers/plans/2026-11-25-provider-retry.md): the
// stall pass reads each live session's marker, the ladder queues one run-less mail to the session itself, the mail lane types its
// line, and an outage raises one sessionless notice. The rules are pinned pure in `provider-retry.test.ts` and
// `provider-outage.test.ts`; here is what only the lane can get wrong: which sessions it reaches, what it writes, what it reads.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import type { Runner } from '../src/exec.js';
import type { Deps } from '../src/server.js';
import { FleetWatcher, STALL_SWEEP_MS, type StallTick } from '../src/watch.js';
import type { SessionRecord } from '../src/registry.js';
import type { PushPayload } from '../src/push.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { STALL_QUIET_MS } from '../src/coord/stall.js';
import { ProviderRetryLane } from '../src/providerRetryLane.js';
import type { AdaptiveSample } from '../src/coord/adaptiveCap.js';
import { NotifyLog } from '../src/notifylog.js';
import { PROVIDER_RETRY_BODY, isProviderRetryMail, providerRetrySubject, renderProviderRetryLine } from '../../shared/provider-retry.js';
import { reviveFleetSession, type FleetSession } from '../../shared/api.js';
import { assembleFleet } from '../src/fleet.js';
import { liveStateReaderOver } from '../src/livestate.js';
import { testDeps, withFakeClock } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { drawnBox } from './drawnBox.js';

const MIN = 60_000;
const H = 60 * MIN;
const FAIL_AT = Date.parse('2026-11-25T10:00:00Z');
const PID = 4242;
const UUID = 'a'.repeat(36);
const [A, B, C, COORD] = ['lane-a-project-a', 'lane-b-project-b', 'lane-c-project-c', 'lane-d-project-a'] as const;
const at = (ms: number): void => { vi.setSystemTime(ms); };

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); at(FAIL_AT - 2 * H); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const fleetRow = (id: string, over: Partial<FleetSession> = {}): FleetSession => ({
  hibernatedAt: null, id, wrapper: 'claude', home: '/home/u', project: 'demo', workdir: '/w/demo', workspace: `${id}-ws`, name: null, title: null,
  status: 'idle', statusUpdatedAt: FAIL_AT, limits: null, dialogPending: false, version: null, model: null, effort: null, ultracode: false,
  branch: null, ctxPct: null, paneCols: null, tasks: null, pr: null, archivedAt: null, archivedBytes: null, hookState: null, askSummary: null,
  subagents: null, background: null, lastEnd: null, graphQueries: null, graphGateDenials: null, held: null, bucket: 'idle', bucketSince: null,
  unmeasured: [], statusUnmeasured: false, lifecycle: 'running', stoppedBy: null, swapBlocked: null, stranded: null, limitWait: null,
  substrate: null, started: true, spawnState: null, ask: null, usage: null, boardProject: null, route: null, child: { kind: 'none' },
  role: 'coordinator', releasedFrom: null, withCoordinator: null, ...over,
}) as FleetSession;
const regRow = (id: string, over: Partial<SessionRecord> = {}): SessionRecord => ({
  hibernatedAt: null, namedByOperator: false, title: null, id, wrapper: 'claude', project: 'demo', projectEvidence: 'measured', workdir: '/w/demo',
  uuid: UUID, started: true, home: null, pool: null, lastswap: null, workspace: `${id}-ws`, branch: null, branchEvidence: 'absent', base: null,
  prPhase: null, prNumber: null, prCheckedAt: null, archivedAt: null, archivedBytes: null, held: null, substrate: null, stopped: null,
  supervisedAt: null, swapBlocked: null, stranded: null, spawn: null, lastEnd: null, lifecycleUnmeasured: [], unmeasured: [], route: null,
  child: { kind: 'none' }, ...over,
}) as unknown as SessionRecord;

interface Rig { home: string; coord: CoordStore; w: FleetWatcher; sent: PushPayload[]; calls: string[][]; pane: { text: string } }
async function rig(home = mkTmp('ccrc-provider-retry-'), prior?: CoordStore): Promise<Rig> {
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const calls: string[][] = [];
  const pane = { text: drawnBox('❯ \n') };
  const run: Runner = async (_cmd, args) => {
    calls.push([...args]);
    const out = args[0] === 'list-panes' ? `${PID}\n` : args[0] === 'capture-pane' ? pane.text : '';
    return { ran: true as const, code: ['list-panes', 'has-session', 'capture-pane', 'send-keys'].includes(args[0]!) ? 0 : 1, stdout: out, stderr: '' };
  };
  const coord = prior ?? new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const sent: PushPayload[] = [];
  const base = testDeps(home, run);
  const deps: Deps = { ...base, coord, push: { notify: async (p: PushPayload) => { sent.push(p); } } as never,
    notifyLog: new NotifyLog(path.join(home, '.ccrc', 'notify.json')) };
  const w = quietAtTestEnd(new FleetWatcher(withFakeClock(deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
  await w.tick();
  return { home, coord, w, sent, calls, pane };
}
function seed(home: string, id: string): void {
  const reg = path.join(home, '.cc-sessions');
  for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'demo', workdir: '/w/demo', uuid: UUID, started: '1' })) writeFileSync(path.join(reg, `${id}.${k}`), v);
}
function seedLive(home: string, over: Record<string, unknown> = {}): void {
  mkdirSync(path.join(home, '.claude', 'sessions'), { recursive: true });
  writeFileSync(path.join(home, '.claude', 'sessions', `${PID}.json`), JSON.stringify({ pid: PID, sessionId: UUID, cwd: '/w/demo', name: null,
    nameSource: null, status: 'idle', statusUpdatedAt: FAIL_AT + 1_000, version: '2.1.332', startedAt: FAIL_AT - 24 * H, ...over }));
}
function seedMark(home: string, id: string, over: Record<string, unknown> = {}): void {
  writeFileSync(path.join(home, '.cc-sessions', `${id}.turn.json`), JSON.stringify({ v: 1, sessionId: UUID, state: 'failed', event: 'StopFailure',
    at: FAIL_AT, turnAt: FAIL_AT - MIN, stopAt: FAIL_AT, bg: 0, bgKinds: '', bgIds: '', err: 'server_error', restartAt: null, lostBg: 0,
    lostKinds: '', lostIds: '', crons: 0, failAts: [FAIL_AT], ...over }));
}
const tickOf = (...ids: string[]): StallTick => ({ panePids: new Map(ids.map((i): [string, number | null] => [i, PID])), records: ids.map((i) => regRow(i)), refused: new Set() });
interface MailRow { id: number; toId: string; runId: number | null; kind: string; subject: string; body: string }
const mails = (coord: CoordStore): MailRow[] =>
  coord.db.prepare("SELECT id, toId, runId, kind, subject, body FROM mail WHERE fromId = 'operator' ORDER BY id").all() as unknown as MailRow[];
const retries = (coord: CoordStore): MailRow[] => mails(coord).filter((m) => isProviderRetryMail({ fromId: 'operator', subject: m.subject }));
const delivery = (coord: CoordStore): { id: number; state: string; lastError: string | null; attempts: number } =>
  coord.db.prepare('SELECT id, state, lastError, attempts FROM mail_deliveries ORDER BY id DESC LIMIT 1').get() as never;
const outages = (r: Rig): PushPayload[] => r.sent.filter((p) => p.tag?.startsWith('provider-outage-'));
const feed = (coord: CoordStore): { title: string; body: string }[] =>
  (coord.db.prepare("SELECT title, body FROM feed_events WHERE kind = 'coord' ORDER BY id").all() as unknown as { title: string; body: string }[])
    .filter((f) => /errors/.test(f.title));

/** One session of the operator's own, whose turn ended on a provider error at FAIL_AT. */
async function one(id: string = A): Promise<Rig & { sweep: (ms: number, names?: readonly string[]) => Promise<void> }> {
  const r = await rig();
  seed(r.home, id); seedLive(r.home); seedMark(r.home, id);
  return { ...r, sweep: async (ms, names = []) => { at(ms); await r.w.sweepStalls([fleetRow(id)], names, tickOf(id)); } };
}

describe('the nudge, for any live session', () => {
  it('a session on no run: one self-mail a minute after the failure, run-less, its words, and no second while it is out', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN - 1);
    expect(retries(r.coord)).toEqual([]);
    await r.sweep(FAIL_AT + MIN - 1 + STALL_SWEEP_MS);
    expect(retries(r.coord)).toEqual([{ id: expect.any(Number), toId: A, runId: null, kind: 'status', subject: providerRetrySubject(FAIL_AT + MIN), body: PROVIDER_RETRY_BODY }]);
    for (let i = 2; i <= 40; i += 1) await r.sweep(FAIL_AT + MIN + i * STALL_SWEEP_MS);
    expect(retries(r.coord), 'queued: never two outstanding').toHaveLength(1);
    expect(mails(r.coord), 'nobody else is mailed').toHaveLength(1);
  }, 60_000);

  it('a nudge that landed and started no turn is repeated 15 minutes later, then again', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    r.coord.markAcked(delivery(r.coord).id, FAIL_AT + MIN + 10_000);
    for (let t = FAIL_AT + 2 * MIN; t <= FAIL_AT + 16 * MIN; t += STALL_SWEEP_MS) await r.sweep(t);
    expect(retries(r.coord)).toHaveLength(1);
    await r.sweep(FAIL_AT + 17 * MIN);
    expect(retries(r.coord).map((m) => m.subject)).toEqual([providerRetrySubject(FAIL_AT + MIN), providerRetrySubject(FAIL_AT + 16 * MIN + 10_000)]);
  }, 60_000);

  it('a restart that relabelled the failed line done is still nudged', async () => {
    const r = await one();
    seedMark(r.home, A, { state: 'done', event: 'SessionStart', at: FAIL_AT + 20_000, restartAt: FAIL_AT + 20_000 });
    await r.sweep(FAIL_AT + MIN);
    expect(retries(r.coord)).toHaveLength(1);
  }, 60_000);

  it('a run worker and its coordinator are each nudged, run-less, and no mail goes to a coordinator about a worker', async () => {
    const r = await rig();
    for (const id of [B, COORD]) { seed(r.home, id); seedMark(r.home, id); }
    seedLive(r.home);
    const opened = r.coord.openRun({ program: 'demo-program', title: 'demo-program', project: 'demo', wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in opened)) throw new Error(JSON.stringify(opened));
    r.coord.markDispatched(opened.id, B, `${B}-ws`, `ws/${B}`, false, FAIL_AT - H);
    const adv = r.coord.advance(opened.id, 'dispatched', 'coordinator');
    if (!adv.ok) throw new Error(JSON.stringify(adv));
    for (const ms of [FAIL_AT + MIN, FAIL_AT + 30 * MIN]) { at(ms); await r.w.sweepStalls([fleetRow(B), fleetRow(COORD)], ['stall-watch-live', 'stall-watch-escalate', 'stall-watch-w2-live'], tickOf(B, COORD)); }
    expect(mails(r.coord).map((m) => [m.toId, m.runId]).sort()).toEqual([[B, null], [COORD, null]]);
  }, 60_000);

  it('the quiet ladder is held for a worker that owes a retry: no stall check at the quiet time, and one again once it does not', async () => {
    const r = await rig();
    seed(r.home, B); seedMark(r.home, B); seedLive(r.home);
    const opened = r.coord.openRun({ program: 'demo-program', title: 'demo-program', project: 'demo', wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in opened)) throw new Error(JSON.stringify(opened));
    r.coord.markDispatched(opened.id, B, `${B}-ws`, `ws/${B}`, false, FAIL_AT - H);
    const adv = r.coord.advance(opened.id, 'dispatched', 'coordinator');
    if (!adv.ok) throw new Error(JSON.stringify(adv));
    const checks = (): number => mails(r.coord).filter((m) => m.subject.startsWith('stall-check:')).length;
    at(FAIL_AT + STALL_QUIET_MS + MIN);
    await r.w.sweepStalls([fleetRow(B)], ['stall-watch-live'], tickOf(B));
    expect(checks()).toBe(0);
    seedMark(r.home, B, { state: 'done', event: 'Stop', failAts: [] });
    at(FAIL_AT + STALL_QUIET_MS + 3 * MIN);
    await r.w.sweepStalls([fleetRow(B)], ['stall-watch-live'], tickOf(B));
    expect(checks(), 'control: the same worker with nothing owed is checked').toBe(1);
  }, 60_000);

  it('an archived and a hibernated session are not nudged, though a pane answers', async () => {
    const r = await one();
    at(FAIL_AT + MIN);
    await r.w.sweepStalls([fleetRow(A, { archivedAt: 1_700_000_000 })], [], tickOf(A));
    at(FAIL_AT + 3 * MIN);
    await r.w.sweepStalls([fleetRow(A)], [], { ...tickOf(A), records: [regRow(A, { hibernatedAt: 1_700_000_000 } as Partial<SessionRecord>)] });
    expect(retries(r.coord)).toEqual([]);
    at(FAIL_AT + 5 * MIN);
    await r.w.sweepStalls([fleetRow(A)], [], tickOf(A));
    expect(retries(r.coord), 'control').toHaveLength(1);
  }, 60_000);

  it('the nudge never wakes a session that went to sleep after it was queued', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    expect(r.coord.db.prepare('SELECT wake FROM mail_deliveries').all()).toEqual([{ wake: 'never' }]);
  }, 60_000);

  it('a failure older than the watch\'s mail horizon is nudged once per due time, never twice for one', async () => {
    const r = await one();
    const old = FAIL_AT - 3 * 24 * H;
    seedMark(r.home, A, { at: old, stopAt: old, turnAt: old - MIN, failAts: [old] });
    seedLive(r.home, { statusUpdatedAt: old + 1_000, startedAt: old - H });
    await r.sweep(FAIL_AT);
    r.coord.markAcked(delivery(r.coord).id, FAIL_AT + 5_000);
    await r.sweep(FAIL_AT + 2 * MIN);
    expect(retries(r.coord).map((m) => m.subject)).toEqual([providerRetrySubject(old + MIN)]);
    await r.sweep(FAIL_AT + 16 * MIN);
    expect(retries(r.coord)).toHaveLength(2);
  }, 60_000);

  it('a nudge that left the watch\'s own mail read still spaces the next one, which is sent', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    r.coord.markAcked(delivery(r.coord).id, FAIL_AT + MIN + 5_000);
    await r.sweep(FAIL_AT + 26 * H);                  // nobody swept for a day: the nudge is out of the 24 h read
    expect(retries(r.coord).map((m) => m.subject)).toEqual([providerRetrySubject(FAIL_AT + MIN), providerRetrySubject(FAIL_AT + 16 * MIN + 5_000)]);
  }, 60_000);

  it('a queued nudge the session has moved past is taken back, and says why', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    seedMark(r.home, A, { state: 'working', event: 'UserPromptSubmit', at: FAIL_AT + 90_000, turnAt: FAIL_AT + 90_000 });
    await r.sweep(FAIL_AT + 2 * MIN);
    expect(delivery(r.coord)).toMatchObject({ state: 'rejected', lastError: expect.stringContaining('moved past') });
  }, 60_000);

  it('the mail is recorded on the phone and never pushed', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    seedLive(r.home);
    await r.w.tick();
    expect(r.sent.filter((p) => p.tag?.startsWith('mail-')), 'no push').toEqual([]);
    const rows = r.coord.db.prepare("SELECT body FROM feed_events WHERE kind = 'mail'").all() as { body: string }[];
    expect(rows.map((x) => x.body)).toEqual([providerRetrySubject(FAIL_AT + MIN)]);
  }, 60_000);
});

describe('the console\'s words on the wire: FleetSession.providerRetry (wave 2)', () => {
  const said = (r: Rig): unknown => r.w.currentProviderRetries().get(A);
  it('a pass publishes what the session owes, off the schedule, and a pass with a turn since takes it away', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + 10_000);
    expect(said(r)).toEqual({ err: 'server_error', since: FAIL_AT, attempts: 1, nextAt: FAIL_AT + MIN, phase: 'retrying' });
    seedMark(r.home, A, { state: 'working', event: 'UserPromptSubmit', at: FAIL_AT + 30_000, turnAt: FAIL_AT + 30_000 });
    await r.sweep(FAIL_AT + 10_000 + STALL_SWEEP_MS);
    expect(said(r)).toBeUndefined();
  });
  it('the pass that queues the nudge says its due time; the next one, with it still untyped, promises none', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    expect(retries(r.coord)).toHaveLength(1);
    expect(said(r)).toMatchObject({ nextAt: FAIL_AT + MIN });
    await r.sweep(FAIL_AT + MIN + STALL_SWEEP_MS);
    expect(said(r)).toMatchObject({ nextAt: null });
  });
  it.each([['mail-disabled', ['mail-disabled']], ['the kill switch', ['stall-watch-disabled']]])('%s takes it away at once', async (_n, names) => {
    const r = await one();
    await r.sweep(FAIL_AT + 10_000);
    expect(said(r)).toBeDefined();
    await r.sweep(FAIL_AT + 10_000 + STALL_SWEEP_MS, names);
    expect(said(r)).toBeUndefined();
  });
  it('a session whose pane is gone, and one whose marker stopped reading, is not said to be retrying', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + 10_000);
    writeFileSync(path.join(r.home, '.cc-sessions', `${A}.turn.json`), 'torn');
    await r.sweep(FAIL_AT + 10_000 + STALL_SWEEP_MS);
    expect(said(r), 'not measured').toBeUndefined();
    seedMark(r.home, A);
    await r.sweep(FAIL_AT + 10_000 + 2 * STALL_SWEEP_MS);
    expect(said(r)).toBeDefined();
    at(FAIL_AT + 10_000 + 3 * STALL_SWEEP_MS);
    await r.w.sweepStalls([fleetRow(A)], [], { panePids: new Map(), records: [regRow(A)], refused: new Set() });
    expect(said(r)).toBeUndefined();
  });
  it('the assembly carries it as it is, leaves the key out for a session that owes none, and for one whose turn runs now', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + 10_000);
    const opts = { providerRetries: r.w.currentProviderRetries(), records: [regRow(A), regRow(B)] };
    const rows = async (): Promise<FleetSession[]> => {
      const d = testDeps(r.home, async (_c, args) => ({ ran: true as const, code: 0, stdout: args[0] === 'list-panes' ? `${PID}\n` : '', stderr: '' }));
      return assembleFleet(d.io, d.cfg, d.tmux, liveStateReaderOver(d.io), undefined, opts);
    };
    const [a, b] = await rows();
    expect(a!.providerRetry).toEqual({ err: 'server_error', since: FAIL_AT, attempts: 1, nextAt: FAIL_AT + MIN, phase: 'retrying' });
    expect('providerRetry' in b!).toBe(false);
    expect(reviveFleetSession(JSON.parse(JSON.stringify(a)))!.providerRetry).toEqual(a!.providerRetry);
    expect('providerRetry' in reviveFleetSession(JSON.parse(JSON.stringify(b)))!, 'an older frame').toBe(false);
    expect('providerRetry' in reviveFleetSession({ ...JSON.parse(JSON.stringify(a)), providerRetry: { ...a!.providerRetry, phase: 'no-lane' } })!, 'a later phase').toBe(false);
    seedLive(r.home, { status: 'busy' });
    expect('providerRetry' in (await rows())[0]!).toBe(false);
  });
});

describe('the arming, through the lane', () => {
  it('no marker touched: armed. The wave-2 marker is not asked', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN, []);
    expect(retries(r.coord)).toHaveLength(1);
  }, 60_000);
  it.each([['stall-watch-disabled', ['stall-watch-disabled', 'stall-watch-live', 'stall-watch-w2-live']], ['mail-disabled', ['mail-disabled', 'stall-watch-live']]])(
    '%s stops it', async (_n, names) => {
      const r = await one();
      await r.sweep(FAIL_AT + MIN, names);
      expect(retries(r.coord)).toEqual([]);
    }, 60_000);
  it.each([['off', 0], ['log', 0], ['check', 1], ['all', 1]] as const)('the chosen level %s: %i nudge', async (level, n) => {
    const r = await one();
    const set = r.coord.setStallSettings({ level }, Date.now(), r.coord.stallSettings());
    expect(set).toMatchObject({ kind: 'written' });
    await r.sweep(FAIL_AT + MIN, ['stall-watch-live']);
    expect(retries(r.coord)).toHaveLength(n);
  }, 60_000);
});

describe('the mail lane types it', () => {
  it('a person\'s draft in the box is refused: no key is pressed, nothing is stashed, and the row waits with no attempt counted', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    r.pane.text = `${'─'.repeat(80)}\n❯ a half typed note\n${'─'.repeat(80)}\n  ⏵⏵ auto mode on\n`;
    at(FAIL_AT + 3 * MIN);
    await r.w.sweepMail();
    expect(r.calls.filter((c) => c[0] === 'send-keys')).toEqual([]);
    expect(delivery(r.coord)).toMatchObject({ state: 'queued', lastError: 'draft-present', attempts: 0 });
  }, 60_000);
  it('a paste chip is refused as a person\'s draft is, even after an earlier failed attempt: no key, the row waits, the count unchanged', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    r.coord.db.prepare('UPDATE mail_deliveries SET attempts = 2 WHERE id = ?').run(delivery(r.coord).id);
    r.pane.text = `${'─'.repeat(80)}\n❯ [Pasted text #1 +12 lines]\n${'─'.repeat(80)}\n  ⏵⏵ auto mode on\n`;
    at(FAIL_AT + 3 * MIN);
    await r.w.sweepMail();
    expect(r.calls.filter((c) => c[0] === 'send-keys')).toEqual([]);
    expect(delivery(r.coord)).toMatchObject({ state: 'queued', lastError: 'draft-present', attempts: 2 });
  }, 60_000);
  it('an empty box gets the line, and nothing else', async () => {
    const r = await one();
    await r.sweep(FAIL_AT + MIN);
    at(FAIL_AT + 3 * MIN);
    await r.w.sweepMail();
    const typed = r.calls.filter((c) => c[0] === 'send-keys' && c.includes('-l')).map((c) => c.at(-1));
    expect(typed).toEqual([renderProviderRetryLine()]);
  }, 60_000);
});

describe('the operator\'s one notice per provider per outage', () => {
  async function three(r: Rig, over: Record<string, unknown> = {}): Promise<(ms: number) => Promise<void>> {
    for (const id of [A, B, C]) { seed(r.home, id); seedMark(r.home, id, over); }
    seedLive(r.home);
    return async (ms) => { at(ms); await r.w.sweepStalls([fleetRow(A), fleetRow(B), fleetRow(C)], [], tickOf(A, B, C)); };
  }
  const markFile = (home: string): string => path.join(home, '.ccrc', 'provider-outages.json');

  it('three sessions owing on one provider raise one push, sessionless; more sweeps and a restarted server raise none', async () => {
    const r = await rig();
    const sweep = await three(r);
    await sweep(FAIL_AT + MIN);
    expect(outages(r)).toEqual([expect.objectContaining({ sessionId: '', tag: 'provider-outage-anthropic', title: 'Anthropic is returning errors' })]);
    expect(outages(r)[0]!.body).toContain('3 or more sessions');
    expect(JSON.parse(readFileSync(markFile(r.home), 'utf8'))).toEqual([{ key: 'anthropic', name: 'Anthropic', since: FAIL_AT + MIN }]);
    await sweep(FAIL_AT + 3 * MIN);
    await sweep(FAIL_AT + 30 * MIN);
    expect(outages(r)).toHaveLength(1);
    const again = await rig(r.home, r.coord);
    at(FAIL_AT + 32 * MIN);
    for (const id of [A, B, C]) seedMark(r.home, id, { at: FAIL_AT + 31 * MIN, stopAt: FAIL_AT + 31 * MIN, turnAt: FAIL_AT + 30 * MIN, failAts: [FAIL_AT + 31 * MIN] });
    await again.w.sweepStalls([fleetRow(A), fleetRow(B), fleetRow(C)], [], tickOf(A, B, C));
    expect(outages(again), 'the mark resumed the standing outage').toEqual([]);
  }, 60_000);

  it('cleared record-only once none has owed for 10 minutes, and a later outage pushes again', async () => {
    const r = await rig();
    const sweep = await three(r);
    await sweep(FAIL_AT + MIN);
    for (const id of [A, B, C]) seedMark(r.home, id, { state: 'done', event: 'Stop', failAts: [], turnAt: FAIL_AT + 2 * MIN, stopAt: FAIL_AT + 2 * MIN, at: FAIL_AT + 2 * MIN });
    for (let t = FAIL_AT + 2 * MIN; t <= FAIL_AT + 10 * MIN; t += MIN) await sweep(t);
    expect(feed(r.coord).map((f) => f.title)).toEqual(['Anthropic is returning errors']);
    await sweep(FAIL_AT + 11 * MIN);
    expect(feed(r.coord).map((f) => f.title)).toEqual(['Anthropic is returning errors', 'Anthropic errors have stopped']);
    expect(outages(r), 'the clear is recorded, never pushed').toHaveLength(1);
    expect(existsSync(markFile(r.home))).toBe(false);
    for (const id of [A, B, C]) seedMark(r.home, id, { at: FAIL_AT + 20 * MIN, stopAt: FAIL_AT + 20 * MIN, turnAt: FAIL_AT + 19 * MIN, failAts: [FAIL_AT + 20 * MIN] });
    await sweep(FAIL_AT + 21 * MIN);
    expect(outages(r)).toHaveLength(2);
  }, 60_000);

  it('a server that stopped between the mark and the push tells the operator when it returns', async () => {
    const r = await rig();
    await three(r);
    mkdirSync(path.join(r.home, '.ccrc'), { recursive: true });
    writeFileSync(markFile(r.home), JSON.stringify([{ key: 'anthropic', name: 'Anthropic', since: FAIL_AT }]));
    at(FAIL_AT + MIN);
    await r.w.sweepStalls([fleetRow(A), fleetRow(B), fleetRow(C)], [], tickOf(A, B, C));
    expect(outages(r)).toHaveLength(1);
  }, 60_000);

  it('two sessions raise nothing, nor do three on three providers', async () => {
    const r = await rig();
    await three(r);
    at(FAIL_AT + MIN);
    await r.w.sweepStalls([fleetRow(A), fleetRow(B), fleetRow(C)], [], tickOf(A, B));
    at(FAIL_AT + 3 * MIN);
    await r.w.sweepStalls([fleetRow(A), fleetRow(B, { wrapper: 'gpt' }), fleetRow(C, { wrapper: 'no-such-lane' })], [], tickOf(A, B, C));
    expect(outages(r)).toEqual([]);
  }, 60_000);

  it('a session whose marker cannot be read keeps the outage standing', async () => {
    const r = await rig();
    const sweep = await three(r);
    await sweep(FAIL_AT + MIN);
    for (const id of [A, B, C]) writeFileSync(path.join(r.home, '.cc-sessions', `${id}.turn.json`), 'torn');
    for (let t = FAIL_AT + 2 * MIN; t <= FAIL_AT + 30 * MIN; t += MIN) await sweep(t);
    expect(feed(r.coord).map((f) => f.title)).toEqual(['Anthropic is returning errors']);
  }, 60_000);

  it('a coordinator whose marker turned unreadable keeps the outage standing when every other session has recovered', async () => {
    const r = await rig();
    await three(r);
    seed(r.home, COORD); seedMark(r.home, COORD);
    const opened = r.coord.openRun({ program: 'demo-program', title: 'demo-program', project: 'demo', wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in opened)) throw new Error(JSON.stringify(opened));
    r.coord.markDispatched(opened.id, 'lane-e-project-a', 'ws', 'ws/x', false, FAIL_AT - H);
    const adv = r.coord.advance(opened.id, 'dispatched', 'coordinator');
    if (!adv.ok) throw new Error(JSON.stringify(adv));
    const sweep = async (ms: number): Promise<void> => { at(ms); await r.w.sweepStalls([A, B, C, COORD].map((i) => fleetRow(i)), [], tickOf(A, B, C, COORD)); };
    await sweep(FAIL_AT + MIN);
    for (const id of [A, B, C]) seedMark(r.home, id, { state: 'done', event: 'Stop', failAts: [], turnAt: FAIL_AT + 2 * MIN, stopAt: FAIL_AT + 2 * MIN, at: FAIL_AT + 2 * MIN });
    writeFileSync(path.join(r.home, '.cc-sessions', `${COORD}.turn.json`), 'torn');
    for (let t = FAIL_AT + 2 * MIN; t <= FAIL_AT + 20 * MIN; t += MIN) await sweep(t);
    expect(feed(r.coord).map((f) => f.title)).toEqual(['Anthropic is returning errors']);
    seedMark(r.home, COORD, { state: 'done', event: 'Stop', failAts: [], turnAt: FAIL_AT + 21 * MIN, stopAt: FAIL_AT + 21 * MIN, at: FAIL_AT + 21 * MIN });
    for (let t = FAIL_AT + 21 * MIN; t <= FAIL_AT + 32 * MIN; t += MIN) await sweep(t);
    expect(feed(r.coord).map((f) => f.title), 'control: it clears once the coordinator reads again').toContain('Anthropic errors have stopped');
  }, 60_000);

  it('a stopped ladder raises none', async () => {
    const r = await rig();
    await three(r);
    at(FAIL_AT + MIN);
    await r.w.sweepStalls([fleetRow(A), fleetRow(B), fleetRow(C)], ['mail-disabled'], tickOf(A, B, C));
    expect(outages(r)).toEqual([]);
  }, 60_000);
});

// Adaptive dispatch cap, Task 8 (plan 2026-12-04-overlord-collab-adaptive-cap): the lane keeps, per pass, each judged session's
// account and the failure times its marker carried, and `failureSnapshot()` hands that to the adaptive cap's `provider-overload`
// signal. A reading, not an act: an unarmed ladder still publishes it.
describe('the failure snapshot the adaptive cap reads', () => {
  const laneOf = (r: Rig): ProviderRetryLane => (r.w as unknown as { providerRetry: ProviderRetryLane }).providerRetry;
  const two = async (r: Rig): Promise<void> => {
    seed(r.home, A); seed(r.home, B); seedLive(r.home);
    seedMark(r.home, A, { failAts: [FAIL_AT - 2 * MIN, FAIL_AT] });
    seedMark(r.home, B, { failAts: [FAIL_AT + 5_000] });
  };
  const rows = (): FleetSession[] => [fleetRow(A, { wrapper: 'acct-a' }), fleetRow(B, { wrapper: 'acct-b' })];

  it('no pass yet is null', () => {
    const lane = new ProviderRetryLane(() => { throw new Error('the lane asks for no deps before a pass'); });
    expect(lane.failureSnapshot()).toBeNull();
  });

  it('two accounts\' failures in one pass: each session\'s account and the failure times its marker carried, stamped with the pass\'s time', async () => {
    const r = await rig();
    await two(r);
    at(FAIL_AT + MIN);
    await r.w.sweepStalls(rows(), [], tickOf(A, B));
    const snap = laneOf(r).failureSnapshot();
    expect(snap).toEqual({ at: FAIL_AT + MIN, failures: expect.any(Array) });
    expect(snap!.failures).toHaveLength(2);
    expect(snap!.failures).toEqual(expect.arrayContaining([
      { account: 'acct-a', failAts: [FAIL_AT - 2 * MIN, FAIL_AT] },
      { account: 'acct-b', failAts: [FAIL_AT + 5_000] },
    ]));
    const asSample: AdaptiveSample['provider'] = snap;
    expect(asSample).not.toBeNull();
  }, 60_000);

  it('a session whose marker cannot be read is left out, and so is one with no failure on it or no marker at all', async () => {
    const r = await rig();
    await two(r);
    seed(r.home, C); seedMark(r.home, C, { failAts: [] });
    seed(r.home, COORD);
    writeFileSync(path.join(r.home, '.cc-sessions', `${B}.turn.json`), 'torn');
    at(FAIL_AT + MIN);
    await r.w.sweepStalls([...rows(), fleetRow(C, { wrapper: 'acct-c' }), fleetRow(COORD, { wrapper: 'acct-d' })], [], tickOf(A, B, C, COORD));
    expect(laneOf(r).failureSnapshot()).toEqual({ at: FAIL_AT + MIN, failures: [{ account: 'acct-a', failAts: [FAIL_AT - 2 * MIN, FAIL_AT] }] });
  }, 60_000);

  it('each pass says it afresh: a session that has recovered is gone from the next snapshot', async () => {
    const r = await rig();
    await two(r);
    at(FAIL_AT + MIN);
    await r.w.sweepStalls(rows(), [], tickOf(A, B));
    expect(laneOf(r).failureSnapshot()!.failures).toHaveLength(2);
    seedMark(r.home, B, { state: 'done', event: 'Stop', failAts: [], turnAt: FAIL_AT + 2 * MIN, stopAt: FAIL_AT + 2 * MIN, at: FAIL_AT + 2 * MIN });
    at(FAIL_AT + 3 * MIN);
    await r.w.sweepStalls(rows(), [], tickOf(A, B));
    expect(laneOf(r).failureSnapshot()).toEqual({ at: FAIL_AT + 3 * MIN, failures: [{ account: 'acct-a', failAts: [FAIL_AT - 2 * MIN, FAIL_AT] }] });
  }, 60_000);

  it('a stopped ladder still publishes it: the snapshot is a reading, not an act', async () => {
    const r = await rig();
    await two(r);
    at(FAIL_AT + MIN);
    await r.w.sweepStalls(rows(), ['mail-disabled'], tickOf(A, B));
    expect(retries(r.coord), 'control: the ladder queued nothing').toEqual([]);
    expect(laneOf(r).failureSnapshot()!.failures).toHaveLength(2);
  }, 60_000);

  it('a pass that does not run (the watch switched off) publishes nothing, so the last snapshot ages out as unmeasured', async () => {
    const r = await rig();
    await two(r);
    at(FAIL_AT + MIN);
    await r.w.sweepStalls(rows(), [], tickOf(A, B));
    at(FAIL_AT + 4 * MIN);
    await r.w.sweepStalls(rows(), ['stall-watch-disabled'], tickOf(A, B));
    expect(laneOf(r).failureSnapshot()!.at).toBe(FAIL_AT + MIN);
  }, 60_000);
});

// The Overlord's mail notice (spec 2026-12-25-overlord-start-and-mail-prompts-design.md), through the real mail pass: four sessions
// with plain mail due, in two rounds. In the first one Overlord is live and the next one pending; in the second only the pending
// one is left. Every text is a literal. `must` holds what is already true today: a control that breaks fails the run by itself.
// @promise OVD-S226
it('the live Overlord is typed its own mail notice; a pending one, a coordinator and a worker the general one', async () => {
  const broken: string[] = [];
  const must = (held: boolean, what: string): void => { if (!held) { broken.push(what); void Promise.reject(new Error(`control: ${what}`)); } };
  const OWN = 'ccrc-mail: you have new mail. You have no mail verb: take your work from your inbox door, in its order.';
  const general = (id: string): string => 'ccrc-mail: you have new mail. Use the client, never curl or raw HTTP: '
    + `~/.local/bin/ccrc-api mail list --to ${id} ; then per row use its deliveryId, NOT id: `
    + '~/.local/bin/ccrc-api mail fetch <deliveryId> and ~/.local/bin/ccrc-api mail ack <deliveryId> --json - '
    + `with body {"fromId":"${id}","fromUuid":"<your uuid>"}. Invoke by that exact path — ~/.local/bin is not on this unit's PATH. `
    + 'The client resolves the server address and reads the box token itself, so you handle neither, and it works in a repo whose settings deny curl. '
    + 'Then act on each message (reply, dispatch, rule or land), or mail its sender who you wait on: an ack alone answers nothing.';
  const LIVE = 'lane-a-overlord';
  const NEXT = 'lane-b-overlord';
  const LEAD = 'lane-c-project-a';
  const CREW = 'lane-d-project-a';
  const sessions = [LIVE, NEXT, LEAD, CREW].map((id, i) => ({ id, pid: 5001 + i, box: '', typed: [] as string[], keys: [] as string[] }));
  const start = FAIL_AT;
  const RULE = '─'.repeat(60);
  at(start);
  const home = mkTmp('ccrc-overlord-mail-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  mkdirSync(path.join(home, '.claude', 'sessions'), { recursive: true });
  const run: Runner = async (_cmd, args) => {
    const s = sessions.find((x) => args.some((a) => a.includes(`cc-${x.id}`)));
    if (s === undefined) return { ran: true as const, code: 1, stdout: '', stderr: '' };
    if (args[0] === 'send-keys' && args[3] === '-l') { s.typed.push(args[5]!); s.box += args[5]!; }
    else if (args[0] === 'send-keys') { s.keys.push(args[3]!); if (args[3] === 'Enter') s.box = ''; }
    const stdout = args[0] === 'list-panes' ? `${s.pid}\n` : args[0] === 'capture-pane' ? `${RULE}\n❯ ${s.box}\n${RULE}\n` : '';
    return { ran: true as const, code: 0, stdout, stderr: '' };
  };
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const w = quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(home, run), coord } as Deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
  await w.tick();
  for (const s of sessions) {
    seed(home, s.id);
    writeFileSync(path.join(home, '.claude', 'sessions', `${s.pid}.json`), JSON.stringify({ pid: s.pid, sessionId: UUID, cwd: '/w/demo', name: null,
      nameSource: null, status: 'idle', statusUpdatedAt: start - H, version: '2.1.332', startedAt: start - 24 * H }));
  }
  const opened = coord.openRun({ program: 'demo-program', title: 'demo-program', project: 'demo', wave: 1, waveOf: 1, claimedBy: LEAD });
  must('id' in opened, 'the coordinator claims an open run');
  writeFileSync(path.join(home, '.cc-sessions', `${CREW}.child`), '1');
  const pending = { sessionId: NEXT, kind: 'rebind', deadlineAt: start + 24 * H, since: start, actor: 'operator', generation: null };
  const row = { bound: { sessionId: LIVE, generation: 'g-1' }, pending, term: 1, designatedTerm: 1, stopsOwed: [] };
  const queue = (toId: string): number => coord.queueDelivery(coord.insertMail({ fromId: 'lane-z-project-a', fromUuid: 'u-z', toId, runId: null,
    kind: 'status', subject: 'plain mail', body: 'b', artifacts: [] }).id, toId, 'payload').id;
  const stateOf = (id: number): string => (coord.db.prepare('SELECT state FROM mail_deliveries WHERE id = ?').get(id) as { state: string }).state;

  coord.designationRead = () => ({ kind: 'designated', sessionId: LIVE, term: 1, row }) as never;
  const first = sessions.map((s) => queue(s.id));
  await w.sweepMail();
  const round1 = sessions.map((s) => s.typed.splice(0));
  must(first.every((id) => stateOf(id) === 'delivered'), 'round 1 delivers all four');
  must(round1.every((t) => t.length === 1), 'round 1 types one line into each box');
  must(round1[1]![0] === general(NEXT), 'a pending Overlord beside a live one reads the general notice');
  must(round1[2]![0] === general(LEAD), 'a coordinator reads the general notice');
  must(round1[3]![0] === general(CREW), 'a worker reads the general notice');

  // Past every pace's cooldown and inside the replay window, so only the new mail is typed.
  at(start + 5 * MIN);
  coord.designationRead = () => ({ kind: 'not-designated', row: { ...row, bound: null, pending: { ...pending, kind: 'designate' } } }) as never;
  const second = queue(NEXT);
  await w.sweepMail();
  must(stateOf(second) === 'delivered', 'round 2 delivers');
  must(sessions[1]!.typed.length === 1 && sessions[1]!.typed[0] === general(NEXT), 'a pending Overlord with none live reads the general notice');
  must(sessions.every((s) => s.keys.every((k) => k === 'Enter') && s.box === ''), 'each notice is submitted and nothing else is pressed');

  expect(round1[0], 'the live Overlord\'s notice names its inbox and no command').toEqual([OWN]);
  expect(broken, 'every other session reads the general notice').toEqual([]);
}, 60_000);

// The parked notice: the Overlord's own notice stands unsent in its box, the mail is parked on it, and the lane comes to the same
// mail again. It must know the text as its own and send it once. The control is a worker in the same state with the general notice.
// @promise OVD-S227
it('the Overlord\'s own notice standing unsent in its box is known as the lane\'s own and sent once', async () => {
  const broken: string[] = [];
  const must = (held: boolean, what: string): void => { if (!held) { broken.push(what); void Promise.reject(new Error(`control: ${what}`)); } };
  const OWN = 'ccrc-mail: you have new mail. You have no mail verb: take your work from your inbox door, in its order.';
  const LIVE = 'lane-a-overlord';
  const CREW = 'lane-d-project-a';
  const GENERAL = 'ccrc-mail: you have new mail. Use the client, never curl or raw HTTP: '
    + `~/.local/bin/ccrc-api mail list --to ${CREW} ; then per row use its deliveryId, NOT id: `
    + '~/.local/bin/ccrc-api mail fetch <deliveryId> and ~/.local/bin/ccrc-api mail ack <deliveryId> --json - '
    + `with body {"fromId":"${CREW}","fromUuid":"<your uuid>"}. Invoke by that exact path — ~/.local/bin is not on this unit's PATH. `
    + 'The client resolves the server address and reads the box token itself, so you handle neither, and it works in a repo whose settings deny curl. '
    + 'Then act on each message (reply, dispatch, rule or land), or mail its sender who you wait on: an ack alone answers nothing.';
  const sessions = [{ id: LIVE, notice: OWN }, { id: CREW, notice: GENERAL }].map((s, i) => ({ ...s, pid: 5001 + i, box: s.notice, sent: [] as string[] }));
  const start = FAIL_AT;
  const RULE = '─'.repeat(60);
  at(start);
  const home = mkTmp('ccrc-overlord-parked-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  mkdirSync(path.join(home, '.claude', 'sessions'), { recursive: true });
  // `sent` holds every key and every typed text, in order.
  const run: Runner = async (_cmd, args) => {
    const s = sessions.find((x) => args.some((a) => a.includes(`cc-${x.id}`)));
    if (s === undefined) return { ran: true as const, code: 1, stdout: '', stderr: '' };
    if (args[0] === 'send-keys' && args[3] === '-l') { s.sent.push(args[5]!); s.box += args[5]!; }
    else if (args[0] === 'send-keys') { s.sent.push(args[3]!); if (args[3] === 'Enter') s.box = ''; }
    const stdout = args[0] === 'list-panes' ? `${s.pid}\n` : args[0] === 'capture-pane' ? `${RULE}\n❯ ${s.box}\n${RULE}\n` : '';
    return { ran: true as const, code: 0, stdout, stderr: '' };
  };
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const w = quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(home, run), coord } as Deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
  await w.tick();
  coord.designationRead = () => ({ kind: 'designated', sessionId: LIVE, term: 1,
    row: { bound: { sessionId: LIVE, generation: 'g-1' }, pending: null, term: 1, designatedTerm: 1, stopsOwed: [] } }) as never;
  const mailIds = sessions.map((s) => {
    seed(home, s.id);
    writeFileSync(path.join(home, '.claude', 'sessions', `${s.pid}.json`), JSON.stringify({ pid: s.pid, sessionId: UUID, cwd: '/w/demo', name: null,
      nameSource: null, status: 'idle', statusUpdatedAt: start - H, version: '2.1.332', startedAt: start - 24 * H }));
    const id = coord.queueDelivery(coord.insertMail({ fromId: 'lane-z-project-a', fromUuid: 'u-z', toId: s.id, runId: null,
      kind: 'status', subject: 'plain mail', body: 'b', artifacts: [] }).id, s.id, 'payload').id;
    must(coord.parkDelivery(id, 'enter-ignored', s.notice, start, start + 10 * MIN).changed, 'the mail is parked on the notice');
    return id;
  });
  const rowOf = (id: number): { state: string; lastGate: string | null } =>
    coord.db.prepare('SELECT state, lastGate FROM mail_deliveries WHERE id = ?').get(id) as never;

  // Before the retry nothing is pressed; at the retry the notice is sent; a later pass sends nothing more.
  at(start + 5 * MIN);
  await w.sweepMail();
  must(sessions.every((s) => s.sent.length === 0), 'nothing is pressed before the retry');
  at(start + 10 * MIN + 1_000);
  await w.sweepMail();
  at(start + 11 * MIN);
  await w.sweepMail();
  must(rowOf(mailIds[1]!).state === 'delivered' && sessions[1]!.sent.join('|') === 'Enter', 'a worker\'s own standing notice is sent once');

  expect({ sent: sessions[0]!.sent, box: sessions[0]!.box, state: rowOf(mailIds[0]!).state }, 'the lane knows the notice as its own')
    .toEqual({ sent: ['Enter'], box: '', state: 'delivered' });
  expect(broken, 'and a worker\'s is sent as today').toEqual([]);
}, 60_000);

// An older general notice stands unsent while the session's current notice is the Overlord's: `becomes`, the lane itself typed and
// parked it before the session was designated; `update`, it was parked before the server that knows the new text started. The box
// would take an Enter, so a pass that pressed one is seen. Then someone clears the old line.
// @promise OVD-S228
it('an older general notice in the Overlord\'s box is left alone, and the current one is typed once the box changes', async () => {
  const broken: string[] = [];
  const must = (held: boolean, what: string): void => { if (!held) { broken.push(what); void Promise.reject(new Error(`control: ${what}`)); } };
  const OWN = 'ccrc-mail: you have new mail. You have no mail verb: take your work from your inbox door, in its order.';
  const LIVE = 'lane-a-overlord';
  const OLD = 'ccrc-mail: you have new mail. Use the client, never curl or raw HTTP: '
    + `~/.local/bin/ccrc-api mail list --to ${LIVE} ; then per row use its deliveryId, NOT id: `
    + '~/.local/bin/ccrc-api mail fetch <deliveryId> and ~/.local/bin/ccrc-api mail ack <deliveryId> --json - '
    + `with body {"fromId":"${LIVE}","fromUuid":"<your uuid>"}. Invoke by that exact path — ~/.local/bin is not on this unit's PATH. `
    + 'The client resolves the server address and reads the box token itself, so you handle neither, and it works in a repo whose settings deny curl. '
    + 'Then act on each message (reply, dispatch, rule or land), or mail its sender who you wait on: an ack alone answers nothing.';
  const start = FAIL_AT;
  const RULE = '─'.repeat(60);
  const seen: { arm: string; held: string[]; box: string; state: string; gate: string | null; after: string[]; end: string }[] = [];
  for (const arm of ['becomes', 'update']) {
    at(start);
    const s = { pid: 5001, box: '', takesEnter: false, sent: [] as string[] };
    const home = mkTmp('ccrc-overlord-old-notice-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    mkdirSync(path.join(home, '.claude', 'sessions'), { recursive: true });
    // `sent` holds every key and every typed text, in order.
    const run: Runner = async (_cmd, args) => {
      if (!args.some((a) => a.includes(`cc-${LIVE}`))) return { ran: true as const, code: 1, stdout: '', stderr: '' };
      if (args[0] === 'send-keys' && args[3] === '-l') { s.sent.push(args[5]!); s.box += args[5]!; }
      else if (args[0] === 'send-keys') { s.sent.push(args[3]!); if (args[3] === 'Enter' && s.takesEnter) s.box = ''; }
      const stdout = args[0] === 'list-panes' ? `${s.pid}\n` : args[0] === 'capture-pane' ? `${RULE}\n❯ ${s.box}\n${RULE}\n` : '';
      return { ran: true as const, code: 0, stdout, stderr: '' };
    };
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const w = quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(home, run), coord } as Deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
    await w.tick();
    seed(home, LIVE);
    writeFileSync(path.join(home, '.claude', 'sessions', `${s.pid}.json`), JSON.stringify({ pid: s.pid, sessionId: UUID, cwd: '/w/demo', name: null,
      nameSource: null, status: 'idle', statusUpdatedAt: start - H, version: '2.1.332', startedAt: start - 24 * H }));
    const id = coord.queueDelivery(coord.insertMail({ fromId: 'lane-z-project-a', fromUuid: 'u-z', toId: LIVE, runId: null,
      kind: 'status', subject: 'plain mail', body: 'b', artifacts: [] }).id, LIVE, 'payload').id;
    const rowOf = (): { state: string; lastGate: string | null; parkReason: string | null; parkBox: string | null } =>
      coord.db.prepare('SELECT state, lastGate, parkReason, parkBox FROM mail_deliveries WHERE id = ?').get(id) as never;
    if (arm === 'becomes') {
      await w.sweepMail();
      must(s.sent[0] === OLD && s.sent.slice(1).every((k) => k === 'Enter'), 'before the designation the lane types the general notice');
    } else {
      s.box = OLD;
      coord.parkDelivery(id, 'enter-ignored', OLD, start, start + 10 * MIN);
    }
    must(s.box === OLD && rowOf().parkReason === 'enter-ignored' && rowOf().parkBox === OLD, `${arm}: the mail is parked on the old notice`);

    s.sent = [];
    s.takesEnter = true;
    coord.designationRead = () => ({ kind: 'designated', sessionId: LIVE, term: 1,
      row: { bound: { sessionId: LIVE, generation: 'g-1' }, pending: null, term: 1, designatedTerm: 1, stopsOwed: [] } }) as never;
    for (const n of [1, 2, 3]) { at(start + n * (10 * MIN + 1_000)); await w.sweepMail(); }
    const held = { held: s.sent, box: s.box, state: rowOf().state, gate: rowOf().lastGate };

    // Someone clears the old line: the next look finds the box changed, and the current notice is typed once.
    s.sent = [];
    s.box = '';
    for (const n of [1, 2, 3]) { at(start + 31 * MIN + n * MIN); await w.sweepMail(); }
    seen.push({ arm, ...held, after: s.sent, end: rowOf().state });
  }

  for (const o of seen) {
    expect(o.held, `${o.arm}: no Enter, no clearing and no typing while the old notice stands`).toEqual([]);
    expect({ box: o.box, state: o.state, gate: o.gate }, `${o.arm}: the old line stays and the mail stays held`).toEqual({ box: OLD, state: 'queued', gate: 'parked' });
    expect({ after: o.after, end: o.end }, `${o.arm}: the current notice is typed once after the box changes`).toEqual({ after: [OWN, 'Enter'], end: 'delivered' });
  }
  expect(broken, 'each arm began with the mail parked on the old notice').toEqual([]);
}, 120_000);

// The rest of the same spec's sections 2.3 and 2.5: the change of role the other way round, and another mail over an older notice.
// The pane draws Claude Code's prompt stash: `C-s` sets the box aside, and a submit puts it back.
describe('a notice left in the box after the session\'s role changed (#5345)', () => {
  const ID = 'lane-a-overlord';
  const OWN = 'ccrc-mail: you have new mail. You have no mail verb: take your work from your inbox door, in its order.';
  const GENERAL = 'ccrc-mail: you have new mail. Use the client, never curl or raw HTTP: '
    + `~/.local/bin/ccrc-api mail list --to ${ID} ; then per row use its deliveryId, NOT id: `
    + '~/.local/bin/ccrc-api mail fetch <deliveryId> and ~/.local/bin/ccrc-api mail ack <deliveryId> --json - '
    + `with body {"fromId":"${ID}","fromUuid":"<your uuid>"}. Invoke by that exact path — ~/.local/bin is not on this unit's PATH. `
    + 'The client resolves the server address and reads the box token itself, so you handle neither, and it works in a repo whose settings deny curl. '
    + 'Then act on each message (reply, dispatch, rule or land), or mail its sender who you wait on: an ack alone answers nothing.';
  const RULE = '─'.repeat(60);
  const paneRig = async (box: string) => {
    at(FAIL_AT);
    const p = { box, stash: '', sent: [] as string[], submitted: [] as string[] };
    const home = mkTmp('ccrc-overlord-left-notice-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    mkdirSync(path.join(home, '.claude', 'sessions'), { recursive: true });
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'send-keys' && args[3] === '-l') { p.sent.push(args[5]!); p.box += args[5]!; }
      else if (args[0] === 'send-keys') {
        p.sent.push(args[3]!);
        if (args[3] === 'C-s') { [p.box, p.stash] = [p.stash, p.box]; }
        else if (args[3] === 'Enter' && p.box !== '') { p.submitted.push(p.box); p.box = p.stash; p.stash = ''; }
      }
      const stdout = args[0] === 'list-panes' ? '5001\n'
        : args[0] === 'capture-pane' ? `${p.stash === '' ? '' : ' › stashed · ctrl+s to restore'}\n${RULE}\n❯ ${p.box}\n${RULE}\n` : '';
      return { ran: true as const, code: 0, stdout, stderr: '' };
    };
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const w = quietAtTestEnd(new FleetWatcher(withFakeClock({ ...testDeps(home, run), coord } as Deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
    await w.tick();
    seed(home, ID);
    writeFileSync(path.join(home, '.claude', 'sessions', '5001.json'), JSON.stringify({ pid: 5001, sessionId: UUID, cwd: '/w/demo', name: null,
      nameSource: null, status: 'idle', statusUpdatedAt: FAIL_AT - H, version: '2.1.332', startedAt: FAIL_AT - 24 * H }));
    const id = coord.queueDelivery(coord.insertMail({ fromId: 'lane-z-project-a', fromUuid: 'u-z', toId: ID, runId: null,
      kind: 'status', subject: 'plain mail', body: 'b', artifacts: [] }).id, ID, 'payload').id;
    const row = (): { state: string; lastGate: string | null } => coord.db.prepare('SELECT state, lastGate FROM mail_deliveries WHERE id = ?').get(id) as never;
    return { p, coord, w, id, row };
  };

  it('the Overlord\'s notice under a mail parked on it, once the session is no longer the Overlord, is left alone; the general one is typed once the box changes', async () => {
    const { p, coord, w, id, row } = await paneRig(OWN);          // nobody is designated
    expect(coord.parkDelivery(id, 'enter-ignored', OWN, FAIL_AT, FAIL_AT + 10 * MIN).changed).toBe(true);
    for (const n of [1, 2, 3]) { at(FAIL_AT + n * (10 * MIN + 1_000)); await w.sweepMail(); }
    expect(p.sent, 'no Enter, no clearing and no typing').toEqual([]);
    expect(p.box).toBe(OWN);
    expect(row()).toEqual({ state: 'queued', lastGate: 'parked' });
    p.box = '';
    for (const n of [1, 2, 3]) { at(FAIL_AT + (31 + n) * MIN); await w.sweepMail(); }
    expect(p.sent).toEqual([GENERAL, 'Enter']);
    expect(row().state).toBe('delivered');
  }, 60_000);

  it('an older general notice in the live Overlord\'s box is a draft to a different mail: set aside, the current notice sent, the old line put back and never sent', async () => {
    const { p, coord, w, row } = await paneRig(GENERAL);
    coord.designationRead = () => ({ kind: 'designated', sessionId: ID, term: 1,
      row: { bound: { sessionId: ID, generation: 'g-1' }, pending: null, term: 1, designatedTerm: 1, stopsOwed: [] } }) as never;
    await w.sweepMail();
    expect(p.sent).toEqual(['C-s', OWN, 'Enter']);
    expect(p.submitted, 'the old line is never sent').toEqual([OWN]);
    expect({ box: p.box, stash: p.stash }, 'put back').toEqual({ box: GENERAL, stash: '' });
    expect(row().state).toBe('delivered');
  }, 60_000);
});
