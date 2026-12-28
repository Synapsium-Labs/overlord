// Settings plan 2026-12-13, wave S3, Task 3: planner cases through the REAL writers. One bare Fastify holds the coordination
// doors (`registerCoordRoutes`, whose returned `settingWriters` are the C5, C3, C4 and C2 writers), the renewal writers and the
// update intent's writers, merged into one table by `registerSettingWriters`, behind the settings doors (`registerSettingsRoutes`
// for the export, `registerSettingsApplyRoutes` for Check and Apply) over a real `CoordStore` and the real `gatherReadings`.
// The ccd runner is a recording fake that does what the real verb does to the registry file. Each case asserts the plan line's
// verdict, class, step-up and why, or the Apply outcome and the store it moved. Neutral names only: this repository is public.
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { LEASE_AUDIT_CAP } from '../src/ccdargv.js';
import { BACKSTOP_DEFAULT } from '../../shared/renewal-readings.js';
import { SETTINGS_CATALOGUE, entryFor } from '../../shared/settingsCatalogue.js';
import type { ResolvedChange, SettingsChanges, SettingsPlan } from '../../shared/settingsDoc.js';
import { DELEGATION_ADOPT_MARKER, PANE_SCOPE_STOP_LIVE_MARKER, SCOPE_SWEEP_BUSY_LIVE_MARKER, SWITCHES, type MarkerSwitchName } from '../../shared/switches.js';
import type { AccountActor } from '../src/accounts/audit.js';
import type { AccountGate } from '../src/accounts/gate.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { capNowOf } from '../src/coord/caps.js';
import { collectLaneJournalAt, defaultCollectLaneJournalPath } from '../src/coord/collectLaneJournal.js';
import { authorityFold } from '../src/coord/overlordAuthority.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { CoordStore } from '../src/coord/store.js';
import { UpdateIntentLog, defaultUpdateIntentLogPath } from '../src/coord/updateintentlog.js';
import { BACKSTOP_PATH } from '../src/continuity/renewalBackstopDecide.js';
import { renewalSettingWriters } from '../src/continuity/renewalSettings.js';
import type { Runner } from '../src/exec.js';
import { FleetIdentityCell } from '../src/fleetidentity.js';
import type { FleetState } from '../src/fleetstate.js';
import { NotifyLog } from '../src/notifylog.js';
import { noticeSink } from '../src/notice.js';
import { refuseRoute } from '../src/refuse.js';
import { registerSettingsApplyRoutes } from '../src/settings/applyRoutes.js';
import { composeDocument } from '../src/settings/compose.js';
import { planSettings } from '../src/settings/planner.js';
import { registerSettingWriters, type SettingWriter } from '../src/settings/ports.js';
import { gatherReadings } from '../src/settings/readings.js';
import { SettingsSnapshots, registerSettingsRoutes } from '../src/settings/routes.js';
import type { Deps } from '../src/server.js';
import { updateIntentWriters } from '../src/update/updateIntentSetting.js';
import { testDeps } from './helpers.js';
import { noFreshBox } from './settingsFixture.js';
import { mkTmp } from './tmpHelpers.js';

const CAP = 'fleet.workersCap';
const CHANNEL = 'fleet.update.channel';
const COLLECT = 'retiring.automation.collectLane';
const PANE = 'retiring.automation.paneScopeStop';
const SWEEP = 'retiring.automation.scopeSweep';
const ADOPT = 'retiring.automation.delegationAdopt';
const RUN_CLOSE = 'retiring.automation.runClose';
const NODE_A = 'node-a';
const NOW = 1_800_000_000_000;
/** Every verb the writers ask the fleet box's caps for. */
const VERBS = ['scope-sweep-busy', 'pane-scope-stop', 'delegation-adopt', LEASE_AUDIT_CAP];
/** Each verb's marker, and the argument that raises it: the fake runner does what the real verb does to the file. */
const VERB_MARKERS: Readonly<Record<string, { readonly marker: string; readonly raised: string }>> = {
  'scope-sweep-busy': { marker: SCOPE_SWEEP_BUSY_LIVE_MARKER, raised: 'on' },
  'delegation-adopt': { marker: DELEGATION_ADOPT_MARKER, raised: 'on' },
  'pane-scope-stop': { marker: PANE_SCOPE_STOP_LIVE_MARKER, raised: 'live' },
};
/** The marker file a verb-backed row's entry names, as the registry lists it. */
const markerFile = (p: string): string => SWITCHES[entryFor(p)!.switch as MarkerSwitchName].storage.marker;

const apps: FastifyInstance[] = [];
afterEach(async () => { while (apps.length) await apps.pop()!.close(); });

interface RigOpts {
  /** Sign-in armed: the Apply door's gate passes, the writers' "signed in" fact is true. Default armed. */
  armed?: boolean;
  /** Whether the step-up has been taken (the gate refuses a step-up ask otherwise). Default taken. */
  steppedUp?: boolean;
  /** The ccd runner under the writers; default is the fake that moves the verb's marker. */
  runner?: Runner;
}

const rig = async (o: RigOpts = {}) => {
  const armed = o.armed ?? true;
  const home = mkTmp('ccrc-settings-automation-planner-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const argvs: string[][] = [];
  const moving: Runner = async (_cmd, args) => {
    argvs.push([...args]);
    const row = VERB_MARKERS[args[0] ?? ''];
    if (row !== undefined) {
      const file = path.join(reg, row.marker);
      if (args[2] === row.raised) writeFileSync(file, ''); else rmSync(file, { force: true });
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, o.runner ?? moving);
  const cell = new FleetIdentityCell();
  expect(cell.publish(cell.epochNow(), { kind: 'known', nodeId: NODE_A, measuredAt: NOW - 1000 })).toEqual({ kind: 'published' });
  const journal = collectLaneJournalAt(defaultCollectLaneJournalPath(base.cfg.ccrcDir));
  const state: FleetState = { connected: true, downSince: null, rosterFp: null, build: null, ccdVerbs: [...VERBS] };
  const deps: Deps = {
    ...base, notifyLog, cfg: { ...base.cfg, authEnabled: armed }, coord, fleetState: state,
    fleetIdentity: cell, collectLane: { journal, bootNonce: 'boot-1' },
  };
  const sessionAuth = () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }) as never;
  const app = Fastify({ logger: false });
  apps.push(app);
  const handle = registerCoordRoutes(app, deps, new Bus(), sessionAuth, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null }, undefined);
  // The one table, filled through the one door, from the three registrars.
  const writers = new Map<string, SettingWriter>();
  registerSettingWriters(writers, handle.settingWriters);
  registerSettingWriters(writers, renewalSettingWriters({ coord, notice: noticeSink({ notifyLog, coord }), wall: () => NOW }));
  registerSettingWriters(writers, updateIntentWriters({
    coord, updateIntentLog: new UpdateIntentLog(defaultUpdateIntentLogPath(base.cfg.ccrcDir)), cfg: base.cfg, watcher: undefined,
  }));
  const snapshots = new SettingsSnapshots();
  const read = () => gatherReadings({
    cfg: deps.cfg, io: base.io, coord, decisions: undefined,
    box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) },
    capNow: () => capNowOf(coord.caps(), coord.capMode(), { kind: 'unmeasured', why: 'no-reading' }),
  });
  const t = { app, coord, home, reg, argvs, writers, read, steppedUp: o.steppedUp ?? true, asks: [] as { stepUp: boolean }[] };
  const gate: AccountGate = (_req, reply, ask) => {
    t.asks.push({ stepUp: ask.stepUp === true });
    if (!armed) { void refuseRoute(reply, 'auth-off'); return { pass: false }; }
    if (ask.stepUp === true && !t.steppedUp) { void refuseRoute(reply, 'step-up-required'); return { pass: false }; }
    return { pass: true, actor: { kind: 'device' } as unknown as AccountActor, sessionIdHash: 'h' };
  };
  registerSettingsRoutes(app, { authEnabled: armed, sessionAuth, mailToken: () => null, snapshots, freshBox: noFreshBox, read });
  registerSettingsApplyRoutes(app, {
    freshBox: noFreshBox, read, snapshots, writers, gate, operator: () => ({ kind: 'operator', subject: 'device-a 0123abcd' }) as unknown as RecordedActor,
    serial: (fn) => handle.serial(fn), authority: () => authorityFold([]), decisionRows: () => null, masker: { maskDeep: (v) => v },
  });
  return t;
};
type Rig = Awaited<ReturnType<typeof rig>>;

/** A paste of the live export with these keys set, as JSON text. */
const pasteOf = async (t: Rig, set: Record<string, unknown>): Promise<string> => {
  const res = await t.app.inject({ method: 'GET', url: '/api/settings' });
  const doc = res.json().document as { revision: string };
  const paste: Record<string, unknown> = { version: 1, revision: doc.revision };
  for (const [p, v] of Object.entries(set)) {
    const keys = p.split('.');
    let node = paste;
    for (const k of keys.slice(0, -1)) node = (node[k] ??= {}) as Record<string, unknown>;
    node[keys.at(-1)!] = v;
  }
  return JSON.stringify(paste, null, 2);
};
const plan = async (t: Rig, set: Record<string, unknown>) => {
  const res = await t.app.inject({ method: 'POST', url: '/api/settings/plan', payload: { text: await pasteOf(t, set) } });
  return { status: res.statusCode, body: res.json() as { plan: SettingsPlan } & { error?: string; problems?: { path: string; word: string }[] } };
};
const apply = async (t: Rig, set: Record<string, unknown>) => {
  const res = await t.app.inject({ method: 'POST', url: '/api/settings/apply', payload: { text: await pasteOf(t, set) } });
  return { status: res.statusCode, body: res.json() as { lines: { path: string; outcome: string; detail: string | null }[]; live: Record<string, unknown>; error?: string } };
};
const lineOf = (p: SettingsPlan, at: string) => p.lines.find((l) => l.path === at)!;
const liveAt = (live: Record<string, unknown>, p: string): unknown => p.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], live);

describe('collect lane, off to live', () => {
  it('while sign-in is dark is refused sign-in-unarmed, the door\'s own word', async () => {
    const t = await rig({ armed: false });
    const { status, body } = await plan(t, { [COLLECT]: 'live' });
    expect(status).toBe(200);
    expect(body.plan.lines).toHaveLength(1);
    expect(lineOf(body.plan, COLLECT)).toMatchObject({ verdict: 'refused', why: 'sign-in-unarmed: turning the temp root collector live needs a signed-in operator; arm sign-in first' });
    // Check changes nothing, and Apply refuses auth-off dark whatever the plan says.
    const applied = await apply(t, { [COLLECT]: 'live' });
    expect([applied.status, applied.body.error]).toEqual([501, 'auth-off']);
    expect(t.coord.collectLaneRow()).toMatchObject({ kind: 'row', row: { choice: 'off' } });
  });
  it('signed in is refused confirm-required, naming the card: a writer never supplies the confirm key', async () => {
    const t = await rig();
    const { body } = await plan(t, { [COLLECT]: 'live' });
    const l = lineOf(body.plan, COLLECT);
    expect(l.verdict).toBe('refused');
    expect(l.why).toMatch(/^confirm-required: .*Settings › Automation/);
  });
});

describe('the workers cap', () => {
  it('up from automatic is `confirm`, class spend, yours alone, and asks the step-up', async () => {
    const t = await rig();
    const { body } = await plan(t, { [CAP]: 8 });
    expect(lineOf(body.plan, CAP)).toMatchObject({ verdict: 'confirm', cls: 'spend', yoursAlone: true, stepUp: true, why: null });
    expect(body.plan.stepUp).toBe(true);
  });
  it('an override up is `confirm` too, and Apply writes it, then back to automatic with a clear', async () => {
    const t = await rig();
    expect((await apply(t, { [CAP]: 8 })).body.lines).toEqual([{ path: CAP, outcome: 'applied', detail: null }]);
    expect([t.coord.capMode(), t.coord.caps().maxConcurrentWorkers]).toEqual(['override', 8]);
    const up = await plan(t, { [CAP]: 12 });
    expect(lineOf(up.body.plan, CAP)).toMatchObject({ verdict: 'confirm', cls: 'spend', yoursAlone: true });
    const back = await apply(t, { [CAP]: 'auto' });
    expect(back.body.lines).toEqual([{ path: CAP, outcome: 'applied', detail: null }]);
    expect(t.coord.capMode()).toBe('automatic');
    expect(liveAt(back.body.live, CAP)).toBe('auto');
  });
});

describe('fleet.update.channel to dev', () => {
  it('asks the step-up, is refused by the gate without it (nothing written), and applies after it', async () => {
    const without = await rig({ steppedUp: false });
    const p = await plan(without, { [CHANNEL]: 'dev' });
    expect(lineOf(p.body.plan, CHANNEL)).toMatchObject({ verdict: 'confirm', cls: 'widening', yoursAlone: true, stepUp: true });
    const refused = await apply(without, { [CHANNEL]: 'dev' });
    expect([refused.status, refused.body.error]).toEqual([403, 'step-up-required']);
    expect(without.asks).toEqual([{ stepUp: false }, { stepUp: true }]);
    expect(without.coord.intentFor('*')!.channel).toBe('stable');

    const stepped = await rig();
    const applied = await apply(stepped, { [CHANNEL]: 'dev' });
    expect(applied.status).toBe(200);
    expect(applied.body.lines).toEqual([{ path: CHANNEL, outcome: 'applied', detail: null }]);
    expect(stepped.asks).toEqual([{ stepUp: false }, { stepUp: true }]);
    expect(stepped.coord.intentFor('*')!.channel).toBe('dev');
    expect(liveAt(applied.body.live, CHANNEL)).toBe('dev');
  });
});

describe('pane scope stop to live', () => {
  it('answers unmeasured until the marker reads the requested state', async () => {
    // A verb that runs and moves nothing: the registry still reads shadow, so nothing is applied.
    const idle = await rig({ runner: async () => ({ ran: true, code: 0, stdout: '', stderr: '' }) });
    const p = await plan(idle, { [PANE]: 'live' });
    expect(lineOf(p.body.plan, PANE)).toMatchObject({ verdict: 'applies', cls: 'ordinary', stepUp: false });
    const r = await apply(idle, { [PANE]: 'live' });
    expect(r.body.lines).toHaveLength(1);
    expect(r.body.lines[0]).toMatchObject({ path: PANE, outcome: 'unmeasured' });
    expect(r.body.lines[0]!.detail).toContain('shadow after the verb ran');
    expect(existsSync(path.join(idle.reg, PANE_SCOPE_STOP_LIVE_MARKER))).toBe(false);
    expect(liveAt(r.body.live, PANE)).toBeNull();
  });
  it('is applied when the registry shows the marker raised', async () => {
    const t = await rig();
    const r = await apply(t, { [PANE]: 'live' });
    expect(r.body.lines).toEqual([{ path: PANE, outcome: 'applied', detail: null }]);
    expect(t.argvs).toEqual([['pane-scope-stop', '--state', 'live']]);
    expect(existsSync(path.join(t.reg, PANE_SCOPE_STOP_LIVE_MARKER))).toBe(true);
    expect(liveAt(r.body.live, PANE)).toBe('live');
  });
});

describe('the renewal backstop', () => {
  it('{hour: 23, zone: "UTC"} applies, and the store holds it', async () => {
    const t = await rig();
    const p = await plan(t, { [BACKSTOP_PATH]: { hour: 23, zone: 'UTC' } });
    expect(lineOf(p.body.plan, BACKSTOP_PATH)).toMatchObject({ verdict: 'applies', cls: 'ordinary', stepUp: false });
    const r = await apply(t, { [BACKSTOP_PATH]: { hour: 23, zone: 'UTC' } });
    expect(r.body.lines).toEqual([{ path: BACKSTOP_PATH, outcome: 'applied', detail: null }]);
    expect(t.coord.backstopRead()).toMatchObject({ ok: true, backstop: { hour: 23, zone: 'UTC' } });
    expect(liveAt(r.body.live, BACKSTOP_PATH)).toEqual({ hour: 23, zone: 'UTC' });
  });

  // THE SHARED CHECK REFUSES THIS SHAPE FIRST: the catalogue's `backstop` kind is `{hour, zone}` with both keys, so a value with no
  // `zone` is a `bad-value` problem at the document check, a 400 `bad-document`, before any writer is asked. Both are pinned: the
  // check's refusal through the door, and the writer's own refusal (the door's own words) through `planSettings` with the writer's check.
  it('a value with no zone is refused bad-value by the shared check, through the door, and nothing is planned or written', async () => {
    const t = await rig();
    const p = await plan(t, { [BACKSTOP_PATH]: { hour: 23 } });
    expect([p.status, p.body.error]).toEqual([400, 'bad-document']);
    expect(p.body.problems!.map((x) => x.word)).toEqual(['bad-value']);
    const a = await apply(t, { [BACKSTOP_PATH]: { hour: 23 } });
    expect([a.status, a.body.error]).toEqual([400, 'bad-document']);
    expect(t.coord.backstopRead()).toMatchObject({ ok: true, backstop: { hour: BACKSTOP_DEFAULT.hour, zone: BACKSTOP_DEFAULT.zone } });
  });
  it('and the writer\'s own check refuses it in the door\'s own words, through planSettings', async () => {
    const t = await rig();
    const live = composeDocument(await t.read());
    const change: ResolvedChange = { path: BACKSTOP_PATH, from: null, to: { value: { hour: 23 } } };
    const writer = t.writers.get(BACKSTOP_PATH)!;
    const check = await writer.check(change);
    expect(check.refusal).toEqual({ word: 'bad-request', detail: expect.stringMatching(/^zone must be an IANA time zone name of at most \d+ characters$/) });
    const planned = planSettings({
      live, body: { version: 1, changes: [{ path: BACKSTOP_PATH, from: null, to: { hour: 23 } }] } as unknown as SettingsChanges,
      changes: [change], written: new Set(t.writers.keys()), checks: new Map([[BACKSTOP_PATH, check]]),
      stepUps: new Map([[BACKSTOP_PATH, writer.stepUp(change)]]), held: () => undefined, authority: authorityFold([]), decisionRows: () => null,
    });
    expect(planned.lines).toHaveLength(1);
    expect(planned.lines[0]).toMatchObject({ path: BACKSTOP_PATH, verdict: 'refused', why: `bad-request: ${check.refusal!.detail}` });
  });

  it('null resolves to BACKSTOP_DEFAULT, and Apply writes hour 4, zone UTC over a changed row', async () => {
    const t = await rig();
    t.coord.setBackstop({ hour: 23, zone: 'Europe/Paris', at: 5 });
    const p = await plan(t, { [BACKSTOP_PATH]: null });
    const l = lineOf(p.body.plan, BACKSTOP_PATH);
    expect(l).toMatchObject({ verdict: 'applies', to: { value: { hour: BACKSTOP_DEFAULT.hour, zone: BACKSTOP_DEFAULT.zone } } });
    expect(BACKSTOP_DEFAULT).toEqual({ hour: 4, zone: 'UTC' });
    const r = await apply(t, { [BACKSTOP_PATH]: null });
    expect(r.body.lines).toEqual([{ path: BACKSTOP_PATH, outcome: 'applied', detail: null }]);
    expect(t.coord.backstopRead()).toMatchObject({ ok: true, backstop: { hour: 4, zone: 'UTC' } });
    expect(liveAt(r.body.live, BACKSTOP_PATH)).toBeNull();
  });
});

// ── one `applies` case per remaining writer path ───────────────────────────────────────────────────────────────────────
interface PathCase {
  readonly name: string;
  readonly path: string;
  readonly to: unknown;
  /** The plan line the change draws: a confirm asks the step-up (the rig has taken it). */
  readonly verdict: 'applies' | 'confirm';
  /** Seeds the store before the paste is exported. */
  readonly seed?: (t: Rig) => void;
  /** What the store holds after Apply. */
  readonly stored: (t: Rig) => unknown;
  readonly expected: unknown;
  /** How the live document spells the new value, when it is the entry's default (`null`); absent, the value itself. */
  readonly spelled?: unknown;
}

const CASES: readonly PathCase[] = [
  { name: 'stall watch level', path: 'retiring.automation.stallWatch', to: 'off', verdict: 'applies',
    stored: (t) => (t.coord.stallSettings() as { row: { level: string } }).row.level, expected: 'off' },
  { name: 'plain auto memory', path: 'retiring.automation.plainAutoMemory', to: 'on', verdict: 'applies',
    stored: (t) => (t.coord.plainAutoMemorySettings() as { choice: string }).choice, expected: 'on' },
  { name: 'coordinator advisor choice', path: 'retiring.automation.coordinatorAdvisor', to: 'opus', verdict: 'applies',
    stored: (t) => (t.coord.coordinatorAdvisorSettings() as { choice: string }).choice, expected: 'opus' },
  { name: 'coordinator advisor cap', path: 'retiring.automation.coordinatorAdvisorCap', to: 30, verdict: 'confirm',
    stored: (t) => (t.coord.coordinatorAdvisorSettings() as { cap: number }).cap, expected: 30 },
  { name: 'dispatch abandon', path: 'retiring.automation.dispatchAbandon', to: 'off', verdict: 'applies',
    stored: (t) => (t.coord.dispatchAbandonSetting() as { choice: string }).choice, expected: 'off' },
  { name: 'run close, never started', path: `${RUN_CLOSE}.neverStarted`, to: 'off', verdict: 'applies',
    stored: (t) => t.coord.runCloseChoice('never-started'), expected: 'off' },
  { name: 'run close, claimant crashed', path: `${RUN_CLOSE}.claimantCrashed`, to: 'off', verdict: 'applies',
    stored: (t) => t.coord.runCloseChoice('claimant-crashed'), expected: 'off' },
  { name: 'run close, claimant gone', path: `${RUN_CLOSE}.claimantGone`, to: 'off', verdict: 'applies',
    stored: (t) => t.coord.runCloseChoice('claimant-gone'), expected: 'off' },
  { name: 'scope sweep', path: SWEEP, to: true, verdict: 'applies',
    stored: (t) => existsSync(path.join(t.reg, markerFile(SWEEP))), expected: true },
  { name: 'delegation adopt', path: ADOPT, to: true, verdict: 'applies',
    stored: (t) => existsSync(path.join(t.reg, markerFile(ADOPT))), expected: true },
  { name: 'a Shadow lanes row, live back to shadow', path: 'retiring.lanes.roster-card', to: 'shadow', verdict: 'applies',
    seed: (t) => { t.coord.db.exec("UPDATE lane_arm_settings SET choice = 'live' WHERE lane = 'roster-card'"); },
    stored: (t) => (t.coord.laneArmSetting('roster-card') as { choice: string }).choice, expected: 'shadow', spelled: null },
  { name: 'renewal mode', path: 'retiring.continuity.renewalMode', to: 'on-schedule', verdict: 'applies',
    stored: (t) => (t.coord.renewalModeSetting() as { mode: string }).mode, expected: 'on-schedule' },
  { name: 'update auto', path: 'fleet.update.auto', to: 'stable', verdict: 'confirm',
    stored: (t) => t.coord.intentFor('*')!.auto, expected: 'stable' },
  { name: 'update notify', path: 'fleet.update.notify', to: 'off', verdict: 'applies',
    stored: (t) => t.coord.intentFor('*')!.notify, expected: 'off' },
  { name: 'update pinned tag', path: 'fleet.update.pinnedTag', to: 'v1.2.3', verdict: 'confirm',
    stored: (t) => t.coord.intentFor('*')!.pinnedTag, expected: 'v1.2.3' },
];

describe('every remaining writer path applies through the real writers', () => {
  it.each(CASES)('$name: the plan line, Apply\'s `applied`, the store moved, the live document read again', async (c) => {
    const t = await rig();
    c.seed?.(t);
    const p = await plan(t, { [c.path]: c.to });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.plan.lines.map((l) => [l.path, l.verdict])).toEqual([[c.path, c.verdict]]);
    expect(lineOf(p.body.plan, c.path).stepUp).toBe(c.verdict === 'confirm');
    const r = await apply(t, { [c.path]: c.to });
    expect([r.status, r.body.lines]).toEqual([200, [{ path: c.path, outcome: 'applied', detail: null }]]);
    expect(c.stored(t)).toEqual(c.expected);
    expect(liveAt(r.body.live, c.path)).toEqual('spelled' in c ? c.spelled : c.to);
  });

  it('a lane row\'s value that is already stored is no line at all (the plan reads the live row through its reader)', async () => {
    const t = await rig();
    const p = await plan(t, { 'retiring.lanes.roster-card': 'shadow' });
    expect(p.body.plan.lines).toEqual([]);
  });
});

describe('the writers census: every S3 path is a writable catalogue entry\'s own path in the merged table', () => {
  it('the table holds each S3 path (the lanes as one pattern), and each is writable', async () => {
    const t = await rig();
    const s3 = [CAP, CHANNEL, 'fleet.update.auto', 'fleet.update.notify', 'fleet.update.pinnedTag', COLLECT, PANE, SWEEP, ADOPT, BACKSTOP_PATH,
      'retiring.automation.stallWatch', 'retiring.automation.plainAutoMemory', 'retiring.automation.coordinatorAdvisor',
      'retiring.automation.coordinatorAdvisorCap', 'retiring.automation.dispatchAbandon', `${RUN_CLOSE}.neverStarted`,
      `${RUN_CLOSE}.claimantCrashed`, `${RUN_CLOSE}.claimantGone`, 'retiring.continuity.renewalMode', 'retiring.lanes.<row>'];
    for (const p of s3) {
      const entry = SETTINGS_CATALOGUE.find((e) => e.path === p);
      expect([p, entry?.write, t.writers.has(p)]).toEqual([p, 'writable', true]);
    }
  });
});
