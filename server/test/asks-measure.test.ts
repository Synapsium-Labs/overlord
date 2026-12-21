// The asks measure (programme console spec 2026-12-15 §5.4 item 3, wave C3): the one reader over a programme's items, pure.
import { describe, expect, it } from 'vitest';
import { asksMeasureOf, isAnswered, isSentBack, type AskFacts } from '../src/coord/asksMeasure.js';
import { ASKS_WINDOW_MS } from '../../shared/ledgers.js';

const NOW = Date.UTC(2026, 11, 16, 9, 0, 0);
const DAY = 86_400_000;
const fact = (over: Partial<AskFacts> = {}): AskFacts => ({
  raisedAt: NOW - DAY, heldUntil: null, closedAt: null, state: 'open', events: [{ act: 'raise', actor: 'coordinator' }], ...over,
});

describe('asksMeasureOf', () => {
  it('counts raised, answered, sent back and withdrawn unanswered', () => {
    const m = asksMeasureOf([
      fact(),
      fact({ state: 'checking', events: [{ act: 'raise', actor: 'coordinator' }, { act: 'tick', actor: 'operator' }] }),
      fact({ state: 'done', events: [{ act: 'raise', actor: 'coordinator' }, { act: 'act', actor: 'operator' }] }),
      fact({ state: 'dismissed', events: [{ act: 'raise', actor: 'coordinator' }, { act: 'decline', actor: 'operator' }] }),
      fact({ state: 'withdrawn', closedAt: NOW, events: [{ act: 'raise', actor: 'coordinator' }, { act: 'withdraw', actor: 'coordinator' }] }),
      fact({ state: 'withdrawn', closedAt: NOW, events: [{ act: 'raise', actor: 'coordinator' }, { act: 'withdraw', actor: 'operator' }] }),
    ], NOW);
    expect(m).toEqual({ since: NOW - ASKS_WINDOW_MS, raised: 6, answered: 3, sentBack: 1, withdrawn: 1 });
  });

  it('leaves out an item raised before the window, and keeps one raised on its edge', () => {
    const m = asksMeasureOf([fact({ raisedAt: NOW - ASKS_WINDOW_MS - 1 }), fact({ raisedAt: NOW - ASKS_WINDOW_MS })], NOW);
    expect(m.raised).toBe(1);
  });

  it('leaves out an item the operator was never shown (settled inside its hold), and one still held', () => {
    const m = asksMeasureOf([
      fact({ heldUntil: NOW - DAY / 2, closedAt: NOW - DAY + 1, state: 'done' }),
      fact({ heldUntil: NOW + DAY }),
      fact({ heldUntil: NOW - DAY / 2 }),
    ], NOW);
    expect(m.raised).toBe(1);
  });

  it('a withdrawn item the operator answered first is answered, never withdrawn', () => {
    const m = asksMeasureOf([fact({ state: 'withdrawn', events: [{ act: 'tick', actor: 'operator' }, { act: 'return', actor: 'coordinator' }, { act: 'withdraw', actor: 'coordinator' }] })], NOW);
    expect(m).toMatchObject({ answered: 1, withdrawn: 0, sentBack: 0 });
  });

  it('a dismiss is not an answer, and a coordinator or ccrc act is never the operator\'s', () => {
    expect(isAnswered(fact({ events: [{ act: 'dismiss', actor: 'operator' }] }))).toBe(false);
    expect(isAnswered(fact({ events: [{ act: 'tick', actor: 'coordinator' }, { act: 'settle', actor: 'ccrc' }] }))).toBe(false);
    expect(isSentBack(fact({ state: 'withdrawn', events: [{ act: 'withdraw', actor: 'coordinator' }] }))).toBe(false);
    // An operator withdraw on an item that is no longer withdrawn is not a sending back.
    expect(isSentBack(fact({ state: 'open', events: [{ act: 'withdraw', actor: 'operator' }] }))).toBe(false);
  });
});
