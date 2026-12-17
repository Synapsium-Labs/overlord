// Run notice provenance, second slice (desktop polish wave 254; spec 2026-12-15 "Run notice provenance"). Task 1: a
// CHARACTERISATION, green on the base before any source change. It pins what today's three run-notice writers put in
// the store for a new notice and for a duplicate, so the changes that follow (a recipient check in the observation
// writer, an evidence row bound to the notice, the three transactions binding it) move only the rows they mean to.
//
// Every case runs on a fixture coord.db (`mkTmp`), with the mail, delivery and observation ids made deliberately
// different (filler mail rows with no delivery and filler transitions first), so a later change that crosses one id with
// another is a red here and not a coincidence.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mergingAtDetail, checksRowDetail } from '../../shared/landing.js';
import { TURN_REPORT_LANE } from '../../shared/lane-arm.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import { queueLandingNotice, queueStallNotice, queueSystemMail } from '../src/coord/rundefsTx.js';
import { stallDetail, type TurnMarkRead } from '../src/coord/stall.js';
import { CoordStore, type ObservedRunExpect } from '../src/coord/store.js';
import { turnReportAct } from '../src/coord/turnReportTx.js';
import {
  applyCue, countsOf, cueMails, cueObservations, evidenceRows, landingMerging, landingNoRunEntry, landingStore, reclaimTo,
  rewriteBeforeExpectingInsert,
} from './runNoticeFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const COORD = 'coord-a';
const WORKER = 'worker-a';
const HEAD = 'a'.repeat(40);
const mask = (s: string): string => SHAPE_ONLY_MASKER.maskText(s);

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-run-notice-prov-'), '.ccrc', 'coord.db')));

/** Filler first: mail rows that have no delivery (so mail ids run ahead of delivery ids) and a run that moved through
 *  several states (so observation ids run ahead of both). */
function filler(s: CoordStore): void {
  const f = s.openRun({ program: 'prog-filler', title: 'filler', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'coord-filler' });
  if (!('id' in f)) throw new Error('fixture: openRun refused');
  for (let i = 0; i < 3; i += 1) {
    s.insertMail({ fromId: 'worker-filler', fromUuid: 'worker-filler', toId: 'coord-filler', runId: f.id, kind: 'status',
      subject: `filler-${i}`, body: 'filler', artifacts: [] });
  }
  s.dispatchRun({ runId: f.id, sessionId: 'worker-filler', workspace: 'ws-filler', branch: 'ws/ws-filler', resumed: false,
    clearedAt: null, items: [] });
  for (const to of ['working', 'awaiting-review'] as const) expect(s.advance(f.id, to, 'test').ok, to).toBe(true);
}

/** A dispatched, working run of `WORKER` for `COORD`, assigned at 1_000. */
function workingRun(s: CoordStore): number {
  const r = s.openRun({ program: 'prog-a', title: 'notice', project: 'project-a', wave: 1, waveOf: 1, claimedBy: COORD }) as { id: number };
  s.dispatchRun({ runId: r.id, sessionId: WORKER, workspace: 'ws-a', branch: 'ws/ws-a', resumed: false, clearedAt: null, items: [] });
  expect(s.advance(r.id, 'working', 'test').ok).toBe(true);
  s.db.prepare('UPDATE runs SET dispatchedAt = 1000 WHERE id = ?').run(r.id);
  return r.id;
}

/** A run waiting at `merging` in a new live episode (the checks lane's fixture shape). */
function mergingRun(s: CoordStore): { runId: number; e: number } {
  const o = s.openRun({ program: 'prog-a', title: 'landing', project: 'project-a', wave: 2, waveOf: 2, claimedBy: COORD });
  if (!('id' in o)) throw new Error('fixture: openRun refused');
  s.setSession(o.id, WORKER);
  for (const to of ['dispatched', 'working', 'awaiting-review'] as const) expect(s.advance(o.id, to, 'test').ok, to).toBe(true);
  expect(s.advance(o.id, 'merging', 'coordinator', mergingAtDetail(HEAD, 42, 'live')).ok).toBe(true);
  return { runId: o.id, e: s.currentEpisode(o.id)!.e };
}

const runRow = (s: CoordStore, runId: number) => {
  const r = s.run(runId);
  if (!r.ok || r.run === null) throw new Error('fixture: run unreadable');
  return r.run;
};

interface MailRow { id: number; fromId: string; toId: string; runId: number | null; kind: string; subject: string; body: string }
interface DeliveryRow { id: number; mailId: number; toId: string; state: string }
interface EventRow { id: number; runId: number; fromState: string; toState: string; causedBy: string; detail: string }

/** The rows that are not filler: mail from `operator`, their deliveries, and the observation rows of one run. */
const noticeMail = (s: CoordStore): MailRow[] => s.db.prepare(
  "SELECT id, fromId, toId, runId, kind, subject, body FROM mail WHERE fromId = 'operator' ORDER BY id").all() as unknown as MailRow[];
const deliveriesOf = (s: CoordStore, mailId: number): DeliveryRow[] => s.db.prepare(
  'SELECT id, mailId, toId, state FROM mail_deliveries WHERE mailId = ? ORDER BY id').all(mailId) as unknown as DeliveryRow[];
const observations = (s: CoordStore, runId: number, like: string): EventRow[] => s.db.prepare(
  'SELECT id, runId, fromState, toState, causedBy, detail FROM run_events WHERE runId = ? AND detail LIKE ? ORDER BY id').all(runId, like) as unknown as EventRow[];
const mailCount = (s: CoordStore): number => (s.db.prepare('SELECT count(*) AS c FROM mail').get() as { c: number }).c;
const deliveryCount = (s: CoordStore): number => (s.db.prepare('SELECT count(*) AS c FROM mail_deliveries').get() as { c: number }).c;
const eventCount = (s: CoordStore): number => (s.db.prepare('SELECT count(*) AS c FROM run_events').get() as { c: number }).c;

/** The three ids a notice writes are pairwise different, so no assertion below can pass by crossing two of them. */
function expectIdsApart(eventId: number, mailId: number, deliveryId: number): void {
  expect(new Set([eventId, mailId, deliveryId]).size).toBe(3);
}

const okMark = (stopAt: number): TurnMarkRead => ({
  ok: true, sessionId: 'u', state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 10, stopAt,
  bg: 0, bgKinds: [], bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [], crons: 0, graceUntil: null,
});

describe('run notice provenance: what the three run-notice writers write today (characterisation)', () => {
  it('a new stall notice writes one observation, one mail and one delivery; a second identical call is a duplicate and writes nothing', () => {
    const s = store(); filler(s);
    const run = workingRun(s);
    const row = runRow(s, run);
    const detail = stallDetail('live', 'coord-ball', 1, 7);
    const n = { detail, at: 5_000, toId: WORKER, kind: 'status' as const, subject: 'stall-check: worker-a quiet', body: 'are you still there?', recipient: 'sessionId' as const };
    const first = queueStallNotice(s, row, n);
    expect(first.queued).toBe(true);
    if (!first.queued) return;
    expect(first.eventId).not.toBeNull();
    expectIdsApart(first.eventId!, first.mailId, first.deliveryId);

    const obs = observations(s, run, 'stall%');
    expect(obs).toEqual([{ id: first.eventId, runId: run, fromState: 'working', toState: 'working', causedBy: 'operator', detail }]);
    expect(noticeMail(s)).toEqual([{ id: first.mailId, fromId: 'operator', toId: WORKER, runId: run, kind: 'status',
      subject: 'stall-check: worker-a quiet', body: 'are you still there?' }]);
    expect(deliveriesOf(s, first.mailId)).toEqual([{ id: first.deliveryId, mailId: first.mailId, toId: WORKER, state: expect.any(String) }]);

    const [events, mails, deliveries] = [eventCount(s), mailCount(s), deliveryCount(s)];
    expect(queueStallNotice(s, row, n)).toEqual({ queued: false, why: 'duplicate' });
    expect([eventCount(s), mailCount(s), deliveryCount(s)]).toEqual([events, mails, deliveries]);
  });

  it('a new landing checks notice writes one observation, one mail and one delivery; a second identical call is a duplicate and writes nothing', () => {
    const s = store(); filler(s);
    const { runId, e } = mergingRun(s);
    const row = runRow(s, runId);
    const detail = checksRowDetail(e, 0, 'green', 'a'.repeat(12));
    const n = { detail, at: 6_000, episode: e, toId: COORD, subject: 'checks:#42:green', body: 'the checks are green' };
    const first = queueLandingNotice(s, row, n);
    expect(first.queued).toBe(true);
    if (!first.queued) return;
    expect(first.eventId).not.toBeNull();
    expectIdsApart(first.eventId!, first.mailId, first.deliveryId);

    expect(observations(s, runId, 'landing:checks:%')).toEqual([{ id: first.eventId, runId, fromState: 'merging', toState: 'merging',
      causedBy: 'operator', detail }]);
    expect(noticeMail(s)).toEqual([{ id: first.mailId, fromId: 'operator', toId: COORD, runId, kind: 'status',
      subject: 'checks:#42:green', body: 'the checks are green' }]);
    expect(deliveriesOf(s, first.mailId)).toEqual([{ id: first.deliveryId, mailId: first.mailId, toId: COORD, state: expect.any(String) }]);

    const [events, mails, deliveries] = [eventCount(s), mailCount(s), deliveryCount(s)];
    expect(queueLandingNotice(s, row, n)).toEqual({ queued: false, why: 'duplicate' });
    expect([eventCount(s), mailCount(s), deliveryCount(s)]).toEqual([events, mails, deliveries]);
  });

  it('a live turn report writes one observation, one mail and one delivery; the same report again is quiet and writes nothing', () => {
    const s = store(); filler(s);
    s.setLaneArm(TURN_REPORT_LANE, 'live', 5);
    const run = workingRun(s);
    const input = {
      report: { word: 'text' as const, text: 'zq-unique-reply-marker done', truncated: false, stopAt: 5000, sinceAt: 4900, tools: 2, plumb: 0, toolsCut: false },
      workerId: WORKER, mark: { kind: 'none' as const }, marker: okMark(5000), at: 5001,
    };
    const first = turnReportAct(s, input, mask);
    expect(first.verdict).toEqual({ act: 'send' });
    expect(first.observation).toMatchObject({ recorded: true });
    expect(first.mail).not.toBeNull();
    const eventId = (first.observation as { eventId: number }).eventId;
    expectIdsApart(eventId, first.mail!.mailId, first.mail!.deliveryId);
    expect(first.runId).toBe(run);
    expect(first.coordinatorId).toBe(COORD);

    expect(observations(s, run, 'turn-report%')).toEqual([{ id: eventId, runId: run, fromState: 'working', toState: 'working',
      causedBy: 'operator', detail: 'turn-report:5000' }]);
    const mail = noticeMail(s);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ id: first.mail!.mailId, fromId: 'operator', toId: COORD, runId: run, subject: 'turn-report' });
    expect(mail[0]!.body).toContain('zq-unique-reply-marker done');
    expect(deliveriesOf(s, first.mail!.mailId)).toEqual([{ id: first.mail!.deliveryId, mailId: first.mail!.mailId, toId: COORD, state: expect.any(String) }]);

    const [events, mails, deliveries] = [eventCount(s), mailCount(s), deliveryCount(s)];
    const second = turnReportAct(s, input, mask);
    expect(second.verdict).toEqual({ act: 'quiet', why: 'observed' });
    expect(second.mail).toBeNull();
    expect([eventCount(s), mailCount(s), deliveryCount(s)]).toEqual([events, mails, deliveries]);
  });

  it('a shadow stall row and an unmailed checks episode row each write one observation row and no mail', () => {
    const s = store(); filler(s);
    const run = workingRun(s);
    const mails = mailCount(s);
    const deliveries = deliveryCount(s);
    const shadowDetail = stallDetail('shadow', 'coord-ball', 1, 9);
    const shadow = s.recordStallObservation(run, shadowDetail, 7_000);
    expect(shadow.recorded).toBe(true);
    expect(observations(s, run, 'stall%')).toEqual([{ id: (shadow as { eventId: number }).eventId, runId: run, fromState: 'working',
      toState: 'working', causedBy: 'operator', detail: shadowDetail }]);
    expect(s.recordStallObservation(run, shadowDetail, 7_001)).toEqual({ recorded: false, why: 'duplicate' });

    const { runId, e } = mergingRun(s);
    const mails2 = mailCount(s);
    const deliveries2 = deliveryCount(s);
    const checksDetail = checksRowDetail(e, 0, 'open');
    const checks = s.recordObservation(runId, checksDetail, 7_100, { kind: 'episode', episode: e });
    expect(checks.recorded).toBe(true);
    expect(observations(s, runId, 'landing:checks:%')).toEqual([{ id: (checks as { eventId: number }).eventId, runId, fromState: 'merging',
      toState: 'merging', causedBy: 'operator', detail: checksDetail }]);
    expect(s.recordObservation(runId, checksDetail, 7_101, { kind: 'episode', episode: e })).toEqual({ recorded: false, why: 'duplicate' });

    expect([mailCount(s), deliveryCount(s)]).toEqual([mails2, deliveries2]);
    expect([mails2, deliveries2]).toEqual([mails, deliveries]);
    expect(noticeMail(s)).toEqual([]);
  });
});

describe("the observation writer's recipient check", () => {
  const forCoord: ObservedRunExpect = { column: 'claimedBy', id: COORD, program: 'prog-a' };
  const detailOf = (n: number): string => `recipient-check:${n}`;
  /** A hand-built working run, claimed by `COORD`, worked by `WORKER`, of `prog-a`. */
  const fresh = (): { s: CoordStore; runId: number } => { const s = store(); return { s, runId: workingRun(s) }; };
  const rowsOf = (s: CoordStore, runId: number): number => observations(s, runId, 'recipient-check:%').length;
  /** The run's claimant changed under the caller (a reclaim or a hand-over between its read and this write). */
  const reclaim = (s: CoordStore, runId: number, to: string): void => {
    s.db.prepare('UPDATE runs SET claimedBy = ? WHERE id = ?').run(to, runId);
  };

  it('active, expect claimedBy matching: recorded', () => {
    const { s, runId } = fresh();
    const seen = s.recordObservation(runId, detailOf(1), 2_000, { kind: 'active', expect: forCoord });
    expect(seen.recorded).toBe(true);
    expect(rowsOf(s, runId)).toBe(1);
  });

  it('episode, expect claimedBy matching: recorded', () => {
    const s = store();
    const { runId, e } = mergingRun(s);
    const seen = s.recordObservation(runId, detailOf(1), 2_000, { kind: 'episode', episode: e, expect: forCoord });
    expect(seen.recorded).toBe(true);
    expect(rowsOf(s, runId)).toBe(1);
  });

  it('active, claimant changed: recipient-changed and no row', () => {
    const { s, runId } = fresh();
    reclaim(s, runId, 'coord-b');
    expect(s.recordObservation(runId, detailOf(1), 2_000, { kind: 'active', expect: forCoord }))
      .toEqual({ recorded: false, why: 'recipient-changed' });
    expect(rowsOf(s, runId)).toBe(0);
  });

  it('episode, claimant changed: recipient-changed and no row', () => {
    const s = store();
    const { runId, e } = mergingRun(s);
    reclaim(s, runId, 'coord-b');
    expect(s.recordObservation(runId, detailOf(1), 2_000, { kind: 'episode', episode: e, expect: forCoord }))
      .toEqual({ recorded: false, why: 'recipient-changed' });
    expect(rowsOf(s, runId)).toBe(0);
  });

  it('active, expect sessionId: a run whose worker changed is recipient-changed', () => {
    const { s, runId } = fresh();
    const forWorker: ObservedRunExpect = { column: 'sessionId', id: WORKER, program: 'prog-a' };
    expect(s.recordObservation(runId, detailOf(1), 2_000, { kind: 'active', expect: forWorker }).recorded).toBe(true);
    s.db.prepare('UPDATE runs SET sessionId = ? WHERE id = ?').run('worker-b', runId);
    expect(s.recordObservation(runId, detailOf(2), 2_001, { kind: 'active', expect: forWorker }))
      .toEqual({ recorded: false, why: 'recipient-changed' });
    expect(rowsOf(s, runId)).toBe(1);
  });

  it('wrong programme: recipient-changed', () => {
    const { s, runId } = fresh();
    expect(s.recordObservation(runId, detailOf(1), 2_000, { kind: 'active', expect: { ...forCoord, program: 'prog-b' } }))
      .toEqual({ recorded: false, why: 'recipient-changed' });
    expect(rowsOf(s, runId)).toBe(0);
  });

  it('the identity check precedes the duplicate check: an existing detail with a changed claimant answers recipient-changed', () => {
    const { s, runId } = fresh();
    expect(s.recordObservation(runId, detailOf(1), 2_000, { kind: 'active', expect: forCoord }).recorded).toBe(true);
    expect(s.recordObservation(runId, detailOf(1), 2_001, { kind: 'active', expect: forCoord }))
      .toEqual({ recorded: false, why: 'duplicate' });
    reclaim(s, runId, 'coord-b');
    expect(s.recordObservation(runId, detailOf(1), 2_002, { kind: 'active', expect: forCoord }))
      .toEqual({ recorded: false, why: 'recipient-changed' });
    expect(rowsOf(s, runId)).toBe(1);
  });

  it('an absent or inactive run is still run-gone, never recipient-changed', () => {
    const { s, runId } = fresh();
    reclaim(s, runId, 'coord-b');
    s.db.prepare("UPDATE runs SET state = 'done' WHERE id = ?").run(runId);
    expect(s.recordObservation(runId, detailOf(1), 2_000, { kind: 'active', expect: forCoord }))
      .toEqual({ recorded: false, why: 'run-gone' });
    expect(s.recordObservation(runId + 1_000, detailOf(1), 2_000, { kind: 'active', expect: forCoord }))
      .toEqual({ recorded: false, why: 'run-gone' });
  });

  it("no expectation: today's answers", () => {
    const { s, runId } = fresh();
    reclaim(s, runId, 'coord-b');
    const first = s.recordObservation(runId, detailOf(1), 2_000, { kind: 'active' });
    expect(first.recorded).toBe(true);
    expect(s.recordObservation(runId, detailOf(1), 2_001, { kind: 'active' })).toEqual({ recorded: false, why: 'duplicate' });
    expect(s.recordObservation(runId + 1_000, detailOf(1), 2_002, { kind: 'active' })).toEqual({ recorded: false, why: 'run-gone' });
    expect(rowsOf(s, runId)).toBe(1);
  });

  it('the admission arm still answers run-gone for its own mismatch', () => {
    const s = store();
    const o = s.openRun({ program: 'prog-a', title: 'waiting', project: 'project-a', wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in o)) throw new Error('fixture: openRun refused');
    s.stampAdmissionWait(o.id, 1_000);
    const refusedAt = s.admissionWaiters().find((w) => w.runId === o.id)!.lastRefusedAt;
    const admission = (claimedBy: string, program: string) => ({ kind: 'admission' as const, refusedAt, claimedBy, program });
    expect(s.recordObservation(o.id, detailOf(1), 2_000, admission('coord-b', 'prog-a'))).toEqual({ recorded: false, why: 'run-gone' });
    expect(s.recordObservation(o.id, detailOf(1), 2_000, admission(COORD, 'prog-b'))).toEqual({ recorded: false, why: 'run-gone' });
    expect(rowsOf(s, o.id)).toBe(0);
    expect(s.recordObservation(o.id, detailOf(1), 2_000, admission(COORD, 'prog-a')).recorded).toBe(true);
  });

  it('insertStallObservation with an expectation answers as the active arm does', () => {
    const { s, runId } = fresh();
    expect(s.insertStallObservation(runId, detailOf(1), 2_000, forCoord).recorded).toBe(true);
    expect(s.insertStallObservation(runId, detailOf(1), 2_001, forCoord)).toEqual({ recorded: false, why: 'duplicate' });
    reclaim(s, runId, 'coord-b');
    expect(s.insertStallObservation(runId, detailOf(2), 2_002, forCoord)).toEqual({ recorded: false, why: 'recipient-changed' });
    expect(rowsOf(s, runId)).toBe(1);
    // The three-argument form is today's.
    expect(s.insertStallObservation(runId, detailOf(3), 2_003).recorded).toBe(true);
    expect(rowsOf(s, runId)).toBe(2);
  });
});

describe('a new stall or landing notice binds its evidence in its own transaction', () => {
  const stallN = (toId: string, recipient: 'claimedBy' | 'sessionId', over: { detail?: string; subject?: string } = {}) => ({
    detail: over.detail ?? stallDetail('live', 'coord-ball', 1, 7), at: 5_000, toId, kind: 'status' as const,
    subject: over.subject ?? 'stall notice', body: 'a stall notice body', recipient,
  });
  /** The ids a notice wrote are pairwise different, and the one evidence row binds exactly them. */
  const expectBound = (s: CoordStore, q: { mailId: number; deliveryId: number; eventId: number | null }, runId: number, notice: string): void => {
    expect(q.eventId).not.toBeNull();
    expectIdsApart(q.eventId!, q.mailId, q.deliveryId);
    expect(evidenceRows(s)).toEqual([{ mailId: q.mailId, runId, program: 'prog-a', eventId: q.eventId, notice }]);
  };

  it('a worker stall notice (recipient sessionId) writes one evidence row: the new mail, the run, its programme, the observation and the word stall', () => {
    const s = store(); filler(s);
    const run = workingRun(s);
    const q = queueStallNotice(s, runRow(s, run), stallN(WORKER, 'sessionId'));
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expectBound(s, q, run, 'stall');
    expect(noticeMail(s).map((m) => m.id)).toEqual([q.mailId]);
  });

  it('a coordinator report (recipient claimedBy) writes one evidence row with the word stall', () => {
    const s = store(); filler(s);
    const run = workingRun(s);
    const q = queueStallNotice(s, runRow(s, run), stallN(COORD, 'claimedBy', { detail: stallDetail('live', 'quiet', 2, 7), subject: 'stall report' }));
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expectBound(s, q, run, 'stall');
  });

  it('a checks notice writes one evidence row with the word landing', () => {
    const s = store(); filler(s);
    const { runId, e } = mergingRun(s);
    const q = queueLandingNotice(s, runRow(s, runId), { detail: checksRowDetail(e, 0, 'green', 'a'.repeat(12)), at: 6_000, episode: e, toId: COORD, subject: 'checks:#42:green', body: 'green' });
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expectBound(s, q, runId, 'landing');
  });

  it('the next-to-land cue of a run episode writes one evidence row with the word landing', () => {
    const s = landingStore();
    const runId = landingMerging(s);
    expect(applyCue(s)).toMatchObject({ kind: 'queued' });
    const [mail] = cueMails(s);
    const [obs] = cueObservations(s);
    expect(evidenceRows(s)).toEqual([{ mailId: mail!.id, runId, program: 'prog-a', eventId: obs!.id, notice: 'landing' }]);
    expect(applyCue(s)).toMatchObject({ kind: 'duplicate' });
    expect(evidenceRows(s)).toHaveLength(1);
  });

  it.each([
    ['a worker stall notice', 'sessionId' as const, WORKER, 'worker-b'],
    ['a coordinator report', 'claimedBy' as const, COORD, 'coord-b'],
  ])('%s to a recipient that changed after the caller read it writes nothing and answers recipient-changed; the fresh recipient is sent once', (_name, column, toId, fresh) => {
    const s = store(); filler(s);
    const run = workingRun(s);
    const row = runRow(s, run);
    s.db.prepare(`UPDATE runs SET ${column} = ? WHERE id = ?`).run(fresh, run);
    const before = countsOf(s);
    expect(queueStallNotice(s, row, stallN(toId, column))).toEqual({ queued: false, why: 'recipient-changed' });
    expect(countsOf(s)).toEqual(before);
    const q = queueStallNotice(s, row, stallN(fresh, column));
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expectBound(s, q, run, 'stall');
    expect(noticeMail(s).map((m) => m.toId)).toEqual([fresh]);
  });

  it('a checks notice to a claimant that changed answers recipient-changed and writes nothing; the fresh claimant is sent once', () => {
    const s = store(); filler(s);
    const { runId, e } = mergingRun(s);
    const row = runRow(s, runId);
    const n = (toId: string) => ({ detail: checksRowDetail(e, 0, 'green', 'a'.repeat(12)), at: 6_000, episode: e, toId, subject: 'checks:#42:green', body: 'green' });
    s.db.prepare('UPDATE runs SET claimedBy = ? WHERE id = ?').run('coord-b', runId);
    const before = countsOf(s);
    expect(queueLandingNotice(s, row, n(COORD))).toEqual({ queued: false, why: 'recipient-changed' });
    expect(countsOf(s)).toEqual(before);
    const q = queueLandingNotice(s, row, n('coord-b'));
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expectBound(s, q, runId, 'landing');
  });

  it('a duplicate writes no second mail and no evidence, and an older mail written by hand keeps none', () => {
    const s = store(); filler(s);
    const run = workingRun(s);
    const older = s.insertMail({ fromId: 'operator', fromUuid: 'operator', toId: WORKER, runId: run, kind: 'status', subject: 'older notice', body: 'b', artifacts: [] });
    const row = runRow(s, run);
    const n = stallN(WORKER, 'sessionId');
    const first = queueStallNotice(s, row, n);
    expect(first.queued).toBe(true);
    if (!first.queued) return;
    const after = countsOf(s);
    expect(queueStallNotice(s, row, n)).toEqual({ queued: false, why: 'duplicate' });
    expect(countsOf(s)).toEqual(after);
    expect(evidenceRows(s).map((r) => r.mailId)).toEqual([first.mailId]);
    expect(evidenceRows(s).map((r) => r.mailId)).not.toContain(older.id);
  });

  it('a duplicate checks notice writes no second mail and no evidence', () => {
    const s = store(); filler(s);
    const { runId, e } = mergingRun(s);
    const row = runRow(s, runId);
    const n = { detail: checksRowDetail(e, 0, 'green', 'a'.repeat(12)), at: 6_000, episode: e, toId: COORD, subject: 'checks:#42:green', body: 'green' };
    const first = queueLandingNotice(s, row, n);
    expect(first.queued).toBe(true);
    const after = countsOf(s);
    expect(queueLandingNotice(s, row, n)).toEqual({ queued: false, why: 'duplicate' });
    expect(countsOf(s)).toEqual(after);
  });

  it('a run-less stall notice and the cue of a no-run entry write mail and no evidence', () => {
    const s = store(); filler(s);
    const q = queueStallNotice(s, null, stallN(COORD, 'claimedBy', { subject: 'run-less notice' }));
    expect(q).toMatchObject({ queued: true, eventId: null });
    expect(evidenceRows(s)).toEqual([]);
    const l = landingStore();
    landingNoRunEntry(l);
    expect(applyCue(l)).toMatchObject({ kind: 'queued' });
    expect(cueMails(l)).toHaveLength(1);
    expect(cueMails(l)[0]).toMatchObject({ toId: 'creator-a', runId: null });
    expect(evidenceRows(l)).toEqual([]);
  });

  it('shadow rows, push-only rungs, the brief retry row, the checks lane\'s unmailed rows and ordinary session mail write no evidence', () => {
    const s = store(); filler(s);
    const run = workingRun(s);
    expect(s.recordStallObservation(run, stallDetail('shadow', 'quiet', 1, 9), 7_000).recorded).toBe(true);
    expect(s.recordStallObservation(run, stallDetail('live', 'quiet', 3, 9), 7_001).recorded).toBe(true);
    expect(s.recordStallObservation(run, 'brief-retry', 7_002).recorded).toBe(true);
    const { runId, e } = mergingRun(s);
    expect(s.recordObservation(runId, checksRowDetail(e, 0, 'open'), 7_100, { kind: 'episode', episode: e }).recorded).toBe(true);
    const q = queueSystemMail(s, { program: 'prog-a', wave: 1, waveOf: 1 },{ fromId: 'operator', toId: COORD, runId: run, kind: 'status', subject: 'ordinary', body: 'b' });
    expect(q.queued).toBe(true);
    expect(evidenceRows(s)).toEqual([]);
  });
});

describe('a live turn report binds its evidence in its own transaction', () => {
  const reportInput = (stopAt: number) => ({
    report: { word: 'text' as const, text: 'zq-unique-reply-marker done', truncated: false, stopAt, sinceAt: stopAt - 100, tools: 2, plumb: 0, toolsCut: false },
    workerId: WORKER, mark: { kind: 'none' as const }, marker: okMark(stopAt), at: stopAt + 1,
  });
  const liveStore = (): CoordStore => { const s = store(); filler(s); s.setLaneArm(TURN_REPORT_LANE, 'live', 5); return s; };

  it('a send writes one evidence row: the new mail, the run, its programme, the observation and the word turn-report', () => {
    const s = liveStore();
    const run = workingRun(s);
    const before = countsOf(s);
    const first = turnReportAct(s, reportInput(5000), mask);
    expect(first.verdict).toEqual({ act: 'send' });
    expect(first.observation).toMatchObject({ recorded: true });
    const eventId = (first.observation as { eventId: number }).eventId;
    expectIdsApart(eventId, first.mail!.mailId, first.mail!.deliveryId);
    expect(evidenceRows(s)).toEqual([{ mailId: first.mail!.mailId, runId: run, program: 'prog-a', eventId, notice: 'turn-report' }]);
    expect(countsOf(s)).toEqual({ events: before.events + 1, mails: before.mails + 1, deliveries: before.deliveries + 1, evidence: 1 });

    // The same report again is quiet and binds nothing more; a later report is a new mail with its own evidence row.
    expect(turnReportAct(s, reportInput(5000), mask).verdict).toEqual({ act: 'quiet', why: 'observed' });
    expect(evidenceRows(s)).toHaveLength(1);
    const later = turnReportAct(s, reportInput(6000), mask);
    expect(later.verdict).toEqual({ act: 'send' });
    expect(evidenceRows(s).map((r) => [r.mailId, r.notice])).toEqual([[first.mail!.mailId, 'turn-report'], [later.mail!.mailId, 'turn-report']]);
  });

  it('a claimant that changed between the binding read and the observation write answers recipient-changed and writes nothing', () => {
    const s = liveStore();
    const run = workingRun(s);
    const seam = rewriteBeforeExpectingInsert(s, reclaimTo('coord-b'));
    const before = countsOf(s);
    const refused = turnReportAct(seam.store, reportInput(5000), mask);
    expect(seam.fired()).toBe(true);
    expect(refused.verdict).toEqual({ act: 'send' });
    expect(refused.observation).toEqual({ recorded: false, why: 'recipient-changed' });
    expect(refused.mail).toBeNull();
    expect(countsOf(s)).toEqual(before);
    expect(observations(s, run, 'turn-report%')).toEqual([]);

    // The fresh claimant is sent the same report once, with its evidence row.
    const again = turnReportAct(s, reportInput(5000), mask);
    expect(again.verdict).toEqual({ act: 'send' });
    expect(again.coordinatorId).toBe('coord-b');
    expect(noticeMail(s).map((m) => m.toId)).toEqual(['coord-b']);
    expect(evidenceRows(s)).toEqual([{ mailId: again.mail!.mailId, runId: run, program: 'prog-a',
      eventId: (again.observation as { eventId: number }).eventId, notice: 'turn-report' }]);
  });

  it('a shadow row writes no evidence, no mail and carries no expectation', () => {
    const s = store(); filler(s);
    const run = workingRun(s);
    const seam = rewriteBeforeExpectingInsert(s, reclaimTo('coord-b'));
    const before = countsOf(s);
    const shadow = turnReportAct(seam.store, reportInput(5000), mask);
    expect(shadow.verdict).toEqual({ act: 'shadow' });
    expect(shadow.observation).toMatchObject({ recorded: true });
    expect(seam.calls()).toBe(0);
    expect(countsOf(s)).toEqual({ ...before, events: before.events + 1 });
    expect(evidenceRows(s)).toEqual([]);
    expect(observations(s, run, 'turn-report-shadow:%')).toHaveLength(1);
  });
});
