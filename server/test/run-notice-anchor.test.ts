// Run notice provenance, the remaining notices: Task 2. The vocabulary, the anchor class of each word, the unbound reasons, the
// modes and the held error. Pure: no store.
import { afterEach, describe, it, expect } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { countsOf } from './runNoticeFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import {
  RUN_NOTICE_WORDS, RUN_NOTICE_ANCHOR, RUN_NOTICE_MODES, isRunNoticeMode, runIdentityDiff,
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

  it('includes the producers\' own constants by value', () => {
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

afterEach(removeTmpFixtures);

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-run-notice-anchor-'), '.ccrc', 'coord.db')));
const row = { claimedBy: 'coord-a', sessionId: 'worker-a', program: 'prog-a' };

describe('identity and anchor', () => {
  it('runIdentityDiff: nothing wanted, or a match, is null', () => {
    expect(runIdentityDiff(row, {})).toBeNull();
    expect(runIdentityDiff(row, { recipient: { column: 'claimedBy', id: 'coord-a' }, program: 'prog-a' })).toBeNull();
    expect(runIdentityDiff(row, { recipient: { column: 'sessionId', id: 'worker-a' }, program: 'prog-a' })).toBeNull();
  });

  it('runIdentityDiff: programme first, then recipient', () => {
    expect(runIdentityDiff(row, { program: 'prog-b' })).toBe('program');
    expect(runIdentityDiff(row, { recipient: { column: 'claimedBy', id: 'coord-b' }, program: 'prog-b' })).toBe('program');
    expect(runIdentityDiff(row, { recipient: { column: 'claimedBy', id: 'coord-b' } })).toBe('recipient');
    expect(runIdentityDiff(row, { recipient: { column: 'sessionId', id: 'worker-b' }, program: 'prog-a' })).toBe('recipient');
  });

  it('runIdentityDiff: a column want ignores the other column', () => {
    expect(runIdentityDiff({ ...row, claimedBy: 'other' }, { recipient: { column: 'sessionId', id: 'worker-a' } })).toBeNull();
    expect(runIdentityDiff({ ...row, sessionId: null }, { recipient: { column: 'claimedBy', id: 'coord-a' } })).toBeNull();
  });

  it('runNoticeAnchor: absent run is null; a fresh run has no transition', () => {
    const s = store();
    expect(s.runNoticeAnchor(999)).toBeNull();
    const o = s.openRun({ program: 'prog-a', title: 't', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'coord-a' });
    if (!('id' in o)) throw new Error('fixture: openRun refused');
    expect(s.runNoticeAnchor(o.id)).toMatchObject({ state: 'planned', program: 'prog-a', claimedBy: 'coord-a', transitionId: null });
  });

  it('runNoticeAnchor: the newest transition row, not an observation or a later note; it writes nothing', () => {
    const s = store();
    // filler so run_events ids differ from the run id and from mail ids
    const f = s.openRun({ program: 'prog-f', title: 'f', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'coord-f' });
    if (!('id' in f)) throw new Error('fixture: openRun refused');
    s.insertMail({ fromId: 'w', fromUuid: 'w', toId: 'coord-f', runId: f.id, kind: 'status', subject: 'x', body: 'x', artifacts: [] });
    const o = s.openRun({ program: 'prog-a', title: 't', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'coord-a' });
    if (!('id' in o)) throw new Error('fixture: openRun refused');
    s.dispatchRun({ runId: o.id, sessionId: 'worker-a', workspace: 'ws-a', branch: 'ws/ws-a', resumed: false, clearedAt: null, items: [] });
    expect(s.advance(o.id, 'working', 'test').ok).toBe(true);
    const transitions = s.db.prepare('SELECT id FROM run_events WHERE runId = ? AND fromState <> toState ORDER BY id').all(o.id) as { id: number }[];
    expect(transitions.length).toBeGreaterThanOrEqual(2);
    const want = transitions[transitions.length - 1]!.id;
    s.insertStallObservation(o.id, 'stall: obs', 5);
    s.recordRunEvent(o.id, 'operator', 'a later note', 6);
    const before = countsOf(s);
    expect(s.runNoticeAnchor(o.id)).toEqual({ state: 'working', program: 'prog-a', claimedBy: 'coord-a', sessionId: 'worker-a', transitionId: want });
    expect(countsOf(s)).toEqual(before);
  });
});
