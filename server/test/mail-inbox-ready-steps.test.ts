// The inbox's additive `readySteps` (coordinator unattended work, plan 2026-12-12 Task R1-1; spec 2026-12-12 §11.2, Table 17's
// inbox row; §3's standing ready, `standsReady`; Table 5a's two sides). `GET /api/mail/inbox` answers a coordinator how many steps
// of its bound programmes stand ready: the lane's stored record as of its last pass (`stepWordsAt`), counted by
// `openUnsuspendedCountOf`, so a step-side word (`moving`, `cap-full`, `block`) leaves the count and a coordinator-side word
// (`busy`, `dialog`, `queued-mail`, `coordinator-unmeasured`, `limit`, `renewing`) never does: it defers a rung and is stored
// nowhere.
//
// EVERY CASE IS PASS-DRIVEN. `helpers/unattendedGateFixture.ts`'s `World` is a real `coord.db` in a fixture HOME, the programme made
// active with its coordinator bound, the plan put through the real plan store, and the lane's own pass (`FleetWatcher.sweepStalls`)
// run minute by minute. The count is then asked of the REAL route (`buildServer`, the box token, the attribution pair), over the
// same store the pass wrote. Each coordinator-side case also proves its premise from what the lane did: the coordinator's
// word deferred round 1 (no line at +30, where an idle coordinator is nudged), yet the episode stands open and counts.
// Neutral names only (this repository is public).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { inboxReadyStepsOf } from '../src/coord/routes.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { testDeps } from './helpers.js';
import { fakeTime } from './fakeTime.js';
import {
  COORD, COORD_UUID, PROG, T0, WORKER, WORKER_UUID, World, min, type PlanSpec,
} from './helpers/unattendedGateFixture.js';

const TOKEN = 'f'.repeat(64);
/** Three ready steps behind `ta`, which A's run holds: tb, tc and td stand ready from the first pass. */
const FOUR: PlanSpec = { tickets: ['ta', 'tb', 'tc', 'td'], phases: [{ key: 'p1', refs: ['ta', 'tb', 'tc', 'td'] }] };
/** The first line of the lane's round 1 for the standard programme falls at +30 (case F), so a pass run to +36 passes it. */
const PAST_R1 = 36;

const apps: FastifyInstance[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The real server over the World's own home and store. Its clock is the fixture's, so the route's `now` is the pass's time. */
const serve = async (world: World, nowMs: number): Promise<FastifyInstance> => {
  const app = await buildServer({ ...testDeps(world.home), mailToken: TOKEN, coord: world.coord, time: fakeTime({ wallMs: nowMs }).ports });
  apps.push(app);
  return app;
};
interface Answer { statusCode: number; body: Record<string, unknown> }
const inbox = async (app: FastifyInstance, id: string, uuid: string): Promise<Answer> => {
  const res = await app.inject({ method: 'GET', url: `/api/mail/inbox?fromId=${id}&fromUuid=${uuid}`, headers: { [MAIL_TOKEN_HEADER]: TOKEN } });
  return { statusCode: res.statusCode, body: res.json() as Record<string, unknown> };
};
/** The coordinator's inbox after the passes, read through the route at the last pass's time. */
const coordinatorInbox = async (world: World, lastPass: number): Promise<Answer> => inbox(await serve(world, min(lastPass) + 5_000), COORD, COORD_UUID);

/** B, C and D's open episodes (their step-side words), oldest first, as the lane recorded them. */
const openWords = (world: World, tickets: readonly string[]): (string | null)[] =>
  tickets.map((t) => { const e = world.episodes({ ticket: t }); return e.length === 1 && e[0]!.endedBy === null ? e[0]!.stepWord : 'no-open-episode'; });
/** The coordinator's account reads at its limit: the fleet row each pass is handed carries `limits` (the hold's source). */
const limitCoordinator = (world: World): void => {
  const orig = world.w.sweepStalls.bind(world.w);
  vi.spyOn(world.w, 'sweepStalls').mockImplementation((rows, names, tick) => orig(
    rows.map((r) => (r.id === COORD ? { ...r, limits: { five: 100, seven: 40 } } : r)), names, tick));
};

describe('the inbox counts a coordinator\'s standing ready steps (R1)', () => {
  it('control: an idle coordinator is nudged at +30, and the three ready steps are counted', async () => {
    const world = await World.standard({ plan: FOUR });
    await world.run(PAST_R1);
    expect(world.lineAt(1, 'tb')).toEqual([{ startedOff: 0, atOff: 30 }]);          // the premise the next cases defer
    const a = await coordinatorInbox(world, PAST_R1);
    expect(a.statusCode).toBe(200);
    expect(a.body.readySteps).toBe(3);
    expect(a.body.readySteps).toBe(inboxReadyStepsOf(world.coord, COORD, min(PAST_R1) + 5_000));   // the handler answers the helper's value
  });

  // Cases 1 to 3: a coordinator-side word stored nowhere never takes a step out of the count.
  it('1: a step whose coordinator reads `busy` is counted', async () => {
    const world = await World.standard({ plan: FOUR });
    world.setBusy(COORD, min(0) - 30_000);
    await world.run(PAST_R1);
    expect(world.lineAt(1, 'tb')).toEqual([]);                                       // `busy` deferred the round
    expect(openWords(world, ['tb', 'tc', 'td'])).toEqual([null, null, null]);
    const a = await coordinatorInbox(world, PAST_R1);
    expect(a.body.readySteps).toBe(3);
  });

  it('2: a step whose coordinator reads `coordinator-unmeasured` is counted', async () => {
    const world = await World.standard({ plan: FOUR });
    world.setLiveWordOnly(COORD, 'idle', null);                                      // a live word with no stamp: the coordinator's word is unmeasured
    await world.run(PAST_R1);
    expect(world.lineAt(1, 'tb')).toEqual([]);                                       // `coordinator-unmeasured` deferred the round
    expect(openWords(world, ['tb', 'tc', 'td'])).toEqual([null, null, null]);
    const a = await coordinatorInbox(world, PAST_R1);
    expect(a.body.readySteps).toBe(3);
  });

  it('3: a step whose coordinator reads `limit` (an account-limit hold) is counted', async () => {
    const world = await World.standard({ plan: FOUR });
    limitCoordinator(world);
    await world.run(PAST_R1);
    expect(world.lineAt(1, 'tb')).toEqual([]);                                       // `limit` deferred the round
    expect(openWords(world, ['tb', 'tc', 'td'])).toEqual([null, null, null]);
    const a = await coordinatorInbox(world, PAST_R1);
    expect(a.body.readySteps).toBe(3);
  });

  it('4: a step whose step word is `cap-full` is excluded, and counted again when the cap has room', async () => {
    const world = await World.standard({ plan: FOUR });
    await world.run(5);
    expect((await coordinatorInbox(world, 5)).body.readySteps).toBe(3);              // room: three standing ready
    world.coord.setCaps({ maxConcurrentWorkers: 1 }, min(5) + 10_000);               // A's run holds the one slot: the cap is full
    await world.run(10, { from: 6 });
    expect(openWords(world, ['tb', 'tc', 'td'])).toEqual(['cap-full', 'cap-full', 'cap-full']);
    const full = await coordinatorInbox(world, 10);
    expect(full.body.readySteps).toBe(0);                                            // present, not absent: the caller coordinates a programme
    expect(Object.keys(full.body)).toContain('readySteps');
    world.coord.setCaps({ maxConcurrentWorkers: 8 }, min(10) + 10_000);
    await world.run(14, { from: 11 });
    expect((await coordinatorInbox(world, 14)).body.readySteps).toBe(3);
  });

  it('5: a bound programme with no open run is counted (the programmes are the bound ones, never the open-run claims)', async () => {
    const world = await World.standard({ run: null });
    await world.run(3);
    expect(world.coord.db.prepare('SELECT COUNT(*) AS n FROM runs').get()).toEqual({ n: 0 });   // the premise: nothing is claimed
    expect(world.coord.openCoordinatorIds()).toEqual([]);
    expect(world.episodes().map((e) => e.ticket).sort()).toEqual(['ta', 'tb']);
    const a = await coordinatorInbox(world, 3);
    expect(a.body.readySteps).toBe(2);
  });

  it('5b: a coordinator counts only its own programmes: another coordinator\'s ready steps are not its own', async () => {
    const world = await World.standard({ plan: FOUR });
    const OTHER_COORD = 'coord-b';
    const OTHER_UUID = 'd'.repeat(36);
    world.addSession({ id: OTHER_COORD, uuid: OTHER_UUID, pid: 4545 });
    world.startProgramme('prog-b', OTHER_COORD, OTHER_UUID, T0 - 5 * 3_600_000);
    world.putPlan('prog-b', { tickets: ['ta'], phases: [{ key: 'p1', refs: ['ta'] }] }, T0 - 5 * 3_600_000 + 60_000);
    world.setIdle(OTHER_COORD, T0 - 3_600_000);
    await world.run(3);
    const app = await serve(world, min(3) + 5_000);
    expect((await inbox(app, COORD, COORD_UUID)).body.readySteps).toBe(3);
    expect((await inbox(app, OTHER_COORD, OTHER_UUID)).body.readySteps).toBe(1);
  });

  it('6: the field is absent for a caller that coordinates no programme, present for a coordinator, and the older fields are unchanged', async () => {
    const world = await World.standard({ plan: FOUR });
    world.addSession({ id: 'plain-a', uuid: 'e'.repeat(36), pid: 4646 });
    await world.run(3);
    const app = await serve(world, min(3) + 5_000);
    const coordinator = await inbox(app, COORD, COORD_UUID);
    const worker = await inbox(app, WORKER, WORKER_UUID);                            // holds a run's slot, coordinates nothing
    const plain = await inbox(app, 'plain-a', 'e'.repeat(36));                       // no programme, no run
    for (const a of [coordinator, worker, plain]) {
      expect(a.statusCode).toBe(200);
      expect(a.body).toMatchObject({ ok: true, deliveries: [], remaining: 0, abandoned: 0 });   // the old fields' meaning, unchanged
    }
    expect(Object.keys(coordinator.body).sort()).toEqual(['abandoned', 'deliveries', 'ok', 'readySteps', 'remaining']);
    expect(coordinator.body.readySteps).toBe(3);
    expect(Object.keys(worker.body).sort()).toEqual(['abandoned', 'deliveries', 'ok', 'remaining']);   // no key at all, so an older client reads what it always read
    expect('readySteps' in plain.body).toBe(false);
  });

  it('7: a read that throws answers `unmeasured`, never 0 (at the route, and in the helper over a stub store)', async () => {
    const world = await World.standard({ plan: FOUR });
    await world.run(3);
    const app = await serve(world, min(3) + 5_000);
    expect((await inbox(app, COORD, COORD_UUID)).body.readySteps).toBe(3);
    vi.spyOn(world.coord, 'stepWordsAt').mockImplementation(() => { throw new Error('fixture: the record read fails'); });
    const failed = await inbox(app, COORD, COORD_UUID);
    expect(failed.statusCode).toBe(200);                                             // the inbox itself still answers
    expect(failed.body).toMatchObject({ ok: true, deliveries: [], remaining: 0, abandoned: 0, readySteps: 'unmeasured' });

    const programme = { program: PROG, coordinator: COORD } as never;
    const words = (): never => { throw new Error('fixture: the record read fails'); };
    expect(inboxReadyStepsOf({ activeBoundProgrammesOf: () => [programme], stepWordsAt: words }, COORD, T0)).toBe('unmeasured');
    // The bound programmes unread: whether the caller coordinates anything is unknown, so no role is handed the field (a worker
    // would print a footer that is not its own); the server logs the failed read instead (review round 1, item 6).
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(inboxReadyStepsOf({ activeBoundProgrammesOf: words, stepWordsAt: () => [] }, COORD, T0)).toBeUndefined();
    expect(warn.mock.calls.flat().some((l) => String(l).startsWith('ccrc-server: the inbox could not read the bound programmes'))).toBe(true);
    warn.mockRestore();
    // Over a stub that reads, the same helper counts and stays absent as the route does.
    expect(inboxReadyStepsOf({ activeBoundProgrammesOf: () => [programme], stepWordsAt: () => [] }, COORD, T0)).toBe(0);
    expect(inboxReadyStepsOf({ activeBoundProgrammesOf: () => [], stepWordsAt: words }, COORD, T0)).toBeUndefined();
  });
});
