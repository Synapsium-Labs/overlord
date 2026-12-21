// Kit wave 16, task 1 (plan 2026-12-14-kit-flows-w4b-gates, Decision 2): the approval gate's L1 deciders. `approvalItemOf`
// builds the operator's item, `decideGatePass` reads the operator's answer. Pure: no store, no clock.
import { describe, expect, it } from 'vitest';
import { ANSWER_NOTE_JOIN, ITEM_OPTIONS_MAX, ITEM_TITLE_MAX, answerChoiceOf, recommendationOf } from '../../shared/ledgers.js';
import type { FlowBlock, FlowDoc } from '../../shared/flows.js';
import { approvalItemOf, decideGatePass, gateItemNotOpenDetail, gateTickKey } from '../src/flows/gatePass.js';
import { decideEntry, type FlowEntryInput } from '../src/flows/entry.js';
import { decideOutcome, wouldSendOf } from '../src/flows/outcome.js';

const at = { x: 0, y: 0 };
const instruction = (id: string): FlowBlock => ({ id, kind: 'instruction', title: id, role: 'coordinator', prompt: 'Go.', outcomes: ['done'], at });
const gate = (id: string, outcomes: string[]): FlowBlock =>
  ({ id, kind: 'gate', title: `Gate ${id}`, role: 'operator', gate: { kind: 'approval' }, outcomes, at });

/** A flow whose approval gate `g` has `outcomes`, each leading to its own instruction block `to-<outcome>`. */
const docOf = (outcomes: string[]): FlowDoc => ({
  schema: 1, title: 'fixture', start: 'g',
  blocks: [gate('g', outcomes), instruction('plain'), ...outcomes.map((o) => instruction(`to-${o}`))],
  edges: outcomes.map((o) => ({ from: 'g', outcome: o, to: `to-${o}` })),
});
const args = (d: FlowDoc, runId: number | null = 12) =>
  ({ doc: d, block: d.blocks[0]!, flowId: 7, version: 3, slug: 'prog-a', runId });

// Kit wave 17, M1 (review 6027): the sentence a coordinator's refused confirm, return or withdraw gets is decided by the
// item's CURRENT state, so "the operator answered it" is never said of an item still open.
describe('gateItemNotOpenDetail (M1)', () => {
  it('an open gate item: the operator answers it, and it settles on their answer', () => {
    expect(gateItemNotOpenDetail('open', 4, 'confirmed')).toBe(
      "item 4 is an approval gate's: the operator answers it, and it settles on their answer, so it cannot be confirmed from here (D-9735)");
  });
  it('a done gate item: the operator answered it, and it settled on their answer', () => {
    expect(gateItemNotOpenDetail('done', 4, 'withdrawn')).toBe(
      "item 4 is an approval gate's: the operator answered it, and it settled on their answer, so it cannot be withdrawn from here (D-9735)");
  });
  it('a withdrawn and a dismissed item have no gate sentence: the door sends its generic one', () => {
    expect(gateItemNotOpenDetail('withdrawn', 4, 'returned')).toBeNull();
    expect(gateItemNotOpenDetail('dismissed', 4, 'returned')).toBeNull();
  });
  it('a checking item has none either', () => {
    expect(gateItemNotOpenDetail('checking', 4, 'returned')).toBeNull();
  });
});

describe('approvalItemOf (Decision 2)', () => {
  it('two outcomes: a decide item with the outcomes as options, O8, a recommendation, no action', () => {
    const d = docOf(['approved', 'changes']);
    const item = approvalItemOf(args(d));
    expect(item).toMatchObject({
      program: 'prog-a', runId: 12, raisedBy: 'ccrc', kind: 'decide', options: ['approved', 'changes'], neededBy: 'soon',
      operatorClass: 'O8', classProof: 'The operator reserved this choice by writing the approval gate "Gate g" into flow 7 version 3 (step g).',
      recommended: 0, recommendedWhy: 'Listed first in the flow; ccrc does not judge this step, you do.',
    });
    expect(item.title).toBe('Gate g (prog-a)');
    expect(item.action ?? null).toBeNull();
    expect(item.why).toContain('flow 7');
    expect(item.why).toContain('version 3');
    expect(item.why).toContain('g');
    expect(item.how).toHaveLength(3);
    expect(item.how[0]).toContain('approved');
    expect(item.how[0]).toContain('to-approved');
    expect(item.how[2]).toBe('ccrc records your choice on the Flows page and tells the coordinator.');
    expect(recommendationOf(item)).toEqual({ index: 0, why: 'Listed first in the flow; ccrc does not judge this step, you do.' });
  });
  it('six outcomes is the most a decide item holds', () => {
    const six = Array.from({ length: ITEM_OPTIONS_MAX }, (_, i) => `o${i}`);
    expect(approvalItemOf(args(docOf(six)))).toMatchObject({ kind: 'decide', options: six });
  });
  it('one outcome: a do item with no options and no recommendation, same class and proof', () => {
    const item = approvalItemOf(args(docOf(['approved']), null));
    expect(item).toMatchObject({ kind: 'do', options: null, runId: null, operatorClass: 'O8',
      classProof: 'The operator reserved this choice by writing the approval gate "Gate g" into flow 7 version 3 (step g).' });
    expect(item.recommended ?? null).toBeNull();
    expect(item.recommendedWhy ?? null).toBeNull();
    expect(item.how).toHaveLength(2);
    expect(item.how[0]).toContain('to-approved');
  });
  it('more than six outcomes, or none, throws RangeError: the caller holds those', () => {
    const seven = Array.from({ length: ITEM_OPTIONS_MAX + 1 }, (_, i) => `o${i}`);
    expect(() => approvalItemOf(args(docOf(seven)))).toThrow(RangeError);
    expect(() => approvalItemOf(args(docOf([])))).toThrow(RangeError);
  });
  it('a block that is not an approval gate throws', () => {
    const d = docOf(['approved']);
    expect(() => approvalItemOf({ ...args(d), block: d.blocks[1]! })).toThrow(RangeError);
  });
});

describe('the item title\'s cut and the tick\'s key (Kit wave 16, final review M2 and M3)', () => {
  it('a title past ITEM_TITLE_MAX is cut by code points: an emoji at the cut is whole or gone, never half', () => {
    const d = docOf(['approved', 'changes']);
    const block = { ...gate('g', ['approved', 'changes']), title: `${'x'.repeat(129)}${'😀'.repeat(20)}` };
    const item = approvalItemOf({ ...args(d), block });
    expect([...item.title]).toHaveLength(ITEM_TITLE_MAX);
    expect(item.title).toBe(`${'x'.repeat(129)}${'😀'.repeat(11)}`);
  });
  it('the tick\'s key is outside the coordinator key grammar, so no report can take it first', () => {
    const d = docOf(['approved']);
    const report = (key: string) => decideOutcome({ ok: true, doc: { ...d, blocks: [...d.blocks, instruction('src')],
      edges: [...d.edges, { from: 'src', outcome: 'done', to: 'plain' }] } }, true, { block: 'src', outcome: 'done', key }, {});
    expect(gateTickKey(12)).toBe('#gate-item-12');
    expect(report(gateTickKey(12))).toMatchObject({ ok: false, refusal: 'bad-request' });
    expect(report('gate-item-12')).toMatchObject({ ok: true });
  });
});

describe('decideGatePass (Decision 2)', () => {
  const d = docOf(['approved', 'changes']);
  it('an outcome of the gate passes with its edge\'s next', () => {
    expect(decideGatePass({ doc: d, blockId: 'g', answer: 'changes' })).toEqual({ ok: true, outcome: 'changes', next: 'to-changes' });
    expect(decideGatePass({ doc: d, blockId: 'g', answer: 'approved' })).toEqual({ ok: true, outcome: 'approved', next: 'to-approved' });
  });
  it('any other answer, or none, refuses and names the outcomes', () => {
    for (const answer of ['nope', '', null, 'Approved']) {
      expect(decideGatePass({ doc: d, blockId: 'g', answer }), String(answer)).toEqual({ ok: false, detail: 'answer one of: approved, changes' });
    }
  });
  it('a decide tap with a note passes by its choice (R10); the operator\'s own text still refuses', () => {
    expect(decideGatePass({ doc: d, blockId: 'g', answer: `approved${ANSWER_NOTE_JOIN}looks fine` })).toEqual({ ok: true, outcome: 'approved', next: 'to-approved' });
    expect(decideGatePass({ doc: d, blockId: 'g', answer: 'approved\n\nNote: looks fine' })).toMatchObject({ ok: true, outcome: 'approved' });
    expect(decideGatePass({ doc: d, blockId: 'g', answer: 'looks fine, go ahead' })).toEqual({ ok: false, detail: 'answer one of: approved, changes' });
    expect(decideGatePass({ doc: d, blockId: 'g', answer: `${ANSWER_NOTE_JOIN}approved` })).toMatchObject({ ok: false });
    expect(decideGatePass({ doc: d, blockId: 'g', answer: `nope${ANSWER_NOTE_JOIN}approved` })).toMatchObject({ ok: false });
  });
  it('answerChoiceOf reads the text before the first note join, else the whole answer', () => {
    expect(ANSWER_NOTE_JOIN).toBe('\n\nNote: ');
    expect(answerChoiceOf('approved')).toBe('approved');
    expect(answerChoiceOf(`approved${ANSWER_NOTE_JOIN}why`)).toBe('approved');
    expect(answerChoiceOf(`a${ANSWER_NOTE_JOIN}b${ANSWER_NOTE_JOIN}c`)).toBe('a');
    expect(answerChoiceOf('')).toBe('');
    expect(answerChoiceOf('Note: x')).toBe('Note: x');
  });
  it('a one-outcome gate passes its outcome on a null answer and on any note', () => {
    const one = docOf(['approved']);
    for (const answer of [null, '', 'looks good', 'approved', 'something else']) {
      expect(decideGatePass({ doc: one, blockId: 'g', answer }), String(answer)).toEqual({ ok: true, outcome: 'approved', next: 'to-approved' });
    }
  });
  it('a block that is not an approval gate, or is no block, refuses', () => {
    expect(decideGatePass({ doc: d, blockId: 'plain', answer: 'done' })).toMatchObject({ ok: false });
    expect(decideGatePass({ doc: d, blockId: 'nope', answer: 'done' })).toMatchObject({ ok: false });
    const pr: FlowDoc = { ...d, blocks: [...d.blocks, { id: 'pr', kind: 'gate', title: 'PR', role: 'coordinator', gate: { kind: 'pr-state', prState: 'merged' }, outcomes: ['yes'], at }] };
    expect(decideGatePass({ doc: pr, blockId: 'pr', answer: 'yes' })).toMatchObject({ ok: false });
  });
  it('an outcome with no edge refuses rather than throws', () => {
    const broken: FlowDoc = { ...d, edges: [] };
    expect(decideGatePass({ doc: broken, blockId: 'g', answer: 'approved' })).toMatchObject({ ok: false });
  });
});

describe('the outcome count at entry (ruling R1)', () => {
  const seven = Array.from({ length: ITEM_OPTIONS_MAX + 1 }, (_, i) => `o${i}`);
  const entry = (d: FlowDoc, live: boolean): FlowEntryInput => ({
    doc: d, next: 'g', flowId: 7, version: 3, reporter: 'coord-session', slug: 'prog-a', hasKey: true,
    prefixes: { worker: 'W', reviewer: 'R' },
    engine: live ? { live: true, facts: { works: [], reviews: [], openGateItems: [] } } : { live: false },
  });
  it('Live holds seven outcomes with no key needed, and Shadow\'s verdict says hold', () => {
    const d = docOf(seven);
    expect(decideEntry({ ...entry(d, true), hasKey: false })).toEqual({ entry: 'held', entered: 'held too-many-outcomes 7' });
    expect(wouldSendOf(d, 'g', {})).toBe('hold approval g outcomes=7');
  });
  it('the verdict lists the options for one to six outcomes', () => {
    expect(wouldSendOf(docOf(['approved']), 'g', {})).toBe('raise approval g options=approved');
    expect(wouldSendOf(docOf(['approved', 'changes']), 'g', {})).toBe('raise approval g options=approved,changes');
  });
  it('Live raises a one-outcome gate as a do item', () => {
    const d = decideEntry(entry(docOf(['approved']), true));
    expect(d).toMatchObject({ entry: 'raise', item: { kind: 'do', options: null } });
  });
});
