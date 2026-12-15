// The own-lists lane's deciders (Overlord own lists W2; `shared/ownListsLane.ts`): the next job, what a result stores, and the
// views. Pure: no store, no transport.
import { describe, expect, it } from 'vitest';
import { BUILD_CAPTURE_RETRY_MS } from '../../shared/claudeBuildTrust.js';
import { trustedBuildsNewestFirst } from '../../shared/deliveryLane.js';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import {
  isCurrentOwnLists, nextOwnListsJob, ownListsToStore, ownListsViewsOf, OWN_LISTS_LANE_ROLE,
  type OwnListsCurrent, type OwnListsRow,
} from '../../shared/ownListsLane.js';
import type { OwnListsCaptureResult } from '../../shared/ownListsResult.js';
import { record } from './deliveryLaneHelpers.js';

const AT = 10_000_000;
const D1 = 'a'.repeat(64);
const D2 = 'b'.repeat(64);
const V1 = '0123456789abcdef';
const V2 = 'fedcba9876543210';
const CURRENT: OwnListsCurrent = { digests: { overlord: D1 }, version: V1 };

const row = (build: string, o: Partial<OwnListsRow> = {}): OwnListsRow => ({
  build, digest: D1, role: 'overlord', version: V1, word: 'listed', skills: ['s'], agents: ['a'], builtInTypes: ['t'], evidence: [],
  at: AT - 1000, attempts: 1, lastAttemptAt: AT - 1000, notSent: null, ...o,
});
const attemptOnly = (build: string, o: Partial<OwnListsRow> = {}): OwnListsRow =>
  row(build, { version: null, word: null, skills: null, agents: null, builtInTypes: null, evidence: null, at: null, ...o });

const surface = FLEET_ROLES.overlord.launchProfile.surface;
if (surface === null) throw new Error('the overlord has a surface');
const ownSkill = surface.skills[0] as string;
const ownReader = Object.keys(surface.readerTypes)[0] as string;

const result = (o: Partial<OwnListsCaptureResult> = {}): OwnListsCaptureResult => ({
  recipe: 'own-lists', version: V1, build: '2.1.320', role: 'overlord', digest: D1, word: 'listed',
  skills: ['alpha', ownSkill, 'beta'], agents: ['gamma', ownReader], builtInTypes: ['general-purpose', 'Explore'],
  evidence: [{ check: 'home-empty', clean: true, detail: null }], detail: null, ...o,
});

describe('trustedBuildsNewestFirst', () => {
  it('names passed builds once each, newest first', () => {
    expect(trustedBuildsNewestFirst([record('2.1.310', 'pass'), record('2.1.320', 'pass'), record('2.1.320', 'pass')])).toEqual(['2.1.320', '2.1.310']);
  });
});

describe('nextOwnListsJob', () => {
  it('never names an untrusted build', () => {
    const records = [record('2.1.330', 'queued'), record('2.1.325', 'fail')];
    expect(nextOwnListsJob(records, [], AT, CURRENT)).toBeNull();
    expect(nextOwnListsJob([], [], AT, CURRENT)).toBeNull();
    const beside = [record('2.1.330', 'queued'), record('2.1.310', 'pass')];
    expect(nextOwnListsJob(beside, [], AT, CURRENT)).toEqual({ build: '2.1.310', role: OWN_LISTS_LANE_ROLE, digest: D1 });
  });
  it('picks the newer of two trusted builds with no rows', () => {
    const records = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    expect(nextOwnListsJob(records, [], AT, CURRENT)).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
  });
  it('moves to the older build once the newer is current', () => {
    const records = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    expect(nextOwnListsJob(records, [row('2.1.320')], AT, CURRENT)).toEqual({ build: '2.1.310', role: 'overlord', digest: D1 });
    expect(nextOwnListsJob(records, [row('2.1.320'), row('2.1.310')], AT, CURRENT)).toBeNull();
  });
  it('waits within the retry spacing and does not skip to an older build; picks once past it', () => {
    const records = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    const within = [attemptOnly('2.1.320', { lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS + 1 })];
    expect(nextOwnListsJob(records, within, AT, CURRENT)).toBeNull();
    const past = [attemptOnly('2.1.320', { lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS })];
    expect(nextOwnListsJob(records, past, AT, CURRENT)?.build).toBe('2.1.320');
  });
  it('asks again for a due refused row', () => {
    const records = [record('2.1.320', 'pass')];
    const refused = row('2.1.320', { word: 'unclean', skills: null, agents: null, builtInTypes: null, lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS });
    expect(nextOwnListsJob(records, [refused], AT, CURRENT)?.build).toBe('2.1.320');
  });
  it('asks again for a listed row of another recipe version when due', () => {
    const records = [record('2.1.320', 'pass')];
    const old = row('2.1.320', { version: V2, lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS });
    expect(nextOwnListsJob(records, [old], AT, CURRENT)?.build).toBe('2.1.320');
  });
  it('a row of another digest is not this digest\'s row: the build is queued again', () => {
    const records = [record('2.1.320', 'pass')];
    expect(nextOwnListsJob(records, [row('2.1.320', { digest: D2 })], AT, CURRENT)).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
  });
  it('names no job when the role has no current digest', () => {
    expect(nextOwnListsJob([record('2.1.320', 'pass')], [], AT, { digests: {}, version: V1 })).toBeNull();
  });
});

describe('isCurrentOwnLists', () => {
  it('needs the version, the listed word, both lists and a time', () => {
    expect(isCurrentOwnLists(row('2.1.320'), V1)).toBe(true);
    expect(isCurrentOwnLists(row('2.1.320'), V2)).toBe(false);
    expect(isCurrentOwnLists(row('2.1.320', { word: 'unclean' }), V1)).toBe(false);
    expect(isCurrentOwnLists(row('2.1.320', { skills: null }), V1)).toBe(false);
    expect(isCurrentOwnLists(row('2.1.320', { agents: null }), V1)).toBe(false);
    expect(isCurrentOwnLists(row('2.1.320', { at: null }), V1)).toBe(false);
  });
});

describe('ownListsToStore', () => {
  it('skips another recipe version', () => {
    expect(ownListsToStore(result({ version: V2 }), CURRENT)).toEqual({ kind: 'skip', why: 'another-version' });
  });
  it('skips another digest, and a role with no current digest', () => {
    expect(ownListsToStore(result({ digest: D2 }), CURRENT)).toEqual({ kind: 'skip', why: 'another-digest' });
    expect(ownListsToStore(result(), { digests: {}, version: V1 })).toEqual({ kind: 'skip', why: 'another-digest' });
  });
  it('skips a role with no surface', () => {
    const plain = (Object.keys(FLEET_ROLES) as (keyof typeof FLEET_ROLES)[]).find((r) => FLEET_ROLES[r].launchProfile.surface === null);
    expect(plain).toBeDefined();
    const role = plain as OwnListsCaptureResult['role'];
    expect(ownListsToStore(result({ role }), { digests: { [role]: D1 }, version: V1 })).toEqual({ kind: 'skip', why: 'another-digest' });
  });
  it('stores a refusal with no lists', () => {
    const d = ownListsToStore(result({ word: 'unclean', skills: null, agents: null, builtInTypes: null }), CURRENT);
    expect(d).toMatchObject({ kind: 'store', row: { word: 'unclean', skills: null, agents: null, builtInTypes: null, build: '2.1.320', digest: D1, role: 'overlord', version: V1 } });
  });
  it('stores a refusal with no lists even when the result carried some', () => {
    const d = ownListsToStore(result({ word: 'plugin-name' }), CURRENT);
    expect(d).toMatchObject({ kind: 'store', row: { word: 'plugin-name', skills: null, agents: null, builtInTypes: null } });
  });
  it('stores a listed result with the profile\'s skills and reader types subtracted', () => {
    const d = ownListsToStore(result(), CURRENT);
    expect(d.kind).toBe('store');
    if (d.kind !== 'store') return;
    expect(d.row.skills).toEqual(['alpha', 'beta']);
    expect(d.row.agents).toEqual(['gamma']);
    expect(d.row.builtInTypes).toEqual(['general-purpose', 'Explore']);
    expect(d.row.evidence).toEqual(result().evidence);
  });
});

describe('ownListsViewsOf', () => {
  it('filters by digest and role and orders newest build first', () => {
    const rows = [
      row('2.1.310'), row('2.1.330', { digest: D2 }), row('2.1.320', { word: 'unclean' }), row('2.1.340', { role: 'researcher' }),
      row('not-a-build'),
    ];
    const views = ownListsViewsOf(rows, D1);
    expect(views.map((v) => v.build)).toEqual(['2.1.320', '2.1.310']);
    expect(views[0]).toEqual({ build: '2.1.320', word: 'unclean', version: V1, at: AT - 1000, attempts: 1, lastAttemptAt: AT - 1000, notSent: null });
  });
});
