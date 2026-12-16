// Programme console C5: the stall watch's escalation of a run to the operator (`server/src/coord/stallEscalation.ts`). The
// operator's ruling of 2026-12-15 offers Abandon run only on a run the stall watch escalated to them at its last rung; these
// cases pin which rungs count, which run carries it and when it stops.
import { describe, it, expect } from 'vitest';
import { STALL_ARMS, type StallArm } from '../../shared/stall-watch.js';
import type { StallNotice } from '../src/coord/stall.js';
import {
  STALL_OPERATOR_FINAL_RUNG, createStallEscalations, stallEscalationOf, stallEscalationsOf, withStallEscalation,
} from '../src/coord/stallEscalation.js';

const live = (arm: StallArm, rung: 1 | 2 | 3, at: number): StallNotice => ({ mode: 'live', arm, rung, key: 1, at });

describe('which rung escalates a run to the operator', () => {
  it('the table is total over the arms, and names exactly the worker arms\' last operator rungs', () => {
    expect(Object.keys(STALL_OPERATOR_FINAL_RUNG).sort()).toEqual([...STALL_ARMS].sort());
    const named = Object.entries(STALL_OPERATOR_FINAL_RUNG).filter(([, r]) => r !== null).sort();
    expect(named).toEqual([['asleep', 2], ['dialog-cap', 1], ['limit-cap', 1], ['orphan-d', 2], ['quiet', 3]]);
  });
  it('the quiet ladder escalates at r3, never at r1 or r2', () => {
    expect(stallEscalationOf([live('quiet', 1, 10), live('quiet', 2, 20)])).toBeNull();
    expect(stallEscalationOf([live('quiet', 1, 10), live('quiet', 2, 20), live('quiet', 3, 30)])).toEqual({ arm: 'quiet', rung: 3, at: 30 });
  });
  it('a shadow row is no escalation: nothing reached the operator', () => {
    expect(stallEscalationOf([{ mode: 'shadow', arm: 'quiet', rung: 3, key: 1, at: 30 }])).toBeNull();
  });
  it('an arm whose operator rung the detail cannot tell (frozen, dead) is no escalation', () => {
    expect(stallEscalationOf([live('frozen', 1, 10), live('dead', 1, 20), live('failed', 2, 30)])).toBeNull();
  });
  it('the newest qualifying notice wins', () => {
    expect(stallEscalationOf([live('asleep', 2, 50), live('quiet', 3, 30)])).toEqual({ arm: 'asleep', rung: 2, at: 50 });
  });
});

describe('the sweep fills the board for the primary run only', () => {
  it('a subject\'s second run carries none: the rung was recorded on the primary', () => {
    const notices = [live('quiet', 3, 30)];
    const input = { subject: { primary: { id: 7 } }, notices };
    const out = stallEscalationsOf(new Map([[7, { input }], [8, { input }]]));
    expect([...out.keys()]).toEqual([7]);
  });
});

describe('the stamp stops once the run moves', () => {
  const board = createStallEscalations();
  board.replace(new Map([[7, { arm: 'quiet', rung: 3, at: 30 }]]));
  it('a run that has not moved since carries it', () => {
    expect(withStallEscalation(board, [{ id: 7, lastMoveAt: 20 }])[0]).toHaveProperty('stallEscalation', { arm: 'quiet', rung: 3, at: 30 });
    expect(withStallEscalation(board, [{ id: 7, lastMoveAt: null }])[0]).toHaveProperty('stallEscalation');
  });
  it('a move after it ends it', () => {
    expect(withStallEscalation(board, [{ id: 7, lastMoveAt: 31 }])[0]).not.toHaveProperty('stallEscalation');
  });
  it('an unread last move carries none: unmeasured never reads as escalated', () => {
    expect(withStallEscalation(board, [{ id: 7 }])[0]).not.toHaveProperty('stallEscalation');
  });
  it('a replace with nothing clears it', () => {
    const b = createStallEscalations();
    b.replace(new Map([[7, { arm: 'quiet', rung: 3, at: 30 }]]));
    b.replace(new Map());
    expect(withStallEscalation(b, [{ id: 7, lastMoveAt: null }])[0]).not.toHaveProperty('stallEscalation');
  });
});
