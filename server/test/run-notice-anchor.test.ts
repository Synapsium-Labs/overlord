// Run notice provenance, the remaining notices: Task 2. The vocabulary, the anchor class of each word, the unbound reasons, the
// modes and the held error. Pure: no store.
import { afterEach, describe, it, expect, expectTypeOf } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { tx } from '../src/coord/tx.js';
import {
  COORD, WORKER, countsOf, evidenceOf, evidenceRows, operatorMail, plannedRun, runRow, wrapAnchor, wrapStore, workingRun,
} from './runNoticeFixture.js';
import type { AnchorRead } from './runNoticeFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import {
  RUN_NOTICE_WORDS, RUN_NOTICE_ANCHOR, RUN_NOTICE_MODES, isRunNoticeMode, runIdentityDiff, runNoticeDecision,
} from '../src/coord/rundefs.js';
import type { RunIdentityWant, RunNoticeMode } from '../src/coord/rundefs.js';
import { queueRunlessNoticeTx, queueSystemMail, sendRunNoticeTx } from '../src/coord/rundefsTx.js';
import type { RunNoticeAnswer, RunNoticeBinding } from '../src/coord/rundefsTx.js';
import type { WatcherCoordPort } from '../src/coord/ports.js';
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

  it('pins the two subject words a run notice shares as literals (a rename of either subject renames the stored word)', () => {
    // The brief's and the dispatch abandon's mail subjects are also stored words of the evidence rows (the column has no
    // CHECK), so a rename of either constant's value would silently rename the word new rows store.
    expect(WAVE_BRIEF_SUBJECT).toBe('wave-brief');
    expect(DISPATCH_ABANDON_SUBJECT).toBe('dispatch-abandoned');
    expect(RUN_NOTICE_WORDS[4]).toBe('wave-brief');
    expect(RUN_NOTICE_WORDS[8]).toBe('dispatch-abandoned');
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

  it('runIdentityDiff: a null claimant answers recipient to a claimedBy want, and a null worker to a sessionId want', () => {
    expect(runIdentityDiff({ ...row, claimedBy: null }, { recipient: { column: 'claimedBy', id: 'coord-a' } })).toBe('recipient');
    expect(runIdentityDiff({ ...row, sessionId: null }, { recipient: { column: 'sessionId', id: 'worker-a' } })).toBe('recipient');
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

// ---- Task 4: the send decision (pure) and the anchor form of the helper ----
const read = { program: 'prog-a', claimedBy: COORD, sessionId: WORKER, transitionId: 7 };
const claimantWant: RunIdentityWant = { recipient: { column: 'claimedBy', id: COORD }, program: 'prog-a' };
const workerWant: RunIdentityWant = { recipient: { column: 'sessionId', id: WORKER }, program: 'prog-a' };
const MODES: readonly RunNoticeMode[] = ['hold', 'send-unbound'];

describe('runNoticeDecision (pure)', () => {
  it('a null read is run-gone: held in hold, unbound in send-unbound', () => {
    expect(runNoticeDecision(null, claimantWant, 'hold')).toStrictEqual({ send: 'held', held: 'run-gone' });
    expect(runNoticeDecision(null, claimantWant, 'send-unbound')).toStrictEqual({ send: 'unbound', unbound: 'run-gone' });
  });
  it('a programme diff is run-gone, a recipient diff is recipient-changed', () => {
    expect(runNoticeDecision(read, { ...claimantWant, program: 'prog-b' }, 'hold')).toStrictEqual({ send: 'held', held: 'run-gone' });
    expect(runNoticeDecision(read, { ...claimantWant, program: 'prog-b' }, 'send-unbound')).toStrictEqual({ send: 'unbound', unbound: 'run-gone' });
    const other: RunIdentityWant = { recipient: { column: 'claimedBy', id: 'coord-b' }, program: 'prog-a' };
    expect(runNoticeDecision(read, other, 'hold')).toStrictEqual({ send: 'held', held: 'recipient-changed' });
    expect(runNoticeDecision(read, other, 'send-unbound')).toStrictEqual({ send: 'unbound', unbound: 'recipient-changed' });
  });
  it('no transition witness with a matching identity is unbound no-witness in both modes', () => {
    for (const mode of MODES) {
      expect(runNoticeDecision({ ...read, transitionId: null }, claimantWant, mode)).toStrictEqual({ send: 'unbound', unbound: NO_WITNESS });
    }
  });
  it("F-8's order: the identity reasons win over a missing witness", () => {
    const none = { ...read, transitionId: null };
    expect(runNoticeDecision(none, { ...claimantWant, program: 'prog-b' }, 'hold')).toStrictEqual({ send: 'held', held: 'run-gone' });
    expect(runNoticeDecision(none, { ...claimantWant, program: 'prog-b' }, 'send-unbound')).toStrictEqual({ send: 'unbound', unbound: 'run-gone' });
    const other: RunIdentityWant = { recipient: { column: 'claimedBy', id: 'coord-b' } };
    expect(runNoticeDecision(none, other, 'hold')).toStrictEqual({ send: 'held', held: 'recipient-changed' });
    expect(runNoticeDecision(none, other, 'send-unbound')).toStrictEqual({ send: 'unbound', unbound: 'recipient-changed' });
  });
  it('a match with a transition is bound in both modes', () => {
    for (const mode of MODES) expect(runNoticeDecision(read, claimantWant, mode)).toStrictEqual({ send: 'bound', eventId: 7 });
  });
});

const NOTICE = 'advance-refused' as const;
const bindingOf = <M extends RunNoticeMode>(handle: RunNoticeBinding['handle'], runId: number, mode: M, want: RunIdentityWant): RunNoticeBinding<M> =>
  ({ notice: NOTICE, runId, want, mode, handle });
const mailOf = (runId: number | null, subject = 'subject-a', fromId: 'operator' | 'coordinator' = 'operator') =>
  ({ fromId, toId: COORD, runId, kind: 'status' as const, subject, body: 'body-a' });
const sendIn = <M extends RunNoticeMode>(s: CoordStore, b: RunNoticeBinding<M>, runId: number | null, m: ReturnType<typeof mailOf>) =>
  tx(s.db, () => sendRunNoticeTx(s, b, runId === null ? null : runRow(s, runId), m));
const newestTransition = (s: CoordStore, runId: number): number => s.runNoticeAnchor(runId)!.transitionId!;

interface Mismatch { name: string; want: RunIdentityWant; rewrite: (r: AnchorRead | null) => AnchorRead | null; reason: 'run-gone' | 'recipient-changed' }
const MISMATCHES: Mismatch[] = [
  { name: 'the claimant moved', want: claimantWant, rewrite: (r) => r && { ...r, claimedBy: 'coord-b' }, reason: 'recipient-changed' },
  { name: 'the worker moved', want: workerWant, rewrite: (r) => r && { ...r, sessionId: 'worker-b' }, reason: 'recipient-changed' },
  { name: 'the run is absent', want: claimantWant, rewrite: () => null, reason: 'run-gone' },
  { name: 'another programme was expected', want: { ...claimantWant, program: 'prog-b' }, rewrite: (r) => r, reason: 'run-gone' },
];

describe('sendRunNoticeTx', () => {
  it('1. bound: distinct mail, delivery and transition IDs bind the new mail only', () => {
    for (const mode of MODES) {
      const s = store();
      const id = workingRun(s);
      const older = s.insertMail({ fromId: 'operator', fromUuid: 'operator', toId: COORD, runId: id,
        kind: 'status', subject: 'older', body: 'older', artifacts: [] });
      s.recordRunEvent(id, 'test', 'an earlier observation');
      expect(s.advance(id, 'awaiting-review', 'test').ok).toBe(true);
      const before = countsOf(s);
      const a = sendIn(s, bindingOf(s, id, mode, claimantWant), id, mailOf(id));
      const eventId = newestTransition(s, id);
      expect(a).toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), eventId });
      const { mailId, deliveryId } = a as { mailId: number; deliveryId: number };
      expect(new Set([mailId, deliveryId, eventId]).size).toBe(3);
      expect(deliveryId).toBe(older.id);
      expect(countsOf(s)).toEqual({ ...before, mails: before.mails + 1, deliveries: before.deliveries + 1, evidence: 1 });
      expect(evidenceRows(s)).toEqual([{ mailId, runId: id, program: 'prog-a', eventId, notice: NOTICE }]);
      expect(evidenceOf(s, older.id)).toEqual([]);
    }
  });

  for (const mm of MISMATCHES) {
    it(`2. ${mm.name} (${mm.reason}): hold writes nothing and answers held`, () => {
      const real = store();
      const id = workingRun(real);
      const before = countsOf(real);
      const a = sendIn(real, bindingOf(wrapAnchor(real, mm.rewrite), id, 'hold', mm.want), id, mailOf(id));
      expect(a).toStrictEqual({ queued: false, held: mm.reason });
      expect(countsOf(real)).toEqual(before);
    });
    it(`2. ${mm.name} (${mm.reason}): send-unbound sends the mail with the reason and no evidence`, () => {
      const real = store();
      const id = workingRun(real);
      const before = countsOf(real);
      const a = sendIn(real, bindingOf(wrapAnchor(real, mm.rewrite), id, 'send-unbound', mm.want), id, mailOf(id));
      expect(a).toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), unbound: mm.reason });
      expect(countsOf(real)).toEqual({ ...before, mails: before.mails + 1, deliveries: before.deliveries + 1 });
      expect(evidenceRows(real)).toEqual([]);
    });
  }

  it('3. no witness: a planned run sends a mail with no evidence in both modes, unbound no-witness', () => {
    for (const mode of MODES) {
      const s = store();
      const id = plannedRun(s);
      const before = countsOf(s);
      const a = sendIn(s, bindingOf(s, id, mode, workerWant), id, mailOf(id));
      expect(a).toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), unbound: NO_WITNESS });
      expect(countsOf(s)).toEqual({ ...before, mails: before.mails + 1, deliveries: before.deliveries + 1 });
      expect(evidenceRows(s)).toEqual([]);
    }
  });

  it("4. F-8's order: a planned run whose claimant changed is recipient-changed, not no-witness", () => {
    const real = store();
    const id = plannedRun(real);
    const moved = (r: AnchorRead | null) => r && { ...r, claimedBy: 'coord-b' };
    const before = countsOf(real);
    expect(sendIn(real, bindingOf(wrapAnchor(real, moved), id, 'hold', claimantWant), id, mailOf(id)))
      .toStrictEqual({ queued: false, held: 'recipient-changed' });
    expect(countsOf(real)).toEqual(before);
    expect(sendIn(real, bindingOf(wrapAnchor(real, moved), id, 'send-unbound', claimantWant), id, mailOf(id)))
      .toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), unbound: 'recipient-changed' });
    expect(evidenceRows(real)).toEqual([]);
  });

  it('5. the sender is carried through to the mail row', () => {
    const s = store();
    const id = workingRun(s);
    const a = sendIn(s, bindingOf(s, id, 'hold', claimantWant), id, mailOf(id, 'subject-c', 'coordinator')) as { mailId: number };
    const row = s.db.prepare('SELECT fromId FROM mail WHERE id = ?').get(a.mailId) as { fromId: string };
    expect(row.fromId).toBe('coordinator');
  });

  it("6. run-less: the mail's runId is null and the evidence's runId is the bound run", () => {
    const s = store();
    const id = workingRun(s);
    const a = sendIn(s, bindingOf(s, id, 'hold', claimantWant), null, mailOf(null)) as { mailId: number };
    expect(operatorMail(s).map((m) => m.runId)).toEqual([null]);
    expect(evidenceOf(s, a.mailId)).toEqual([{ mailId: a.mailId, runId: id, program: 'prog-a', eventId: newestTransition(s, id), notice: NOTICE }]);
  });

  it('7. F-7: inside an outer tx it commits once, with no nested-transaction error', () => {
    const s = store();
    const id = workingRun(s);
    const a = tx(s.db, () => {
      const first = sendRunNoticeTx(s, bindingOf(s, id, 'hold', claimantWant), runRow(s, id), mailOf(id));
      expect(s.db.isTransaction).toBe(true);
      return first;
    });
    expect(a.queued).toBe(true);
    expect(s.db.isTransaction).toBe(false);
    expect(countsOf(s)).toMatchObject({ mails: 1, deliveries: 1, evidence: 1 });
  });

  it('10. a writer miss throws and the transaction leaves nothing', () => {
    const real = store();
    const id = workingRun(real);
    const before = countsOf(real);
    const miss = wrapStore(real, { insertRunNoticeMail: () => false });
    expect(() => sendIn(real, bindingOf(miss, id, 'hold', claimantWant), id, mailOf(id))).toThrow(/evidence row/);
    expect(countsOf(real)).toEqual(before);
  });
});

describe('queueSystemMail with a binding', () => {
  const run = (s: CoordStore, id: number) => runRow(s, id);

  it('8. bound; an identical outstanding mail is {queued:false} with no held key and no evidence; after an ack it is sent again', () => {
    const s = store();
    const id = workingRun(s);
    const b = bindingOf(s, id, 'hold', claimantWant);
    const first = queueSystemMail(s, run(s, id), mailOf(id), b);
    expect(first).toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), eventId: newestTransition(s, id) });
    const again = queueSystemMail(s, run(s, id), mailOf(id), b);
    expect(again).toStrictEqual({ queued: false });
    expect(countsOf(s)).toMatchObject({ mails: 1, deliveries: 1, evidence: 1 });
    if (!first.queued) throw new Error('unreachable');
    expect(s.markAcked((first as { deliveryId: number }).deliveryId, 5).ok).toBe(true);
    const third = queueSystemMail(s, run(s, id), mailOf(id), b);
    expect(third.queued).toBe(true);
    expect(countsOf(s)).toMatchObject({ mails: 2, deliveries: 2, evidence: 2 });
  });

  it('8. a held mismatch writes nothing; send-unbound sends it with the reason', () => {
    const real = store();
    const id = workingRun(real);
    const moved = (r: AnchorRead | null) => r && { ...r, claimedBy: 'coord-b' };
    expect(queueSystemMail(real, run(real, id), mailOf(id), bindingOf(wrapAnchor(real, moved), id, 'hold', claimantWant)))
      .toStrictEqual({ queued: false, held: 'recipient-changed' });
    expect(countsOf(real)).toMatchObject({ mails: 0, evidence: 0 });
    expect(queueSystemMail(real, run(real, id), mailOf(id), bindingOf(wrapAnchor(real, moved), id, 'send-unbound', claimantWant)))
      .toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), unbound: 'recipient-changed' });
    expect(countsOf(real)).toMatchObject({ mails: 1, evidence: 0 });
  });

  it('8. without a binding the answer is exactly as before', () => {
    const s = store();
    const id = workingRun(s);
    expect(queueSystemMail(s, run(s, id), mailOf(id))).toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number) });
    expect(queueSystemMail(s, run(s, id), mailOf(id))).toStrictEqual({ queued: false });
    expect(evidenceRows(s)).toEqual([]);
  });
});

describe('queueRunlessNoticeTx with a binding', () => {
  const n = (subject = 'runless-a') => ({ toId: COORD, kind: 'status' as const, subject, body: 'body-a' });

  it('9. bound inside the caller\'s tx; the same subject again is a duplicate; a send-unbound mismatch sends with the reason', () => {
    const real = store();
    const id = workingRun(real);
    const b = bindingOf(real, id, 'hold', claimantWant);
    const first = tx(real.db, () => queueRunlessNoticeTx(real, n(), b));
    expect(first).toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), eventId: newestTransition(real, id) });
    expect(operatorMail(real).map((m) => m.runId)).toEqual([null]);
    expect(evidenceRows(real).map((e) => e.runId)).toEqual([id]);
    expect(tx(real.db, () => queueRunlessNoticeTx(real, n(), b))).toStrictEqual({ queued: false, why: 'duplicate' });
    expect(countsOf(real)).toMatchObject({ mails: 1, evidence: 1 });
    const moved = (r: AnchorRead | null) => r && { ...r, claimedBy: 'coord-b' };
    const ub = bindingOf(wrapAnchor(real, moved), id, 'send-unbound', claimantWant);
    expect(tx(real.db, () => queueRunlessNoticeTx(real, n('runless-b'), ub)))
      .toStrictEqual({ queued: true, mailId: expect.any(Number), deliveryId: expect.any(Number), unbound: 'recipient-changed' });
    expect(countsOf(real)).toMatchObject({ mails: 2, evidence: 1 });
  });

  it('9. a hold-mode mismatch answers held and writes nothing', () => {
    const real = store();
    const id = workingRun(real);
    const moved = (r: AnchorRead | null) => r && { ...r, claimedBy: 'coord-b' };
    const before = countsOf(real);
    expect(tx(real.db, () => queueRunlessNoticeTx(real, n(), bindingOf(wrapAnchor(real, moved), id, 'hold', claimantWant))))
      .toStrictEqual({ queued: false, held: 'recipient-changed' });
    expect(countsOf(real)).toEqual(before);
  });

  it('11. the runless port is exactly four members, and a send-unbound answer has no held member (types)', () => {
    type Port = Parameters<typeof queueRunlessNoticeTx>[0];
    expectTypeOf<Port>().toEqualTypeOf<Pick<WatcherCoordPort, 'hasMailWithSubject' | 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope'>>();
    const lacking = (s: CoordStore) => {
      const narrow = { insertMail: s.insertMail.bind(s), queueDelivery: s.queueDelivery.bind(s), setDeliveryEnvelope: s.setDeliveryEnvelope.bind(s) };
      // @ts-expect-error the port needs hasMailWithSubject
      return queueRunlessNoticeTx(narrow, n());
    };
    expect(typeof lacking).toBe('function');
    const heldOf = (answer: RunNoticeAnswer<'send-unbound'>) =>
      // @ts-expect-error a send-unbound answer is never held
      answer.held;
    expect(typeof heldOf).toBe('function');
  });
});

describe('flow entry without run notice binding', () => {
  it('a real flow step mail and a runless raised item write no run notice evidence', () => {
    const s = store();
    const run = workingRun(s);
    const row = { program: 'prog-a', flowId: 1, version: 1, blockId: 'report', outcome: 'work', nextBlock: 'next-work',
      wouldSend: 'send worker', byId: 'lane-a', at: 5, evidence: null, clientKey: 'flow-send' };
    const sent = s.recordFlowEntry(row, { kind: 'send', role: 'worker', toId: WORKER, runId: run,
      run: { program: 'prog-a', wave: 1, waveOf: 1 }, subject: 'flow-step', body: 'continue' });
    expect(sent).toMatchObject({ kind: 'written', mailId: expect.any(Number) });
    if (sent.kind !== 'written' || sent.mailId === null) throw new Error('flow mail not written');
    expect(evidenceOf(s, sent.mailId)).toEqual([]);
    expect(countsOf(s)).toMatchObject({ mails: 1, deliveries: 1, evidence: 0 });
    const raised = s.recordFlowEntry({ ...row, clientKey: 'flow-raise' }, { kind: 'raise', item: {
      program: 'prog-a', runId: null, raisedBy: 'ccrc', kind: 'decide', title: 'Choose a path', why: 'The flow asks.',
      how: ['one: first', 'two: second'], options: ['one', 'two'], neededBy: 'soon', soonLabel: null, secretSlot: null,
      recommended: 0, recommendedWhy: 'Listed first.', operatorClass: 'O8', classProof: 'flow 1 v1 step gate-a',
    } });
    expect(raised.kind).toBe('written');
    expect(s.db.prepare('SELECT runId FROM operator_items').all()).toEqual([{ runId: null }]);
    expect(evidenceRows(s)).toEqual([]);
  });
});
