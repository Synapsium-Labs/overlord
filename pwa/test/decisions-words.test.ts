// The Decisions tab's words and groups (programme console C3; spec 2026-12-15 §5.3, §5.4 items 2 and 3), pure.
import { describe, expect, it } from 'vitest';
import type { CallView } from '../../shared/api';
import { endProgrammeAction } from '../../shared/ledgers';
import {
  DECISIONS_HEAD, asksLine, blockLine, callStateOf, callStateLine, decisionGroups, decisionTargetOf, endProposalOf,
} from '../src/ledgers/decisionsWords';
import { MIN, NOW, itemView, waitingView } from './ledgersFixture';

const call = (over: Partial<CallView> = {}): CallView => ({
  id: 1, program: 'prog-a', runId: null, madeBy: 'coord', class: 'big', question: 'Which store?', options: ['sql', 'files'],
  chosen: 'sql', why: 'it is already there', reversible: true, wakeOn: null, at: NOW - 5 * MIN, seenAt: null,
  overturnedAt: null, overturnNote: null, ...over,
});

describe('the Decisions tab\'s words', () => {
  it('the header is the spec\'s sentence, verbatim', () => {
    expect(DECISIONS_HEAD).toBe('Coordinators decide alone and record it here. You see every big call and can overturn it.');
  });

  it('the asks line names the four figures of the last 7 days', () => {
    expect(asksLine({ since: 0, raised: 5, answered: 2, sentBack: 1, withdrawn: 1 }))
      .toBe('Asks in the last 7 days: 5 raised, 2 answered by you, 1 sent back with "Decide this yourself", 1 withdrawn unanswered.');
    expect(asksLine({ since: 0, raised: 0, answered: 0, sentBack: 0, withdrawn: 0 })).toBe('Asks in the last 7 days: none raised.');
  });

  it('groups the calls by class, each newest first, whatever order they came in', () => {
    const g = decisionGroups([
      call({ id: 1, at: NOW - 3 * MIN }), call({ id: 2, class: 'routine', at: NOW - 2 * MIN }), call({ id: 3, at: NOW - MIN }),
      call({ id: 4, class: 'block', wakeOn: 'disk' }), call({ id: 5, class: 'routine', at: NOW }),
    ]);
    expect(g.big.map((c) => c.id)).toEqual([3, 1]);
    expect(g.block.map((c) => c.id)).toEqual([4]);
    expect(g.routine.map((c) => c.id)).toEqual([5, 2]);
  });

  it('a big call is open until the operator sees or overturns it, and says which and when', () => {
    expect(callStateOf(call())).toBe('open');
    expect(callStateOf(call({ seenAt: NOW - MIN }))).toBe('seen');
    expect(callStateOf(call({ seenAt: NOW - MIN, overturnedAt: NOW - 2 * MIN }))).toBe('overturned');
    expect(callStateLine(call({ seenAt: NOW - 2 * MIN }), NOW)).toMatch(/^Seen /);
    expect(callStateLine(call({ overturnedAt: NOW - 2 * MIN }), NOW)).toMatch(/^Overturned /);
    expect(callStateLine(call(), NOW)).toBeNull();
  });

  it('a block call names what its thread waits on', () => {
    expect(blockLine(call({ class: 'block', wakeOn: 'disk', question: null }), NOW)).toContain('Waits on: disk');
    expect(blockLine(call({ class: 'block', wakeOn: `time:${NOW + MIN}`, question: null }), NOW)).toContain('Waits on: the time set');
  });

  it('the call a link names is found in its class, or is absent', () => {
    const calls = [call({ id: 7 }), call({ id: 8, class: 'routine' })];
    expect(decisionTargetOf(calls, 8)).toEqual({ at: 'routine', call: calls[1] });
    expect(decisionTargetOf(calls, 7)).toEqual({ at: 'big', call: calls[0] });
    expect(decisionTargetOf(calls, 9)).toEqual({ at: 'absent' });
  });

  it('the end proposal is the programme\'s open end-programme item, and no other', () => {
    const proposal = itemView({ id: 4, action: endProgrammeAction('done') });
    const view = waitingView({ items: [itemView({ id: 3 }), itemView({ id: 5, program: 'prog-b', action: endProgrammeAction('done') }), proposal] });
    expect(endProposalOf(view, 'prog-a')).toBe(proposal);
    expect(endProposalOf(view, 'prog-c')).toBeNull();
    expect(endProposalOf(null, 'prog-a')).toBeNull();
  });
});
