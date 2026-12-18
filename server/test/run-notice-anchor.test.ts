// Run notice provenance, the remaining notices: Task 2. The vocabulary, the anchor class of each word, the unbound reasons, the
// modes and the held error. Pure: no store.
import { describe, it, expect } from 'vitest';
import {
  RUN_NOTICE_WORDS, RUN_NOTICE_ANCHOR, RUN_NOTICE_MODES, isRunNoticeMode,
} from '../src/coord/rundefs.js';
import { NO_WITNESS, UNBOUND_REASONS, RunNoticeHeld, isStallKebab } from '../src/coord/stall.js';
import { WAVE_BRIEF_SUBJECT } from '../src/coord/briefwatch.js';
import { DISPATCH_ABANDON_SUBJECT } from '../../shared/dispatch-abandon.js';
import { LANDING_WITHDRAW_NOTICE_WORDS } from '../../shared/landingLine.js';

describe('run notice anchor: vocabulary', () => {
  it('RUN_NOTICE_WORDS is the four landed words then the fifteen, in order, with no repeat', () => {
    expect([...RUN_NOTICE_WORDS]).toEqual([
      'admission-wake', 'stall', 'landing', 'turn-report',
      WAVE_BRIEF_SUBJECT, 'work-close-refused', 'review-close-refused', 'advance-refused',
      DISPATCH_ABANDON_SUBJECT, 'landing-merged', 'landing-dequeued', 'child-stale-reclaimed',
      'landing-withdrawn', 'landing-held',
      'end-request-ask', 'review-kept-ask', 'close-refused-ask', 'end-request-withdrawn', 'end-request-declined',
    ]);
    expect(RUN_NOTICE_WORDS.length).toBe(19);
    expect(new Set(RUN_NOTICE_WORDS).size).toBe(19);
  });

  it('includes the producers\' own constants by identity', () => {
    const all: readonly string[] = RUN_NOTICE_WORDS;
    expect(all).toContain(WAVE_BRIEF_SUBJECT);
    expect(all).toContain(DISPATCH_ABANDON_SUBJECT);
    for (const w of LANDING_WITHDRAW_NOTICE_WORDS) expect(all).toContain(w);
    expect([...LANDING_WITHDRAW_NOTICE_WORDS]).toEqual(['landing-withdrawn', 'landing-held']);
  });

  it('RUN_NOTICE_ANCHOR is total: the first four observation, the fifteen transition', () => {
    expect(Object.keys(RUN_NOTICE_ANCHOR).sort()).toEqual([...RUN_NOTICE_WORDS].sort());
    RUN_NOTICE_WORDS.forEach((w, i) => expect(RUN_NOTICE_ANCHOR[w]).toBe(i < 4 ? 'observation' : 'transition'));
  });

  it('UNBOUND_REASONS and NO_WITNESS', () => {
    expect(NO_WITNESS).toBe('no-witness');
    expect([...UNBOUND_REASONS]).toEqual(['run-gone', 'recipient-changed', NO_WITNESS]);
    expect(isStallKebab(NO_WITNESS)).toBe(true);
  });

  it('RUN_NOTICE_MODES and its guard', () => {
    expect([...RUN_NOTICE_MODES]).toEqual(['hold', 'send-unbound']);
    expect(isRunNoticeMode('hold')).toBe(true);
    expect(isRunNoticeMode('send-unbound')).toBe(true);
    expect(isRunNoticeMode('send')).toBe(false);
  });

  it('RunNoticeHeld is an Error carrying its reason', () => {
    const e = new RunNoticeHeld('recipient-changed');
    expect(e).toBeInstanceOf(Error);
    expect(e.held).toBe('recipient-changed');
  });
});
