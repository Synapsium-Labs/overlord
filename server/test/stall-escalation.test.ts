// Programme console C5: the stall watch's last alarm on a run (`server/src/coord/stallEscalation.ts`). The operator's ruling of
// 2026-12-15 offers Abandon run only as a fallback, on a run whose worker the stall watch has said is not moving, at its arm's last
// rung; D-9877 adds the frozen, dead and failed arms' last rungs, whoever heard them. These cases pin which rungs count, which run
// carries it and when it stops.
import { describe, it, expect } from 'vitest';
import { STALL_ARMS, type StallArm } from '../../shared/stall-watch.js';
import type { StallNotice } from '../src/coord/stall.js';
import {
  STALL_FALLBACK_RUNG, createStallEscalations, stallEscalationOf, stallEscalationsOf, withStallEscalation,
} from '../src/coord/stallEscalation.js';

const live = (arm: StallArm, rung: 1 | 2 | 3, at: number): StallNotice => ({ mode: 'live', arm, rung, key: 1, at });

describe('which rung offers the fallback', () => {
  it('the table is total over the arms, and names exactly the worker arms\' last rungs (a verdict added or removed is red)', () => {
    expect(Object.keys(STALL_FALLBACK_RUNG).sort()).toEqual([...STALL_ARMS].sort());
    expect(STALL_FALLBACK_RUNG).toEqual({
      quiet: 3, asleep: 2, 'limit-cap': 1, 'dialog-cap': 1, 'orphan-d': 2, frozen: 1, dead: 1, failed: 2,
      'coord-ball': null, restarted: null, 'orphan-e': null, 'coord-deaf': null, 'mail-stuck': null, 'marker-unreadable': null, 'coord-blocked': null,
    });
  });
  it('the quiet ladder escalates at r3, never at r1 or r2', () => {
    expect(stallEscalationOf([live('quiet', 1, 10), live('quiet', 2, 20)])).toBeNull();
    expect(stallEscalationOf([live('quiet', 1, 10), live('quiet', 2, 20), live('quiet', 3, 30)])).toEqual({ arm: 'quiet', rung: 3, at: 30 });
  });
  it('a shadow row is no escalation: nothing reached the operator', () => {
    expect(stallEscalationOf([{ mode: 'shadow', arm: 'quiet', rung: 3, key: 1, at: 30 }])).toBeNull();
  });
  it('D-9877: frozen and dead at their one rung, and failed at r2, offer the fallback, whoever heard them', () => {
    expect(stallEscalationOf([live('frozen', 1, 10)])).toEqual({ arm: 'frozen', rung: 1, at: 10 });
    expect(stallEscalationOf([live('dead', 1, 20)])).toEqual({ arm: 'dead', rung: 1, at: 20 });
    expect(stallEscalationOf([live('failed', 2, 30)])).toEqual({ arm: 'failed', rung: 2, at: 30 });
  });
  it('failed at r1 (the self-wake to the worker) offers nothing: the worker is told first', () => {
    expect(stallEscalationOf([live('failed', 1, 10)])).toBeNull();
  });
  it('an arm that is not about the worker not moving offers nothing (restarted, orphan-e, coord-ball, mail and coordinator arms)', () => {
    expect(stallEscalationOf([live('restarted', 2, 10), live('orphan-e', 1, 11), live('coord-ball', 1, 12), live('coord-ball', 3, 13),
      live('coord-deaf', 1, 14), live('mail-stuck', 1, 15), live('marker-unreadable', 1, 16), live('coord-blocked', 2, 17)])).toBeNull();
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
