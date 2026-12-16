// Settings plan 2026-12-13, wave S3, Task 4 (D-9665, review 5959's F7): the readers of this wave's keys in `gatherReadings`, each
// the owner's own reader, with every distinction kept: a stored value composes as that value, the default composes as `null`
// where the catalogue says so, and an owner that cannot answer composes `{"unreadable":true}` and is listed under
// `measured.unreadable`, never a default. Also review F8 of S2's wave: a present fleet row whose channel is a word this build
// cannot name is unreadable, never the default. Neutral names only: this repository is public.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { BACKSTOP_DEFAULT } from '../../shared/renewal-readings.js';
import { LANE_ARM_LANES } from '../../shared/lane-arm.js';
import { SETTINGS_CATALOGUE, entryFor } from '../../shared/settingsCatalogue.js';
import { liveValueAt } from '../../shared/settingsDoc.js';
import { SWITCHES, type MarkerSwitchName } from '../../shared/switches.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { composeDocument } from '../src/settings/compose.js';
import { gatherReadings } from '../src/settings/readings.js';
import { mkTmp } from './tmpHelpers.js';

const PLAIN = 'retiring.automation.plainAutoMemory';
const ADVISOR = 'retiring.automation.coordinatorAdvisor';
const ADVISOR_CAP = 'retiring.automation.coordinatorAdvisorCap';
const COLLECT = 'retiring.automation.collectLane';
const SWEEP = 'retiring.automation.scopeSweep';
const PANE = 'retiring.automation.paneScopeStop';
const ADOPT = 'retiring.automation.delegationAdopt';
const MODE = 'retiring.continuity.renewalMode';
const BACKSTOP = 'retiring.continuity.renewalBackstop';
const lane = (l: string): string => `retiring.lanes.${l}`;
const UNREADABLE = { unreadable: true };

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-settings-readers-'), '.ccrc', 'coord.db')));

/** The marker file a verb-backed row's entry names, as the registry lists it. */
const markerFile = (p: string): string => SWITCHES[entryFor(p)!.switch as MarkerSwitchName].storage.marker;

/** The document over a store, with the registry listing `listing` (`null`: it could not be listed). */
const docOf = async (coord: CoordStore | undefined, listing: readonly string[] | null = []) => {
  const doc = composeDocument(await gatherReadings({
    cfg: { roster: { accounts: [] } as never, authEnabled: true, registryDir: '/nonexistent/registry', ccrcDir: '/nonexistent/ccrc' },
    io: {
      readdirMeasured: async () => (listing === null ? { ok: false, reason: 'unreadable' } : { ok: true, entries: [...listing] }) as never,
      statMeasured: async () => ({ ok: false, reason: 'absent' }) as never,
    },
    coord, decisions: undefined, box: { nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'none' }) }, capNow: undefined,
  }));
  const unreadable = (doc as unknown as { measured: { unreadable: string[] } }).measured.unreadable;
  return { at: (p: string): unknown => liveValueAt(doc, p), unreadable };
};

describe('plain auto memory\'s reader', () => {
  it('the seed is the default (null), a stored choice is itself, a lost row is the default, a failed read is unreadable', async () => {
    const coord = store();
    expect((await docOf(coord)).at(PLAIN)).toBeNull();
    coord.setPlainAutoMemory('on', 5);
    expect((await docOf(coord)).at(PLAIN)).toBe('on');
    coord.setPlainAutoMemory('off', 6);
    expect((await docOf(coord)).at(PLAIN)).toBeNull();
    coord.db.exec('DELETE FROM plain_memory_settings');
    expect((await docOf(coord)).at(PLAIN)).toBeNull();
    coord.db.exec('DROP TABLE plain_memory_settings');
    const d = await docOf(coord);
    expect(d.at(PLAIN)).toEqual(UNREADABLE);
    expect(d.unreadable).toContain(PLAIN);
  });
  it('a word this build does not know is unreadable, never the default; no store is unreadable', async () => {
    const coord = store();
    coord.db.exec("UPDATE plain_memory_settings SET choice = 'maybe'");
    const d = await docOf(coord);
    expect(d.at(PLAIN)).toEqual(UNREADABLE);
    expect(d.unreadable).toContain(PLAIN);
    const none = await docOf(undefined);
    expect(none.at(PLAIN)).toEqual(UNREADABLE);
    expect(none.unreadable).toContain(PLAIN);
  });
});

describe('the coordinator advisor\'s reader (two entries of one stored row)', () => {
  it('a lost row is the default for both; a stored row gives its choice and its cap, the default as null', async () => {
    const coord = store();
    const lost = await docOf(coord);
    expect([lost.at(ADVISOR), lost.at(ADVISOR_CAP)]).toEqual([null, null]);
    coord.setCoordinatorAdvisor({ choice: 'opus', cap: 30, scope: { kind: 'all' } }, 5);
    const set = await docOf(coord);
    expect([set.at(ADVISOR), set.at(ADVISOR_CAP)]).toEqual(['opus', 30]);
    // The cap alone at its default, the choice off: both are the default, so both are null.
    coord.setCoordinatorAdvisor({ choice: 'off', cap: 12, scope: { kind: 'all' } }, 6);
    const back = await docOf(coord);
    expect([back.at(ADVISOR), back.at(ADVISOR_CAP)]).toEqual([null, null]);
  });
  it('a row that holds a value this build does not know, and a failed read, are unreadable for both', async () => {
    const coord = store();
    coord.setCoordinatorAdvisor({ choice: 'opus', cap: 30, scope: { kind: 'all' } }, 5);
    coord.db.exec("UPDATE advisor_settings SET choice = 'gpt'");
    const bad = await docOf(coord);
    expect([bad.at(ADVISOR), bad.at(ADVISOR_CAP)]).toEqual([UNREADABLE, UNREADABLE]);
    expect(bad.unreadable).toEqual(expect.arrayContaining([ADVISOR, ADVISOR_CAP]));
    coord.db.exec('DROP TABLE advisor_settings');
    const gone = await docOf(coord);
    expect([gone.at(ADVISOR), gone.at(ADVISOR_CAP)]).toEqual([UNREADABLE, UNREADABLE]);
    expect(gone.unreadable).toEqual(expect.arrayContaining([ADVISOR, ADVISOR_CAP]));
    expect((await docOf(undefined)).unreadable).toEqual(expect.arrayContaining([ADVISOR, ADVISOR_CAP]));
  });
});

describe('the collect lane\'s reader (the store\'s row, by the door\'s own measure)', () => {
  it('the seed is the default (null), a stored live is live, and a row that is missing, malformed or unreadable is unreadable', async () => {
    const coord = store();
    expect((await docOf(coord)).at(COLLECT)).toBeNull();
    coord.db.exec("UPDATE collect_lane_settings SET choice = 'live', generation = 1");
    expect((await docOf(coord)).at(COLLECT)).toBe('live');
    coord.db.exec("UPDATE collect_lane_settings SET choice = 'off', generation = 2");
    expect((await docOf(coord)).at(COLLECT)).toBeNull();
    coord.db.exec("UPDATE collect_lane_settings SET fleetNodeId = ''");
    const malformed = await docOf(coord);
    expect(malformed.at(COLLECT)).toEqual(UNREADABLE);
    expect(malformed.unreadable).toContain(COLLECT);
    coord.db.exec('DELETE FROM collect_lane_settings');
    const missing = await docOf(coord);
    expect(missing.at(COLLECT)).toEqual(UNREADABLE);
    expect(missing.unreadable).toContain(COLLECT);
    coord.db.exec('DROP TABLE collect_lane_settings');
    expect((await docOf(coord)).at(COLLECT)).toEqual(UNREADABLE);
    expect((await docOf(undefined)).at(COLLECT)).toEqual(UNREADABLE);
  });
});

describe('the verb-backed rows (scope sweep, pane scope stop, delegation adopt): markers in the registry listing', () => {
  it('no marker is the default, a marker set is the other state, and a registry that cannot be listed is unreadable', async () => {
    const coord = store();
    const clear = await docOf(coord, []);
    expect([clear.at(SWEEP), clear.at(PANE), clear.at(ADOPT)]).toEqual([null, null, null]);
    const set = await docOf(coord, [markerFile(SWEEP), markerFile(PANE), markerFile(ADOPT)]);
    expect([set.at(SWEEP), set.at(PANE), set.at(ADOPT)]).toEqual([true, 'live', true]);
    const one = await docOf(coord, [markerFile(PANE)]);
    expect([one.at(SWEEP), one.at(PANE), one.at(ADOPT)]).toEqual([null, 'live', null]);
    const dark = await docOf(coord, null);
    expect([dark.at(SWEEP), dark.at(PANE), dark.at(ADOPT)]).toEqual([UNREADABLE, UNREADABLE, UNREADABLE]);
    expect(dark.unreadable).toEqual(expect.arrayContaining([SWEEP, PANE, ADOPT]));
  });
  it('the markers need no coordination store, only the listing', async () => {
    const d = await docOf(undefined, [markerFile(ADOPT)]);
    expect([d.at(SWEEP), d.at(PANE), d.at(ADOPT)]).toEqual([null, null, true]);
  });
});

describe('the renewal mode\'s reader', () => {
  it('a lost row is the default (null), a stored mode is itself, an unknown word and a failed read are unreadable', async () => {
    const coord = store();
    expect((await docOf(coord)).at(MODE)).toBeNull();
    coord.setRenewalMode('on-schedule', 5);
    expect((await docOf(coord)).at(MODE)).toBe('on-schedule');
    coord.setRenewalMode('when-away', 6);
    expect((await docOf(coord)).at(MODE)).toBeNull();
    coord.db.exec("UPDATE renewal_mode_settings SET mode = 'sometimes'");
    const unknown = await docOf(coord);
    expect(unknown.at(MODE)).toEqual(UNREADABLE);
    expect(unknown.unreadable).toContain(MODE);
    coord.db.exec('DROP TABLE renewal_mode_settings');
    expect((await docOf(coord)).at(MODE)).toEqual(UNREADABLE);
    expect((await docOf(undefined)).at(MODE)).toEqual(UNREADABLE);
  });
});

describe('the renewal backstop\'s reader (never the default in place of an unread row)', () => {
  it('the seed is BACKSTOP_DEFAULT (null), a stored {hour, zone} is itself', async () => {
    const coord = store();
    expect((await docOf(coord)).at(BACKSTOP)).toBeNull();
    coord.setBackstop({ hour: 23, zone: 'Europe/Paris', at: 5 });
    expect((await docOf(coord)).at(BACKSTOP)).toEqual({ hour: 23, zone: 'Europe/Paris' });
    // The same hour in another zone is not the default; the default's own pair, stored, is null again.
    coord.setBackstop({ hour: BACKSTOP_DEFAULT.hour, zone: 'Europe/Paris', at: 6 });
    expect((await docOf(coord)).at(BACKSTOP)).toEqual({ hour: BACKSTOP_DEFAULT.hour, zone: 'Europe/Paris' });
    coord.setBackstop({ hour: BACKSTOP_DEFAULT.hour, zone: BACKSTOP_DEFAULT.zone, at: 7 });
    expect((await docOf(coord)).at(BACKSTOP)).toBeNull();
  });
  it('a missing row, a row outside its bounds, a failed read and no store are unreadable, listed under measured.unreadable', async () => {
    const coord = store();
    coord.db.exec('DELETE FROM renewal_backstop_settings');
    const missing = await docOf(coord);
    expect(missing.at(BACKSTOP)).toEqual(UNREADABLE);
    expect(missing.unreadable).toContain(BACKSTOP);
    const other = store();
    other.db.exec('UPDATE renewal_backstop_settings SET hour = 99');
    expect((await docOf(other)).at(BACKSTOP)).toEqual(UNREADABLE);
    const dropped = store();
    dropped.db.exec('DROP TABLE renewal_backstop_settings');
    expect((await docOf(dropped)).at(BACKSTOP)).toEqual(UNREADABLE);
    const none = await docOf(undefined);
    expect(none.at(BACKSTOP)).toEqual(UNREADABLE);
    expect(none.unreadable).toContain(BACKSTOP);
  });
});

describe('the Shadow lanes\' rows, one reader each (the card\'s own reading of the row)', () => {
  it('a seeded row is the default, a live row is live, a lost row is the default, and every row of the card has its own reading', async () => {
    const coord = store();
    const seeded = await docOf(coord);
    expect(LANE_ARM_LANES.length).toBeGreaterThan(1);
    for (const l of LANE_ARM_LANES) expect([l, seeded.at(lane(l))]).toEqual([l, null]);
    coord.db.exec("UPDATE lane_arm_settings SET choice = 'live' WHERE lane = 'roster-card'");
    const live = await docOf(coord);
    expect(live.at(lane('roster-card'))).toBe('live');
    expect(live.at(lane('continuity'))).toBeNull();
    coord.db.exec("DELETE FROM lane_arm_settings WHERE lane = 'roster-card'");
    expect((await docOf(coord)).at(lane('roster-card'))).toBeNull();
  });
  it('a token this build does not know, and a failed read, are unreadable (only the lane concerned for the first)', async () => {
    const coord = store();
    coord.db.exec("UPDATE lane_arm_settings SET choice = 'mystery' WHERE lane = 'continuity'");
    const d = await docOf(coord);
    expect(d.at(lane('continuity'))).toEqual(UNREADABLE);
    expect(d.unreadable).toContain(lane('continuity'));
    expect(d.at(lane('roster-card'))).toBeNull();
    coord.db.exec('DROP TABLE lane_arm_settings');
    const gone = await docOf(coord);
    for (const l of LANE_ARM_LANES) expect([l, gone.at(lane(l))]).toEqual([l, UNREADABLE]);
    expect(gone.unreadable).toEqual(expect.arrayContaining(LANE_ARM_LANES.map(lane)));
  });
  it('with no store every row is unreadable, and the collection is no longer one unreadable mark', async () => {
    const d = await docOf(undefined);
    for (const l of LANE_ARM_LANES) expect([l, d.at(lane(l))]).toEqual([l, UNREADABLE]);
    expect(d.unreadable).not.toContain('retiring.lanes');
    expect(d.unreadable).toEqual(expect.arrayContaining(LANE_ARM_LANES.map(lane)));
  });
});

describe('the fleet update intent (review F8 of S2\'s wave)', () => {
  const FIELDS = ['channel', 'auto', 'notify', 'pinnedTag'].map((f) => `fleet.update.${f}`);
  it('the seeded row is the default for every field, and a stored value is itself', async () => {
    const coord = store();
    const seeded = await docOf(coord);
    expect(FIELDS.map((p) => seeded.at(p))).toEqual([null, null, null, null]);
    coord.db.exec("UPDATE update_intent SET channel = 'dev', auto = 'stable', notify = 'off', pinnedTag = 'v1.2.3' WHERE scope = '*'");
    const set = await docOf(coord);
    expect(FIELDS.map((p) => set.at(p))).toEqual(['dev', 'stable', 'off', 'v1.2.3']);
  });
  it('no fleet row is the default for every field (no row is not a channel this build cannot name)', async () => {
    const coord = store();
    coord.db.exec("DELETE FROM update_intent WHERE scope = '*'");
    const d = await docOf(coord);
    expect(FIELDS.map((p) => d.at(p))).toEqual([null, null, null, null]);
  });
  it('a present row whose channel is a word this build cannot name has its channel unreadable, never null; the other fields read', async () => {
    const coord = store();
    coord.db.exec("UPDATE update_intent SET channel = 'nightly', auto = 'stable' WHERE scope = '*'");
    const d = await docOf(coord);
    expect(d.at('fleet.update.channel')).toEqual(UNREADABLE);
    expect(d.unreadable).toContain('fleet.update.channel');
    // `pinnedTag` null is a real value ("no pin"), not an unreadable one, and the other two fields read as stored.
    expect([d.at('fleet.update.auto'), d.at('fleet.update.notify'), d.at('fleet.update.pinnedTag')]).toEqual(['stable', null, null]);
    expect(d.unreadable).not.toContain('fleet.update.pinnedTag');
  });
});

describe('every key of this wave has a reader', () => {
  it('no writable entry of the wave answers "no reader", with a store and a listing', async () => {
    const d = await docOf(store(), []);
    const wave = SETTINGS_CATALOGUE.filter((e) => e.write === 'writable'
      && (e.path.startsWith('retiring.automation.') || e.path.startsWith('retiring.continuity.') || e.path.startsWith('fleet.update.')))
      .map((e) => e.path);
    expect(wave.length).toBeGreaterThan(10);
    for (const p of wave) expect([p, d.unreadable.includes(p)]).toEqual([p, false]);
    expect(d.unreadable.some((p) => p.startsWith('retiring.lanes'))).toBe(false);
  });
});
