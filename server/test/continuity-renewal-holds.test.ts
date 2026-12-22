// Overlord W1, the renewal readings PR H (plan `w1-renewal-readings.md` Task 11; spec §3.6): the launch profile's account hold.
// The deciders' cases are written once in `sim/renewalHoldReadingSets.ts` and run here against the real modules; the generations
// pass's hold step (`holdOverlordStart`) runs against a real coord.db, with the designation read handed in, so a start that
// loaded what the profile does not list holds its account once, an unmeasured verdict holds nothing and is asked again, a
// settled start's report is still read each pass but nothing is decided or written for it again, and nobody designated reads and
// writes nothing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import * as readings from '../src/continuity/renewalReadings.js';
import * as shared from '../../shared/renewal-readings.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { expectedSurfaceOf } from '../src/continuity/sandboxCheck.js';
import { holdOverlordStart } from '../src/continuity/generationsLane.js';
import type { GenRow } from '../src/continuity/continuityStore.js';
import type { StartLoadsReport } from '../src/continuity/startLoads.js';
import type { DesignationRead, DesignationView } from '../../shared/overlord-designation.js';
import { sourceOfSymbol } from './scan/symbols.js';
import { heldOutOfListCases, holdOfStartCases, holdsAppliedCases, holdTargetCases, installBehindCases } from './sim/renewalHoldReadingSets.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { readinessLaneOver } from '../src/coord/overlordReadinessWiring.js';
import type { ReadinessLanePort } from '../src/coord/overlordReadinessLane.js';
import { parseRoster } from '../../shared/roster.js';
import { Bus } from '../src/bus.js';
import { buildServer } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { fakeTime } from './fakeTime.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { testDeps } from './helpers.js';

afterEach(removeTmpFixtures);

describe('holdOfStart (PR H)', () => {
  for (const [name, fn] of Object.entries(holdOfStartCases(readings))) it(name, fn);
});
describe('holdTargetOf (PR H)', () => {
  for (const [name, fn] of Object.entries(holdTargetCases(readings))) it(name, fn);
});
describe('holdsAppliedOf (PR H, fix round 1 F1)', () => {
  for (const [name, fn] of Object.entries(holdsAppliedCases(readings))) it(name, fn);
});
describe('heldOutOfList (PR H, L0)', () => {
  for (const [name, fn] of Object.entries(heldOutOfListCases(shared))) it(name, fn);
});
describe('overlordInstallBehindOf, startDigestDiffersOf and buildsAgreeOf (PR H, question 5)', () => {
  for (const [name, fn] of Object.entries(installBehindCases(readings))) it(name, fn);
});

// ---------------------------------------------------------------------------------------------------- the generations pass's hold

const BODY = 'lane-a-overlord';
const NOW = 1_800_000_000_000;
const view = (): DesignationView => ({
  bound: { sessionId: BODY, generation: 'g1' }, pending: null, term: 2, designatedTerm: 2, model: 'opus',
  accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'flag-off', lastAttempt: null, stopsOwed: [],
});
const BOUND: DesignationRead = { kind: 'designated', sessionId: BODY, term: 2, row: view() };
const NONE: DesignationRead = { kind: 'not-designated', row: null };
const expected = expectedSurfaceOf('overlord', {})!; // the store's table is empty here, so no build is listed

/** A real store, the session's `startup` start, and the hold step's deps over it with the designation handed in; every read and
 *  write the step makes is counted. */
function rig(designation: DesignationRead = BOUND) {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-holds-pass-'), 'coord.db')));
  const start = s.insertStart({ sessionId: BODY, reportId: 'r-0001', uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: 'g1', reportedAt: NOW - 60_000, receivedAt: NOW - 60_000 });
  if (!start.ok) throw new Error('start not recorded');
  const calls: string[] = [];
  const logs: string[] = [];
  const coord = {
    designationRead: () => { calls.push('designation'); return designation; },
    startLoadsOfNewestStart: (id: string) => { calls.push(`loads:${id}`); return s.startLoadsOfNewestStart(id); },
    holdAccount: (h: { lane: string; startId: number; at: number }) => { calls.push(`hold:${h.lane}:${h.startId}`); return s.holdAccount(h); },
    claudeBuildOwnLists: (digest: string, version: string) => { calls.push('own-lists'); return s.claudeBuildOwnLists(digest, version); },
  };
  const deps = { coord, holdsSettled: new Set<number>(), log: (l: string) => { logs.push(l); } };
  const gen = { id: 1, identity: 'overlord', sessionId: BODY, role: 'overlord', lane: 'lane-a', startId: start.id } as unknown as GenRow;
  return { s, startId: start.id, calls, logs, deps, gen };
}

/** A loads report whose every kind the server's own profile lists, then `loaded` laid over it. */
const report = (over: Partial<StartLoadsReport['loaded']> = {}): StartLoadsReport => ({
  fromId: BODY, fromUuid: '11111111-2222-3333-4444-555555555555', reportId: 'r-0001', profileRole: 'overlord', profileDigest: expected.digest, launchRc: 'off', claudeVersion: '9.9.9-unlisted',
  permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, bodySha256: 'b'.repeat(64), reportedAt: NOW - 59_000,
  loaded: {
    instructions: [{ type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: expected.constitutionSha256 }],
    hooks: [expected.hookSha256], skills: [...expected.skills], agents: [...expected.readerTypes],
    tools: [...expected.tools, `mcp__${expected.toolServer}__act`], toolServers: [expected.toolServer], startContext: [], ...over,
  },
});
const FOREIGN_HOOK = (): Partial<StartLoadsReport['loaded']> => ({ hooks: [expected.hookSha256, 'd'.repeat(64)] });

describe('holdOverlordStart: the generations pass\'s account hold (PR H, Task 11)', () => {
  it('a start that loaded what the profile does not list, from the account\'s own config, holds its account, once per start', () => {
    const r = rig();
    expect(r.s.insertStartLoads(BODY, report(FOREIGN_HOOK()), NOW)).toMatchObject({ ok: true });
    holdOverlordStart(r.deps, [r.gen], NOW);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: ['lane-a'] });
    expect(r.calls).toEqual(['designation', `loads:${BODY}`, 'own-lists', `hold:lane-a:${r.startId}`]);
    expect(r.logs).toHaveLength(1);
    // settled: its loads report is still read each pass, but the decision and the write are skipped (one write, ever)
    expect(r.deps.holdsSettled.has(r.startId)).toBe(true);
    holdOverlordStart(r.deps, [r.gen], NOW + 30_000);
    expect(r.calls.filter((c) => c.startsWith('loads:'))).toHaveLength(2);
    expect(r.calls.filter((c) => c.startsWith('hold:'))).toHaveLength(1);
  });

  it('a verdict that is unmeasured on the first pass (no loads report yet) and fails on the next holds on the next (F10)', () => {
    const r = rig();
    holdOverlordStart(r.deps, [r.gen], NOW);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: [] });
    expect(r.deps.holdsSettled.size).toBe(0);
    r.s.insertStartLoads(BODY, report(FOREIGN_HOOK()), NOW + 10_000);
    holdOverlordStart(r.deps, [r.gen], NOW + 30_000);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: ['lane-a'] });
  });

  it('an unmeasured property never holds an account, and the start is asked again each pass', () => {
    const r = rig();
    r.s.insertStartLoads(BODY, report({ hooks: 'unmeasured' }), NOW);
    holdOverlordStart(r.deps, [r.gen], NOW);
    holdOverlordStart(r.deps, [r.gen], NOW + 30_000);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: [] });
    expect(r.calls.filter((c) => c.startsWith('loads:'))).toHaveLength(2);
    expect(r.calls.filter((c) => c.startsWith('hold:'))).toEqual([]);
    // never settled, so the next pass decides again (a mutant that settles an unmeasured verdict goes red here)
    expect(r.deps.holdsSettled.size).toBe(0);
  });

  it('a start that ran another launch profile holds nothing, even with a foreign hook, and is settled (F2; A2: settled with no hold)', () => {
    const r = rig();
    r.s.insertStartLoads(BODY, { ...report(FOREIGN_HOOK()), profileDigest: 'e'.repeat(64) }, NOW);
    holdOverlordStart(r.deps, [r.gen], NOW);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: [] });
    expect(r.calls.filter((c) => c.startsWith('hold:'))).toEqual([]);
    expect(r.deps.holdsSettled.has(r.startId)).toBe(true);
  });

  it('a property the workspace loaded never holds an account', () => {
    const r = rig();
    const parent = { type: 'Project', name: 'CLAUDE.md', inWorkspace: false, sha256: 'c'.repeat(64) };
    r.s.insertStartLoads(BODY, report({ skills: [...expected.skills], agents: [...expected.readerTypes],
      instructions: [{ type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: expected.constitutionSha256 }, parent] }), NOW);
    // the build's own lists are not measured here, so pass a verdict through the real profile with this build's lists unread:
    // the skills and agents read unmeasured and keep the start open; the instruction failure alone never holds
    holdOverlordStart(r.deps, [r.gen], NOW);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: [] });
    expect(r.calls.filter((c) => c.startsWith('hold:'))).toEqual([]);
  });

  it('a cleared hold is never put back by the same start asked again after a restart (a fresh memo)', () => {
    const r = rig();
    r.s.insertStartLoads(BODY, report(FOREIGN_HOOK()), NOW);
    holdOverlordStart(r.deps, [r.gen], NOW);
    expect(r.s.clearAccountHold({ lane: 'lane-a', by: 'device-1', at: NOW + 1 })).toEqual({ ok: true, changed: true });
    holdOverlordStart({ ...r.deps, holdsSettled: new Set() }, [r.gen], NOW + 30_000);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: [] });
  });

  it('nobody designated: nothing is read and nothing is written', () => {
    const r = rig(NONE);
    r.s.insertStartLoads(BODY, report(FOREIGN_HOOK()), NOW);
    holdOverlordStart(r.deps, [r.gen], NOW);
    expect(r.calls).toEqual(['designation']); // and the own-lists table is not read either: no 'own-lists' call
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: [] });
    expect(r.s.db.prepare('SELECT COUNT(*) AS n FROM overlord_account_holds').get()).toEqual({ n: 0 });
  });

  it('a generation of another session, a start newer than the generation, or no memo, holds nothing', () => {
    const r = rig();
    r.s.insertStartLoads(BODY, report(FOREIGN_HOOK()), NOW);
    holdOverlordStart(r.deps, [{ ...r.gen, sessionId: 'lane-b-overlord' } as GenRow], NOW);
    holdOverlordStart(r.deps, [{ ...r.gen, startId: r.startId - 1 } as GenRow], NOW);
    holdOverlordStart({ coord: r.deps.coord, log: r.deps.log }, [r.gen], NOW);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: [] });
    expect(r.deps.holdsSettled.size).toBe(0);
  });

  it('a refused write holds nothing yet, is logged, and is asked again', () => {
    const r = rig();
    r.s.insertStartLoads(BODY, report(FOREIGN_HOOK()), NOW);
    r.s.db.exec("CREATE TRIGGER fail_hold BEFORE INSERT ON overlord_account_holds BEGIN SELECT RAISE(ABORT, 'forced'); END");
    holdOverlordStart(r.deps, [r.gen], NOW);
    expect(r.deps.holdsSettled.size).toBe(0);
    expect(r.logs.join('\n')).toContain('could not be written');
    r.s.db.exec('DROP TRIGGER fail_hold');
    holdOverlordStart(r.deps, [r.gen], NOW + 30_000);
    expect(r.s.accountHolds()).toEqual({ ok: true, lanes: ['lane-a'] });
  });

  it('the pass asks the hold step once, over the live generations it judges (the source pin)', () => {
    const body = sourceOfSymbol('server/src/continuity/generationsLane.ts', 'generationsPass');
    expect(body.match(/holdOverlordStart\(/g)).toHaveLength(1);
    expect(body).toContain('if (gens.ok) holdOverlordStart(deps, gens.rows, now);');
  });
});

describe('the readiness wiring reads the holds from the store (PR H)', () => {
  /** The lane's port as the composition builds it over a real store (read through the lane's private field). */
  const portOver = (s: CoordStore): ReadinessLanePort => {
    const roster = { accounts: [] as never[], byId: new Map() };
    const lane = readinessLaneOver({ db: s.db, coord: s, operatorModel: undefined, limits: () => null,
      deps: { cfg: { roster }, time: { clock: { wall: () => NOW, mono: () => 1 } } } as never });
    return (lane as unknown as { port: ReadinessLanePort }).port;
  };

  it('the standing holds read, never not-wired; an unreadable table reads unmeasured', () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-holds-readiness-'), 'coord.db')));
    const port = portOver(s);
    expect(port.holds()).toEqual({ kind: 'read', lanes: [] });
    s.holdAccount({ lane: 'lane-a', startId: 1, at: NOW });
    expect(port.holds()).toEqual({ kind: 'read', lanes: ['lane-a'] });
    s.db.exec('DROP TABLE overlord_account_holds');
    expect(port.holds()).toEqual({ kind: 'unmeasured' });
  });

  it('the candidates the wiring builds leave a standing hold out (F4: the readiness wiring\'s builder)', () => {
    const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-holds-readiness-c-'), 'coord.db')));
    const lane = readinessLaneOver({ db: s.db, coord: s, operatorModel: undefined, limits: () => null,
      deps: { cfg: { roster: TWO_LANES }, time: { clock: { wall: () => NOW, mono: () => 1 } } } as never });
    const port = (lane as unknown as { port: ReadinessLanePort }).port;
    const ids = (held: Parameters<ReadinessLanePort['candidates']>[1]) => {
      const c = port.candidates(BOUND, held);
      return c.kind === 'candidates' ? c.list.map((x) => x.id) : c.kind;
    };
    expect(ids({ ok: true, lanes: [] })).toEqual(['lane-a', 'lane-b']);
    expect(ids({ ok: true, lanes: ['lane-a'] })).toEqual(['lane-b']);
  });
});

/** Two Anthropic accounts in the designation's pool. */
const TWO_LANES = parseRoster({ version: 1, accounts: [
  { id: 'lane-a', label: 'lane-a', configDirSuffix: '.lane-a', exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic',
    pool: 'pool-a', fableBilling: 'included', continuity: { recordedAt: 1 } },
  { id: 'lane-b', label: 'lane-b', configDirSuffix: '.lane-b', exec: { kind: 'generated' }, homeAble: true, hue: 'violet', telemetry: 'anthropic',
    pool: 'pool-a', fableBilling: 'included', continuity: { recordedAt: 1 } },
] });

describe('the ladder\'s load line reads the holds (F4: the composed server\'s builder)', () => {
  it('a hold on the one account under the line leaves only an account past it: the 95% row stands, and lifts on the clear', async () => {
    const S = Math.floor(NOW / 1000);
    const fixture = testDeps();
    const db = openCoordDb(':memory:');
    const coord = new CoordStore(db);
    const bus = new Bus();
    const deps = { ...fixture, cfg: { ...fixture.cfg, roster: TWO_LANES }, coord, time: fakeTime({ wallMs: NOW }).ports };
    const watcher = quietAtTestEnd(new FleetWatcher(deps, bus, 2000));
    const limit = (pct: number) => ({ five: pct, seven: pct, ts: S - 30, fiveResetAt: S + 9_000, sevenResetAt: S + 300_000,
      fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false });
    vi.spyOn(watcher, 'currentLimits').mockReturnValue({ listedAt: NOW, limits: { 'lane-a': limit(96), 'lane-b': limit(10) } });
    try {
      db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
        VALUES (1, 'overlord-a', 'generation-a', 1, 1, 'opus', '{"pools":["pool-a"],"untagged":false}', 'actor', 1)`);
      const app = await buildServer(deps, bus, watcher);
      try {
        const row = async () => {
          const res = await app.inject('/api/overlord/ladder');
          expect(res.statusCode).toBe(200);
          return res.json().conditions.find((c: { cause: string }) => c.cause === 'load-past-95');
        };
        expect(await row()).toMatchObject({ reading: 'lifted' });
        coord.holdAccount({ lane: 'lane-b', startId: 1, at: NOW });
        expect(await row()).toMatchObject({ reading: 'standing' });
        coord.clearAccountHold({ lane: 'lane-b', by: 'device-1', at: NOW + 1 });
        expect(await row()).toMatchObject({ reading: 'lifted' });
      } finally { await app.close(); }
    } finally { db.close(); }
  });
});

// Explain a failed Overlord start, slice `hold-reason` (issue #5570): a standing hold carries `checks`, each failed launch check as
// `{ check, reason }` and no more, or null when none was recorded. The checks are a set: no case here reads their order.
// @promise OVD-S105
it.fails('a hold records the checks its start failed, and a later failing start\'s hold carries its own', () => {
  // The holds read with each hold's checks in one order, so an answer and what is expected of it compare as sets.
  const asSet = (read: unknown): unknown => {
    const holds = (read as { holds: { checks?: { check: string }[] }[] }).holds;
    return { ...read as object, holds: holds.map((h) => ({ ...h, checks: h.checks?.slice().sort((a, b) => (a.check < b.check ? -1 : 1)) })) };
  };
  const r = rig();
  const servers = [expected.toolServer, 'notes'];
  r.s.insertStartLoads(BODY, report({ tools: [...expected.tools, `mcp__${expected.toolServer}__act`, 'mcp__notes__search'], toolServers: servers }), NOW);
  holdOverlordStart(r.deps, [r.gen], NOW);
  const hold = { lane: 'lane-a', cause: 'launch-profile-unmet', heldAt: NOW };
  const toolServers = { check: 'tool-servers', reason: 'not-in-profile' };
  const first = { ok: true, holds: [{ ...hold, startId: r.startId, checks: [{ check: 'tools', reason: 'not-in-profile' }, toolServers] }] };
  expect(asSet(r.s.standingHolds())).toEqual(asSet(first));
  // The hold itself keeps them: with that start's report gone, they still read the same.
  expect(r.s.db.prepare('DELETE FROM continuity_start_loads WHERE startId = ?').run(r.startId).changes).toBe(1);
  expect(asSet(r.s.standingHolds())).toEqual(asSet(first));
  // A hold names the newest failing start, so its checks are that start's; the date stays the first hold's.
  const later = r.s.insertStart({ sessionId: BODY, reportId: 'r-0002', uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: 'g1', reportedAt: NOW, receivedAt: NOW });
  const startId = later.ok ? later.id : -1;
  r.s.insertStartLoads(BODY, { ...report({ toolServers: servers }), reportId: 'r-0002' }, NOW + 1);
  holdOverlordStart(r.deps, [{ ...r.gen, startId } as GenRow], NOW + 2);
  expect(r.s.standingHolds()).toEqual({ ok: true, holds: [{ ...hold, startId, checks: [toolServers] }] });
  // An account held again after the operator's clear carries the new start's checks and date, and nothing of the cleared hold's.
  expect(r.s.clearAccountHold({ lane: 'lane-a', by: 'device-1', at: NOW + 3 })).toEqual({ ok: true, changed: true });
  const again = r.s.insertStart({ sessionId: BODY, reportId: 'r-0003', uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: 'g1', reportedAt: NOW, receivedAt: NOW });
  const heldAgain = again.ok ? again.id : -1;
  r.s.insertStartLoads(BODY, { ...report({ tools: [...expected.tools, 'mcp__notes__search'], toolServers: [], instructions: [], hooks: [] }), reportId: 'r-0003' }, NOW + 4);
  holdOverlordStart(r.deps, [{ ...r.gen, startId: heldAgain } as GenRow], NOW + 5);
  expect(asSet(r.s.standingHolds())).toEqual(asSet({ ok: true, holds: [{ ...hold, startId: heldAgain, heldAt: NOW + 5, checks: [
    { check: 'tools', reason: 'not-in-profile' }, { check: 'tool-servers', reason: 'not-loaded' }, { check: 'instructions', reason: 'not-loaded' },
    { check: 'hooks', reason: 'not-loaded' },
  ] }] }));
  // A newer start that failed nothing, its build's own lists not measured, moves no hold: the row stays byte for byte.
  const row = r.s.db.prepare('SELECT * FROM overlord_account_holds').all();
  const clean = r.s.insertStart({ sessionId: BODY, reportId: 'r-0004', uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
    model: 'claude-opus-5-5', rowIncarnation: 'g1', reportedAt: NOW, receivedAt: NOW });
  r.s.insertStartLoads(BODY, { ...report(), reportId: 'r-0004' }, NOW + 6);
  holdOverlordStart(r.deps, [{ ...r.gen, startId: clean.ok ? clean.id : -1 } as GenRow], NOW + 7);
  expect(r.s.db.prepare('SELECT * FROM overlord_account_holds').all()).toEqual(row);
});

// @promise OVD-S107
it.fails('a hold written before the record reads as not recorded, even when its own start\'s report could be checked again', () => {
  const r = rig();
  r.s.insertStartLoads(BODY, report({ toolServers: [expected.toolServer, 'notes'] }), NOW);
  // The row as the server before this change wrote it: its four columns and nothing else.
  r.s.db.prepare("INSERT INTO overlord_account_holds (lane, cause, startId, heldAt) VALUES ('lane-a', 'launch-profile-unmet', ?, ?)")
    .run(r.startId, NOW - 86_400_000);
  const older = { ok: true, holds: [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: r.startId, heldAt: NOW - 86_400_000, checks: null }] };
  expect(r.s.standingHolds()).toEqual(older);
  holdOverlordStart(r.deps, [r.gen], NOW);
  expect(r.s.standingHolds()).toEqual(older);
});

// @promise OVD-S108
it.fails('a hold placed by the generations pass keeps, serves and logs only check names and fixed reason words, whatever the start reported', async () => {
  // Names the loads door admits that must never be kept, served or logged, the plain name of an unexpected tool or tool server
  // among them. Credential shapes are assembled here, so this file holds none.
  const bad = ['/srv/example/.config/skills/private-notes', '../private/plan.md', 'private/plan.md', 'a1b2c3d4'.repeat(8),
    ['sk', 'ant', 'api03', 'Zx9'.repeat(16)].join('-'), ['ghp', 'Qw7'.repeat(12)].join('_'), 'mcp__stray-server__search', 'stray-server'];
  const r = rig();
  expect(r.s.insertStartLoads(BODY, report({
    instructions: [{ type: 'User', name: 'PRIVATE-PLAN.md', inWorkspace: false, sha256: 'c9d0e1f2'.repeat(8) }], hooks: [expected.hookSha256, 'e5f6a7b8'.repeat(8)],
    tools: [...expected.tools, `mcp__${expected.toolServer}__act`, ...bad], toolServers: [expected.toolServer, ...bad],
  }), NOW)).toMatchObject({ ok: true });
  holdOverlordStart(r.deps, [r.gen], NOW);
  const app = await buildServer({ ...testDeps(), coord: r.s }, new Bus());
  try {
    const res = await app.inject('/api/continuity/account-holds');
    // Each reason is one fixed word for what went wrong, so it can carry nothing of what was found.
    const extra = 'not-in-profile';
    const checks = (res.json() as { holds: { checks?: { check: string }[] }[] }).holds[0]!.checks;
    // Compared as a set: both lists stand by the check's name.
    expect(checks?.slice().sort((a, b) => (a.check < b.check ? -1 : 1))).toEqual([
      { check: 'hooks', reason: extra }, { check: 'instructions', reason: extra }, { check: 'tool-servers', reason: extra }, { check: 'tools', reason: extra },
      { check: 'workspace', reason: 'outside-workspace' },
    ]);
    // The start's own report keeps what it loaded, as it does today; no other table of the store may.
    const tables = r.s.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'continuity_start_loads'").all() as { name: string }[];
    const kept = JSON.stringify(tables.map((t) => r.s.db.prepare(`SELECT * FROM "${t.name}"`).all()));
    const texts = [res.body, r.logs.join('\n'), JSON.stringify(r.s.db.prepare('SELECT * FROM overlord_account_holds').all())];
    // Read by their letters and digits alone, so a name lower-cased or joined with other marks is still found.
    const flat = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const text of [...texts, kept]) for (const b of [...bad, 'PRIVATE-PLAN.md']) expect(flat(text)).not.toContain(flat(b));
    // Nor any run of eight characters of a digest this start reported or was read against; another id in hex digits is no digest.
    const digests = [expected.digest, expected.constitutionSha256, expected.constitutionPredecessorSha256 ?? '', expected.hookSha256,'c9d0e1f2'.repeat(8), 'e5f6a7b8'.repeat(8), 'a1b2c3d4'.repeat(8)];
    const parts = digests.flatMap((d) => Array.from({ length: d.length - 7 }, (_, i) => d.slice(i, i + 8)));
    for (const text of texts) expect(parts.filter((p) => text.toLowerCase().includes(p))).toEqual([]);
  } finally { await app.close(); }
});
