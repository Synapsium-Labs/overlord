// Settings plan 2026-12-13, wave S3, Task 2 and the writer half of Task 3, part 2c: the renewal mode, the renewal backstop and the
// update intent at fleet scope. Each door's write decision (the table), its settings writer over a real coordination store
// (applies, the feed row, `moved`, `unchanged`, the refusals in the door's own words, `unmeasured`), and the registered shape.
// Neutral names only: this repository is public.
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { BACKSTOP_DEFAULT } from '../../shared/renewal-readings.js';
import { SETTINGS_CATALOGUE } from '../../shared/settingsCatalogue.js';
import { resolveChange, type ResolvedChange } from '../../shared/settingsDoc.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore, type NodeMeasurement } from '../src/coord/store.js';
import { UpdateIntentLog, defaultUpdateIntentLogPath } from '../src/coord/updateintentlog.js';
import { BACKSTOP_ENTRY, BACKSTOP_PATH, decideBackstopWrite } from '../src/continuity/renewalBackstopDecide.js';
import { RENEWAL_MODE_PATH, decideRenewalModeWrite } from '../src/continuity/renewalModeDecide.js';
import { renewalSettingWriters } from '../src/continuity/renewalSettings.js';
import { NotifyLog } from '../src/notifylog.js';
import { noticeSink } from '../src/notice.js';
import { registerSettingWriters } from '../src/settings/ports.js';
import { FLEET_LABEL } from '../src/update/inventory.js';
import { UPDATE_GATE_CAP } from '../src/update/resolve.js';
import { updateIntentWriters } from '../src/update/updateIntentSetting.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

afterEach(() => { vi.restoreAllMocks(); });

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
    expect(decideRenewalModeWrite(null, 'on-schedule', { kind: 'unreadable', detail: 'x' })).toMatchObject({ kind: 'unmeasured' });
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

  it('asks no step-up of its own, as the door asks none', async () => {
    const t = await rig();
    for (const [p, w] of t.intent) expect(w.stepUp(change(p, null, 'dev')), p).toBe(false);
  });
});
