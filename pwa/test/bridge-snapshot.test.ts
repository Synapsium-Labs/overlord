// Several removals can belong to one response. Keep entry counts separate from response rates.
import { expect, it } from 'vitest';
import { bridgeSummary } from '../src/accounts/BridgeSnapshot';

const snapshot = JSON.stringify({
  version: 1, lane: 'lane-a', updatedAt: '2026-10-01T00:00:00Z',
  outcomes: { 'continuation-cap': 2, 'prefix-probe:history': 3, 'prefix-control:history': 7,
    'prefix-probe:unlinked': 4, 'prefix-control:stable': 10 },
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
  expect(rows['Prefix removals · history']).toBe('3 of 10');
  expect(rows['Prefix removals · stable']).toBe('0 of 10');
  expect(rows['Prefix removals without a matching item']).toBe('4');
  expect(rows['Prefix removals · unknown']).toBeUndefined();
  expect(rows['Probed responses with prefix removals']).toBeUndefined();
  expect(rows['Replay responses with prefix removals · compaction']).toBeUndefined();
  expect(rows['Reported service tier · priority / default']).toBe('0 / 4');
  expect(rows['Unfinished turns at continuation limit']).toBe(2);
});

it('separates affected responses, repeated items and overlapping changes without inventing a rate', () => {
  const doc = JSON.parse(snapshot);
  Object.assign(doc.outcomes, {
    'prefix-loss:responses': 2, 'prefix-loss:first': 1, 'prefix-loss:repeat': 2, 'prefix-loss:both-changed': 1,
  });
  const rows = Object.fromEntries(bridgeSummary(JSON.stringify(doc), 'lane-a'));
  expect(rows['Probed responses with prefix removals']).toBe('2');
  expect(rows['Tracked prefix removals · first / repeat']).toBe('1 / 2');
  expect(rows['Removals with both instructions and tools changed']).toBe('1');
  doc.outcomes['prefix-loss:repeat'] = -1;
  expect(() => bridgeSummary(JSON.stringify(doc), 'lane-a')).toThrow();
});

it('compares only replay responses with transformation evidence for each request type', () => {
  const doc = JSON.parse(snapshot);
  Object.assign(doc.outcomes, { 'prefix-replay:compact': 2, 'prefix-replay:compact:affected': 1,
    'prefix-replay:ordinary': 4 });
  const rows = Object.fromEntries(bridgeSummary(JSON.stringify(doc), 'lane-a'));
  expect(rows['Replay responses with prefix removals · compaction']).toBe('1 of 2');
  expect(rows['Replay responses with prefix removals · ordinary']).toBe('0 of 4');
  doc.outcomes['prefix-replay:ordinary:affected'] = 5;
  expect(() => bridgeSummary(JSON.stringify(doc), 'lane-a')).toThrow();
});

it('rejects the wrong lane and invalid counters', () => {
  expect(() => bridgeSummary(snapshot, 'lane-b')).toThrow();
  expect(() => bridgeSummary(snapshot.replace('80', '-1'), 'lane-a')).toThrow();
});
