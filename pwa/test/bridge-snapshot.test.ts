// Several removals can belong to one response. Keep entry counts separate from response rates.
import { expect, it } from 'vitest';
import { bridgeSummary } from '../src/accounts/BridgeSnapshot';

const snapshot = JSON.stringify({
  version: 1, lane: 'lane-a', updatedAt: '2026-10-01T00:00:00Z',
  outcomes: { 'continuation-cap': 2 },
  parity: {
    a: { responses: 4, responsesWithTransformations: 1, inputTransformations: {
      'reasoning:removed:prefix_mismatch': 7, 'reasoning:removed:model_mismatch': 2,
    }, servedTier: { default: 4 }, inputTokens: 80, cachedTokens: 40, replay: { 'call-hit': 3, 'text-empty': 8 } },
    b: { inputTokens: 20, cachedTokens: 10, replay: { 'text-absent': 1 } },
  },
});

it('separates backend removals from local lookups and weights each token', () => {
  const rows = Object.fromEntries(bridgeSummary(snapshot, 'lane-a'));
  expect(rows['Cached input']).toBe('50.0%');
  expect(rows['Local reasoning lookups · found / absent / empty']).toBe('3 / 1 / 8');
  expect(rows['Responses with input changes']).toBe('25.0%');
  expect(rows['Reasoning removals · prefix mismatch']).toBe(7);
  expect(rows['Reasoning removals · model mismatch']).toBe(2);
  expect(rows['Reported service tier · priority / default']).toBe('0 / 4');
  expect(rows['Unfinished turns at continuation limit']).toBe(2);
});

it('rejects the wrong lane and invalid counters', () => {
  expect(() => bridgeSummary(snapshot, 'lane-b')).toThrow();
  expect(() => bridgeSummary(snapshot.replace('80', '-1'), 'lane-a')).toThrow();
});
