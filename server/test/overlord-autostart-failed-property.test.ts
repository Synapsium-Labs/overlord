// The start lane's stop item names the latest failed start (#4932, slug autostart-item-names-the-failure): the sandbox check's
// checks that did not hold, each its name and one fixed word (#5570), the server's phrase for why a create failed (never ccd's own text), or the
// outcome's meaning, so the operator can tell a start the sandbox check refused from one ccd refused. Fixtures carry ccd's real line
// shapes with stand-in paths and lanes. `overlordAutoStart.ts#autoStartLastFailureOf` decides it,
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
/** The verdict as the pass hands it over: with its build, and no test box list read (`overlord-stop-words.test.ts` reads one). */
const BUILD = '9.9.9';
const readAgain = (properties: ReturnType<typeof issueVerdict>) => ({ properties, build: BUILD, testBox: null });
/** ccd's real refusal line for #4932's case, as the body adapter keeps it (`overlordBody.ts#detailOf`): `_profile_refused`'s
 *  sentence, ending in the instruction file's absolute path. The path is a stand-in; the shape is ccd's. */
const CCD_REFUSAL = 'ws-add exited 1: ccd: error: overlord-a1b2c3d4: launch profile refused: a CLAUDE.md stands above the workspace: /<home>/.claude-x/CLAUDE.md';
/** ccd's account refusal before anything is made (`cmd_ws_add`'s `die`, which prints `ccd: ` and no `error:`), naming a lane and its
 *  reason. `lane-a` is a stand-in. */
const CCD_LANE_REFUSAL = 'ws-add exited 1: ccd: --wrapper refused — lane-a:limit; the account was named, so ccd will not place this '
  + 'workspace on another — pick a different account, or leave --wrapper off to let ccd place it — nothing was touched';
/** The same refusal after the worktree was made: the worktree and its branch stand, and no registry row names them. The body answers
 *  `created: 'yes'` for it (`overlordBody.ts#create`). */
const CCD_LANE_LEFT_BEHIND = 'ws-add exited 1: ccd: --wrapper refused — lane-a:limit; the account was named, so ccd will not place this '
  + 'workspace on another. The worktree /<home>/worktrees/overlord/a1b2c3d4 and the branch ws/a1b2c3d4 EXIST and no registry row '
  + 'names them: fix the account or choose another, then adopt them';
/** ccd's spawn's own line when tmux lost the session (`ws-add spawn failed`'s rc 3 arm). */
const CCD_TMUX_VANISHED = 'ws-add exited 3: ccd: overlord-a1b2c3d4: the tmux session vanished during startup — nothing is running. A retry '
  + 'will --resume this uuid; if the session never came up, clear /<home>/.cc-sessions/overlord-a1b2c3d4.started first.';
const kept = (detail: string, step: 'project' | 'create' | 'bind' | 'set' | 'awake' = 'create', made: 'yes' | 'no' | 'unknown' = 'no',
  ran = true) => ({ sessionId: ID, step, made, ran, detail });
const createLine = (c: ReturnType<typeof kept> | null) =>
  autoStartLastFailureLine(autoStartLastFailureOf(attempt('create-failed'), { sandbox: null, create: c })!);
/** No path and no lane name survives into a line. */
const expectNoPrivateText = (line: string): void => {
  expect(line).not.toMatch(/\//);
  expect(line).not.toContain('lane-a');
  expect(line).not.toContain('<home>');
};

describe('autoStartLastFailureOf: what the latest failed start was', () => {
  it('a sandbox failure names every check that did not hold, with its one word and none of its detail (#4932\'s report)', () => {
    const f = autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: readAgain(issueVerdict()), create: null });
    expect(f).toStrictEqual({ kind: 'sandbox', sessionId: ID, report: { read: true, build: BUILD, testBox: null, unheld: [
      { check: 'instructions', word: 'not-in-profile' }, { check: 'workspace', word: 'unmeasured' },
    ] } });
    expect(autoStartLastFailureLine(f!)).toBe(
      `The latest start (${ID}) failed the sandbox check on Claude Code ${BUILD}: instructions failed (not in the profile); workspace unmeasured.`);
  });

  it('a stop with the workspace alone unmeasured: the line names it as unmeasured, and says no check failed', () => {
    const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
    const props = sandbox.sandboxVerdict(e, heldReport(e), { kind: 'unmeasured', reason: 'not read by the start lane' }).properties;
    expect(autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: readAgain(props), create: null })!))
      .toBe(`The latest start (${ID}) was stopped on Claude Code ${BUILD}: workspace unmeasured.`);
  });

  it('an unmeasured-only stop: no check failed, and the unmeasured ones are named as unmeasured', () => {
    const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
    const props = sandbox.sandboxVerdict(e, heldReport(e), { kind: 'measured', project: e.project }).properties
      .map((p) => p.property === 'skills' ? { property: p.property, state: 'unmeasured' as const, detail: 'the own lists were not measured', fromAccount: false } : p);
    expect(autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: readAgain(props), create: null })!))
      .toBe(`The latest start (${ID}) was stopped on Claude Code ${BUILD}: skills unmeasured.`);
  });

  it('a report not read again says so, and a report read again with every property held says that, never the same line', () => {
    const unread = autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: null, create: null })!;
    expect(unread).toStrictEqual({ kind: 'sandbox', sessionId: ID, report: { read: false } });
    expect(autoStartLastFailureLine(unread)).toBe(`The latest start (${ID}) was stopped at the sandbox check; its report could not be read again.`);
    const e = sandbox.expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
    const allHeld = sandbox.sandboxVerdict(e, heldReport(e), { kind: 'measured', project: e.project }).properties;
    expect(allHeld.every((p) => p.state === 'held')).toBe(true);
    expect(autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: readAgain(allHeld), create: null })!))
      .toBe(`The latest start (${ID}) was stopped at the sandbox check; read again now, its report holds every property.`);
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

  it('each refusal word has its fixed sentence, read from ccd\'s real lines; anything else names no reason, with none of ccd\'s text', () => {
    expect(autoStartCreateRefusalOf(CCD_REFUSAL, true)).toBe('instruction-file-above');
    expect(autoStartCreateRefusalOf(
      'ws-add exited 1: ccd: error: overlord-a1b2c3d4: launch profile refused: a CLAUDE.md stands above the workspace: /<home>/CLAUDE.local.md',
      true)).toBe('instruction-file-above');
    expect(autoStartCreateRefusalOf('ws-add exited 1: ccd: error: overlord-a1b2c3d4: launch profile refused: row overlord does not hash to profiledigest', true))
      .toBe('profile-refused');
    // The spawn's `die` after `_profile_refused` prints no `error:`; the body keeps ccd's first line, `_profile_refused`'s, so this
    // line alone is never ccd's refusal sentence and reads `other` (review 5992 F5: the `, ` arm matched no real line and is gone).
    expect(autoStartCreateRefusalOf('ws-add exited 1: ccd: overlord-a1b2c3d4: launch profile refused, no pane started (swap.log names the step)', true))
      .toBe('other');
    expect(autoStartCreateRefusalOf(CCD_LANE_REFUSAL, true)).toBe('account-refused');
    expect(autoStartCreateRefusalOf(CCD_LANE_LEFT_BEHIND, true)).toBe('account-refused');
    expect(autoStartCreateRefusalOf('ws-add exited 1: ccd: slug in use: a1b2c3d4 — in /<home>/.cc-sessions: overlord-a1b2c3d4.uuid', true)).toBe('slug-taken');
    const other = createLine(kept(CCD_TMUX_VANISHED, 'create', 'no'));
    expect(other).toBe(`ccd did not create the latest start's session (${ID}): its reason is not one this item names.`);
    expectNoPrivateText(other);
  });

  it('words that did not come from ccd are never read as its refusal: a lost answer is "ccd gave no answer" (review 5992 F7)', () => {
    const lostDetail = "ws-add's answer was lost: ws-add did not run (timeout): --wrapper refused — lane-a:limit";
    expect(autoStartCreateRefusalOf(lostDetail, true)).toBe('account-refused');
    expect(autoStartCreateRefusalOf(lostDetail, false)).toBe('no-answer');
    expect(autoStartCreateRefusalOf(CCD_REFUSAL, false)).toBe('no-answer');
    const line = createLine(kept(lostDetail, 'create', 'unknown', false));
    expect(line).toBe(`The latest start's create step failed: ccd gave no answer; whether ccd made its session (${ID}) is not known.`);
    expectNoPrivateText(line);
  });

  it('at the create step, made yes is "ccd may have made its session", in each of the body\'s three such answers (review 5992 F4)', () => {
    // (a) ws-add exited 0 and only the generation read failed: the session was made, and may be running.
    const a = createLine(kept('the session was made but its generation could not be read', 'create', 'yes'));
    expect(a).toBe(`The latest start's create step failed: its reason is not one this item names; ccd may have made its session (${ID}).`);
    // (b) an account refusal that left a worktree but no registry row: no session exists.
    const b = createLine(kept(CCD_LANE_LEFT_BEHIND, 'create', 'yes'));
    expect(b).toBe(`The latest start's create step failed: the account was refused; ccd may have made its session (${ID}).`);
    // (c) a lost answer re-read to a present row: whether ccd started it is not known.
    const c = createLine(kept("ws-add's answer was lost: ws-add exited with an unmeasured code", 'create', 'yes', false));
    expect(c).toBe(`The latest start's create step failed: ccd gave no answer; ccd may have made its session (${ID}).`);
    for (const l of [a, b, c]) expectNoPrivateText(l);
  });

  it('a create that failed after ccd made the session says ccd made it, never that ccd could not create it (review 5982 F6)', () => {
    expect(createLine(kept('the attempt is no longer pending (moved)', 'bind', 'yes')))
      .toBe(`ccd made the latest start's session (${ID}), but binding its generation failed.`);
    expect(createLine(kept('route exited 1: ccd: error: /<home>/x', 'set', 'yes')))
      .toBe(`ccd made the latest start's session (${ID}), but writing its account set failed.`);
    expect(createLine(kept('keep-awake exited 1', 'awake', 'yes'))).toBe(`ccd made the latest start's session (${ID}), but keeping it awake failed.`);
    expect(createLine(kept(CCD_REFUSAL, 'create', 'yes'))).toBe(`The latest start's create step failed: its launch profile was refused because `
      + `an instruction file stands above the workspace; ccd may have made its session (${ID}).`);
    expect(createLine(kept('project-add exited 1: ccd: error: /<home>/projects', 'project', 'no')))
      .toBe(`The latest start (${ID}) failed before its session was made: the Overlord's project could not be made ready.`);
  });

  it('the kept create is used only for the same session; otherwise the line says its cause was not kept', () => {
    expect(createLine({ ...kept(CCD_REFUSAL), sessionId: 'overlord-other' }))
      .toBe(`The latest start's create (${ID}) failed; why, and whether ccd made its session, were not kept.`);
    expect(createLine(null)).toBe(`The latest start's create (${ID}) failed; why, and whether ccd made its session, were not kept.`);
  });

  it('ccd\'s refusal and the sandbox check\'s failure read apart: each names its own words, never the other\'s', () => {
    const s = autoStartLastFailureLine(autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: readAgain(issueVerdict()), create: null })!);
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
    for (const o of ['retired', 'consent-off'] as const) expect(autoStartLastFailureOf(attempt(o), { sandbox: readAgain(issueVerdict()), create: null })).toBeNull();
    expect(autoStartLastFailureOf(null, { sandbox: readAgain(issueVerdict()), create: null })).toBeNull();
  });
});

describe('autoStartFailedItemInput: the stop\'s words, then the latest failure', () => {
  const failure: AutoStartLastFailure = { kind: 'sandbox', sessionId: ID,
    report: { read: true, unheld: [{ check: 'instructions', word: 'not-in-profile' }], build: BUILD, testBox: null } };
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
    const lastFailure = autoStartLastFailureOf(attempt('overlord-sandbox-unmet'), { sandbox: readAgain(issueVerdict()), create: null });
    const r = coord.recordActIntent({
      consentSeen: consentKeyOf(consentRead(coord.db)), verdict: FAILED_CEILING, facts: FACTS as never, at: NOW, newId: 'overlord-new', lastFailure,
    });
    expect(r).toMatchObject({ ok: true, changed: true });
    const rows = coord.db.prepare('SELECT title, why FROM operator_items ORDER BY id').all() as Array<{ title: string; why: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.title).toBe(AUTOSTART_FAILED_ITEM_WORDS.ceiling.title);
    expect(rows[0]!.why).toBe(`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start (${ID}) failed the sandbox check on `
      + `Claude Code ${BUILD}: instructions failed (not in the profile); workspace unmeasured.`);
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

  it('a start whose create the body answers made no: the item says ccd did not create it, in the server\'s phrase, and no path', async () => {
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

  it('#4932\'s own case: ccd refuses at the spawn, after its row exists, so the body answers made yes, and the item says ccd may have made it', async () => {
    // `_profile_refused` runs at the spawn, after the registry row is written; the body re-reads the row and answers `created: 'yes'`
    // (review 5992 F5): this is the combination production gives the ticket's refusal.
    const g = await passRig({ act: true });
    twoFailedBefore(g);
    (g.body as { create: unknown }).create = async () => { g.calls.push('create'); return { ok: false, detail: CCD_REFUSAL, created: 'yes' }; };
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: false, detail: CCD_REFUSAL } });
    g.clock.t = T0 + 1000;
    await pass();
    expect(whys(g)).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start's create step failed: its launch profile was refused `
      + `because an instruction file stands above the workspace; ccd may have made its session (${NEW_ID}).`]);
    expectNoPrivateText(whys(g)[0]!);
  });

  it('a start whose ws-add answer was lost: the body\'s lost mark reaches the words, so the runner\'s text is never ccd\'s refusal (review 5992 F7)', async () => {
    const g = await passRig({ act: true });
    twoFailedBefore(g);
    const lost = "ws-add's answer was lost: ws-add did not run (timeout): --wrapper refused — lane-a:limit";
    (g.body as { create: unknown }).create = async () => { g.calls.push('create'); return { ok: false, detail: lost, created: 'unknown', lost: true }; };
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: false, detail: lost } });
    g.clock.t = T0 + 1000;
    await pass();
    expect(whys(g)).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start's create step failed: ccd gave no answer; whether ccd `
      + `made its session (${NEW_ID}) is not known.`]);
    expectNoPrivateText(whys(g)[0]!);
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
    expect(lines).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} ${REFUSED_LINE}`]);
    expectNoPrivateText(lines[0]!);
  });

  it('a start the sandbox check failed: the item names the failed property from the start\'s stored report', async () => {
    const g = await passRig({ act: true });
    twoFailedBefore(g);
    const pass = startPassOf(g.deps);
    g.clock.t = T0;
    expect(await pass()).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: true } });
    // The body's first start reports three instruction files, and the settle records the attempt `overlord-sandbox-unmet`.
    const e = sandbox.expectedSurfaceOf('overlord', {})!;
    const uuid = '99999999-2222-3333-4444-555555555555';
    const start = g.r.coord.insertStart({ sessionId: NEW_ID, reportId: 'r-0001', uuid, source: 'startup', model: 'claude-opus-5-5',
      rowIncarnation: GEN, reportedAt: T0 + 100, receivedAt: T0 + 100 });
    expect(start.ok).toBe(true);
    const report: StartLoadsReport = {
      fromId: NEW_ID, fromUuid: uuid, reportId: 'r-0001', profileRole: 'overlord', profileDigest: e.digest, launchRc: 'off', claudeVersion: '9.9.9',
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
    // A build with no measured own lists leaves skills and agents unmeasured (review 5982 F2): the line names them as unmeasured. The
    // report itself says an instruction file lay outside the workspace, so that check is said to have failed, registry read or not.
    expect(whys(g)).toEqual([`${AUTOSTART_FAILED_ITEM_WORDS.ceiling.why} The latest start (${NEW_ID}) failed the sandbox check on `
      + 'Claude Code 9.9.9: instructions failed (not in the profile); skills unmeasured; agents unmeasured; workspace failed (outside the workspace).']);
  });
});
