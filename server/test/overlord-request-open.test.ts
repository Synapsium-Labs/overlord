// Overlord W2, request record PR B, Task B3 step 1 (plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md §6, §8):
// the open door, `POST /api/overlord/requests` of `coord/overlordRequestRoutes.ts`, over a real fixture `coord.db`.
//
// THE DOUBLES. The gate is a stub that records its calls and passes (or refuses, in its refused mode); the act journal port is a
// counting double (RQ18, F1: every refusal leaves its count at zero); the private store is a double whose citing read answers from
// a map and whose `moveMessage` records its calls; the shortlist reads a real store with no agent link; the decision model is the
// request-door harness's real `gatherDecisions` over a double adapter. Neutral names only (`lane-a`, `prog-a`, `overlord-a`).
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest, type LightMyRequestResponse } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DECISION_QUESTIONS } from '../../shared/decisionModel.js';
import { OP_KEY_HEADER } from '../../shared/continuity-door.js';
import { ROOT_FOUND_WINDOW_MS } from '../../shared/overlordRequests.js';
import { isMessageState, type MessageActor, type MessageEvent } from '../../shared/operatorMessages.js';
import { messageMove } from '../src/operatorModel/messages.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import { refuseRoute } from '../src/refuse.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { measuredLabelsOf } from '../src/coord/labelSources.js';
import { routingCheckRecord } from '../src/coord/labelQueue.js';
import { newestRecordPartsOf } from '../src/coord/labelQueueStore.js';
import { actById, actRowById, openRequestActChecks, type ActJournalPort } from '../src/coord/overlordActsStore.js';
import { citationMovesOf } from '../src/coord/overlordRequestDoors.js';
import type { CitationFact } from '../src/coord/overlordRequests.js';
import { registerOverlordRequestRoutes, type OverlordRequestRoutesDeps } from '../src/coord/overlordRequestRoutes.js';
import { movesOf, requestById } from '../src/coord/overlordRequestStore.js';
import { fakeTime } from './fakeTime.js';
import {
  NOW, SECRET, SHADOW, countOf, decisionDouble, moveRequest, openProgrammes, tableCounts, useRigs, makeRig, type Rig,
} from './requestDoorHarness.js';

const TOKEN = 'c'.repeat(64);
const HEX_OF_A = 'a'.repeat(64);
const OVERLORD = 'overlord-a';
const OVERLORD_UUID = 'u-overlord-a';

// ------------------------------------------------------------------------------------------------------------------ the doubles

interface JournalDouble extends ActJournalPort { appends: number; records: string[]; full: { kind: string; requestId?: number; actId?: number }[] }
const journalDouble = (): JournalDouble => {
  const j: JournalDouble = {
    appends: 0, records: [], full: [],
    appendInTx(_db: DatabaseSync, records, apply) {
      j.appends += 1;
      for (const r of records) { j.records.push(r.kind); j.full.push(r as never); }
      apply();
      return { ok: true as const, sequence: j.appends };
    },
  };
  return j;
};

type Fact = { kind: 'measured'; value: 'absent' | { state: string; at: number; sha256: string; hashMatches: boolean } }
  | { kind: 'unmeasured'; why: string };
interface CitationsDouble {
  facts: Map<number, Fact>;
  moves: { id: number; event: string; actor: string; at: number }[];
  readers: unknown[];
  mode: 'ok' | 'refuse' | 'throw';
  api: NonNullable<OverlordRequestRoutesDeps['citations']>;
}
const citationsDouble = (): CitationsDouble => {
  const d: CitationsDouble = {
    facts: new Map(), moves: [], readers: [], mode: 'ok',
    api: {
      citedMessageFacts: (id: number, reader: unknown) => { d.readers.push(reader); return d.facts.get(id) ?? { kind: 'measured', value: 'absent' }; },
      moveMessage: (id: number, event: string, actor: string, at: number) => {
        d.moves.push({ id, event, actor, at });
        if (d.mode === 'throw') throw new Error('the private store fell over');
        if (d.mode === 'refuse') return { ok: false, error: 'write-failed', detail: 'the write failed' };
        // The private store's answer, from its own decider (`messageMove`, over the real move table and the event's actors): a
        // move it refuses is refused here, and a move it takes is kept, so the next read sees it (review 5905 F3, review 5918 A2).
        const f = d.facts.get(id);
        const from = f !== undefined && f.kind === 'measured' && f.value !== 'absent' ? f.value.state : 'unknown';
        const v = isMessageState(from)
          ? messageMove({ state: from, queuedAt: null, deliveredAt: null, pickedUpAt: null }, event as MessageEvent, actor as MessageActor)
          : null;
        if (v === null || !v.ok) return { ok: false, error: 'bad-transition', detail: 'move' };
        const to = v.next;
        if (f !== undefined && f.kind === 'measured' && f.value !== 'absent') d.facts.set(id, { ...f, value: { ...f.value, state: to } });
        return { ok: true, value: { id, changed: to !== from, state: to, from } };
      },
    } as never,
  };
  return d;
};
const settledAt = (at: number, over: Partial<{ state: string; hashMatches: boolean }> = {}): Fact =>
  ({ kind: 'measured', value: { state: 'settled', at, sha256: HEX_OF_A, hashMatches: true, ...over } });

const rungOf = (rung: string) => ({ kind: 'read', rung: { rung, operatorRung: rung, binding: [], readBy: [] } });

interface Harness {
  rig: Rig; app: FastifyInstance; journal: JournalDouble; cit: CitationsDouble;
  gate: { calls: string[]; mode: 'pass' | 'refused' }; rung: { value: string };
  ask: ReturnType<typeof decisionDouble> | null;
}

const apps: FastifyInstance[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const a of apps.splice(0)) await a.close(); });
useRigs();

/** `onTurn` and `onShortlistLinks` run inside two of the open door's awaits (the citing reads' turn read, and the shortlist's
 *  touched read, which asks `links` whenever a path is expected), so a case can move the rung while the door waits. */
async function harness(o: {
  decisions?: Parameters<typeof decisionDouble>[1] | 'absent'; rung?: string; citations?: false;
  onTurn?: (rung: { value: string }) => void; onShortlistLinks?: (rung: { value: string }) => void;
} = {}): Promise<Harness> {
  const rig = await makeRig();
  const app = Fastify({ logger: false });
  apps.push(app);
  const journal = journalDouble();
  const cit = citationsDouble();
  const gate = { calls: [] as string[], mode: 'pass' as 'pass' | 'refused' };
  const rung = { value: o.rung ?? 'full' };
  const ask = o.decisions === undefined || o.decisions === 'absent' ? null : decisionDouble(rig.db, o.decisions);
  const ft = fakeTime({ wallMs: NOW });
  const deps: OverlordRequestRoutesDeps = {
    mailToken: () => TOKEN,
    gate: (async (_req: FastifyRequest, reply: FastifyReply, door: string) => {
      gate.calls.push(door);
      if (gate.mode === 'refused') { void refuseRoute(reply, 'capability-missing', { detail: 'overlord-route-v1' }); return { kind: 'refused' }; }
      return { kind: 'pass', caller: { ok: true, sessionId: OVERLORD, uuid: OVERLORD_UUID, actor: serverActorOf('lane-a') },
        generation: { id: 2, n: 1, term: 1 } };
    }) as never,
    coord: rig.coord,
    journal,
    citations: o.citations === false ? undefined : cit.api,
    shortlist: {
      links: () => { o.onShortlistLinks?.(rung); return []; }, io: { overlordHistory: async () => { throw new Error('no agent in this fixture'); } } as never,
      time: { clock: ft.ports.clock, scheduler: ft.ports.scheduler },
    },
    ask: ask?.deps,
    ladder: (() => rungOf(rung.value)) as never,
    isolation: () => ({ kind: 'measured', word: 'shared-user', cause: 'local-mode' }),
    turn: async () => { o.onTurn?.(rung); return 'done'; },
    masker: { maskText: (t) => t.split(SECRET).join('[masked]') },
    now: () => NOW,
  };
  registerOverlordRequestRoutes(app, deps);
  await app.ready();
  return { rig, app, journal, cit, gate, rung, ask };
}

let keySeq = 0;
const freshKey = (): string => (++keySeq).toString(16).padStart(32, '0');
/** One call of the open door: the box token, a fresh operation key, the caller's pair spliced into the body. */
function open(h: Harness, fields: Record<string, unknown>, o: { key?: string | null; headers?: Record<string, string> } = {}): Promise<LightMyRequestResponse> {
  const headers: Record<string, string> = { [MAIL_TOKEN_HEADER]: TOKEN, ...(o.headers ?? {}) };
  if (o.key !== null) headers[OP_KEY_HEADER] = o.key ?? freshKey();
  return h.app.inject({ method: 'POST', url: '/api/overlord/requests', headers, payload: { byId: OVERLORD, byUuid: OVERLORD_UUID, ...fields } as never });
}
interface OpenAnswer {
  ok: boolean; error?: string; detail?: string; id?: number;
  request?: { id: number; state: string; revision: number }; act?: { id: number }; shortlist?: unknown; marks?: unknown[];
}
const answerOf = (res: LightMyRequestResponse): OpenAnswer => res.json() as OpenAnswer;
const requestCount = (h: Harness): number => countOf(h.rig, 'overlord_requests');

/** What a refusal must leave untouched: no journal append, every table's row count, no message move. */
function expectNothingWritten(h: Harness, before: Record<string, number>): void {
  expect(h.journal.appends).toBe(0);
  expect(h.cit.moves).toEqual([]);
  expect(tableCounts(h.rig)).toEqual(before);
  expect(requestCount(h)).toBe(0);
}

/** A live claim of prog-a (led by lane-a) on one path, so the shortlist has one candidate. */
function claimFor(h: Harness, runId: number): void {
  h.rig.db.prepare("INSERT INTO claims (project, heldBy, heldByUuid, intent, runId, state, createdAt, renewedAt, expiresAt, hardExpiresAt) "
    + "VALUES ('project-a', 'lane-a', 'u-lane-a', '', ?, 'live', ?, ?, ?, ?)").run(runId, NOW - 10, NOW - 5, NOW + 60_000, NOW + 120_000);
  const claimId = (h.rig.db.prepare('SELECT max(id) AS id FROM claims').get() as { id: number }).id;
  h.rig.db.prepare('INSERT INTO claim_paths (claimId, project, path) VALUES (?, ?, ?)').run(claimId, 'project-a', 'src/x.ts');
}

/** prog-a with pinned goals and a live claim, then one open with programme.pick armed in shadow; answers the new request's id. */
async function openWithShadowPick(h: Harness): Promise<number> {
  const { runA } = openProgrammes(h.rig);
  h.rig.db.prepare("UPDATE programs SET inShort = ?, inShortAt = ? WHERE slug = 'prog-a'").run('ship the fixture', NOW - 5_000);
  claimFor(h, runA);
  const res = await open(h, { summary: 'route me' });
  expect(res.statusCode).toBe(200);
  const a = answerOf(res);
  expect((a.shortlist as { candidates: { programme: string }[] }).candidates.map((c) => c.programme)).toEqual(['prog-a']);
  expect(a.marks!.length).toBeGreaterThan(0);
  return a.request!.id;
}

// ----------------------------------------------------------------------------------------------------------------------- cases

describe('the open door (Task B3)', () => {
  it('the happy path: a root request citing two settled messages opens, spends both after the commit, and answers the shortlist and the marks', async () => {
    const h = await harness();
    h.cit.facts.set(11, settledAt(NOW - 1000));
    h.cit.facts.set(12, settledAt(NOW - 1000));
    const res = await open(h, { cites: [11, 12], summary: 'ship the thing' });
    expect(res.statusCode).toBe(200);
    const a = answerOf(res);
    expect(a.ok).toBe(true);
    expect(a.request).toMatchObject({ state: 'received', revision: 0 });
    expect(typeof a.request!.id).toBe('number');
    expect(typeof a.act!.id).toBe('number');
    expect(a.shortlist).toBeDefined();
    expect(Array.isArray(a.marks)).toBe(true);
    expect(h.cit.moves.map((m) => [m.id, m.event, m.actor]).sort()).toEqual([[11, 'spend', 'citing-door'], [12, 'spend', 'citing-door']]);
    // Each spend goes through the one combinator, which writes the message's sequence line after the commit (§10.4).
    expect(h.rig.coord.db.prepare("SELECT id, state, actor FROM overlord_sequence WHERE kind = 'message' ORDER BY seq").all()
      .map((r) => ({ ...(r as object) }))).toEqual([{ id: '11', state: 'spent', actor: 'citing-door' }, { id: '12', state: 'spent', actor: 'citing-door' }]);
    expect(h.journal.appends).toBe(1);
    expect(h.journal.records).toEqual(['act-settle', 'act-open-request']);
    expect(h.gate.calls).toEqual(['open-request']);
  });

  describe('Table 6, one case a row', () => {
    const nothing = async (h: Harness, fields: Record<string, unknown>, status: number, word: string, detail?: string): Promise<void> => {
      const before = tableCounts(h.rig);
      const res = await open(h, fields);
      expect(res.statusCode).toBe(status);
      expect(answerOf(res)).toMatchObject({ ok: false, error: word, ...(detail === undefined ? {} : { detail }) });
      expectNothingWritten(h, before);
    };

    it('nine cited ids are too-large', async () => {
      const h = await harness();
      await nothing(h, { cites: [1, 2, 3, 4, 5, 6, 7, 8, 9], summary: 's' }, 413, 'too-large', 'too-many:cites');
    });
    it('a repeated id is bad-request', async () => {
      const h = await harness();
      h.cit.facts.set(5, settledAt(NOW - 1000));
      await nothing(h, { cites: [5, 5], summary: 's' }, 400, 'bad-request', 'repeated:cites');
    });
    it('an unreadable private store answers unmeasured, never said-not-operator', async () => {
      const h = await harness();
      h.cit.facts.set(5, { kind: 'unmeasured', why: 'the store is unreadable' });
      const before = tableCounts(h.rig);
      const res = await open(h, { cites: [5], summary: 's' });
      expect(res.statusCode).toBe(502);
      const a = answerOf(res);
      expect(a.error).toBe('unmeasured');
      expect(a.error).not.toBe('said-not-operator');
      expectNothingWritten(h, before);
    });
    it('a thrown citing read is unmeasured too', async () => {
      const h = await harness();
      (h.cit.api as { citedMessageFacts: unknown }).citedMessageFacts = () => { throw new Error('closed'); };
      await nothing(h, { cites: [5], summary: 's' }, 502, 'unmeasured');
    });
    it('an absent message is said-not-operator (absent)', async () => {
      const h = await harness();
      h.cit.facts.set(5, { kind: 'measured', value: 'absent' });
      await nothing(h, { cites: [5], summary: 's' }, 409, 'said-not-operator', 'absent');
    });
    it('a message whose hash no longer matches is said-not-operator (changed)', async () => {
      const h = await harness();
      h.cit.facts.set(5, settledAt(NOW - 1000, { hashMatches: false }));
      await nothing(h, { cites: [5], summary: 's' }, 409, 'said-not-operator', 'changed');
    });
    it('a spent message is said-not-operator (spent)', async () => {
      const h = await harness();
      h.cit.facts.set(5, settledAt(NOW - 1000, { state: 'spent' }));
      await nothing(h, { cites: [5], summary: 's' }, 409, 'said-not-operator', 'spent');
    });
    it('a message older than the root window is said-not-operator (spent), and exactly that old is still fresh', async () => {
      const h = await harness();
      h.cit.facts.set(5, settledAt(NOW - ROOT_FOUND_WINDOW_MS - 1));
      await nothing(h, { cites: [5], summary: 's' }, 409, 'said-not-operator', 'spent');
      h.cit.facts.set(6, settledAt(NOW - ROOT_FOUND_WINDOW_MS));
      expect((await open(h, { cites: [6], summary: 's' })).statusCode).toBe(200);
    });
    it('a child citing an id its root does not cite is said-not-operator (not-in-root); one its root cites is accepted and asks no move', async () => {
      const h = await harness();
      h.cit.facts.set(1, settledAt(NOW - 1000));
      h.cit.facts.set(2, settledAt(NOW - 1000));
      const root = answerOf(await open(h, { cites: [1], summary: 'the root' })).request!.id;
      h.cit.moves.length = 0;
      const before = tableCounts(h.rig);
      const appendsBefore = h.journal.appends;
      const res = await open(h, { cites: [2], summary: 'the child', parentRequestId: root });
      expect(res.statusCode).toBe(409);
      expect(answerOf(res)).toMatchObject({ ok: false, error: 'said-not-operator', detail: 'not-in-root' });
      expect(h.journal.appends).toBe(appendsBefore);
      expect(h.cit.moves).toEqual([]);
      expect(tableCounts(h.rig)).toEqual(before);
      // The root spent message 1, and the move table has no settle from `spent` (nor from `settled`), so the child's citation
      // asks the private store for nothing, and nothing is logged as not moved (review 5905 F3).
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const good = await open(h, { cites: [1], summary: 'the child', parentRequestId: root });
      expect(good.statusCode).toBe(200);
      expect(h.cit.moves).toEqual([]);
      expect(warn.mock.calls.some((c) => String(c[0]).includes('was not moved'))).toBe(false);
      warn.mockRestore();
    });
  });

  it('the race: two opens citing one message give one request and one said-not-operator (spent), refused before any journal append', async () => {
    const h = await harness();
    h.cit.facts.set(7, settledAt(NOW - 1000));
    const first = await open(h, { cites: [7], summary: 'first' });
    expect(first.statusCode).toBe(200);
    // The first open spent message 7 after its commit, so the second reads `spent` and `citationVerdict` refuses it before the
    // transaction. The case below gives the loser a `settled` read, so its refusal comes from inside the transaction.
    const second = await open(h, { cites: [7], summary: 'second' });
    expect(second.statusCode).toBe(409);
    expect(answerOf(second)).toMatchObject({ ok: false, error: 'said-not-operator', detail: 'spent' });
    expect(requestCount(h)).toBe(1);
    expect(h.journal.appends).toBe(1);
    expect(h.journal.records.filter((k) => k === 'act-settle')).toHaveLength(1);
    expect(h.journal.records.filter((k) => k === 'act-open-request')).toHaveLength(1);
    expect(h.cit.moves).toHaveLength(1);
  });

  // Review 5918 F2 (mutant M7): the two cases below reach the insert plan's refusal inside the transaction through the door,
  // past every read before it, so removing `if (!plan.ok) return stop(insertPlanRefusal(...))` turns each red.
  it('the race, the loser\'s read before the winner\'s spend: the insert plan refuses root-taken inside the transaction, before any append', async () => {
    const h = await harness();
    h.cit.facts.set(7, settledAt(NOW - 1000));
    const first = await open(h, { cites: [7], summary: 'first' });
    expect(first.statusCode).toBe(200);
    // The loser's citing read happened before the winner's spend: it reads `settled`, so `citationVerdict` passes it.
    h.cit.facts.set(7, settledAt(NOW - 1000));
    const readsBefore = h.cit.readers.length;
    const second = await open(h, { cites: [7], summary: 'second' });
    expect(h.cit.readers.length).toBe(readsBefore + 1);
    expect(second.statusCode).toBe(409);
    expect(answerOf(second)).toMatchObject({ ok: false, error: 'said-not-operator', detail: 'spent' });
    expect(requestCount(h)).toBe(1);
    expect(h.journal.appends).toBe(1);
    expect(h.cit.moves).toHaveLength(1);
  });

  it('a child of a closed parent passes the reads before the transaction and is refused parent-not-open inside it, before any append', async () => {
    const h = await harness();
    const root = answerOf(await open(h, { summary: 'the root' })).request!.id;
    moveRequest(h.rig, root, 'close-unowned');
    expect(requestById(h.rig.db, root)).toMatchObject({ state: 'done' });
    const appendsBefore = h.journal.appends;
    const before = tableCounts(h.rig);
    const res = await open(h, { summary: 'the child', parentRequestId: root });
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'bad-transition', detail: 'parent-not-open' });
    expect(h.journal.appends).toBe(appendsBefore);
    expect(tableCounts(h.rig)).toEqual(before);
  });

  it('the order: the open move carries actId null and the act names the request as opens and as requestId', async () => {
    const h = await harness();
    const a = answerOf(await open(h, { summary: 'an order case' }));
    const id = a.request!.id;
    expect(movesOf(h.rig.db, id)[0]!).toMatchObject({ move: 'open', actId: null });
    const act = actRowById(h.rig.db, a.act!.id);
    expect(act.kind).toBe('measured');
    if (act.kind !== 'measured' || act.value === 'absent') throw new Error('the act row is not readable');
    expect(act.value.requestId).toBe(id);
    expect(act.value.kind).toBe('open-request');
    const answer = actById(h.rig.db, a.act!.id);
    expect(answer).toMatchObject({ kind: 'measured', value: { requestId: id } });
    const checks = openRequestActChecks(h.rig.db);
    expect(checks.kind).toBe('measured');
    if (checks.kind === 'measured') expect(checks.value.map((c) => c.requestId)).toContain(id);
    // `opens` is journalled on the act-open-request record, naming the request and the act.
    expect(h.journal.full.find((r) => r.kind === 'act-open-request')).toMatchObject({ requestId: id, actId: a.act!.id });
  });

  it('with programme.pick in shadow, the open act is read back through openRequestActChecks and the routed-to label reader with its request and its checks', async () => {
    // A mutant that writes requestId: null into the act makes this case red: the read-back joins by that id.
    const h = await harness({ decisions: { arming: { 'programme.pick': SHADOW, 'programme.any': SHADOW } } });
    const id = await openWithShadowPick(h);

    const checks = openRequestActChecks(h.rig.db);
    if (checks.kind !== 'measured') throw new Error(checks.why);
    const mine = checks.value.find((c) => c.requestId === id);
    expect(mine).toBeDefined();
    expect(Array.isArray(mine!.checks)).toBe(true);
    const list = mine!.checks as { row: string; outcome: string; revision?: unknown }[];
    expect(list[0]!.row).toBe('programme.pick');
    expect(list[0]!.outcome).toBe('answered');
    expect(typeof list[0]!.revision).toBe('string');
    const record = routingCheckRecord(mine!.checks, 'programme.pick');
    expect(typeof record).toBe('number');
    // The routed-to reader reads the same act after an owner accepts: its checks and its request trip none of its throws (#4818's
    // reader), so the read answers a list rather than throwing unmeasured.
    moveRequest(h.rig, id, 'route', { set: { owner: 'prog-a' } });
    moveRequest(h.rig, id, 'acknowledge', { actorId: 'lane-a', promiseAt: NOW + 3_600_000 });
    const rev = DECISION_QUESTIONS['programme.pick'].revision;
    expect(() => measuredLabelsOf(h.rig.db, { stateHash: (s) => `h-${JSON.stringify(s).length}` }).labelsFor('programme.pick', rev)).not.toThrow();
  });

  // This case was an expected failure until #4818 landed (task note w2-request-record-b2 §6): the decision model keeps
  // programme.pick's quoted `goals` inline as a LIST aligned with its candidates, and the label store's `parseInline` once
  // accepted string values only, so every real pick record read `unreadable` and `routedToLabels` skipped it. Now the newest
  // pick records must read, and the owner's acceptance must label the pick routed-to.
  it('an owner who accepts the routed request labels the pick record routed-to, through the real label reader', async () => {
    const h = await harness({ decisions: { arming: { 'programme.pick': SHADOW, 'programme.any': SHADOW } } });
    const id = await openWithShadowPick(h);
    moveRequest(h.rig, id, 'route', { set: { owner: 'prog-a' } });
    moveRequest(h.rig, id, 'acknowledge', { actorId: 'lane-a', promiseAt: NOW + 3_600_000 });
    const rev = DECISION_QUESTIONS['programme.pick'].revision;
    const parts = newestRecordPartsOf(h.rig.db, 'programme.pick', rev).map((r) => r.parts);
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.filter((p) => p === 'unreadable')).toEqual([]);
    const labels = measuredLabelsOf(h.rig.db, { stateHash: (s) => `h-${JSON.stringify(s).length}` }).labelsFor('programme.pick', rev);
    const routed = labels.filter((l) => l.source === 'routed-to');
    expect(routed).toHaveLength(1);
    expect(routed[0]!.label).toEqual({ option: 'prog-a' });
  });

  it('after the commit, a failed moveMessage still answers the request, and is logged', async () => {
    const h = await harness();
    h.cit.facts.set(3, settledAt(NOW - 1000));
    h.cit.facts.set(4, settledAt(NOW - 1000));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.cit.mode = 'refuse';
    const refused = await open(h, { cites: [3], summary: 'moves refuse' });
    expect(refused.statusCode).toBe(200);
    expect(answerOf(refused).request).toBeDefined();
    expect(requestCount(h)).toBe(1);
    expect(warn.mock.calls.some((c) => String(c[0]).includes('message 3 was not moved'))).toBe(true);
    h.cit.mode = 'throw';
    const thrown = await open(h, { cites: [4], summary: 'moves throw' });
    expect(thrown.statusCode).toBe(200);
    expect(requestCount(h)).toBe(2);
    expect(warn.mock.calls.some((c) => String(c[0]).includes('message 4 was not moved'))).toBe(true);
  });

  describe('the body', () => {
    const refusedBody = async (fields: Record<string, unknown>, status: number, word: string): Promise<void> => {
      const h = await harness();
      const before = tableCounts(h.rig);
      const res = await open(h, fields);
      expect(res.statusCode).toBe(status);
      expect(answerOf(res)).toMatchObject({ ok: false, error: word });
      expectNothingWritten(h, before);
    };
    it('a summary over 200 characters is too-large', () => refusedBody({ summary: 'x'.repeat(201) }, 413, 'too-large'));
    it('an expected path holding a star is bad-request', () =>
      refusedBody({ summary: 's', expectedPaths: [{ project: 'project-a', path: 'src/*.ts' }] }, 400, 'bad-request'));
    it('an expected path holding a question mark or a bracket is bad-request', async () => {
      await refusedBody({ summary: 's', expectedPaths: [{ project: 'project-a', path: 'src/a?.ts' }] }, 400, 'bad-request');
      await refusedBody({ summary: 's', expectedPaths: [{ project: 'project-a', path: 'src/[a].ts' }] }, 400, 'bad-request');
    });
    it('an absolute expected path is bad-request', () =>
      refusedBody({ summary: 's', expectedPaths: [{ project: 'project-a', path: '/etc/passwd' }] }, 400, 'bad-request'));
    it('an unknown body key is bad-request', () => refusedBody({ summary: 's', fromId: 'lane-a' }, 400, 'bad-request'));
    it('a missing summary is bad-request', () => refusedBody({}, 400, 'bad-request'));
  });

  it('with every decision row off, the open door makes no model call and reads no goals', async () => {
    const off = await harness({ decisions: {} });
    const spyOff = vi.spyOn(off.rig.coord, 'goalsFor');
    claimFor(off, openProgrammes(off.rig).runA);
    expect((await open(off, { summary: 'nothing armed' })).statusCode).toBe(200);
    expect(off.ask!.calls).toEqual([]);
    expect(spyOff).not.toHaveBeenCalled();

    const shadow = await harness({ decisions: { arming: { 'programme.pick': SHADOW, 'programme.any': SHADOW } } });
    const spyOn = vi.spyOn(shadow.rig.coord, 'goalsFor');
    claimFor(shadow, openProgrammes(shadow.rig).runA);
    const a = answerOf(await open(shadow, { summary: 'pick armed' }));
    expect((a.shortlist as { candidates: unknown[] }).candidates).toHaveLength(1);
    expect(spyOn).toHaveBeenCalledTimes(1);
    expect(spyOn).toHaveBeenCalledWith('prog-a');
  });

  it('an open request with no citation is origin overlord', async () => {
    const h = await harness();
    const id = answerOf(await open(h, { summary: 'its own' })).request!.id;
    const row = requestById(h.rig.db, id);
    if (row === 'absent') throw new Error('absent');
    expect(row.origin).toBe('overlord');
  });

  it('a request citing a message is origin operator', async () => {
    const h = await harness();
    h.cit.facts.set(9, settledAt(NOW - 1000));
    const id = answerOf(await open(h, { cites: [9], summary: 'said' })).request!.id;
    const row = requestById(h.rig.db, id);
    if (row === 'absent') throw new Error('absent');
    expect(row.origin).toBe('operator');
  });

  it('the summary is masked before it reaches coord.db', async () => {
    const h = await harness();
    const id = answerOf(await open(h, { summary: `the key is ${SECRET}` })).request!.id;
    const row = requestById(h.rig.db, id);
    if (row === 'absent') throw new Error('absent');
    expect(row.summary).toBe('the key is [masked]');
  });

  it('consulted is a list of programme slugs: a secret-looking entry is refused bad-request and writes nothing; slugs are stored', async () => {
    // The plan's column table: "a JSON list of at most 6 slugs". Each entry is read by the relay's own slug reader, so free
    // text never reaches coord.db unmasked (review 5905 F2).
    const h = await harness();
    const before = tableCounts(h.rig);
    for (const entry of [`the key is ${SECRET}`, SECRET, ' project-a', 'Project A']) {
      const res = await open(h, { summary: 's', consulted: [entry] });
      expect(res.statusCode, entry).toBe(400);
      expect(answerOf(res), entry).toMatchObject({ ok: false, error: 'bad-request', detail: 'bad-slug:consulted' });
    }
    expectNothingWritten(h, before);
    const id = answerOf(await open(h, { summary: 's', consulted: ['project-a', 'project-b'] })).request!.id;
    const row = requestById(h.rig.db, id);
    if (row === 'absent') throw new Error('absent');
    expect(row.consulted).toEqual(['project-a', 'project-b']);
  });

  it('a missing operation key is bad-request and writes nothing', async () => {
    const h = await harness();
    const before = tableCounts(h.rig);
    const res = await open(h, { summary: 's' }, { key: null });
    expect(res.statusCode).toBe(400);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'bad-request' });
    expectNothingWritten(h, before);
    const bad = await open(h, { summary: 's' }, { key: 'NOT-HEX' });
    expect(bad.statusCode).toBe(400);
    expectNothingWritten(h, before);
  });

  it('a wrong or missing box token is unauthenticated, before the gate', async () => {
    const h = await harness();
    const res = await h.app.inject({ method: 'POST', url: '/api/overlord/requests', headers: { [OP_KEY_HEADER]: freshKey() },
      payload: { byId: OVERLORD, byUuid: OVERLORD_UUID, summary: 's' } as never });
    expect(res.statusCode).toBe(401);
    expect(h.gate.calls).toEqual([]);
    expect(h.journal.appends).toBe(0);
  });

  it('the gate refusing is returned as it is, and no store is touched', async () => {
    const h = await harness();
    h.gate.mode = 'refused';
    h.cit.facts.set(1, settledAt(NOW - 1000));
    const before = tableCounts(h.rig);
    const res = await open(h, { cites: [1], summary: 's' });
    expect(res.statusCode).toBe(501);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'capability-missing' });
    expect(h.gate.calls).toEqual(['open-request']);
    expect(h.cit.readers).toEqual([]);
    expectNothingWritten(h, before);
  });

  it('without byId and byUuid the gate is never asked', async () => {
    const h = await harness();
    const res = await h.app.inject({ method: 'POST', url: '/api/overlord/requests', headers: { [MAIL_TOKEN_HEADER]: TOKEN, [OP_KEY_HEADER]: freshKey() },
      payload: { summary: 's' } as never });
    expect(res.statusCode).toBe(400);
    expect(h.gate.calls).toEqual([]);
  });

  it('at the chat rung the open door still passes (the catalogue allows its own records at every rung)', async () => {
    const h = await harness({ rung: 'chat' });
    const res = await open(h, { summary: 'at chat' });
    expect(res.statusCode).toBe(200);
    expect(h.journal.appends).toBe(1);
  });

  it('at the off rung the open door is refused rung-below, and writes nothing', async () => {
    const h = await harness({ rung: 'off' });
    const before = tableCounts(h.rig);
    const res = await open(h, { summary: 'at off' });
    expect(res.statusCode).toBe(403);
    expect(answerOf(res).error).toBe('rung-below');
    expectNothingWritten(h, before);
  });

  // Review 5918 F1: the open door re-reads the ladder cell after its last await (the citing reads, the shortlist, the decision
  // model) and immediately before its transaction, so a lowering that lands while the door waits is honoured.
  it('a rung lowered to off while the door waits in its citing reads is refused rung-below at the lowered rung, and writes nothing', async () => {
    const h = await harness({ onTurn: (rung) => { rung.value = 'off'; } });
    const before = tableCounts(h.rig);
    const res = await open(h, { summary: 'lowered while waiting' });
    expect(res.statusCode).toBe(403);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'rung-below' });
    expectNothingWritten(h, before);
  });

  it('a rung lowered to off while the door waits in the shortlist read is refused rung-below, and writes nothing', async () => {
    const h = await harness({ onShortlistLinks: (rung) => { rung.value = 'off'; } });
    const before = tableCounts(h.rig);
    const res = await open(h, { summary: 'lowered in the shortlist', expectedPaths: [{ project: 'project-a', path: 'src/x.ts' }] });
    expect(res.statusCode).toBe(403);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'rung-below' });
    expectNothingWritten(h, before);
  });

  it('a cited id with no private store is unmeasured and writes nothing', async () => {
    const h = await harness({ citations: false });
    const before = tableCounts(h.rig);
    const res = await open(h, { cites: [1], summary: 's' });
    expect(res.statusCode).toBe(502);
    expect(answerOf(res).error).toBe('unmeasured');
    expect(h.journal.appends).toBe(0);
    expect(tableCounts(h.rig)).toEqual(before);
  });

  it('the citing read is made before the transaction opens, one ledger line per id', async () => {
    const h = await harness();
    h.cit.facts.set(1, settledAt(NOW - 1000));
    const inTx: boolean[] = [];
    (h.cit.api as { citedMessageFacts: unknown }).citedMessageFacts = (id: number) => { inTx.push(h.rig.db.isTransaction); return h.cit.facts.get(id); };
    expect((await open(h, { cites: [1], summary: 's' })).statusCode).toBe(200);
    expect(inTx).toEqual([false]);
  });
});

describe('citationMovesOf: the move each citation takes after the commit (review 5905 F3)', () => {
  const ok = (state: string): CitationFact => ({ read: 'ok', state, at: NOW, sha256: HEX_OF_A, hashMatches: true });
  const one = (root: boolean, fact: CitationFact | undefined) =>
    citationMovesOf([{ messageId: 1, root }], fact === undefined ? new Map() : new Map([[1, fact]]));
  it('a root citation is spent from any state the move table spends from', () => {
    for (const s of ['recorded', 'queued', 'delivered', 'picked-up', 'settled']) expect(one(true, ok(s)), s).toEqual([{ messageId: 1, event: 'spend' }]);
  });
  it('a child citation is settled only when not yet settled or spent', () => {
    for (const s of ['recorded', 'queued', 'delivered', 'picked-up']) expect(one(false, ok(s)), s).toEqual([{ messageId: 1, event: 'settle' }]);
    expect(one(false, ok('settled'))).toEqual([]);
    expect(one(false, ok('spent'))).toEqual([]);
  });
  it('a fact not read as a known state asks no move', () => {
    expect(one(false, ok('a-state-this-build-does-not-know'))).toEqual([]);
    expect(one(true, { read: 'absent' })).toEqual([]);
    expect(one(true, { read: 'unmeasured', why: 'unread' })).toEqual([]);
    expect(one(true, undefined)).toEqual([]);
  });
});
