// Kit wave 16, task 4 (plan 2026-12-14-kit-flows-w4b-gates, Decision 2 "Pass"): the operator's tick passes an approval gate.
// A real server over a fixture HOME (`buildServer`, a real `CoordStore`); neutral names (prog-a, lane-a the coordinator).
// The gate's item is raised through the store's own raise write, as the outcome door raises it; the tick is the real route.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerLedgerOperatorRoutes } from '../src/coord/ledgersRoutes.js';
import { noticeSink } from '../src/notice.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { approvalItemOf, gateTickKey } from '../src/flows/gatePass.js';
import { FLOW_SCHEMA, FLOW_STEP_SUBJECT, skeletonFlowDoc, validateFlow, type FlowDoc } from '../../shared/flows.js';
import { FLOWS_ENGINE_LANE } from '../../shared/lane-arm.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const block = (id: string, over: Partial<FlowDoc['blocks'][number]>): FlowDoc['blocks'][number] =>
  ({ id, kind: 'instruction', title: id, role: 'coordinator', outcomes: ['done'], at: { x: 0, y: 0 }, ...over });
const gate = (id: string, outcomes: string[]): FlowDoc['blocks'][number] =>
  block(id, { kind: 'gate', role: 'operator', gate: { kind: 'approval' }, outcomes });
// The wave skeleton (open, dispatch, verify, review, close, end) with the gates between dispatch and verify, so the whole
// fixture, self-arrow gate included, is a flow the operator could publish (review 6027 M6; `validateFlow` answers `[]`).
const SKELETON = skeletonFlowDoc('gate chain');
const DOC: FlowDoc = {
  schema: FLOW_SCHEMA, title: 'gate chain', start: 'open-wave',
  blocks: [
    ...SKELETON.blocks,
    block('report', { prompt: 'Report on {{programme.slug}}.', outcomes: ['two', 'one', 'loop'] }),
    gate('gate-two', ['approved', 'changes']),
    gate('gate-one', ['go']),
    // A gate whose `again` outcome is an arrow back to itself (the validator lets a same-phase arrow through): review 6019 F1.
    // It is reachable from `start` through the report's `loop` outcome, so the fixture is a publishable flow (review 6027 M6).
    gate('gate-loop', ['again', 'go']),
    block('after', { prompt: 'Carry on with {{programme.slug}}.' }),
  ],
  edges: [
    ...SKELETON.edges.map((e) => (e.from === 'dispatch' ? { ...e, to: 'report' } : e)),
    { from: 'report', outcome: 'two', to: 'gate-two' },
    { from: 'report', outcome: 'one', to: 'gate-one' },
    { from: 'report', outcome: 'loop', to: 'gate-loop' },
    { from: 'gate-two', outcome: 'approved', to: 'after' },
    { from: 'gate-two', outcome: 'changes', to: 'verify' },
    { from: 'gate-one', outcome: 'go', to: 'after' },
    { from: 'gate-loop', outcome: 'again', to: 'gate-loop' },
    { from: 'gate-loop', outcome: 'go', to: 'after' },
    { from: 'after', outcome: 'done', to: 'verify' },
  ],
};

let app: FastifyInstance | null = null;
let store: CoordStore | null = null;
afterEach(async () => {
  await app?.close(); app = null;
  try { if (store?.db.isOpen) store.db.close(); } catch { /* closed already */ }
  store = null;
  removeTmpFixtures();
});

interface Rig { app: FastifyInstance; coord: CoordStore; flowId: number }

async function rig(live: boolean): Promise<Rig> {
  const home = mkTmp('ccrc-flow-gate-tick-');
  seedRow(home, 'lane-a');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  store = coord;
  app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, new Bus());
  const flowId = coord.createFlow(DOC, null, 1);
  coord.publishFlow(flowId, DOC, 2);
  coord.setDefaultFlow(flowId);
  coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
  coord.setDefaultFlow(null);
  if (live) coord.setLaneArm(FLOWS_ENGINE_LANE, 'live', 3);
  return { app, coord, flowId };
}

/** The gate's item, raised as the outcome door raises it (the store's raise write), keyed `k-<gate>`. Returns the item's id. */
function raiseGate(r: Rig, blockId: string): number {
  const b = DOC.blocks.find((x) => x.id === blockId)!;
  const w = r.coord.recordFlowEntry({ program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: blockId === 'gate-one' ? 'one' : 'two',
    nextBlock: blockId, wouldSend: 'raise', byId: 'lane-a', at: 10, evidence: null, clientKey: `k-${blockId}` },
  { kind: 'raise', item: approvalItemOf({ doc: DOC, block: b, flowId: r.flowId, version: 1, slug: 'prog-a', runId: null }) });
  if (w.kind !== 'written') throw new Error('not raised');
  return (r.coord.db.prepare('SELECT gateItemId AS g FROM flow_outcomes WHERE id = ?').get(w.id) as { g: number }).g;
}

const tick = (r: Rig, id: number, body?: unknown) =>
  r.app.inject({ method: 'POST', url: `/api/items/${id}/tick`, payload: (body ?? {}) as never });
const n = (c: CoordStore, table: string): number => (c.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
/** Every outcome row but the raising report's own. */
const passRows = (c: CoordStore) =>
  c.db.prepare("SELECT blockId, outcome, nextBlock, entry, byId, clientKey FROM flow_outcomes WHERE clientKey LIKE '#gate-item-%' ORDER BY id").all();
const operatorMail = (c: CoordStore) =>
  c.db.prepare("SELECT d.toId, m.kind FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE m.fromId = 'operator'").all();
const stepMail = (c: CoordStore) => c.db.prepare('SELECT d.toId, m.kind FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE m.subject = ?').all(FLOW_STEP_SUBJECT);

describe('the operator\'s tick on an approval gate item (Kit wave 16, Decision 2 Pass)', () => {
  it('Live: approved settles the item (D-9735), mails the coordinator, records the pass and sends the next step', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    const res = await tick(r, id, { answer: 'approved' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, item: { id, state: 'done' } });
    expect(r.coord.itemById(id)?.state).toBe('done');
    expect(operatorMail(r.coord)).toEqual([{ toId: 'lane-a', kind: 'answer' }]);
    const rows = passRows(r.coord);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ blockId: 'gate-two', outcome: 'approved', nextBlock: 'after', byId: 'operator', clientKey: gateTickKey(id) });
    expect(String((rows[0] as { entry: string }).entry)).toMatch(/^sent coordinator lane-a mail \d+$/);
    expect(stepMail(r.coord)).toEqual([{ toId: 'lane-a', kind: 'status' }]);
  });

  it('Shadow: the pass is recorded with entry shadow and no flow-step mail is sent', async () => {
    const r = await rig(false);
    const id = raiseGate(r, 'gate-two');
    const res = await tick(r, id, { answer: 'approved' });
    expect(res.statusCode, res.body).toBe(200);
    expect(passRows(r.coord)).toEqual([expect.objectContaining({ blockId: 'gate-two', outcome: 'approved', entry: 'shadow', clientKey: gateTickKey(id) })]);
    expect(stepMail(r.coord)).toEqual([]);
    expect(operatorMail(r.coord)).toHaveLength(1);
  });

  // Review 6058 F3 (R9's production wiring): `server.ts` hands the ledger operator routes the coordination routes' `itemBound`,
  // so an item a tick raises is bounded and pushed like any other. Red when that one line is deleted: no outbox row.
  // And (A5) the programmes read, through the same server, names the operator as the author of the tick's outcome.
  it('through the real server, a tick into another approval gate pushes the fresh item, and the read says the operator wrote the outcome', async () => {
    const r = await rig(true);
    const first = raiseGate(r, 'gate-loop');
    const res = await tick(r, first, { answer: 'again' });
    expect(res.statusCode, res.body).toBe(200);
    const fresh = (r.coord.db.prepare('SELECT gateItemId AS g FROM flow_outcomes WHERE clientKey = ?').get(gateTickKey(first)) as { g: number }).g;
    expect(fresh).not.toBe(first);
    const pushed = r.coord.db.prepare("SELECT sourceKind, sourceId, state FROM push_outbox WHERE sourceKind = 'item' AND sourceId = ?").all(fresh);
    expect(pushed).toEqual([{ sourceKind: 'item', sourceId: fresh, state: expect.any(String) }]);
    const read = await r.app.inject({ method: 'GET', url: `/api/flows/${r.flowId}/programmes` });
    expect(read.statusCode, read.body).toBe(200);
    const row = (read.json() as { programmes: { slug: string; lastOutcome?: { by?: string } }[] }).programmes.find((p) => p.slug === 'prog-a');
    expect(row?.lastOutcome?.by).toBe('operator');
  });

  it('an answer that is not one of the outcomes is 400 bad-request, the item stays open and nothing is written', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    const res = await tick(r, id, { answer: 'maybe' });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-request', detail: 'answer one of: approved, changes' });
    expect(r.coord.itemById(id)?.state).toBe('open');
    expect(passRows(r.coord)).toEqual([]);
    expect(n(r.coord, 'mail')).toBe(0);
  });

  it('a double tap is not-open and writes no second row (Review Focus 2)', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    expect((await tick(r, id, { answer: 'changes' })).statusCode).toBe(200);
    const again = await tick(r, id, { answer: 'changes' });
    expect(again.statusCode, again.body).toBe(409);
    expect(again.json()).toMatchObject({ error: 'not-open' });
    expect(passRows(r.coord)).toHaveLength(1);
    expect(operatorMail(r.coord)).toHaveLength(1);
  });

  it('an unreadable pinned version is 503, the item stays open and nothing is written (Review Focus 1)', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    r.coord.db.prepare('UPDATE flow_versions SET doc = ? WHERE flowId = ?').run('not json', r.flowId);
    const res = await tick(r, id, { answer: 'approved' });
    expect(res.statusCode, res.body).toBe(503);
    expect(r.coord.itemById(id)?.state).toBe('open');
    expect(passRows(r.coord)).toEqual([]);
    expect(n(r.coord, 'mail')).toBe(0);
  });

  it('a missing pinned version is 503 too', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    r.coord.db.prepare('DELETE FROM flow_versions WHERE flowId = ?').run(r.flowId);
    const res = await tick(r, id, { answer: 'approved' });
    expect(res.statusCode, res.body).toBe(503);
    expect(r.coord.itemById(id)?.state).toBe('open');
    expect(passRows(r.coord)).toEqual([]);
  });

  it('a one-outcome do gate ticked with a note passes its one outcome', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-one');
    expect(r.coord.itemById(id)?.kind).toBe('do');
    const res = await tick(r, id, { answer: 'looks fine to me' });
    expect(res.statusCode, res.body).toBe(200);
    expect(passRows(r.coord)).toEqual([expect.objectContaining({ blockId: 'gate-one', outcome: 'go', nextBlock: 'after', byId: 'operator' })]);
    expect(stepMail(r.coord)).toHaveLength(1);
  });

  it('a gate whose outcome leads to a protocol step is recorded as observed and sends nothing', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    expect((await tick(r, id, { answer: 'changes' })).statusCode).toBe(200);
    expect(passRows(r.coord)).toEqual([expect.objectContaining({ outcome: 'changes', nextBlock: 'verify', entry: 'observe verify' })]);
    expect(stepMail(r.coord)).toEqual([]);
  });

  // Final review I2, ruling R11 (D-9735): the operator's answer to an approval gate is final, so the tick settles its item.
  const AS_A = { byId: 'lane-a', byUuid: 'u-lane-a' };
  const coordMove = (r: Rig, id: number, verb: 'return' | 'confirm' | 'withdraw') =>
    r.app.inject({ method: 'POST', url: `/api/items/${id}/${verb}`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN },
      payload: { ...AS_A, ...(verb === 'return' ? { note: 'Not yet.' } : {}) } as never });

  it('a coordinator return and a coordinator confirm on a ticked gate item are refused not-open, and the item stays done (D-9735)', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    expect((await tick(r, id, { answer: 'approved' })).statusCode).toBe(200);
    for (const verb of ['return', 'confirm'] as const) {
      const res = await coordMove(r, id, verb);
      expect(res.statusCode, `${verb} ${res.body}`).toBe(409);
      expect(res.json()).toMatchObject({ error: 'not-open' });
    }
    expect(r.coord.itemById(id)?.state).toBe('done');
  });

  it('the coordinator\'s tick mail for a gate item says it is settled, never "confirm or return"; an ordinary item\'s mail is unchanged', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    expect((await tick(r, id, { answer: 'approved' })).statusCode).toBe(200);
    const body = (r.coord.db.prepare("SELECT body FROM mail WHERE fromId = 'operator'").get() as { body: string }).body;
    expect(body).toContain(`The operator answered approval gate item ${id}: approved.`);
    expect(body).toContain('final and the item is settled (D-9735); there is nothing to confirm or return');
    expect(body).not.toMatch(/ccrc-api items confirm/);
    const plain = r.coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'do', title: 'Turn on the setting', why: 'Needed.',
      how: ['Open Settings'], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, 10);
    expect((await tick(r, plain)).statusCode).toBe(200);
    const mail = (r.coord.db.prepare("SELECT body FROM mail WHERE fromId = 'operator' ORDER BY id DESC").get() as { body: string }).body;
    expect(mail).toContain(`Re-measure before you confirm; return it with what you found if it does not hold. ccrc-api items confirm|return ${plain}`);
  });

  it('a coordinator move on a gate item is refused not-open with the gate\'s own detail, true whether the item was answered or not; an ordinary refusal keeps the generic one', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    // Review 6019 A2: a coordinator's confirm or return on a gate item that is still OPEN is refused too, and the detail must not
    // say it was settled by an answer that has not come.
    const stillOpen = raiseGate(r, 'gate-one');
    for (const [verb, verbed] of [['return', 'returned'], ['confirm', 'confirmed']] as const) {
      const res = await coordMove(r, stillOpen, verb);
      expect(res.statusCode, `${verb} ${res.body}`).toBe(409);
      const detail = res.json().detail as string;
      expect(detail).toBe(`item ${stillOpen} is an approval gate's: the operator answers it, and it settles on their answer, so it cannot be ${verbed} from here (D-9735)`);
      expect(detail).not.toContain('settled by');
    }
    expect(r.coord.itemById(stillOpen)?.state).toBe('open');
    expect((await tick(r, id, { answer: 'approved' })).statusCode).toBe(200);
    for (const [verb, verbed] of [['return', 'returned'], ['confirm', 'confirmed']] as const) {
      const res = await coordMove(r, id, verb);
      expect(res.json()).toMatchObject({ error: 'not-open',
        detail: `item ${id} is an approval gate's: the operator answered it, and it settled on their answer, so it cannot be ${verbed} from here (D-9735)` });
    }
    const plain = r.coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'do', title: 'Turn on the setting', why: 'Needed.',
      how: ['Open Settings'], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, 10);
    expect((await coordMove(r, plain, 'confirm')).json()).toMatchObject({ error: 'not-open', detail: `item ${plain} cannot be confirmed from here` });
  });

  // Kit wave 17, M1 (review 6027): the sentence follows the item's CURRENT state, re-read after the refused move.
  describe('the refusal sentence by the gate item\'s state (M1)', () => {
    const verbed = { return: 'returned', confirm: 'confirmed', withdraw: 'withdrawn' } as const;
    it('on an open gate item a confirm and a return say the operator answers it, never that it was answered', async () => {
      const r = await rig(true);
      const id = raiseGate(r, 'gate-two');
      for (const verb of ['confirm', 'return'] as const) {
        const res = await coordMove(r, id, verb);
        expect(res.statusCode, res.body).toBe(409);
        expect(res.json().detail).toBe(`item ${id} is an approval gate's: the operator answers it, and it settles on their answer, so it cannot be ${verbed[verb]} from here (D-9735)`);
      }
    });
    it('on a done gate item a confirm, a return and a withdraw say the operator answered it and it settled', async () => {
      const r = await rig(true);
      const id = raiseGate(r, 'gate-two');
      expect((await tick(r, id, { answer: 'approved' })).statusCode).toBe(200);
      for (const verb of ['confirm', 'return', 'withdraw'] as const) {
        const res = await coordMove(r, id, verb);
        expect(res.statusCode, res.body).toBe(409);
        expect(res.json().detail).toBe(`item ${id} is an approval gate's: the operator answered it, and it settled on their answer, so it cannot be ${verbed[verb]} from here (D-9735)`);
      }
    });
    it.each(['withdrawn', 'dismissed'] as const)('on a %s gate item the generic sentence stands', async (state) => {
      const r = await rig(true);
      const id = raiseGate(r, 'gate-two');
      // Raw SQL on purpose: no store writer reaches these two states for a gate item in this rig.
      r.coord.db.prepare('UPDATE operator_items SET state = ? WHERE id = ?').run(state, id);
      for (const verb of ['confirm', 'return'] as const) {
        const res = await coordMove(r, id, verb);
        expect(res.statusCode, res.body).toBe(409);
        expect(res.json().detail).toBe(`item ${id} cannot be ${verbed[verb]} from here`);
      }
    });
  });

  it('a second tick with another answer is refused by the item door (not-open), never 503, and writes nothing more', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    expect((await tick(r, id, { answer: 'approved' })).statusCode).toBe(200);
    const again = await tick(r, id, { answer: 'changes' });
    expect(again.statusCode, again.body).toBe(409);
    expect(again.json()).toMatchObject({ error: 'not-open' });
    expect(passRows(r.coord)).toHaveLength(1);
  });

  it('a flow that loops back to the gate raises a FRESH item once the first was answered (not held open-item)', async () => {
    const r = await rig(true);
    const first = raiseGate(r, 'gate-two');
    expect((await tick(r, first, { answer: 'approved' })).statusCode).toBe(200);
    // The answered item no longer counts as an open gate item (D-9713 reads open or checking), so the engine raises afresh.
    expect(r.coord.flowEntryFacts('prog-a')).toMatchObject({ ok: true, value: { openGateItems: [] } });
    const w = r.coord.recordFlowEntry({ program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: 'two',
      nextBlock: 'gate-two', wouldSend: 'raise', byId: 'lane-a', at: 20, evidence: null, clientKey: 'k-again' },
    { kind: 'raise', item: approvalItemOf({ doc: DOC, block: DOC.blocks.find((x) => x.id === 'gate-two')!, flowId: r.flowId, version: 1, slug: 'prog-a', runId: null }) });
    expect(w.kind).toBe('written');
    expect(r.coord.flowEntryFacts('prog-a')).toMatchObject({ ok: true, value: { openGateItems: [expect.objectContaining({ blockId: 'gate-two' })] } });
    const facts = r.coord.flowEntryFacts('prog-a');
    if (!facts.ok || facts.value === null) throw new Error('the entry facts must read after a fresh raise');
    expect(facts.value.openGateItems.map((o) => o.itemId)).not.toContain(first);
  });

  // Review 6019 F1: the gate's own outcome is an arrow back to the SAME gate. The entry into the gate is decided as the tick
  // settles the ticked item, so the flow is not left at the gate with no item to answer.
  it('a gate whose chosen outcome leads back to itself raises exactly one fresh item and the tick row records it (F1)', async () => {
    const r = await rig(true);
    const first = raiseGate(r, 'gate-loop');
    const res = await tick(r, first, { answer: 'again' });
    expect(res.statusCode, res.body).toBe(200);
    expect(r.coord.itemById(first)?.state).toBe('done');
    const rows = r.coord.db.prepare(
      "SELECT blockId, outcome, nextBlock, entry, byId, clientKey, gateItemId FROM flow_outcomes WHERE clientKey = ?").all(gateTickKey(first)) as
      { blockId: string; outcome: string; nextBlock: string; entry: string; byId: string; clientKey: string; gateItemId: number | null }[];
    expect(rows).toHaveLength(1);
    const fresh = rows[0]!.gateItemId;
    expect(fresh).not.toBeNull();
    expect(fresh).not.toBe(first);
    expect(rows[0]).toMatchObject({ blockId: 'gate-loop', outcome: 'again', nextBlock: 'gate-loop', byId: 'operator', entry: `raised approval item ${fresh}` });
    // Exactly one item is open for the programme, and it is the fresh one, an approval item for this same gate.
    const open = r.coord.db.prepare("SELECT id, state, kind FROM operator_items WHERE program = 'prog-a' AND state IN ('open', 'checking') ORDER BY id").all();
    expect(open).toEqual([expect.objectContaining({ id: fresh, state: 'open', kind: 'decide' })]);
    expect(r.coord.flowGateOfItem(fresh!)).toEqual({ ok: true, value: expect.objectContaining({ blockId: 'gate-loop', program: 'prog-a' }) });
    expect(r.coord.flowEntryFacts('prog-a')).toMatchObject({ ok: true, value: { openGateItems: [{ blockId: 'gate-loop', itemId: fresh }] } });
    // The fresh item is answerable: ticking it with the other outcome passes the gate on to the next step.
    const next = await tick(r, fresh!, { answer: 'go' });
    expect(next.statusCode, next.body).toBe(200);
    expect(r.coord.itemById(fresh!)?.state).toBe('done');
    expect(stepMail(r.coord)).toEqual([{ toId: 'lane-a', kind: 'status' }]);
  });

  it('a self-arrow gate in Shadow records the entry as shadow and raises nothing (F1)', async () => {
    const r = await rig(false);
    const first = raiseGate(r, 'gate-loop');
    expect((await tick(r, first, { answer: 'again' })).statusCode).toBe(200);
    expect(passRows(r.coord)).toEqual([expect.objectContaining({ blockId: 'gate-loop', outcome: 'again', nextBlock: 'gate-loop', entry: 'shadow' })]);
    expect(r.coord.db.prepare("SELECT id FROM operator_items WHERE state IN ('open', 'checking')").all()).toEqual([]);
  });

  it('a gate-row conflict rolls the whole tick back: 503, the item still open, no gate row, no mail', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    // A different report already holds the tick's key.
    r.coord.recordFlowOutcome({ program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: 'one', nextBlock: 'gate-one',
      wouldSend: 'x', byId: 'lane-a', at: 11, entry: 'shadow', evidence: null, clientKey: gateTickKey(id), gateItemId: null });
    const before = { rows: n(r.coord, 'flow_outcomes'), mail: n(r.coord, 'mail') };
    const res = await tick(r, id, { answer: 'approved' });
    expect(res.statusCode, res.body).toBe(503);
    expect(r.coord.itemById(id)?.state).toBe('open');
    expect({ rows: n(r.coord, 'flow_outcomes'), mail: n(r.coord, 'mail') }).toEqual(before);
    expect(operatorMail(r.coord)).toEqual([]);
  });

  it('a tickPlan refusal (the programme ended) writes no gate row and leaves the item open', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    r.coord.db.prepare("UPDATE programs SET state = 'done' WHERE slug = 'prog-a'").run();
    const rows = n(r.coord, 'flow_outcomes');
    const res = await tick(r, id, { answer: 'approved' });
    expect(res.statusCode, res.body).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    expect(r.coord.itemById(id)?.state).toBe('open');
    expect(n(r.coord, 'flow_outcomes')).toBe(rows);
  });

  it('every other item keeps open -> checking -> confirm or return (D-9735 scopes the settle to gate items)', async () => {
    const r = await rig(true);
    const mk = () => r.coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'do', title: 'Turn on the setting', why: 'Needed.',
      how: ['Open Settings'], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, 10);
    const a = mk();
    expect((await tick(r, a)).json()).toMatchObject({ item: { state: 'checking' } });
    expect((await coordMove(r, a, 'return')).statusCode).toBe(200);
    expect(r.coord.itemById(a)?.state).toBe('open');
    const b = mk();
    expect((await tick(r, b)).statusCode).toBe(200);
    expect((await coordMove(r, b, 'confirm')).statusCode).toBe(200);
    expect(r.coord.itemById(b)?.state).toBe('done');
  });

  // Review 6019 A3: the console offers no "Your own answer" on a gate's item, so the item's view says it is one (additive, absent on
  // every other item), set from the one gate read (`flowGateOfItem`) by the one builder of an item's view.
  it('an approval gate\'s item view carries approvalGate: true; an ordinary item\'s carries no such key', async () => {
    const r = await rig(true);
    const id = raiseGate(r, 'gate-two');
    const plain = r.coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'decide', title: 'Pick one', why: 'Needed.',
      how: ['Choose'], options: ['x', 'y'], neededBy: 'soon', soonLabel: null, secretSlot: null, recommended: 0, recommendedWhy: 'Because.' }, 10);
    const view = async (item: number) => (await r.app.inject({ method: 'GET', url: `/api/items/${item}` })).json().item as Record<string, unknown>;
    expect(await view(id)).toMatchObject({ id, kind: 'decide', approvalGate: true });
    expect(await view(plain)).not.toHaveProperty('approvalGate');
    // The waiting list is built by the same builder.
    const waiting = (await r.app.inject({ method: 'GET', url: '/api/waiting' })).json().waiting.items as { id: number; approvalGate?: true }[];
    expect(waiting.find((i) => i.id === id)?.approvalGate).toBe(true);
    expect(waiting.find((i) => i.id === plain)).not.toHaveProperty('approvalGate');
  });

  it('an ordinary item\'s tick is unchanged: no outcome row', async () => {
    const r = await rig(true);
    const id = r.coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'do', title: 'Turn on the setting', why: 'Needed.',
      how: ['Open Settings'], options: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, 10);
    const res = await tick(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
    expect(operatorMail(r.coord)).toHaveLength(1);
  });

  // Review 6027 M6: the self-arrow fixture is a flow the operator could publish, so the tests above run on a real shape.
  it('the fixture flow, self-arrow gate included, is publishable: validateFlow answers no problem', () => {
    expect(validateFlow(DOC)).toEqual([]);
  });
});

// Kit wave 17, R9 (review 6027): the item a tick raises reaches the operator through the push outbox, in the tick's own
// transaction, when the composition hands the operator routes its `itemBound`; without it the item is raised and no row is written.
describe('the item a tick raises carries its push (R9)', () => {
  async function bareRig(withBound: boolean): Promise<{ coord: CoordStore; tickLoop: () => Promise<number> }> {
    const home = mkTmp('ccrc-flow-gate-tick-bare-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    store = coord;
    const a = Fastify({ logger: false });
    registerLedgerOperatorRoutes(a, {
      coord, bus: new Bus(), now: () => 1_790_000_000_000, presenceOf: () => 'alive', gate: () => ({ pass: true }) as never, ccrcDir: path.join(home, '.ccrc'),
      identity: attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) }),
      registerSecret: () => 'unregistered', retireSecret: () => {},
      withAbandon: (async () => { throw new Error('no abandon hold in this rig'); }) as never, sendClose: ((reply: unknown) => reply) as never,
      authEnabled: false, sessionAuth: () => ({ pass: true }) as never, mailToken: () => null, liveAsk: () => ({ kind: 'read', key: null }),
      notice: noticeSink({ coord }),
      // A silent bound row, as the outcome door's tests use: the write is real, only the push service is absent.
      ...(withBound ? { itemBound: () => (id: number) => ({
        prepared: { payload: { title: 'Item', body: 'b', sessionId: 'lane-a', tag: `item-${id}` }, pushId: String(id).padStart(32, '1'), service: true },
        due: { due: 'silent' as const, why: 'viewing' as const }, viewing: true }) as never } : {}),
    });
    await a.ready();
    app = a;
    const flowId = coord.createFlow(DOC, null, 1);
    coord.publishFlow(flowId, DOC, 2);
    coord.setDefaultFlow(flowId);
    coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
    coord.setDefaultFlow(null);
    coord.setLaneArm(FLOWS_ENGINE_LANE, 'live', 3);
    // The first gate item, raised as the outcome door raises it; the tick answers `again`, which leads back to the same gate.
    const w = coord.recordFlowEntry({ program: 'prog-a', flowId, version: 1, blockId: 'report', outcome: 'loop', nextBlock: 'gate-loop', wouldSend: 'raise',
      byId: 'lane-a', at: 10, evidence: null, clientKey: 'k-gate-loop' },
    { kind: 'raise', item: approvalItemOf({ doc: DOC, block: DOC.blocks.find((x) => x.id === 'gate-loop')!, flowId, version: 1, slug: 'prog-a', runId: null }) });
    if (w.kind !== 'written') throw new Error('not raised');
    const first = (coord.db.prepare('SELECT gateItemId AS g FROM flow_outcomes WHERE id = ?').get(w.id) as { g: number }).g;
    return { coord, tickLoop: async () => {
      const res = await a.inject({ method: 'POST', url: `/api/items/${first}/tick`, payload: { answer: 'again' } as never });
      expect(res.statusCode, res.body).toBe(200);
      return first;
    } };
  }
  const outboxRows = (c: CoordStore) => c.db.prepare("SELECT sourceKind, sourceId, state FROM push_outbox WHERE sourceKind = 'item' ORDER BY id").all();

  it('with an itemBound, a tick into another approval gate raises a fresh item and the push outbox holds its row', async () => {
    const r = await bareRig(true);
    const first = await r.tickLoop();
    const fresh = (r.coord.db.prepare('SELECT gateItemId AS g FROM flow_outcomes WHERE clientKey = ?').get(gateTickKey(first)) as { g: number }).g;
    expect(fresh).not.toBe(first);
    expect(outboxRows(r.coord)).toEqual([{ sourceKind: 'item', sourceId: fresh, state: 'silent' }]);
  });

  it('without an itemBound the item is raised and no outbox row is written (today\'s behaviour)', async () => {
    const r = await bareRig(false);
    const first = await r.tickLoop();
    const fresh = (r.coord.db.prepare('SELECT gateItemId AS g FROM flow_outcomes WHERE clientKey = ?').get(gateTickKey(first)) as { g: number }).g;
    expect(fresh).not.toBe(first);
    expect(r.coord.flowGateOfItem(fresh)).toEqual({ ok: true, value: expect.objectContaining({ blockId: 'gate-loop' }) });
    expect(outboxRows(r.coord)).toEqual([]);
  });
});
