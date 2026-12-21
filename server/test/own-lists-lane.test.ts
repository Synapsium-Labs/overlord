// The own-lists lane's deciders (Overlord own lists W2; `shared/ownListsLane.ts`): the next job, what a result stores, and the
// views. Pure: no store, no transport.
import { describe, expect, it } from 'vitest';
import { BUILD_CAPTURE_FAIL_CEILING, BUILD_CAPTURE_RETRY_MS } from '../../shared/claudeBuildTrust.js';
import { trustedBuildsNewestFirst } from '../../shared/deliveryLane.js';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import {
  captureAgainPlan, isCurrentOwnLists, nextOwnListsJob, ownListsGivenUp, ownListsServedOf, ownListsToStore, ownListsTryIsFault, ownListsTryOutcome,
  ownListsViewsOf, OWN_LISTS_LANE_ROLE, OWN_LISTS_TRY_OUTCOMES,
  type OwnListsCurrent, type OwnListsRow,
} from '../../shared/ownListsLane.js';
import { OWN_LISTS_CHECKS, OWN_LISTS_ROLES, type OwnListsCaptureResult } from '../../shared/ownListsResult.js';
import { record } from './deliveryLaneHelpers.js';

const AT = 10_000_000;
const D1 = 'a'.repeat(64);
const D2 = 'b'.repeat(64);
const V1 = '0123456789abcdef';
const V2 = 'fedcba9876543210';
const CURRENT: OwnListsCurrent = { digests: { overlord: D1 }, version: V1 };

const row = (build: string, o: Partial<OwnListsRow> = {}): OwnListsRow => ({
  build, digest: D1, role: 'overlord', version: V1, word: 'listed', skills: ['s'], agents: ['a'], builtInTypes: ['t'], evidence: [],
  at: AT - 1000, attempts: 1, lastAttemptAt: AT - 1000, notSent: null, faults: 0, faultVersion: null, unreads: 0, unreadVersion: null, ...o,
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
  // The builds the sessions run (K1): the decider is bounded to the newest trusted build and the builds a session runs.
  const BOTH = ['2.1.310', '2.1.320'];
  it('never names an untrusted build', () => {
    const records = [record('2.1.330', 'queued'), record('2.1.325', 'fail')];
    expect(nextOwnListsJob(records, [], AT, CURRENT, BOTH)).toBeNull();
    expect(nextOwnListsJob([], [], AT, CURRENT, BOTH)).toBeNull();
    const beside = [record('2.1.330', 'queued'), record('2.1.310', 'pass')];
    expect(nextOwnListsJob(beside, [], AT, CURRENT, BOTH)).toEqual({ build: '2.1.310', role: OWN_LISTS_LANE_ROLE, digest: D1 });
  });
  it('picks the newer of two trusted builds with no rows', () => {
    const records = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    expect(nextOwnListsJob(records, [], AT, CURRENT, BOTH)).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
  });
  it('moves to the older build a session runs once the newer is current', () => {
    const records = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    expect(nextOwnListsJob(records, [row('2.1.320')], AT, CURRENT, BOTH)).toEqual({ build: '2.1.310', role: 'overlord', digest: D1 });
    expect(nextOwnListsJob(records, [row('2.1.320'), row('2.1.310')], AT, CURRENT, BOTH)).toBeNull();
  });
  it('waits within the retry spacing and does not skip to an older build; picks once past it', () => {
    const records = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    const within = [attemptOnly('2.1.320', { lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS + 1 })];
    expect(nextOwnListsJob(records, within, AT, CURRENT, BOTH)).toBeNull();
    const past = [attemptOnly('2.1.320', { lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS })];
    expect(nextOwnListsJob(records, past, AT, CURRENT, BOTH)?.build).toBe('2.1.320');
  });
  it('asks again for a due refused row', () => {
    const records = [record('2.1.320', 'pass')];
    const refused = row('2.1.320', { word: 'unclean', skills: null, agents: null, builtInTypes: null, lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS });
    expect(nextOwnListsJob(records, [refused], AT, CURRENT, BOTH)?.build).toBe('2.1.320');
  });
  describe('the retry bound (review 6098 F1)', () => {
    const H = BUILD_CAPTURE_RETRY_MS;
    const both = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    it('a candidate with the ceiling of faults under the current version is given up: skipped, the next candidate is the job', () => {
      const given = attemptOnly('2.1.320', { faults: BUILD_CAPTURE_FAIL_CEILING, faultVersion: V1, lastAttemptAt: AT - 100 * H });
      expect(nextOwnListsJob(both, [given], AT, CURRENT, BOTH)).toEqual({ build: '2.1.310', role: 'overlord', digest: D1 });
      expect(nextOwnListsJob([record('2.1.320', 'pass')], [given], AT, CURRENT, ['2.1.320'])).toBeNull();
    });
    it('the same faults under ANOTHER recipe version do not count: the build is the job (reset by version)', () => {
      const old = attemptOnly('2.1.320', { faults: BUILD_CAPTURE_FAIL_CEILING, faultVersion: V2, lastAttemptAt: AT - H });
      expect(nextOwnListsJob(both, [old], AT, CURRENT, BOTH)?.build).toBe('2.1.320');
      const none = attemptOnly('2.1.320', { faults: BUILD_CAPTURE_FAIL_CEILING, faultVersion: null, lastAttemptAt: AT - H });
      expect(nextOwnListsJob(both, [none], AT, CURRENT, BOTH)?.build).toBe('2.1.320');
    });
    it('the spacing after two faults is two hours: not due at one, due at two', () => {
      const two = (waited: number): OwnListsRow[] => [attemptOnly('2.1.320', { faults: 2, faultVersion: V1, lastAttemptAt: AT - waited })];
      expect(nextOwnListsJob(both, two(H), AT, CURRENT, BOTH)).toBeNull();
      expect(nextOwnListsJob(both, two(2 * H), AT, CURRENT, BOTH)?.build).toBe('2.1.320');
    });
    it('ownListsGivenUp: the counted faults under the current version have reached the ceiling, and nothing else', () => {
      const at = (faults: number, faultVersion: string | null): OwnListsRow => attemptOnly('2.1.320', { faults, faultVersion });
      expect(ownListsGivenUp(undefined, V1)).toBe(false);
      expect(ownListsGivenUp(at(BUILD_CAPTURE_FAIL_CEILING - 1, V1), V1)).toBe(false);
      expect(ownListsGivenUp(at(BUILD_CAPTURE_FAIL_CEILING, V1), V1)).toBe(true);
      expect(ownListsGivenUp(at(BUILD_CAPTURE_FAIL_CEILING + 1, V1), V1)).toBe(true);
      expect(ownListsGivenUp(at(BUILD_CAPTURE_FAIL_CEILING, V2), V1)).toBe(false);
      expect(ownListsGivenUp(at(BUILD_CAPTURE_FAIL_CEILING, null), V1)).toBe(false);
    });
    it('an operator reset (faults 0, no last try, the version kept) names the given-up build on the next pass (own lists W3 step 1)', () => {
      const given = attemptOnly('2.1.320', { faults: BUILD_CAPTURE_FAIL_CEILING, faultVersion: V1, lastAttemptAt: AT - 100 * H });
      const only = [record('2.1.320', 'pass')];
      expect(nextOwnListsJob(only, [given], AT, CURRENT, ['2.1.320'])).toBeNull();
      const reset = attemptOnly('2.1.320', { faults: 0, faultVersion: V1, lastAttemptAt: null });
      expect(ownListsGivenUp(reset, V1)).toBe(false);
      expect(nextOwnListsJob(only, [reset], AT, CURRENT, ['2.1.320'])).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
    });
    it('ownListsTryIsFault: only a try the box ended with no result is a box fault', () => {
      expect(ownListsTryIsFault({ kind: 'unread' })).toBe(false);
      expect(ownListsTryIsFault({ kind: 'unavailable', why: 'unanswered' })).toBe(true);
      expect(ownListsTryIsFault({ kind: 'answered' })).toBe(false);
      expect(ownListsTryIsFault({ kind: 'unavailable', why: 'busy' })).toBe(false);
      expect(ownListsTryIsFault({ kind: 'unavailable', why: 'recipe-not-run' })).toBe(false);
      expect(ownListsTryIsFault({ kind: 'unavailable' })).toBe(false);
    });
    it('a refused row with a stored result holds no faults and is due at one hour (F11)', () => {
      const unclean = row('2.1.320', { word: 'unclean', skills: null, agents: null, builtInTypes: null, faults: 0, faultVersion: V1, lastAttemptAt: AT - H });
      expect(nextOwnListsJob(both, [unclean], AT, CURRENT, BOTH)?.build).toBe('2.1.320');
    });
  });
  // Review 6176 F2: an `unread` answer is no fault, so a head build that keeps answering it would hold every older candidate
  // behind its spacing. At the bound (the counted unreads under the current version) the head is skipped while it waits.
  describe('the unread bound (review 6176 F2)', () => {
    const H = BUILD_CAPTURE_RETRY_MS;
    const both = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    const unreadHead = (unreads: number, waited: number, unreadVersion: string | null = V1): OwnListsRow =>
      attemptOnly('2.1.320', { attempts: unreads, unreads, unreadVersion, lastAttemptAt: AT - waited });
    it('three unreads, then an older session-run candidate is the job while the head waits; the head is the job again after its spacing', () => {
      const head = unreadHead(BUILD_CAPTURE_FAIL_CEILING, H - 1);
      expect(nextOwnListsJob(both, [head], AT, CURRENT, BOTH)).toEqual({ build: '2.1.310', role: 'overlord', digest: D1 });
      expect(nextOwnListsJob(both, [unreadHead(BUILD_CAPTURE_FAIL_CEILING, H)], AT, CURRENT, BOTH)).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
    });
    it('over the bound it is skipped the same way, and the skip is no give-up: no fault counts and the views do not say given up', () => {
      const head = unreadHead(BUILD_CAPTURE_FAIL_CEILING + 4, 0);
      expect(nextOwnListsJob(both, [head], AT, CURRENT, BOTH)?.build).toBe('2.1.310');
      expect(ownListsGivenUp(head, V1)).toBe(false);
      expect(ownListsViewsOf([head], D1, V1)[0]).toMatchObject({ faults: 0, givenUp: false });
    });
    it('below the bound the head inside its window makes the lane wait, as before', () => {
      expect(nextOwnListsJob(both, [unreadHead(BUILD_CAPTURE_FAIL_CEILING - 1, H - 1)], AT, CURRENT, BOTH)).toBeNull();
    });
    it('a version move resets the count: unreads stamped under another version, or with no stamp, do not count', () => {
      expect(nextOwnListsJob(both, [unreadHead(BUILD_CAPTURE_FAIL_CEILING, H - 1, V2)], AT, CURRENT, BOTH)).toBeNull();
      expect(nextOwnListsJob(both, [unreadHead(BUILD_CAPTURE_FAIL_CEILING, H - 1, null)], AT, CURRENT, BOTH)).toBeNull();
    });
    it('a skipped head with no older candidate leaves no job (it is not asked before its spacing)', () => {
      const head = unreadHead(BUILD_CAPTURE_FAIL_CEILING, H - 1);
      expect(nextOwnListsJob(both, [head], AT, CURRENT, ['2.1.320'])).toBeNull();
      expect(nextOwnListsJob(both, [head, row('2.1.310')], AT, CURRENT, BOTH)).toBeNull();
    });
    it('the older candidate keeps its own spacing: skipping the head never sends an older build early', () => {
      const older = attemptOnly('2.1.310', { lastAttemptAt: AT - H + 1 });
      expect(nextOwnListsJob(both, [unreadHead(BUILD_CAPTURE_FAIL_CEILING, H - 1), older], AT, CURRENT, BOTH)).toBeNull();
    });
    it('the spacing the head waits is still its faults\' spacing: two faults and three unreads wait two hours, skipped throughout', () => {
      const head = attemptOnly('2.1.320', { faults: 2, faultVersion: V1, unreads: BUILD_CAPTURE_FAIL_CEILING, unreadVersion: V1, lastAttemptAt: AT - (2 * H - 1) });
      expect(nextOwnListsJob(both, [head], AT, CURRENT, BOTH)?.build).toBe('2.1.310');
      expect(nextOwnListsJob(both, [{ ...head, lastAttemptAt: AT - 2 * H }], AT, CURRENT, BOTH)?.build).toBe('2.1.320');
    });
    // A control on the two early exits only: both answer null before the unread count is read, so this case cannot go red for the
    // bound. The cases around it are the ones that pin it.
    it('the early exits (no current digest, nothing trusted) answer null whatever a head\'s unread count', () => {
      const head = unreadHead(BUILD_CAPTURE_FAIL_CEILING, 0);
      expect(nextOwnListsJob(both, [head], AT, { digests: {}, version: V1 }, BOTH)).toBeNull();
      expect(nextOwnListsJob([], [head], AT, CURRENT, BOTH)).toBeNull();
    });
    it('ownListsTryOutcome: the one word for a sent try, fault only for no answer, unread only for an answer the reader refuses', () => {
      expect(ownListsTryOutcome({ kind: 'unavailable', why: 'unanswered' })).toBe('fault');
      expect(ownListsTryOutcome({ kind: 'unread' })).toBe('unread');
      expect(ownListsTryOutcome({ kind: 'unread', why: 'unanswered' })).toBe('unread');
      for (const a of [{ kind: 'answered' }, { kind: 'unavailable', why: 'busy' }, { kind: 'unavailable', why: 'recipe-not-run' }, { kind: 'unavailable' }]) {
        expect(ownListsTryOutcome(a), JSON.stringify(a)).toBe('none');
      }
      // Every word of the type is some answer's word, and no answer has another.
      const answers = [{ kind: 'unavailable', why: 'unanswered' }, { kind: 'unread' }, { kind: 'answered' }, { kind: 'unavailable', why: 'busy' }];
      expect([...new Set(answers.map(ownListsTryOutcome))].sort()).toEqual([...OWN_LISTS_TRY_OUTCOMES].sort());
      // The fault test is written once: the word is `fault` exactly when the fault predicate says so.
      for (const a of [{ kind: 'unavailable', why: 'unanswered' }, { kind: 'unread' }, { kind: 'answered' }, { kind: 'unavailable', why: 'busy' }]) {
        expect(ownListsTryOutcome(a) === 'fault', JSON.stringify(a)).toBe(ownListsTryIsFault(a));
      }
    });
  });
  it('asks again for a listed row of another recipe version when due', () => {
    const records = [record('2.1.320', 'pass')];
    const old = row('2.1.320', { version: V2, lastAttemptAt: AT - BUILD_CAPTURE_RETRY_MS });
    expect(nextOwnListsJob(records, [old], AT, CURRENT, BOTH)?.build).toBe('2.1.320');
  });
  it('a row of another digest is not this digest\'s row: the build is queued again', () => {
    const records = [record('2.1.320', 'pass')];
    expect(nextOwnListsJob(records, [row('2.1.320', { digest: D2 })], AT, CURRENT, BOTH)).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
  });
  it('a current listed row of ANOTHER role for the same build and digest is not this role\'s row (M2)', () => {
    const other = OWN_LISTS_ROLES.find((r) => r !== OWN_LISTS_LANE_ROLE);
    expect(other).toBeDefined();
    const records = [record('2.1.320', 'pass')];
    expect(nextOwnListsJob(records, [row('2.1.320', { role: other as OwnListsRow['role'] })], AT, CURRENT, BOTH))
      .toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
  });
  it('names no job when the role has no current digest', () => {
    expect(nextOwnListsJob([record('2.1.320', 'pass')], [], AT, { digests: {}, version: V1 }, BOTH)).toBeNull();
  });

  describe('bounded to the builds a session runs (K1)', () => {
    const records = [record('2.1.310', 'pass'), record('2.1.320', 'pass')];
    it('an older trusted build a session runs is a candidate once the newest is current', () => {
      expect(nextOwnListsJob(records, [row('2.1.320')], AT, CURRENT, ['2.1.310'])).toEqual({ build: '2.1.310', role: 'overlord', digest: D1 });
    });
    it('the newest trusted build is a candidate though no session runs it (a new profile is listed before any session moves)', () => {
      expect(nextOwnListsJob(records, [], AT, CURRENT, ['2.1.310'])).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
    });
    it('an older trusted build no session runs is never the job: no back-fill', () => {
      expect(nextOwnListsJob(records, [row('2.1.320')], AT, CURRENT, ['2.1.320'])).toBeNull();
    });
    it.each([[null], [[]], [[null]]] as const)('the fallback for sessionBuilds %j is the newest trusted build only', (sessions) => {
      expect(nextOwnListsJob(records, [], AT, CURRENT, sessions)).toEqual({ build: '2.1.320', role: 'overlord', digest: D1 });
      expect(nextOwnListsJob(records, [row('2.1.320')], AT, CURRENT, sessions)).toBeNull();
    });
    it('a session build that is not trusted is never the job', () => {
      const mixed = [record('2.1.320', 'pass'), record('2.1.300', 'queued'), record('2.1.290', 'fail')];
      expect(nextOwnListsJob(mixed, [row('2.1.320')], AT, CURRENT, ['2.1.300', '2.1.290', '2.1.280'])).toBeNull();
    });
    it('a null in sessionBuilds adds nothing', () => {
      expect(nextOwnListsJob(records, [row('2.1.320')], AT, CURRENT, [null, '2.1.320', null])).toBeNull();
    });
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
    const views = ownListsViewsOf(rows, D1, V1);
    expect(views.map((v) => v.build)).toEqual(['2.1.320', '2.1.310']);
    expect(views[0]).toEqual({
      build: '2.1.320', word: 'unclean', version: V1, at: AT - 1000, attempts: 1, lastAttemptAt: AT - 1000, notSent: null, faults: 0, givenUp: false,
    });
  });

  // Own lists W3 step 1: the operator's console reads the retry bound's standing, through the one give-up rule.
  describe('faults and givenUp', () => {
    const faulty = (build: string, faults: number, faultVersion: string | null = V1): OwnListsRow =>
      attemptOnly(build, { attempts: faults, faults, faultVersion });
    it('a row at the ceiling under the current version is given up, and says its faults', () => {
      const [v] = ownListsViewsOf([faulty('2.1.320', BUILD_CAPTURE_FAIL_CEILING)], D1, V1);
      expect(v).toMatchObject({ faults: BUILD_CAPTURE_FAIL_CEILING, givenUp: true });
    });
    it('a row below the ceiling is not given up, and counts its faults', () => {
      const [v] = ownListsViewsOf([faulty('2.1.320', BUILD_CAPTURE_FAIL_CEILING - 1)], D1, V1);
      expect(v).toMatchObject({ faults: BUILD_CAPTURE_FAIL_CEILING - 1, givenUp: false });
    });
    it('faults under another recipe version count 0 and are not given up', () => {
      const [v] = ownListsViewsOf([faulty('2.1.320', BUILD_CAPTURE_FAIL_CEILING, V2)], D1, V1);
      expect(v).toMatchObject({ faults: 0, givenUp: false });
    });
    it('with no current version nothing is given up and no fault counts', () => {
      const [v] = ownListsViewsOf([faulty('2.1.320', BUILD_CAPTURE_FAIL_CEILING)], D1, undefined);
      expect(v).toMatchObject({ faults: 0, givenUp: false });
    });
    it('the view says given up exactly when the decider skips the build (one rule)', () => {
      for (const f of [0, 1, BUILD_CAPTURE_FAIL_CEILING, BUILD_CAPTURE_FAIL_CEILING + 2]) {
        const r = faulty('2.1.320', f);
        expect(ownListsViewsOf([r], D1, V1)[0]!.givenUp, String(f)).toBe(ownListsGivenUp(r, V1));
      }
    });
    it('ownListsGivenUp itself answers false with no current version, whatever the row holds (the one place the rule is written)', () => {
      expect(ownListsGivenUp(faulty('2.1.320', BUILD_CAPTURE_FAIL_CEILING), undefined)).toBe(false);
      expect(ownListsGivenUp(faulty('2.1.320', BUILD_CAPTURE_FAIL_CEILING, null), undefined)).toBe(false);
    });
  });
});

// The operator's Capture again, decided (own lists W3 step 1; fix round 1): which of the two captures moves, and the words.
describe('captureAgainPlan', () => {
  const given = attemptOnly('2.1.320', { faults: BUILD_CAPTURE_FAIL_CEILING, faultVersion: V1 });
  const notGiven = attemptOnly('2.1.320', { faults: BUILD_CAPTURE_FAIL_CEILING - 1, faultVersion: V1 });
  const failed = { capture: 'fail' } as const;
  const passed = { capture: 'pass' } as const;
  const TRUST = 'build 2.1.320 is queued for its capture again: the test box gets it on the next pass while a session runs this build';

  it('a failed trust row alone is requeued, with the trust words', () => {
    expect(captureAgainPlan('2.1.320', failed, undefined, V1)).toEqual({ kind: 'act', requeueTrust: true, resetOwnLists: false, words: TRUST });
    expect(captureAgainPlan('2.1.320', failed, notGiven, V1)).toEqual({ kind: 'act', requeueTrust: true, resetOwnLists: false, words: TRUST });
  });
  it('a given-up own-lists row alone is reset, with the own-lists words, whether the trust row passed, is queued or is absent', () => {
    for (const trust of [passed, { capture: 'queued' } as const, undefined]) {
      const plan = captureAgainPlan('2.1.320', trust, given, V1);
      expect(plan).toMatchObject({ kind: 'act', requeueTrust: false, resetOwnLists: true });
      expect((plan as { words: string }).words).toBe('build 2.1.320 is queued for its own-lists capture again: the test box gets it on the next pass while a session runs this build or it is the newest trusted build');
    }
  });
  it('both: both move, and the words say both', () => {
    const plan = captureAgainPlan('2.1.320', failed, given, V1);
    expect(plan).toEqual({ kind: 'act', requeueTrust: true, resetOwnLists: true, words: `${TRUST}; its own-lists capture is queued again with it` });
  });
  it('neither, with a row of either kind: a conflict that says both reasons', () => {
    const conflict = { kind: 'refuse', error: 'conflict', detail: 'build 2.1.320 has not failed its capture and its own-lists capture is not given up' };
    expect(captureAgainPlan('2.1.320', passed, notGiven, V1)).toEqual(conflict);
    expect(captureAgainPlan('2.1.320', passed, undefined, V1)).toEqual(conflict);
    expect(captureAgainPlan('2.1.320', undefined, notGiven, V1)).toEqual(conflict);
  });
  it('no trust row and no own-lists row: not found', () => {
    expect(captureAgainPlan('2.1.320', undefined, undefined, V1)).toEqual({ kind: 'refuse', error: 'not-found', detail: 'no build 2.1.320 is recorded' });
  });
  it('a server that binds no recipe version gives up nothing: a given-up-looking row is a conflict, a failed trust row still moves', () => {
    expect(captureAgainPlan('2.1.320', passed, given, undefined)).toMatchObject({ kind: 'refuse', error: 'conflict' });
    expect(captureAgainPlan('2.1.320', failed, given, undefined)).toMatchObject({ kind: 'act', requeueTrust: true, resetOwnLists: false });
  });
  it('faults counted under another recipe version are not a give-up', () => {
    const other = attemptOnly('2.1.320', { faults: BUILD_CAPTURE_FAIL_CEILING, faultVersion: V2 });
    expect(captureAgainPlan('2.1.320', passed, other, V1)).toMatchObject({ kind: 'refuse', error: 'conflict' });
  });
});

describe('ownListsServedOf (the one read of the Overlord\'s own lists, with the M3 evidence re-check)', () => {
  const CLEAN = OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null }));
  const served = (build: string, o: Partial<OwnListsRow> = {}): OwnListsRow => row(build, { evidence: CLEAN, ...o });
  const OK = { '2.1.320': { agents: ['a'], skills: ['s'] } };

  it('empty rows serve no build', () => {
    expect(ownListsServedOf([], D1, V1)).toEqual({});
  });
  it('a current listed row of the digest serves its build with its lists', () => {
    expect(ownListsServedOf([served('2.1.320')], D1, V1)).toEqual(OK);
    expect(ownListsServedOf([served('2.1.320'), served('2.1.321', { skills: ['s2'], agents: [] })], D1, V1)).toEqual({
      ...OK, '2.1.321': { agents: [], skills: ['s2'] },
    });
  });
  it('leaves out another digest', () => {
    expect(ownListsServedOf([served('2.1.320', { digest: D2 })], D1, V1)).toEqual({});
  });
  it('leaves out another role', () => {
    const other = OWN_LISTS_ROLES.find((r) => r !== OWN_LISTS_LANE_ROLE);
    expect(other).toBeDefined();
    expect(ownListsServedOf([served('2.1.320', { role: other as OwnListsRow['role'] })], D1, V1)).toEqual({});
  });
  it('leaves out an older recipe version', () => {
    expect(ownListsServedOf([served('2.1.320', { version: V2 })], D1, V1)).toEqual({});
  });
  it.each(['unclean', 'plugin-name', 'unmeasured'] as const)('leaves out the word %s', (word) => {
    expect(ownListsServedOf([served('2.1.320', { word })], D1, V1)).toEqual({});
  });
  it('leaves out a row with a list null', () => {
    expect(ownListsServedOf([served('2.1.320', { skills: null })], D1, V1)).toEqual({});
    expect(ownListsServedOf([served('2.1.320', { agents: null })], D1, V1)).toEqual({});
  });
  it('leaves out a row with no time', () => {
    expect(ownListsServedOf([served('2.1.320', { at: null })], D1, V1)).toEqual({});
  });
  describe('the evidence re-check (M3)', () => {
    it('leaves out null evidence', () => {
      expect(ownListsServedOf([served('2.1.320', { evidence: null })], D1, V1)).toEqual({});
    });
    it('leaves out empty evidence', () => {
      expect(ownListsServedOf([served('2.1.320', { evidence: [] })], D1, V1)).toEqual({});
    });
    it('leaves out evidence with one check missing', () => {
      expect(ownListsServedOf([served('2.1.320', { evidence: CLEAN.slice(1) })], D1, V1)).toEqual({});
    });
    it('leaves out evidence with one check not clean', () => {
      const dirty = CLEAN.map((e, i) => (i === 0 ? { ...e, clean: false, detail: 'a file' } : e));
      expect(ownListsServedOf([served('2.1.320', { evidence: dirty })], D1, V1)).toEqual({});
    });
    // Review 6176 F5: a row the lane's writer could not have produced, a check named twice, once unclean and once clean.
    it('leaves out evidence that names a check twice, once not clean and once clean', () => {
      const twice = [{ ...CLEAN[0]!, clean: false, detail: 'a file' }, ...CLEAN];
      expect(ownListsServedOf([served('2.1.320', { evidence: twice })], D1, V1)).toEqual({});
    });
    it('leaves out evidence that names a clean check twice', () => {
      expect(ownListsServedOf([served('2.1.320', { evidence: [CLEAN[0]!, ...CLEAN] })], D1, V1)).toEqual({});
    });
  });
  it('one bad row never hides a good one', () => {
    expect(ownListsServedOf([served('2.1.321', { evidence: [] }), served('2.1.320')], D1, V1)).toEqual(OK);
  });
});
