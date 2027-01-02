// The lanes that type a line of their own, through the real watcher: the idle nudge and the mail retry (#6005). A person's draft is
// saved, the line's first write fails, and a character or eight that match its start stand in the box. Nothing says who typed them, so
// the next pass, in this process or in a new one, submits no partial line, clears nothing, marks no unsent mail delivered, and both
// texts stay byte for byte. No lane's own policy moves: attempts, gates and the once-per-compaction rule are as they were.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Bus } from '../src/bus.js';
import { configDirFor } from '../src/config.js';
import { openCoordDb } from '../src/coord/db.js';
import { renderMailNudge, renderOperatorMessageNudge } from '../src/coord/envelope.js';
import { CoordStore } from '../src/coord/store.js';
import type { ExecResult, Runner } from '../src/exec.js';
import { NotifyLog } from '../src/notifylog.js';
import type { SessionRecord } from '../src/registry.js';
import type { Deps } from '../src/server.js';
import { transcriptPath } from '../src/transcript/resolve.js';
import { FleetWatcher, IDLE_NUDGE_SWEEP_MS, type StallTick } from '../src/watch.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { IDLE_COMPACT_NUDGE_PROMPT, MAIL_REPLAY_MS, type FleetSession } from '../../shared/api.js';
import { operatorMessageSubject } from '../../shared/operatorMessages.js';
import { testDeps, withFakeClock } from './helpers.js';
import { IDLE_TAIL, ROW, T_NOTICE, T_STOP, jsonl } from './idleNudgeFixtures.js';
import { notRun, terminal, tmux, type Terminal } from './renewalTargetWorld.js';
import { mkTmp } from './tmpHelpers.js';

const ID = 'project-a-quiet-mesa';
const UUID = 'a'.repeat(36);
const PID = 4242;
const WORKDIR = '/w/project-a';
const NOW = T_NOTICE + 90_000;
const DRAFT = 'a half typed note to the worker';
const FAILS: [string, ExecResult][] = [['never started', notRun('spawn')], ['was refused by tmux', { ...tmux(1), stderr: "can't find pane" }], ['timed out', notRun('timeout')]];

let warned: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(T_STOP - 7_200_000); warned = [];
  vi.spyOn(console, 'warn').mockImplementation((l: unknown) => { warned.push(String(l)); });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const fleetRow = { hibernatedAt: null, id: ID, wrapper: 'claude', home: '/home/u', project: 'project-a', workdir: WORKDIR, workspace: `${ID}-ws`, name: null, title: null, status: 'idle',
  statusUpdatedAt: T_NOTICE, limits: null, dialogPending: false, version: null, model: null, effort: null, ultracode: false, branch: null, ctxPct: null, paneCols: null, tasks: null, pr: null,
  archivedAt: null, archivedBytes: null, hookState: null, askSummary: null, subagents: null, background: null, lastEnd: null, graphQueries: null, graphGateDenials: null, held: null, bucket: 'idle',
  bucketSince: null, unmeasured: [], statusUnmeasured: false, lifecycle: 'running', stoppedBy: null, swapBlocked: null, stranded: null, limitWait: null, substrate: null, started: true,
  spawnState: null, ask: null, usage: null, boardProject: null, route: null, child: { kind: 'none' }, role: 'coordinator', releasedFrom: null, withCoordinator: null } as FleetSession;
const record = { hibernatedAt: null, namedByOperator: false, title: null, id: ID, wrapper: 'claude', project: 'project-a', projectEvidence: 'measured', workdir: WORKDIR, uuid: UUID, started: true,
  home: null, pool: null, lastswap: null, workspace: `${ID}-ws`, branch: null, branchEvidence: 'absent', base: null, prPhase: null, prNumber: null, prCheckedAt: null, archivedAt: null,
  archivedBytes: null, held: null, substrate: null, stopped: null, supervisedAt: null, swapBlocked: null, stranded: null, spawn: null, lastEnd: null, lifecycleUnmeasured: [], unmeasured: [],
  route: null, child: { kind: 'none' } } as SessionRecord;
const TICK: StallTick = { panePids: new Map([[ID, PID]]), records: [record], refused: new Set() };

/** One idle session on a fixture home, its terminal, and the watcher of the current process. */
async function world() {
  const home = mkTmp('ccrc-both-texts-'); mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const t = terminal();
  const run: Runner = async (cmd, args) => (args[0] === 'list-panes' ? { ...tmux(0), stdout: `${PID}\n` } : t.run(cmd, args));
  const cfg = configDirFor(testDeps(home).cfg, 'claude')!;
  const db = path.join(home, '.ccrc', 'coord.db');
  const w = { t, reg: path.join(home, '.cc-sessions'), turn: null as (() => void) | null, reading: null as (() => void) | null, idleSince: T_NOTICE, coord: null as unknown as CoordStore, watcher: null as unknown as FleetWatcher };
  const put = (file: string, text: string): void => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
  /** The session's files as they read at this moment: idle and quiet for more than a minute. */
  const idle = (): void => {
    const now = Date.now(); const reg = path.join(home, '.cc-sessions');
    for (const [k, v] of Object.entries({ wrapper: 'claude', project: 'project-a', workdir: WORKDIR, uuid: UUID, started: '1' })) put(path.join(reg, `${ID}.${k}`), v);
    put(path.join(reg, `${ID}.hookstate.json`), JSON.stringify({ v: 1, state: 'done', sessionId: UUID, pid: PID, event: null, updatedAt: now - 61_000, ask: null, subagents: [] }));
    put(path.join(reg, `${ID}.turn.json`), JSON.stringify({ v: 1, sessionId: UUID, state: 'done', event: 'Stop', at: T_STOP + 1_000, turnAt: T_STOP - 60_000, stopAt: T_STOP + 1_000,
      bg: 0, bgKinds: '', bgIds: '', err: null, restartAt: null, lostBg: 0, lostKinds: '', lostIds: '' }));
    put(path.join(cfg, 'sessions', `${PID}.json`), JSON.stringify({ pid: PID, sessionId: UUID, cwd: WORKDIR, name: null, nameSource: null, status: 'idle', statusUpdatedAt: w.idleSince,
      startedAt: T_STOP - 3_600_000, version: '2.1.303' }));
    const task = path.join(cfg, 'tasks', UUID, '1.json'); put(task, JSON.stringify({ id: '1', subject: 'Step 1', activeForm: 'Doing step 1', description: '', status: 'in_progress' }));
    utimesSync(task, now / 1000 - 600, now / 1000 - 600);
  };
  const say = (rows: readonly object[]): void => put(transcriptPath(cfg, WORKDIR, UUID), jsonl(rows));
  /** A new server process: another store over the same file, another queue, another watcher. */
  const boot = async (): Promise<void> => {
    w.coord = new CoordStore(openCoordDb(db));
    const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json')); await notifyLog.load();
    const own = testDeps(home, run); const queue = { run: <T>(id: string, fn: () => Promise<T>): Promise<T> => own.queue.run(id, () => { w.turn?.(); return fn(); }) };
    const io = { ...own.io, readFileMeasured: async (f: string) => { const read = await own.io.readFileMeasured(f); if (f === path.join(w.reg, `${ID}.uuid`)) w.reading?.(); return read; } };
    const deps = { ...own, io, queue, coord: w.coord, notifyLog, viewers: { isVisible: () => false } } as unknown as Deps;
    w.watcher = quietAtTestEnd(new FleetWatcher(withFakeClock(deps), new Bus(), 2000, path.join(home, 'state-cache.json')));
    const box = t.look; t.look = () => null; await w.watcher.tick(); t.look = box;
  };
  await boot(); vi.setSystemTime(NOW); idle(); say(IDLE_TAIL);
  const later = (ms: number): void => { vi.setSystemTime(Date.now() + ms); idle(); };
  return Object.assign(w, { boot, idle, say, later });
}
type World = Awaited<ReturnType<typeof world>>;

/** `sent`: the state a mail is left in once its line was submitted; an operator message's own line acks it. */
interface Lane { name: string; line: string; sent: string; pass: (w: World) => Promise<void>; start: (w: World) => void; row: (w: World) => { state: string; attempts: number; lastError: string | null } | null }
const mailLane = (name: string, line: string, fromId: string, subject: string, sent: string): Lane => {
  const ids = new WeakMap<Terminal, number>();
  return { name, line, sent, pass: (w) => w.watcher.sweepMail(),
    start: (w) => {
      const mail = w.coord.insertMail({ fromId, fromUuid: 'b'.repeat(36), toId: ID, runId: null, kind: 'status', subject, body: 'go', artifacts: [] });
      ids.set(w.t, w.coord.queueDelivery(mail.id, ID, 'ccrc-mail test payload').id);
    },
    row: (w) => ({ ...w.coord.db.prepare('SELECT state, attempts, lastError FROM mail_deliveries WHERE id = ?').get(ids.get(w.t)!) as { state: string; attempts: number; lastError: string | null } }) };
};
const NUDGE = mailLane('the mail notice', renderMailNudge(ID), 'project-a-sender', 'news', 'delivered');
const OPERATOR = mailLane('the operator message', renderOperatorMessageNudge(7), 'operator', operatorMessageSubject(7), 'acked');
const IDLE: Lane = { name: 'the idle nudge', line: IDLE_COMPACT_NUDGE_PROMPT, sent: '', pass: (w) => w.watcher.sweepIdleCompactNudge([fleetRow], [], TICK), start: () => {}, row: () => null };
const MAILS = [NUDGE, OPERATOR];
const count = (t: Terminal, key: string): number => t.keys.filter((k) => k === key).length;
/** `then` runs at the first look after the line's write. */
const afterLine = (t: Terminal, then: () => void): void => {
  let seen = false; t.at = (what, k) => { if (seen && what === 'look') { t.at = null; then(); } if (what === 'key' && k.length > 8) seen = true; };
};
/** A later compaction of the same session, its own once-per-compaction key. */
const compactAgain = (w: World): void => {
  const by = 4 * 3_600_000; w.idleSince = T_NOTICE + by; w.later(by - (Date.now() - NOW));
  const shift = (r: object, uuid: string): object => ({ ...r, uuid, timestamp: new Date(Date.parse((r as { timestamp: string }).timestamp) + by).toISOString() });
  w.say([...IDLE_TAIL, shift(ROW.endTurn, 'a9'), shift(ROW.stopHook, 'h9'), shift(ROW.boundary, 'b2'), shift(ROW.summary, 's2'), shift(ROW.notice, 'n2')]);
};

describe.each([...MAILS, IDLE])('$name, its first write failed over a saved draft', (lane) => {
  describe.each(FAILS)('it %s', (_f, answer) => {
    it.each([[1, 'this process'], [8, 'this process'], [1, 'a new process'], [8, 'a new process']] as const)('%d characters like its start, the next pass in %s: both texts stay', async (n, where) => {
      const w = await world(); w.t.box = DRAFT; lane.start(w); w.t.fails = { answer }; const part = lane.line.slice(0, n);
      afterLine(w.t, () => { w.t.box = part; });
      await lane.pass(w); expect([w.t.box, w.t.stash, w.t.sent]).toEqual([part, DRAFT, []]);
      expect(lane.row(w)).toEqual(lane === IDLE ? null : { state: 'queued', attempts: 1, lastError: 'type-failed' });
      const keys = [...w.t.keys]; expect(keys).toEqual(['C-s', lane.line]);
      if (where === 'a new process') await w.boot();
      w.later(lane === IDLE ? IDLE_NUDGE_SWEEP_MS : 20 * 60_000); await lane.pass(w);
      if (lane === IDLE) { expect(w.t.keys).toEqual(keys); compactAgain(w); await lane.pass(w); expect(warned.some((l) => l.includes('b2') && l.includes('stash-occupied'))).toBe(true); }
      expect(w.t.keys).toEqual(keys); expect([w.t.box, w.t.stash, w.t.sent]).toEqual([part, DRAFT, []]);
      expect(lane.row(w)).toEqual(lane === IDLE ? null : { state: 'queued', attempts: 2, lastError: 'stash-occupied' });
    });
    it('different text, the next pass: both texts stay', async () => {
      const w = await world(); w.t.box = DRAFT; lane.start(w); w.t.fails = { answer }; afterLine(w.t, () => { w.t.box = 'their own'; });
      await lane.pass(w); w.later(20 * 60_000); await lane.pass(w);
      expect(w.t.keys).toEqual(['C-s', lane.line]); expect([w.t.box, w.t.stash, w.t.sent]).toEqual(['their own', DRAFT, []]);
    });
    it('control: an empty box gets the draft back, and the retry is sent once with the draft kept', async () => {
      const w = await world(); w.t.box = DRAFT; lane.start(w); w.t.fails = { answer };
      await lane.pass(w); expect([w.t.box, w.t.stash, w.t.sent]).toEqual([DRAFT, null, []]);
      if (lane === IDLE) compactAgain(w); else w.later(20 * 60_000);
      await lane.pass(w); expect([w.t.box, w.t.stash, w.t.sent]).toEqual([DRAFT, null, [lane.line]]); expect(count(w.t, 'C-u')).toBe(0);
      if (lane !== IDLE) expect(lane.row(w)).toMatchObject({ state: lane.sent, attempts: 1 });
      if (lane !== IDLE) { w.later(60_000); await lane.pass(w); expect(w.t.sent).toEqual([lane.line]); }
    });
  });
  it('a new draft that shares its first 24 characters after the first Enter worked: no second Enter, the draft whole', async () => {
    const w = await world(); lane.start(w); const next = `${lane.line.slice(0, 24)} is what I was about to ask`; let entered = false;
    w.t.at = (what, k) => { if (entered && what === 'look') { w.t.at = null; w.t.box = next; } if (what === 'key' && k === 'Enter') entered = true; };
    await lane.pass(w); expect(count(w.t, 'Enter')).toBe(1); expect(count(w.t, 'C-u')).toBe(0); expect([w.t.box, w.t.sent]).toEqual([next, [lane.line]]);
  });
});

describe.each(MAILS)('$name, controls of the resume', (lane) => {
  it('its own whole line left by an ignored Enter is resumed: one Enter, nothing typed, delivered once', async () => {
    const w = await world(); lane.start(w); w.t.box = lane.line; await lane.pass(w);
    expect(w.t.keys).toEqual(['Enter']); expect([w.t.box, w.t.sent]).toEqual(['', [lane.line]]); expect(lane.row(w)).toEqual({ state: lane.sent, attempts: 0, lastError: null });
  });
  it.each([1, 8])('a partial line of %d characters with nothing saved is a draft: saved, one notice, given back', async (n) => {
    const w = await world(); lane.start(w); const part = lane.line.slice(0, n); w.t.box = part; await lane.pass(w);
    expect(w.t.keys).toEqual(['C-s', lane.line, 'Enter']); expect([w.t.box, w.t.stash, w.t.sent]).toEqual([part, null, [lane.line]]);
  });
  it('delivered already: the replay over a partial line and a saved draft types nothing', async () => {
    const w = await world(); lane.start(w); await lane.pass(w); w.t.box = lane.line.slice(0, 8); w.t.stash = DRAFT; const keys = [...w.t.keys];
    w.later(MAIL_REPLAY_MS + 60_000); await lane.pass(w); expect(w.t.keys).toEqual(keys); expect([w.t.box, w.t.stash]).toEqual([lane.line.slice(0, 8), DRAFT]);
  });
});

describe('the renewal\'s own request for a handover is for the conversation it was asked of (#6002)', () => {
  const ASK = mailLane('the handover request', renderMailNudge(ID), 'operator', 'handover', 'delivered');
  /** The session's generation in `state`, minted from a start of the conversation the registry names. */
  const renewing = (w: World, state: string): void => {
    const st = w.coord.insertStart({ sessionId: ID, reportId: 'r-gen', uuid: UUID, source: 'startup', model: null, rowIncarnation: null, reportedAt: 1, receivedAt: 1 });
    if (!st.ok) throw new Error('start');
    w.coord.db.prepare('INSERT INTO continuity_generations (identity, sessionId, role, term, n, state, walk, enteredAt, resumed, startId, startReportedAt, observed, mintedObservedMs) '
      + "VALUES (?, ?, 'coordinator', 1, 1, ?, ?, 1, 0, ?, 1, ?, 0)").run(ID, ID, state, state === 'active' ? null : 'live', st.id, JSON.stringify({ ms: 0, mono: 0, proc: 'p' }));
  };
  const MOMENTS: [string, (w: World, then: () => void) => void, string[]][] = [
    ['as the queue takes it', (w, then) => { w.turn = () => { w.turn = null; then(); }; }, []],
    // The registry is asked before the look (#6005): the change comes while that question is still to be asked, or at the look for a mail it is not asked for.
    ['before its first key', (w, then) => {
      const once = (): void => { w.reading = null; w.t.at = null; then(); };
      w.turn = () => { w.turn = null; w.reading = once; w.t.at = (what) => { if (what === 'look') once(); }; };
    }, []],
    ['before its first character', (w, then) => { w.t.at = (_what, k) => { if (k === 'C-s') { w.t.at = null; then(); } }; }, ['C-s', 'C-s']],
    ['before its Enter', (w, then) => { w.t.at = (_what, k) => { if (k.length > 8) { w.t.at = null; then(); } }; }, ['C-s', 'line', 'C-u', 'C-s']],
    ['before its second Enter', (w, then) => { w.t.swallow = 1; w.t.at = (_what, k) => { if (k === 'Enter') { w.t.at = null; then(); } }; }, ['C-s', 'line', 'Enter', 'C-u', 'C-s']],
  ];
  const keys = (t: Terminal): string[] => t.keys.map((k) => (k.length > 8 ? 'line' : k));
  const uuidFile = (w: World): string => path.join(w.reg, `${ID}.uuid`);
  const CHANGES: [string, (w: World) => void][] = [
    ['names another conversation', (w) => { writeFileSync(uuidFile(w), 'b'.repeat(36)); }], ['has no row for it', (w) => { rmSync(uuidFile(w)); }],
    ['cannot be read', (w) => { rmSync(uuidFile(w)); mkdirSync(uuidFile(w)); }],
  ];
  describe.each(MOMENTS)('%s', (_when, at, left) => {
    it.each(CHANGES)('the registry %s: no further key, the draft is back, the mail stays queued with no attempt counted, and is delivered once later', async (_n, change) => {
      for (const state of ['draining', 'checkpointed']) {
        const w = await world(); renewing(w, state); ASK.start(w); w.t.box = DRAFT; let hit = false;
        at(w, () => { hit = true; change(w); });
        await ASK.pass(w);
        expect(hit).toBe(true); expect(keys(w.t)).toEqual(left); expect([w.t.box, w.t.stash, w.t.sent]).toEqual([DRAFT, null, []]);
        expect(ASK.row(w)).toMatchObject({ state: 'queued', attempts: 0 }); expect(w.coord.db.prepare('SELECT lastGate FROM mail_deliveries').get()).toMatchObject({ lastGate: 'renewing' });
        rmSync(uuidFile(w), { recursive: true, force: true }); w.t.swallow = 0; w.later(600_000); await ASK.pass(w);
        expect(w.t.sent).toEqual([ASK.line]); expect(w.t.box).toBe(DRAFT); expect(ASK.row(w)).toMatchObject({ state: 'delivered' });
      }
    });
    it('control: nothing changed, and it is delivered', async () => {
      const w = await world(); renewing(w, 'checkpointed'); ASK.start(w); w.t.box = DRAFT; at(w, () => undefined);
      await ASK.pass(w); expect(w.t.sent).toEqual([ASK.line]); expect(ASK.row(w)).toMatchObject({ state: 'delivered' });
    });
    it.each<[string, Lane, string | null]>([['a mail of another sender', NUDGE, 'active'], ['the same subject while nothing renews', ASK, 'active'], ['a session with no generation', ASK, null]])(
      'control: %s is not asked about the registry', async (_n, lane, state) => {
        const w = await world(); if (state !== null) renewing(w, state); lane.start(w); w.t.box = DRAFT; at(w, () => { CHANGES[0]![1](w); });
        await lane.pass(w); expect(w.t.sent).toEqual([lane.line]); expect(lane.row(w)).toMatchObject({ state: 'delivered' });
      });
  });
});
