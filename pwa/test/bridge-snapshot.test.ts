import { expect, it } from 'vitest';
import { bridgeSummary } from '../src/accounts/BridgeSnapshot';

const snapshot = JSON.stringify({
  version: 1, lane: 'lane-a', updatedAt: '2026-10-01T00:00:00Z',
  outcomes: { 'continuation-cap': 2 },
  parity: {
    a: { inputTokens: 80, cachedTokens: 40, replay: { 'call-hit': 3, 'text-empty': 8 } },
    b: { inputTokens: 20, cachedTokens: 10, replay: { 'text-absent': 1 } },
  },
});

it('weights each token and excludes known empty reasoning rows', () => {
  const rows = Object.fromEntries(bridgeSummary(snapshot, 'lane-a'));
  expect(rows['Cached input']).toBe('50.0%');
  expect(rows['Replay hit rate excluding empty rows']).toBe('75.0%');
  expect(rows['Unfinished turns at continuation limit']).toBe(2);
});

it('rejects the wrong lane and invalid counters', () => {
  expect(() => bridgeSummary(snapshot, 'lane-b')).toThrow();
  expect(() => bridgeSummary(snapshot.replace('80', '-1'), 'lane-a')).toThrow();
});
