// Kit wave 17 Task 3: the move's pure deciders, one case per rule (plan 2026-12-15-kit-flows-move-vn, Decisions 3 to 6).
import { describe, expect, it } from 'vitest';
import { flowMoveSeenOf, skeletonFlowDoc, type FlowBlock, type FlowDoc, type FlowMovePreview, type FlowPosition } from '../../shared/flows.js';
import { decideMoveBody, needsRefusalOf } from '../src/flows/doors.js';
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

describe('needsRefusalOf (Kit wave 19)', () => {
  const need = (p: string) => ({ package: p, source: null, why: 'absent' as const, from: 'skill' as const });
  it('no needs reads as no refusal', () => expect(needsRefusalOf({ state: 'read', needs: [] })).toBeNull());
  it('one need is needs-packages, singular, carrying the needs', () => {
    expect(needsRefusalOf({ state: 'read', needs: [need('package-z')] }))
      .toEqual({ ok: false, refusal: 'needs-packages', detail: 'needs 1 plugin', needs: [need('package-z')] });
  });
  it('two needs are plural', () => {
    expect(needsRefusalOf({ state: 'read', needs: [need('package-y'), need('package-z')] })).toMatchObject({ detail: 'needs 2 plugins' });
  });
  it('an unreadable view is store-unreadable with its detail, never no refusal', () => {
    expect(needsRefusalOf({ state: 'unreadable', detail: 'the kit store could not be read' }))
      .toEqual({ ok: false, refusal: 'store-unreadable', detail: 'the kit store could not be read' });
  });
});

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
  // An apply body carries the four facts of the preview it confirms, derived and never hand-written.
  const applyOf = (p: FlowMovePreview, over: Partial<Extract<MoveBody, { apply: true }>> = {}): MoveBody =>
    ({ apply: true, from: 1, to: 3, ...flowMoveSeenOf(p), block: null, ...over });
  const apply = (over: Partial<Extract<MoveBody, { apply: true }>> = {}): MoveBody => applyOf(maps, over);
  const ask = (over: Partial<Parameters<typeof decideMove>[0]> = {}) => decideMove({
    pinVersion: 1, programmeState: 'active', published: [1, 2, 3], body: apply(), preview: maps, openGateItem: null, toNeeds: null, ...over,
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
  // Kit wave 19: the target version's needs refuse the move through `needsRefusalOf`, the one rule the three doors ask. Red when
  // `decideMove` drops the check: the move to a version the kit store cannot serve would answer ok.
  it('a target version with needs refuses needs-packages, preview and apply alike, carrying the needs', () => {
    const need = { package: 'package-z', source: null, why: 'absent' as const, from: 'skill' as const };
    const toNeeds = { state: 'read' as const, needs: [need] };
    for (const body of [apply(), { apply: false as const, from: 1, to: 3 }]) {
      expect(ask({ toNeeds, body })).toEqual({ ok: false, refusal: 'needs-packages', detail: 'needs 1 plugin', needs: [need] });
    }
  });
  it('a target version whose needs cannot be read refuses store-unreadable', () => {
    expect(refused(ask({ toNeeds: { state: 'unreadable', detail: 'the kit store could not be read' } })))
      .toEqual({ refusal: 'store-unreadable', detail: 'the kit store could not be read' });
  });
  it('a target version with no needs, or no needs read, moves', () => {
    expect(ask({ toNeeds: { state: 'read', needs: [] } })).toMatchObject({ ok: true });
    expect(ask({ toNeeds: null })).toMatchObject({ ok: true });
  });
  it('the needs come after the checks that name the programme, and before the preview', () => {
    const toNeeds = { state: 'read' as const, needs: [{ package: 'package-z', source: null, why: 'absent' as const, from: 'skill' as const }] };
    expect(refused(ask({ toNeeds, pinVersion: null }))?.refusal).toBe('conflict');
    expect(refused(ask({ toNeeds, programmeState: 'done' }))?.refusal).toBe('programme-ended');
    expect(refused(ask({ toNeeds, published: [1, 2] }))?.refusal).toBe('not-found');
    expect(refused(ask({ toNeeds, openGateItem: { itemId: 7, blockId: 'gate', version: 1 } }))?.refusal).toBe('conflict');
    expect(refused(ask({ toNeeds, preview: null }))?.refusal).toBe('needs-packages');
  });
  it('no preview, with every earlier check passing, is a conflict by name and never ok', () => {
    expect(refused(ask({ preview: null }))).toEqual({ refusal: 'conflict', detail: 'the move to version 3 has no preview' });
    expect(refused(ask({ preview: null, body: { apply: false, from: 1, to: 3 } }))).toEqual({ refusal: 'conflict', detail: 'the move to version 3 has no preview' });
  });
  it('current not the preview current', () => {
    expect(refused(ask({ body: apply({ current: 'other' }) }))).toEqual({
      refusal: 'superseded', detail: 'the programme moved on since the preview: it is now at lint, as a coordinator report says' });
    const none = mk({ kind: 'run', position: pos(null) }, null);
    expect(refused(ask({ body: applyOf(maps, { current: 'x' }), preview: none }))?.detail)
      .toBe('the programme moved on since the preview: it is now at no step');
  });
  // Review 6058 F1: the apply is bound to all four facts the preview showed, not the step id alone.
  describe('an apply is bound to the preview (F1)', () => {
    // A programme on non-protocol block `lint` read from its runs; then a report names `lint`: same id, a different preview.
    const runsAtLint = mk({ kind: 'run', position: pos('lint') }, { blockId: 'lint', title: 'Lint', source: 'run' });
    it('(a) the newer version keeps the step: a report now places it, the mapping is maps, the answer is superseded', () => {
      expect(refused(ask({ preview: maps, body: applyOf(runsAtLint) }))).toMatchObject({ refusal: 'superseded' });
    });
    it('(b) the newer version lacks the step: the fresh mapping is pick, and the answer is superseded, not a bad-request', () => {
      expect(refused(ask({ preview: pick, body: applyOf(runsAtLint) }))).toMatchObject({ refusal: 'superseded' });
    });
    it.each([
      ['current', { current: 'other' }],
      ['source', { source: 'run' as const }],
      ['mapping', { mapping: 'run' as const }],
      ['target', { target: 'elsewhere' }],
    ])('only %s differs: superseded', (_f, over) => {
      expect(refused(ask({ body: apply(over) }))).toMatchObject({ refusal: 'superseded' });
    });
    it('the same four facts pass', () => {
      expect(ask({ body: applyOf(maps) })).toEqual({ ok: true, toBlock: 'lint', picked: false });
    });
  });
  it('a pick without block, and a block N lacks', () => {
    expect(refused(ask({ preview: pick, body: applyOf(pick) }))).toEqual({
      refusal: 'bad-request', detail: 'block: version 3 has no step lint; pick one of its steps' });
    expect(refused(ask({ preview: pick, body: applyOf(pick, { block: 'zzz' }) }))).toEqual({
      refusal: 'bad-request', detail: 'block: version 3 has no step zzz' });
  });
  it('a block on a mapped or run mapping', () => {
    const detail = 'block: only when version 3 lacks the current step';
    expect(refused(ask({ body: apply({ block: 'a' }) }))).toEqual({ refusal: 'bad-request', detail });
    expect(refused(ask({ preview: run, body: applyOf(run, { block: 'a' }) }))).toEqual({ refusal: 'bad-request', detail });
  });
  it('passes for each mapping kind', () => {
    expect(ask()).toEqual({ ok: true, toBlock: 'lint', picked: false });
    expect(ask({ preview: pick, body: applyOf(pick, { block: 'b' }) })).toEqual({ ok: true, toBlock: 'b', picked: true });
    // A run mapping records no block: the runs decide, so the next move reads them again.
    expect(ask({ preview: run, body: applyOf(run) })).toEqual({ ok: true, toBlock: null, picked: false });
    const none = mk({ kind: 'run', position: pos(null) }, null);
    expect(ask({ preview: none, body: applyOf(none) })).toEqual({ ok: true, toBlock: null, picked: false });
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
    expect(refused(ask({ preview: pick, body: applyOf(pick, { current: 'other' }) }))).toEqual({
      refusal: 'superseded', detail: 'the programme moved on since the preview: it is now at lint, as a coordinator report says' });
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
  const seen = { source: 'report', mapping: 'maps', target: 'a' };
  it('an apply body needs current: a step id or null', () => {
    expect(decideMoveBody({ from: 1, to: 2, apply: true, ...seen })).toMatchObject({ ok: false, refusal: 'bad-request' });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, ...seen, current: '' })).toMatchObject({ ok: false });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, ...seen, current: 'x'.repeat(201) })).toMatchObject({ ok: false });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, current: null, source: null, mapping: 'run', target: null }))
      .toEqual({ ok: true, apply: true, from: 1, to: 2, current: null, source: null, mapping: 'run', target: null, block: null });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, ...seen, current: 'a', block: 'b' }))
      .toEqual({ ok: true, apply: true, from: 1, to: 2, current: 'a', source: 'report', mapping: 'maps', target: 'a', block: 'b' });
    expect(decideMoveBody({ from: 1, to: 2, apply: true, ...seen, current: 'a', block: null })).toMatchObject({ block: null });
  });
  it('an apply body carries source, mapping and target: each missing or wrong is a bad request that names it (F1)', () => {
    const ok = { from: 1, to: 2, apply: true, current: 'a', ...seen };
    expect(decideMoveBody(ok)).toMatchObject({ ok: true });
    for (const [field, values] of [['source', [undefined, 'x', 1]], ['mapping', [undefined, 'x', null]], ['target', [undefined, '', 3, 'x'.repeat(201)]]] as const) {
      for (const v of values) {
        expect(decideMoveBody({ ...ok, [field]: v })).toMatchObject({ ok: false, refusal: 'bad-request', detail: expect.stringContaining(`${field}:`) });
      }
    }
    // source is null exactly when current is null.
    expect(decideMoveBody({ ...ok, source: null })).toMatchObject({ ok: false, detail: expect.stringContaining('source:') });
    expect(decideMoveBody({ ...ok, current: null })).toMatchObject({ ok: false, detail: expect.stringContaining('source:') });
    expect(decideMoveBody({ ...ok, target: null })).toMatchObject({ ok: true, target: null });
  });
  it('block is a step id when given', () => {
    for (const b of ['', 3, 'x'.repeat(201)]) {
      expect(decideMoveBody({ from: 1, to: 2, apply: true, ...seen, current: 'a', block: b })).toMatchObject({ ok: false, refusal: 'bad-request' });
    }
  });
});
