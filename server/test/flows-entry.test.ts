// Kit wave 15 PR B, task B1 (plan 2026-12-03-kit-flows-engine-live.md, Decisions 1 to 3): `decideEntry`, the engine's entry
// into the block a reported outcome leads to. One case per row of Decision 1's target table and each held reason, each red
// when its branch is deleted. Pure: no store, no clock.
import { describe, expect, it } from 'vitest';
import { FLOW_STEP_SUBJECT, type FlowBlock, type FlowDoc } from '../../shared/flows.js';
import {
  decideEntry, enteredSent, engineAfterSettling, entryWriteOf, type FlowEntryFacts, type FlowEntryInput, type FlowEntryWorkRun,
} from '../src/flows/entry.js';

const PREFIXES = { worker: 'WORKER-PREFIX: ', reviewer: 'REVIEWER-PREFIX: ' };
const at = { x: 0, y: 0 };
const instruction = (id: string, role: FlowBlock['role'], prompt: string): FlowBlock =>
  ({ id, kind: 'instruction', title: id, role, prompt, outcomes: ['done'], at });
const skill = (id: string, role: FlowBlock['role'], name: string): FlowBlock =>
  ({ id, kind: 'skill', title: id, role, skill: name, outcomes: ['done'], at });

const doc: FlowDoc = {
  schema: 1, title: 'fixture', start: 'plan', edges: [],
  blocks: [
    instruction('plan', 'coordinator', 'Write the plan for {{programme.slug}}.'),
    instruction('build', 'worker', 'Build run {{run.id}} of {{programme.slug}}.'),
    instruction('check', 'reviewer', 'Review run {{run.id}}.'),
    skill('brainstorm', 'coordinator', 'superpowers:brainstorming'),
    instruction('needs-plan', 'worker', 'Follow {{plan.path}} for {{programme.slug}}.'),
    instruction('needs-report', 'coordinator', 'Read {{review.report}} and {{wave.tasks}}.'),
    instruction('plain', 'coordinator', 'No variables here.'),
    { id: 'dispatch', kind: 'protocol', title: 'Dispatch', role: 'coordinator', step: 'dispatch', outcomes: ['dispatched'], at },
    { id: 'approve', kind: 'gate', title: 'Approve', role: 'operator', gate: { kind: 'approval' }, outcomes: ['approved'], at },
    { id: 'pr', kind: 'gate', title: 'PR', role: 'coordinator', gate: { kind: 'pr-state', prState: 'merged' }, outcomes: ['yes'], at },
    // The validator forbids an instruction with the operator's role; the decider still answers it rather than throw.
    instruction('by-hand', 'operator', 'Do it by hand.'),
  ],
};

const work = (id: number, state: string, sessionId: string | null, wave = 1, waveOf: number | null = 2): FlowEntryWorkRun =>
  ({ id, state, wave, waveOf, open: state !== 'done' && state !== 'failed', sessionId });
const facts = (over: Partial<FlowEntryFacts> = {}): FlowEntryFacts =>
  ({ works: [work(12, 'working', 'worker-session')], reviews: [], openGateItems: [], ...over });
const input = (next: string, over: Partial<FlowEntryInput> = {}): FlowEntryInput => ({
  doc, next, flowId: 7, version: 3, engine: { live: true, facts: facts() },
  reporter: 'coord-session', slug: 'prog-a', hasKey: true, prefixes: PREFIXES, ...over,
});
const live = (f: Partial<FlowEntryFacts> = {}): FlowEntryInput['engine'] => ({ live: true, facts: facts(f) });

describe('decideEntry: the target of a send, by the block role (Decision 1)', () => {
  it('a coordinator block goes to the reporting session, with no kickoff prefix, and the current work run is its run', () => {
    const d = decideEntry(input('plan'));
    expect(d).toMatchObject({
      entry: 'send', role: 'coordinator', toId: 'coord-session', runId: 12,
      run: { program: 'prog-a', wave: 1, waveOf: 2 },
    });
    if (!('entry' in d) || d.entry !== 'send') throw new Error(`not a send: ${JSON.stringify(d)}`);
    expect(d.body.startsWith('Write the plan for prog-a.')).toBe(true);
    expect(d.body).not.toContain(PREFIXES.worker);
    expect(d.body).not.toContain(PREFIXES.reviewer);
  });
  it('a coordinator block is sent before the first wave too: its run is null', () => {
    const d = decideEntry(input('plan', { engine: live({ works: [] }) }));
    expect(d).toMatchObject({ entry: 'send', role: 'coordinator', toId: 'coord-session', runId: null, run: null });
  });
  it('a coordinator block never reads the work run: an inactive or sessionless run does not hold it', () => {
    expect(decideEntry(input('plan', { engine: live({ works: [work(12, 'done', null)] }) })))
      .toMatchObject({ entry: 'send', toId: 'coord-session' });
  });
  it('a worker block goes to the current work run\'s session, with the worker prefix FIRST', () => {
    const d = decideEntry(input('build'));
    expect(d).toMatchObject({ entry: 'send', role: 'worker', toId: 'worker-session', runId: 12, run: { program: 'prog-a', wave: 1, waveOf: 2 } });
    if (!('entry' in d) || d.entry !== 'send') throw new Error(`not a send: ${JSON.stringify(d)}`);
    expect(d.body.startsWith(`${PREFIXES.worker}Build run 12 of prog-a.`)).toBe(true);
    expect(d.body).not.toContain(PREFIXES.reviewer);
  });
  it('a worker block\'s session is the CURRENT wave\'s run, not another wave\'s (the position owner decides)', () => {
    const d = decideEntry(input('build', { engine: live({ works: [work(20, 'planned', 'later-session', 3, 3), work(11, 'working', 'wave-two-session', 2, 3)] }) }));
    expect(d).toMatchObject({ entry: 'send', toId: 'wave-two-session', runId: 11 });
  });
  it('a reviewer block goes to the one open review run\'s session, with the reviewer prefix FIRST; run.id is the review run\'s', () => {
    const d = decideEntry(input('check', { engine: live({ reviews: [{ id: 31, sessionId: 'review-session' }] }) }));
    expect(d).toMatchObject({ entry: 'send', role: 'reviewer', toId: 'review-session', runId: 31, run: { program: 'prog-a', wave: 1, waveOf: 2 } });
    if (!('entry' in d) || d.entry !== 'send') throw new Error(`not a send: ${JSON.stringify(d)}`);
    expect(d.body.startsWith(`${PREFIXES.reviewer}Review run 31.`)).toBe(true);
    expect(d.body).not.toContain(PREFIXES.worker);
  });
  it('a reviewer block with no work run still sends: the envelope has no wave', () => {
    const d = decideEntry(input('check', { engine: live({ works: [], reviews: [{ id: 31, sessionId: 'review-session' }] }) }));
    expect(d).toMatchObject({ entry: 'send', toId: 'review-session', runId: 31, run: { program: 'prog-a', wave: null, waveOf: null } });
  });
  it('a skill block is sent as a skill prompt', () => {
    const d = decideEntry(input('brainstorm'));
    if (!('entry' in d) || d.entry !== 'send') throw new Error(`not a send: ${JSON.stringify(d)}`);
    expect(d.body.startsWith('Run the superpowers:brainstorming skill.')).toBe(true);
  });
});

describe('decideEntry: the body, the subject and the run id', () => {
  it('the subject is FLOW_STEP_SUBJECT, spelled once in shared/flows.ts', () => {
    const d = decideEntry(input('plan'));
    if (!('entry' in d) || d.entry !== 'send') throw new Error(`not a send: ${JSON.stringify(d)}`);
    expect(d.subject).toBe(FLOW_STEP_SUBJECT);
    expect(FLOW_STEP_SUBJECT).toBe('flow-step');
  });
  it('the body ends with one footer line naming the flow, the version and the block', () => {
    const d = decideEntry(input('plan'));
    if (!('entry' in d) || d.entry !== 'send') throw new Error(`not a send: ${JSON.stringify(d)}`);
    expect(d.body).toBe('Write the plan for prog-a.\n\n(flow 7 version 3, step plan)');
  });
  it('run.id is filled from the target run, programme.slug from the programme', () => {
    const d = decideEntry(input('build', { engine: live({ works: [work(98, 'dispatched', 's')] }), slug: 'other' }));
    if (!('entry' in d) || d.entry !== 'send') throw new Error(`not a send: ${JSON.stringify(d)}`);
    expect(d.body).toContain('Build run 98 of other.');
  });
  it('a coordinator prompt naming run.id before the first wave has no value for it, so it is held', () => {
    const d: FlowEntryInput = input('plan', { doc: { ...doc, blocks: [instruction('plan', 'coordinator', 'Run {{run.id}}.')] }, engine: live({ works: [] }) });
    expect(decideEntry(d)).toEqual({ entry: 'held', entered: 'held missing run.id' });
  });
});

describe('decideEntry: held reasons are decided once, with no mail', () => {
  it('held no-session worker: no work run at all', () => {
    expect(decideEntry(input('build', { engine: live({ works: [] }) }))).toEqual({ entry: 'held', entered: 'held no-session worker' });
  });
  it('held no-session worker: the current run is not active (awaiting-review, merging, closing, planned, done, failed)', () => {
    for (const s of ['awaiting-review', 'merging', 'closing', 'planned', 'done', 'failed']) {
      expect(decideEntry(input('build', { engine: live({ works: [work(12, s, 'worker-session')] }) })), s)
        .toEqual({ entry: 'held', entered: 'held no-session worker' });
    }
  });
  it('an active run sends whatever its active state is (dispatched, working, unknown)', () => {
    for (const s of ['dispatched', 'working', 'unknown']) {
      expect(decideEntry(input('build', { engine: live({ works: [work(12, s, 'worker-session')] }) })), s)
        .toMatchObject({ entry: 'send', toId: 'worker-session' });
    }
  });
  it('held no-session worker: an active run with no session yet', () => {
    expect(decideEntry(input('build', { engine: live({ works: [work(12, 'dispatched', null)] }) })))
      .toEqual({ entry: 'held', entered: 'held no-session worker' });
  });
  it('held no-session reviewer: no open review run', () => {
    expect(decideEntry(input('check'))).toEqual({ entry: 'held', entered: 'held no-session reviewer' });
  });
  it('held no-session reviewer: the one open review run has no session', () => {
    expect(decideEntry(input('check', { engine: live({ reviews: [{ id: 31, sessionId: null }] }) })))
      .toEqual({ entry: 'held', entered: 'held no-session reviewer' });
  });
  it('held ambiguous reviewer: two open review runs, even when both have sessions', () => {
    const reviews = [{ id: 31, sessionId: 'a' }, { id: 32, sessionId: 'b' }];
    expect(decideEntry(input('check', { engine: live({ reviews }) }))).toEqual({ entry: 'held', entered: 'held ambiguous reviewer' });
  });
  it('held missing plan.path: a prompt naming a variable the door does not have is never sent', () => {
    expect(decideEntry(input('needs-plan'))).toEqual({ entry: 'held', entered: 'held missing plan.path' });
  });
  it('held missing lists every missing variable, in the order the prompt names them', () => {
    expect(decideEntry(input('needs-report'))).toEqual({ entry: 'held', entered: 'held missing review.report,wave.tasks' });
  });
  it('a held target is decided before the key: a held entry needs no key', () => {
    expect(decideEntry(input('build', { hasKey: false, engine: live({ works: [] }) }))).toMatchObject({ entry: 'held' });
    expect(decideEntry(input('needs-plan', { hasKey: false }))).toMatchObject({ entry: 'held' });
  });
  it('held no-session operator: an instruction with the operator\'s role has no session', () => {
    expect(decideEntry(input('by-hand'))).toEqual({ entry: 'held', entered: 'held no-session operator' });
  });
  it('held no-block: a next the document does not hold', () => {
    expect(decideEntry(input('ghost'))).toEqual({ entry: 'held', entered: 'held no-block ghost' });
  });
});

describe('decideEntry: protocol steps and gates stay observations, whatever the row says (Decision 2)', () => {
  it('a protocol block is `observe <step>` while live, and sends nothing', () => {
    expect(decideEntry(input('dispatch'))).toEqual({ entry: 'observe', entered: 'observe dispatch' });
  });
  it('a PR gate is `measure pr-state` while live and sends nothing', () => {
    expect(decideEntry(input('pr'))).toEqual({ entry: 'measure', entered: 'measure pr-state' });
  });
  it('the same answers in shadow, and without a key', () => {
    expect(decideEntry(input('dispatch', { engine: { live: false } }))).toEqual({ entry: 'observe', entered: 'observe dispatch' });
    expect(decideEntry(input('pr', { engine: { live: false } }))).toEqual({ entry: 'measure', entered: 'measure pr-state' });
    expect(decideEntry(input('dispatch', { hasKey: false }))).toMatchObject({ entry: 'observe' });
    expect(decideEntry(input('pr', { hasKey: false }))).toMatchObject({ entry: 'measure' });
  });
});

describe('decideEntry: an approval gate is raised while Live (Kit wave 16, Decision 2)', () => {
  it('Shadow: `shadow`, with no key needed', () => {
    expect(decideEntry(input('approve', { engine: { live: false } }))).toEqual({ entry: 'shadow', entered: 'shadow' });
    expect(decideEntry(input('approve', { engine: { live: false }, hasKey: false }))).toEqual({ entry: 'shadow', entered: 'shadow' });
  });
  it('Live with an open item for the block: `held open-item 7`, checked before the key', () => {
    const engine = live({ openGateItems: [{ blockId: 'approve', itemId: 7 }] });
    expect(decideEntry(input('approve', { engine }))).toEqual({ entry: 'held', entered: 'held open-item 7' });
    expect(decideEntry(input('approve', { engine, hasKey: false }))).toEqual({ entry: 'held', entered: 'held open-item 7' });
  });
  it('an open item of ANOTHER block does not hold this gate', () => {
    expect(decideEntry(input('approve', { engine: live({ openGateItems: [{ blockId: 'elsewhere', itemId: 7 }] }) })))
      .toMatchObject({ entry: 'raise' });
  });
  it('Live with no key: `key-required`', () => {
    expect(decideEntry(input('approve', { hasKey: false }))).toMatchObject({ refuse: 'key-required' });
  });
  it('Live with a key: a raise whose item is the gate\'s decide item', () => {
    // The fixture's gate has one outcome; a two-outcome gate is the decide item.
    const two: FlowDoc = { ...doc, blocks: doc.blocks.map((b) => b.id === 'approve' ? { ...b, outcomes: ['approved', 'changes'] } : b) };
    const d = decideEntry(input('approve', { doc: two }));
    expect(d).toMatchObject({
      entry: 'raise',
      item: { program: 'prog-a', runId: 12, kind: 'decide', options: ['approved', 'changes'], operatorClass: 'O8', recommended: 0 },
    });
  });
  it('Live with a key and no work run: runId null', () => {
    expect(decideEntry(input('approve', { engine: live({ works: [] }) }))).toMatchObject({ entry: 'raise', item: { runId: null } });
  });
});

// Review 6019 F1: the tick decides the next entry against the engine as it stands once the ticked item is settled.
describe('engineAfterSettling: the facts without the item being ticked', () => {
  it('drops the ticked item from the open gate items, so a self-arrow gate raises afresh instead of being held by it', () => {
    const engine = live({ openGateItems: [{ blockId: 'approve', itemId: 7 }] });
    expect(decideEntry(input('approve', { engine }))).toEqual({ entry: 'held', entered: 'held open-item 7' });
    expect(decideEntry(input('approve', { engine: engineAfterSettling(engine, 7) }))).toMatchObject({ entry: 'raise' });
  });
  it('keeps every other open item, so a second item for the gate still holds it', () => {
    const engine = live({ openGateItems: [{ blockId: 'approve', itemId: 7 }, { blockId: 'approve', itemId: 9 }] });
    expect(engineAfterSettling(engine, 7)).toEqual(live({ openGateItems: [{ blockId: 'approve', itemId: 9 }] }));
    expect(decideEntry(input('approve', { engine: engineAfterSettling(engine, 7) }))).toEqual({ entry: 'held', entered: 'held open-item 9' });
  });
  it('leaves Shadow as it is', () => {
    expect(engineAfterSettling({ live: false }, 7)).toEqual({ live: false });
  });
});

describe('decideEntry: Shadow never sends (Decision 3)', () => {
  it('an instruction or skill next with the row Shadow is entry `shadow`, for every role', () => {
    for (const next of ['plan', 'build', 'check', 'brainstorm', 'needs-plan', 'by-hand']) {
      expect(decideEntry(input(next, { engine: { live: false } })), next).toEqual({ entry: 'shadow', entered: 'shadow' });
    }
  });
  it('Shadow needs no key and holds nothing: its answer does not depend on the run facts', () => {
    expect(decideEntry(input('build', { engine: { live: false }, hasKey: false }))).toEqual({ entry: 'shadow', entered: 'shadow' });
  });
});

describe('decideEntry: a live send needs a key (Decision 3)', () => {
  it('Live, a would-send report with no key is refused `key-required`, with a detail', () => {
    const d = decideEntry(input('plan', { hasKey: false }));
    expect(d).toMatchObject({ refuse: 'key-required' });
    if (!('refuse' in d)) throw new Error('unreachable');
    expect(d.detail).toMatch(/key/);
  });
  it('the same report with a key sends', () => {
    expect(decideEntry(input('plan', { hasKey: true }))).toMatchObject({ entry: 'send' });
  });
  it('the refusal is for every role that would send', () => {
    expect(decideEntry(input('build', { hasKey: false }))).toMatchObject({ refuse: 'key-required' });
    expect(decideEntry(input('check', { hasKey: false, engine: live({ reviews: [{ id: 31, sessionId: 'r' }] }) }))).toMatchObject({ refuse: 'key-required' });
  });
});

// Kit wave 16, final review I1: the one mapping from a decided entry to the store's write input, shared by the outcome door
// and the tick door. Each arm is a case; deleting an arm turns its case red.
describe('entryWriteOf: the decision as the store\'s write input (one mapping for both doors)', () => {
  it('a shadow, observe, measure or held decision is a record of its words', () => {
    for (const entry of ['shadow', 'observe', 'measure', 'held'] as const) {
      expect(entryWriteOf({ entry, entered: `${entry} x` })).toEqual({ kind: 'record', entered: `${entry} x` });
    }
  });
  it('a send is the send mail, with no `entry` word riding along', () => {
    const d = decideEntry(input('build', { hasKey: true }));
    if (!('entry' in d) || d.entry !== 'send') throw new Error('not a send');
    const w = entryWriteOf(d);
    expect(w).toMatchObject({ kind: 'send', role: 'worker', toId: 'worker-session', runId: 12 });
    expect('entry' in w).toBe(false);
  });
  it('a raise is the item to raise', () => {
    const d = decideEntry(input('approve', { hasKey: true }));
    if (!('entry' in d) || d.entry !== 'raise') throw new Error('not a raise');
    expect(entryWriteOf(d)).toEqual({ kind: 'raise', item: d.item });
  });
});

describe('enteredSent: the stored entry and the door\'s answer, word for word', () => {
  it('spells `sent <role> <session> mail <id>`', () => {
    expect(enteredSent('worker', 'worker-session', 42)).toBe('sent worker worker-session mail 42');
    expect(enteredSent('coordinator', 'coord-session', 7)).toBe('sent coordinator coord-session mail 7');
    expect(enteredSent('reviewer', 'r', 1)).toBe('sent reviewer r mail 1');
  });
});
