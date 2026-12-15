// The canvas's pure reads (Kit wave 18, task 5): which programmes stand on which step of the draft.
import { describe, expect, it } from 'vitest';
import { skeletonFlowDoc, type FlowProgrammeRow } from '../../shared/flows';
import type { FlowBlock, FlowDoc } from '../../shared/flows';
import { STEP_H, STEP_W, blockAt, livePositionsOf, outcomeHandles } from '../src/flows/flowCanvas';

const row = (slug: string, position: unknown): FlowProgrammeRow =>
  ({ slug, title: `Programme ${slug.toUpperCase()}`, version: 1, position }) as FlowProgrammeRow;
const at = (blockId: string | null) => ({ blockId, blockTitle: null, why: 'because' });

describe('livePositionsOf', () => {
  const doc = skeletonFlowDoc('Mine');

  it('keeps the step size the diagram draws', () => {
    expect([STEP_W, STEP_H]).toEqual([176, 64]);
  });

  it('groups two programmes on one step, in the rows order', () => {
    const here = livePositionsOf([row('a', at('dispatch')), row('b', at('verify')), row('c', at('dispatch'))], doc);
    expect([...here.keys()].sort()).toEqual(['dispatch', 'verify']);
    expect(here.get('dispatch')).toEqual({ titles: ['Programme A', 'Programme C'], ended: false });
    expect(here.get('verify')).toEqual({ titles: ['Programme B'], ended: false });
  });

  it('skips a missing position, a null position, a null block and a block the draft has not got, without a throw', () => {
    const here = livePositionsOf([
      row('a', undefined), row('b', null), row('c', at(null)), row('d', at('gone-from-the-draft')), row('e', at('review')),
    ], doc);
    expect([...here.keys()]).toEqual(['review']);
    expect(here.get('review')?.titles).toEqual(['Programme E']);
  });

  it('marks the programme-end step ended, and no other', () => {
    const here = livePositionsOf([row('a', at('end')), row('b', at('close-wave'))], doc);
    expect(here.get('end')).toEqual({ titles: ['Programme A'], ended: true });
    expect(here.get('close-wave')?.ended).toBe(false);
  });

  it('says nothing for no rows', () => {
    expect(livePositionsOf([], doc).size).toBe(0);
  });
});

// Kit wave 18, task 6: the connection's hit test and the outcome handles' places, both from the blocks' own stored geometry.
const blockOf = (id: string, x: number, y: number, outcomes: string[] = ['go']): FlowBlock =>
  ({ id, kind: 'instruction', title: id, role: 'worker', outcomes, at: { x, y } });
const docOf = (...blocks: FlowBlock[]): FlowDoc => ({ ...skeletonFlowDoc('Mine'), blocks, edges: [] });

describe('blockAt', () => {
  it('finds the topmost of two overlapping blocks: the last in the document', () => {
    const doc = docOf(blockOf('under', 0, 0), blockOf('over', 100, 20));
    expect(blockAt(doc, { x: 50, y: 30 })).toBe('under');
    expect(blockAt(doc, { x: 150, y: 40 })).toBe('over');
    expect(blockAt(doc, { x: 120, y: 40 }), 'inside both').toBe('over');
  });

  it('holds a point on any edge or corner of the box', () => {
    const doc = docOf(blockOf('a', 10, 20));
    for (const p of [{ x: 10, y: 20 }, { x: 10 + STEP_W, y: 20 + STEP_H }, { x: 10, y: 20 + STEP_H }, { x: 10 + STEP_W, y: 20 }, { x: 60, y: 20 }]) {
      expect(blockAt(doc, p), JSON.stringify(p)).toBe('a');
    }
  });

  it('finds none in a gap, just outside an edge, or in an empty document', () => {
    const doc = docOf(blockOf('a', 0, 0), blockOf('b', 300, 0));
    expect(blockAt(doc, { x: 200, y: 30 }), 'the gap').toBeNull();
    expect(blockAt(doc, { x: STEP_W + 0.5, y: 30 })).toBeNull();
    expect(blockAt(doc, { x: 30, y: STEP_H + 0.5 })).toBeNull();
    expect(blockAt(doc, { x: -0.5, y: 30 })).toBeNull();
    expect(blockAt(docOf(), { x: 0, y: 0 })).toBeNull();
  });
});

describe('outcomeHandles', () => {
  const outcomes = (n: number): string[] => Array.from({ length: n }, (_v, i) => `o${i}`);

  it('puts one handle on the bottom edge, 16 px in from the right', () => {
    expect(outcomeHandles(blockOf('a', 500, 500, ['go']))).toEqual([{ outcome: 'go', x: STEP_W - 16, y: STEP_H }]);
  });

  it('puts two 28 px apart, the first at the right, in the outcomes order', () => {
    expect(outcomeHandles(blockOf('a', 0, 0, ['yes', 'no']))).toEqual([
      { outcome: 'yes', x: STEP_W - 16, y: STEP_H }, { outcome: 'no', x: STEP_W - 16 - 28, y: STEP_H },
    ]);
  });

  it('keeps 28 px apart up to six, and fits eight evenly between 16 and STEP_W - 16', () => {
    for (let n = 1; n <= 6; n++) {
      const xs = outcomeHandles(blockOf('a', 0, 0, outcomes(n))).map((h) => h.x);
      xs.slice(1).forEach((x, i) => expect(xs[i]! - x, `${n} outcomes`).toBe(28));
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(16);
    }
    const eight = outcomeHandles(blockOf('a', 0, 0, outcomes(8))).map((h) => h.x);
    expect(eight).toHaveLength(8);
    expect(eight[0]).toBe(STEP_W - 16);
    expect(eight[7]).toBe(16);
    const gaps = eight.slice(1).map((x, i) => eight[i]! - x);
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0]!, 9);
    expect(gaps[0]).toBeLessThan(28);
  });

  it('pins six at 28 apart, the last at STEP_W - 16 - 140, and seven at the shrunk gap of (STEP_W - 32) / 6 = 24, the last at 16', () => {
    const six = outcomeHandles(blockOf('a', 0, 0, outcomes(6))).map((h) => h.x);
    expect(six).toEqual([160, 132, 104, 76, 48, 20]);
    expect(six[5]).toBe(STEP_W - 16 - 140);
    const seven = outcomeHandles(blockOf('a', 0, 0, outcomes(7))).map((h) => h.x);
    expect((STEP_W - 32) / 6).toBe(24);
    expect(seven).toEqual([160, 136, 112, 88, 64, 40, 16]);
    expect(seven[0]).toBe(STEP_W - 16);
    expect(seven[6]).toBe(16);
  });

  it('draws none for a step with no outcome', () => {
    expect(outcomeHandles(blockOf('end', 0, 0, []))).toEqual([]);
  });
});
