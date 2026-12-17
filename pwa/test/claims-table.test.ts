// The Claims panel's deciders (desktop polish wave 235; spec 2026-12-03 §4, plan 2026-12-05 §4): which claims belong to the
// programme, their order, the word each is drawn with, its lease words, and whether Break is offered.
import { describe, expect, it } from 'vitest';
import type { ClaimSummary, ClaimsListAnswer } from '../../shared/api';
import { breakable, claimLease, claimWord, nextLeaseEnd, pressRefusalOf, programmeClaimsOf, readClaimsAnswers } from '../src/ledgers/claimsTable';
import { BREAK_REFUSAL_TEXT } from '../src/ledgers/runsClaimsWords';

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;

const claim = (over: Partial<ClaimSummary> & { id: number }): ClaimSummary => ({
  project: 'project-a', paths: ['pwa/src/a.ts'], heldBy: 'project-a-worker', heldByUuid: null, intent: 'wave 3',
  runId: 412, state: 'live', createdAt: NOW - HOUR, renewedAt: NOW - MIN, expiresAt: NOW + 12 * MIN,
  hardExpiresAt: NOW - HOUR + 8 * HOUR, endedAt: null, endedBy: null, chainedFrom: null, ...over,
});
const answer = (claims: ClaimSummary[], recentlyLapsed?: ClaimSummary[]): ClaimsListAnswer =>
  ({ ok: true, claims, ...(recentlyLapsed === undefined ? {} : { recentlyLapsed }) });

describe('claimWord', () => {
  it('reads a live row inside its lease as active, and a live row past it (unswept) as lapsed', () => {
    expect(claimWord(claim({ id: 1 }), NOW)).toBe('active');
    expect(claimWord(claim({ id: 1, expiresAt: NOW - 1 }), NOW)).toBe('lapsed');
    expect(claimWord(claim({ id: 1, expiresAt: NOW }), NOW)).toBe('lapsed');
  });

  it('reads an ended row by its state, and a state this build does not hold as ended', () => {
    expect(claimWord(claim({ id: 1, state: 'lapsed' }), NOW)).toBe('lapsed');
    expect(claimWord(claim({ id: 1, state: 'released' }), NOW)).toBe('released');
    expect(claimWord(claim({ id: 1, state: 'broken' }), NOW)).toBe('broken');
    expect(claimWord(claim({ id: 1, state: 'retired-later' as ClaimSummary['state'] }), NOW)).toBe('ended');
  });
});

describe('breakable', () => {
  it('offers Break on an active row only', () => {
    expect(breakable(claim({ id: 1 }), NOW)).toBe(true);
    expect(breakable(claim({ id: 1, expiresAt: NOW - 1 }), NOW)).toBe(false);
    for (const state of ['lapsed', 'released', 'broken'] as const) expect(breakable(claim({ id: 1, state }), NOW), state).toBe(false);
  });
});

describe('pressRefusalOf', () => {
  it('answers the sentence of the freshest row\'s state: lapsed for a lapsed row and for a live row past its lease', () => {
    expect(pressRefusalOf(claim({ id: 1, state: 'released' }))).toBe(BREAK_REFUSAL_TEXT.released);
    expect(pressRefusalOf(claim({ id: 1, state: 'broken' }))).toBe(BREAK_REFUSAL_TEXT.broken);
    expect(pressRefusalOf(claim({ id: 1, state: 'lapsed' }))).toBe(BREAK_REFUSAL_TEXT.lapsed);
    expect(pressRefusalOf(claim({ id: 1, state: 'live', expiresAt: NOW - 1 }))).toBe(BREAK_REFUSAL_TEXT.lapsed);
  });

  it('answers the "ended" sentence for a state this build does not hold, the way claimWord draws it', () => {
    expect(pressRefusalOf(claim({ id: 1, state: 'retired-later' as ClaimSummary['state'] }))).toBe(BREAK_REFUSAL_TEXT.ended);
  });
});

describe('nextLeaseEnd', () => {
  it('answers the earliest end among the active rows, and null when no row is active', () => {
    const rows = programmeClaimsOf([answer([
      claim({ id: 1, expiresAt: NOW + 5_000 }), claim({ id: 2, expiresAt: NOW + 2_000 }), claim({ id: 3, expiresAt: NOW - 1_000 }),
    ])], new Set([412]), NOW);
    expect(nextLeaseEnd(rows)).toBe(NOW + 2_000);
    expect(nextLeaseEnd(rows.filter((r) => r.word !== 'active'))).toBeNull();
    expect(nextLeaseEnd([])).toBeNull();
  });
});

describe('claimLease', () => {
  it('says an active row expires in so long, as the Hot files strip does', () => {
    expect(claimLease(claim({ id: 1 }), NOW)).toBe('expires in 12m');
  });

  it('says an unswept expired row lapsed, with no time it cannot know', () => {
    expect(claimLease(claim({ id: 1, expiresAt: NOW - 5 * MIN }), NOW)).toBe('lapsed');
  });

  it('says a lapsed row lapsed so long ago, and one ended at its hard cap lapsed at its cap', () => {
    expect(claimLease(claim({ id: 1, state: 'lapsed', endedAt: NOW - 5 * MIN, endedBy: 'expired' }), NOW)).toBe('lapsed 5m ago');
    expect(claimLease(claim({ id: 1, state: 'lapsed', endedAt: NOW - 5 * MIN, endedBy: 'hard-cap' }), NOW)).toBe('lapsed at its 8-hour cap');
    expect(claimLease(claim({ id: 1, state: 'lapsed', endedAt: null }), NOW)).toBe('lapsed');
    expect(claimLease(claim({ id: 1, state: 'lapsed', endedAt: NOW - 10_000 }), NOW)).toBe('lapsed just now');
  });

  it('says a released or broken row ended so long ago', () => {
    expect(claimLease(claim({ id: 1, state: 'released', endedAt: NOW - 2 * HOUR }), NOW)).toBe('released 2h ago');
    expect(claimLease(claim({ id: 1, state: 'broken', endedAt: NOW - 3 * MIN }), NOW)).toBe('broken 3m ago');
    expect(claimLease(claim({ id: 1, state: 'broken', endedAt: null }), NOW)).toBe('broken');
  });
});

describe('programmeClaimsOf', () => {
  const runs = new Set([412, 413]);

  it('keeps only the rows whose run is one of this programme’s, live and recently lapsed joined', () => {
    const rows = programmeClaimsOf([
      answer([claim({ id: 1 }), claim({ id: 2, runId: 999 }), claim({ id: 3, runId: null })],
        [claim({ id: 4, runId: 413, state: 'lapsed', endedAt: NOW - MIN }), claim({ id: 5, runId: 998, state: 'lapsed', endedAt: NOW - MIN })]),
    ], runs, NOW);
    expect(rows.map((r) => r.claim.id)).toEqual([1, 4]);
  });

  it('orders active rows first, then the rest, each newest first, across projects, with each row once', () => {
    const rows = programmeClaimsOf([
      answer([claim({ id: 7 }), claim({ id: 9, expiresAt: NOW - 1 })], [claim({ id: 3, state: 'lapsed', endedAt: NOW - MIN })]),
      answer([claim({ id: 8, project: 'project-b' }), claim({ id: 7 })], [claim({ id: 6, project: 'project-b', state: 'lapsed', endedAt: NOW - MIN })]),
    ], runs, NOW);
    expect(rows.map((r) => [r.claim.id, r.word])).toEqual([[8, 'active'], [7, 'active'], [9, 'lapsed'], [6, 'lapsed'], [3, 'lapsed']]);
    expect(rows.map((r) => r.breakable)).toEqual([true, true, false, false, false]);
    expect(rows[0]!.expiry).toBe('expires in 12m');
  });

  it('answers nothing for a programme with no runs, and tolerates an answer with no recentlyLapsed', () => {
    expect(programmeClaimsOf([answer([claim({ id: 1 })])], new Set(), NOW)).toEqual([]);
    expect(programmeClaimsOf([answer([claim({ id: 1 })])], runs, NOW).map((r) => r.claim.id)).toEqual([1]);
  });
});

describe('readClaimsAnswers', () => {
  it('reads the per-project answers, or null for a shape this build never asked for', () => {
    const a = answer([claim({ id: 1 })], []);
    expect(readClaimsAnswers([a, answer([])])).toEqual([a, answer([])]);
    expect(readClaimsAnswers([])).toEqual([]);
    expect(readClaimsAnswers({ claims: [] })).toBeNull();
    expect(readClaimsAnswers([{ ok: true }])).toBeNull();
    expect(readClaimsAnswers([{ ok: true, claims: [], recentlyLapsed: 'x' }])).toBeNull();
    expect(readClaimsAnswers([null])).toBeNull();
  });
});
