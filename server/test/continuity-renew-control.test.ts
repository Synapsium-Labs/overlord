// Renew now for the Overlord (spec `docs/superpowers/specs/2026-12-21-overlord-renew-control-design.md`, plan
// `docs/superpowers/plans/2026-12-21-overlord-renew-control.md`, Delivery step 2): the passing controls on the server side.
// The console's offer changes in the implementation PR; the door it presses does not. These cases pin what the door
// already does, so the console can follow it: it records a press for a session whose live generation is the `overlord`
// role's, it refuses `renew-pending` while that request waits, and it refuses `renew-not-long-lived` for a session with no
// live generation of a long-lived role. A real coord.db and fixture HOMEs; nothing reaches the fleet, and nothing renews.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { buildServer } from '../src/server.js';
import { RENEW_REQUESTS_CURSOR } from '../src/continuity/continuityStore.js';
import { renewDoorVerdict } from '../src/continuity/renewNow.js';
import type { FleetRole } from '../../shared/fleetRoles.js';
import { testDeps } from './helpers.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { FAKE_T0 } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

/** The Overlord's designated body: the lane mints its generations under the `overlord` identity, on this session. */
const BODY = 'overlord-a1b2c3d4';
const COORD = 'lane-a-project-a';
const PLAIN = 'lane-b-project-a';
const U1 = '11111111-1111-4111-8111-111111111111';
const INC = '0b1c2d3e-4f50-4617-8899-aabbccddeeff';

let app: FastifyInstance | undefined;
afterEach(async () => {
  if (app) await app.close();
  app = undefined;
  removeTmpFixtures();
});

let starts = 0;
/** One live generation of `role` on `sessionId`, under `identity`, minted from a recorded start (in shadow: nothing walks). */
function mint(coord: CoordStore, sessionId: string, role: FleetRole, identity = sessionId): void {
  starts += 1;
  const s = coord.insertStart({ sessionId, reportId: `r-${starts}`, uuid: U1, source: 'startup', model: 'claude-opus-5-5',
    rowIncarnation: INC, reportedAt: FAKE_T0, receivedAt: FAKE_T0 });
  if (!s.ok) throw new Error('start not recorded');
  const w = coord.mintGeneration({ identity, sessionId, role, term: 1, rowIncarnation: INC, startId: s.id,
    startReportedAt: FAKE_T0, resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'woken', mono: 1_000,
    proc: 'p1', now: FAKE_T0 }, null, false);
  if (!w.ok) throw new Error(`mint: ${w.kind}`);
}

async function server(): Promise<{ app: FastifyInstance; coord: CoordStore }> {
  const home = mkTmp('ccrc-renew-control-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  seedRow(home, BODY, { uuid: U1, project: 'project-a', generation: INC });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home, recorder().run);
  const a = await buildServer({ ...base, cfg: { ...base.cfg, authEnabled: false }, mailToken: ID_GATE_TOKEN, coord });
  await a.ready();
  app = a;
  return { app: a, coord };
}
const renew = (a: FastifyInstance, id: string) => a.inject({ method: 'POST', url: `/api/sessions/${id}/renew`, payload: {} });
const refused = (res: { statusCode: number; json: () => unknown }): [number, string] => [res.statusCode, (res.json() as { error: string }).error];
const requests = (coord: CoordStore): unknown[] => coord.db.prepare('SELECT id, sessionId FROM continuity_renew_requests ORDER BY id').all();

describe('the renew door for the Overlord (passing controls, Delivery step 2)', () => {
  it('records a press for a session whose live generation is the overlord role\'s', async () => {
    const { app: a, coord } = await server();
    mint(coord, BODY, 'overlord', 'overlord');
    const res = await renew(a, BODY);
    expect([res.statusCode, res.json()]).toEqual([200, { ok: true, id: 1, shadow: true }]);
    expect(requests(coord)).toEqual([{ id: 1, sessionId: BODY }]);
  });

  it('refuses renew-pending while the Overlord\'s request waits, and records nothing more until the lane reads it', async () => {
    const { app: a, coord } = await server();
    mint(coord, BODY, 'overlord', 'overlord');
    expect((await renew(a, BODY)).statusCode).toBe(200);
    expect(refused(await renew(a, BODY))).toEqual([409, 'renew-pending']);
    expect(refused(await renew(a, BODY))).toEqual([409, 'renew-pending']);
    expect(requests(coord)).toHaveLength(1);
    expect(coord.advanceCursor({ lane: RENEW_REQUESTS_CURSOR, from: 0, to: 1 })).toEqual({ changed: true });
    expect((await renew(a, BODY)).statusCode).toBe(200);
  });

  it('refuses renew-not-long-lived for a session with no live generation, and for a role that is not long-lived', async () => {
    const { app: a, coord } = await server();
    expect(refused(await renew(a, BODY))).toEqual([409, 'renew-not-long-lived']);
    mint(coord, PLAIN, 'plain');
    expect(refused(await renew(a, PLAIN))).toEqual([409, 'renew-not-long-lived']);
    expect(requests(coord)).toEqual([]);
  });

  it('a coordinator\'s press is recorded as before', async () => {
    const { app: a, coord } = await server();
    mint(coord, COORD, 'coordinator');
    expect((await renew(a, COORD)).statusCode).toBe(200);
    expect(refused(await renew(a, COORD))).toEqual([409, 'renew-pending']);
  });

  it('the decider: the overlord role is long-lived, and an unreadable generation or request is unmeasured, never ok', () => {
    expect(renewDoorVerdict({ live: { role: 'overlord' }, pending: false })).toBe('ok');
    expect(renewDoorVerdict({ live: { role: 'overlord' }, pending: true })).toBe('renew-pending');
    expect(renewDoorVerdict({ live: 'unmeasured', pending: false })).toBe('unmeasured');
    expect(renewDoorVerdict({ live: { role: 'overlord' }, pending: 'unmeasured' })).toBe('unmeasured');
  });
});
