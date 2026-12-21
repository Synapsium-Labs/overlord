// A block that names a ticket (coordinator unattended work, plan `docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md`
// Task U4-1; spec 2026-12-12 §3.3 second bullet, §4.1, Table 5, §12.2). The parser's rules and `blockScopeOf` are pure and run
// without a database. The door (through the route), the store (the `block-ticket` plan act in the call's own transaction), the
// move reading and the lane's facts open a coord.db with `coordinator_calls.ticketKey` (schema entry 179). Neutral names
// only (prog-a, lane-a, t1).
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { callBodyOf, type CallRow, type NewCall } from '../src/coord/coordCalls.js';
import { blockScopeOf } from '../src/coord/unattended.js';
import { recordCallTx } from '../src/coord/coordCallsStore.js';
import { tx } from '../src/coord/tx.js';
import { applyPlanChanges, planStorePort, NO_PLAN_CHANGES, type PlanChanges } from '../src/coord/planStore.js';
import { firstMoveSince } from '../src/coord/planActStore.js';
import { ticketFactsOf } from '../src/coord/unattendedLane.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

afterEach(removeTmpFixtures);

const block = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
  class: 'block', chosen: 'waiting on the shared build', why: 'the build is running', reversible: true, wakeOn: 'disk', ...o,
});
const ok = (raw: unknown): NewCall => {
  const r = callBodyOf(raw, NOW);
  if (!r.ok) throw new Error(`refused: ${r.detail}`);
  return r.call;
};
const refused = (raw: unknown): string => {
  const r = callBodyOf(raw, NOW);
  if (r.ok) throw new Error('accepted');
  return r.detail;
};

describe('callBodyOf: the optional ticket', () => {
  it('a block may name a ticket by its plan key, and the call carries it', () => {
    expect(ok(block({ ticket: 't1' })).ticketKey).toBe('t1');
  });
  it('a block that names none carries none', () => {
    expect(ok(block()).ticketKey ?? null).toBeNull();
  });
  it('a block naming a run and a ticket is refused: a block names a run or a ticket, not both', () => {
    expect(refused(block({ ticket: 't1', runId: 5 }))).toMatch(/a run or a ticket, not both/);
  });
  it('a ticket on any other class is refused', () => {
    const big = { class: 'big', question: 'Which?', options: ['a', 'b'], chosen: 'a', why: 'w', reversible: true };
    expect(refused({ ...big, ticket: 't1' })).toMatch(/ticket/);
    expect(refused({ ...big, class: 'routine', ticket: 't1' })).toMatch(/ticket/);
  });
  it('a value that is not a plan key is refused', () => {
    for (const bad of ['', 'Not A Key', 't 1', 5, null, ['t1'], 't'.repeat(200)]) expect(refused(block({ ticket: bad })), String(bad)).toMatch(/ticket/);
  });
});

describe('blockScopeOf', () => {
  const r = (ticketKey: string | null): Pick<CallRow, 'ticketKey'> => ({ ticketKey });
  it('no rows: no programme block and no ticket', () => {
    expect(blockScopeOf([])).toEqual({ programme: false, tickets: new Set() });
  });
  it('a row with no ticket is a programme block', () => {
    expect(blockScopeOf([r(null)])).toEqual({ programme: true, tickets: new Set() });
  });
  it('a row that names a ticket is that ticket alone, never the programme', () => {
    expect(blockScopeOf([r('t1'), r('t2'), r('t1')])).toEqual({ programme: false, tickets: new Set(['t1', 't2']) });
  });
  it('both kinds read both', () => {
    expect(blockScopeOf([r('t1'), r(null)])).toEqual({ programme: true, tickets: new Set(['t1']) });
  });
  it('an old row read without the field (undefined) is a programme block', () => {
    expect(blockScopeOf([{} as Pick<CallRow, 'ticketKey'>]).programme).toBe(true);
  });
});

// ── from here on a coord.db is opened, with `coordinator_calls.ticketKey` (schema entry 179) ─────────────────────────────────────

const epic = { key: 'e1', project: 'project-a', waves: [1], ordinal: 0, title: 'e1', summary: 's' };
const tk = (program: string, key: string) => ({
  program, epicKey: 'e1', checkpointKey: null, key, kind: 'work' as const, title: key, body: 'b', project: 'project-a', source: 'plan' as const,
});
const changes = (over: Partial<PlanChanges>): PlanChanges => ({ ...NO_PLAN_CHANGES(), ...over });
const seedPlan = (coord: CoordStore, program: string, keys: string[]): void =>
  applyPlanChanges(coord.db, program, changes({
    epics: { insert: [epic], update: [], drop: [] }, tickets: { insert: keys.map((k) => tk(program, k)), update: [], drop: [] },
  }), 'lane-a', NOW - HOUR, { home: 'project-a', title: program, state: 'paused' } as never);
const idOf = (coord: CoordStore, program: string, key: string): { id: number; epicId: number } =>
  coord.db.prepare('SELECT id, epicId FROM plan_tickets WHERE program = ? AND key = ?').get(program, key) as { id: number; epicId: number };
const acts = (coord: CoordStore) =>
  coord.db.prepare('SELECT at, session, program, kind, ticketId, epicId FROM coord_plan_acts ORDER BY id').all() as unknown as
    { at: number; session: string; program: string; kind: string; ticketId: number | null; epicId: number | null }[];
const callCount = (coord: CoordStore): number => (coord.db.prepare('SELECT COUNT(*) AS n FROM coordinator_calls').get() as { n: number }).n;
const newCall = (o: Partial<NewCall> = {}): NewCall => ({
  class: 'block', runId: null, question: null, options: null, chosen: 'wait', why: 'w', reversible: true, wakeOn: `time:${NOW + HOUR}`, ticketKey: 't1', ...o,
});
const fresh = (): CoordStore => {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-ticket-block-'), '.ccrc', 'coord.db')));
  seedPlan(coord, 'prog-a', ['t1', 't2']);
  seedPlan(coord, 'prog-b', ['tx']);
  return coord;
};

describe('recordCallTx: the programme check and the act, in one transaction', () => {
  it('a ticket of another programme is refused and nothing is written', () => {
    const coord = fresh();
    expect(recordCallTx(coord.db, 'prog-a', 'lane-a', newCall({ ticketKey: 'tx' }), null, NOW)).toEqual({ ok: false, refused: 'unplanned' });
    expect(recordCallTx(coord.db, 'prog-a', 'lane-a', newCall({ ticketKey: 'nope' }), null, NOW)).toEqual({ ok: false, refused: 'unplanned' });
    expect([callCount(coord), acts(coord).filter((a) => a.kind === 'block-ticket')]).toEqual([0, []]);
  });
  it('a ticket put back is not in the plan', () => {
    const coord = fresh();
    coord.db.prepare("UPDATE plan_tickets SET putBackAt = 1 WHERE program = 'prog-a' AND key = 't1'").run();
    expect(recordCallTx(coord.db, 'prog-a', 'lane-a', newCall(), null, NOW)).toEqual({ ok: false, refused: 'unplanned' });
  });
  it('a block naming a ticket of its programme is stored with ticketKey and writes one block-ticket act under the caller', () => {
    const coord = fresh();
    const rec = recordCallTx(coord.db, 'prog-a', 'lane-a', newCall(), null, NOW);
    expect(rec.ok).toBe(true);
    const t = idOf(coord, 'prog-a', 't1');
    expect(acts(coord).filter((a) => a.kind === 'block-ticket')).toEqual([
      { at: NOW, session: 'lane-a', program: 'prog-a', kind: 'block-ticket', ticketId: t.id, epicId: t.epicId },
    ]);
    expect(coord.callById((rec as { id: number }).id)?.ticketKey).toBe('t1');
  });
  it('a block with no ticket, a routine and a big call write no act, and read ticketKey null', () => {
    const coord = fresh();
    const q = { question: 'Which?', options: ['a', 'b'], chosen: 'a', wakeOn: null, ticketKey: null };
    const ids = [newCall({ ticketKey: null }), newCall({ class: 'routine', ...q }), newCall({ class: 'big', ...q })]
      .map((c) => recordCallTx(coord.db, 'prog-a', 'lane-a', c, null, NOW));
    expect(ids.every((i) => i.ok)).toBe(true);
    expect(acts(coord).filter((a) => a.kind === 'block-ticket')).toEqual([]);
    expect(ids.map((i) => coord.callById((i as { id: number }).id)?.ticketKey)).toEqual([null, null, null]);
  });
  it('CoordStore.insertCall outside any transaction: a block naming a ticket the plan does not hold throws and leaves no call row', () => {
    const coord = fresh();
    expect(() => coord.insertCall('prog-a', 'lane-a', newCall({ ticketKey: 'nope' }), null, NOW)).toThrow(/nope.*prog-a/);
    expect(() => coord.insertCall('prog-a', 'lane-a', newCall({ ticketKey: 'tx' }), null, NOW)).toThrow(/tx.*prog-a/);
    expect([callCount(coord), acts(coord).filter((a) => a.kind === 'block-ticket')]).toEqual([0, []]);
  });
  it('CoordStore.insertCall outside any transaction: a planned ticket returns the new id and writes the row and its act', () => {
    const coord = fresh();
    const id = coord.insertCall('prog-a', 'lane-a', newCall(), null, NOW);
    expect(coord.callById(id)?.ticketKey).toBe('t1');
    expect(acts(coord).filter((a) => a.kind === 'block-ticket')).toHaveLength(1);
  });
  it('inside the caller\'s own transaction (the decide-yourself shape) it joins: a planned ticket writes the row and the act, and the caller commits both', () => {
    const coord = fresh();
    const id = tx(coord.db, () => coord.insertCall('prog-a', 'lane-a', newCall(), null, NOW));
    expect(coord.callById(id)?.ticketKey).toBe('t1');
    expect(acts(coord).filter((a) => a.kind === 'block-ticket')).toHaveLength(1);
  });
  it('inside the caller\'s own transaction an unplanned ticket throws, and the caller\'s rollback leaves neither the row nor the act', () => {
    const coord = fresh();
    expect(() => tx(coord.db, () => {
      coord.insertCall('prog-a', 'lane-a', newCall({ ticketKey: 't2' }), null, NOW);   // planned: written, then rolled back with the rest
      coord.insertCall('prog-a', 'lane-a', newCall({ ticketKey: 'nope' }), null, NOW);
    })).toThrow(/nope/);
    expect(coord.db.isTransaction).toBe(false);
    expect([callCount(coord), acts(coord).filter((a) => a.kind === 'block-ticket')]).toEqual([0, []]);
  });
  it('the act and the call are one transaction: with coord_plan_acts dropped the call throws and no call row remains', () => {
    const coord = fresh();
    coord.db.exec('DROP TABLE coord_plan_acts');
    expect(() => recordCallTx(coord.db, 'prog-a', 'lane-a', newCall(), null, NOW)).toThrow();
    expect(callCount(coord)).toBe(0);
  });
});

describe('firstMoveSince reads a block-ticket act', () => {
  it('answers it as a move on a scope holding that ticket, and null on a scope without it', () => {
    const coord = fresh();
    recordCallTx(coord.db, 'prog-a', 'lane-a', newCall(), null, NOW);
    const t1 = idOf(coord, 'prog-a', 't1').id;
    const t2 = idOf(coord, 'prog-a', 't2').id;
    const ask = (tickets: number[]) => firstMoveSince(coord.db, { session: 'lane-a', program: 'prog-a', from: NOW - 1, until: null, scope: { tickets, noCurrentPhase: false } });
    expect(ask([t1])).toMatchObject({ kind: 'block-ticket', ticketId: t1, at: NOW });
    expect(ask([t2])).toBeNull();
  });
});

describe('the lane reads a ticket block as that ticket alone', () => {
  it('a live ticket block puts only its key in blockedTickets; after it lapses or is woken the set is empty', () => {
    const coord = fresh();
    const rec = recordCallTx(coord.db, 'prog-a', 'lane-a', newCall({ wakeOn: `time:${NOW + HOUR}` }), null, NOW) as { id: number };
    const facts = (now: number) => ticketFactsOf(planStorePort(coord.db), coord, 'prog-a', now, new Map() as never, 'clear', 'active', () => undefined);
    const live = coord.liveProgrammeBlocksOf('prog-a', NOW + 1);
    expect(blockScopeOf(live)).toEqual({ programme: false, tickets: new Set(['t1']) });
    expect(facts(NOW + 1).plan.kind).toBe('read');
    expect([...facts(NOW + 1).blockedTickets]).toEqual(['t1']);
    expect(facts(NOW + 2 * HOUR).plan.kind).toBe('read');
    expect(facts(NOW + 2 * HOUR).blockedTickets.size).toBe(0);
    coord.markBlockWoken(rec.id, NOW + 5);
    expect(blockScopeOf(coord.liveProgrammeBlocksOf('prog-a', NOW + 10))).toEqual({ programme: false, tickets: new Set() });
    expect(facts(NOW + 10).blockedTickets.size).toBe(0);
  });
  it('a block read that throws leaves the plan unmeasured, named by the read, and no ticket deferred', () => {
    const coord = fresh();
    const failing = Object.create(coord, { liveProgrammeBlocksOf: { value: () => { throw new Error('boom'); } } }) as CoordStore;
    const f = ticketFactsOf(planStorePort(coord.db), failing, 'prog-a', NOW, new Map() as never, 'clear', 'active', () => undefined);
    expect(f.plan).toEqual({ kind: 'unmeasured', why: 'liveProgrammeBlocksOf' });
    expect(f.blockedTickets.size).toBe(0);
  });
});

// ── the door ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const HEADERS = { 'x-ccrc-mail-token': ID_GATE_TOKEN };
let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; });

describe('POST /api/coord/programmes/:slug/calls with a ticket', () => {
  const rig = async (): Promise<CoordStore> => {
    const home = mkTmp('ccrc-ticket-block-route-');
    for (const id of ['lane-a', 'lane-b']) seedRow(home, id);
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, new Bus());
    for (const [program, who] of [['prog-a', 'lane-a'], ['prog-b', 'lane-b']] as const) {
      coord.openRun({ program, title: program, project: 'project-a', wave: 1, waveOf: null, claimedBy: who });
    }
    seedPlan(coord, 'prog-a', ['t1']);
    seedPlan(coord, 'prog-b', ['tx']);
    return coord;
  };
  const post = (ticket: string) => app!.inject({
    method: 'POST', url: '/api/coord/programmes/prog-a/calls', headers: HEADERS,
    payload: { byId: 'lane-a', byUuid: 'u-lane-a', ...block({ ticket, wakeOn: `time:${Date.now() + HOUR}` }) } as never,
  });
  it('refuses a ticket of another programme 403 not-your-programme and stores nothing, no act', async () => {
    const coord = await rig();
    const res = await post('tx');
    expect([res.statusCode, (res.json() as { error?: string }).error]).toEqual([403, 'not-your-programme']);
    expect([callCount(coord), acts(coord).filter((a) => a.kind === 'block-ticket')]).toEqual([0, []]);
  });
  it('accepts one of its own, stored with ticketKey', async () => {
    const coord = await rig();
    const res = await post('t1');
    expect(res.statusCode).toBe(200);
    expect(coord.callById((res.json() as { id: number }).id)?.ticketKey).toBe('t1');
    expect(acts(coord).filter((a) => a.kind === 'block-ticket')).toHaveLength(1);
  });
});
