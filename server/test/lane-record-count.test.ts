// The per-lane floor count (coordinator unattended work design 2026-12-12 §6.6; plan `2026-12-12-coordinator-unattended-work.md`
// Task U1-6). `CoordStore.laneRecordCount(lane)` dispatches by lane (L3); `laneArm.ts#laneArmRowRefusal` stays pure and keeps its
// `recorded` data, which now may carry `digests.spanShort`; `laneArmAnswer.ts#sendLaneArmRefusal` prefers the refusal's own
// `detail`. The two doors that can arm `stall-unattended` pass the count of the lane they arm. One case per bullet of the task's
// Step 1. Neutral names only (prog-a, lane-a).
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { laneArmRowRefusal, laneArmRowViewOf, decideLaneArmPost, type LaneArmBaseline, type LaneArmKitRead, type LaneArmRecordCount } from '../src/coord/laneArm.js';
import { sendLaneArmRefusal } from '../src/coord/laneArmAnswer.js';
import { decideSwitchItemAct } from '../src/coord/switchItem.js';
import { FLOWS_ENGINE_LANE, LANE_ARM_LANES, LANE_ARM_RECORD_MIN, LANE_ARM_TEXT, STALL_UNATTENDED_LANE, type LaneArmLane } from '../../shared/lane-arm.js';
import type { ActorWire } from '../../shared/overlord-identity.js';
import type { DueRung, EpisodeKey, EpisodeStep } from '../src/coord/unattended.js';
import { callsIn, sourceOfSymbol, symbolOf } from './scan/symbols.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const DAY = 86_400_000;
const MIN = 60_000;
const T = Date.UTC(2026, 11, 14, 10, 0, 0);
const MIN_DIGESTS = LANE_ARM_RECORD_MIN[STALL_UNATTENDED_LANE]!;
const EXISTS: LaneArmBaseline = { ok: true, exists: true };
/** Neither lane here is a Kit launch row, so the package store is never asked of them (Kit W24). */
const NO_KIT: LaneArmKitRead = { kind: 'not-asked' };

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-lane-record-count-'), '.ccrc', 'coord.db')));
const view = (lane: LaneArmLane) => laneArmRowViewOf(lane, { kind: 'row', choice: 'shadow', updatedAt: 0, importedAt: null, imported: null });

type Open = Extract<EpisodeStep, { kind: 'open' }>;
const keyOf = (id: number, startedAt: number, program: string): EpisodeKey => ({ program, ticketId: id, startedAt });
const openStep = (id: number, program: string, startedAt: number): Open => ({
  kind: 'open', program, ticketId: id, ticketKey: `tk-${id}`, source: 'plan', coordinator: 'coord-a', startedAt, parkedRuns: 0, stepWord: null,
});
const dueR1 = (id: number, startedAt: number, program: string): DueRung => ({
  key: keyOf(id, startedAt, program), coordinator: 'coord-a', rung: 1, viaCeiling: false, longTurn: false,
  contextAtR1: { runsInReviewOrMerging: 0, openItems: 0, asks: 0 },
});
/** One shadow digest `key` for one episode of `program`, its r1 at `at`. */
const digest = (s: CoordStore, program: string, id: number, at: number, key: string): void => {
  s.openUnattended(openStep(id, program, at - 30 * MIN));
  s.markUnattendedRungs([dueR1(id, at - 30 * MIN, program)], at, 'shadow', key);
};
/** `n` digests over `programmes` programmes and `days` calendar days (round-robin, so each is covered when n allows). */
const seed = (s: CoordStore, n: number, programmes: number, days: number): void => {
  for (let i = 0; i < n; i += 1) digest(s, `prog-${String.fromCharCode(97 + (i % programmes))}`, 100 + i, T + (i % days) * DAY + 30 * MIN + i * 1000, `digest-${i}`);
};

describe('CoordStore.laneRecordCount: one dispatch by lane', () => {
  it('flows-engine answers the Flows count, with no digests field', () => {
    const s = store();
    expect(s.laneRecordCount(FLOWS_ENGINE_LANE)).toStrictEqual(s.flowShadowSends());
    expect(s.laneRecordCount(FLOWS_ENGINE_LANE)).toStrictEqual({ ok: true, value: 0 });
  });

  it('stall-unattended answers the digest count, with the span in words while short and null once met', () => {
    const s = store();
    expect(s.laneRecordCount(STALL_UNATTENDED_LANE)).toStrictEqual({ ok: true, value: 0, digests: { spanShort: '0 programmes over 0 days' } });
    seed(s, 25, 2, 1);
    expect(s.laneRecordCount(STALL_UNATTENDED_LANE)).toStrictEqual({ ok: true, value: 25, digests: { spanShort: '2 programmes over 1 days' } });
    const met = store();
    seed(met, 20, 3, 3);
    expect(met.laneRecordCount(STALL_UNATTENDED_LANE)).toStrictEqual({ ok: true, value: 20, digests: { spanShort: null } });
    const oneShort = store();
    seed(oneShort, 20, 3, 2);
    expect(oneShort.laneRecordCount(STALL_UNATTENDED_LANE)).toMatchObject({ value: 20, digests: { spanShort: '3 programmes over 2 days' } });
    const otherShort = store();
    seed(otherShort, 20, 2, 3);
    expect(otherShort.laneRecordCount(STALL_UNATTENDED_LANE)).toMatchObject({ value: 20, digests: { spanShort: '2 programmes over 3 days' } });
  });

  it('a lane with no reader answers ok:false naming it, never a 0', () => {
    const s = store();
    const noReader = LANE_ARM_LANES.filter((l) => l !== FLOWS_ENGINE_LANE && l !== STALL_UNATTENDED_LANE);
    expect(noReader.length).toBeGreaterThan(0);
    for (const lane of noReader) expect(s.laneRecordCount(lane), lane).toStrictEqual({ ok: false, detail: `no record reader for ${lane}` });
  });

  it('a throwing reader answers ok:false with its message, for either lane', () => {
    const flows = store();
    flows.db.exec('DROP TABLE flow_outcomes');
    const f = flows.laneRecordCount(FLOWS_ENGINE_LANE);
    expect(f.ok).toBe(false);
    expect(f).toStrictEqual(flows.flowShadowSends());   // the Flows reader's own answer, passed on unchanged
    const s = store();
    s.db.exec('DROP TABLE coord_unattended_episodes');
    const r = s.laneRecordCount(STALL_UNATTENDED_LANE);
    expect(r.ok).toBe(false);
    expect((r as { detail: string }).detail).toMatch(/coord_unattended_episodes/);
  });
});

describe('laneArmRowRefusal for stall-unattended over a real store', () => {
  const refusal = (s: CoordStore) => laneArmRowRefusal(STALL_UNATTENDED_LANE, view(STALL_UNATTENDED_LANE), true, EXISTS, s.laneRecordCount(STALL_UNATTENDED_LANE), NO_KIT);

  it('below the floor: shadow-record-short with the real count and the digest words', () => {
    const s = store();
    seed(s, 7, 3, 3);
    expect(refusal(s)).toStrictEqual({
      kind: 'shadow-record-short', count: 7, min: MIN_DIGESTS, detail: LANE_ARM_TEXT.recordShortDigests(7, MIN_DIGESTS, null),
    });
    expect(LANE_ARM_TEXT.recordShortDigests(7, MIN_DIGESTS, null)).toContain('digests');
    expect(LANE_ARM_TEXT.recordShortDigests(7, MIN_DIGESTS, null)).not.toContain('sends');
  });

  it('at or above the floor with a short span: refused, the span in its detail, whatever the Flows count', () => {
    const s = store();
    seed(s, 25, 2, 1);
    expect(s.flowShadowSends()).toStrictEqual({ ok: true, value: 0 });
    const v = refusal(s);
    expect(v).toStrictEqual({
      kind: 'shadow-record-short', count: 25, min: MIN_DIGESTS, detail: LANE_ARM_TEXT.recordShortDigests(25, MIN_DIGESTS, '2 programmes over 1 days'),
    });
    expect((v as { detail: string }).detail).toContain('2 programmes over 1 days');
    expect((v as { detail: string }).detail).not.toMatch(/25 of 20/);
  });

  it('a met floor and span passes', () => {
    const s = store();
    seed(s, 20, 3, 3);
    expect(refusal(s)).toBeNull();
  });

  it('flows-engine keeps its own count and floor, and its refusal carries no detail', () => {
    const s = store();
    seed(s, 25, 3, 3);   // a full unattended record never lets a Flows row through
    const v = laneArmRowRefusal(FLOWS_ENGINE_LANE, view(FLOWS_ENGINE_LANE), true, EXISTS, s.laneRecordCount(FLOWS_ENGINE_LANE), NO_KIT);
    expect(v).toStrictEqual({ kind: 'shadow-record-short', count: 0, min: LANE_ARM_RECORD_MIN[FLOWS_ENGINE_LANE] });
    expect(v).not.toHaveProperty('detail');
    const flowsCount: LaneArmRecordCount = { ok: true, value: 3 };
    expect(laneArmRowRefusal(FLOWS_ENGINE_LANE, view(FLOWS_ENGINE_LANE), true, EXISTS, flowsCount, NO_KIT)).toBeNull();
  });

  it('a count with no digests field answers exactly as before (absent, never undefined)', () => {
    const v = laneArmRowRefusal(STALL_UNATTENDED_LANE, view(STALL_UNATTENDED_LANE), true, EXISTS, { ok: true, value: 3 }, NO_KIT);
    expect(v).toStrictEqual({ kind: 'shadow-record-short', count: 3, min: MIN_DIGESTS });
  });

  it('the detail is carried through the post and the switch-item deciders', () => {
    const s = store();
    seed(s, 25, 2, 1);
    const recorded = s.laneRecordCount(STALL_UNATTENDED_LANE);
    const want = { kind: 'shadow-record-short', count: 25, min: MIN_DIGESTS, detail: LANE_ARM_TEXT.recordShortDigests(25, MIN_DIGESTS, '2 programmes over 1 days') };
    // The post decider refuses the gate first, so a caller passes another gate here, as a test drives a gated lane's live path.
    expect(decideLaneArmPost({ request: { lane: STALL_UNATTENDED_LANE, choice: 'live' }, row: view(STALL_UNATTENDED_LANE), signedIn: true, baseline: EXISTS, recorded, kit: NO_KIT, gate: null }))
      .toStrictEqual(want);
    const operator: ActorWire = { kind: 'operator', subject: 'device-a 0123abcd', issuer: 'account-gate', strength: 'operator' };
    expect(decideSwitchItemAct({ actor: operator, action: { lane: STALL_UNATTENDED_LANE, target: 'live' }, row: view(STALL_UNATTENDED_LANE), baseline: EXISTS, recorded, kit: NO_KIT, confirm: null, gate: null }))
      .toStrictEqual(want);
  });
});

describe('sendLaneArmRefusal: the shadow-record-short answer', () => {
  const send = async (verdict: Parameters<typeof sendLaneArmRefusal>[1]) => {
    const app = Fastify();
    app.get('/x', async (_req, reply) => sendLaneArmRefusal(reply, verdict));
    const res = await app.inject({ method: 'GET', url: '/x' });
    await app.close();
    return { status: res.statusCode, body: res.json() as { ok: boolean; error: string; detail: string } };
  };

  it('with a detail, answers 409 with that detail, in digest words naming the span, never "holds 25 of 20"', async () => {
    const detail = LANE_ARM_TEXT.recordShortDigests(25, 20, '2 programmes over 1 days');
    const r = await send({ kind: 'shadow-record-short', count: 25, min: 20, detail });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ ok: false, error: 'shadow-record-short', detail });
    expect(r.body.detail).toContain('2 programmes over 1 days');
    expect(r.body.detail).not.toContain('holds 25 of 20');
  });

  it('without a detail, answers recordShort\'s words byte for byte', async () => {
    const r = await send({ kind: 'shadow-record-short', count: 1, min: 3 });
    expect(r.status).toBe(409);
    expect(r.body.detail).toBe(LANE_ARM_TEXT.recordShort(1, 3));
    expect(r.body.detail).toBe('This lane goes live only after its shadow record holds 3 recorded sends to read first; it holds 1 of 3.');
  });
});

describe('the two doors that can arm stall-unattended pass the count of the lane they arm', () => {
  // The lane-arm route's handler is anonymous inside `registerCoordRoutes`, and the switch item's act is a named arrow inside
  // `registerLedgerOperatorRoutes`. Each enclosing function's source is read by symbol; where `sourceOfSymbol` cannot key a
  // nested name the enclosing function stands for it, and the decider's call is then read by `callsIn`.
  const DOORS = [
    // Settings S3 (Task 2): the route's `decideLaneArmPost` call moved into `laneArmAnswer.ts#laneArmVerdictOf`, which the route and
    // the settings writer both ask, so the one call is read there and its lane is the request's.
    { name: 'lane-arm route (via laneArmVerdictOf)', file: 'server/src/coord/laneArmAnswer.ts', symbol: 'laneArmVerdictOf', decider: 'decideLaneArmPost', lane: 'request.lane' },
    { name: 'switch-item act', file: 'server/src/coord/ledgersRoutes.ts', symbol: 'registerLedgerOperatorRoutes', decider: 'decideSwitchItemAct', lane: 'action.lane' },
  ] as const;

  for (const d of DOORS) {
    it(`${d.name}: ${d.symbol} names laneRecordCount and not flowShadowSends`, () => {
      const src = sourceOfSymbol(d.file, d.symbol);
      expect(src).toContain('laneRecordCount');
      expect(src).not.toContain('flowShadowSends');
    });
    it(`${d.name}: the ${d.decider} call's own argument is laneRecordCount(${d.lane})`, () => {
      const calls = callsIn(symbolOf(d.file, d.symbol)).filter((c) => c.name === d.decider);
      expect(calls).toHaveLength(1);
      const text = calls[0]!.args.map((a) => a.text).join(' ');
      expect(text).toContain(`laneRecordCount(${d.lane})`);
      expect(text).not.toContain('flowShadowSends');
    });
  }
});
