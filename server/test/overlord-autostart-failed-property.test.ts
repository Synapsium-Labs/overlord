// The start lane's stop item names the latest failed start (#4932, slug autostart-item-names-the-failure): the sandbox check's failed
// properties with their details, ccd's own line when the create failed, or the outcome's meaning, so the operator can tell a start the
// sandbox check refused from one ccd refused before its session existed. `overlordAutoStart.ts#autoStartLastFailureOf` decides it,
// `#autoStartLastFailureLine` words it, and `overlordAutoStartStore.ts#autoStartFailedItemInput` puts it after the stop's own words;
// the last case runs it through `CoordStore.recordActIntent` over a migrated fixture coord db, with the real item writers.
// Fixture homes and temp `coord.db` files only.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { consentRead } from '../src/coord/overlordConsentStore.js';
import { autoStartFailedItemInput, recordLaneBoot } from '../src/coord/overlordAutoStartStore.js';
import {
  AUTOSTART_FAILED_ITEM_WORDS, autoStartCreateRefusalOf, autoStartLastFailureLine, autoStartLastFailureOf, type AutoStartLastFailure,
  type AutoStartVerdict,
} from '../src/coord/overlordAutoStart.js';
import { consentKeyOf } from '../src/coord/overlordConsent.js';
import * as sandbox from '../src/continuity/sandboxCheck.js';
import { ATTEMPT_OUTCOME_MAP, type AttemptOutcome } from '../../shared/overlord-designation.js';
import { FIXTURE_OWN_LISTS, heldReport } from './sim/sandboxSets.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { startPassOf } from '../src/coord/overlordStartPass.js';
import type { StartLoadsReport } from '../src/continuity/startLoads.js';
import { GEN } from './overlordConsentRig.js';
import { NEW_ID, T0, bindOld, closeRigs, passRig, type PassRig } from './overlordStartPassRig.js';

const NOW = 1_800_000_000_000;
const ID = 'overlord-a1b2c3d4';
const attempt = (outcome: AttemptOutcome, sessionId = ID) => ({ sessionId, outcome, at: NOW - 1000 });

/** The sandbox verdict of the report #4932 measured: an ancestor file, the constitution and an import. The workspace is not read
 *  (as the lane reads it), so that property is unmeasured and only `instructions` failed. */
const issueVerdict = () => {
  const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
  const con = { type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: e.constitutionSha256 };
  const ancestor = { type: 'Project', name: 'CLAUDE.md', inWorkspace: false, sha256: 'a'.repeat(64) };
  const imported = { type: 'Project', name: 'policy.md', inWorkspace: false, sha256: 'b'.repeat(64) };
  return sandbox.sandboxVerdict(e, heldReport(e, {}, { instructions: [ancestor, con, imported] as never }),
    { kind: 'unmeasured', reason: 'not read by the start lane' }).properties;
};
/** ccd's real refusal line for #4932's case, as the body adapter keeps it (`overlordBody.ts#detailOf`): `_profile_refused`'s
 *  sentence, ending in the instruction file's absolute path. The path is a stand-in; the shape is ccd's. */
const CCD_REFUSAL = 'ws-add exited 1: ccd: error: overlord-a1b2c3d4: launch profile refused: a CLAUDE.md stands above the workspace: /<home>/.claude-x/CLAUDE.md';
/** ccd's account refusal (`_ws_wrapper_why`), which names a lane and its reason. `lane-a` is a stand-in. */
const CCD_LANE_REFUSAL = 'ws-add exited 1: ccd: error: --wrapper refused — lane-a:limit; the account was named by the caller';
const kept = (detail: string, step: 'project' | 'create' | 'bind' | 'set' | 'awake' = 'create', made: 'yes' | 'no' | 'unknown' = 'no') =>
  ({ sessionId: ID, step, made, detail });
const createLine = (c: ReturnType<typeof kept> | null) =>
  autoStartLastFailureLine(autoStartLastFailureOf(attempt('create-failed'), { sandbox: null, create: c })!);
/** No path and no lane name survives into a line. */
const expectNoPrivateText = (line: string): void => {
  expect(line).not.toMatch(/\//);
  expect(line).not.toContain('lane-a');
  expect(line).not.toContain('<home>');
};

describe('autoStartLastFailureOf: what the latest failed start was', () => {
  it('a sandbox failure names every property that is not held, with its state and detail (#4932\'s report)', () => {
    const f = autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: issueVerdict(), create: null });
    expect(f).toStrictEqual({ kind: 'sandbox', sessionId: ID, report: { read: true, unheld: [
      { property: 'instructions', state: 'failed', detail: '3 instruction files' },
      { property: 'workspace', state: 'unmeasured', detail: 'not read by the start lane' },
    ] } });
    expect(autoStartLastFailureLine(f!)).toBe(
      `The latest start (${ID}) failed the sandbox check: instructions failed: 3 instruction files; workspace unmeasured: not read by the start lane.`);
  });

  it('a workspace-only failure: read again, the workspace is the one property not held, and the line names it', () => {
    const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
    const props = sandbox.sandboxVerdict(e, heldReport(e), { kind: 'unmeasured', reason: 'not read by the start lane' }).properties;
    expect(autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: props, create: null })!))
      .toBe(`The latest start (${ID}) failed the sandbox check: workspace unmeasured: not read by the start lane.`);
  });

  it('an unmeasured-only failure: no property failed, and the unmeasured ones are named as unmeasured', () => {
    const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
    const props = sandbox.sandboxVerdict(e, heldReport(e), { kind: 'measured', project: e.project }).properties
      .map((p) => p.property === 'skills' ? { ...p, state: 'unmeasured' as const, detail: 'the own lists were not measured' } : p);
    expect(autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: props, create: null })!))
      .toBe(`The latest start (${ID}) failed the sandbox check: skills unmeasured: the own lists were not measured.`);
  });

  it('a report not read again says so, and a report read again with every property held says that, never the same line', () => {
    const unread = autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: null, create: null })!;
    expect(unread).toStrictEqual({ kind: 'sandbox', sessionId: ID, report: { read: false } });
    expect(autoStartLastFailureLine(unread)).toBe(`The latest start (${ID}) failed the sandbox check; its report could not be read again.`);
    const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
    const allHeld = sandbox.sandboxVerdict(e, heldReport(e), { kind: 'measured', project: e.project }).properties;
    expect(allHeld.every((p) => p.state === 'held')).toBe(true);
    expect(autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: allHeld, create: null })!))
      .toBe(`The latest start (${ID}) failed the sandbox check; read again now, its report holds every property.`);
  });

  it('ccd\'s real refusal line, path included, becomes the server\'s phrase: no path survives', () => {
    const line = createLine(kept(CCD_REFUSAL));
    expect(line).toBe(`ccd did not create the latest start's session (${ID}): its launch profile was refused because an instruction file stands above the workspace.`);
    expectNoPrivateText(line);
  });

  it('a lane-named account refusal becomes the server\'s phrase: no lane name survives', () => {
    const line = createLine(kept(CCD_LANE_REFUSAL));
    expect(line).toBe(`ccd did not create the latest start's session (${ID}): the account was refused.`);
    expectNoPrivateText(line);
  });

  it('each refusal word has its fixed sentence; anything else is ccd answered an error, with none of ccd\'s text', () => {
    expect(autoStartCreateRefusalOf(CCD_REFUSAL)).toBe('instruction-file-above');
    expect(autoStartCreateRefusalOf('ws-add exited 1: ccd: error: overlord-a1b2c3d4: launch profile refused: row overlord does not hash to profiledigest')).toBe('profile-refused');
    expect(autoStartCreateRefusalOf('ws-add exited 2: ccd: error: overlord-a1b2c3d4: launch profile refused, no pane started (swap.log names the step)')).toBe('profile-refused');
    expect(autoStartCreateRefusalOf(CCD_LANE_REFUSAL)).toBe('account-refused');
    expect(autoStartCreateRefusalOf('ws-add exited 1: ccd: error: slug in use: overlord-a1b2c3d4')).toBe('slug-taken');
    const other = createLine(kept('ws-add exited 1: ccd: error: worktree add failed at /<home>/worktrees/lane-a/x'));
    expect(other).toBe(`ccd did not create the latest start's session (${ID}): ccd answered an error.`);
    expectNoPrivateText(other);
  });

  it('a create that failed after ccd made the session says ccd made it, never that ccd could not create it (review 5982 F6)', () => {
    expect(createLine(kept('the attempt is no longer pending (moved)', 'bind', 'yes')))
      .toBe(`ccd made the latest start's session (${ID}), but binding its generation failed.`);
    expect(createLine(kept('route exited 1: ccd: error: /<home>/x', 'set', 'yes')))
      .toBe(`ccd made the latest start's session (${ID}), but writing its account set failed.`);
    expect(createLine(kept('keep-awake exited 1', 'awake', 'yes'))).toBe(`ccd made the latest start's session (${ID}), but keeping it awake failed.`);
    expect(createLine(kept('ws-add exited 2: ccd: error: overlord-a1b2c3d4: launch profile refused, no pane started (swap.log names the step)', 'create', 'yes')))
      .toBe(`ccd made the latest start's session (${ID}) but did not start it: its launch profile was refused.`);
    expect(createLine(kept("ws-add's answer was lost: ws-add did not run (timeout): /<home>/x", 'create', 'unknown')))
      .toBe(`ccd's answer to the latest start's create (${ID}) was lost, so whether it made the session is not known: ccd answered an error.`);
    expect(createLine(kept('project-add exited 1: ccd: error: /<home>/projects', 'project', 'no')))
      .toBe(`The latest start (${ID}) failed before its session was made: the Overlord's project could not be made ready.`);
  });

  it('the kept create is used only for the same session; otherwise the line says its cause was not kept', () => {
    expect(createLine({ ...kept(CCD_REFUSAL), sessionId: 'overlord-other' }))
      .toBe(`The latest start's create (${ID}) failed; why, and whether ccd made its session, were not kept.`);
    expect(createLine(null)).toBe(`The latest start's create (${ID}) failed; why, and whether ccd made its session, were not kept.`);
  });

  it('ccd\'s refusal and the sandbox check\'s failure read apart: each names its own words, never the other\'s', () => {
    const s = autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: issueVerdict(), create: null })!);
    const c = createLine(kept(CCD_REFUSAL));
    expect(s).toContain('sandbox check');
    expect(s).not.toContain('stands above the workspace');
    expect(c).toContain('stands above the workspace');
    expect(c).not.toContain('sandbox check');
  });

  it('the other failing outcomes name their meaning; a last attempt that is not a failure names none', () => {
    for (const o of ['deadline-passed', 'authority-unrecorded'] as const) {
      expect(autoStartLastFailureLine(autoStartLastFailureOf(attempt(o), { sandbox: null, create: null })!))
        .toBe(`The latest start (${ID}) failed: ${ATTEMPT_OUTCOME_MAP[o]}.`);
    }
    for (const o of ['retired', 'consent-off'] as const) expect(autoStartLastFailureOf(attempt(o), { sandbox: issueVerdict(), create: null })).toBeNull();
    expect(autoStartLastFailureOf(null, { sandbox: issueVerdict(), create: null })).toBeNull();
  });
});

describe('autoStartFailedItemInput: the stop\'s words, then the latest failure', () => {
  const failure: AutoStartLastFailure = { kind: 'sandbox', sessionId: ID,
    report: { read: true, unheld: [{ property: 'instructions', state: 'failed', detail: '3 instruction files' }] } };
  it('with a failure, the why is the stop\'s own words and then the failure\'s line; the title is the stop\'s', () => {
    const input = autoStartFailedItemInput('ceiling', failure);
    expect(input.title).toBe(AUTOSTART_FAILED_ITEM_WORDS.ceiling.title);
    expect(input.why).toBe(`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} ${autoStartLastFailureLine(failure)}`);
  });
  it('with none, the why is the stop\'s own words, as before', () => {
    expect(autoStartFailedItemInput('third').why).toBe(AUTOSTART_FAILED_ITEM_WORDS.third.why);
    expect(autoStartFailedItemInput('third', null).why).toBe(AUTOSTART_FAILED_ITEM_WORDS.third.why);
  });
});

// ── Through the lane's one write (`CoordStore.recordActIntent`) ────────────────────────────────────────────────────────────────

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-autostart-failure-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openStore = (): CoordStore => {
  const dir = path.join(mkTmp('ccrc-autostart-failure-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  expect(recordLaneBoot(db, 4, NOW)).toEqual([]);
  return new CoordStore(db);
};
/** A consent row that reads `on` (written raw: the consent's own writer is not under test here). */
function seedConsentOn(db: DatabaseSync): void {
  db.prepare(
    "INSERT INTO overlord_consent (id, state, opKey, model, accountPools, lanes, tryAgainAt, actor, actorKind, actorIssuer, actorStrength, updatedAt) "
    + "VALUES (1, 'on', 'op-1', 'opus', '{\"pools\":[],\"untagged\":true}', '[]', NULL, 'op', 'operator', 'gate', 'x', 1)",
  ).run();
}
const FAILED_CEILING: AutoStartVerdict = { word: 'failed', stop: 'ceiling', tryAgain: false, digest: 'd1' } as AutoStartVerdict;
const FACTS = { now: NOW, lastAttempt: null, binding: null, body: null, probeAskedAt: null } as const;

describe('the lane\'s one write raises the stop item with the latest failure named (#4932)', () => {
  it('a stop stored with a failure handed in raises one item whose why names it', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    const lastFailure = autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: issueVerdict(), create: null });
    const r = coord.recordActIntent({
      consentSeen: consentKeyOf(consentRead(coord.db)), verdict: FAILED_CEILING, facts: FACTS as never, at: NOW, newId: 'overlord-new', lastFailure,
    });
    expect(r).toMatchObject({ ok: true, changed: true });
    const rows = coord.db.prepare('SELECT title, why FROM operator_items ORDER BY id').all() as Array<{ title: string; why: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.title).toBe(AUTOSTART_FAILED_ITEM_WORDS.ceiling.title);
    expect(rows[0]!.why).toBe(`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start (${ID}) failed the sandbox check: `
      + 'instructions failed: 3 instruction files; workspace unmeasured: not read by the start lane.');
  });
});

// ── Through the real pass (`startPassOf`, `overlordStartPassRig.ts`: a real store on a fixture coord db) ──────────────────────────

describe('the pass names the latest failed start in the item its stop raises (#4932)', () => {
  afterEach(async () => { await closeRigs(); });

  /** The lane with two failed starts already in its 24-hour window and no wait standing, so the next failure stores `ceiling`. */
  const twoFailedBefore = (g: PassRig): void => {
    g.r.db.prepare(
      'INSERT INTO overlord_autostart (id, failedStarts, backoffCount, nextTryAt, updatedAt) VALUES (1, ?, 2, ?, ?) '
      + 'ON CONFLICT(id) DO UPDATE SET failedStarts = excluded.failedStarts, backoffCount = 2, nextTryAt = excluded.nextTryAt',
    ).run(JSON.stringify([T0 - 3000, T0 - 2000]), T0 - 1000, T0 - 1000);
  };
  const whys = (g: PassRig): string[] =>
    (g.r.db.prepare("SELECT why FROM operator_items WHERE program = 'overlord' ORDER BY id").all() as Array<{ why: string }>).map((r) => r.why);

  const REFUSED_LINE = `ccd did not create the latest start's session (${NEW_ID}): its launch profile was refused because an instruction file stands above the workspace.`;

  it('a start ccd refused before its session existed: the item names the server\'s phrase for ccd\'s refusal, and no path', async () => {
    const g = await passRig({ act: true });
    twoFailedBefore(g);
    (g.body as { create: unknown }).create = async () => { g.calls.push('create'); return { ok: false, detail: CCD_REFUSAL, created: 'no' }; };
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: false, detail: CCD_REFUSAL } });
    g.clock.t = T0 + 1000;
    await pass();
    expect(whys(g)).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} ${REFUSED_LINE}`]);
    expectNoPrivateText(whys(g)[0]!);
  });

  it('a start whose set write failed after ccd made the session: the item says ccd made it (createBody\'s step and made)', async () => {
    const g = await passRig({ act: true });
    twoFailedBefore(g);
    (g.body as { writeSet: unknown }).writeSet = async () => { g.calls.push('writeSet'); return { ok: false, detail: 'route exited 1: ccd: error: /<home>/x' }; };
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: false } });
    g.clock.t = T0 + 1000;
    await pass();
    expect(whys(g)).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} ccd made the latest start's session (${NEW_ID}), but writing its account set failed.`]);
  });

  it('a create ccd refused at the spawn, after its row existed: the item says ccd made the session but did not start it', async () => {
    const g = await passRig({ act: true });
    twoFailedBefore(g);
    const spawnRefusal = 'ws-add exited 2: ccd: error: overlord-12345678: launch profile refused, no pane started (swap.log names the step)';
    (g.body as { create: unknown }).create = async () => { g.calls.push('create'); return { ok: false, detail: spawnRefusal, created: 'yes' }; };
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: false, detail: spawnRefusal } });
    g.clock.t = T0 + 1000;
    await pass();
    expect(whys(g)).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} ccd made the latest start's session (${NEW_ID}) but did not start it: its launch profile was refused.`]);
  });

  it('a rebind whose create ccd refused: the item names the same phrase (the rebind arm keeps the create too)', async () => {
    const g = await passRig({ act: true, bodyState: () => ({ kind: 'gone', cause: 'absent' }) });
    bindOld(g.r);
    twoFailedBefore(g);
    (g.body as { create: unknown }).create = async () => { g.calls.push('create'); return { ok: false, detail: CCD_REFUSAL, created: 'no' }; };
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'rebind' }, acted: { act: 'rebind', ok: false, detail: CCD_REFUSAL } });
    g.clock.t = T0 + 1000;
    await pass();
    const lines = whys(g);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(REFUSED_LINE);
    expectNoPrivateText(lines[0]!);
  });

  it('a start the sandbox check failed: the item names the failed property from the start\'s stored report', async () => {
    const g = await passRig({ act: true });
    twoFailedBefore(g);
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: true } });
    // The body's first start reports three instruction files, and the settle records the attempt `overlord-sandbox-unmet`.
    const e = sandbox.expectedSurfaceOf('overlord')!;
    const uuid = '99999999-2222-3333-4444-555555555555';
    const start = g.r.coord.insertStart({ sessionId: NEW_ID, reportId: 'r-0001', uuid, source: 'startup', model: 'claude-opus-5-5',
      rowIncarnation: GEN, reportedAt: T0 + 100, receivedAt: T0 + 100 });
    expect(start.ok).toBe(true);
    const report: StartLoadsReport = {
      fromId: NEW_ID, fromUuid: uuid, reportId: 'r-0001', profileRole: 'overlord', profileDigest: e.digest, launchRc: 'off', claudeVersion: '9.9.9-unlisted',
      permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, bodySha256: 'b'.repeat(64), reportedAt: T0 + 200,
      loaded: {
        instructions: [
          { type: 'Project', name: 'CLAUDE.md', inWorkspace: false, sha256: 'a'.repeat(64) },
          { type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: e.constitutionSha256 },
          { type: 'Project', name: 'policy.md', inWorkspace: false, sha256: 'b'.repeat(64) },
        ],
        hooks: [e.hookSha256], skills: [...e.skills], agents: [...e.readerTypes], tools: [...e.tools, `mcp__${e.toolServer}__act`],
        toolServers: [e.toolServer], startContext: [],
      },
    } as StartLoadsReport;
    expect(g.r.coord.insertStartLoads(NEW_ID, report, T0 + 200)).toMatchObject({ ok: true });
    expect(g.r.coord.failPending(NEW_ID, 'overlord-sandbox-unmet', T0 + 300, true)).toMatchObject({ ok: true, changed: true });
    g.clock.t = T0 + 1000;
    await pass();
    expect(whys(g)).toHaveLength(1);
    // A build with no measured own lists leaves skills and agents unmeasured (review 5982 F2): the line names them as unmeasured.
    expect(whys(g)).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start (${NEW_ID}) failed the sandbox check: `
      + 'instructions failed: 3 instruction files; skills unmeasured: Claude Code 9.9.9-unlisted has no measured own lists; '
      + 'agents unmeasured: Claude Code 9.9.9-unlisted has no measured own lists; workspace unmeasured: not read by the start lane.']);
  });
});
