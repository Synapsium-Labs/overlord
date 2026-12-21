// D-8289 (plan docs/superpowers/plans/2026-11-11-new-build-capture.md): Settings › Automation › Test box's build list and its one
// operator act. `GET /api/testbox/builds` answers the record (`CoordStore.claudeBuilds`); `POST /api/testbox/builds/capture`
// takes `{build}` and nothing else, and sends a FAILED build back to the queue. Both are session-gated (neither is EXEMPT,
// and the POST is in `coord-pause-route.test.ts`'s SESSION_ONLY). A bare Fastify, the roll-idle route suite's idiom.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { Bus } from '../src/bus.js';
import { NotifyLog } from '../src/notifylog.js';
import { EXEMPT, type GateDecision } from '../src/auth/gate.js';
import { BUILD_CAPTURE_FAIL_CEILING, nextCaptureJob, readClaudeBuildRecords } from '../../shared/claudeBuildTrust.js';
import { nextOwnListsJob, OWN_LISTS_LANE_ROLE, ownListsGivenUp, type OwnListsToStore } from '../../shared/ownListsLane.js';
import { launchDigestOf } from '../src/continuity/launchProfile.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const apps: FastifyInstance[] = [];
afterEach(async () => { for (const a of apps.splice(0)) await a.close(); });

/** The recipe version the server binds in these cases (`index.ts` binds `ownListsRecipeVersion`). */
const RECIPE = '0123456789abcdef';

async function setup(withCoord = true, recipeVersion: string | null = RECIPE): Promise<{ app: FastifyInstance; coord: CoordStore; notifyLog: NotifyLog }> {
  const home = mkTmp('ccrc-builds-route-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home);
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const deps: Deps = { ...base, notifyLog, ...(withCoord ? { coord } : {}), ...(recipeVersion === null ? {} : { ownListsRecipeVersion: recipeVersion }) };
  const sessionAuth = (): GateDecision => ({ allow: true, verdict: 'ok', reason: 'session', device: null });
  const app = Fastify();
  registerCoordRoutes(app, deps, new Bus(), sessionAuth, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null }, undefined);
  apps.push(app);
  return { app, coord, notifyLog };
}
/** `times` sent tries the box gave no answer to, for the Overlord's row of the current digest. */
const fault = (coord: CoordStore, build: string, times: number, version = RECIPE): void => {
  for (let t = 1; t <= times; t += 1) coord.markOwnListsAttempt(build, launchDigestOf(OWN_LISTS_LANE_ROLE), OWN_LISTS_LANE_ROLE, t * 1000, 'sent', version, 'fault');
};
const ownRowOf = (coord: CoordStore, build: string) =>
  coord.claudeBuildOwnListRows().find((r) => r.build === build && r.digest === launchDigestOf(OWN_LISTS_LANE_ROLE));
/** The bodies of the feed notices recorded so far. */
const noticeBodies = (n: NotifyLog): string[] => n.catchUp(n.epoch, 0).events.map((e) => e.body);
const capture = (app: FastifyInstance, payload: unknown) => app.inject({ method: 'POST', url: '/api/testbox/builds/capture', payload: payload as object });

describe('GET /api/testbox/builds (D-8289)', () => {
  it('answers every row, newest build first, in the shape the console reads', async () => {
    const { app, coord } = await setup();
    coord.noteClaudeBuildsSeen(['2.1.320'], 5);
    const r = await app.inject({ method: 'GET', url: '/api/testbox/builds' });
    expect(r.statusCode).toBe(200);
    const body = r.json() as { ok: boolean; claudeBuilds: unknown };
    expect(body.ok).toBe(true);
    expect(readClaudeBuildRecords(body.claudeBuilds)?.map((b) => `${b.build}:${b.capture}`)).toEqual([
      '2.1.320:queued', '2.1.302:pass', '2.1.301:pass', '2.1.300:pass', '2.1.296:pass',
    ]);
  });

  // Overlord own lists W2 (spec 2026-12-14 §4.3): the stored word rides the read additively, for the current digest only.
  const ownRow = (build: string, digest: string, over: Partial<OwnListsToStore> = {}): OwnListsToStore => ({
    build, digest, role: OWN_LISTS_LANE_ROLE, version: '0123456789abcdef', word: 'listed',
    skills: ['skill-x'], agents: ['agent-y'], builtInTypes: ['general-purpose'], evidence: [], ...over,
  });

  it('carries ownLists: the stored word of the current digest, no other digest, and no names', async () => {
    const { app, coord } = await setup();
    const current = launchDigestOf(OWN_LISTS_LANE_ROLE);
    coord.recordOwnLists(ownRow('2.1.302', current), 5000);
    coord.recordOwnLists(ownRow('2.1.301', 'f'.repeat(64)), 5001);
    const r = await app.inject({ method: 'GET', url: '/api/testbox/builds' });
    expect(r.statusCode).toBe(200);
    const body = r.json() as { ownLists: Array<Record<string, unknown>> };
    expect(body.ownLists).toEqual([
      { build: '2.1.302', word: 'listed', version: '0123456789abcdef', at: 5000, attempts: 0, lastAttemptAt: null, notSent: null, faults: 0, givenUp: false },
    ]);
    const text = JSON.stringify(body.ownLists);
    for (const name of ['skill-x', 'agent-y', 'general-purpose']) expect(text).not.toContain(name);
    expect(Object.keys(body.ownLists[0]!).sort()).toEqual(['at', 'attempts', 'build', 'faults', 'givenUp', 'lastAttemptAt', 'notSent', 'version', 'word']);
  });

  // Own lists W3 step 1: the read says which builds the lane has given up on, under the server's own recipe version.
  const ownListsOf = async (app: FastifyInstance): Promise<Array<Record<string, unknown>>> =>
    ((await app.inject({ method: 'GET', url: '/api/testbox/builds' })).json() as { ownLists: Array<Record<string, unknown>> }).ownLists;

  it('carries faults and givenUp: a build at the ceiling of faults is given up, one below it is not', async () => {
    const { app, coord } = await setup();
    fault(coord, '2.1.302', BUILD_CAPTURE_FAIL_CEILING);
    fault(coord, '2.1.301', BUILD_CAPTURE_FAIL_CEILING - 1);
    expect((await ownListsOf(app)).map((v) => [v.build, v.faults, v.givenUp])).toEqual([
      ['2.1.302', BUILD_CAPTURE_FAIL_CEILING, true], ['2.1.301', BUILD_CAPTURE_FAIL_CEILING - 1, false],
    ]);
  });

  it('faults counted under another recipe version read 0 and given up false', async () => {
    const { app, coord } = await setup();
    fault(coord, '2.1.302', BUILD_CAPTURE_FAIL_CEILING, 'fedcba9876543210');
    expect((await ownListsOf(app)).map((v) => [v.build, v.faults, v.givenUp])).toEqual([['2.1.302', 0, false]]);
  });

  it('a server that binds no recipe version gives up nothing', async () => {
    const { app, coord } = await setup(true, null);
    fault(coord, '2.1.302', BUILD_CAPTURE_FAIL_CEILING);
    expect((await ownListsOf(app)).map((v) => [v.build, v.faults, v.givenUp])).toEqual([['2.1.302', 0, false]]);
  });

  it('carries an empty ownLists when nothing is stored', async () => {
    const { app } = await setup();
    expect((await app.inject({ method: 'GET', url: '/api/testbox/builds' })).json()).toMatchObject({ ownLists: [] });
  });

  it('no coord.db is not-configured; a record that cannot be read is unavailable, never an empty list', async () => {
    expect((await (await setup(false)).app.inject({ method: 'GET', url: '/api/testbox/builds' })).statusCode).toBe(501);
    const { app, coord } = await setup();
    coord.db.exec('DROP TABLE claude_builds');
    const r = await app.inject({ method: 'GET', url: '/api/testbox/builds' });
    expect(r.statusCode).toBe(503);
    expect(r.json()).toMatchObject({ error: 'unavailable' });
  });
});

describe('POST /api/testbox/builds/capture (D-8289)', () => {
  it('a failed build goes back to the queue, and the answer is the re-read list', async () => {
    const { app, coord } = await setup();
    coord.noteClaudeBuildsSeen(['2.1.321'], 5);
    coord.recordClaudeBuildVerdict({ build: '2.1.321', pass: false, cwd: false, output: 'replay: 1 failed' }, 6);
    const r = await capture(app, { build: '2.1.321' });
    expect(r.statusCode).toBe(200);
    const builds = readClaudeBuildRecords((r.json() as { claudeBuilds: unknown }).claudeBuilds);
    expect(builds?.find((b) => b.build === '2.1.321')).toMatchObject({ capture: 'queued', output: null });
  });

  it('a failed build no session runs is queued, and the answer says it goes only once a session runs it (slug capture-queue-sends-run-builds-only)', async () => {
    const { app, coord } = await setup();
    coord.noteClaudeBuildsSeen(['2.1.321'], 5);
    coord.recordClaudeBuildVerdict({ build: '2.1.321', pass: false, cwd: false, output: 'replay: 1 failed' }, 6);
    const r = await capture(app, { build: '2.1.321' });
    expect(r.statusCode).toBe(200);
    expect((r.json() as { detail?: unknown }).detail).toBe(
      'build 2.1.321 is queued for its capture again: the test box gets it on the next pass while a session runs this build');
    // What the words promise, measured on the queue's own decider: nothing is sent while no session runs the build.
    expect(nextCaptureJob(coord.claudeBuilds(), 7, [])).toBeNull();
    expect(nextCaptureJob(coord.claudeBuilds(), 7, ['2.1.321'])).toBe('2.1.321');
  });

  it('an unknown build is not-found, and a build without a failure is a conflict: nothing moves', async () => {
    const { app, coord } = await setup();
    coord.noteClaudeBuildsSeen(['2.1.320'], 5);
    expect((await capture(app, { build: '2.1.399' })).json()).toMatchObject({ error: 'not-found' });
    for (const build of ['2.1.320', '2.1.302']) {
      const r = await capture(app, { build });
      expect(r.statusCode).toBe(409);
      expect(r.json()).toMatchObject({ error: 'conflict' });
    }
    expect(coord.claudeBuilds().find((b) => b.build === '2.1.302')?.capture).toBe('pass');
  });

  // Own lists W3 step 1: Capture again also asks the test box for a given-up own-lists capture again.
  describe('a given-up own-lists capture', () => {
    const failTrust = (coord: CoordStore, build: string): void => {
      coord.noteClaudeBuildsSeen([build], 5);
      coord.recordClaudeBuildVerdict({ build, pass: false, cwd: false, output: 'replay: 1 failed' }, 6);
    };
    const OWN_WORDS = (b: string): string =>
      `build ${b} is queued for its own-lists capture again: the test box gets it on the next pass while a session runs this build or it is the newest trusted build`;
    const TRUST_WORDS = (b: string): string =>
      `build ${b} is queued for its capture again: the test box gets it on the next pass while a session runs this build`;

    it('resets the Overlord row of a given-up trusted build: 200, faults 0, no retry clock, the next pass names it, the trust row untouched', async () => {
      const { app, coord, notifyLog } = await setup();
      fault(coord, '2.1.302', BUILD_CAPTURE_FAIL_CEILING);
      expect(ownListsGivenUp(ownRowOf(coord, '2.1.302'), RECIPE)).toBe(true);
      const r = await capture(app, { build: '2.1.302' });
      expect(r.statusCode).toBe(200);
      expect((r.json() as { detail?: unknown }).detail).toBe(OWN_WORDS('2.1.302'));
      expect(ownRowOf(coord, '2.1.302')).toMatchObject({ faults: 0, lastAttemptAt: null });
      expect(coord.claudeBuilds().find((b) => b.build === '2.1.302')?.capture).toBe('pass');
      const current = { digests: { [OWN_LISTS_LANE_ROLE]: launchDigestOf(OWN_LISTS_LANE_ROLE) }, version: RECIPE };
      expect(nextOwnListsJob(coord.claudeBuilds(), coord.claudeBuildOwnListRows(), 1_000_000, current, ['2.1.302']))
        .toMatchObject({ build: '2.1.302' });
      // The answer is the re-read read: the view no longer says given up.
      expect((r.json() as { ownLists: Array<Record<string, unknown>> }).ownLists[0]).toMatchObject({ build: '2.1.302', faults: 0, givenUp: false });
      expect(noticeBodies(notifyLog).join('\n')).toContain(OWN_WORDS('2.1.302'));
    });

    it('a build that failed its trust capture and is given up on its own lists: both move, and the words say both', async () => {
      const { app, coord, notifyLog } = await setup();
      failTrust(coord, '2.1.321');
      fault(coord, '2.1.321', BUILD_CAPTURE_FAIL_CEILING);
      const r = await capture(app, { build: '2.1.321' });
      expect(r.statusCode).toBe(200);
      expect(coord.claudeBuilds().find((b) => b.build === '2.1.321')?.capture).toBe('queued');
      expect(ownRowOf(coord, '2.1.321')).toMatchObject({ faults: 0, lastAttemptAt: null });
      const detail = (r.json() as { detail: string }).detail;
      expect(detail).toContain(TRUST_WORDS('2.1.321'));
      expect(detail).toContain('own-lists');
      expect(noticeBodies(notifyLog).join('\n')).toContain('own-lists');
    });

    it('a failed trust row with no own-lists row is requeued exactly as before: the same detail and notice, no own-lists row made', async () => {
      const { app, coord, notifyLog } = await setup();
      failTrust(coord, '2.1.321');
      const r = await capture(app, { build: '2.1.321' });
      expect(r.statusCode).toBe(200);
      expect((r.json() as { detail?: unknown }).detail).toBe(TRUST_WORDS('2.1.321'));
      expect(noticeBodies(notifyLog)).toEqual([`${TRUST_WORDS('2.1.321')}; by flag-off`]);
      expect(coord.claudeBuildOwnListRows()).toEqual([]);
    });

    it('a failed trust row whose own-lists capture is not given up leaves the own-lists row alone', async () => {
      const { app, coord } = await setup();
      failTrust(coord, '2.1.321');
      fault(coord, '2.1.321', BUILD_CAPTURE_FAIL_CEILING - 1);
      const r = await capture(app, { build: '2.1.321' });
      expect(r.statusCode).toBe(200);
      expect((r.json() as { detail?: unknown }).detail).toBe(TRUST_WORDS('2.1.321'));
      expect(ownRowOf(coord, '2.1.321')).toMatchObject({ faults: BUILD_CAPTURE_FAIL_CEILING - 1, lastAttemptAt: 2000 });
    });

    it('neither failed nor given up is a conflict, and nothing moves (below the ceiling, another recipe version, another digest, no version bound)', async () => {
      const { app, coord } = await setup();
      fault(coord, '2.1.302', BUILD_CAPTURE_FAIL_CEILING - 1);
      fault(coord, '2.1.301', BUILD_CAPTURE_FAIL_CEILING, 'fedcba9876543210');
      coord.markOwnListsAttempt('2.1.300', 'f'.repeat(64), OWN_LISTS_LANE_ROLE, 1000, 'sent', RECIPE, 'fault');
      coord.markOwnListsAttempt('2.1.300', 'f'.repeat(64), OWN_LISTS_LANE_ROLE, 2000, 'sent', RECIPE, 'fault');
      coord.markOwnListsAttempt('2.1.300', 'f'.repeat(64), OWN_LISTS_LANE_ROLE, 3000, 'sent', RECIPE, 'fault');
      const before = JSON.stringify(coord.claudeBuildOwnListRows());
      for (const build of ['2.1.302', '2.1.301', '2.1.300']) {
        const r = await capture(app, { build });
        expect(r.statusCode, build).toBe(409);
        expect(r.json(), build).toMatchObject({ error: 'conflict', detail: `build ${build} has not failed its capture and its own-lists capture is not given up` });
      }
      expect(JSON.stringify(coord.claudeBuildOwnListRows())).toBe(before);
      const bare = await setup(true, null);
      fault(bare.coord, '2.1.302', BUILD_CAPTURE_FAIL_CEILING);
      expect((await capture(bare.app, { build: '2.1.302' })).statusCode).toBe(409);
      expect(ownRowOf(bare.coord, '2.1.302')?.faults).toBe(BUILD_CAPTURE_FAIL_CEILING);
    });

    it('a build with no trust row is 404 only when it has no own-lists row either', async () => {
      const { app, coord } = await setup();
      expect((await capture(app, { build: '2.1.399' })).statusCode).toBe(404);
      fault(coord, '2.1.399', BUILD_CAPTURE_FAIL_CEILING);
      const r = await capture(app, { build: '2.1.399' });
      expect(r.statusCode).toBe(200);
      expect(ownRowOf(coord, '2.1.399')).toMatchObject({ faults: 0, lastAttemptAt: null });
      fault(coord, '2.1.398', 1);
      expect((await capture(app, { build: '2.1.398' })).statusCode).toBe(409);
    });

    it('a store that throws on the reset write is unavailable, never a 500, and the detail says the trust capture had landed', async () => {
      const { app, coord, notifyLog } = await setup();
      failTrust(coord, '2.1.321');
      fault(coord, '2.1.321', BUILD_CAPTURE_FAIL_CEILING);
      coord.resetOwnListsFaults = () => { throw new Error('disk full'); };
      const r = await capture(app, { build: '2.1.321' });
      expect(r.statusCode).toBe(503);
      expect(r.json()).toMatchObject({ error: 'unavailable', detail: 'the build record could not be written (disk full); the capture was queued again, the own-lists capture was not' });
      expect(ownRowOf(coord, '2.1.321')?.faults).toBe(BUILD_CAPTURE_FAIL_CEILING);
      expect(noticeBodies(notifyLog)).toEqual([]);
    });

    it('a store that throws on the requeue write is unavailable with nothing moved', async () => {
      const { app, coord } = await setup();
      failTrust(coord, '2.1.321');
      fault(coord, '2.1.321', BUILD_CAPTURE_FAIL_CEILING);
      coord.requeueClaudeBuild = () => { throw new Error('locked'); };
      const r = await capture(app, { build: '2.1.321' });
      expect(r.statusCode).toBe(503);
      expect(r.json()).toMatchObject({ error: 'unavailable', detail: 'the build record could not be written (locked)' });
      expect(ownRowOf(coord, '2.1.321')?.faults).toBe(BUILD_CAPTURE_FAIL_CEILING);
    });

    it('a record that cannot be read refuses before anything moves', async () => {
      const { app, coord } = await setup();
      failTrust(coord, '2.1.321');
      coord.db.exec('DROP TABLE claude_build_own_lists');
      const r = await capture(app, { build: '2.1.321' });
      expect(r.statusCode).toBe(503);
      expect(coord.claudeBuilds().find((b) => b.build === '2.1.321')?.capture).toBe('fail');
    });
  });

  it('refuses any body but {build: <a Claude Code build>}', async () => {
    const { app } = await setup();
    for (const bad of [{}, { build: 'latest' }, { build: '2.1.321', force: true }, { build: 2 }, null]) {
      expect((await capture(app, bad)).statusCode, JSON.stringify(bad)).toBe(400);
    }
  });

  it('neither door is exempt from the sign-in gate', () => {
    for (const k of ['GET /api/testbox/builds', 'POST /api/testbox/builds/capture']) expect(EXEMPT.has(k)).toBe(false);
  });
});
