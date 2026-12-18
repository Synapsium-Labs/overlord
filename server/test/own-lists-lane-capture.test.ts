// The own-lists capture lane (Overlord own lists W2 task 4; spec 2026-12-14 sections 4.2 and 4.3;
// `buildCaptureLane.ts#ownListsPass`): the job a pass sends when no trust job is due, BEFORE delivery and frames; its result
// is read by its one reader, decided by `shared/ownListsLane.ts#ownListsToStore` and stored through the store alone. It NEVER
// touches a trust, delivery or frames row. The transport is a FAKE (and the real adapter over a fake io in one case).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NotifyLog } from '../src/notifylog.js';
import { BUILD_CAPTURE_SWEEP_MS, BuildCaptureLane, type BuildCaptureAnswer, type BuildCaptureTransport } from '../src/buildCaptureLane.js';
import { testboxCaptureTransport } from '../src/testboxCapture.js';
import { OWN_LISTS_BAD_REQUEST_DETAIL } from '../src/remote/io.js';
import { launchDigestOf } from '../src/continuity/launchProfile.js';
import { BUILD_CAPTURE_RETRY_MS, type BuildCaptureJob } from '../../shared/claudeBuildTrust.js';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { OWN_LISTS_CHECKS, type OwnListsEvidence, type OwnListsWord } from '../../shared/ownListsResult.js';
import { DELIVERY_PART_COUNT } from '../../shared/deliveryResult.js';
import { deliveryResultFor } from './deliveryLaneHelpers.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { parsedFile, sqlStatementsInFile } from './scan/symbols.js';

let template = '';
const opened: CoordStore[] = [];
const started: Promise<unknown>[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-own-lists-lane-template-'), 'coord.db');
  openCoordDb(template).close();
});
removeTmpFixturesEachTest();
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(async () => {
  await Promise.allSettled(started.splice(0));
  for (const o of opened.splice(0)) { try { o.db.close(); } catch { /* already closed */ } }
  vi.restoreAllMocks();
});
function freshStore(home: string): CoordStore {
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  copyFileSync(template, path.join(home, '.ccrc', 'coord.db'));
  const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  opened.push(c);
  return c;
}

type Answer = BuildCaptureAnswer | Promise<BuildCaptureAnswer>;
function fake(answer: (job: BuildCaptureJob) => Answer): BuildCaptureTransport & { jobs: BuildCaptureJob[] } {
  const jobs: BuildCaptureJob[] = [];
  return { jobs, capture: async (job) => { jobs.push(job); return answer(job); } };
}

const ROLE = 'overlord' as const;
const VERSION = '0123456789abcdef';
const OTHER_VERSION = 'fedcba9876543210';
const SERVER_DIGEST = launchDigestOf(ROLE);
const OTHER_DIGEST = 'a'.repeat(64);
const RIG = '2.1.302';
const SURFACE = FLEET_ROLES.overlord.launchProfile.surface!;
const OWN_SKILL = SURFACE.skills[0]!;
const OWN_READER = Object.keys(SURFACE.readerTypes)[0]!;

const evidence = (cleanAll = true): OwnListsEvidence[] => OWN_LISTS_CHECKS.map((check, i) => ({ check, clean: cleanAll || i !== 0, detail: null }));
interface Over { version?: string; digest?: string; word?: OwnListsWord }
/** A well-formed own-lists result for `build`; the lists mix the profile's own names with others. */
function resultFor(build: string, o: Over = {}): Record<string, unknown> {
  const word = o.word ?? 'listed';
  const listed = word === 'listed';
  const skills = [OWN_SKILL, 'skill-other'].sort();
  const agents = [OWN_READER, 'agent-other'].sort();
  return {
    recipe: 'own-lists', version: o.version ?? VERSION, build, role: ROLE, digest: o.digest ?? SERVER_DIGEST, word,
    skills: listed ? skills : null, agents: listed ? agents : null, builtInTypes: listed ? ['Explore', 'Plan'] : null,
    evidence: evidence(word !== 'unclean'), detail: word === 'unmeasured' ? 'the transcript could not be read' : null,
  };
}
const ownResult = (o: Over = {}) => (job: BuildCaptureJob): BuildCaptureAnswer => ({ kind: 'answered', result: resultFor(job.build, o) });

async function setup(transport: BuildCaptureTransport, o: { version?: string | undefined; digest?: () => string } = { version: VERSION }) {
  const home = mkTmp('ccrc-own-lists-lane-');
  const coord = freshStore(home);
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  let clock = 1_000_000_000_000;
  let digest = o.digest;
  let version = o.version;
  const lane = new BuildCaptureLane(() => ({
    coord, notifyLog, buildCapture: transport, ownListsRecipeVersion: version,
    ...(digest === undefined ? {} : { ownListsDigest: () => digest!() }),
  }), () => clock);
  const pass = (versions: (string | null)[] = []): Promise<void> => {
    clock += BUILD_CAPTURE_SWEEP_MS;
    const run = lane.sweep(versions);
    started.push(run);
    return run;
  };
  return { coord, pass, tick: (ms: number) => { clock += ms; }, setDigest: (f: () => string) => { digest = f; }, setVersion: (v: string) => { version = v; } };
}
type Rig = Awaited<ReturnType<typeof setup>>;
const warned = (): string[] => (console.warn as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));
const ownJobs = (t: { jobs: BuildCaptureJob[] }) => t.jobs.filter((j) => j.recipe === 'own-lists');
const rowOf = (s: Rig, build = RIG, digest = SERVER_DIGEST) => s.coord.claudeBuildOwnListRows().find((r) => r.build === build && r.digest === digest);

describe('the job and its place in the pass', () => {
  it('the job is exactly build, recipe own-lists and role overlord, and goes before any delivery or frames job', async () => {
    const t = fake(ownResult());
    const s = await setup(t);
    await s.pass();
    expect(t.jobs).toEqual([{ build: RIG, recipe: 'own-lists', role: 'overlord' }]);
    expect(Object.keys(t.jobs[0]!).sort()).toEqual(['build', 'recipe', 'role']);
    expect(s.coord.claudeBuildDeliveries()).toEqual([]);
    expect(s.coord.claudeBuildFrames()).toEqual([]);
    // The newest trusted build's own-lists row first (a fresh store trusts more than one build, but no session runs an older
    // one: K1), then the delivery job.
    await s.pass();
    expect(t.jobs.at(-1)).toMatchObject({ recipe: 'delivery', part: 0 });
    expect(t.jobs.findIndex((j) => j.recipe === 'delivery')).toBe(ownJobs(t).length);
    expect(ownJobs(t)).toHaveLength(1);
  });

  it('K1: an older trusted build no session runs is not sent once the newest is current; one a session runs is', async () => {
    const t = fake(ownResult());
    const s = await setup(t);
    await s.pass();
    expect(ownJobs(t).map((j) => j.build)).toEqual([RIG]);
    await s.pass();
    await s.pass();
    expect(ownJobs(t).map((j) => j.build), 'sessions run only the newest (or nothing measured): no back-fill').toEqual([RIG]);
    await s.pass(['2.1.301']);
    expect(ownJobs(t).map((j) => j.build), 'a session runs the older trusted build: it is sent').toEqual([RIG, '2.1.301']);
    expect(rowOf(s, '2.1.301')).toMatchObject({ word: 'listed' });
    expect(rowOf(s, '2.1.300')).toBeUndefined();
  });

  it('a due trust job still goes first: no own-lists job on that pass', async () => {
    const t = fake((job) => (job.recipe === undefined ? { kind: 'unavailable', why: 'unanswered' } : ownResult()(job)));
    const s = await setup(t);
    await s.pass(['2.1.320']);
    expect(t.jobs).toEqual([{ build: '2.1.320' }]);
  });

  it('no recipe version: no own-lists job, and delivery runs as before', async () => {
    const t = fake(ownResult());
    const s = await setup(t, { version: undefined });
    await s.pass();
    expect(t.jobs).toEqual([{ build: RIG, recipe: 'delivery', part: 0 }]);
    expect(s.coord.claudeBuildOwnListRows()).toEqual([]);
  });
});

describe('what a result stores', () => {
  it('a listed result with the server digest and version is stored with the profile\'s own names subtracted', async () => {
    const s = await setup(fake(ownResult()));
    await s.pass();
    expect(rowOf(s)).toMatchObject({
      build: RIG, digest: SERVER_DIGEST, role: ROLE, version: VERSION, word: 'listed', skills: ['skill-other'], agents: ['agent-other'],
      builtInTypes: ['Explore', 'Plan'], attempts: 1, notSent: null,
    });
    expect(rowOf(s)!.skills).not.toContain(OWN_SKILL);
    expect(rowOf(s)!.agents).not.toContain(OWN_READER);
    expect(rowOf(s)!.evidence).toHaveLength(OWN_LISTS_CHECKS.length);
    expect(warned()).toEqual([]);
  });

  it.each(['unclean', 'plugin-name', 'unmeasured'] as const)('a %s result stores its word and NO names', async (word) => {
    const s = await setup(fake(ownResult({ word })));
    await s.pass();
    expect(rowOf(s)).toMatchObject({ word, version: VERSION, skills: null, agents: null, builtInTypes: null, attempts: 1 });
  });

  it('a listed result of another recipe version stores nothing: the attempt is counted, one line names both versions', async () => {
    const t = fake(ownResult({ version: OTHER_VERSION }));
    const s = await setup(t);
    await s.pass();
    expect(rowOf(s)).toMatchObject({ version: null, word: null, skills: null, agents: null, builtInTypes: null, at: null, attempts: 1 });
    expect(warned()).toHaveLength(1);
    expect(warned()[0]).toContain(RIG);
    expect(warned()[0]).toContain(OTHER_VERSION);
    expect(warned()[0]).toContain(VERSION);
  });

  it('a listed result whose digest is not the server\'s stores nothing', async () => {
    const s = await setup(fake(ownResult({ digest: OTHER_DIGEST })));
    await s.pass();
    expect(rowOf(s)).toMatchObject({ version: null, word: null, skills: null, at: null, attempts: 1 });
    expect(s.coord.claudeBuildOwnListRows().filter((r) => r.word !== null)).toEqual([]);
    expect(warned()).toHaveLength(1);
    expect(warned()[0]).toMatch(/another launch row/);
  });

  it('a profile digest change after a stored current row queues a new job for the new digest', async () => {
    let digest = SERVER_DIGEST;
    const t = fake((job) => ownResult({ digest })(job));
    const s = await setup(t, { version: VERSION, digest: () => digest });
    await s.pass();
    expect(rowOf(s)).toMatchObject({ word: 'listed' });
    const before = ownJobs(t).filter((j) => j.build === RIG).length;
    await s.pass();
    expect(ownJobs(t).filter((j) => j.build === RIG), 'current: no second job for the build').toHaveLength(before);
    digest = OTHER_DIGEST;
    // The row of the old digest is not the new digest's: a new job for the newest build goes out under the new digest.
    await s.pass();
    expect(ownJobs(t).filter((j) => j.build === RIG)).toHaveLength(before + 1);
    expect(rowOf(s, RIG, OTHER_DIGEST)).toMatchObject({ attempts: 1, word: 'listed' });
    expect(rowOf(s, RIG, SERVER_DIGEST)).toMatchObject({ attempts: 1, word: 'listed' });
  });

  it('a refused store is one log line', async () => {
    const s = await setup(fake(ownResult()));
    vi.spyOn(s.coord, 'recordOwnLists').mockReturnValue(false);
    await s.pass();
    expect(warned()).toEqual([expect.stringMatching(/^ccrc-server: own-lists capture: 2\.1\.302: .*could not be stored — asked again after the spacing$/)]);
  });

  it('a refused attempt stamp ends the pass before anything is recorded', async () => {
    const s = await setup(fake(ownResult()));
    vi.spyOn(s.coord, 'markOwnListsAttempt').mockReturnValue(false);
    const record = vi.spyOn(s.coord, 'recordOwnLists');
    await s.pass();
    expect(record).not.toHaveBeenCalled();
  });

  it('an answer off the result\'s shape: one line, the attempt counted, no row stored', async () => {
    const s = await setup(fake(() => ({ kind: 'answered', result: { recipe: 'own-lists' } })));
    await s.pass();
    expect(rowOf(s)).toMatchObject({ attempts: 1, word: null });
    expect(warned()).toEqual([expect.stringMatching(/is not an own-lists result — no row is stored/)]);
  });
});

describe('what each other answer comes to', () => {
  it('recipe-not-run: no attempt counted, notSent recorded, one line carrying the detail', async () => {
    const s = await setup(fake(() => ({ kind: 'unavailable', why: 'recipe-not-run', detail: 'the box refused it' })));
    await s.pass();
    expect(rowOf(s)).toMatchObject({ attempts: 0, notSent: 'recipe-not-run', word: null });
    expect(rowOf(s)!.lastAttemptAt).not.toBeNull();
    expect(warned()).toEqual([expect.stringMatching(/^ccrc-server: own-lists capture: 2\.1\.302: not sent: the box refused it; no attempt counted, asked again after the spacing$/)]);
  });

  it('an older agent through the real transport: bad-request becomes recipe-not-run, no attempt, the detail in the line', async () => {
    const transport = testboxCaptureTransport(() => ({
      testboxCapture: async () => ({ ok: true as const, reply: { outcome: 'not-taken' as const, refusal: null, result: null, detail: OWN_LISTS_BAD_REQUEST_DETAIL, ownLists: null } }),
    }));
    const s = await setup(transport);
    await s.pass();
    expect(rowOf(s)).toMatchObject({ attempts: 0, notSent: 'recipe-not-run' });
    expect(warned().filter((l) => l.includes(OWN_LISTS_BAD_REQUEST_DETAIL))).toHaveLength(1);
  });

  it('another not-sent word is recorded without a line and without an attempt', async () => {
    const s = await setup(fake(() => ({ kind: 'unavailable', why: 'busy' })));
    await s.pass();
    expect(rowOf(s)).toMatchObject({ attempts: 0, notSent: 'busy' });
    expect(warned()).toEqual([]);
  });

  it('unanswered, and a throw: one counted attempt, spaced by the hour, then asked again', async () => {
    for (const answer of [(): Answer => ({ kind: 'unavailable', why: 'unanswered' }), (): Answer => Promise.reject(new Error('boom'))]) {
      const t = fake(answer);
      const s = await setup(t);
      await s.pass();
      expect(rowOf(s)).toMatchObject({ attempts: 1, notSent: null, word: null });
      await s.pass();
      expect(ownJobs(t), 'within the spacing: no second own-lists job (the pass goes on to delivery)').toHaveLength(1);
      s.tick(BUILD_CAPTURE_RETRY_MS);
      await s.pass();
      expect(ownJobs(t)).toHaveLength(2);
      expect(t.jobs.at(-1)).toEqual({ build: RIG, recipe: 'own-lists', role: 'overlord' });
      expect(rowOf(s)).toMatchObject({ attempts: 2 });
    }
  });
});

describe('the retry bound of a box fault (review 6098 F1)', () => {
  const faulting = () => testboxCaptureTransport(() => ({
    testboxCapture: async () => ({ ok: true as const, reply: { outcome: 'answered' as const, refusal: null, result: null, detail: null, ownLists: null } }),
  }));
  const ceilingLines = (): string[] => warned().filter((l) => l.includes('own-lists capture') && l.includes('ceiling'));
  it('three tries, one then two hours apart, then no fourth; one line names the ceiling; a new recipe version sends it again', async () => {
    const sent: number[] = [];
    const inner = faulting();
    const s = await setup({ capture: (job) => { if (job.recipe === 'own-lists') sent.push(1); return inner.capture(job); } });
    await s.pass();
    expect(sent).toHaveLength(1);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(sent).toHaveLength(2);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(sent, 'one hour after the second try is too soon: two hours apart').toHaveLength(2);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(sent).toHaveLength(3);
    expect(rowOf(s)).toMatchObject({ attempts: 3, faults: 3, faultVersion: VERSION });
    expect(ceilingLines()).toHaveLength(1);
    for (let i = 0; i < 4; i++) { s.tick(100 * BUILD_CAPTURE_RETRY_MS); await s.pass(); }
    expect(sent, 'given up: never sent a fourth time').toHaveLength(3);
    expect(ceilingLines(), 'one line at the try that reached it, none on later passes').toHaveLength(1);
    // The line says what a fault is: no answer, whatever the cause, never "answered ... with no result".
    expect(ceilingLines()[0]).toContain('the test box gave no answer to 3 tries (no result, a deadline, a lost link or an op error)');
    expect(ceilingLines()[0]).not.toContain('answered');
    s.setVersion(OTHER_VERSION);
    await s.pass();
    expect(sent, 'a new recipe version sends it again').toHaveLength(4);
    expect(rowOf(s)).toMatchObject({ faults: 1, faultVersion: OTHER_VERSION });
  });
  it('release skew is no box fault: three answers of another version or digest do not give the build up', async () => {
    const answers: Array<(job: BuildCaptureJob) => BuildCaptureAnswer> = [
      ownResult({ version: OTHER_VERSION }), ownResult({ digest: OTHER_DIGEST }), ownResult({ version: OTHER_VERSION }),
    ];
    let n = 0;
    const t = fake((job) => (job.recipe === 'own-lists' ? answers[Math.min(n++, answers.length - 1)]!(job) : { kind: 'unavailable', why: 'unanswered' }));
    const s = await setup(t);
    for (let i = 0; i < 3; i++) { s.tick(BUILD_CAPTURE_RETRY_MS); await s.pass(); }
    expect(ownJobs(t)).toHaveLength(3);
    expect(rowOf(s)).toMatchObject({ attempts: 3, word: null, faults: 0, faultVersion: null, unreads: 0, unreadVersion: null });
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(ownJobs(t), 'asked again after the spacing').toHaveLength(4);
    expect(ceilingLines()).toEqual([]);
  });
  it('a box answer this side\'s reader refuses (what a real arm produces: unread) is no box fault: one counted attempt, the next try at the hour', async () => {
    const t = fake((job) => (job.recipe === 'own-lists' ? { kind: 'unread', detail: 'another release\'s shape' } : { kind: 'unavailable', why: 'unanswered' }));
    const s = await setup(t);
    await s.pass();
    expect(rowOf(s)).toMatchObject({ attempts: 1, faults: 0, faultVersion: null, word: null, notSent: null, unreads: 1, unreadVersion: VERSION });
    expect(rowOf(s)!.lastAttemptAt).not.toBeNull();
    expect(warned().filter((l) => l.includes('own-lists capture'))).toEqual([
      expect.stringMatching(/^ccrc-server: own-lists capture: 2\.1\.302: .*no row is stored and no fault is counted; it is asked again at its retry spacing$/),
    ]);
    // The answer's own detail rides the one line, so a box that answers unread every hour says why.
    expect(warned().filter((l) => l.includes('own-lists capture'))[0]).toContain('(most likely another release\'s shape): another release\'s shape; no row is stored');
    await s.pass();
    expect(ownJobs(t), 'within the spacing: no second own-lists job').toHaveLength(1);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(ownJobs(t), 'at the hour: asked again').toHaveLength(2);
    expect(rowOf(s)).toMatchObject({ attempts: 2, faults: 0, faultVersion: null, unreads: 2, unreadVersion: VERSION });
  });
  it('the box\'s detail on the unread line is one line and bounded: control characters become one space, a long text is cut', async () => {
    const t = fake((job) => (job.recipe === 'own-lists'
      ? { kind: 'unread', detail: `first\nsecond\r\n\t third‮end ${'x'.repeat(500)}` }
      : { kind: 'unavailable', why: 'unanswered' }));
    const s = await setup(t);
    await s.pass();
    const [line] = warned().filter((l) => l.includes('own-lists capture'));
    expect(line).toBeDefined();
    expect(line).not.toMatch(/[\u0000-\u001f\u007f‮]/);
    expect(line).toContain('first second third end ');
    const detail = line!.split('(most likely another release\'s shape): ')[1]!.split('; no row is stored')[0]!;
    expect([...detail].length).toBe(201); // 200 characters and the ellipsis
    expect(detail.endsWith('…')).toBe(true);
  });
  it('three unread tries in a row never give the build up: a fourth job is still named after the spacing', async () => {
    const t = fake((job) => (job.recipe === 'own-lists' ? { kind: 'unread' } : { kind: 'unavailable', why: 'unanswered' }));
    const s = await setup(t);
    for (let i = 0; i < 4; i++) { s.tick(BUILD_CAPTURE_RETRY_MS); await s.pass(); }
    expect(ownJobs(t)).toHaveLength(4);
    expect(rowOf(s)).toMatchObject({ attempts: 4, faults: 0, faultVersion: null, unreads: 4, unreadVersion: VERSION });
    expect(ceilingLines()).toEqual([]);
    // An answer with no detail adds none to the line.
    for (const l of warned().filter((x) => x.includes('own-lists capture'))) expect(l).toContain("(most likely another release's shape); no row is stored");
  });
  it('defence in depth: a fake answer that is no own-lists result (the lane\'s own reader check) is no box fault either', async () => {
    const t = fake((job) => (job.recipe === 'own-lists' ? { kind: 'answered', result: { recipe: 'own-lists' } } : { kind: 'unavailable', why: 'unanswered' }));
    const s = await setup(t);
    for (let i = 0; i < 4; i++) { s.tick(BUILD_CAPTURE_RETRY_MS); await s.pass(); }
    expect(ownJobs(t)).toHaveLength(4);
    expect(rowOf(s)).toMatchObject({ attempts: 4, faults: 0, faultVersion: null, unreads: 0, unreadVersion: null });
    expect(ceilingLines()).toEqual([]);
  });
  // Review 6176 F2: at the unread bound the head no longer holds an older candidate a session runs while the head waits.
  it('three unread tries, then an older build a session runs is sent while the head waits; the head is asked again after its spacing', async () => {
    const OLDER = '2.1.301';
    const t = fake((job) => (job.recipe !== 'own-lists' ? { kind: 'unavailable', why: 'unanswered' }
      : job.build === RIG ? { kind: 'unread' } : ownResult()(job)));
    const s = await setup(t);
    const ownBuilds = (): string[] => ownJobs(t).map((j) => j.build);
    await s.pass([OLDER]);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass([OLDER]);
    expect(ownBuilds(), 'below the bound the head makes the lane wait: the older build is not sent').toEqual([RIG, RIG]);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass([OLDER]);
    expect(rowOf(s)).toMatchObject({ unreads: 3, unreadVersion: VERSION, faults: 0 });
    await s.pass([OLDER]);
    expect(ownBuilds(), 'at the bound, inside its spacing: the older build is the job').toEqual([RIG, RIG, RIG, OLDER]);
    expect(rowOf(s, OLDER)).toMatchObject({ word: 'listed' });
    await s.pass([OLDER]);
    expect(ownBuilds(), 'the older build is current and the head still waits: no own-lists job').toEqual([RIG, RIG, RIG, OLDER]);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass([OLDER]);
    expect(ownBuilds(), 'after its spacing the head is the job again, never given up').toEqual([RIG, RIG, RIG, OLDER, RIG]);
    expect(rowOf(s)).toMatchObject({ unreads: 4, faults: 0 });
    // A version move resets the count: the head's one unread under the new version holds the lane again.
    s.setVersion(OTHER_VERSION);
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass([OLDER]);
    expect(rowOf(s)).toMatchObject({ unreads: 1, unreadVersion: OTHER_VERSION });
    const before = ownBuilds().length;
    await s.pass([OLDER]);
    expect(ownBuilds(), 'one unread under the new version: the lane waits, the older build is not asked under it yet').toHaveLength(before);
  });
  it('a stored result clears the faults before it (review 6121 F2): two faults, then an unclean result, then the next try is at one hour, not two', async () => {
    // Faults 2 stand a two-hour wait; a stored result clears them, so the wait after it is the hour alone.
    let n = 0;
    const t = fake((job) => {
      if (job.recipe !== 'own-lists') return { kind: 'unavailable', why: 'unanswered' };
      return n++ < 2 ? { kind: 'unavailable', why: 'unanswered' } : { kind: 'answered', result: resultFor(job.build, { word: 'unclean' }) };
    });
    const s = await setup(t);
    await s.pass();
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(rowOf(s)).toMatchObject({ attempts: 2, faults: 2 });
    s.tick(2 * BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(ownJobs(t)).toHaveLength(3);
    expect(rowOf(s)).toMatchObject({ word: 'unclean', faults: 0 });
    s.tick(BUILD_CAPTURE_RETRY_MS);
    await s.pass();
    expect(ownJobs(t), 'one hour after the stored result: asked again').toHaveLength(4);
  });
  it('a stored refusal is still asked again at the hour however long it has stood (F11)', async () => {
    const t = fake(ownResult({ word: 'unclean' }));
    const s = await setup(t);
    for (let i = 0; i < 5; i++) { s.tick(BUILD_CAPTURE_RETRY_MS); await s.pass(); }
    expect(ownJobs(t)).toHaveLength(5);
    expect(rowOf(s)).toMatchObject({ word: 'unclean', faults: 0 });
  });
});

describe('what an own-lists result never touches', () => {
  it('the trust row, the delivery rows and the frames rows are unchanged', async () => {
    const s = await setup(fake(ownResult()));
    for (let p = 0; p < DELIVERY_PART_COUNT; p++) s.coord.recordDelivery(deliveryResultFor(RIG, p), 1);
    const trust = JSON.stringify(s.coord.claudeBuilds());
    const deliveries = JSON.stringify(s.coord.claudeBuildDeliveries());
    const frames = JSON.stringify(s.coord.claudeBuildFrames());
    await s.pass();
    expect(rowOf(s)).toMatchObject({ word: 'listed' });
    expect(JSON.stringify(s.coord.claudeBuilds())).toBe(trust);
    expect(JSON.stringify(s.coord.claudeBuildDeliveries())).toBe(deliveries);
    expect(JSON.stringify(s.coord.claudeBuildFrames())).toBe(frames);
  });

  // Read by the parsed source (`scan/symbols.ts`), never as text: `advance-switches` refuses a new literal pin over a
  // server/src file. The whole tree's census of the table's writes is `single-definition/core-vocab.test.ts`'s.
  it('the lane writes only through the store: it holds no SQL statement and calls no prepare or exec', () => {
    const LANE = 'server/src/buildCaptureLane.ts';
    expect(sqlStatementsInFile(LANE).map((q) => `${q.verb} ${q.table ?? '-'}`)).toEqual([]);
    expect(parsedFile(LANE).calls.filter((c) => c.name === 'prepare' || c.name === 'exec').map((c) => c.callee)).toEqual([]);
  });
});
