// Settings plan 2026-12-13, wave S3, Task 2 and the writer half of Task 3, part 2c: the renewal mode, the renewal backstop and the
// update intent at fleet scope. Each door's write decision (the table), its settings writer over a real coordination store
// (applies, the feed row, `moved`, `unchanged`, the refusals in the door's own words, `unmeasured`), and the registered shape.
// Neutral names only: this repository is public.
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { BACKSTOP_DEFAULT } from '../../shared/renewal-readings.js';
import { SETTINGS_CATALOGUE } from '../../shared/settingsCatalogue.js';
import { resolveChange, type ResolvedChange } from '../../shared/settingsDoc.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { openCoordDb } from '../src/coord/db.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import type { FleetWatcher } from '../src/watch.js';
import { CoordStore, type NodeMeasurement, type UpdateIntentRow } from '../src/coord/store.js';
import { UpdateIntentLog, defaultUpdateIntentLogPath } from '../src/coord/updateintentlog.js';
import { BACKSTOP_ENTRY, BACKSTOP_PATH, decideBackstopWrite } from '../src/continuity/renewalBackstopDecide.js';
import { RENEWAL_MODE_PATH, decideRenewalModeWrite } from '../src/continuity/renewalModeDecide.js';
import { renewalSettingWriters } from '../src/continuity/renewalSettings.js';
import { NotifyLog } from '../src/notifylog.js';
import { noticeSink } from '../src/notice.js';
import { registerSettingWriters } from '../src/settings/ports.js';
import { FLEET_LABEL } from '../src/update/inventory.js';
import { UPDATE_GATE_CAP } from '../src/update/resolve.js';
import { decideUpdateIntentWrite, updateIntentMoved } from '../src/update/intentBody.js';
import { applyUpdateIntent, updateIntentWriters } from '../src/update/updateIntentSetting.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (apps.length) await apps.pop()!.close();
});

const NOW = 1_800_000_000_000;
const actor = { kind: 'operator', subject: 'device-a 0123abcd' } as unknown as RecordedActor;
const change = (p: string, from: unknown, to: unknown): ResolvedChange => ({ path: p, from, to: { value: to } });
const feed = (coord: CoordStore): [string, string, string][] => coord.feedEvents(50).map((e) => [e.kind, e.title, e.body]);

const rig = async () => {
  const home = mkTmp('ccrc-settings-continuity-writers-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const base = testDeps(home);
  const updateIntentLog = new UpdateIntentLog(defaultUpdateIntentLogPath(base.cfg.ccrcDir));
  return {
    coord,
    renewal: renewalSettingWriters({ coord, notice: noticeSink({ notifyLog, coord }), wall: () => NOW }),
    intent: updateIntentWriters({ coord, updateIntentLog, cfg: base.cfg, watcher: undefined }),
  };
};

// ── renewal mode ───────────────────────────────────────────────────────────────────────────────────────────────────────
describe('the renewal mode\'s write decision', () => {
  const row = (mode: unknown) => ({ kind: 'row' as const, mode });
  it('refuses the door\'s bad-request, and answers unmeasured, moved, unchanged or the write', () => {
    expect(decideRenewalModeWrite(null, 'sometimes', { kind: 'absent' }))
      .toEqual({ kind: 'refused', word: 'bad-request', detail: 'mode must be one of when-away, on-schedule' });
    expect(decideRenewalModeWrite(null, 'on-schedule', { kind: 'unreadable' })).toMatchObject({ kind: 'unmeasured' });
    expect(decideRenewalModeWrite(null, 'on-schedule', row('mystery'))).toMatchObject({ kind: 'unmeasured' });
    expect(decideRenewalModeWrite('on-schedule', 'when-away', { kind: 'absent' })).toMatchObject({ kind: 'moved' });
    // A null `from` is the document's default, `when-away`, and an absent row reads as the default.
    expect(decideRenewalModeWrite(null, 'when-away', { kind: 'absent' })).toEqual({ kind: 'unchanged' });
    expect(decideRenewalModeWrite(null, 'on-schedule', row('when-away'))).toEqual({ kind: 'write', next: 'on-schedule' });
    expect(decideRenewalModeWrite('on-schedule', 'when-away', row('on-schedule'))).toEqual({ kind: 'write', next: 'when-away' });
  });
});

describe('the renewal mode writer', () => {
  it('applies the mode, records the door\'s feed row naming the actor, and a repeat is unchanged with no second row', async () => {
    const t = await rig();
    const w = t.renewal.get(RENEWAL_MODE_PATH)!;
    expect(await w.write(change(RENEWAL_MODE_PATH, null, 'on-schedule'), actor)).toEqual({ kind: 'applied' });
    expect(t.coord.renewalModeSetting()).toEqual({ kind: 'row', mode: 'on-schedule' });
    expect(feed(t.coord)).toEqual([['coord', 'renewal mode changed', 'when soft renewals happen: when-away -> on-schedule; by device-a 0123abcd']]);
    expect(await w.write(change(RENEWAL_MODE_PATH, 'on-schedule', 'on-schedule'), actor)).toEqual({ kind: 'unchanged' });
    expect(feed(t.coord)).toHaveLength(1);
  });

  it('a live mode that is no longer the change\'s from is moved, and nothing is written', async () => {
    const t = await rig();
    const w = t.renewal.get(RENEWAL_MODE_PATH)!;
    expect(await w.write(change(RENEWAL_MODE_PATH, 'on-schedule', 'when-away'), actor)).toMatchObject({ kind: 'moved' });
    expect(t.coord.renewalModeSetting()).toEqual({ kind: 'absent' });
    expect(feed(t.coord)).toEqual([]);
  });

  it('check refuses a word outside the modes with the door\'s own words and asks no step-up', async () => {
    const t = await rig();
    const w = t.renewal.get(RENEWAL_MODE_PATH)!;
    expect(await w.check(change(RENEWAL_MODE_PATH, null, 'sometimes')))
      .toEqual({ refusal: { word: 'bad-request', detail: 'mode must be one of when-away, on-schedule' }, warning: null });
    expect(await w.check(change(RENEWAL_MODE_PATH, null, 'on-schedule'))).toEqual({ refusal: null, warning: null });
    expect(w.stepUp(change(RENEWAL_MODE_PATH, null, 'on-schedule'))).toBe(false);
  });

  it('a store that throws is unmeasured with its message, never a throw', async () => {
    const t = await rig();
    const w = t.renewal.get(RENEWAL_MODE_PATH)!;
    t.coord.db.exec('DROP TABLE renewal_mode_settings');
    expect(await w.write(change(RENEWAL_MODE_PATH, null, 'on-schedule'), actor)).toMatchObject({ kind: 'unmeasured' });
  });

  it('a store whose setRenewalMode throws after a good read is unmeasured with its message, and records no feed row', async () => {
    const t = await rig();
    const spy = vi.spyOn(t.coord, 'setRenewalMode').mockImplementation(() => { throw new Error('disk full'); });
    const w = t.renewal.get(RENEWAL_MODE_PATH)!;
    expect(await w.write(change(RENEWAL_MODE_PATH, null, 'on-schedule'), actor)).toEqual({ kind: 'unmeasured', why: 'disk full' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(feed(t.coord)).toEqual([]);
  });
});

describe('the renewal doors answer write-failed when the store cannot write', () => {
  const doorRig = async () => {
    const t = await rig();
    const app = Fastify({ logger: false });
    const unasked = async (): Promise<never> => { throw new Error('these doors read no registry'); };
    registerContinuityRoutes(app, {
      coord: t.coord, mailToken: () => 'f'.repeat(64), wall: () => NOW, attribute: unasked, attributeReader: unasked, setterStamp: unasked,
      cardRegistry: { childMark: unasked, incarnation: unasked, declaredIntent: () => false },
    } as unknown as Parameters<typeof registerContinuityRoutes>[1]);
    await app.ready();
    apps.push(app);
    return { app, coord: t.coord };
  };

  it('POST /api/coord/renewal-mode is 503 write-failed when setRenewalMode throws, and the row stays absent', async () => {
    const t = await doorRig();
    vi.spyOn(t.coord, 'setRenewalMode').mockImplementation(() => { throw new Error('disk full'); });
    const r = await t.app.inject({ method: 'POST', url: '/api/coord/renewal-mode', payload: { mode: 'on-schedule' } });
    expect([r.statusCode, r.json()]).toEqual([503, { ok: false, error: 'write-failed', detail: 'renewal_mode_settings could not be written' }]);
    expect(t.coord.renewalModeSetting()).toEqual({ kind: 'absent' });
  });

  it('POST /api/continuity/renewal-backstop is 503 write-failed when setBackstop answers not-ok', async () => {
    const t = await doorRig();
    vi.spyOn(t.coord, 'setBackstop').mockReturnValue({ ok: false });
    const r = await t.app.inject({ method: 'POST', url: '/api/continuity/renewal-backstop', payload: { hour: 23, zone: 'UTC' } });
    expect([r.statusCode, r.json()]).toEqual([503, { ok: false, error: 'write-failed', detail: 'renewal_backstop_settings could not be written' }]);
  });
});

// ── the renewal backstop ───────────────────────────────────────────────────────────────────────────────────────────────────
describe('the renewal backstop\'s write decision', () => {
  const live = (hour: number, zone: string) => ({ ok: true as const, backstop: { hour, zone, isDefault: false, setAt: 5 } });
  it('refuses the door\'s bad-request in its own words, and answers unmeasured, moved, unchanged or the write', () => {
    expect(decideBackstopWrite(null, { hour: 24, zone: 'UTC' }, live(4, 'UTC')))
      .toEqual({ kind: 'refused', word: 'bad-request', detail: 'hour must be a whole number from 0 to 23' });
    expect(decideBackstopWrite(null, { hour: 4 }, live(4, 'UTC')))
      .toEqual({ kind: 'refused', word: 'bad-request', detail: 'zone must be an IANA time zone name of at most 64 characters' });
    // A missing row is never the default.
    expect(decideBackstopWrite(null, { hour: 3, zone: 'UTC' }, { ok: false, detail: 'renewal_backstop_settings has no row' }))
      .toEqual({ kind: 'unmeasured', why: 'renewal_backstop_settings has no row' });
    expect(decideBackstopWrite({ hour: 3, zone: 'UTC' }, { hour: 5, zone: 'UTC' }, live(4, 'UTC'))).toMatchObject({ kind: 'moved' });
    expect(decideBackstopWrite({ hour: 4, zone: 'Europe/Berlin' }, { hour: 5, zone: 'UTC' }, live(4, 'UTC'))).toMatchObject({ kind: 'moved' });
    expect(decideBackstopWrite('nonsense', { hour: 5, zone: 'UTC' }, live(4, 'UTC'))).toMatchObject({ kind: 'moved' });
    // A null `from` is `BACKSTOP_DEFAULT`, compared by hour and zone.
    expect(decideBackstopWrite(null, { ...BACKSTOP_DEFAULT }, live(BACKSTOP_DEFAULT.hour, BACKSTOP_DEFAULT.zone))).toEqual({ kind: 'unchanged' });
    expect(decideBackstopWrite(null, { hour: 23, zone: 'UTC' }, live(BACKSTOP_DEFAULT.hour, BACKSTOP_DEFAULT.zone)))
      .toEqual({ kind: 'write', next: { hour: 23, zone: 'UTC' } });
  });
});

describe('the renewal backstop writer', () => {
  it('applies {hour: 23, zone: UTC} in one call, reads it back, and records no feed row (the door records none)', async () => {
    const t = await rig();
    const w = t.renewal.get(BACKSTOP_PATH)!;
    expect(await w.write(change(BACKSTOP_PATH, null, { hour: 23, zone: 'UTC' }), actor)).toEqual({ kind: 'applied' });
    expect(t.coord.backstopRead()).toEqual({ ok: true, backstop: { hour: 23, zone: 'UTC', isDefault: false, setAt: NOW } });
    expect(feed(t.coord)).toEqual([]);
    expect(await w.write(change(BACKSTOP_PATH, { hour: 23, zone: 'UTC' }, { hour: 23, zone: 'UTC' }), actor)).toEqual({ kind: 'unchanged' });
  });

  it('a value with no zone is refused with the door\'s own detail, and nothing is written', async () => {
    const t = await rig();
    const w = t.renewal.get(BACKSTOP_PATH)!;
    expect(await w.check(change(BACKSTOP_PATH, null, { hour: 4 })))
      .toEqual({ refusal: { word: 'bad-request', detail: 'zone must be an IANA time zone name of at most 64 characters' }, warning: null });
    expect(await w.write(change(BACKSTOP_PATH, null, { hour: 4 }), actor)).toMatchObject({ kind: 'refused', word: 'bad-request' });
    expect(t.coord.backstopRead()).toMatchObject({ ok: true, backstop: { hour: 4, zone: 'UTC', isDefault: true } });
  });

  it('a null change resolves to BACKSTOP_DEFAULT before the writer, which writes what it gets', async () => {
    const t = await rig();
    const w = t.renewal.get(BACKSTOP_PATH)!;
    await w.write(change(BACKSTOP_PATH, null, { hour: 23, zone: 'UTC' }), actor);
    const resolved = resolveChange({ path: BACKSTOP_PATH, from: { hour: 23, zone: 'UTC' }, to: null }, BACKSTOP_ENTRY);
    expect(resolved.to).toEqual({ value: BACKSTOP_DEFAULT });
    expect(await w.write(resolved, actor)).toEqual({ kind: 'applied' });
    expect(t.coord.backstopRead()).toMatchObject({ ok: true, backstop: { hour: BACKSTOP_DEFAULT.hour, zone: BACKSTOP_DEFAULT.zone } });
  });

  it('a live row that is no longer the change\'s from is moved; a missing row is unmeasured, never the default', async () => {
    const t = await rig();
    const w = t.renewal.get(BACKSTOP_PATH)!;
    expect(await w.write(change(BACKSTOP_PATH, { hour: 3, zone: 'UTC' }, { hour: 5, zone: 'UTC' }), actor)).toMatchObject({ kind: 'moved' });
    t.coord.db.exec('DELETE FROM renewal_backstop_settings');
    expect(await w.write(change(BACKSTOP_PATH, null, { hour: 5, zone: 'UTC' }), actor))
      .toEqual({ kind: 'unmeasured', why: 'renewal_backstop_settings has no row' });
  });

  it('a setBackstop that answers not-ok is unmeasured, never applied', async () => {
    const t = await rig();
    const spy = vi.spyOn(t.coord, 'setBackstop').mockReturnValue({ ok: false });
    const w = t.renewal.get(BACKSTOP_PATH)!;
    expect(await w.write(change(BACKSTOP_PATH, null, { hour: 23, zone: 'UTC' }), actor))
      .toEqual({ kind: 'unmeasured', why: 'renewal_backstop_settings could not be written' });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a setBackstop that throws is unmeasured with its message, never a throw', async () => {
    const t = await rig();
    vi.spyOn(t.coord, 'setBackstop').mockImplementation(() => { throw new Error('disk full'); });
    expect(await t.renewal.get(BACKSTOP_PATH)!.write(change(BACKSTOP_PATH, null, { hour: 23, zone: 'UTC' }), actor))
      .toEqual({ kind: 'unmeasured', why: 'disk full' });
  });

  it('registers both writers under writable catalogue paths', async () => {
    const t = await rig();
    const into = new Map();
    registerSettingWriters(into, t.renewal);
    expect([...into.keys()].sort()).toEqual([BACKSTOP_PATH, RENEWAL_MODE_PATH].sort());
  });
});

// ── the update intent at fleet scope ──────────────────────────────────────────────────────────────────────────────────────
describe('the update intent writers', () => {
  const CHANNEL = 'fleet.update.channel';
  const AUTO = 'fleet.update.auto';
  const NOTIFY = 'fleet.update.notify';
  const PIN = 'fleet.update.pinnedTag';
  const NODE_ID = '0f0e0d0c-0b0a-4908-8706-050403020100';
  const plant = (coord: CoordStore, caps: readonly string[]): void => {
    const m: NodeMeasurement = {
      nodeId: NODE_ID, role: 'fleet', label: FLEET_LABEL, currentVersion: 'v0.0.9', currentSha: 'a'.repeat(40), currentRef: 'main',
      currentBuiltAt: '2026-09-22T00:00:00Z', currentDirty: false, stampRead: 'ok', installState: 'complete', provenance: 'verified',
      caps: [...caps], agentOps: [], highestVersion: 'v0.0.9', previousVersion: null, floorRead: 'measured', previousRead: 'absent',
      os: 'linux', measuredAt: 1_000, report: null,
    };
    expect(coord.upsertNodeMeasurement(m).ok).toBe(true);
  };

  it('registers the four fleet paths, each a writable catalogue entry', async () => {
    const t = await rig();
    expect([...t.intent.keys()].sort()).toEqual([AUTO, CHANNEL, NOTIFY, PIN].sort());
    for (const p of t.intent.keys()) expect(SETTINGS_CATALOGUE.find((e) => e.path === p)?.write).toBe('writable');
    registerSettingWriters(new Map(), t.intent);
  });

  it('the channel dev applies: the store holds it, the epoch moves, and no feed row is recorded', async () => {
    const t = await rig();
    expect(await t.intent.get(CHANNEL)!.write(change(CHANNEL, null, 'dev'), actor)).toEqual({ kind: 'applied' });
    expect(t.coord.intentFor('*')).toMatchObject({ channel: 'dev', pinnedTag: null, auto: 'off', notify: 'channel' });
    expect(t.coord.updateEpoch().epoch).toBe(1);
    expect(feed(t.coord)).toEqual([]);
  });

  it('notify and a pinned tag apply, and a null pin clears it', async () => {
    const t = await rig();
    expect(await t.intent.get(NOTIFY)!.write(change(NOTIFY, null, 'stable'), actor)).toEqual({ kind: 'applied' });
    expect(await t.intent.get(PIN)!.write(change(PIN, null, 'v0.0.10'), actor)).toEqual({ kind: 'applied' });
    expect(t.coord.intentFor('*')).toMatchObject({ notify: 'stable', pinnedTag: 'v0.0.10' });
    expect(await t.intent.get(PIN)!.write(change(PIN, 'v0.0.10', null), actor)).toEqual({ kind: 'applied' });
    expect(t.coord.intentFor('*')).toMatchObject({ pinnedTag: null });
  });

  it('a live field that is no longer the change\'s from is moved; the live value again is unchanged', async () => {
    const t = await rig();
    expect(await t.intent.get(CHANNEL)!.write(change(CHANNEL, 'dev', 'stable'), actor)).toMatchObject({ kind: 'moved' });
    expect(await t.intent.get(CHANNEL)!.write(change(CHANNEL, null, 'stable'), actor)).toEqual({ kind: 'unchanged' });
    expect(t.coord.updateEpoch().epoch).toBe(0);
  });

  it('a value the door\'s body guard refuses is refused with the door\'s word and the field, before and at write', async () => {
    const t = await rig();
    expect(await t.intent.get(CHANNEL)!.check(change(CHANNEL, null, 'nightly')))
      .toEqual({ refusal: { word: 'bad-request', detail: 'field channel' }, warning: null });
    expect(await t.intent.get(PIN)!.check(change(PIN, null, 'v0.0')))
      .toEqual({ refusal: { word: 'bad-tag', detail: 'field pinnedTag' }, warning: null });
    expect(await t.intent.get(NOTIFY)!.write(change(NOTIFY, null, 'loud'), actor)).toEqual({ kind: 'refused', word: 'bad-request', detail: 'field notify' });
    expect(t.coord.updateEpoch().epoch).toBe(0);
  });

  it('auto other than off is refused auto-needs-rollback-gate while a node lacks update-gate, and off is never gated', async () => {
    const t = await rig();
    plant(t.coord, ['verify', 'node-id', 'floor']);
    const w = t.intent.get(AUTO)!;
    expect(await w.check(change(AUTO, null, 'stable')))
      .toEqual({ refusal: { word: 'auto-needs-rollback-gate', detail: `nodes without update-gate: ${NODE_ID}` }, warning: null });
    expect(await w.write(change(AUTO, null, 'stable'), actor))
      .toEqual({ kind: 'refused', word: 'auto-needs-rollback-gate', detail: `nodes without update-gate: ${NODE_ID}` });
    expect(t.coord.intentFor('*')).toMatchObject({ auto: 'off' });
    expect(await w.check(change(AUTO, 'stable', 'off'))).toEqual({ refusal: null, warning: null });
  });

  it('auto is written once every node in scope lists update-gate', async () => {
    const t = await rig();
    plant(t.coord, ['verify', 'node-id', 'floor', UPDATE_GATE_CAP]);
    const w = t.intent.get(AUTO)!;
    expect(await w.check(change(AUTO, null, 'stable'))).toEqual({ refusal: null, warning: null });
    expect(await w.write(change(AUTO, null, 'stable'), actor)).toEqual({ kind: 'applied' });
    expect(t.coord.intentFor('*')).toMatchObject({ auto: 'stable' });
  });

  // A rig whose inventory watcher and intent journal a test can replace.
  const rigWith = async (o: { watcher?: Pick<FleetWatcher, 'inventoryNow' | 'triggerDispatch'>; log?: UpdateIntentLog } = {}) => {
    const home = mkTmp('ccrc-settings-continuity-intent-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const base = testDeps(home);
    const updateIntentLog = o.log ?? new UpdateIntentLog(defaultUpdateIntentLogPath(base.cfg.ccrcDir));
    return { coord, updateIntentLog, cfg: base.cfg, intent: updateIntentWriters({ coord, updateIntentLog, cfg: base.cfg, watcher: o.watcher }) };
  };
  const plantBadChannel = (coord: CoordStore): void => {
    coord.db.exec(`INSERT OR REPLACE INTO update_intent (scope, channel, pinnedTag, auto, notify, setAt, setBy) VALUES ('*', 'nightly', NULL, 'off', 'channel', 1, 'x')`);
    expect(coord.intentFor('*')).toMatchObject({ channel: null });
  };

  it('a stored fleet row whose channel this build cannot name is unmeasured for the channel, never the default', async () => {
    const t = await rigWith();
    plantBadChannel(t.coord);
    expect(await t.intent.get(CHANNEL)!.write(change(CHANNEL, null, 'dev'), actor))
      .toEqual({ kind: 'unmeasured', why: 'the stored channel is not one this build can name' });
    expect(t.coord.updateEpoch().epoch).toBe(0);
  });

  it('another field over that row is refused no-channel in the door\'s words, naming the scope that holds it', async () => {
    const t = await rigWith();
    plantBadChannel(t.coord);
    expect(await t.intent.get(NOTIFY)!.write(change(NOTIFY, null, 'stable'), actor))
      .toEqual({ kind: 'refused', word: 'no-channel', detail: '*' });
    expect(t.coord.updateEpoch().epoch).toBe(0);
  });

  it('a store that throws is unmeasured with its message, never a throw', async () => {
    const t = await rigWith();
    vi.spyOn(t.coord, 'intents').mockImplementation(() => { throw new Error('boom'); });
    expect(await t.intent.get(NOTIFY)!.write(change(NOTIFY, null, 'stable'), actor)).toEqual({ kind: 'unmeasured', why: 'boom' });
  });

  it('a journal that cannot be read or written is unmeasured with a fixed sentence, never the error text, and the raw text is logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const RAW = 'EACCES: permission denied, open \'/home/secret/.ccrc/update-intent.log\'';
    const unreadable = await rigWith({ log: { maxEpoch: () => { throw new Error(RAW); }, append: () => undefined } as unknown as UpdateIntentLog });
    expect(await unreadable.intent.get(NOTIFY)!.write(change(NOTIFY, null, 'stable'), actor))
      .toEqual({ kind: 'unmeasured', why: 'the intent journal could not be read — see the server log' });
    const unwritable = await rigWith({ log: { maxEpoch: () => null, append: () => { throw new Error(RAW); } } as unknown as UpdateIntentLog });
    expect(await unwritable.intent.get(NOTIFY)!.write(change(NOTIFY, null, 'stable'), actor))
      .toEqual({ kind: 'unmeasured', why: 'the intent journal could not be written — see the server log' });
    expect(unwritable.coord.updateEpoch().epoch).toBe(0);
    const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).toContain('journal-unreadable');
    expect(logged).toContain('journal-unwritable');
    expect(logged).toContain('/home/secret/.ccrc');
  });

  it('check answers a refusal naming the unreadable node list when nodes() throws, and never rejects', async () => {
    const t = await rigWith();
    vi.spyOn(t.coord, 'nodes').mockImplementation(() => { throw new Error('/home/secret/.ccrc/coord.db is locked'); });
    const w = t.intent.get(AUTO)!;
    const c = await w.check(change(AUTO, null, 'stable'));
    expect(c).toEqual({ refusal: { word: 'nodes-unreadable', detail: 'the node list could not be read' }, warning: null });
    // off never reads the nodes, so it is not refused by a node list that cannot be read.
    expect(await w.check(change(AUTO, 'stable', 'off'))).toEqual({ refusal: null, warning: null });
  });

  it('an auto the door wrote while the inventory sweep ran is moved: the writer does not overwrite it, and the row keeps the door\'s value', async () => {
    let t!: Awaited<ReturnType<typeof rigWith>>;
    const watcher = {
      inventoryNow: async () => {
        // The door's write of `auto: channel`, landing in the sweep's await.
        const r = t.coord.setIntent('*', { auto: 'channel' }, t.updateIntentLog, NOW);
        expect(r.ok).toBe(true);
        await Promise.resolve();
        return [];
      },
      triggerDispatch: () => undefined,
    };
    t = await rigWith({ watcher });
    plant(t.coord, ['verify', 'node-id', 'floor', UPDATE_GATE_CAP]);
    const w = t.intent.get(AUTO)!;
    expect(await w.check(change(AUTO, null, 'stable'))).toEqual({ refusal: null, warning: null });
    expect(await w.write(change(AUTO, null, 'stable'), actor)).toEqual({ kind: 'moved', detail: 'the setting is channel now' });
    expect(t.coord.intentFor('*')).toMatchObject({ auto: 'channel' });
    expect(t.coord.updateEpoch().epoch).toBe(1);
  });

  it('the act stamps the write after the inventory sweep, never before it (review 6231 F4)', async () => {
    let clock = 100;
    let t!: Awaited<ReturnType<typeof rigWith>>;
    const watcher = {
      inventoryNow: async () => { await Promise.resolve(); clock = 200; return []; },
      triggerDispatch: () => undefined,
    };
    t = await rigWith({ watcher });
    plant(t.coord, ['verify', 'node-id', 'floor', UPDATE_GATE_CAP]);
    const done = await applyUpdateIntent({ coord: t.coord, updateIntentLog: t.updateIntentLog, cfg: t.cfg, watcher },
      { scope: '*', patch: { auto: 'stable' } }, () => clock);
    expect(done).toMatchObject({ ok: true, row: { auto: 'stable', setAt: 200 } });
    expect(t.coord.intentFor('*')).toMatchObject({ setAt: 200 });
  });

  it('asks no step-up of its own, as the door asks none', async () => {
    const t = await rig();
    for (const [p, w] of t.intent) expect(w.stepUp(change(p, null, 'dev')), p).toBe(false);
  });
});

describe('the update intent\'s write decision (review 6231 F1)', () => {
  const row = (o: Partial<UpdateIntentRow> = {}): UpdateIntentRow =>
    ({ scope: '*', channel: 'stable', pinnedTag: null, auto: 'off', notify: 'channel', setAt: 1, setBy: 'x', ...o });
  it('refuses the door\'s body words, and answers unmeasured, moved, unchanged or the write', () => {
    expect(decideUpdateIntentWrite('channel', null, 'nightly', undefined)).toEqual({ kind: 'refused', word: 'bad-request', detail: 'field channel' });
    expect(decideUpdateIntentWrite('pinnedTag', null, 'v0.0', undefined)).toEqual({ kind: 'refused', word: 'bad-tag', detail: 'field pinnedTag' });
    // A clear is refused by the body: the fleet row has no "unset".
    expect(decideUpdateIntentWrite('notify', null, undefined, undefined)).toEqual({ kind: 'refused', word: 'bad-request', detail: 'field notify' });
    // A stored channel this build cannot name is unmeasured for the channel only.
    expect(decideUpdateIntentWrite('channel', null, 'dev', row({ channel: null })))
      .toEqual({ kind: 'unmeasured', why: 'the stored channel is not one this build can name' });
    expect(decideUpdateIntentWrite('notify', null, 'stable', row({ channel: null }))).toMatchObject({ kind: 'write' });
    expect(decideUpdateIntentWrite('channel', 'dev', 'stable', row())).toEqual({ kind: 'moved', detail: 'the setting is stable now' });
    expect(decideUpdateIntentWrite('auto', 'stable', 'off', row({ auto: 'channel' }))).toEqual({ kind: 'moved', detail: 'the setting is channel now' });
    // A missing row and a null `from` both read as the entry's default.
    expect(decideUpdateIntentWrite('channel', null, 'stable', undefined)).toEqual({ kind: 'unchanged' });
    expect(decideUpdateIntentWrite('pinnedTag', 'v0.0.10', 'v0.0.10', row({ pinnedTag: 'v0.0.10' }))).toEqual({ kind: 'unchanged' });
    expect(decideUpdateIntentWrite('channel', null, 'dev', undefined)).toEqual({ kind: 'write', scope: '*', patch: { channel: 'dev' } });
    expect(decideUpdateIntentWrite('pinnedTag', 'v0.0.10', null, row({ pinnedTag: 'v0.0.10' })))
      .toEqual({ kind: 'write', scope: '*', patch: { pinnedTag: null } });
  });
  it('the moved check the act asks again answers null while from is live, else the detail', () => {
    expect(updateIntentMoved('auto', null, undefined)).toBeNull();
    expect(updateIntentMoved('auto', 'off', row({ auto: 'off' }))).toBeNull();
    expect(updateIntentMoved('auto', 'off', row({ auto: 'stable' }))).toBe('the setting is stable now');
  });
});
