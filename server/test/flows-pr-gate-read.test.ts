// Kit wave 16, final review M1: what the door's PR read says about a session. A standing state (a session the registry does not
// hold, a main checkout with no PR) answers 409 with its reason; only a read that failed is `unreadable` (503, try again).
// Pure: the mapping is L1, the wiring in routes.ts only calls it.
import { describe, expect, it } from 'vitest';
import type { FlowDoc } from '../../shared/flows.js';
import { prGateReadOf } from '../src/flows/prGateRead.js';
import { decideOutcome } from '../src/flows/outcome.js';

describe('prGateReadOf: the registry read and the PR reading as the gate\'s read', () => {
  it('a found row with a PR is measured, with its number', () => {
    expect(prGateReadOf('lane-w', { kind: 'found', pr: { phase: 'open', number: 7 } })).toEqual({ kind: 'measured', phase: 'open', number: 7 });
  });
  it('a found row with no PR (a main checkout) is a standing state, not a failed read', () => {
    expect(prGateReadOf('lane-w', { kind: 'found', pr: null })).toEqual({ kind: 'standing', detail: 'session lane-w has no PR: it is a main checkout, or has not opened one' });
  });
  it('a row the registry does not hold, and an id that is no registry id, are standing', () => {
    expect(prGateReadOf('lane-w', { kind: 'absent' })).toMatchObject({ kind: 'standing', detail: expect.stringContaining('lane-w') });
    expect(prGateReadOf('lane w', { kind: 'bad-id' })).toMatchObject({ kind: 'standing' });
  });
  it('a registry that could not be listed or a row that could not be assembled is unreadable (503)', () => {
    expect(prGateReadOf('lane-w', { kind: 'unlistable' })).toMatchObject({ kind: 'unreadable' });
    expect(prGateReadOf('lane-w', { kind: 'unmeasurable' })).toMatchObject({ kind: 'unreadable' });
  });
});

describe('decideOutcome with a standing PR read', () => {
  const at = { x: 0, y: 0 };
  const doc: FlowDoc = {
    schema: 1, title: 'f', start: 'g',
    blocks: [{ id: 'g', kind: 'gate', title: 'PR', role: 'coordinator', gate: { kind: 'pr-state', prState: 'merged' }, outcomes: ['yes'], at },
      { id: 'end', kind: 'protocol', title: 'End', role: 'coordinator', step: 'end', outcomes: [], at }],
    edges: [{ from: 'g', outcome: 'yes', to: 'end' }],
  };
  it('is 409 conflict with the reason, and `unreadable` stays 503', () => {
    const body = { block: 'g', outcome: 'yes' };
    expect(decideOutcome({ ok: true, doc }, true, body, {}, { kind: 'standing', detail: 'session lane-w has no PR' }))
      .toEqual({ ok: false, refusal: 'conflict', detail: 'session lane-w has no PR' });
    expect(decideOutcome({ ok: true, doc }, true, body, {}, { kind: 'unreadable', detail: 'down' }))
      .toMatchObject({ ok: false, refusal: 'unavailable' });
  });
});
