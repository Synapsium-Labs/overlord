// Settings plan 2026-12-13, wave S3, Tasks 2 and 3 (part 2b): the launch-profile, workspace and pane-scope doors' write decisions
// and their settings writers, over a real `CoordStore`: plain auto memory and the coordinator advisor's two entries (C3), the
// collect lane and the scope sweep (C4), and the pane scope stop (C2). Per door: the `decide<Door>Write` table (refused,
// unmeasured, moved, unchanged, write), the writer applying and recording the door's feed row, and each gate refusal the door has.
// The rig is the characterization test's (`settings-automation-characterization.test.ts`), which pins the doors themselves and
// stays unchanged. Neutral names only: this repository is public.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { Bus } from '../src/bus.js';
import { COLLECT_CAP, RECLAIM_PAUSE_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { CoordStore } from '../src/coord/store.js';
import { NO_SESSION, type GateDecision } from '../src/auth/gate.js';
import type { Runner } from '../src/exec.js';
import type { FleetIO } from '../src/io.js';
import type { FleetState } from '../src/fleetstate.js';
import { NotifyLog } from '../src/notifylog.js';
import { FleetIdentityCell } from '../src/fleetidentity.js';
import { collectLaneJournalAt, defaultCollectLaneJournalPath } from '../src/coord/collectLaneJournal.js';
import { collectLaneSignInRefusal, type CollectLaneWriteRequest } from '../src/collectLane.js';
import { decideCollectLaneSettingWrite } from '../src/collectLaneSettingDecide.js';
import { decidePlainAutoMemoryWrite } from '../src/coord/plainAutoMemoryDecide.js';
import { ADVISOR_BAD_BODY_DETAIL, decideAdvisorCapWrite, decideAdvisorChoiceWrite } from '../src/coord/coordinatorAdvisorDecide.js';
import { decideScopeSweepWrite } from '../src/coord/scopeSweepDecide.js';
import { decidePaneScopeStopWrite } from '../src/coord/paneScopeStopDecide.js';
import { notRanSentence } from '../src/unmeasured.js';
import type { Deps } from '../src/server.js';
import type { SettingWriter } from '../src/settings/ports.js';
import type { ResolvedChange } from '../../shared/settingsDoc.js';
import { DELEGATION_ADOPT_MARKER, PANE_SCOPE_STOP_LIVE_MARKER, SCOPE_SWEEP_BUSY_LIVE_MARKER } from '../../shared/switches.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (apps.length) await apps.pop()!.close();
});

const PLAIN = 'retiring.automation.plainAutoMemory';
const ADVISOR = 'retiring.automation.coordinatorAdvisor';
const ADVISOR_CAP = 'retiring.automation.coordinatorAdvisorCap';
const COLLECT = 'retiring.automation.collectLane';
const SWEEP = 'retiring.automation.scopeSweep';
const PANE = 'retiring.automation.paneScopeStop';
const ACTOR = { kind: 'operator', subject: 'device-a 0123abcd' } as unknown as RecordedActor;
const NODE_A = 'node-a';
const MEASURED_AT = 1_790_000_000_000;
const WALL = 1_790_000_100_000;
const COLLECT_CAPS: readonly string[] = ['ws-audit', 'ws-collect', COLLECT_CAP, RECLAIM_PAUSE_CAP];
const place = 'Settings › Automation';

/** Each verb's marker, and the argument that raises it. The fake runner below does what the real verb does to the file. */
const VERB_MARKERS: Readonly<Record<string, { readonly marker: string; readonly raised: string }>> = {
  'scope-sweep-busy': { marker: SCOPE_SWEEP_BUSY_LIVE_MARKER, raised: 'on' },
  'delegation-adopt': { marker: DELEGATION_ADOPT_MARKER, raised: 'on' },
  'pane-scope-stop': { marker: PANE_SCOPE_STOP_LIVE_MARKER, raised: 'live' },
};

interface RigOpts {
  authEnabled?: boolean;
  session?: boolean;
  coord?: boolean;
  names?: readonly string[];
  verbs?: readonly string[];
  /** The ccd runner underneath; absent, the recording fake that moves the verb's marker. */
  runner?: Runner;
  unlistable?: boolean;
  /** Wire the collect lane's journal and the fleet identity (the collect lane's writer needs both). */
  collect?: boolean;
  /** Runs just before the n-th (1-based) registry listing is made, so a state change lands DURING that listing and is in what it
   *  answers: how a test makes a write race its own listing. */
  beforeList?: (n: number, h: { coord: CoordStore; journal: ReturnType<typeof collectLaneJournalAt>; reg: string }) => void;
}

/** The routes of `registerCoordRoutes` on a bare Fastify, over a fixture home, and the writers it returns. */
const rig = async (o: RigOpts = {}) => {
  const home = mkTmp('ccrc-settings-writers-launch-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const n of o.names ?? []) writeFileSync(path.join(reg, n), '');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const argvs: string[][] = [];
  const fake: Runner = async (_cmd, args) => {
    argvs.push([...args]);
    const row = VERB_MARKERS[args[0] ?? ''];
    if (row !== undefined) {
      const file = path.join(reg, row.marker);
      if (args[2] === row.raised) writeFileSync(file, '');
      else rmSync(file, { force: true });
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, o.runner ?? fake);
  const cell = new FleetIdentityCell();
  expect(cell.publish(cell.epochNow(), { kind: 'known', nodeId: NODE_A, measuredAt: MEASURED_AT })).toEqual({ kind: 'published' });
  const journal = collectLaneJournalAt(defaultCollectLaneJournalPath(base.cfg.ccrcDir));
  const verbs = o.verbs ?? (o.collect === true ? COLLECT_CAPS : undefined);
  const state: FleetState | undefined = verbs === undefined ? undefined
    : { connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: [...verbs] };
  const inner: FleetIO = o.unlistable !== true ? base.io : {
    ...base.io,
    readdirMeasured: async () => ({ ok: false as const, reason: 'unreadable' as const }),
    readdir: async () => null,
  };
  const listed = { n: 0 };
  const io: FleetIO = {
    ...inner,
    readdirMeasured: async (p) => { listed.n += 1; o.beforeList?.(listed.n, { coord, journal, reg }); return inner.readdirMeasured(p); },
  };
  const deps: Deps = {
    ...base, io, notifyLog, cfg: { ...base.cfg, authEnabled: o.authEnabled ?? false },
    ...(o.coord === false ? {} : { coord }),
    ...(state === undefined ? {} : { fleetState: state }),
    ...(o.collect === true ? { fleetIdentity: cell, collectLane: { journal, bootNonce: 'boot-1' } } : {}),
  };
  const sessionAuth = (): GateDecision => (o.session === false ? NO_SESSION : { allow: true, verdict: 'ok', reason: 'session', device: null });
  const app = Fastify();
  const handle = registerCoordRoutes(app, deps, new Bus(), sessionAuth, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null }, undefined);
  apps.push(app);
  return {
    app, coord, journal, argvs, home, reg, listed, writers: handle.settingWriters,
    marker: (verb: string): string => path.join(reg, VERB_MARKERS[verb]!.marker),
  };
};

const change = (p: string, from: unknown, to: unknown): ResolvedChange => ({ path: p, from, to: { value: to } });
const writerOf = (w: ReadonlyMap<string, SettingWriter>, p: string): SettingWriter => {
  const one = w.get(p);
  if (one === undefined) throw new Error(`no writer for ${p}`);
  return one;
};
const feed = (coord: CoordStore): [string, string, string][] => coord.feedEvents(50).map((e) => [e.kind, e.title, e.body]);

// ── the map ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('registerCoordRoutes returns these doors\' writers in the same extensible map', () => {
  it('holds the three launch paths, the scope sweep and the pane scope stop; the collect lane\'s only with its journal', async () => {
    const without = await rig();
    expect([...without.writers.keys()]).toEqual(expect.arrayContaining([PLAIN, ADVISOR, ADVISOR_CAP, SWEEP, PANE]));
    expect(without.writers.has(COLLECT)).toBe(false);
    expect((await rig({ collect: true })).writers.has(COLLECT)).toBe(true);
  });
  it('is empty on a server built with no coordination store', async () => {
    expect((await rig({ coord: false })).writers.size).toBe(0);
  });
});

// ── plain auto memory ────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the plain auto memory writer', () => {
  const row = (choice: unknown) => ({ kind: 'row' as const, choice });

  it('decidePlainAutoMemoryWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, off)', () => {
    expect(decidePlainAutoMemoryWrite(null, 'ON', row('off'))).toEqual({ kind: 'refused', word: 'bad-request', detail: 'choice must be one of off, on' });
    expect(decidePlainAutoMemoryWrite(null, 'on', { kind: 'unreadable', detail: 'gone' })).toMatchObject({ kind: 'unmeasured' });
    expect(decidePlainAutoMemoryWrite(null, 'on', row('weird'))).toMatchObject({ kind: 'unmeasured' });
    expect(decidePlainAutoMemoryWrite('on', 'off', row('off'))).toMatchObject({ kind: 'moved' });
    expect(decidePlainAutoMemoryWrite(null, 'off', row('off'))).toEqual({ kind: 'unchanged' });
    expect(decidePlainAutoMemoryWrite(null, 'off', { kind: 'absent' })).toEqual({ kind: 'unchanged' });
    expect(decidePlainAutoMemoryWrite(null, 'on', row('off'))).toEqual({ kind: 'write', next: 'on' });
    expect(decidePlainAutoMemoryWrite('on', 'off', row('on'))).toEqual({ kind: 'write', next: 'off' });
  });

  it('writes the row, records the door\'s feed row naming the actor, and answers unchanged, moved and unmeasured as they are', async () => {
    const t = await rig();
    const w = writerOf(t.writers, PLAIN);
    expect(await w.check(change(PLAIN, null, 'maybe'))).toEqual({ refusal: { word: 'bad-request', detail: 'choice must be one of off, on' }, warning: null });
    expect(await w.check(change(PLAIN, null, 'on'))).toEqual({ refusal: null, warning: null });
    expect(w.stepUp(change(PLAIN, null, 'on'))).toBe(false);
    expect(await w.write(change(PLAIN, null, 'on'), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.plainAutoMemorySettings()).toEqual({ kind: 'row', choice: 'on' });
    expect(feed(t.coord)).toEqual([['coord', 'plain auto memory changed', 'auto memory for plain sessions: off -> on; by device-a 0123abcd']]);
    expect(await w.write(change(PLAIN, 'on', 'on'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await w.write(change(PLAIN, null, 'on'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(feed(t.coord)).toHaveLength(1);
    t.coord.db.exec('DROP TABLE plain_memory_settings');
    expect(await w.write(change(PLAIN, 'on', 'off'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });
});

// ── the coordinator advisor ──────────────────────────────────────────────────────────────────────────────────────────────
describe('the coordinator advisor\'s two writers', () => {
  const SCOPE = { kind: 'sessions' as const, ids: ['lane-a-project-a'] };
  const stored = { kind: 'row' as const, choice: 'opus', cap: 8, scope: SCOPE };

  it('decideAdvisorChoiceWrite and decideAdvisorCapWrite: refused, unmeasured, moved, unchanged and the whole-setting write', () => {
    expect(decideAdvisorChoiceWrite(null, 'sonnet', stored)).toEqual({ kind: 'refused', word: 'bad-request', detail: ADVISOR_BAD_BODY_DETAIL });
    expect(decideAdvisorCapWrite(null, 0, stored)).toEqual({ kind: 'refused', word: 'bad-request', detail: ADVISOR_BAD_BODY_DETAIL });
    expect(decideAdvisorCapWrite(null, 3.5, stored)).toMatchObject({ kind: 'refused' });
    expect(decideAdvisorChoiceWrite(null, 'fable', { kind: 'unreadable', detail: 'gone' })).toMatchObject({ kind: 'unmeasured' });
    expect(decideAdvisorCapWrite(null, 9, { ...stored, scope: { kind: 'sessions', ids: [] } })).toMatchObject({ kind: 'unmeasured' });
    expect(decideAdvisorChoiceWrite('off', 'fable', stored)).toMatchObject({ kind: 'moved' });
    expect(decideAdvisorCapWrite(12, 9, stored)).toMatchObject({ kind: 'moved' });
    expect(decideAdvisorChoiceWrite('opus', 'opus', stored)).toEqual({ kind: 'unchanged' });
    expect(decideAdvisorCapWrite(8, 8, stored)).toEqual({ kind: 'unchanged' });
    expect(decideAdvisorChoiceWrite(null, 'off', { kind: 'absent' })).toEqual({ kind: 'unchanged' });
    expect(decideAdvisorCapWrite(null, 12, { kind: 'absent' })).toEqual({ kind: 'unchanged' });
    // The other field and the scope are the stored ones.
    expect(decideAdvisorChoiceWrite('opus', 'fable', stored)).toEqual({ kind: 'write', next: { choice: 'fable', cap: 8, scope: SCOPE } });
    expect(decideAdvisorCapWrite(8, 20, stored)).toEqual({ kind: 'write', next: { choice: 'opus', cap: 20, scope: SCOPE } });
    expect(decideAdvisorCapWrite(null, 20, { kind: 'absent' })).toEqual({ kind: 'write', next: { choice: 'off', cap: 20, scope: { kind: 'all' } } });
  });

  it('each writer keeps the other field and the scope, and records one feed row naming both sides and the actor', async () => {
    const t = await rig();
    t.coord.setCoordinatorAdvisor({ choice: 'opus', cap: 8, scope: SCOPE }, 1);
    expect(await writerOf(t.writers, ADVISOR).write(change(ADVISOR, 'opus', 'fable'), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.coordinatorAdvisorSettings()).toMatchObject({ kind: 'row', choice: 'fable', cap: 8, scope: SCOPE });
    expect(await writerOf(t.writers, ADVISOR_CAP).write(change(ADVISOR_CAP, 8, 20), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.coordinatorAdvisorSettings()).toMatchObject({ kind: 'row', choice: 'fable', cap: 20, scope: SCOPE });
    expect(feed(t.coord)).toEqual([
      ['coord', 'coordinator advisor changed', 'coordinator advisor: opus, cap 8, lane-a-project-a -> fable, cap 8, lane-a-project-a; by device-a 0123abcd'],
      ['coord', 'coordinator advisor changed', 'coordinator advisor: fable, cap 8, lane-a-project-a -> fable, cap 20, lane-a-project-a; by device-a 0123abcd'],
    ]);
    expect(await writerOf(t.writers, ADVISOR).write(change(ADVISOR, 'fable', 'fable'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await writerOf(t.writers, ADVISOR_CAP).write(change(ADVISOR_CAP, 8, 21), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(feed(t.coord)).toHaveLength(2);
  });

  it('a lost row is written from the defaults; the checks refuse a bad word or cap with the door\'s one detail; asks no step-up', async () => {
    const t = await rig();
    t.coord.db.exec('DELETE FROM advisor_settings');
    expect(await writerOf(t.writers, ADVISOR_CAP).write(change(ADVISOR_CAP, null, 30), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.coordinatorAdvisorSettings()).toMatchObject({ kind: 'row', choice: 'off', cap: 30, scope: { kind: 'all' } });
    expect((await writerOf(t.writers, ADVISOR).check(change(ADVISOR, null, 'sonnet'))).refusal).toEqual({ word: 'bad-request', detail: ADVISOR_BAD_BODY_DETAIL });
    expect((await writerOf(t.writers, ADVISOR_CAP).check(change(ADVISOR_CAP, null, 201))).refusal).toEqual({ word: 'bad-request', detail: ADVISOR_BAD_BODY_DETAIL });
    expect((await writerOf(t.writers, ADVISOR_CAP).check(change(ADVISOR_CAP, null, 200))).refusal).toBeNull();
    expect(writerOf(t.writers, ADVISOR).stepUp(change(ADVISOR, null, 'opus'))).toBe(false);
  });

  it('a stored setting that cannot be read or holds a word this build does not know is unmeasured, and nothing is written over it', async () => {
    const t = await rig();
    t.coord.db.exec("UPDATE advisor_settings SET choice = 'sonnet'");
    expect(await writerOf(t.writers, ADVISOR).write(change(ADVISOR, null, 'opus'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(await writerOf(t.writers, ADVISOR_CAP).write(change(ADVISOR_CAP, null, 9), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    t.coord.db.exec('DROP TABLE advisor_settings');
    expect(await writerOf(t.writers, ADVISOR).write(change(ADVISOR, null, 'opus'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── the collect lane ─────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the collect lane\'s writer', () => {
  const storeWrite = (t: Awaited<ReturnType<typeof rig>>, req: CollectLaneWriteRequest): void => {
    const w = t.coord.setCollectLane(req, WALL, t.journal);
    expect(w.kind, w.kind === 'refused' ? `${w.code}: ${w.detail}` : w.kind).toBe('written');
  };
  const retire = (t: Awaited<ReturnType<typeof rig>>): void =>
    storeWrite(t, { kind: 'retire', expected: t.coord.collectLaneRow(), expectedJournal: t.journal.read() });
  const live = (t: Awaited<ReturnType<typeof rig>>): void =>
    storeWrite(t, { kind: 'live', fleetNodeId: NODE_A, expected: t.coord.collectLaneRow(), expectedJournal: t.journal.read() });
  const rowOf = (choice: unknown) => ({ kind: 'row' as const, row: { choice, fleetNodeId: null, markerRetiredAt: null, generation: 0n, updatedAt: 0n } });

  it('collectLaneSignInRefusal: only a live choice from a caller that is not signed in is refused', () => {
    expect(collectLaneSignInRefusal('live', false)).toBe('sign-in-unarmed');
    expect(collectLaneSignInRefusal('live', true)).toBeNull();
    expect(collectLaneSignInRefusal('off', false)).toBeNull();
    expect(collectLaneSignInRefusal('off', true)).toBeNull();
  });

  it('decideCollectLaneSettingWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, off)', () => {
    expect(decideCollectLaneSettingWrite(null, 'LIVE', rowOf('off'))).toEqual({ kind: 'refused', word: 'bad-request', detail: 'choice must be off or live' });
    expect(decideCollectLaneSettingWrite(null, 'off', { kind: 'absent' })).toMatchObject({ kind: 'unmeasured' });
    expect(decideCollectLaneSettingWrite(null, 'off', { kind: 'unreadable', detail: 'gone' })).toMatchObject({ kind: 'unmeasured' });
    expect(decideCollectLaneSettingWrite(null, 'off', rowOf(7))).toMatchObject({ kind: 'unmeasured' });
    expect(decideCollectLaneSettingWrite('live', 'off', rowOf('off'))).toMatchObject({ kind: 'moved' });
    expect(decideCollectLaneSettingWrite(null, 'off', rowOf('off'))).toEqual({ kind: 'unchanged' });
    expect(decideCollectLaneSettingWrite('live', 'live', rowOf('live'))).toEqual({ kind: 'unchanged' });
    expect(decideCollectLaneSettingWrite(null, 'live', rowOf('off'))).toEqual({ kind: 'write', choice: 'live' });
    expect(decideCollectLaneSettingWrite('live', 'off', rowOf('live'))).toEqual({ kind: 'write', choice: 'off' });
  });

  it('`live` while sign-in is dark is refused sign-in-unarmed from the check and the write, and nothing is written', async () => {
    const t = await rig({ collect: true });
    retire(t);
    const before = t.coord.collectLaneRow();
    const w = writerOf(t.writers, COLLECT);
    const detail = 'turning the temp root collector live needs a signed-in operator; arm sign-in first';
    expect((await w.check(change(COLLECT, null, 'live'))).refusal).toEqual({ word: 'sign-in-unarmed', detail });
    expect(await w.write(change(COLLECT, null, 'live'), ACTOR)).toEqual({ kind: 'refused', word: 'sign-in-unarmed', detail });
    expect(t.coord.collectLaneRow()).toEqual(before);
    expect(feed(t.coord)).toEqual([]);
    expect(w.stepUp(change(COLLECT, null, 'live'))).toBe(false);
  });

  it('`live` signed in is refused confirm-required, naming the card, from the check and the write: it never supplies a key', async () => {
    const t = await rig({ collect: true, authEnabled: true });
    retire(t);
    const before = t.coord.collectLaneRow();
    const w = writerOf(t.writers, COLLECT);
    const refusal = (await w.check(change(COLLECT, null, 'live'))).refusal;
    expect(refusal).toMatchObject({ word: 'confirm-required' });
    expect(refusal!.detail).toContain(place);
    expect(await w.write(change(COLLECT, null, 'live'), ACTOR)).toMatchObject({ kind: 'refused', word: 'confirm-required' });
    expect(t.coord.collectLaneRow()).toEqual(before);
    expect(feed(t.coord)).toEqual([]);
  });

  it('`live` is refused the door\'s own state-unmeasurable when its row cannot be measured', async () => {
    const t = await rig({ collect: true, authEnabled: true });
    t.coord.db.exec('DELETE FROM collect_lane_settings');
    const w = writerOf(t.writers, COLLECT);
    expect((await w.check(change(COLLECT, null, 'live'))).refusal).toMatchObject({ word: 'state-unmeasurable' });
    expect(await w.write(change(COLLECT, null, 'off'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('`off` past the latch applies and records the door\'s feed row; `off` again is unchanged; a stale from is moved', async () => {
    const t = await rig({ collect: true });
    retire(t);
    live(t);
    const w = writerOf(t.writers, COLLECT);
    expect((await w.check(change(COLLECT, 'live', 'off'))).refusal).toBeNull();
    expect(await w.write(change(COLLECT, 'off', 'off'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(change(COLLECT, 'live', 'off'), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.collectLaneRow()).toMatchObject({ kind: 'row', row: { choice: 'off', fleetNodeId: null } });
    expect(feed(t.coord)).toEqual([['coord', 'temp root collector setting changed',
      'choice live for fleet node node-a → off (generation 3); by device-a 0123abcd']]);
    expect(await w.write(change(COLLECT, 'off', 'off'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(feed(t.coord)).toHaveLength(1);
    expect((await w.check(change(COLLECT, null, 'maybe'))).refusal).toEqual({ word: 'bad-request', detail: 'choice must be off or live' });
  });

  it('`off` while the legacy marker still controls (the latch unset) is refused marker-still-controls, in the door\'s word', async () => {
    const t = await rig({ collect: true });
    // A stored `live` row that never retired its latch: `off` is a change, and the latch refuses it.
    live(t);
    const w = writerOf(t.writers, COLLECT);
    expect((await w.check(change(COLLECT, 'live', 'off'))).refusal).toEqual({ word: 'marker-still-controls', detail: 'marker-still-controls' });
    expect(await w.write(change(COLLECT, 'live', 'off'), ACTOR)).toMatchObject({ kind: 'refused', word: 'marker-still-controls' });
    expect(feed(t.coord)).toEqual([]);
  });

  it('the marker arm is the verdict\'s own: the store is never asked, and the detail is the door\'s word, not the store\'s', async () => {
    const t = await rig({ collect: true });
    live(t);
    const asked = vi.spyOn(t.coord, 'setCollectLane');
    // The store's own refusal carries its own detail; only the verdict's marker arm answers the bare word.
    expect(await writerOf(t.writers, COLLECT).write(change(COLLECT, 'live', 'off'), ACTOR))
      .toEqual({ kind: 'refused', word: 'marker-still-controls', detail: 'marker-still-controls' });
    expect(asked).not.toHaveBeenCalled();
  });

  it('a write that could not begin, or that the re-read does not prove, is unmeasured with the act\'s reason: never refused, never applied', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = await rig({ collect: true });
    retire(t);
    live(t);
    const w = writerOf(t.writers, COLLECT);
    const spy = vi.spyOn(t.coord, 'setCollectLane').mockImplementationOnce(() => { throw new Error('database is locked'); });
    expect(await w.write(change(COLLECT, 'live', 'off'), ACTOR)).toEqual({ kind: 'unmeasured', why: 'the write could not begin' });
    spy.mockImplementationOnce(() => ({ kind: 'unchanged' }) as unknown as ReturnType<CoordStore['setCollectLane']>);
    expect(await w.write(change(COLLECT, 'live', 'off'), ACTOR))
      .toEqual({ kind: 'unmeasured', why: 'the re-read after the write does not show the requested state' });
    expect(t.coord.collectLaneRow()).toMatchObject({ kind: 'row', row: { choice: 'live' } });
    expect(feed(t.coord)).toEqual([]);
  });

  it('a row that changes during the one listing is moved, and nothing is written over it (one read of the row decides and writes)', async () => {
    let after: unknown = null;
    const t = await rig({
      collect: true,
      beforeList: (n, h) => {
        if (n === 1) { h.coord.setCollectLane({ kind: 'off' }, WALL, h.journal); after = h.coord.collectLaneRow(); }
      },
    });
    retire(t);
    live(t);
    const asked = vi.spyOn(t.coord, 'setCollectLane');
    expect(await writerOf(t.writers, COLLECT).write(change(COLLECT, 'live', 'off'), ACTOR)).toMatchObject({ kind: 'moved' });
    // The test's own change through the hook is the only write: the writer asked the store for none.
    expect(asked).toHaveBeenCalledTimes(1);
    expect(t.coord.collectLaneRow()).toEqual(after);
    expect(feed(t.coord)).toEqual([]);
    expect(t.listed.n).toBe(1);
  });
});

// ── the scope sweep ──────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the scope sweep\'s writer', () => {
  it('decideScopeSweepWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, false)', () => {
    expect(decideScopeSweepWrite(null, 'yes', 'clear')).toEqual({ kind: 'refused', word: 'bad-request', detail: 'the body is {on: boolean} and nothing else' });
    expect(decideScopeSweepWrite(null, true, 'unmeasurable')).toMatchObject({ kind: 'unmeasured' });
    expect(decideScopeSweepWrite(true, false, 'clear')).toMatchObject({ kind: 'moved' });
    expect(decideScopeSweepWrite(null, false, 'clear')).toEqual({ kind: 'unchanged' });
    expect(decideScopeSweepWrite(true, true, 'set')).toEqual({ kind: 'unchanged' });
    expect(decideScopeSweepWrite(null, true, 'clear')).toEqual({ kind: 'write', on: true });
    expect(decideScopeSweepWrite(true, false, 'set')).toEqual({ kind: 'write', on: false });
  });

  it('runs the door\'s verb, re-measures the marker, answers applied, and records the door\'s feed row naming the actor', async () => {
    const t = await rig({ verbs: ['scope-sweep-busy'] });
    const w = writerOf(t.writers, SWEEP);
    expect(await w.check(change(SWEEP, null, true))).toEqual({ refusal: null, warning: null });
    expect(await w.write(change(SWEEP, null, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(existsSync(t.marker('scope-sweep-busy'))).toBe(true);
    expect(t.argvs).toEqual([['scope-sweep-busy', '--state', 'on']]);
    expect(feed(t.coord)).toEqual([['coord', 'scope sweep busy arm changed', "stopping a dead session's busy scopes: clear -> set; by device-a 0123abcd"]]);
    expect(await w.write(change(SWEEP, true, true), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await w.write(change(SWEEP, null, true), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(change(SWEEP, true, false), ACTOR)).toEqual({ kind: 'applied' });
    expect(existsSync(t.marker('scope-sweep-busy'))).toBe(false);
  });

  it('lists the registry twice for a write (the act\'s before and after), never a third time for the moved check', async () => {
    const t = await rig({ verbs: ['scope-sweep-busy'] });
    expect(await writerOf(t.writers, SWEEP).write(change(SWEEP, null, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.listed.n).toBe(2);
  });

  it('a marker that changes during the act\'s listing is moved, and the verb never runs (the guard asks that listing, right before it)', async () => {
    const t = await rig({
      verbs: ['scope-sweep-busy'],
      beforeList: (n, h) => { if (n === 1) writeFileSync(path.join(h.reg, SCOPE_SWEEP_BUSY_LIVE_MARKER), ''); },
    });
    expect(await writerOf(t.writers, SWEEP).write(change(SWEEP, null, true), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(t.argvs).toEqual([]);
    expect(feed(t.coord)).toEqual([]);
    expect(t.listed.n).toBe(1);
  });

  it('a verb that ran and did not move the marker is unmeasured, never applied', async () => {
    const t = await rig({ verbs: ['scope-sweep-busy'], runner: async () => ({ ran: true, code: 0, stdout: '', stderr: '' }) });
    const r = await writerOf(t.writers, SWEEP).write(change(SWEEP, null, true), ACTOR);
    expect(r).toMatchObject({ kind: 'unmeasured' });
    expect(feed(t.coord)).toEqual([]);
  });

  it('a fleet whose ccd lists no scope-sweep-busy is refused unsupported from the check and the write; nothing runs', async () => {
    const t = await rig({ verbs: ['coord-pause'] });
    const w = writerOf(t.writers, SWEEP);
    expect((await w.check(change(SWEEP, null, true))).refusal).toEqual({ word: 'unsupported', detail: 'unsupported' });
    expect(await w.write(change(SWEEP, null, true), ACTOR)).toEqual({ kind: 'refused', word: 'unsupported', detail: 'unsupported' });
    expect(t.argvs).toEqual([]);
    expect((await w.check(change(SWEEP, null, 'on'))).refusal).toEqual({ word: 'bad-request', detail: 'the body is {on: boolean} and nothing else' });
  });

  it('a verb that never ran answers its own reason; one that failed answers its stderr; a registry that will not list is unmeasured', async () => {
    const notRan = await rig({ verbs: ['scope-sweep-busy'], runner: async () => ({ ran: false, reason: 'transport', detail: 'the link dropped', code: 1, stdout: '', stderr: 'forged' }) });
    expect(await writerOf(notRan.writers, SWEEP).write(change(SWEEP, null, true), ACTOR)).toEqual({ kind: 'refused', word: 'fleetFailed',
      detail: notRanSentence('ccd scope-sweep-busy', { ran: false, reason: 'transport', detail: 'the link dropped' }) });
    const failed = await rig({ verbs: ['scope-sweep-busy'], runner: async () => ({ ran: true, code: 1, stdout: '', stderr: 'could not raise' }) });
    expect(await writerOf(failed.writers, SWEEP).write(change(SWEEP, null, true), ACTOR)).toEqual({ kind: 'refused', word: 'fleetFailed', detail: 'could not raise' });
    const dark = await rig({ verbs: ['scope-sweep-busy'], unlistable: true });
    expect(await writerOf(dark.writers, SWEEP).write(change(SWEEP, null, true), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(dark.argvs).toEqual([]);
  });
});

// ── the pane scope stop ──────────────────────────────────────────────────────────────────────────────────────────────────
describe('the pane scope stop\'s writer', () => {
  it('decidePaneScopeStopWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, shadow)', () => {
    expect(decidePaneScopeStopWrite(null, 'on', 'clear')).toEqual({ kind: 'refused', word: 'bad-request', detail: 'bad-request' });
    expect(decidePaneScopeStopWrite(null, 'live', 'unmeasurable')).toMatchObject({ kind: 'unmeasured' });
    expect(decidePaneScopeStopWrite('live', 'shadow', 'clear')).toMatchObject({ kind: 'moved' });
    expect(decidePaneScopeStopWrite(null, 'shadow', 'clear')).toEqual({ kind: 'unchanged' });
    expect(decidePaneScopeStopWrite('live', 'live', 'set')).toEqual({ kind: 'unchanged' });
    expect(decidePaneScopeStopWrite(null, 'live', 'clear')).toEqual({ kind: 'write', state: 'live' });
    expect(decidePaneScopeStopWrite('live', 'shadow', 'set')).toEqual({ kind: 'write', state: 'shadow' });
  });

  it('runs the door\'s verb and answers applied only once the registry listing shows the requested state; it records no feed row', async () => {
    const t = await rig({ verbs: ['pane-scope-stop'] });
    const w = writerOf(t.writers, PANE);
    expect(await w.check(change(PANE, null, 'live'))).toEqual({ refusal: null, warning: null });
    expect(w.stepUp(change(PANE, null, 'live'))).toBe(false);
    expect(await w.write(change(PANE, null, 'live'), ACTOR)).toEqual({ kind: 'applied' });
    expect(existsSync(t.marker('pane-scope-stop'))).toBe(true);
    expect(await w.write(change(PANE, 'live', 'live'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await w.write(change(PANE, null, 'live'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(change(PANE, 'live', 'shadow'), ACTOR)).toEqual({ kind: 'applied' });
    expect(existsSync(t.marker('pane-scope-stop'))).toBe(false);
    expect(t.argvs).toEqual([['pane-scope-stop', '--state', 'live'], ['pane-scope-stop', '--state', 'shadow']]);
    expect(feed(t.coord)).toEqual([]);
  });

  it('to live answers unmeasured until the marker is measured: a verb that ran and moved nothing, or a registry that will not list', async () => {
    const still = await rig({ verbs: ['pane-scope-stop'], runner: async () => ({ ran: true, code: 0, stdout: '', stderr: '' }) });
    expect(await writerOf(still.writers, PANE).write(change(PANE, null, 'live'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(existsSync(still.marker('pane-scope-stop'))).toBe(false);
    const dark = await rig({ verbs: ['pane-scope-stop'], unlistable: true });
    expect(await writerOf(dark.writers, PANE).write(change(PANE, null, 'live'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    expect(dark.argvs).toEqual([]);
  });

  it('a fleet whose ccd lists no pane-scope-stop is refused unsupported, the door\'s word; a bad state is bad-request; nothing runs', async () => {
    const t = await rig({ verbs: ['coord-pause'] });
    const w = writerOf(t.writers, PANE);
    expect((await w.check(change(PANE, null, 'live'))).refusal).toEqual({ word: 'unsupported', detail: 'unsupported' });
    expect(await w.write(change(PANE, null, 'live'), ACTOR)).toEqual({ kind: 'refused', word: 'unsupported', detail: 'unsupported' });
    expect((await w.check(change(PANE, null, 'on'))).refusal).toEqual({ word: 'bad-request', detail: 'bad-request' });
    expect(t.argvs).toEqual([]);
  });

  it('a verb that never ran answers its own reason; one that failed answers its stderr', async () => {
    const notRan = await rig({ verbs: ['pane-scope-stop'], runner: async () => ({ ran: false, reason: 'transport', detail: 'the link dropped', code: 1, stdout: '', stderr: 'forged' }) });
    expect(await writerOf(notRan.writers, PANE).write(change(PANE, null, 'live'), ACTOR)).toEqual({ kind: 'refused', word: 'fleetFailed',
      detail: notRanSentence('ccd pane-scope-stop', { ran: false, reason: 'transport', detail: 'the link dropped' }) });
    const failed = await rig({ verbs: ['pane-scope-stop'], names: [PANE_SCOPE_STOP_LIVE_MARKER], runner: async () => ({ ran: true, code: 1, stdout: '', stderr: 'could not lower' }) });
    expect(await writerOf(failed.writers, PANE).write(change(PANE, 'live', 'shadow'), ACTOR)).toEqual({ kind: 'refused', word: 'fleetFailed', detail: 'could not lower' });
  });
});
