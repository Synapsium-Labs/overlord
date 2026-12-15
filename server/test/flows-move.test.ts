// Kit wave 17 Task 3: the move's pure deciders, one case per rule (plan 2026-12-15-kit-flows-move-vn, Decisions 3 to 6).
import { describe, expect, it } from 'vitest';
import { skeletonFlowDoc, type FlowBlock, type FlowDoc, type FlowMovePreview, type FlowPosition } from '../../shared/flows.js';
import { decideMoveBody } from '../src/flows/doors.js';
import {
  currentFlowBlockOf, decideMove, flowMoveNoticeOf, flowMovePreviewOf, ledBlockOf, type MoveBody,
} from '../src/flows/move.js';

const inst = (id: string, title: string, prompt: string): FlowBlock =>
  ({ id, kind: 'instruction', title, role: 'worker', prompt, outcomes: ['done'], at: { x: 0, y: 0 } });
const withBlocks = (extra: FlowBlock[], drop: string[] = []): FlowDoc => {
  const d = skeletonFlowDoc('flow-a');
  return { ...d, blocks: [...d.blocks.filter((b) => !drop.includes(b.id)), ...extra] };
};
const pos = (blockId: string | null, why = 'run 1 is working (wave 1)'): FlowPosition => ({ blockId, blockTitle: null, why });

describe('ledBlockOf', () => {
  it('the newer record leads: an outcome, a move, the move on a tie, null for none', () => {
    expect(ledBlockOf({ nextBlock: 'a', at: 5 }, { toBlock: 'b', at: 4 })).toBe('a');
    expect(ledBlockOf({ nextBlock: 'a', at: 4 }, { toBlock: 'b', at: 5 })).toBe('b');
    expect(ledBlockOf({ nextBlock: 'a', at: 5 }, { toBlock: 'b', at: 5 })).toBe('b');
    expect(ledBlockOf({ nextBlock: 'a', at: 5 }, null)).toBe('a');
    expect(ledBlockOf(null, { toBlock: 'b', at: 5 })).toBe('b');
    expect(ledBlockOf(null, { toBlock: null, at: 5 })).toBeNull();
    expect(ledBlockOf(null, null)).toBeNull();
  });
});

describe('currentFlowBlockOf', () => {
  const doc = withBlocks([inst('lint', 'Lint', 'run lint')]);
  it('a led non-protocol block is a report', () => {
    expect(currentFlowBlockOf(doc, pos('build'), 'lint')).toEqual({ blockId: 'lint', source: 'report' });
  });
  it('a led protocol block defers to the position', () => {
    expect(currentFlowBlockOf(doc, pos('dispatch'), 'review')).toEqual({ blockId: 'dispatch', source: 'run' });
  });
  it('a led id not in the document defers to the position', () => {
    expect(currentFlowBlockOf(doc, pos('dispatch'), 'gone')).toEqual({ blockId: 'dispatch', source: 'run' });
  });
  it('no led: the position block as run', () => {
    expect(currentFlowBlockOf(doc, pos('review'), null)).toEqual({ blockId: 'review', source: 'run' });
  });
  it('no led and a null position: null', () => {
    expect(currentFlowBlockOf(doc, pos(null), null)).toBeNull();
  });
});

describe('flowMovePreviewOf', () => {
  const from = withBlocks([inst('lint', 'Lint', 'run lint'), inst('same', 'Same', 'x'), inst('old', 'Old step', 'y')]);
  const to = withBlocks([inst('lint', 'Lint v2', 'run lint twice'), inst('same', 'Same', 'x'), inst('fresh', 'Fresh', 'z')]);
  const base = { from, to, fromVersion: 1, toVersion: 2, positionOnTo: pos('dispatch') };

  it('a report block kept by id maps', () => {
    const p = flowMovePreviewOf({ ...base, current: { blockId: 'lint', source: 'report' } });
    expect(p.current).toEqual({ blockId: 'lint', title: 'Lint', source: 'report' });
    expect(p.mapping).toEqual({ kind: 'maps', blockId: 'lint', title: 'Lint v2' });
    expect([p.from, p.to]).toEqual([1, 2]);
  });
  it('a removed report block is a pick with every block of N as an option', () => {
    const p = flowMovePreviewOf({ ...base, current: { blockId: 'old', source: 'report' } });
    expect(p.mapping).toEqual({ kind: 'pick', options: to.blocks.map((b) => ({ blockId: b.id, title: b.title })) });
  });
  it('run answers the position on N', () => {
    const p = flowMovePreviewOf({ ...base, current: { blockId: 'dispatch', source: 'run' } });
    expect(p.mapping).toEqual({ kind: 'run', position: pos('dispatch') });
  });
  it('run finds a renamed protocol block by step (the caller reads the position on N)', () => {
    const renamed: FlowDoc = {
      ...to, blocks: to.blocks.map((b) => (b.id === 'dispatch' ? { ...b, id: 'send' } : b)),
      edges: to.edges.map((e) => ({ ...e, from: e.from === 'dispatch' ? 'send' : e.from, to: e.to === 'dispatch' ? 'send' : e.to })),
    };
    const p = flowMovePreviewOf({ ...base, to: renamed, current: { blockId: 'dispatch', source: 'run' }, positionOnTo: pos('send') });
    expect(p.mapping).toEqual({ kind: 'run', position: pos('send') });
    expect(p.removedBlocks).toContainEqual({ blockId: 'dispatch', title: 'Dispatch the wave' });
  });
  it('no current is a run mapping', () => {
    expect(flowMovePreviewOf({ ...base, current: null }).mapping.kind).toBe('run');
    expect(flowMovePreviewOf({ ...base, current: null }).current).toBeNull();
  });
  it('a block whose prompt changed is listed, with before and after; an unchanged one is not', () => {
    const p = flowMovePreviewOf({ ...base, current: null });
    expect(p.changedPrompts).toEqual([{ blockId: 'lint', title: 'Lint v2', before: 'run lint', after: 'run lint twice' }]);
  });
  it('a skill block whose skill changed is listed', () => {
    const sk = (skill: string): FlowBlock => ({ ...inst('s', 'Skill step', ''), kind: 'skill', skill });
    const p = flowMovePreviewOf({ ...base, from: withBlocks([sk('a-skill')]), to: withBlocks([sk('b-skill')]), current: null });
    expect(p.changedPrompts).toHaveLength(1);
    expect(p.changedPrompts[0]).toMatchObject({ blockId: 's', before: 'Run the a-skill skill.', after: 'Run the b-skill skill.' });
  });
  it('a removed block is listed once, in the old order', () => {
    const p = flowMovePreviewOf({ ...base, current: null });
    expect(p.removedBlocks).toEqual([{ blockId: 'old', title: 'Old step' }]);
  });
});

describe('decideMove', () => {
  const opts = [{ blockId: 'a', title: 'A' }, { blockId: 'b', title: 'B' }];
  const mk = (mapping: FlowMovePreview['mapping'], current: FlowMovePreview['current'] = { blockId: 'lint', title: 'Lint', source: 'report' }): FlowMovePreview =>
    ({ from: 1, to: 3, current, mapping, changedPrompts: [], removedBlocks: [] });
  const maps = mk({ kind: 'maps', blockId: 'lint', title: 'Lint' });
  const pick = mk({ kind: 'pick', options: opts });
  const run = mk({ kind: 'run', position: pos('build') }, { blockId: 'build', title: 'Build', source: 'run' });
  const apply = (over: Partial<Extract<MoveBody, { apply: true }>> = {}): MoveBody =>
    ({ apply: true, from: 1, to: 3, current: 'lint', block: null, ...over });
  const ask = (over: Partial<Parameters<typeof decideMove>[0]> = {}) => decideMove({
    pinVersion: 1, programmeState: 'active', published: [1, 2, 3], body: apply(), preview: maps, openGateItem: null, ...over,
  });
  const refused = (r: ReturnType<typeof decideMove>) => (r.ok ? null : { refusal: r.refusal, detail: r.detail });

  it('no pin', () => expect(refused(ask({ pinVersion: null }))).toEqual({ refusal: 'conflict', detail: 'the programme follows no flow' }));
  it('an ended programme', () => expect(refused(ask({ programmeState: 'done' })))
    .toEqual({ refusal: 'programme-ended', detail: 'the programme has ended, so its flow pin no longer moves' }));
  it('to not newer than from', () => {
    expect(refused(ask({ body: apply({ to: 1 }) }))).toEqual({ refusal: 'conflict', detail: 'version 1 is not newer than version 1' });
  });
  it('to not published', () => {
    expect(refused(ask({ published: [1, 2] }))).toEqual({ refusal: 'not-found', detail: 'version 3 is not published' });
  });
  it('from not the pin', () => {
    expect(refused(ask({ pinVersion: 2 }))).toEqual({ refusal: 'superseded', detail: 'the programme now pins version 2' });
  });
  it('an open gate item', () => {
    expect(refused(ask({ openGateItem: { itemId: 7, blockId: 'gate', version: 1 } }))).toEqual({
      refusal: 'conflict', detail: 'item 7 waits on the approval gate gate of version 1: answer or dismiss it, then move' });
  });
  it('no preview, with every earlier check passing, is a conflict by name and never ok', () => {
    expect(refused(ask({ preview: null }))).toEqual({ refusal: 'conflict', detail: 'the move to version 3 has no preview' });
    expect(refused(ask({ preview: null, body: { apply: false, from: 1, to: 3 } }))).toEqual({ refusal: 'conflict', detail: 'the move to version 3 has no preview' });
  });
  it('current not the preview current', () => {
    expect(refused(ask({ body: apply({ current: 'other' }) }))).toEqual({
      refusal: 'superseded', detail: 'the programme moved on since the preview: it is now at lint' });
    expect(refused(ask({ body: apply({ current: 'x' }), preview: mk({ kind: 'run', position: pos(null) }, null) }))?.detail)
      .toBe('the programme moved on since the preview: it is now at no step');
  });
  it('a pick without block, and a block N lacks', () => {
    expect(refused(ask({ preview: pick }))).toEqual({
      refusal: 'bad-request', detail: 'block: version 3 has no step lint; pick one of its steps' });
    expect(refused(ask({ preview: pick, body: apply({ block: 'zzz' }) }))).toEqual({
      refusal: 'bad-request', detail: 'block: version 3 has no step zzz' });
  });
  it('a block on a mapped or run mapping', () => {
    const detail = 'block: only when version 3 lacks the current step';
    expect(refused(ask({ body: apply({ block: 'a' }) }))).toEqual({ refusal: 'bad-request', detail });
    expect(refused(ask({ preview: run, body: apply({ current: 'build', block: 'a' }) }))).toEqual({ refusal: 'bad-request', detail });
  });
  it('passes for each mapping kind', () => {
    expect(ask()).toEqual({ ok: true, toBlock: 'lint', picked: false });
    expect(ask({ preview: pick, body: apply({ block: 'b' }) })).toEqual({ ok: true, toBlock: 'b', picked: true });
    // A run mapping records no block: the runs decide, so the next move reads them again.
    expect(ask({ preview: run, body: apply({ current: 'build' }) })).toEqual({ ok: true, toBlock: null, picked: false });
    expect(ask({ preview: mk({ kind: 'run', position: pos(null) }, null), body: apply({ current: null }) }))
      .toEqual({ ok: true, toBlock: null, picked: false });
  });
  it('a preview that passes steps 1 to 6 answers the pass shape, with no pick yet', () => {
    const body: MoveBody = { apply: false, from: 1, to: 3 };
    expect(ask({ body })).toEqual({ ok: true, toBlock: 'lint', picked: false });
    expect(ask({ body, preview: pick })).toEqual({ ok: true, toBlock: null, picked: false });
    expect(ask({ body, preview: run })).toEqual({ ok: true, toBlock: null, picked: false });
    expect(refused(ask({ body, pinVersion: 2 }))?.refusal).toBe('superseded');
  });
  it('the order: no pin answers before ended, ended before not-newer', () => {
    expect(refused(ask({ pinVersion: null, programmeState: 'done' }))?.refusal).toBe('conflict');
    expect(refused(ask({ programmeState: 'done', body: apply({ to: 1 }) }))?.refusal).toBe('programme-ended');
  });
  const gate = { itemId: 7, blockId: 'gate', version: 1 };
  it('order 3 before 4: not newer wins over not published', () => {
    expect(refused(ask({ body: apply({ to: 1 }), published: [] })))
      .toEqual({ refusal: 'conflict', detail: 'version 1 is not newer than version 1' });
  });
  it('order 4 before 5: not published wins over a moved pin', () => {
    expect(refused(ask({ published: [1, 2], pinVersion: 2 })))
      .toEqual({ refusal: 'not-found', detail: 'version 3 is not published' });
  });
  it('order 5 before 6: a moved pin wins over an open gate item', () => {
    expect(refused(ask({ pinVersion: 2, openGateItem: gate })))
      .toEqual({ refusal: 'superseded', detail: 'the programme now pins version 2' });
  });
  it('order 6 before 7: an open gate item wins over a current mismatch (apply)', () => {
    expect(refused(ask({ openGateItem: gate, body: apply({ current: 'other' }) }))).toEqual({
      refusal: 'conflict', detail: 'item 7 waits on the approval gate gate of version 1: answer or dismiss it, then move' });
  });
  it('order 7 before 8: a current mismatch wins over a pick without block (apply)', () => {
    expect(refused(ask({ preview: pick, body: apply({ current: 'other' }) }))).toEqual({
      refusal: 'superseded', detail: 'the programme moved on since the preview: it is now at lint' });
  });
});

describe('flowMoveNoticeOf', () => {
  const head = 'The operator moved programme programme-a from flow 4 version 1 to version 3.';
  const tail = "A step already sent keeps its words; report outcomes against version 3's steps from now on.";
  const prev = (mapping: FlowMovePreview['mapping']): FlowMovePreview => ({
    from: 1, to: 3, current: { blockId: 'lint', title: 'Lint', source: 'report' }, mapping,
    changedPrompts: [{ blockId: 'lint', title: 'Lint', before: 'OLD WORDS', after: 'SECRET NEW WORDS' }], removedBlocks: [],
  });
  const note = (preview: FlowMovePreview, toBlock: string | null, picked = false) =>
    flowMoveNoticeOf({ slug: 'programme-a', flowId: 4, from: 1, to: 3, preview, toBlock, picked });

  it('maps', () => {
    expect(note(prev({ kind: 'maps', blockId: 'lint', title: 'Lint v3' }), 'lint'))
      .toBe(`${head}\nYou are at step lint (Lint v3).\n${tail}`);
  });
  it('pick', () => {
    const p = prev({ kind: 'pick', options: [{ blockId: 'b', title: 'B' }, { blockId: 'c', title: '' }] });
    expect(note(p, 'b', true)).toBe(`${head}\nVersion 3 has no step lint; the operator placed you at step b (B).\n${tail}`);
    expect(note(p, 'c', true)).toContain('placed you at step c.\n');
  });
  it('run with and without a block', () => {
    const run = (blockId: string | null, blockTitle: string | null) =>
      prev({ kind: 'run', position: { blockId, blockTitle, why: 'run 9 is working (wave 2)' } });
    expect(note(run('build', 'Build'), 'build')).toBe(`${head}\nYou are at step build (Build), read from your runs: run 9 is working (wave 2).\n${tail}`);
    expect(note(run('build', null), 'build')).toContain('You are at step build, read from');
    expect(note(run(null, null), null)).toBe(`${head}\nWhere you are is read from your runs: run 9 is working (wave 2).\n${tail}`);
  });
  it('never carries a step prompt', () => {
    const p = prev({ kind: 'maps', blockId: 'lint', title: 'Lint' });
    const text = note(p, 'lint');
    for (const c of p.changedPrompts) { expect(text).not.toContain(c.after); expect(text).not.toContain(c.before); }
  });
});

describe('decideMoveBody', () => {
  it('a preview needs two version numbers and ignores current and block', () => {
    expect(decideMoveBody({ from: 1, to: 2 })).toEqual({ ok: true, apply: false, from: 1, to: 2 });
    expect(decideMoveBody({ from: 1, to: 2, current: 5, block: 5 })).toEqual({ ok: true, apply: false, from: 1, to: 2 });
  });
  it('from and to are positive safe integers', () => {
    for (const bad of [0, -1, 1.5, '1', null, undefined, Number.MAX_SAFE_INTEGER + 2]) {
      expect(decideMoveBody({ from: bad, to: 2 })).toMatchObject({ ok: false, refusal: 'bad-request' });
      expect(decideMoveBody({ from: 1, to: bad })).toMatchObject({ ok: false, refusal: 'bad-request' });
    }
    expect(decideMoveBody({ from: 1, to: 2 })).toMatchObject({ ok: true });
    expect(decideMoveBody('x')).toMatchObject({ ok: false, refusal: 'bad-request' });
    expect(decideMoveBody({ from: 1, to: 0 })).toMatchObject({ detail: expect.stringContaining('to') });
  });
  it('apply is only true', () => {
    for (const a of [false, 1, 'true', null]) {
      expect(decideMoveBody({ from: 1, to: 2, apply: a, current: null })).toEqual({ ok: false, refusal: 'bad-request', detail: 'apply: only true' });
    }
  });
  it('an apply body needs current: a step id or null', () => {
    expect(decideMoveBody({ from: 1, to: 2, apply: true })).toMatchObject({ ok: false, refusal: 'bad-request' });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, current: '' })).toMatchObject({ ok: false });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, current: 'x'.repeat(201) })).toMatchObject({ ok: false });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, current: null }))
      .toEqual({ ok: true, apply: true, from: 1, to: 2, current: null, block: null });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, current: 'a', block: 'b' }))
      .toEqual({ ok: true, apply: true, from: 1, to: 2, current: 'a', block: 'b' });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, current: 'a', block: null })).toMatchObject({ block: null });
  });
  it('block is a step id when given', () => {
    for (const b of ['', 3, 'x'.repeat(201)]) {
      expect(decideMoveBody({ from: 1, to: 2, apply: true, current: 'a', block: b })).toMatchObject({ ok: false, refusal: 'bad-request' });
    }
  });
});
