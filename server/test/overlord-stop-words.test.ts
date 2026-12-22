// What a stopped Overlord start may say (issue #5570, slice `hold-reason`; spec
// docs/superpowers/specs/2026-12-21-overlord-launch-check-diagnosis-design.md), beside the four pinned cases: the limits their review
// left to ordinary tests. Every check goes through one redacting reader (`shared/launch-check.ts`), on a mixed stop too (L1); the
// stop item carries no action (L2); an unmeasured stop's `how` is the test box's own guidance and nothing more (L3); an unmeasured
// check is never called failed, in the item or the log (L4); every other stop keeps the standing `how` whole (L5); an unmeasured
// stop never says or implies an account's fault (L6); and no line of it leads into another act (L7). The whole sentences are
// written out, so a word added to one is seen. A real store on a fixture coord db, never the live HOME.
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import {
  AUTOSTART_FAILED_ITEM_HOW, AUTOSTART_FAILED_ITEM_WORDS, autoStartFailedItemHow, autoStartLastFailureLine, autoStartLastFailureOf,
  type AutoStartLastFailure,
} from '../src/coord/overlordAutoStart.js';
import { autoStartFailedItemInput } from '../src/coord/overlordAutoStartStore.js';
import { startPassOf } from '../src/coord/overlordStartPass.js';
import { settleLoads } from '../src/continuity/routes.js';
import { expectedSurfaceOf, sandboxVerdict, storedStartProperties } from '../src/continuity/sandboxCheck.js';
import { launchDigestOf } from '../src/continuity/launchProfile.js';
import type { StartLoadsReport } from '../src/continuity/startLoads.js';
import { failedChecksOf, recordedChecksOf, safeBuildOf, safeCheckOf, stopLogged, unheldChecksOf, type SafeCheck } from '../../shared/launch-check.js';
import { testBoxStandingOf, type OwnListsRow, type TestBoxBuildStanding } from '../../shared/ownListsLane.js';
import { ownListsRecipeVersion } from '../../shared/ownListsResult.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { GEN } from './overlordConsentRig.js';
import { NEW_ID, T0, closeRigs, passRig, type PassRig } from './overlordStartPassRig.js';
import { FIXTURE_OWN_LISTS, heldReport } from './sim/sandboxSets.js';
import { removeTmpFixtures } from './tmpHelpers.js';

afterEach(async () => { await closeRigs(); });
afterAll(() => removeTmpFixtures());

const B = '9.9.9';
const ID = 'overlord-a1b2c3d4';
const UUID = '22222222-2222-4222-8222-222222222222';
const e = expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;

const unmeasured = (...checks: string[]): SafeCheck[] => checks.map((c) => safeCheckOf(c, 'unmeasured')!);
const stopped = (unheld: readonly SafeCheck[], testBox: TestBoxBuildStanding | null, build: string | null = B): AutoStartLastFailure =>
  ({ kind: 'sandbox', sessionId: ID, report: { read: true, unheld, build, testBox } });
const at = (entry: TestBoxBuildStanding['entry'], builtInLists: TestBoxBuildStanding['builtInLists'] = 'unmeasured'): TestBoxBuildStanding => ({ entry, builtInLists });

const NOT_LISTED = `Claude Code ${B} has no entry in Settings, Debug, Test box builds; it must first be listed there.`;
const CAPTURE_AGAIN = `Settings, Debug, Test box builds lists Claude Code ${B} and offers Capture again for it.`;
const LISTED = `Claude Code ${B} is listed in Settings, Debug, Test box builds, which offers no step for it now.`;
const NO_LISTS = `Claude Code ${B} has no measured built-in lists, which is not an account fault.`;

/** One start through the real pass and settle, on a build with no entry, the third failure in the lane's window: the raised item, every
 *  line logged and the hold rows. */
async function stopOf(over: Partial<StartLoadsReport>, loaded: Partial<StartLoadsReport['loaded']>, rigged: (g: PassRig) => void = () => undefined) {
  const g = await passRig({ act: true });
  g.r.db.prepare(
    'INSERT INTO overlord_autostart (id, failedStarts, backoffCount, nextTryAt, updatedAt) VALUES (1, ?, 2, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET failedStarts = excluded.failedStarts, backoffCount = 2, nextTryAt = excluded.nextTryAt',
  ).run(JSON.stringify([T0 - 3000, T0 - 2000]), T0 - 1000, T0 - 1000);
  const pass = startPassOf(g.deps);
  g.clock.t = T0;
  expect(await pass()).toMatchObject({ acted: { act: 'start', ok: true } });
  const start = g.r.coord.insertStart({ sessionId: NEW_ID, reportId: 'r-0001', uuid: UUID, source: 'startup', model: 'claude-opus-5-5',
    rowIncarnation: GEN, reportedAt: T0 + 100, receivedAt: T0 + 100 }) as { ok: true; id: number };
  const report = { fromId: NEW_ID, fromUuid: UUID, reportId: 'r-0001', profileRole: 'overlord', profileDigest: e.digest, launchRc: 'off', claudeVersion: B,
    permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, bodySha256: 'b'.repeat(64), reportedAt: T0 + 200,
    ...over, loaded: { ...heldReport(e).loaded, ...loaded } } as StartLoadsReport;
  expect(g.r.coord.insertStartLoads(NEW_ID, report, T0 + 200)).toMatchObject({ ok: true });
  rigged(g);
  const lines: string[] = [];
  const real = console.warn;
  console.warn = (...said: unknown[]): void => { lines.push(said.map(String).join(' ')); };
  try {
    g.clock.t = T0 + 300;
    const { act } = await settleLoads({
      serial: g.serial, expected: () => e, read: () => g.r.coord.designationRead(), drain: async () => undefined,
      goLive: () => { throw new Error('this start never goes live'); },
      failPending: (id, when, hold) => g.r.coord.failPending(id, 'overlord-sandbox-unmet', when, true, hold),
      workspaceOf: async () => ({ kind: 'measured', project: OVERLORD_PROJECT }), laneOf: async () => 'lane-a',
    }, g.r.coord, NEW_ID, start.id, () => g.clock.t);
    expect(act).toBe('fail-pending');
    g.clock.t = T0 + 1000;
    await pass();
  } finally { console.warn = real; }
  const items = g.r.db.prepare("SELECT why, how, action, options FROM operator_items WHERE program = 'overlord'").all() as
    { why: string; how: string; action: string | null; options: string | null }[];
  expect(items).toHaveLength(1);
  const settled = lines.filter((l) => l.includes('the sandbox check'));
  expect(settled).toHaveLength(1);
  return { ...items[0]!, how: JSON.parse(items[0]!.how) as string[], log: lines, settled: settled[0]!, holds: g.r.db.prepare('SELECT * FROM overlord_account_holds').all() };
}

describe('the one redacting reader', () => {
  it('admits a check and a word of the closed lists, and nothing else', () => {
    expect(safeCheckOf('tools', 'not-in-profile')).toEqual({ check: 'tools', word: 'not-in-profile' });
    expect(safeCheckOf('skills', 'unmeasured')).toEqual({ check: 'skills', word: 'unmeasured' });
    for (const [c, w] of [['tools', 'stray-skill'], ['/srv/example', 'not-loaded'], ['tools', undefined], ['tools', 'toString'], [null, 'unmeasured'], ['tools', 'failed']]) {
      expect(safeCheckOf(c, w), `${String(c)} ${String(w)}`).toBeNull();
    }
  });
  it('drops every detail of a verdict, keeps an unmeasured check apart from a failed one, and records the failed ones alone', () => {
    const v = sandboxVerdict(e, heldReport(e, {}, { tools: ['Agent', 'stray-tool', 'mcp__door__act'], skills: 'unmeasured' }), { kind: 'measured', project: e.project });
    const unheld = unheldChecksOf(v.properties);
    expect(unheld).toEqual([{ check: 'tools', word: 'not-in-profile' }, { check: 'skills', word: 'unmeasured' }]);
    expect(failedChecksOf(unheld)).toEqual([{ check: 'tools', reason: 'not-in-profile' }]);
  });
  it('a recorded entry it does not know is said to be unread, never dropped in silence', () => {
    const known = { check: 'tools', reason: 'not-in-profile' };
    expect(recordedChecksOf([known])).toEqual({ checks: [known], unread: false });
    expect(recordedChecksOf([known, { check: 'tools', reason: 'unmeasured' }])).toEqual({ checks: [known], unread: true });
    for (const raw of ['unreadable', {}, undefined, 7]) expect(recordedChecksOf(raw)).toEqual({ checks: [], unread: true });
  });
  it('a build is said only when it is a version', () => {
    expect(safeBuildOf(B)).toBe(B);
    for (const v of ['a1b2c3d4a1b2c3d4', '9.9.9-a1b2c3d4', '12345678', null]) expect(safeBuildOf(v), String(v)).toBeNull();
  });
});

describe('a stop mixing failed and unmeasured checks (L1, L4, L5)', () => {
  const mixed = [safeCheckOf('tools', 'not-in-profile')!, ...unmeasured('skills', 'agents')];
  it('the item and the log name each check with its own word, on its build, and nothing of what the start loaded', async () => {
    const s = await stopOf({}, { tools: ['Agent', 'Skill', 'mcp__door__act', 'mcp__stray-server__search'], toolServers: ['door', 'stray-server'] });
    expect(s.why).toBe(`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start (${NEW_ID}) failed the sandbox check on Claude Code ${B}: `
      + 'tools failed (not in the profile); tool-servers failed (not in the profile); skills unmeasured; agents unmeasured; workspace unmeasured.');
    expect(s.settled).toBe(`ccrc-server: the sandbox check failed for ${NEW_ID} on Claude Code ${B} (tools failed: not-in-profile; `
      + 'tool-servers failed: not-in-profile; skills unmeasured; agents unmeasured); stopping it');
    for (const text of [s.why, s.how.join('\n'), s.log.join('\n'), JSON.stringify(s.holds)]) expect(text).not.toMatch(/stray|built-in lists|own lists|not read/i);
    expect(s.how).toEqual([...AUTOSTART_FAILED_ITEM_HOW]);
    expect([s.action, s.options]).toEqual([null, null]);
    // The hold records the failed checks alone: an unmeasured one holds no account and is no part of why one is held.
    expect(s.holds).toMatchObject([{ lane: 'lane-a', checks: expect.stringContaining('"checks":[{"check":"tools","reason":"not-in-profile"},{"check":"tool-servers","reason":"not-in-profile"}]') }]);
  });
  it('one failed check is enough to keep the standing steps, whatever the build\'s standing', () => {
    for (const box of [null, at('not-listed'), at('capture-again'), at('listed', 'measured')]) expect(autoStartFailedItemHow(stopped(mixed, box))).toEqual(AUTOSTART_FAILED_ITEM_HOW);
    expect(autoStartLastFailureLine(stopped(mixed, at('not-listed')))).toBe(
      `The latest start (${ID}) failed the sandbox check on Claude Code ${B}: tools failed (not in the profile); skills unmeasured; agents unmeasured.`);
  });
});

describe('an unmeasured stop (L2, L3, L4, L6, L7)', () => {
  it('through the lane: its sentence, its one line of guidance, no button, no hold, and a log that calls nothing failed', async () => {
    const s = await stopOf({}, {});
    expect(s.why).toBe(`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start (${NEW_ID}) was stopped on Claude Code ${B}: skills unmeasured; `
      + `agents unmeasured; workspace unmeasured. ${NO_LISTS}`);
    expect(s.how).toEqual([NOT_LISTED]);
    expect([s.action, s.options]).toEqual([null, null]);
    expect(s.holds).toEqual([]);
    expect(s.settled).toBe(`ccrc-server: the sandbox check was not measured in full for ${NEW_ID} on Claude Code ${B} (skills unmeasured; agents unmeasured); stopping it`);
  });
  it('a build list that cannot be read still raises the item, with no guidance made up in its place', async () => {
    const s = await stopOf({}, {}, (g) => { g.r.coord.claudeBuilds = () => { throw new Error('the table is gone'); }; });
    expect(s.how).toEqual([]);
    expect(s.why).toContain(`was stopped on Claude Code ${B}: skills unmeasured; agents unmeasured; workspace unmeasured.`);
    expect(s.why).not.toContain('account');
  });
  it('its guidance is the build\'s own standing in the test box\'s list, whole, and nothing is added to it', () => {
    const how = (box: TestBoxBuildStanding | null, build: string | null = B) => autoStartFailedItemHow(stopped(unmeasured('skills'), box, build));
    expect(how(at('not-listed'))).toEqual([NOT_LISTED]);
    expect(how(at('capture-again'))).toEqual([CAPTURE_AGAIN]);
    expect(how(at('listed'))).toEqual([LISTED]);
    expect(how(at('listed', 'measured'))).toEqual([LISTED]);
    expect(how(null)).toEqual([]);
    expect(how(null, null)).toEqual([]);
  });
  it('says its lists are missing, and no account fault, only of a build that has none', () => {
    const line = (box: TestBoxBuildStanding | null, build: string | null = B) => autoStartLastFailureLine(stopped(unmeasured('skills', 'agents'), box, build));
    const said = `The latest start (${ID}) was stopped on Claude Code ${B}: skills unmeasured; agents unmeasured.`;
    expect(line(at('not-listed'))).toBe(`${said} ${NO_LISTS}`);
    expect(line(at('listed', 'measured'))).toBe(said);
    expect(line(null)).toBe(said);
    expect(line(null, null)).toBe(`The latest start (${ID}) was stopped on an unread Claude Code build: skills unmeasured; agents unmeasured.`);
  });
  it('the item it raises has no action, on every standing', () => {
    for (const box of [null, at('not-listed'), at('capture-again'), at('listed')]) {
      const input = autoStartFailedItemInput('ceiling', stopped(unmeasured('skills'), box));
      expect(Object.hasOwn(input, 'action')).toBe(false);
      expect(input.options).toBeNull();
    }
  });
  it('the log calls an unmeasured check by its one word, whichever checks they are', () => {
    expect(stopLogged(ID, null, unmeasured('profile', 'hooks'))).toBe(
      `the sandbox check was not measured in full for ${ID} on an unread Claude Code build (profile unmeasured; hooks unmeasured)`);
  });
});

describe('every other stop keeps the standing steps whole (L5)', () => {
  it('an account\'s own failure, another profile, a report not read, one that holds now, a create failure and none', () => {
    const last = (outcome: 'create-failed' | 'deadline-passed') => autoStartLastFailureOf({ sessionId: ID, outcome, at: 1 }, { sandbox: null, create: null });
    for (const f of [stopped([safeCheckOf('hooks', 'not-in-profile')!], at('not-listed')), stopped([safeCheckOf('profile', 'differs-from-profile')!], at('listed')),
      { kind: 'sandbox', sessionId: ID, report: { read: false } } as const, stopped([], at('not-listed')), last('create-failed'), last('deadline-passed'), null]) {
      expect(autoStartFailedItemHow(f)).toEqual(AUTOSTART_FAILED_ITEM_HOW);
      expect(autoStartFailedItemInput('ceiling', f).how).toEqual(AUTOSTART_FAILED_ITEM_HOW);
    }
    expect(AUTOSTART_FAILED_ITEM_HOW).toHaveLength(3);
  });
});

describe('a stored report read again: the workspace check', () => {
  const ws = (over: Partial<Parameters<typeof heldReport>[1]>, loaded = {}) =>
    unheldChecksOf(storedStartProperties(e, heldReport(e, over, loaded), { kind: 'none' })).filter((c) => c.check === 'workspace');
  it('failed when the report itself shows it, and unmeasured, never failed or held, when only the registry would say', () => {
    expect(ws({ cwdInWorkspace: false })).toEqual([{ check: 'workspace', word: 'outside-workspace' }]);
    expect(ws({}, { instructions: [{ type: 'User', name: 'CLAUDE.md', inWorkspace: false, sha256: 'a'.repeat(64) }] })).toEqual([{ check: 'workspace', word: 'outside-workspace' }]);
    expect(ws({})).toEqual([{ check: 'workspace', word: 'unmeasured' }]);
    expect(ws({ cwdInWorkspace: null })).toEqual([{ check: 'workspace', word: 'unmeasured' }]);
  });
});

describe('testBoxStandingOf: what the build list shows and offers', () => {
  const digest = launchDigestOf('overlord');
  const trusted = { build: B, capture: 'pass' } as Parameters<typeof testBoxStandingOf>[1][number];
  const standing = (records: Parameters<typeof testBoxStandingOf>[1], rows: readonly OwnListsRow[] = []) => testBoxStandingOf(B, records, rows, digest, ownListsRecipeVersion);
  it('a build no row records is not listed; a failed one is offered Capture again; a queued or a trusted one no step', () => {
    expect(standing([])).toEqual(at('not-listed'));
    expect(standing([{ ...trusted, build: '9.9.8' }])).toEqual(at('not-listed'));
    expect(standing([{ ...trusted, capture: 'fail' }])).toEqual(at('capture-again'));
    expect(standing([trusted])).toEqual(at('listed'));
  });
});

describe('the hold\'s record', () => {
  const hold = { lane: 'lane-a', cause: 'launch-profile-unmet', heldAt: 5 };
  it('a value it cannot read whole is said to be unreadable and still holds; a record of an earlier start is none of this one\'s', async () => {
    const { r: { coord, db } } = await passRig();
    const read = (raw: string): unknown => {
      db.prepare('DELETE FROM overlord_account_holds').run();
      db.prepare("INSERT INTO overlord_account_holds (lane, cause, startId, heldAt, checks) VALUES ('lane-a', 'launch-profile-unmet', 4, 5, ?)").run(raw);
      return coord.standingHolds();
    };
    const tools = { check: 'tools', reason: 'not-in-profile' };
    expect(read(JSON.stringify({ startId: 4, checks: [tools] }))).toEqual({ ok: true, holds: [{ ...hold, startId: 4, checks: [tools] }] });
    for (const raw of ['{', 'null', '[]', JSON.stringify({ startId: 4, checks: [tools, { check: 'tools', reason: 'a-newer-word' }] }), JSON.stringify({ startId: 4 })]) {
      expect(read(raw), raw).toEqual({ ok: true, holds: [{ ...hold, startId: 4, checks: 'unreadable' }] });
      expect(coord.accountHolds()).toEqual({ ok: true, lanes: ['lane-a'] });
    }
    // A server older than the record, run after a rollback, moves the hold to its start and leaves the record as it was.
    db.prepare('DELETE FROM overlord_account_holds').run();
    coord.holdAccount({ lane: 'lane-a', startId: 4, at: 5, checks: [{ check: 'tools', reason: 'not-in-profile' }] });
    db.prepare('UPDATE overlord_account_holds SET startId = 6').run();
    expect(coord.standingHolds()).toEqual({ ok: true, holds: [{ ...hold, startId: 6, checks: null }] });
  });
});
