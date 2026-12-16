// Programme console C7 (plan `docs/superpowers/plans/2026-12-16-programme-console-c7.md`, Task 2): a plan ticket's key in its
// project's Jira or Keryx, recorded by the coordinator through `plan put` and `plan ticket-add`, and the plan read's tracker.
// Neutral names only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { rmSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { planStorePort, type PlanStorePort } from '../src/coord/planStore.js';
import { registerPlanRoutes, type PlanRouteOpts } from '../src/coord/planRoutes.js';
import { createProduct, setSources } from '../src/coord/productsStore.js';
import type { GateDecision } from '../src/auth/gate.js';
import type { PlanView } from '../../shared/plan.js';
import { mkTmp } from './tmpHelpers.js';
import { NOT_DESIGNATED_READS } from './otherLanesFixture.js';

const TOKEN = 'k'.repeat(64);
const NO: GateDecision = { allow: false, verdict: 'no-session', reason: 'refused', device: null };
let dir: string;
let coord: CoordStore;
let plan: PlanStorePort;
let app: FastifyInstance;
let lock: Promise<unknown>;
const serial: PlanRouteOpts['serial'] = (fn) => { const next = lock.then(fn, fn); lock = next.catch(() => undefined); return next; };

beforeEach(async () => {
  dir = mkTmp('ccrc-plan-tracker-key-');
  coord = new CoordStore(openCoordDb(path.join(dir, 'coord.db')));
  plan = planStorePort(coord.db);
  lock = Promise.resolve();
  app = Fastify();
  registerPlanRoutes(app, {
    coord, plan, serial, mailToken: () => TOKEN, attribute: async () => ({ ok: true }), otherLaneReads: NOT_DESIGNATED_READS,
    sessionAuth: () => NO, authEnabled: false, readLinearStore: async () => ({ kind: 'unreadable', code: 'ENOENT' }),
    runOfSession: () => null, now: () => 1_000,
  });
  await app.ready();
});
afterEach(async () => { await app.close(); coord.db.close(); rmSync(dir, { recursive: true, force: true }); });

const send = (url: string, body: unknown) => app.inject({
  method: 'POST', url: `${url}?byId=coord-a&byUuid=u-coord-a`, payload: body as never, headers: { 'x-ccrc-mail-token': TOKEN },
});
const put = (body: unknown) => send('/api/programmes/prog-a/plan', body);
const read = async (): Promise<PlanView> => ((await app.inject({ method: 'GET', url: '/api/programmes/prog-a/plan' })).json() as { plan: PlanView }).plan;
const tickets = (v: PlanView) => Object.fromEntries(v.epics.flatMap((e) => e.tickets).map((t) => [t.key, t.trackerKey]));
const epic = (tks: unknown[]) => ({
  key: 'e1', title: 'Epic', summary: 's', waves: [1], checkpoints: [{ key: 'c1', title: 'c', kind: 'acceptance' }], tickets: tks,
});

describe('a plan ticket\'s tracker key (C7)', () => {
  it('plan put records it, a put that omits it keeps it, null clears it, and the read carries it only when set', async () => {
    expect((await put({ home: 'repo-a', epics: [epic([{ key: 't1', kind: 'work', title: 'One', trackerKey: 'ABC-12' }, { key: 't2', kind: 'work', title: 'Two' }])] })).statusCode).toBe(200);
    let v = await read();
    expect(tickets(v)).toEqual({ t1: 'ABC-12', t2: undefined });
    expect('trackerKey' in v.epics[0]!.tickets[1]!).toBe(false);
    await put({ epics: [epic([{ key: 't1', kind: 'work', title: 'One' }, { key: 't2', kind: 'work', title: 'Two', trackerKey: 'ABC-13' }])] });
    expect(tickets(await read())).toEqual({ t1: 'ABC-12', t2: 'ABC-13' });
    await put({ epics: [epic([{ key: 't1', kind: 'work', title: 'One', trackerKey: null }, { key: 't2', kind: 'work', title: 'Two' }])] });
    v = await read();
    expect(tickets(v)).toEqual({ t1: undefined, t2: 'ABC-13' });
  });

  it('plan ticket-add records it', async () => {
    await put({ home: 'repo-a', epics: [epic([])] });
    expect((await send('/api/programmes/prog-a/plan/tickets', { epic: 'e1', key: 't3', kind: 'task', title: 'Three', trackerKey: 'XYZ-1' })).statusCode).toBe(200);
    expect(tickets(await read())).toEqual({ t3: 'XYZ-1' });
  });

  it('a key that is not a tracker key is plan-bad-body, in a put and a ticket-add', async () => {
    const bad = await put({ home: 'repo-a', epics: [epic([{ key: 't1', kind: 'work', title: 'One', trackerKey: 'abc-12' }])] });
    expect([bad.statusCode, (bad.json() as { error: string }).error]).toEqual([400, 'plan-bad-body']);
    await put({ home: 'repo-a', epics: [epic([])] });
    const add = await send('/api/programmes/prog-a/plan/tickets', { epic: 'e1', key: 't3', kind: 'task', title: 'Three', trackerKey: 'ABC 12' });
    expect((add.json() as { error: string }).error).toBe('plan-bad-body');
  });

  it('the plan read carries the programme\'s project and its tracker link, and none for a programme in no project', async () => {
    await put({ home: 'repo-a', epics: [epic([])] });
    expect((await read()).tracker).toBeUndefined();
    const p = createProduct(coord.db, 'product-a', ['repo-a'], 1);
    if (!p.ok) throw new Error(p.refusal);
    coord.db.prepare("UPDATE programs SET product = ? WHERE slug = 'prog-a'").run(p.product.id);
    expect((await read()).tracker).toEqual({ product: p.product.id, link: { kind: 'linear', base: null, projectKey: null } });
    setSources(coord.db, p.product.id, { trackerLink: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } });
    expect((await read()).tracker).toEqual({ product: p.product.id, link: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } });
  });
});
