// Kit wave 16, task 2 (plan 2026-12-14-kit-flows-w4b-gates.md, Decision 2 "Store"): the gate item's link and the raise in one
// transaction. A fixture HOME's coord.db through `CoordStore`; neutral names (prog-a, lane-a).
import { describe, it, expect, afterEach } from 'vitest';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { RaiseItemInput } from '../src/coord/ledgersStore.js';
import { tx } from '../src/coord/tx.js';
import { enteredRaised } from '../../shared/flows.js';
import type { FlowEntryRow } from '../src/flows/flowsStore.js';
import path from 'node:path';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const dbPathIn = (home: string): string => path.join(home, '.ccrc', 'coord.db');
afterEach(() => { removeTmpFixtures(); });

const mk = (): CoordStore => {
  const s = new CoordStore(openCoordDb(dbPathIn(mkTmp('ccrc-flows-gate-store-'))));
  s.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-a', 'Prog A', 1, 'active')").run();
  return s;
};
const item = (over: Partial<RaiseItemInput> = {}): RaiseItemInput => ({
  program: 'prog-a', runId: null, raisedBy: 'ccrc', kind: 'decide', title: 'Approve the plan (prog-a)', why: 'The flow asks.',
  how: ['approved: leads to build', 'changes: leads to plan'], options: ['approved', 'changes'], neededBy: 'soon', soonLabel: null,
  secretSlot: null, recommended: 0, recommendedWhy: 'Listed first in the flow; ccrc does not judge this step, you do.',
  operatorClass: 'O8', classProof: 'flow 1 v1 step gate-a', ...over,
});
const row = (over: Partial<FlowEntryRow> = {}): FlowEntryRow => ({
  program: 'prog-a', flowId: 1, version: 1, blockId: 'report', outcome: 'done', nextBlock: 'gate-a', wouldSend: 'raise approval gate-a',
  byId: 'lane-a', at: NOW, evidence: null, clientKey: 'k1', ...over,
});
const count = (s: CoordStore, t: string): number => (s.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

describe('a raise write: the item and the outcome row in one transaction', () => {
  it('writes one decide item (class O8) and one outcome row whose gateItemId is the item', () => {
    const s = mk();
    const w = s.recordFlowEntry(row(), { kind: 'raise', item: item() });
    expect(w.kind).toBe('written');
    if (w.kind !== 'written') return;
    const items = s.db.prepare('SELECT id, kind, operatorClass FROM operator_items').all() as { id: number; kind: string; operatorClass: string }[];
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'decide', operatorClass: 'O8' });
    expect(w.entered).toBe(enteredRaised(items[0]!.id));
    expect(w.entered).toBe(`raised approval item ${items[0]!.id}`);
    expect(s.db.prepare('SELECT entry, gateItemId FROM flow_outcomes').all()).toEqual([{ entry: w.entered, gateItemId: items[0]!.id }]);
  });

  it('a forced throw in the item insert leaves neither row', () => {
    const s = mk();
    expect(() => s.recordFlowEntry(row(), { kind: 'raise', item: item({ options: ['only'] }) })).toThrow(RangeError);
    expect(count(s, 'operator_items')).toBe(0);
    expect(count(s, 'flow_outcomes')).toBe(0);
    // A database-level throw after the check: a trigger refuses the insert.
    s.db.exec("CREATE TRIGGER refuse_item BEFORE INSERT ON operator_items BEGIN SELECT RAISE(ABORT, 'refused'); END");
    expect(() => s.recordFlowEntry(row(), { kind: 'raise', item: item() })).toThrow(/refused/);
    expect(count(s, 'operator_items')).toBe(0);
    expect(count(s, 'flow_outcomes')).toBe(0);
  });

  it('a keyed repeat answers repeat and raises nothing', () => {
    const s = mk();
    const first = s.recordFlowEntry(row(), { kind: 'raise', item: item() });
    const again = s.recordFlowEntry(row(), { kind: 'raise', item: item() });
    expect(first.kind).toBe('written');
    expect(again).toMatchObject({ kind: 'repeat' });
    expect(count(s, 'operator_items')).toBe(1);
    expect(count(s, 'flow_outcomes')).toBe(1);
    expect(s.recordFlowEntry(row({ outcome: 'other' }), { kind: 'raise', item: item() }).kind).toBe('conflict');
    expect(count(s, 'operator_items')).toBe(1);
  });

  it('recordFlowEntryInTx joins the caller’s transaction and refuses without one', () => {
    const s = mk();
    expect(() => s.recordFlowEntryInTx(row(), { kind: 'record', entered: 'shadow' })).toThrow(/no transaction/);
    expect(() => tx(s.db, () => {
      s.recordFlowEntryInTx(row(), { kind: 'raise', item: item() });
      throw new Error('after');
    })).toThrow('after');
    expect(count(s, 'operator_items')).toBe(0);
    expect(count(s, 'flow_outcomes')).toBe(0);
  });
});

describe('the gate of an item, and the open gate items', () => {
  it('flowGateOfItem answers the gate for the raised item and null for another', () => {
    const s = mk();
    const w = s.recordFlowEntry(row({ version: 3, flowId: 7 }), { kind: 'raise', item: item() });
    if (w.kind !== 'written') throw new Error('not written');
    const id = (s.db.prepare('SELECT gateItemId AS g FROM flow_outcomes').get() as { g: number }).g;
    expect(s.flowGateOfItem(id)).toEqual({ ok: true, value: { program: 'prog-a', flowId: 7, version: 3, blockId: 'gate-a' } });
    expect(s.flowGateOfItem(id + 100)).toEqual({ ok: true, value: null });
  });

  it('openGateItems lists the item while open, and not once dismissed', () => {
    const s = mk();
    s.recordFlowEntry(row(), { kind: 'raise', item: item() });
    const id = (s.db.prepare('SELECT gateItemId AS g FROM flow_outcomes').get() as { g: number }).g;
    const read = () => s.flowEntryFacts('prog-a');
    expect(read()).toMatchObject({ ok: true, value: { openGateItems: [{ blockId: 'gate-a', itemId: id }] } });
    const moved = s.moveItem(id, 'dismiss', 'operator', {}, NOW + 1, { programmeHasOpenRun: false });
    expect(moved.ok).toBe(true);
    expect(read()).toMatchObject({ ok: true, value: { openGateItems: [] } });
  });
});

describe('tickWithMail’s flow write', () => {
  it('runs inside the tick’s transaction after queue, and a throw rolls the tick back', () => {
    const s = mk();
    const id = s.raiseItem(item(), NOW);
    const order: string[] = [];
    const r = s.tickWithMail(id, 'approved', NOW + 1, () => { order.push('queue'); return 1; }, undefined, () => { order.push('flow'); });
    expect(r.ok).toBe(true);
    expect(order).toEqual(['queue', 'flow']);
    const id2 = s.raiseItem(item(), NOW);
    expect(() => s.tickWithMail(id2, 'approved', NOW + 1, () => 1, undefined, () => { throw new Error('flow failed'); })).toThrow('flow failed');
    expect(s.itemById(id2)?.state).toBe('open');
  });
});

describe('a raise write for a gate with an item still waiting (D-9713 in the one writer)', () => {
  it('records the row held `open-item <id>`, raises nothing, and links no item', () => {
    const s = mk();
    const first = s.recordFlowEntry(row(), { kind: 'raise', item: item() });
    if (first.kind !== 'written') throw new Error('first raise not written');
    const itemId = (s.db.prepare('SELECT id FROM operator_items').get() as { id: number }).id;
    const second = s.recordFlowEntry(row({ clientKey: 'k2' }), { kind: 'raise', item: item() });
    expect(second).toMatchObject({ kind: 'written', entered: `held open-item ${itemId}` });
    expect(count(s, 'operator_items')).toBe(1);
    expect(s.db.prepare('SELECT entry, gateItemId FROM flow_outcomes WHERE clientKey = ?').get('k2')).toEqual({ entry: `held open-item ${itemId}`, gateItemId: null });
  });
});
