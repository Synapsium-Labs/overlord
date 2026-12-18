// Overlord wave 392, Part B (`overlord-failed-start-leftovers`): every start that never went live left a stopped session titled
// `Overlord` in the console's list, each reading role `coordinator`, so the search listed the same row many times. After: the
// Overlord's role reads `overlord` through the role column (`shared/fleetRoles.ts`, read by `server/src/roleOf.ts#sessionRoleOf`),
// and the console's list (the `/ws/fleet` frame and `GET /api/fleet`) shows an Overlord body only while the designation binds it
// or waits on it (`server/src/roleOf.ts#fleetListed`), so a failed start leaves no row and the body appears once. A coordinator's
// row is the same row it was. Red first: before this change every case below that names `overlord` failed.
// Overlord wave 397 (review 6204 F1): a body the designation still owes a stop keeps its row until the stop is done, since a
// stop that failed may leave it running; the two cases that say so were red on `main`. Review 6204 F5: the cases at the foot
// pin that every arm of `GET /api/fleet` answers the console's list, not only the live assembly.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChildMark, FleetSession } from '../../shared/api.js';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { OVERLORD_PROJECT, OVERLORD_TITLE } from '../../shared/overlord-designation.js';
import { Bus } from '../src/bus.js';
import { loadConfig } from '../src/config.js';
import { Tmux } from '../src/exec.js';
import { assembleFleet } from '../src/fleet.js';
import { saveSnapshot, type FleetState } from '../src/fleetstate.js';
import { liveStateReaderOver } from '../src/livestate.js';
import { localIO, type FleetIO } from '../src/io.js';
import { FleetWatcher } from '../src/watch.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { rollTargetVerdict } from '../src/coord/rollTarget.js';
import { fleetListed, sessionRoleOf, type DesignationFact } from '../src/roleOf.js';
import { buildServer } from '../src/server.js';
import { seedRoster, testDeps, withFakeClock } from './helpers.js';
import { quietAtTestEnd } from './laneQuiet.js';
import { mkTmp } from './tmpHelpers.js';

const NOW_S = 1784600000;
const BOUND = 'overlord-b0b0b0b0';
const PENDING = 'overlord-c1c1c1c1';
const FAILED = ['overlord-f0f0f0f0', 'overlord-f1f1f1f1'];
const PAST = 'overlord-a0a0a0a0';
const COORD = 'claude-demo';
const NONE: ChildMark = { kind: 'none' };

/** One registry row; an Overlord body is a workspace of the Overlord's project with its title, as its create makes it. */
function seedRow(home: string, id: string, o: { project: string; workspace?: string; title?: string }): void {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = { wrapper: 'claude', project: o.project, workdir: `/data/projects/${id}`, uuid: '1'.repeat(36), started: '1' };
  if (o.workspace !== undefined) fields['workspace'] = o.workspace;
  if (o.title !== undefined) { fields['title'] = o.title; fields['named'] = ''; }
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
}
const body = (home: string, id: string): void =>
  seedRow(home, id, { project: OVERLORD_PROJECT, workspace: id.slice(OVERLORD_PROJECT.length + 1), title: OVERLORD_TITLE });

/** A home with a coordinator, the bound body, a body that went live before it, and two starts that never went live. */
function fleetHome(): string {
  const h = mkTmp('ccrc-ovl-rows-');
  seedRoster(h);
  seedRow(h, COORD, { project: 'demo' });
  for (const id of [BOUND, PAST, ...FAILED]) body(h, id);
  return h;
}

const mkCoord = (home: string): CoordStore => new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
/** The one row: `bound` binds a body, `pending` waits on one, `pastIds` names the bodies that went live before, and
 *  `stopsOwed` the bodies whose stop is still owed. */
function designation(coord: CoordStore, o: { bound?: string; pending?: string; pastIds?: readonly string[]; lastFailed?: string;
  stopsOwed?: readonly string[] }): void {
  const bound = o.bound ?? null;
  const p = o.pending !== undefined;
  coord.db.prepare(`INSERT INTO overlord_designation (id, sessionId, generation, pendingId, pendingKind, pendingSince, pendingDeadlineAt,
    pendingActor, pendingActorKind, pendingActorIssuer, pendingActorStrength, term, designatedTerm, model, accountPools, pastIds, actor,
    attemptId, attemptOutcome, attemptAt, stopsOwed, updatedAt)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'opus', '{"pools":[],"untagged":true}', ?, 'actor', ?, ?, ?, ?, 1)`).run(
    bound, bound === null ? null : 'generation-a',
    o.pending ?? null, p ? (bound === null ? 'designate' : 'rebind') : null,
    p ? 1 : null, p ? 2 : null, p ? 'actor' : null, p ? 'operator' : null, p ? 'account-gate' : null, p ? 'operator' : null,
    JSON.stringify(o.pastIds ?? []), o.lastFailed ?? null, o.lastFailed === undefined ? null : 'deadline-passed', o.lastFailed === undefined ? null : 1,
    JSON.stringify(o.stopsOwed ?? []));
}

const dead = new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' }));
const assemble = (h: string, coord?: CoordStore): Promise<FleetSession[]> =>
  assembleFleet(localIO, loadConfig({ CCRC_HOME: h }), dead, liveStateReaderOver(localIO), NOW_S, { coord });
const rowOf = (fleet: readonly FleetSession[], id: string): FleetSession => fleet.find((s) => s.id === id)!;
const ids = (fleet: readonly { id: string }[]): string[] => fleet.map((s) => s.id).sort();

describe('the role column: the Overlord reads overlord, never coordinator', () => {
  it('the overlord row of FLEET_ROLES says overlord; every other row keeps its word', () => {
    expect(FLEET_ROLES.overlord.sessionRole).toBe('overlord');
    expect(FLEET_ROLES.coordinator.sessionRole).toBe('coordinator');
    expect(FLEET_ROLES.plain.sessionRole).toBe('coordinator');
    expect(FLEET_ROLES.worker.sessionRole).toBe('child');
  });

  it('the roll lane\'s coordinators filter passes the Overlord\'s body as it did when it read coordinator, never a child', () => {
    expect(rollTargetVerdict('coordinators', 'overlord', false, false)).toEqual({ take: true });
    expect(rollTargetVerdict('coordinators', 'coordinator', false, false)).toEqual({ take: true });
    expect(rollTargetVerdict('coordinators', 'child', false, false)).toEqual({ take: false, skip: 'not-coordinator' });
  });

  it('sessionRoleOf reads the designation: the bound and the pending body are the Overlord; the child axis alone is unchanged', () => {
    expect(sessionRoleOf(NONE, 'live')).toBe('overlord');
    expect(sessionRoleOf(NONE, 'pending')).toBe('overlord');
    expect(sessionRoleOf(NONE, 'none')).toBe('coordinator');
    expect(sessionRoleOf(NONE)).toBe('coordinator');
    expect(sessionRoleOf({ kind: 'child', runId: 7 })).toBe('child');
    expect(sessionRoleOf({ kind: 'unreadable' })).toBe('child');
  });
});

describe('assembleFleet: the bound and pending bodies read overlord; a coordinator row is unchanged', () => {
  it('the bound body reads overlord; the coordinator, the failed starts and the past body read what they read before', async () => {
    const h = fleetHome();
    const coord = mkCoord(h);
    designation(coord, { bound: BOUND, pastIds: [PAST], lastFailed: FAILED[1] });
    const fleet = await assemble(h, coord);
    expect(rowOf(fleet, BOUND).role).toBe('overlord');
    expect(rowOf(fleet, COORD).role).toBe('coordinator');
    for (const id of [PAST, ...FAILED]) expect(rowOf(fleet, id).role, id).toBe('coordinator');
  });

  it('a pending body reads overlord while it waits', async () => {
    const h = fleetHome();
    body(h, PENDING);
    const coord = mkCoord(h);
    designation(coord, { pending: PENDING, lastFailed: FAILED[0] });
    expect(rowOf(await assemble(h, coord), PENDING).role).toBe('overlord');
  });

  it('a coordinator row is the same row with a designation as without one', async () => {
    const h = fleetHome();
    const without = rowOf(await assemble(h, mkCoord(h)), COORD);
    expect(without.role).toBe('coordinator');
    const h2 = fleetHome();
    const coord = mkCoord(h2);
    designation(coord, { bound: BOUND, pastIds: [PAST] });
    expect(rowOf(await assemble(h2, coord), COORD)).toEqual(without);
  });

  it('a designation the assembly cannot read leaves every role on the child axis, as before', async () => {
    const h = fleetHome();
    const coord = mkCoord(h);
    designation(coord, { bound: BOUND });
    const broken = new Proxy(coord, {
      get(t, p) {
        if (p === 'designationRead') return () => ({ kind: 'unmeasured', why: 'test' });
        const v = Reflect.get(t, p, t) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
    });
    expect(rowOf(await assemble(h, broken), BOUND).role).toBe('coordinator');
  });
});

/** A row as the decider reads it. */
const row = (id: string, o: { project?: string; workspace?: string | null; title?: string | null } = {}) => ({
  id, project: o.project ?? OVERLORD_PROJECT, workspace: o.workspace === undefined ? id.slice(OVERLORD_PROJECT.length + 1) : o.workspace,
  title: o.title === undefined ? OVERLORD_TITLE : o.title,
});
const fact = (live: string | null, pending: string | null, stopsOwed: readonly string[] = []): DesignationFact =>
  ({ kind: 'row', live, pending, pendingKind: pending === null ? null : (live === null ? 'designate' : 'rebind'), term: 1, stopsOwed });

describe('fleetListed: the rows the console lists', () => {
  const rows = [row(BOUND), row(PENDING), row(PAST), ...FAILED.map((id) => row(id)), row(COORD, { project: 'demo', workspace: null, title: null })];

  // The three facts here owe no stop (`fact()` defaults to none); once a stop is owed the body keeps its row (the case below).
  it('with no stop owed, an Overlord body is listed only while the designation binds it or waits on it', () => {
    expect(ids(fleetListed(rows, fact(BOUND, null)))).toEqual([BOUND, COORD].sort());
    expect(ids(fleetListed(rows, fact(null, PENDING)))).toEqual([PENDING, COORD].sort());
    expect(ids(fleetListed(rows, fact(BOUND, PENDING)))).toEqual([BOUND, PENDING, COORD].sort());
  });

  it('after every start failed, no body is listed: the rows that never went live leave none', () => {
    expect(ids(fleetListed(rows, fact(null, null)))).toEqual([COORD]);
  });

  it('every other row is listed: another project, another title, a main checkout of the Overlord project', () => {
    const others = [row('overlord-d0d0d0d0', { title: 'Something else' }), row('overlord-e0e0e0e0', { title: null }),
      row(OVERLORD_PROJECT, { workspace: null }), row('demo-f0f0f0f0', { project: 'demo' })];
    expect(ids(fleetListed(others, fact(BOUND, null)))).toEqual(ids(others));
  });

  // Overlord wave 397 (review 6204 F1, the coordinator's call 6323): a body whose stop is still owed may still be running, so
  // it keeps its row until the stop is done; the list hides only a body the designation neither binds, nor waits on, nor owes
  // a stop. Red on `main`, where the decider read the body's place alone.
  it('a body whose stop is still owed keeps its row, beside the bound body or with no binding at all', () => {
    expect(ids(fleetListed(rows, fact(BOUND, null, [FAILED[0]!])))).toEqual([BOUND, FAILED[0]!, COORD].sort());
    expect(ids(fleetListed(rows, fact(null, null, [PAST, FAILED[1]!])))).toEqual([PAST, FAILED[1]!, COORD].sort());
    expect(ids(fleetListed(rows, fact(BOUND, PENDING, [FAILED[0]!])))).toEqual([BOUND, PENDING, FAILED[0]!, COORD].sort());
  });

  it('an owed id that is no body here hides nothing and lists nothing new', () => {
    expect(ids(fleetListed(rows, fact(BOUND, null, ['overlord-9f9f9f9f'])))).toEqual([BOUND, COORD].sort());
    expect(ids(fleetListed(rows, fact(BOUND, null, [COORD])))).toEqual([BOUND, COORD].sort());
  });

  it('a designation not read, or no row at all, hides nothing', () => {
    expect(ids(fleetListed(rows, 'unmeasured'))).toEqual(ids(rows));
    expect(ids(fleetListed(rows, { kind: 'none' }))).toEqual(ids(rows));
  });

  it('keeps the order and the objects it was given', () => {
    const out = fleetListed(rows, fact(BOUND, PENDING));
    expect(out).toEqual([rows[0], rows[1], rows[5]]);
    expect(out[0]).toBe(rows[0]);
  });
});

describe('the console\'s list: GET /api/fleet and /ws/fleet list the Overlord once', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { await app?.close(); app = undefined; });

  const served = async (): Promise<{ h: string; bus: Bus; app: FastifyInstance }> => {
    const h = fleetHome();
    const coord = mkCoord(h);
    designation(coord, { bound: BOUND, pastIds: [PAST], lastFailed: FAILED[1] });
    const bus = new Bus();
    app = await buildServer({ ...testDeps(h), coord }, bus);
    return { h, bus, app };
  };

  it('GET /api/fleet lists the coordinator and the bound body, and no body the designation does not hold', async () => {
    const s = await served();
    const res = await s.app.inject({ method: 'GET', url: '/api/fleet' });
    expect(res.statusCode).toBe(200);
    const sessions = (res.json() as { sessions: FleetSession[] }).sessions;
    expect(ids(sessions)).toEqual([BOUND, COORD].sort());
    expect(rowOf(sessions, BOUND).role).toBe('overlord');
  });

  // Overlord wave 397 (review 6204 F1): a body the designation does not hold, whose stop is still owed, is listed by both the
  // HTTP answer and the frame until the stop is done, whatever its status: the list reads no liveness. Red on `main`. The two
  // arms read different statuses here, which is the point: the HTTP answer is assembled over `testDeps`' default runner, where
  // every exec fails and every row reads dead; the frame is the broadcast of `whole`, assembled over a live Tmux stub, where
  // the owed body reads running.
  it('a body with its stop owed is listed by GET /api/fleet (read dead) and /ws/fleet (read running); the bodies owed nothing are not', async () => {
    const h = fleetHome();
    const coord = mkCoord(h);
    designation(coord, { bound: BOUND, pastIds: [PAST], lastFailed: FAILED[0], stopsOwed: [FAILED[0]!] });
    const live = new Tmux(async (_cmd, args) => {
      if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: '4242\n', stderr: '' };
      return { ran: true, code: 0, stdout: '', stderr: '' };
    });
    const whole = await assembleFleet(localIO, loadConfig({ CCRC_HOME: h }), live, liveStateReaderOver(localIO), NOW_S, { coord });
    expect(rowOf(whole, FAILED[0]!).status).not.toBe('dead');
    const bus = new Bus();
    app = await buildServer({ ...testDeps(h), coord }, bus);
    const res = await app.inject({ method: 'GET', url: '/api/fleet' });
    expect(res.statusCode).toBe(200);
    const answered = (res.json() as { sessions: FleetSession[] }).sessions;
    expect(ids(answered)).toEqual([BOUND, FAILED[0]!, COORD].sort());
    expect(rowOf(answered, FAILED[0]!).status).toBe('dead');
    await app.listen({ host: '127.0.0.1', port: 0 });
    const addr = app.server.address();
    const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/fleet`);
    const frame = new Promise<FleetSession[]>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timed out waiting for a fleet frame')), 5000);
      ws.on('message', (d) => {
        const m = JSON.parse(String(d)) as { type?: string; sessions?: FleetSession[] };
        // The socket's cold frame is assembled over the default (dead) runner; the frame this case reads is the broadcast of `whole`.
        if (m.type === 'fleet' && m.sessions !== undefined && m.sessions.some((x) => x.id === FAILED[0] && x.status !== 'dead')) { clearTimeout(t); resolve(m.sessions); }
      });
      ws.on('error', reject);
    });
    const pushed = (async () => { await new Promise<void>((r) => ws.on('open', () => r())); bus.emit('fleet', whole); })();
    await pushed;
    const framed = await frame;
    expect(ids(framed)).toEqual([BOUND, FAILED[0]!, COORD].sort());
    expect(rowOf(framed, FAILED[0]!).status).not.toBe('dead');
    ws.close();
  });

  it('/ws/fleet: the cold frame and a broadcast list the coordinator and the bound body only', async () => {
    const s = await served();
    await s.app.listen({ host: '127.0.0.1', port: 0 });
    const addr = s.app.server.address();
    const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/fleet`);
    const fleets: FleetSession[][] = [];
    const waiters: Array<() => void> = [];
    ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as { type?: string; sessions?: FleetSession[] };
      if (m.type !== 'fleet' || m.sessions === undefined) return;
      fleets.push(m.sessions);
      waiters.shift()?.();
    });
    const nextFleet = (): Promise<void> => new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timed out waiting for a fleet frame')), 5000);
      waiters.push(() => { clearTimeout(t); resolve(); });
    });
    const cold = nextFleet();
    await new Promise<void>((resolve, reject) => { ws.on('open', () => resolve()); ws.on('error', reject); });
    await cold;
    expect(ids(fleets[0]!)).toEqual([BOUND, COORD].sort());
    const all = await assemble(s.h, mkCoord(s.h));
    expect(ids(all)).toEqual([BOUND, COORD, PAST, ...FAILED].sort());
    const pushed = nextFleet();
    s.bus.emit('fleet', all);
    await pushed;
    expect(ids(fleets[1]!)).toEqual([BOUND, COORD].sort());
    ws.close();
  });
});

// Overlord wave 397 (review 6204 F5): `server/src/server.ts#listedFleetAnswer` says every arm of `GET /api/fleet` answers the
// console's list, because the filter is the route's own `preSerialization` hook. The case above reaches the live assembly;
// these reach the three other arms, each fed rows that hold every body (the whole assembly, as a snapshot or a listing
// carries it), and each must answer the coordinator and the bound body only. A route that dropped the hook and filtered
// its last `return` alone would list every body here (the note's mutant table).
describe('every arm of GET /api/fleet answers the console\'s list', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { await app?.close(); app = undefined; });

  /** A home whose designation binds BOUND, and the whole assembly over it: every body, each failed start included. */
  const bound = async (): Promise<{ h: string; coord: CoordStore; all: FleetSession[] }> => {
    const h = fleetHome();
    const coord = mkCoord(h);
    designation(coord, { bound: BOUND, pastIds: [PAST], lastFailed: FAILED[1] });
    const all = await assemble(h, coord);
    expect(ids(all), 'the rows fed to the arm hold every body').toEqual([BOUND, COORD, PAST, ...FAILED].sort());
    return { h, coord, all };
  };

  it('the link-down arm: the snapshot is listed as the console lists it, still marked stale with its downSince', async () => {
    const { h, coord, all } = await bound();
    const stateCachePath = path.join(mkTmp('ccrc-ovl-cache-'), 'state-cache.json');
    await saveSnapshot(all, stateCachePath);
    const fleetState: FleetState = { connected: false, downSince: 1700000000000, ccdVerbs: null, rosterFp: null, build: null };
    app = await buildServer({ ...testDeps(h), cfg: loadConfig({ CCRC_HOME: h, CCRC_FLEET: 'remote' }), coord, fleetState, stateCachePath }, new Bus());
    const res = await app.inject({ method: 'GET', url: '/api/fleet' });
    expect(res.statusCode).toBe(200);
    const answer = res.json() as { sessions: FleetSession[]; stale?: boolean; downSince?: number };
    expect(answer.stale, 'this is the link-down arm').toBe(true);
    expect(answer.downSince).toBe(1700000000000);
    expect(ids(answer.sessions)).toEqual([BOUND, COORD].sort());
  });

  it('the served arm: a fresh watcher listing is listed as the console lists it, still carrying its ageMs', async () => {
    const { h, coord, all } = await bound();
    const deps = withFakeClock({ ...testDeps(h), coord });
    const bus = new Bus();
    const watcher = quietAtTestEnd(new FleetWatcher(deps, bus, 2000));   // D-8140: nothing its tick fires outlives the test
    await watcher.tick();
    const listing = watcher.currentFleetListing();
    expect(listing, 'the tick left a listing to serve').not.toBeNull();
    vi.spyOn(watcher, 'currentFleetListing').mockReturnValue({ ...listing!, sessions: all });
    app = await buildServer(deps, bus, watcher);
    const res = await app.inject({ method: 'GET', url: '/api/fleet' });
    expect(res.statusCode).toBe(200);
    const answer = res.json() as { sessions: FleetSession[]; ageMs?: number };
    expect(typeof answer.ageMs, 'this is the served arm').toBe('number');
    expect(ids(answer.sessions)).toEqual([BOUND, COORD].sort());
  });

  it('the unlistable-registry arm: what the process last knew is listed as the console lists it, still marked stale', async () => {
    const { h, coord, all } = await bound();
    const stateCachePath = path.join(mkTmp('ccrc-ovl-cache-'), 'state-cache.json');
    await saveSnapshot(all, stateCachePath);
    const deps = testDeps(h);
    const io: FleetIO = { ...deps.io, readdir: (p, ...rest) => (p === deps.cfg.registryDir ? Promise.resolve(null) : deps.io.readdir(p, ...rest)) };
    app = await buildServer({ ...deps, io, coord, stateCachePath }, new Bus());
    const res = await app.inject({ method: 'GET', url: '/api/fleet' });
    expect(res.statusCode).toBe(200);
    const answer = res.json() as { sessions: FleetSession[]; stale?: boolean; downSince?: number; pools?: unknown };
    expect(answer.stale, 'this is the unlistable arm').toBe(true);
    expect('downSince' in answer || 'pools' in answer, 'the unlistable arm carries neither').toBe(false);
    expect(ids(answer.sessions)).toEqual([BOUND, COORD].sort());
  });
});
