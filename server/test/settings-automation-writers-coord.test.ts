// Settings plan 2026-12-13, wave S3, Tasks 2 and 3 (part 2a): the coordination doors' write decisions and their settings writers,
// over a real `CoordStore`: the stall watch's level, dispatch abandon, run close (three groups), delegation adopt, the workers cap
// and the Shadow lanes rows. Per door: the `decide<Door>Write` table (refused, unmeasured, moved, unchanged, write), the writer
// applying and recording the door's feed row, and each gate refusal the door has. The rig is the characterization test's
// (`settings-automation-characterization.test.ts`), which pins the doors themselves and stays unchanged. Neutral names only: this
// repository is public.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { Bus } from '../src/bus.js';
import { LEASE_AUDIT_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { CoordStore } from '../src/coord/store.js';
import { NO_SESSION, type GateDecision } from '../src/auth/gate.js';
import type { Runner } from '../src/exec.js';
import type { FleetIO } from '../src/io.js';
import type { FleetState } from '../src/fleetstate.js';
import { NotifyLog } from '../src/notifylog.js';
import { coordSettingWriters, type CoordSettingActDeps } from '../src/coord/coordSettingActs.js';
import { decideCapsWrite, decideLaneArmWrite, decideStallLevelWrite } from '../src/coord/coordSettingWriteDecide.js';
import { decideDelegationAdoptWrite } from '../src/coord/delegationAdoptDecide.js';
import { decideDispatchAbandonWrite } from '../src/coord/dispatchAbandonDecide.js';
import { decideRunCloseWrite } from '../src/coord/runCloseDecide.js';
import { laneArmRowViewOf } from '../src/coord/laneArm.js';
import { LANE_ARM_DEGRADED, laneArmVerdictOf } from '../src/coord/laneArmAnswer.js';
import { capNowOf } from '../src/coord/caps.js';
import type { Deps } from '../src/server.js';
import type { SettingWriter } from '../src/settings/ports.js';
import { notRanSentence } from '../src/unmeasured.js';
import type { ResolvedChange } from '../../shared/settingsDoc.js';
import { COORDINATOR_PAUSE_MARKER, DELEGATION_ADOPT_MARKER } from '../../shared/switches.js';
import { LANE_ARM_TEXT } from '../../shared/lane-arm.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (apps.length) await apps.pop()!.close();
});

const STALL = 'retiring.automation.stallWatch';
const ABANDON = 'retiring.automation.dispatchAbandon';
const RUN_CLOSE = 'retiring.automation.runClose';
const ADOPT = 'retiring.automation.delegationAdopt';
const CAP = 'fleet.workersCap';
const LANE = 'retiring.lanes.roster-card';
const ACTOR = { kind: 'operator', subject: 'device-a 0123abcd' } as unknown as RecordedActor;
const BOTH = ['delegation-adopt', LEASE_AUDIT_CAP];
const place = 'Settings › Automation';

interface RigOpts {
  authEnabled?: boolean;
  session?: boolean;
  coord?: boolean;
  names?: readonly string[];
  verbs?: readonly string[];
  runner?: Runner;
  unlistable?: boolean;
}

/** The routes of `registerCoordRoutes` on a bare Fastify, over a fixture home, and the writers it returns. */
const rig = async (o: RigOpts = {}) => {
  const home = mkTmp('ccrc-settings-writers-coord-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const n of o.names ?? []) writeFileSync(path.join(reg, n), '');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const argvs: string[][] = [];
  /** A runner that does what the real verb does to the file: raises or clears the delegation marker. */
  const moving: Runner = async (_cmd, args) => {
    argvs.push([...args]);
    if (args[0] === 'delegation-adopt') {
      const file = path.join(reg, DELEGATION_ADOPT_MARKER);
      if (args[2] === 'on') writeFileSync(file, ''); else rmSync(file, { force: true });
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, o.runner ?? moving);
  const state: FleetState | undefined = o.verbs === undefined ? undefined
    : { connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: [...o.verbs] };
  const plain: FleetIO = o.unlistable !== true ? base.io : {
    ...base.io,
    readdirMeasured: async () => ({ ok: false as const, reason: 'unreadable' as const }),
    readdir: async () => null,
  };
  /** A registry listing that runs `hooks.onList` (the listing's call number, from 1) BEFORE it resolves: the window in which the
   *  row can change under a writer, which is the race the settings writers must not lose. */
  const hooks: { onList: ((n: number) => void) | null; listings: number } = { onList: null, listings: 0 };
  const listed = (): void => { hooks.listings++; hooks.onList?.(hooks.listings); };
  const io: FleetIO = {
    ...plain,
    readdir: async (...a: Parameters<FleetIO['readdir']>) => { listed(); return plain.readdir(...a); },
    readdirMeasured: async (...a: Parameters<FleetIO['readdirMeasured']>) => { listed(); return plain.readdirMeasured(...a); },
  };
  const deps: Deps = {
    ...base, io, notifyLog, cfg: { ...base.cfg, authEnabled: o.authEnabled ?? false },
    ...(o.coord === false ? {} : { coord }),
    ...(state === undefined ? {} : { fleetState: state }),
  };
  const sessionAuth = (): GateDecision => (o.session === false ? NO_SESSION : { allow: true, verdict: 'ok', reason: 'session', device: null });
  const app = Fastify();
  const handle = registerCoordRoutes(app, deps, new Bus(), sessionAuth, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null }, undefined);
  apps.push(app);
  return { app, coord, argvs, home, reg, deps, hooks, writers: handle.settingWriters, marker: path.join(reg, DELEGATION_ADOPT_MARKER) };
};

const change = (p: string, from: unknown, to: unknown): ResolvedChange => ({ path: p, from, to: { value: to } });
const clear = (p: string, from: unknown): ResolvedChange => ({ path: p, from, to: { clear: true } });
const writerOf = (w: ReadonlyMap<string, SettingWriter>, p: string): SettingWriter => {
  const key = p.startsWith('retiring.lanes.') ? 'retiring.lanes.<row>' : p;
  const one = w.get(key);
  if (one === undefined) throw new Error(`no writer for ${key}`);
  return one;
};
const feed = (coord: CoordStore): [string, string, string][] => coord.feedEvents(50).map((e) => [e.kind, e.title, e.body]);

// ── the map ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('registerCoordRoutes returns the six doors\' writers in one extensible map', () => {
  it('holds the eight catalogue paths, a pattern path for the Shadow lanes rows, and takes a later group\'s writers', async () => {
    const t = await rig();
    // The map holds every later group's writers too (`settings-automation-writers-launch.test.ts` pins those): this group's eight
    // are present, whatever else the map carries.
    expect([...t.writers.keys()]).toEqual(expect.arrayContaining([ABANDON, ADOPT, CAP, 'retiring.lanes.<row>', `${RUN_CLOSE}.claimantCrashed`,
      `${RUN_CLOSE}.claimantGone`, `${RUN_CLOSE}.neverStarted`, STALL]));
    t.writers.set('later.group', t.writers.get(STALL)!);
    expect(t.writers.has('later.group')).toBe(true);
  });
  it('is empty on a server built with no coordination store', async () => {
    expect((await rig({ coord: false })).writers.size).toBe(0);
  });
});

// ── stall watch ──────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the stall watch\'s level writer', () => {
  const row = (level: unknown) => ({ kind: 'row' as const, row: { level, quietMs: null, updatedAt: 5 } });

  it('decideStallLevelWrite: refused, unmeasured, moved, unchanged and the write (a null from is the switch row\'s default)', () => {
    expect(decideStallLevelWrite(null, 'loud', row('follow'))).toEqual({ kind: 'refused', word: 'bad-request', detail: 'level must be follow or one of off, log, check, alert, deliver, all' });
    expect(decideStallLevelWrite(null, 'off', { kind: 'unreadable', detail: 'no table' })).toEqual({ kind: 'unmeasured', why: 'no table' });
    expect(decideStallLevelWrite('log', 'off', row('follow'))).toMatchObject({ kind: 'moved' });
    expect(decideStallLevelWrite(null, 'follow', row('follow'))).toEqual({ kind: 'unchanged' });
    expect(decideStallLevelWrite(null, 'follow', { kind: 'absent' })).toEqual({ kind: 'unchanged' });
    expect(decideStallLevelWrite(null, 'off', row('follow'))).toEqual({ kind: 'write', patch: { level: 'off' } });
    expect(decideStallLevelWrite('log', 'off', row('log'))).toEqual({ kind: 'write', patch: { level: 'off' } });
  });

  it('writes a level that turns no stage on and records the door\'s feed row naming the actor', async () => {
    const t = await rig();
    const w = writerOf(t.writers, STALL);
    expect(await w.check(change(STALL, null, 'off'))).toEqual({ refusal: null, warning: null });
    expect(w.stepUp(change(STALL, null, 'off'))).toBe(false);
    expect(await w.write(change(STALL, null, 'off'), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.stallSettings()).toMatchObject({ kind: 'row', row: { level: 'off' } });
    expect(feed(t.coord)).toEqual([['coord', 'stall watch changed', "level: Follow the fleet box's files → Off; by device-a 0123abcd"]]);
    expect(await w.write(change(STALL, 'off', 'off'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await w.write(change(STALL, 'log', 'off'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(feed(t.coord)).toHaveLength(1);
  });

  it('refuses confirm-required from its check, naming the card, whenever the door would answer its 409; and never supplies a key', async () => {
    const t = await rig();
    const w = writerOf(t.writers, STALL);
    const refusal = (await w.check(change(STALL, null, 'check'))).refusal;
    expect(refusal).toMatchObject({ word: 'confirm-required' });
    expect(refusal!.detail).toContain(place);
    // Past a stale check the write refuses the same and writes nothing.
    expect(await w.write(change(STALL, null, 'check'), ACTOR)).toMatchObject({ kind: 'refused', word: 'confirm-required' });
    expect(t.coord.stallSettings()).toMatchObject({ kind: 'row', row: { level: 'follow' } });
    expect(feed(t.coord)).toEqual([]);
    expect((await w.check(change(STALL, null, 'loud'))).refusal).toEqual({ word: 'bad-request', detail: 'level must be follow or one of off, log, check, alert, deliver, all' });
  });

  it('a registry that will not list needs a confirm for any level; a row that cannot be read is unmeasured', async () => {
    const t = await rig({ unlistable: true });
    const w = writerOf(t.writers, STALL);
    expect((await w.check(change(STALL, null, 'off'))).refusal).toMatchObject({ word: 'confirm-required' });
    t.coord.db.exec('DROP TABLE stall_settings');
    expect(await w.check(change(STALL, null, 'off'))).toEqual({ refusal: null, warning: null });
    expect(await w.write(change(STALL, null, 'off'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('a row that changes while the registry lists is moved and is not written over (the moved check follows the listing)', async () => {
    const t = await rig();
    t.hooks.onList = () => { t.coord.setStallSettings({ level: 'log' }, 9, t.coord.stallSettings()); };
    expect(await writerOf(t.writers, STALL).write(change(STALL, null, 'off'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(t.coord.stallSettings()).toMatchObject({ kind: 'row', row: { level: 'log', updatedAt: 9n } });
    expect(feed(t.coord)).toEqual([]);
  });

  it('a compare-and-set conflict answers moved at once and is never retried (the door\'s own two-pass loop is not the writer\'s)', async () => {
    const t = await rig();
    const set = vi.spyOn(t.coord, 'setStallSettings').mockImplementation(() => ({ kind: 'conflict', before: t.coord.stallSettings() }));
    expect(await writerOf(t.writers, STALL).write(change(STALL, null, 'off'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(set).toHaveBeenCalledTimes(1);
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── dispatch abandon ─────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the dispatch abandon writer', () => {
  const row = (choice: unknown) => ({ kind: 'row' as const, choice, updatedAt: 5 });

  it('decideDispatchAbandonWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, on)', () => {
    expect(decideDispatchAbandonWrite(null, 'ON', row('on'))).toEqual({ kind: 'refused', word: 'bad-request', detail: "the body is {choice:'on'|'off'} and nothing else" });
    expect(decideDispatchAbandonWrite(null, 'off', { kind: 'unreadable', detail: 'gone' })).toEqual({ kind: 'unmeasured', why: 'gone' });
    expect(decideDispatchAbandonWrite('off', 'on', row('on'))).toMatchObject({ kind: 'moved' });
    expect(decideDispatchAbandonWrite(null, 'on', row('on'))).toEqual({ kind: 'unchanged' });
    expect(decideDispatchAbandonWrite(null, 'on', { kind: 'absent' })).toEqual({ kind: 'unchanged' });
    expect(decideDispatchAbandonWrite(null, 'off', row('on'))).toEqual({ kind: 'write', next: 'off' });
    expect(decideDispatchAbandonWrite('off', 'on', row('off'))).toEqual({ kind: 'write', next: 'on' });
  });

  it('writes the row, records the door\'s feed row, and answers unchanged, moved and unmeasured as they are', async () => {
    const t = await rig();
    const w = writerOf(t.writers, ABANDON);
    expect(await w.check(change(ABANDON, null, 'maybe'))).toEqual({ refusal: { word: 'bad-request', detail: "the body is {choice:'on'|'off'} and nothing else" }, warning: null });
    expect(await w.write(change(ABANDON, null, 'off'), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.dispatchAbandonSetting()).toMatchObject({ kind: 'row', choice: 'off' });
    expect(feed(t.coord)).toEqual([['coord', 'dispatch abandon changed', 'abandoning dispatches that never came back: on -> off; by device-a 0123abcd']]);
    expect(await w.write(change(ABANDON, 'off', 'off'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await w.write(change(ABANDON, null, 'off'), ACTOR)).toMatchObject({ kind: 'moved' });
    t.coord.db.exec('DROP TABLE dispatch_abandon_settings');
    expect(await w.write(change(ABANDON, 'off', 'on'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('a row the act cannot read, though the writer read it a moment before, is the act\'s state-unreadable and so unmeasured (the one refusal the act has)', async () => {
    const t = await rig();
    const was = t.coord.dispatchAbandonSetting();
    const read = vi.spyOn(t.coord, 'dispatchAbandonSetting');
    read.mockReturnValueOnce(was).mockReturnValueOnce({ kind: 'unreadable', detail: 'gone between the reads' });
    expect(await writerOf(t.writers, ABANDON).write(change(ABANDON, null, 'off'), ACTOR)).toEqual({ kind: 'unmeasured', why: 'gone between the reads' });
    expect(t.coord.dispatchAbandonSetting()).toEqual(was);
    expect(feed(t.coord)).toEqual([]);
  });
});

// ── run close ────────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the run close writers', () => {
  const live = (choice: 'off' | 'shadow' | 'on', updatedAt: number | null = 5) => ({ kind: 'row' as const, choice, updatedAt });
  const bad = "the body is {group:'never-started'|'claimant-crashed'|'claimant-gone', choice:'off'|'shadow'|'on'} and nothing else";

  it('decideRunCloseWrite: refused (the body, and `on` while held), unmeasured, moved, unchanged and the write', () => {
    expect(decideRunCloseWrite('never-started', null, 'live', live('shadow'), [])).toEqual({ kind: 'refused', word: 'bad-request', detail: bad });
    expect(decideRunCloseWrite('never-started', null, 'on', live('shadow'), [COORDINATOR_PAUSE_MARKER]))
      .toEqual({ kind: 'refused', word: 'coordination-paused', detail: 'coordination-paused' });
    expect(decideRunCloseWrite('never-started', null, 'on', live('shadow'), null))
      .toEqual({ kind: 'refused', word: 'registry-unread', detail: 'registry-unread' });
    expect(decideRunCloseWrite('never-started', null, 'off', live('shadow'), [COORDINATOR_PAUSE_MARKER])).toEqual({ kind: 'write', group: 'never-started', choice: 'off' });
    expect(decideRunCloseWrite('never-started', null, 'off', { kind: 'unreadable', detail: 'gone' }, [])).toEqual({ kind: 'unmeasured', why: 'gone' });
    expect(decideRunCloseWrite('never-started', null, 'off', live('shadow', null), [])).toMatchObject({ kind: 'unmeasured' });
    expect(decideRunCloseWrite('claimant-gone', 'off', 'on', live('shadow'), [])).toMatchObject({ kind: 'moved' });
    expect(decideRunCloseWrite('claimant-gone', null, 'shadow', live('shadow'), [])).toEqual({ kind: 'unchanged' });
    expect(decideRunCloseWrite('claimant-gone', 'off', 'on', live('off'), [])).toEqual({ kind: 'write', group: 'claimant-gone', choice: 'on' });
  });

  it('each group writes its own column only, and each change is one feed row naming the actor', async () => {
    const t = await rig();
    expect(await writerOf(t.writers, `${RUN_CLOSE}.neverStarted`).write(change(`${RUN_CLOSE}.neverStarted`, null, 'on'), ACTOR)).toEqual({ kind: 'applied' });
    expect(await writerOf(t.writers, `${RUN_CLOSE}.claimantCrashed`).write(change(`${RUN_CLOSE}.claimantCrashed`, null, 'off'), ACTOR)).toEqual({ kind: 'applied' });
    expect([t.coord.runCloseChoice('never-started'), t.coord.runCloseChoice('claimant-crashed'), t.coord.runCloseChoice('claimant-gone')])
      .toEqual(['on', 'off', 'shadow']);
    expect(feed(t.coord)).toEqual([
      ['coord', 'run close changed', 'the never-started run-close group: shadow -> on; by device-a 0123abcd'],
      ['coord', 'run close changed', 'the claimant-crashed run-close group: shadow -> off; by device-a 0123abcd'],
    ]);
    expect(await writerOf(t.writers, `${RUN_CLOSE}.neverStarted`).write(change(`${RUN_CLOSE}.neverStarted`, 'on', 'on'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await writerOf(t.writers, `${RUN_CLOSE}.claimantGone`).write(change(`${RUN_CLOSE}.claimantGone`, 'on', 'off'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(feed(t.coord)).toHaveLength(2);
  });

  it('`on` while coordination is paused is refused coordination-paused from the check and the write; `off` and `shadow` never are', async () => {
    const t = await rig({ names: [COORDINATOR_PAUSE_MARKER] });
    const p = `${RUN_CLOSE}.neverStarted`;
    const w = writerOf(t.writers, p);
    expect((await w.check(change(p, null, 'on'))).refusal).toEqual({ word: 'coordination-paused', detail: 'coordination-paused' });
    expect(await w.write(change(p, null, 'on'), ACTOR)).toEqual({ kind: 'refused', word: 'coordination-paused', detail: 'coordination-paused' });
    expect(t.coord.runCloseChoice('never-started')).toBe('shadow');
    expect((await w.check(change(p, null, 'off'))).refusal).toBeNull();
    expect(await w.write(change(p, null, 'off'), ACTOR)).toEqual({ kind: 'applied' });
    expect((await w.check(change(p, null, 'maybe'))).refusal).toEqual({ word: 'bad-request', detail: bad });
  });

  it('a registry that will not list refuses `on` registry-unread; a table that cannot be read is unmeasured', async () => {
    const t = await rig({ unlistable: true });
    const p = `${RUN_CLOSE}.claimantGone`;
    expect((await writerOf(t.writers, p).check(change(p, null, 'on'))).refusal).toEqual({ word: 'registry-unread', detail: 'registry-unread' });
    t.coord.db.exec('DROP TABLE run_close_settings');
    expect(await writerOf(t.writers, p).write(change(p, null, 'off'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });

  it('a row that changes while the registry lists is moved and is not written over (the moved check follows the listing)', async () => {
    const t = await rig();
    const p = `${RUN_CLOSE}.neverStarted`;
    t.hooks.onList = () => { t.coord.setRunCloseChoice('never-started', 'off', 9); };
    expect(await writerOf(t.writers, p).write(change(p, null, 'on'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(t.coord.runCloseChoice('never-started')).toBe('off');
    expect(feed(t.coord)).toEqual([]);
  });

  it('lists the registry once, so the row it decides on is the row it writes over (a later listing would be a second window)', async () => {
    const t = await rig();
    const p = `${RUN_CLOSE}.neverStarted`;
    // The row changes at the SECOND listing: a writer that listed twice would write `on` over it; one that lists once never sees it.
    t.hooks.onList = (n) => { if (n === 2) t.coord.setRunCloseChoice('never-started', 'off', 9); };
    expect(await writerOf(t.writers, p).write(change(p, null, 'on'), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.hooks.listings).toBe(1);
    expect(t.coord.runCloseChoice('never-started')).toBe('on');
  });

  it('answers the act\'s refusal as the owner\'s word (refused), and only an unreadable row as unmeasured', async () => {
    const paused = await rig({ names: [COORDINATOR_PAUSE_MARKER] });
    const p = `${RUN_CLOSE}.claimantCrashed`;
    expect(await writerOf(paused.writers, p).write(change(p, null, 'on'), ACTOR)).toEqual({ kind: 'refused', word: 'coordination-paused', detail: 'coordination-paused' });
    const unlisted = await rig({ unlistable: true });
    expect(await writerOf(unlisted.writers, p).write(change(p, null, 'on'), ACTOR)).toEqual({ kind: 'refused', word: 'registry-unread', detail: 'registry-unread' });
    const unreadable = await rig();
    unreadable.coord.db.exec('DROP TABLE run_close_settings');
    expect(await writerOf(unreadable.writers, p).write(change(p, null, 'on'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
  });
});

// ── delegation adopt ─────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the delegation adopt writer', () => {
  it('decideDelegationAdoptWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, off)', () => {
    expect(decideDelegationAdoptWrite(null, 'yes', 'clear')).toEqual({ kind: 'refused', word: 'bad-request', detail: 'the body is {on: boolean} and nothing else' });
    expect(decideDelegationAdoptWrite(null, true, 'unmeasurable')).toMatchObject({ kind: 'unmeasured' });
    expect(decideDelegationAdoptWrite(true, false, 'clear')).toMatchObject({ kind: 'moved' });
    expect(decideDelegationAdoptWrite(null, false, 'clear')).toEqual({ kind: 'unchanged' });
    expect(decideDelegationAdoptWrite(null, true, 'clear')).toEqual({ kind: 'write', on: true });
    expect(decideDelegationAdoptWrite(true, false, 'set')).toEqual({ kind: 'write', on: false });
  });

  it('on while sign-in is dark is refused sign-in-unarmed from the check with the door\'s detail, and off stays open', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: false });
    const w = writerOf(t.writers, ADOPT);
    expect((await w.check(change(ADOPT, null, true))).refusal).toEqual({ word: 'sign-in-unarmed', detail: 'turning adoption on needs a signed-in operator' });
    expect((await w.check(change(ADOPT, null, false))).refusal).toBeNull();
    expect((await w.check(change(ADOPT, null, 'yes'))).refusal).toEqual({ word: 'bad-request', detail: 'the body is {on: boolean} and nothing else' });
    expect(t.argvs).toEqual([]);
  });

  it('signed in, on runs the verb, re-measures the marker and answers applied; the feed row names the actor', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: true });
    const w = writerOf(t.writers, ADOPT);
    expect((await w.check(change(ADOPT, null, true))).refusal).toBeNull();
    expect(await w.write(change(ADOPT, null, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(existsSync(t.marker)).toBe(true);
    expect(t.argvs).toEqual([['delegation-adopt', '--state', 'on']]);
    expect(feed(t.coord)).toEqual([['coord', 'delegation keep switch changed', 'keeping finished delegated worktrees: clear -> set; by device-a 0123abcd']]);
    expect(await w.write(change(ADOPT, true, true), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await w.write(change(ADOPT, null, true), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(change(ADOPT, true, false), ACTOR)).toEqual({ kind: 'applied' });
    expect(existsSync(t.marker)).toBe(false);
  });

  it('a marker the door raises while the act lists is moved: the verb never runs over it (review 6231 F3)', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: true });
    t.hooks.onList = (n) => { if (n === 1) writeFileSync(t.marker, ''); };
    expect(await writerOf(t.writers, ADOPT).write(change(ADOPT, null, true), ACTOR)).toEqual({ kind: 'moved', detail: 'the setting is true now' });
    expect(t.argvs).toEqual([]);
    expect(feed(t.coord)).toEqual([]);
  });

  it('lists the registry once before the verb and once after it, so the view it decides on is the view the verb runs over', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: true });
    expect(await writerOf(t.writers, ADOPT).write(change(ADOPT, null, true), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.hooks.listings).toBe(2);
  });

  it('a verb that ran but did not move the marker answers unmeasured, never applied', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: true, runner: async () => ({ ran: true, code: 0, stdout: '', stderr: '' }) });
    const r = await writerOf(t.writers, ADOPT).write(change(ADOPT, null, true), ACTOR);
    expect(r).toMatchObject({ kind: 'unmeasured' });
    expect(existsSync(t.marker)).toBe(false);
    expect(feed(t.coord)).toEqual([]);
  });

  it('on while sign-in is dark is refused sign-in-unarmed on the write path too, before any verb runs', async () => {
    const t = await rig({ verbs: BOTH, authEnabled: false });
    expect(await writerOf(t.writers, ADOPT).write(change(ADOPT, null, true), ACTOR))
      .toEqual({ kind: 'refused', word: 'sign-in-unarmed', detail: 'turning adoption on needs a signed-in operator' });
    expect(t.argvs).toEqual([]);
    expect(existsSync(t.marker)).toBe(false);
    expect(feed(t.coord)).toEqual([]);
  });

  it('a verb that never ran (`ran: false`) is the door\'s fleetFailed with the not-ran sentence, never its forged stderr', async () => {
    const lost = { ran: false as const, reason: 'transport' as const, detail: 'the link dropped' };
    const t = await rig({ verbs: BOTH, authEnabled: true, runner: async () => ({ ...lost, code: 1, stdout: '', stderr: 'forged' }) });
    expect(await writerOf(t.writers, ADOPT).write(change(ADOPT, null, true), ACTOR))
      .toEqual({ kind: 'refused', word: 'fleetFailed', detail: notRanSentence('ccd delegation-adopt', lost) });
    expect(existsSync(t.marker)).toBe(false);
    expect(feed(t.coord)).toEqual([]);
  });

  it('a verb that never ran or failed is refused with the door\'s words, and the caps skew is refused from the check', async () => {
    const failed = await rig({ verbs: BOTH, authEnabled: true, runner: async () => ({ ran: true, code: 1, stdout: '', stderr: 'could not raise' }) });
    expect(await writerOf(failed.writers, ADOPT).write(change(ADOPT, null, true), ACTOR)).toEqual({ kind: 'refused', word: 'fleetFailed', detail: 'could not raise' });
    const noVerb = await rig({ verbs: [LEASE_AUDIT_CAP], authEnabled: true });
    expect((await writerOf(noVerb.writers, ADOPT).check(change(ADOPT, null, true))).refusal)
      .toEqual({ word: 'fleet-switch-missing', detail: "the fleet box's ccd caps: switch absent, check present" });
    expect(noVerb.argvs).toEqual([]);
  });
});

// ── the workers cap ──────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the workers cap writer', () => {
  const autoNow = capNowOf({ maxConcurrentWorkers: 3 }, 'automatic', { kind: 'measured', machine: { memTotalBytes: 2 ** 36, cores: 8, sessionMemLimit: 'none' } } as never);
  const overrideNow = capNowOf({ maxConcurrentWorkers: 5 }, 'override', { kind: 'unmeasured', why: 'no-reading' });

  it('decideCapsWrite: refused, moved, unchanged and the write, from a number or "auto"', () => {
    expect(decideCapsWrite(null, { value: 0 }, autoNow, { maxConcurrentWorkers: 3 })).toEqual({ kind: 'refused', word: 'bad-request', detail: 'maxConcurrentWorkers must be an integer between 1 and 64' });
    expect(decideCapsWrite(5, { value: 7 }, autoNow, { maxConcurrentWorkers: 3 })).toMatchObject({ kind: 'moved' });
    expect(decideCapsWrite('auto', { value: 7 }, overrideNow, { maxConcurrentWorkers: 5 })).toMatchObject({ kind: 'moved' });
    expect(decideCapsWrite(null, { clear: true }, autoNow, { maxConcurrentWorkers: 3 })).toEqual({ kind: 'unchanged' });
    expect(decideCapsWrite('auto', { clear: true }, autoNow, { maxConcurrentWorkers: 3 })).toEqual({ kind: 'unchanged' });
    expect(decideCapsWrite(5, { value: 5 }, overrideNow, { maxConcurrentWorkers: 5 })).toEqual({ kind: 'unchanged' });
    expect(decideCapsWrite('auto', { value: 5 }, autoNow, { maxConcurrentWorkers: 3 })).toEqual({ kind: 'write', body: { maxConcurrentWorkers: 5 } });
    expect(decideCapsWrite(5, { clear: true }, overrideNow, { maxConcurrentWorkers: 5 })).toEqual({ kind: 'write', body: { mode: 'automatic' } });
  });

  it('a number up writes an override, `{clear:true}` goes back to automatic, and the feed says from what to what', async () => {
    const t = await rig();
    const w = writerOf(t.writers, CAP);
    expect(w.stepUp(change(CAP, 'auto', 5))).toBe(false);
    expect(await w.write(change(CAP, 'auto', 5), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 5 });
    expect(t.coord.capMode()).toBe('override');
    expect(await w.write(clear(CAP, 5), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.capMode()).toBe('automatic');
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 5 });
    expect(feed(t.coord).map((f) => f[2])).toEqual(['workers automatic (3, host unmeasured) → 5', 'workers 5 → automatic (5, host unmeasured)']);
  });

  it('a moved `from` answers moved and writes nothing; a value already in force answers unchanged', async () => {
    const t = await rig();
    const w = writerOf(t.writers, CAP);
    expect(await w.write(change(CAP, 4, 7), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(clear(CAP, null), ACTOR)).toEqual({ kind: 'unchanged' });
    t.coord.setCaps({ maxConcurrentWorkers: 5 }, 5, 'override');
    expect(await w.write(change(CAP, 'auto', 7), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(await w.write(change(CAP, 5, 5), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 5 });
    expect(feed(t.coord)).toEqual([]);
  });

  it('refuses a number out of range from its check with the decider\'s detail', async () => {
    const t = await rig();
    const w = writerOf(t.writers, CAP);
    expect((await w.check(change(CAP, 'auto', 99))).refusal).toEqual({ word: 'bad-request', detail: 'maxConcurrentWorkers must be an integer between 1 and 64' });
    expect((await w.check(change(CAP, 'auto', 6))).refusal).toBeNull();
    expect((await w.check(clear(CAP, 5))).refusal).toBeNull();
  });

  it('takes the coordination hold in write, with the read-modify-write inside it, and never in check', async () => {
    const t = await rig();
    let held = 0;
    let inside = 0;
    const deps: CoordSettingActDeps = {
      coord: t.coord, notice: () => ({ recorded: false, archived: 'none' }), now: () => 7, io: t.deps.io, registryDir: t.deps.cfg.registryDir,
      signedIn: () => false, dispatchAbandonMs: 0,
      serial: async (fn) => { held++; inside++; try { return await fn(); } finally { inside--; } },
      capNow: () => { expect(inside, 'capNow is read inside the hold').toBe(1); return capNowOf(t.coord.caps(), t.coord.capMode(), { kind: 'unmeasured', why: 'no-reading' }); },
      capsView: () => ({ caps: t.coord.caps(), usage: t.coord.capsUsage(), updatedAt: t.coord.capsUpdatedAt(),
        capNow: capNowOf(t.coord.caps(), t.coord.capMode(), { kind: 'unmeasured', why: 'no-reading' }) }),
      runCcd: t.deps.runCcd, fleetState: () => undefined, delegationHealth: () => null,
    };
    const w = writerOf(coordSettingWriters(deps), CAP);
    await w.check(change(CAP, 'auto', 6));
    expect(held).toBe(0);
    expect(await w.write(change(CAP, 'auto', 6), ACTOR)).toEqual({ kind: 'applied' });
    expect(held).toBe(1);
    expect(t.coord.caps()).toEqual({ maxConcurrentWorkers: 6 });
  });
});

// ── Shadow lanes rows ────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the Shadow lanes rows\' writer', () => {
  const rowOf = (stored: 'shadow' | 'live' | 'absent' | 'unknown' | 'unreadable') =>
    ({ lane: 'roster-card', stored, detail: stored === 'unreadable' ? 'gone' : null, live: stored === 'live', updatedAt: 5, imported: null, marker: null }) as ReturnType<typeof laneArmRowViewOf>;

  it('decideLaneArmWrite: refused, unmeasured, moved, unchanged and the write (a null from is the default, shadow)', () => {
    expect(decideLaneArmWrite('roster-card', null, 'on', rowOf('shadow'))).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(decideLaneArmWrite(null, null, 'shadow', rowOf('shadow'))).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(decideLaneArmWrite('roster-card', null, 'shadow', rowOf('unreadable'))).toEqual({ kind: 'unmeasured', why: 'gone' });
    expect(decideLaneArmWrite('roster-card', null, 'shadow', rowOf('unknown'))).toMatchObject({ kind: 'unmeasured' });
    expect(decideLaneArmWrite('roster-card', 'live', 'shadow', rowOf('shadow'))).toMatchObject({ kind: 'moved' });
    expect(decideLaneArmWrite('roster-card', null, 'shadow', rowOf('absent'))).toEqual({ kind: 'unchanged' });
    expect(decideLaneArmWrite('roster-card', 'shadow', 'shadow', rowOf('shadow'))).toEqual({ kind: 'unchanged' });
    expect(decideLaneArmWrite('roster-card', 'live', 'shadow', rowOf('live'))).toEqual({ kind: 'write', lane: 'roster-card', choice: 'shadow', before: rowOf('live') });
  });

  it('live while sign-in is dark is refused sign-in-unarmed from the check; signed in it is confirm-required, naming the card', async () => {
    const dark = await rig({ authEnabled: false });
    const refusal = (await writerOf(dark.writers, LANE).check(change(LANE, null, 'live'))).refusal;
    expect(refusal).toEqual({ word: 'sign-in-unarmed', detail: 'sign-in-unarmed' });
    expect((await writerOf(dark.writers, LANE).check(change(LANE, null, 'shadow'))).refusal).toBeNull();
    const armed = await rig({ authEnabled: true });
    const asked = (await writerOf(armed.writers, LANE).check(change(LANE, null, 'live'))).refusal;
    expect(asked).toMatchObject({ word: 'confirm-required' });
    expect(asked!.detail).toContain('Settings › Debug › Shadow lanes');
    // The writer never supplies the key, so a live write is refused the same way and writes nothing.
    expect(await writerOf(armed.writers, LANE).write(change(LANE, null, 'live'), ACTOR)).toMatchObject({ kind: 'refused', word: 'confirm-required' });
    expect(armed.coord.laneArmSetting('roster-card')).toMatchObject({ kind: 'row', choice: 'shadow' });
    expect(feed(armed.coord)).toEqual([]);
  });

  it('Kit W24: a Kit launch row\'s live line is never measured here (its check runs under the serialiser): refused as unreadable, shadow still passes', async () => {
    const armed = await rig({ authEnabled: true });
    const kitLane = 'retiring.lanes.kit-launch-worker';
    const asked = (await writerOf(armed.writers, kitLane).check(change(kitLane, null, 'live'))).refusal;
    expect(asked).toEqual({ word: 'state-unreadable', detail: LANE_ARM_TEXT.kitStoreNotMeasured });
    expect(await writerOf(armed.writers, kitLane).write(change(kitLane, null, 'live'), ACTOR)).toMatchObject({ kind: 'refused', word: 'state-unreadable' });
    expect((await writerOf(armed.writers, kitLane).check(change(kitLane, null, 'shadow'))).refusal).toBeNull();
    expect(armed.coord.laneArmSetting('kit-launch-worker')).toMatchObject({ kind: 'row', choice: 'shadow' });
  });

  it('Kit wave 23: the Atlassian CLI row\'s live line is never measured here either: refused as unreadable, shadow still passes', async () => {
    const armed = await rig({ authEnabled: true });
    const cli = 'retiring.lanes.kit-gateway-cli';
    expect((await writerOf(armed.writers, cli).check(change(cli, null, 'live'))).refusal).toEqual({ word: 'state-unreadable', detail: LANE_ARM_TEXT.twgNotMeasured });
    expect((await writerOf(armed.writers, cli).check(change(cli, null, 'shadow'))).refusal).toBeNull();
    expect(armed.coord.laneArmSetting('kit-gateway-cli'), 'the row is unseeded, and nothing wrote it').toEqual({ kind: 'absent' });
  });

  it('shadow is written through the shared act, records the door\'s feed row naming the actor, and a repeat or a moved from writes none', async () => {
    const t = await rig({ authEnabled: true });
    t.coord.setLaneArm('roster-card', 'live', 5);
    const w = writerOf(t.writers, LANE);
    expect(await w.write(change(LANE, 'live', 'shadow'), ACTOR)).toEqual({ kind: 'applied' });
    expect(t.coord.laneArmSetting('roster-card')).toMatchObject({ kind: 'row', choice: 'shadow' });
    expect(feed(t.coord)).toEqual([['coord', 'shadow lane changed', 'roster-card: live -> shadow; by device-a 0123abcd']]);
    expect(await w.write(change(LANE, 'shadow', 'shadow'), ACTOR)).toEqual({ kind: 'unchanged' });
    expect(await w.write(change(LANE, 'live', 'shadow'), ACTOR)).toMatchObject({ kind: 'moved' });
    expect(feed(t.coord)).toHaveLength(1);
  });

  it('laneArmVerdictOf is the one verdict both the door and the writer ask: live while dark is sign-in-unarmed, shadow is a write', async () => {
    const t = await rig();
    const row = laneArmRowViewOf('roster-card', t.coord.laneArmSetting('roster-card'));
    const kit = { kind: 'not-asked' } as const;   // the roster card is no Kit launch row (Kit W24)
    expect(laneArmVerdictOf(t.coord, { lane: 'roster-card', choice: 'live' }, row, false, kit)).toEqual({ kind: 'sign-in-unarmed' });
    expect(laneArmVerdictOf(t.coord, { lane: 'roster-card', choice: 'shadow' }, row, false, kit)).toEqual({ kind: 'write', lane: 'roster-card', choice: 'shadow' });
  });

  it('a degraded feed archive is worded by the one constant', async () => {
    const t = await rig({ authEnabled: true });
    t.coord.setLaneArm('roster-card', 'live', 5);
    const seen: string[] = [];
    const deps: CoordSettingActDeps = {
      coord: t.coord, notice: (_e, _m, o) => { seen.push(o?.degraded ?? ''); return { recorded: false, archived: 'none' }; }, now: () => 7, io: t.deps.io,
      registryDir: t.deps.cfg.registryDir, signedIn: () => true, dispatchAbandonMs: 0, serial: (fn) => fn(),
      capNow: () => capNowOf(t.coord.caps(), t.coord.capMode(), { kind: 'unmeasured', why: 'no-reading' }),
      capsView: () => ({ caps: t.coord.caps(), usage: t.coord.capsUsage(), updatedAt: t.coord.capsUpdatedAt(),
        capNow: capNowOf(t.coord.caps(), t.coord.capMode(), { kind: 'unmeasured', why: 'no-reading' }) }),
      runCcd: t.deps.runCcd, fleetState: () => undefined, delegationHealth: () => null,
    };
    expect(await writerOf(coordSettingWriters(deps), LANE).write(change(LANE, 'live', 'shadow'), ACTOR)).toEqual({ kind: 'applied' });
    expect(seen).toEqual([LANE_ARM_DEGRADED]);
  });

  it('a row that cannot be read is refused state-unreadable from the check and unmeasured from the write; a path that names no lane is bad-request', async () => {
    const t = await rig({ authEnabled: true });
    t.coord.db.exec('DROP TABLE lane_arm_settings');
    const w = writerOf(t.writers, LANE);
    expect((await w.check(change(LANE, null, 'shadow'))).refusal).toMatchObject({ word: 'state-unreadable' });
    expect(await w.write(change(LANE, null, 'shadow'), ACTOR)).toMatchObject({ kind: 'unmeasured' });
    const none = 'retiring.lanes.no-such-lane';
    expect((await w.check(change(none, null, 'shadow'))).refusal).toMatchObject({ word: 'bad-request' });
    expect(await w.write(change(none, null, 'shadow'), ACTOR)).toMatchObject({ kind: 'refused', word: 'bad-request' });
  });
});
