// The canvas's pure reads (Kit wave 18, task 5): which programmes stand on which step of the draft.
import { describe, expect, it } from 'vitest';
import { skeletonFlowDoc, type FlowProgrammeRow } from '../../shared/flows';
import { STEP_H, STEP_W, livePositionsOf } from '../src/flows/flowCanvas';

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
