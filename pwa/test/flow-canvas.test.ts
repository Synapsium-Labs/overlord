// The canvas's pure reads (Kit wave 18, task 5): which programmes stand on which step of the draft.
import { describe, expect, it } from 'vitest';
import { skeletonFlowDoc, type FlowProgrammeRow } from '../../shared/flows';
import type { FlowBlock, FlowDoc } from '../../shared/flows';
import {
  HANDLE_HIT_R, STEP_H, STEP_W, blockAt, escapeEnds, linkRelease, livePositionsOf, outcomeHandles, pressMeans, readProgrammes, toDiagram, wireLive,
  type FlowProgrammesView,
} from '../src/flows/flowCanvas';
import { FLOW_PROGRAMMES_BAD_ROW, FLOW_PROGRAMMES_NO_LIST, failWord } from '../src/flows/flowWords';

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

// Kit wave 18, fix round 1 (R1): where the pointer is, what a release means, and the decisions that left the component.
describe('toDiagram', () => {
  it('is the client point less the svg box origin', () => {
    expect(toDiagram({ left: 40, top: 70 }, { x: 240, y: 170 })).toEqual({ x: 200, y: 100 });
    expect(toDiagram({ left: 0, top: 0 }, { x: 5, y: 6 })).toEqual({ x: 5, y: 6 });
    expect(toDiagram({ left: -30, top: 12 }, { x: 0, y: 0 })).toEqual({ x: 30, y: -12 });
  });
});

describe('linkRelease', () => {
  // `a` stands at (0, 0): its handle is on its bottom edge at (160, 64), inside the step's own box edge. `b` is to the right.
  const doc = docOf(blockOf('a', 0, 0), blockOf('b', 300, 0));
  const handle = { x: STEP_W - 16, y: STEP_H };
  // Fix round 2 (F1): a release is also a press within the pointer's slop of where it went down. These cases press at the
  // handle's centre unless they say otherwise, with the mouse's slop of 4.
  const SLOP = 4;

  it('keeps the hit circle at 12 px', () => {
    expect(HANDLE_HIT_R).toBe(12);
  });

  it('is a press inside the handle circle, and exactly on it', () => {
    expect(linkRelease(doc, handle, handle, handle, SLOP)).toEqual({ kind: 'press' });
    expect(linkRelease(doc, handle, handle, { x: handle.x - 8, y: handle.y }, SLOP)).toEqual({ kind: 'press' });
    expect(linkRelease(doc, handle, handle, { x: handle.x, y: handle.y - HANDLE_HIT_R }, SLOP), 'on the circle, over the step body').toEqual({ kind: 'press' });
    expect(linkRelease(doc, handle, handle, { x: handle.x + HANDLE_HIT_R, y: handle.y }, SLOP)).toEqual({ kind: 'press' });
  });

  it('is a missed release past the circle over no step', () => {
    expect(linkRelease(doc, handle, handle, { x: handle.x, y: handle.y + HANDLE_HIT_R + 1 }, SLOP)).toEqual({ kind: 'missed' });
    expect(linkRelease(doc, handle, handle, { x: 250, y: 30 }, SLOP)).toEqual({ kind: 'missed' });
  });

  it('connects to another step under the pointer', () => {
    expect(linkRelease(doc, handle, handle, { x: 388, y: 32 }, SLOP)).toEqual({ kind: 'connect', to: 'b' });
  });

  it('connects to its own step from its body, past the circle: a deliberate loop', () => {
    expect(linkRelease(doc, handle, handle, { x: 88, y: 32 }, SLOP)).toEqual({ kind: 'connect', to: 'a' });
    expect(linkRelease(doc, handle, handle, { x: handle.x, y: handle.y - HANDLE_HIT_R - 1 }, SLOP)).toEqual({ kind: 'connect', to: 'a' });
  });

  describe('an off-centre press that slides a little further into its own step (Kit wave 18, fix round 2: F1)', () => {
    // Pressed 10 px above the centre: inside the circle, over the step's own body (y 54, the body runs to 64).
    const press = { x: handle.x, y: handle.y - 10 };

    it('is a press when the release stays within the slop of the press: 3 px further up, 13 from the centre, slop 4', () => {
      expect(linkRelease(doc, handle, press, { x: press.x, y: press.y - 3 }, 4)).toEqual({ kind: 'press' });
    });

    it('is a press for a finger: 5 px further up, 15 from the centre, slop 10', () => {
      expect(linkRelease(doc, handle, press, { x: press.x, y: press.y - 5 }, 10)).toEqual({ kind: 'press' });
    });

    it('the slop is strict: 4 px further up with a slop of 4 is no press, and over the body it connects its own step', () => {
      expect(linkRelease(doc, handle, press, { x: press.x, y: press.y - 4 }, 4)).toEqual({ kind: 'connect', to: 'a' });
    });

    it('a centre press released at its own step\'s centre, far beyond both, connects its own step', () => {
      expect(linkRelease(doc, handle, handle, { x: 88, y: 32 }, 10)).toEqual({ kind: 'connect', to: 'a' });
    });

    it('a release beyond both over empty canvas is missed', () => {
      expect(linkRelease(doc, handle, press, { x: 250, y: 30 }, 10)).toEqual({ kind: 'missed' });
      expect(linkRelease(doc, handle, press, { x: press.x, y: press.y + 30 }, 10)).toEqual({ kind: 'missed' });
    });
  });
});

describe('escapeEnds', () => {
  const doc = docOf(blockOf('a', 0, 0, ['go', 'stop']));
  const live = { block: 'a', outcome: 'go' };
  const gone = { block: 'a', outcome: 'gone' };

  it('is false for no wire and no link', () => {
    expect(escapeEnds(doc, null, null)).toBe(false);
  });

  it('is true for a live wire', () => {
    expect(escapeEnds(doc, live, null)).toBe(true);
  });

  it('is false for a wire whose outcome is gone: a wire that is merely set is not a connection', () => {
    expect(escapeEnds(doc, gone, null)).toBe(false);
    expect(escapeEnds(doc, { block: 'gone', outcome: 'go' }, null)).toBe(false);
  });

  it('is true for a live link not off, false for an off one, and false for a dead one not off', () => {
    expect(escapeEnds(doc, null, { ...live, off: false })).toBe(true);
    expect(escapeEnds(doc, null, { ...live, off: true })).toBe(false);
    expect(escapeEnds(doc, null, { ...gone, off: false })).toBe(false);
  });
});

describe('wireLive', () => {
  const doc = docOf(blockOf('a', 0, 0, ['go', 'stop']));

  it('is true for an outcome the draft has', () => {
    expect(wireLive(doc, { block: 'a', outcome: 'go' })).toBe(true);
    expect(wireLive(doc, { block: 'a', outcome: 'stop' })).toBe(true);
  });

  it('is false for no wire, a step that is gone and an outcome it no longer has', () => {
    expect(wireLive(doc, null)).toBe(false);
    expect(wireLive(doc, { block: 'gone', outcome: 'go' })).toBe(false);
    expect(wireLive(doc, { block: 'a', outcome: 'gone' })).toBe(false);
  });
});

describe('pressMeans', () => {
  it('connects the waiting wire to the pressed step', () => {
    const wire = { block: 'a', outcome: 'go' };
    expect(pressMeans(wire, 'b')).toEqual({ kind: 'connect', wire, to: 'b' });
    expect(pressMeans(wire, 'a')).toEqual({ kind: 'connect', wire, to: 'a' });
  });

  it('selects the pressed step when nothing waits', () => {
    expect(pressMeans(null, 'b')).toEqual({ kind: 'select', id: 'b' });
  });
});

describe('readProgrammes', () => {
  const good = [{ slug: 'a', title: 'A', version: 1 }, { slug: 'b', title: 'B', version: 2 }];
  const loading: FlowProgrammesView = { rows: 'loading', stale: null };
  const held: FlowProgrammesView = { rows: good as unknown as FlowProgrammeRow[], stale: null };

  it('replaces the rows with a good list and clears the stale word', () => {
    expect(readProgrammes({ rows: held.rows, stale: 'old trouble' }, { ok: true, raw: { programmes: [{ slug: 'c' }] } })).toEqual({ rows: [{ slug: 'c' }], stale: null });
    expect(readProgrammes(loading, { ok: true, raw: { programmes: [] } })).toEqual({ rows: [], stale: null });
  });

  it('reads an answer with no list as a failed read: the first one is the rows\' own failure', () => {
    const failed = { rows: { failed: failWord(new Error(FLOW_PROGRAMMES_NO_LIST)) }, stale: null };
    expect(readProgrammes(loading, { ok: true, raw: {} })).toEqual(failed);
    expect(readProgrammes(loading, { ok: true, raw: null })).toEqual(failed);
    expect(readProgrammes(loading, { ok: true, raw: { programmes: 'none' } })).toEqual(failed);
  });

  it('keeps the rows after a failure that follows a good read, and says why they may be old', () => {
    const e = new Error('offline');
    expect(readProgrammes(held, { ok: false, err: e })).toEqual({ rows: held.rows, stale: failWord(e) });
    expect(readProgrammes(held, { ok: true, raw: {} })).toEqual({ rows: held.rows, stale: failWord(new Error(FLOW_PROGRAMMES_NO_LIST)) });
  });

  it('says a first failure as the rows\' own failure', () => {
    const e = new Error('offline');
    expect(readProgrammes(loading, { ok: false, err: e })).toEqual({ rows: { failed: failWord(e) }, stale: null });
    const was: FlowProgrammesView = { rows: { failed: 'earlier' }, stale: null };
    expect(readProgrammes(was, { ok: false, err: e })).toEqual({ rows: { failed: failWord(e) }, stale: null });
  });

  it('reads a list holding anything but an object as a failed read, never a throw (F3)', () => {
    const bad = { rows: { failed: failWord(new Error(FLOW_PROGRAMMES_BAD_ROW)) }, stale: null };
    for (const entry of [null, 3, 'text', ['a'], undefined, true]) {
      const raw = { programmes: [{ slug: 'a' }, entry] };
      expect(() => readProgrammes(loading, { ok: true, raw }), JSON.stringify(entry)).not.toThrow();
      expect(readProgrammes(loading, { ok: true, raw }), JSON.stringify(entry)).toEqual(bad);
      expect(readProgrammes(held, { ok: true, raw }), JSON.stringify(entry)).toEqual({ rows: held.rows, stale: bad.rows.failed });
    }
  });
});
