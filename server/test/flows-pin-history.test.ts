// Kit wave 17, task 2 (plan 2026-12-15-kit-flows-move-vn, Decision 1, D-9752): the flow pin becomes a history. The programme
// row's `flowId`/`flowVersion` stay its FIRST pin; the operator's moves append to `flow_pin_moves`, and the current pin is the
// newest move's `toVersion`, else the first pin. A real `CoordStore` on a fixture coord.db; neutral names only.
import { afterEach, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { RaiseItemInput } from '../src/coord/ledgersStore.js';
import { recordFlowMove, recordFlowMoveInTx, type FlowEntryMailPort, type FlowEntryRow, type FlowMoveWriteRow } from '../src/flows/flowsStore.js';
import { FLOW_MOVE_SUBJECT, skeletonFlowDoc } from '../../shared/flows.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const mk = (): { s: CoordStore; flowId: number } => {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-pin-history-'), 'coord.db')));
  const doc = skeletonFlowDoc('Mine');
  const flowId = s.createFlow(doc, null, 1);
  for (let i = 0; i < 4; i++) expect(s.publishFlow(flowId, doc, 2 + i)).toMatchObject({ ok: true });
  s.db.prepare("INSERT INTO programs (slug, title, createdAt, state, flowId, flowVersion) VALUES ('programme-a', 'Programme A', 1, 'active', ?, 1)").run(flowId);
  return { s, flowId };
};
const move = (flowId: number, from: number, to: number, over: Partial<FlowMoveWriteRow> = {}): FlowMoveWriteRow => ({
  program: 'programme-a', flowId, fromVersion: from, toVersion: to, fromBlock: 'plan', toBlock: 'plan', picked: false,
  byId: 'operator', at: NOW, ...over,
});
const count = (s: CoordStore, sql: string): number => (s.db.prepare(sql).get() as { n: number }).n;
const moves = (s: CoordStore): number => count(s, 'SELECT COUNT(*) AS n FROM flow_pin_moves');
const moveMail = (s: CoordStore): number => count(s, `SELECT COUNT(*) AS n FROM mail WHERE subject = '${FLOW_MOVE_SUBJECT}'`);
const notice = { toId: 'lane-a-coord', body: 'The flow moved from version 1 to version 3.' };

describe('the pin as a history', () => {
  it('a move v1 to v3: the current pin is v3, the programme row still reads v1, and the list shows it', () => {
    const { s, flowId } = mk();
    expect(s.recordFlowMove(move(flowId, 1, 3), null)).toMatchObject({ kind: 'written', noticeMailId: null });
    expect(s.readProgrammeFlowPin('programme-a')).toEqual({ flowId, version: 3 });
    const facts = s.flowProgrammes(flowId);
    expect(facts).toMatchObject({ ok: true });
    if (facts.ok) expect(facts.value.map((f) => [f.slug, f.version])).toEqual([['programme-a', 3]]);
    const list = s.readFlowMoves('programme-a');
    expect(list).toMatchObject({ ok: true });
    if (list.ok) expect(list.value).toEqual([{ id: 1, program: 'programme-a', flowId, fromVersion: 1, toVersion: 3, fromBlock: 'plan',
      toBlock: 'plan', picked: false, byId: 'operator', at: NOW, noticeMailId: null }]);
    expect(s.db.prepare('SELECT flowVersion FROM programs WHERE slug = ?').get('programme-a')).toEqual({ flowVersion: 1 });
    expect(s.flowPinnedBy(flowId)).toBe(1);
  });

  it('a second move v3 to v4 keeps both rows, oldest first, and the current pin is v4', () => {
    const { s, flowId } = mk();
    s.recordFlowMove(move(flowId, 1, 3, { picked: true }), null);
    expect(s.recordFlowMove(move(flowId, 3, 4), null)).toMatchObject({ kind: 'written' });
    const list = s.readFlowMoves('programme-a');
    if (!list.ok) throw new Error(list.detail);
    expect(list.value.map((m) => [m.fromVersion, m.toVersion, m.picked])).toEqual([[1, 3, true], [3, 4, false]]);
    expect(s.readProgrammeFlowPin('programme-a')).toEqual({ flowId, version: 4 });
    expect(s.db.prepare("SELECT flowVersion FROM programs WHERE slug = 'programme-a'").get()).toEqual({ flowVersion: 1 });
  });

  it('a programme that never moved reads its first pin, and an unknown one reads null', () => {
    const { s, flowId } = mk();
    expect(s.readProgrammeFlowPin('programme-a')).toEqual({ flowId, version: 1 });
    expect(s.readProgrammeFlowPin('programme-z')).toBeNull();
  });
});

describe('the write refuses, and writes nothing', () => {
  it('superseded when the current pin is not fromVersion, or the programme is another flow’s or absent', () => {
    const { s, flowId } = mk();
    s.recordFlowMove(move(flowId, 1, 3), null);
    const stale = s.recordFlowMove(move(flowId, 1, 4), notice);
    expect(stale).toMatchObject({ kind: 'superseded' });
    expect(s.recordFlowMove(move(flowId + 9, 3, 4), notice)).toMatchObject({ kind: 'superseded' });
    expect(s.recordFlowMove(move(flowId, 3, 4, { program: 'programme-z' }), notice)).toMatchObject({ kind: 'superseded' });
    expect(moves(s)).toBe(1);
    expect(moveMail(s)).toBe(0);
  });

  it('held when the programme has an open gate item, with the item, its step and the version', () => {
    const { s, flowId } = mk();
    const item: RaiseItemInput = {
      program: 'programme-a', runId: null, raisedBy: 'ccrc', kind: 'decide', title: 'Approve the plan (programme-a)', why: 'The flow asks.',
      how: ['approved: leads to build', 'changes: leads to plan'], options: ['approved', 'changes'], neededBy: 'soon', soonLabel: null,
      secretSlot: null, recommended: 0, recommendedWhy: 'Listed first in the flow.', operatorClass: 'O8', classProof: 'flow 1 v1 step gate-a',
    };
    const row: FlowEntryRow = { program: 'programme-a', flowId, version: 1, blockId: 'report', outcome: 'done', nextBlock: 'gate-a',
      wouldSend: 'raise approval gate-a', byId: 'lane-a', at: NOW, evidence: null, clientKey: 'k1' };
    const w = s.recordFlowEntry(row, { kind: 'raise', item });
    expect(w.kind).toBe('written');
    const held = s.recordFlowMove(move(flowId, 1, 3), notice);
    expect(held).toMatchObject({ kind: 'held', blockId: 'gate-a', version: 1 });
    expect(held.kind === 'held' && held.itemId).toBeGreaterThan(0);
    expect(moves(s)).toBe(0);
    expect(moveMail(s)).toBe(0);
    expect(s.readProgrammeFlowPin('programme-a')).toEqual({ flowId, version: 1 });
  });

  it('refuses without an open transaction', () => {
    const { s, flowId } = mk();
    expect(() => recordFlowMoveInTx(s.db, s, move(flowId, 1, 3), null)).toThrow(/no transaction/);
  });
});

describe('the notice rides the move’s transaction', () => {
  it('a notice queues one mail and the row records its id', () => {
    const { s, flowId } = mk();
    const w = s.recordFlowMove(move(flowId, 1, 3), notice);
    expect(w.kind).toBe('written');
    if (w.kind !== 'written') return;
    expect(w.noticeMailId).not.toBeNull();
    expect(moveMail(s)).toBe(1);
    const mail = s.db.prepare('SELECT id, fromId, toId, runId, kind, subject FROM mail WHERE subject = ?').get(FLOW_MOVE_SUBJECT);
    expect(mail).toEqual({ id: w.noticeMailId, fromId: 'operator', toId: 'lane-a-coord', runId: null, kind: 'status', subject: FLOW_MOVE_SUBJECT });
    expect(s.db.prepare('SELECT noticeMailId FROM flow_pin_moves').get()).toEqual({ noticeMailId: w.noticeMailId });
  });

  it('a throw in the mail insert leaves no move row', () => {
    const { s, flowId } = mk();
    const port: FlowEntryMailPort = {
      insertMail: () => { throw new Error('mail refused'); },
      queueDelivery: s.queueDelivery.bind(s), setDeliveryEnvelope: s.setDeliveryEnvelope.bind(s),
    };
    expect(() => recordFlowMove(s.db, port, move(flowId, 1, 3), notice)).toThrow(/mail refused/);
    expect(moves(s)).toBe(0);
    expect(moveMail(s)).toBe(0);
  });

  it('a move row the CHECK refuses leaves no mail', () => {
    const { s, flowId } = mk();
    s.recordFlowMove(move(flowId, 1, 3), null);
    expect(() => s.recordFlowMove(move(flowId, 3, 2), notice)).toThrow(/CHECK/);
    expect(moves(s)).toBe(1);
    expect(moveMail(s)).toBe(0);
  });

  it('the CHECK refuses toVersion <= fromVersion', () => {
    const { s, flowId } = mk();
    expect(() => s.recordFlowMove(move(flowId, 1, 1), null)).toThrow(/CHECK/);
    expect(moves(s)).toBe(0);
  });
});

describe('who names flowVersion: the pin’s one spelling', () => {
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
  const namesFlowVersion = (text: string): boolean => /\bflowVersion\b/.test(text);
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });

  it('only the schema, the pin SQL and the flows store hold it', () => {
    const holders = walk(SRC).filter((f) => namesFlowVersion(readFileSync(f, 'utf8')))
      .map((f) => path.relative(path.dirname(SRC), f).split(path.sep).join('/')).sort();
    expect(holders).toEqual(['src/coord/schema.ts', 'src/flows/flowPinSql.ts', 'src/flows/flowsStore.ts']);
  });

  it('CONTROL: the scanner sees a planted string, and not a longer or a prefixed name', () => {
    expect(namesFlowVersion('SELECT flowVersion FROM programs')).toBe(true);
    expect(namesFlowVersion('SELECT flowVersions2 FROM programs')).toBe(false);
    expect(namesFlowVersion('SELECT myflowVersion FROM programs')).toBe(false);
  });
});
