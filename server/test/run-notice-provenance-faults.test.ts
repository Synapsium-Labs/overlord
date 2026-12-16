// Run notice provenance, second slice (desktop polish wave 254, spec 2026-12-15 "Run notice provenance" section 4, the Fault
// row). A notice, its observation row, its mail, its delivery and its evidence row are written in ONE transaction, so a fault
// in any later write withdraws all of them, and the same call once the fault is gone sends exactly once with one evidence row.
//
// The stall notice and the checks notice are faulted through a wrapped port (`wrapStore`: a Proxy over the real store whose named
// member throws, answers false or writes and then throws, once). Four faults each: the evidence insert throws, the evidence insert
// answers false, the delivery's envelope stamp throws (a write after the observation row other than the evidence, Decision 6), and
// the evidence row is written and THEN the call throws (S1), so the proof shows the evidence row itself withdrawn.
//
// The landing cue is faulted by SQL triggers on `admission_wake_mail`, as `landing-next-mail.test.ts` does for the cue's other
// writes (Decision 9): a throw inside the cue's apply sets the landing fence, so the next apply answers `landing-fenced` and only a
// durable replay lets the cue through, once. That differs from the spec's Fault row, which has the next pass send once
// (`D-TBD-landing-cue-fault-fences`).
//
// The turn report takes the same four faults and a fifth, `supersedeTurnReports` throwing, the write after its evidence
// (Decision 6). Its door is driven through the real route over a wrapped store: a failed act answers its existing `unmeasured`
// refusal (502) with nothing persisted, and the next report sends once.
import { afterEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { checksRowDetail } from '../../shared/landing.js';
import { TURN_REPORT_LANE } from '../../shared/lane-arm.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { registerContinuityRoutes } from '../src/continuity/routes.js';
import { queueLandingNotice, queueStallNotice } from '../src/coord/rundefsTx.js';
import { stallDetail, type TurnMarkRead } from '../src/coord/stall.js';
import { turnReportAct } from '../src/coord/turnReportTx.js';
import {
  COORD, WORKER, applyCue, countsOf, cueMails, cueObservations, evidenceRows, landingMerging, landingStore, mergingRun, newStore,
  once, runRow, workingRun, wrapStore, type Wrap,
} from './runNoticeFixture.js';
import { ID_GATE_TOKEN } from './idGateFixture.js';
import { removeTmpFixtures } from './tmpHelpers.js';

let app: FastifyInstance | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  if (app) await app.close();
  app = undefined;
  removeTmpFixtures();
});

const boom = (): never => { throw new Error('boom'); };

/** The four faults of the wrapped-port cases, each a FACTORY of a wrapper for one named member that spends itself on its first
 *  call (a fresh one per case: a spent wrapper shared across cases would fault only the first). */
const FAULTS: readonly [string, () => Readonly<Record<string, Wrap>>][] = [
  ['the evidence insert throws', () => ({ insertRunNoticeMail: once(boom) })],
  ['the evidence insert answers false', () => ({ insertRunNoticeMail: once(() => false) })],
  ['the delivery envelope stamp throws', () => ({ setDeliveryEnvelope: once(boom) })],
  ['the evidence row is written and then the call throws', () => ({ insertRunNoticeMail: once((call, args) => { call(...args); return boom(); }) })],
];

describe('a fault in a later write withdraws the whole stall or checks notice, evidence included', () => {
  it.each(FAULTS)('a stall notice: %s leaves nothing; the same call after sends once with one evidence row', (_name, wraps) => {
    const real = newStore();
    const run = workingRun(real);
    const row = runRow(real, run);
    const port = wrapStore(real, wraps());
    const n = { detail: stallDetail('live', 'quiet', 1, 7), at: 5_000, toId: WORKER, kind: 'status' as const, subject: 'stall-check', body: 'b', recipient: 'sessionId' as const };
    const before = countsOf(real);
    expect(() => queueStallNotice(port, row, n)).toThrow();
    expect(countsOf(real)).toEqual(before);
    expect(real.db.isTransaction).toBe(false);

    const q = queueStallNotice(port, row, n);
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expect(countsOf(real)).toEqual({ events: before.events + 1, mails: before.mails + 1, deliveries: before.deliveries + 1, evidence: 1 });
    expect(evidenceRows(real)).toEqual([{ mailId: q.mailId, runId: run, program: 'prog-a', eventId: q.eventId, notice: 'stall' }]);
    expect(queueStallNotice(port, row, n)).toEqual({ queued: false, why: 'duplicate' });
    expect(evidenceRows(real)).toHaveLength(1);
  });

  it.each(FAULTS)('a checks notice: %s leaves nothing; the same call after sends once with one evidence row', (_name, wraps) => {
    const real = newStore();
    const { runId, e } = mergingRun(real);
    const row = runRow(real, runId);
    const port = wrapStore(real, wraps());
    const n = { detail: checksRowDetail(e, 0, 'green', 'a'.repeat(12)), at: 6_000, episode: e, toId: COORD, subject: 'checks:#42:green', body: 'green' };
    const before = countsOf(real);
    expect(() => queueLandingNotice(port, row, n)).toThrow();
    expect(countsOf(real)).toEqual(before);
    expect(real.db.isTransaction).toBe(false);

    const q = queueLandingNotice(port, row, n);
    expect(q.queued).toBe(true);
    if (!q.queued) return;
    expect(countsOf(real)).toEqual({ events: before.events + 1, mails: before.mails + 1, deliveries: before.deliveries + 1, evidence: 1 });
    expect(evidenceRows(real)).toEqual([{ mailId: q.mailId, runId, program: 'prog-a', eventId: q.eventId, notice: 'landing' }]);
    expect(queueLandingNotice(port, row, n)).toEqual({ queued: false, why: 'duplicate' });
    expect(evidenceRows(real)).toHaveLength(1);
  });
});

describe('a fault in the next-to-land cue\'s evidence insert fences the line until a durable replay (Decision 9)', () => {
  const TRIGGERS: readonly [string, string][] = [
    ['a BEFORE INSERT trigger that raises', "CREATE TRIGGER boom BEFORE INSERT ON admission_wake_mail BEGIN SELECT RAISE(ABORT, 'boom'); END;"],
    ['an AFTER INSERT trigger that raises (the evidence row is written, then the call throws)', "CREATE TRIGGER boom AFTER INSERT ON admission_wake_mail BEGIN SELECT RAISE(ABORT, 'boom'); END;"],
  ];

  it.each(TRIGGERS)('%s: the apply answers its refusal with nothing written, the next apply is fenced, and after a replay the cue goes out once with one evidence row', (_name, sql) => {
    const s = landingStore();
    const runId = landingMerging(s);
    s.db.exec(sql);
    expect(applyCue(s)).toMatchObject({ kind: 'failure', failure: { error: 'landing-db-apply', recovery: 'replay', mayApply: true } });
    const untouched = (): void => {
      expect(cueMails(s)).toEqual([]);
      expect(cueObservations(s)).toEqual([]);
      expect(evidenceRows(s)).toEqual([]);
      expect((s.db.prepare('SELECT count(*) AS c FROM mail_deliveries').get() as { c: number }).c).toBe(0);
    };
    untouched();
    expect(applyCue(s)).toEqual({ kind: 'failure', failure: { error: 'landing-fenced', recovery: 'replay' } });
    untouched();

    s.db.exec('DROP TRIGGER boom');
    expect(s.replayLandingJournal()).toMatchObject({ ok: true });
    expect(applyCue(s)).toMatchObject({ kind: 'queued' });
    const [mail] = cueMails(s);
    const [obs] = cueObservations(s);
    expect(cueMails(s)).toHaveLength(1);
    expect(evidenceRows(s)).toEqual([{ mailId: mail!.id, runId, program: 'prog-a', eventId: obs!.id, notice: 'landing' }]);
    expect(applyCue(s)).toMatchObject({ kind: 'duplicate' });
    expect(evidenceRows(s)).toHaveLength(1);
  });
});

const okMark = (stopAt: number): TurnMarkRead => ({
  ok: true, sessionId: 'u', state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 10, stopAt,
  bg: 0, bgKinds: [], bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [], crons: 0, graceUntil: null,
});
const reportInput = (stopAt: number) => ({
  report: { word: 'text' as const, text: 'zq-unique-reply-marker done', truncated: false, stopAt, sinceAt: stopAt - 100, tools: 2, plumb: 0, toolsCut: false },
  workerId: WORKER, mark: { kind: 'none' as const }, marker: okMark(stopAt), at: stopAt + 1,
});
const mask = (s: string): string => SHAPE_ONLY_MASKER.maskText(s);

/** The turn report's faults: the four above and the superseding write, which runs after its evidence. */
const REPORT_FAULTS: readonly [string, () => Readonly<Record<string, Wrap>>][] = [
  ...FAULTS,
  ['the superseding write throws', () => ({ supersedeTurnReports: once(boom) })],
];

describe('a fault in a later write withdraws the whole turn report, evidence included', () => {
  it.each(REPORT_FAULTS)('%s leaves nothing; the same report after sends once with one evidence row', (_name, wraps) => {
    const real = newStore();
    real.setLaneArm(TURN_REPORT_LANE, 'live', 5);
    const run = workingRun(real);
    const port = wrapStore(real, wraps());
    const before = countsOf(real);
    expect(() => turnReportAct(port, reportInput(5000), mask)).toThrow();
    expect(countsOf(real)).toEqual(before);
    expect(real.db.isTransaction).toBe(false);

    const sent = turnReportAct(port, reportInput(5000), mask);
    expect(sent.verdict).toEqual({ act: 'send' });
    expect(sent.mail).not.toBeNull();
    expect(countsOf(real)).toEqual({ events: before.events + 1, mails: before.mails + 1, deliveries: before.deliveries + 1, evidence: 1 });
    expect(evidenceRows(real)).toEqual([{ mailId: sent.mail!.mailId, runId: run, program: 'prog-a',
      eventId: (sent.observation as { eventId: number }).eventId, notice: 'turn-report' }]);
    expect(turnReportAct(port, reportInput(5000), mask).verdict).toEqual({ act: 'quiet', why: 'observed' });
    expect(evidenceRows(real)).toHaveLength(1);
  });
});

describe('the turn-end door answers its existing unmeasured refusal when the evidence cannot be bound', () => {
  const UUID = '11111111-2222-3333-4444-555555555555';
  const post = (a: FastifyInstance, stopAt: number) => a.inject({ method: 'POST', url: `/api/sessions/${WORKER}/report`,
    headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN },
    payload: { fromId: WORKER, fromUuid: UUID, at: stopAt + 1, kind: 'turn-end', word: 'text', text: 'zq-unique-door-marker done',
      truncated: false, stopAt, sinceAt: stopAt - 100, tools: 2, plumb: 0 } });

  it.each(REPORT_FAULTS)('%s: 502 unmeasured, nothing persisted, and the next report sends once', async (_name, wraps) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const real = newStore();
    real.setLaneArm(TURN_REPORT_LANE, 'live', 5);
    const run = workingRun(real);
    let marker = okMark(5_000);
    const a = Fastify({ logger: false });
    const unasked = async (): Promise<never> => { throw new Error('the turn-end arm reads no such port'); };
    registerContinuityRoutes(a, {
      coord: wrapStore(real, wraps()), mailToken: () => ID_GATE_TOKEN, wall: () => 1_800_000_000_000, attribute: async () => ({ ok: true }),
      attributeReader: unasked, setterStamp: unasked,
      cardRegistry: { childMark: async () => ({ kind: 'none' }), incarnation: unasked, declaredIntent: () => false },
      notice: (() => ({ recorded: true })) as never,
      turnMark: async () => marker,
    });
    await a.ready();
    app = a;
    const before = countsOf(real);
    const refused = await post(a, 5_000);
    expect([refused.statusCode, (refused.json() as { error?: string }).error]).toEqual([502, 'unmeasured']);
    expect(countsOf(real)).toEqual(before);

    marker = okMark(5_000);
    const sent = await post(a, 5_000);
    expect([sent.statusCode, sent.json()]).toEqual([200, { ok: true, verdict: 'send' }]);
    expect(countsOf(real)).toEqual({ events: before.events + 1, mails: before.mails + 1, deliveries: before.deliveries + 1, evidence: 1 });
    expect(evidenceRows(real).map((r) => [r.runId, r.notice])).toEqual([[run, 'turn-report']]);
  });
});
