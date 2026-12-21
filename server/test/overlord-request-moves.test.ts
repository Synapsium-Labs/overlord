// Overlord W2, request record PR B, Task B4 step 1 (plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md §8): the
// Overlord's three move doors, `POST /api/overlord/requests/:id/drop`, `/close` and `/escalate` of
// `coord/overlordRequestRoutes.ts`, over a real fixture `coord.db`.
//
// THE DOUBLES. The gate is a stub that records its calls and passes (or refuses); the act journal port is a counting double
// (RQ18, F1: every refusal leaves its count at zero); the masker replaces `SECRET123` with `[masked]`. No private store, no
// decision model: these three doors cite nothing and ask nothing. SEEDING goes through the request record's own writers inside
// `tx()` (`requestDoorHarness.ts`), never raw SQL into the request tables; an act is planted through `writeActInTx` with an allow
// the decider minted. Neutral names only (`lane-a`, `prog-a`, `overlord-a`, `acct:operator-a`).
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest, type LightMyRequestResponse } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actRow } from '../../shared/overlord.js';
import { OP_KEY_HEADER } from '../../shared/continuity-door.js';
import { REQUEST_NEXT_MOVE_MS } from '../../shared/overlordRequests.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import { refuseRoute } from '../src/refuse.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { actNaturalKey } from '../src/coord/overlordActs.js';
import { actRowById, writeActInTx, type ActJournalPort } from '../src/coord/overlordActsStore.js';
import * as mayAct from '../src/coord/overlordMayAct.js';
import { registerOverlordRequestRoutes, type OverlordRequestRoutesDeps } from '../src/coord/overlordRequestRoutes.js';
import {
  applyRequestInsertInTx, movesOf, planRequestInsertInTx, requestById, type RequestRow,
} from '../src/coord/overlordRequestStore.js';
import { tx } from '../src/coord/tx.js';
import { allowFor } from './actCases.js';
import { fakeTime } from './fakeTime.js';
import {
  MASKED, NOW, SECRET, countOf, makeRig, moveRequest, openRequest, seedRouted, sequenceLinesOf, snapshot, tableCounts, useRigs,
  type Rig,
} from './requestDoorHarness.js';

const TOKEN = 'd'.repeat(64);
const OVERLORD = 'overlord-a';
const OVERLORD_UUID = 'u-overlord-a';

// ------------------------------------------------------------------------------------------------------------------ the doubles

interface JournalDouble extends ActJournalPort { appends: number; records: string[] }
const journalDouble = (): JournalDouble => {
  const j: JournalDouble = {
    appends: 0, records: [],
    appendInTx(_db: DatabaseSync, records, apply) {
      j.appends += 1;
      for (const r of records) j.records.push(r.kind);
      apply();
      return { ok: true as const, sequence: j.appends };
    },
  };
  return j;
};

const rungOf = (rung: string) => ({ kind: 'read', rung: { rung, operatorRung: rung, binding: [], readBy: [] } });

interface Harness {
  rig: Rig; app: FastifyInstance; journal: JournalDouble;
  gate: { calls: string[]; mode: 'pass' | 'refused' }; rung: { value: string };
}

const apps: FastifyInstance[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const a of apps.splice(0)) await a.close(); });
useRigs();

async function harness(o: { rung?: string } = {}): Promise<Harness> {
  const rig = await makeRig();
  const app = Fastify({ logger: false });
  apps.push(app);
  const journal = journalDouble();
  const gate = { calls: [] as string[], mode: 'pass' as 'pass' | 'refused' };
  const rung = { value: o.rung ?? 'full' };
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
    citations: undefined,
    shortlist: {
      links: () => [], io: { overlordHistory: async () => { throw new Error('no agent in this fixture'); } } as never,
      time: { clock: ft.ports.clock, scheduler: ft.ports.scheduler },
    },
    ask: undefined,
    ladder: (() => rungOf(rung.value)) as never,
    isolation: () => ({ kind: 'measured', word: 'shared-user', cause: 'local-mode' }),
    turn: async () => 'done',
    masker: { maskText: (t) => t.split(SECRET).join(MASKED) },
    now: () => NOW,
  };
  registerOverlordRequestRoutes(app, deps);
  await app.ready();
  return { rig, app, journal, gate, rung };
}

let keySeq = 1_000;
const freshKey = (): string => (++keySeq).toString(16).padStart(32, '0');
type Door = 'drop' | 'close' | 'escalate';
/** One call of a move door: the box token, a fresh operation key, the caller's pair spliced into the body. */
function call(h: Harness, door: Door, id: number | string, fields: Record<string, unknown>, o: { key?: string | null } = {}): Promise<LightMyRequestResponse> {
  const headers: Record<string, string> = { [MAIL_TOKEN_HEADER]: TOKEN };
  if (o.key !== null) headers[OP_KEY_HEADER] = o.key ?? freshKey();
  return h.app.inject({ method: 'POST', url: `/api/overlord/requests/${id}/${door}`, headers,
    payload: { byId: OVERLORD, byUuid: OVERLORD_UUID, ...fields } as never });
}
interface Answer {
  ok: boolean; error?: string; detail?: string; move?: string; request?: { id: number; state: string; revision: number };
  act?: { id: number }; row?: { id: number; state: string; revision: number; takenFrom: string | null }; lastMove?: { move: string } | null;
}
const answerOf = (res: LightMyRequestResponse): Answer => res.json() as Answer;

const rowOf = (rig: Rig, id: number): RequestRow => {
  const r = requestById(rig.db, id);
  if (r === 'absent') throw new Error(`request ${id} is absent`);
  return r;
};

// ------------------------------------------------------------------------------------------------------------------------- seeding

/** `needs-you`, not answered: the Overlord's escalate. */
const seedNeedsYou = (rig: Rig): number => { const id = openRequest(rig); moveRequest(rig, id, 'escalate'); return id; };
/** `needs-you` the operator has answered (an `answer-recorded` after the entry). */
function seedAnswered(rig: Rig): number {
  const id = seedNeedsYou(rig);
  moveRequest(rig, id, 'answer-recorded', { actor: 'operator', actorId: 'acct:operator-a' });
  return id;
}
/** Taken by the operator: `needs-you` with `takenFrom` set. */
function seedTaken(rig: Rig): number {
  const id = seedRouted(rig);
  moveRequest(rig, id, 'take', { actor: 'operator', actorId: 'acct:operator-a', reason: 'operator-took-it' });
  return id;
}
const seedDeclined = (rig: Rig): number => { const id = seedRouted(rig); moveRequest(rig, id, 'decline', { actorId: 'lane-a' }); return id; };
function seedInProgress(rig: Rig): number {
  const id = seedRouted(rig);
  moveRequest(rig, id, 'acknowledge', { actorId: 'lane-a', promiseAt: NOW + REQUEST_NEXT_MOVE_MS });
  return id;
}
/** An open child of `parent`, through the insert's own plan and apply. */
function openChild(rig: Rig, parent: number): number {
  return tx(rig.db, () => {
    const p = planRequestInsertInTx(rig.db, { origin: 'overlord', summary: 'a child', parentRequestId: parent, consulted: [], expectedPaths: [],
      cites: [], journalHighest: null, actor: 'overlord', actorId: OVERLORD, at: NOW - 9_000 });
    if (!p.ok) throw new Error(`child refused: ${p.why} ${p.detail}`);
    return applyRequestInsertInTx(rig.db, p.plan).row.id;
  });
}

let nextOpKey = 1;
/** One `done` relay act that names request `id`, written through `writeActInTx` with an allow minted for exactly that write. */
function plantRelayAct(rig: Rig, id: number): number {
  const kind = 'relay';
  const target = { kind: 'request' as const, id, revision: 0 };
  const allow = allowFor(mayAct, { act: kind, effect: null, programme: null, cell: 'allow',
    naturalKey: actNaturalKey(kind, target)?.key ?? 'no-key', generation: 2,
    answer: actRow(kind)?.answer === true ? { kind: 'answer', evidence: 'enough', askOrAct: 'act', blindCheck: 'clear-yes' } : undefined });
  const r = tx(rig.db, () => writeActInTx(rig.db, journalDouble(), {
    allow, kind, effect: null, programme: null, cell: 'allow', state: 'done', target, targets: [{ kind: 'request', id: String(id), revision: 0 }],
    requestId: id, widens: null, opens: null, summary: 'route it', why: 'its owner', authority: 'own', actor: serverActorOf('lane-a'),
    identityStrength: 'attributed', isolation: 'shared-user', fence: { term: 1, generationId: 2, model: null, lane: null },
    op: { key: (900_000 + nextOpKey++).toString(16).padStart(32, '0'), door: 'relay', callSha256: 'c'.repeat(64), sessionId: 'overlord-a' },
    checks: [], journalHighest: null,
  }, NOW - 20_000));
  if (!r.ok) throw new Error(`act write refused: ${r.error} ${r.detail}`);
  return r.act.id;
}

const countRows = (h: Harness, table: string): number => countOf(h.rig, table);
const requestLines = (h: Harness, id: number): number => sequenceLinesOf(h.rig, id).length;
const actSummary = (rig: Rig, actId: number): string => (rig.db.prepare('SELECT summary FROM overlord_acts WHERE id = ?').get(actId) as { summary: string }).summary;

/** What a success writes: one act row, one move row that carries that act's id, one request line when the state changed. */
async function expectOneSuccess(h: Harness, door: Door, id: number, fields: Record<string, unknown>, to: string, move: string): Promise<Answer> {
  const acts = countRows(h, 'overlord_acts');
  const lines = requestLines(h, id);
  const moves = movesOf(h.rig.db, id).length;
  const appends = h.journal.appends;
  const before = rowOf(h.rig, id);
  const res = await call(h, door, id, { revision: before.revision, ...fields });
  expect(res.statusCode, res.body).toBe(200);
  const a = answerOf(res);
  expect(a).toMatchObject({ ok: true, move, request: { id, state: to, revision: before.revision + 1 } });
  expect(countRows(h, 'overlord_acts')).toBe(acts + 1);
  const all = movesOf(h.rig.db, id);
  expect(all).toHaveLength(moves + 1);
  const last = all.at(-1)!;
  expect(last).toMatchObject({ move, toState: to, actId: a.act!.id });
  const act = actRowById(h.rig.db, a.act!.id);
  if (act.kind !== 'measured' || act.value === 'absent') throw new Error('the act row is not readable');
  expect(act.value.kind).toBe(`${door}-request`);
  expect(act.value.requestId).toBe(id);
  expect(requestLines(h, id)).toBe(lines + 1);
  expect(sequenceLinesOf(h.rig, id).at(-1)).toMatchObject({ state: to });
  expect(h.journal.appends).toBe(appends + 1);
  return a;
}

/** What a refusal leaves: the request, its moves, its lines, every table's count; no journal append. */
async function expectRefused(h: Harness, door: Door, id: number, fields: Record<string, unknown>, status: number, word: string, detail?: string): Promise<Answer> {
  const before = snapshot(h.rig, id);
  const appends = h.journal.appends;
  const res = await call(h, door, id, fields);
  expect(res.statusCode, res.body).toBe(status);
  const a = answerOf(res);
  expect(a).toMatchObject({ ok: false, error: word, ...(detail === undefined ? {} : { detail }) });
  expect(h.journal.appends).toBe(appends);
  expect(snapshot(h.rig, id)).toEqual(before);
  return a;
}
const rev = (h: Harness, id: number): number => rowOf(h.rig, id).revision;

// ----------------------------------------------------------------------------------------------------------------------- the drop

describe('the drop door', () => {
  it('drops a received request, writing the reason masked', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    const a = await expectOneSuccess(h, 'drop', id, { reason: `it is moot ${SECRET}` }, 'dropped', 'drop');
    expect(rowOf(h.rig, id).closeNote).toBe(`it is moot ${MASKED}`);
    expect(rowOf(h.rig, id).closeNote).not.toContain(SECRET);
    expect(actSummary(h.rig, a.act!.id)).not.toContain(SECRET);
  });
  it('drops a declined request', async () => {
    const h = await harness();
    await expectOneSuccess(h, 'drop', seedDeclined(h.rig), { reason: 'no longer wanted' }, 'dropped', 'drop');
  });
  it('drop from needs-you before the operator answers is operator-has-it', async () => {
    const h = await harness();
    const id = seedNeedsYou(h.rig);
    const a = await expectRefused(h, 'drop', id, { revision: rev(h, id), reason: 'x' }, 409, 'operator-has-it');
    expect(a.error).not.toBe('bad-transition');
  });
  it('drop from needs-you after an operator answer-recorded moves', async () => {
    const h = await harness();
    await expectOneSuccess(h, 'drop', seedAnswered(h.rig), { reason: 'answered, so moot' }, 'dropped', 'drop');
  });
  it('drop from routed is bad-transition', async () => {
    const h = await harness();
    const id = seedRouted(h.rig);
    await expectRefused(h, 'drop', id, { revision: rev(h, id), reason: 'x' }, 409, 'bad-transition');
  });
  it('drop with no reason is bad-request and a reason over 600 characters is too-large', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    await expectRefused(h, 'drop', id, { revision: 0 }, 400, 'bad-request');
    await expectRefused(h, 'drop', id, { revision: 0, reason: 'x'.repeat(601) }, 413, 'too-large');
  });
});

// ---------------------------------------------------------------------------------------------------------------------- the close

describe('the close door', () => {
  it('closes a received request with no other act and no open child: done', async () => {
    const h = await harness();
    await expectOneSuccess(h, 'close', openRequest(h.rig), {}, 'done', 'close-unowned');
  });
  it('closes a request whose only act is the open-request act the open door wrote', async () => {
    const h = await harness();
    const res = await h.app.inject({ method: 'POST', url: '/api/overlord/requests', headers: { [MAIL_TOKEN_HEADER]: TOKEN, [OP_KEY_HEADER]: freshKey() },
      payload: { byId: OVERLORD, byUuid: OVERLORD_UUID, summary: 'opened by the door' } as never });
    expect(res.statusCode, res.body).toBe(200);
    const id = answerOf(res).request!.id;
    await expectOneSuccess(h, 'close', id, {}, 'done', 'close-unowned');
  });
  it('close with a planted act of another kind on the request is bad-transition', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    plantRelayAct(h.rig, id);
    await expectRefused(h, 'close', id, { revision: rev(h, id) }, 409, 'bad-transition', 'has-acts');
  });
  it('close with an open child is bad-transition', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    openChild(h.rig, id);
    await expectRefused(h, 'close', id, { revision: rev(h, id) }, 409, 'bad-transition');
  });
  it('close from in-progress is bad-transition (RQ12)', async () => {
    const h = await harness();
    const id = seedInProgress(h.rig);
    await expectRefused(h, 'close', id, { revision: rev(h, id) }, 409, 'bad-transition');
  });
  it('close from routed and from declined is bad-transition', async () => {
    const h = await harness();
    const routed = seedRouted(h.rig);
    await expectRefused(h, 'close', routed, { revision: rev(h, routed) }, 409, 'bad-transition');
    const declined = seedDeclined(h.rig);
    await expectRefused(h, 'close', declined, { revision: rev(h, declined) }, 409, 'bad-transition');
  });
  it('close from an answered needs-you row is bad-transition, not operator-has-it', async () => {
    const h = await harness();
    const id = seedAnswered(h.rig);
    await expectRefused(h, 'close', id, { revision: rev(h, id) }, 409, 'bad-transition');
  });
});

// -------------------------------------------------------------------------------------------------------------------- the escalate

describe('the escalate door', () => {
  it('escalates a received request to needs-you with its reason, writing an act row and no mail', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    const mail = countRows(h, 'mail');
    await expectOneSuccess(h, 'escalate', id, { reason: 'needs-start' }, 'needs-you', 'escalate');
    expect(movesOf(h.rig.db, id).at(-1)!.reason).toBe('needs-start');
    expect(countRows(h, 'mail')).toBe(mail);
  });
  it('escalates a declined request to needs-you', async () => {
    const h = await harness();
    const id = seedDeclined(h.rig);
    const mail = countRows(h, 'mail');
    await expectOneSuccess(h, 'escalate', id, { reason: 'needs-proposal' }, 'needs-you', 'escalate');
    expect(movesOf(h.rig.db, id).at(-1)!.reason).toBe('needs-proposal');
    expect(countRows(h, 'mail')).toBe(mail);
  });
  it('an unknown reason is bad-request, and a missing one too', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    await expectRefused(h, 'escalate', id, { revision: 0, reason: 'because' }, 400, 'bad-request');
    await expectRefused(h, 'escalate', id, { revision: 0 }, 400, 'bad-request');
  });
  it('escalate from routed is bad-transition', async () => {
    const h = await harness();
    const id = seedRouted(h.rig);
    await expectRefused(h, 'escalate', id, { revision: rev(h, id), reason: 'needs-start' }, 409, 'bad-transition');
  });
});

// ----------------------------------------------------------------------------------------------------------------- all three doors

const DOORS: { door: Door; fields: Record<string, unknown> }[] = [
  { door: 'drop', fields: { reason: 'x' } }, { door: 'close', fields: {} }, { door: 'escalate', fields: { reason: 'needs-start' } },
];

describe.each(DOORS)('the $door door, the three doors\' common rules', ({ door, fields }) => {
  it('a stale revision is operator-has-it, with the row and its last move', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    const a = await expectRefused(h, door, id, { revision: 7, ...fields }, 409, 'operator-has-it');
    expect(a.row).toEqual({ id, state: 'received', revision: 0, takenFrom: null });
    expect(a.lastMove).toMatchObject({ move: 'open' });
  });
  it('a taken row is operator-has-it, never bad-transition', async () => {
    const h = await harness();
    const id = seedTaken(h.rig);
    const a = await expectRefused(h, door, id, { revision: rev(h, id), ...fields }, 409, 'operator-has-it');
    expect(a.row).toMatchObject({ id, state: 'needs-you' });
    expect(a.row!.takenFrom).not.toBeNull();
  });
  it('an unanswered needs-you row is operator-has-it, never bad-transition', async () => {
    const h = await harness();
    const id = seedNeedsYou(h.rig);
    const a = await expectRefused(h, door, id, { revision: rev(h, id), ...fields }, 409, 'operator-has-it');
    expect(a.row).toMatchObject({ id, state: 'needs-you' });
  });
  it('an unknown id is not-found, and so is a path id that is no id', async () => {
    const h = await harness();
    const before = tableCounts(h.rig);
    for (const id of [99_999, 'abc', '0', '01']) {
      const res = await call(h, door, id, { revision: 0, ...fields });
      expect(res.statusCode, String(id)).toBe(404);
      expect(answerOf(res)).toMatchObject({ ok: false, error: 'not-found' });
    }
    expect(h.journal.appends).toBe(0);
    expect(tableCounts(h.rig)).toEqual(before);
  });
  it('a missing revision, an unknown key and a missing operation key are bad-request and write nothing', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    await expectRefused(h, door, id, { ...fields }, 400, 'bad-request');
    await expectRefused(h, door, id, { revision: 0, ...fields, fromId: 'lane-a' }, 400, 'bad-request');
    const before = snapshot(h.rig, id);
    const res = await call(h, door, id, { revision: 0, ...fields }, { key: null });
    expect(res.statusCode).toBe(400);
    expect(answerOf(res)).toMatchObject({ ok: false, error: 'bad-request' });
    expect(snapshot(h.rig, id)).toEqual(before);
    expect(h.journal.appends).toBe(0);
  });
  it('at the chat rung it is refused rung-below, and writes nothing', async () => {
    const h = await harness({ rung: 'chat' });
    const id = openRequest(h.rig);
    await expectRefused(h, door, id, { revision: 0, ...fields }, 403, 'rung-below');
  });
  it('the gate refusing is returned as it is, and no store is touched', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    h.gate.mode = 'refused';
    await expectRefused(h, door, id, { revision: 0, ...fields }, 501, 'capability-missing');
    expect(h.gate.calls).toEqual([`${door}-request`]);
  });
  it('a wrong box token is unauthenticated, before the gate', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    const res = await h.app.inject({ method: 'POST', url: `/api/overlord/requests/${id}/${door}`, headers: { [OP_KEY_HEADER]: freshKey() },
      payload: { byId: OVERLORD, byUuid: OVERLORD_UUID, revision: 0, ...fields } as never });
    expect(res.statusCode).toBe(401);
    expect(h.gate.calls).toEqual([]);
    expect(h.journal.appends).toBe(0);
  });
  it('a replayed operation key is refused and writes no second act', async () => {
    const h = await harness();
    const id = openRequest(h.rig);
    const key = freshKey();
    const first = await call(h, door, id, { revision: 0, ...fields }, { key });
    expect(first.statusCode, first.body).toBe(200);
    const acts = countRows(h, 'overlord_acts');
    const again = await call(h, door, id, { revision: 1, ...fields }, { key });
    expect(again.statusCode).not.toBe(200);
    expect(countRows(h, 'overlord_acts')).toBe(acts);
  });
});

describe('every refusal leaves the journal append count at zero (F1)', () => {
  it('every refusal leaves the journal append count at zero', async () => {
    const h = await harness();
    const received = openRequest(h.rig);
    const routed = seedRouted(h.rig);
    const needsYou = seedNeedsYou(h.rig);
    const taken = seedTaken(h.rig);
    const inProgress = seedInProgress(h.rig);
    const withAct = openRequest(h.rig);
    plantRelayAct(h.rig, withAct);
    const parent = openRequest(h.rig);
    openChild(h.rig, parent);
    const before = tableCounts(h.rig);
    const cases: [Door, number, Record<string, unknown>][] = [
      ['drop', routed, { revision: rev(h, routed), reason: 'x' }], ['drop', needsYou, { revision: rev(h, needsYou), reason: 'x' }],
      ['drop', taken, { revision: rev(h, taken), reason: 'x' }], ['drop', received, { revision: 9, reason: 'x' }],
      ['drop', parent, { revision: rev(h, parent), reason: 'x' }],
      ['close', inProgress, { revision: rev(h, inProgress) }], ['close', withAct, { revision: rev(h, withAct) }],
      ['close', parent, { revision: rev(h, parent) }], ['close', needsYou, { revision: rev(h, needsYou) }], ['close', taken, { revision: rev(h, taken) }],
      ['escalate', routed, { revision: rev(h, routed), reason: 'needs-start' }], ['escalate', needsYou, { revision: rev(h, needsYou), reason: 'needs-start' }],
      ['escalate', received, { revision: 9, reason: 'needs-start' }], ['escalate', received, { revision: 0, reason: 'nope' }],
      ['escalate', parent, { revision: rev(h, parent), reason: 'needs-start' }],
    ];
    for (const [door, id, fields] of cases) {
      const res = await call(h, door, id, fields);
      expect(res.statusCode, `${door} ${id}: ${res.body}`).toBeGreaterThanOrEqual(400);
      expect(h.journal.appends, `${door} ${id}`).toBe(0);
    }
    expect(h.journal.records).toEqual([]);
    expect(tableCounts(h.rig)).toEqual(before);
  });
});

// ----------------------------------------------------------------------------------------------------------- a child ended (F2)

describe('a child ended restamps its parent\'s clock (F2)', () => {
  // A dropped child ended badly, so the follow-on step (`requestFollowOn.ts#parentMove`) moves its parent to `needs-you`
  // (`child-ended`), an unclocked state, in the same transaction: the restamp of F2 is not observable through a drop.
  it('dropping a child moves the parent to needs-you (child-ended), an unclocked state, so no clock is stamped', async () => {
    const h = await harness();
    const parent = openRequest(h.rig);
    const a = openChild(h.rig, parent);
    const b = openChild(h.rig, parent);
    await expectOneSuccess(h, 'drop', a, { reason: 'one down' }, 'dropped', 'drop');
    expect(rowOf(h.rig, parent)).toMatchObject({ state: 'needs-you', followUpAt: null });
    expect(movesOf(h.rig.db, parent).at(-1)).toMatchObject({ move: 'needs-you', reason: 'child-ended', actorKind: 'server' });
    await expectOneSuccess(h, 'drop', b, { reason: 'the last' }, 'dropped', 'drop');
    expect(rowOf(h.rig, parent).followUpAt).toBeNull();
  });
  it('closing the first of two open children leaves the parent clock off; closing the last gives it an hour on', async () => {
    const h = await harness();
    const parent = openRequest(h.rig);
    const a = openChild(h.rig, parent);
    const b = openChild(h.rig, parent);
    await expectOneSuccess(h, 'close', a, {}, 'done', 'close-unowned');
    expect(rowOf(h.rig, parent).followUpAt).toBeNull();
    await expectOneSuccess(h, 'close', b, {}, 'done', 'close-unowned');
    expect(rowOf(h.rig, parent).followUpAt).toBe(NOW + REQUEST_NEXT_MOVE_MS);
  });
  it('closing the last open child of a parent gives the parent an hour on', async () => {
    const h = await harness();
    const parent = openRequest(h.rig);
    const child = openChild(h.rig, parent);
    expect(rowOf(h.rig, parent).followUpAt).toBeNull();
    await expectOneSuccess(h, 'close', child, {}, 'done', 'close-unowned');
    expect(rowOf(h.rig, parent).followUpAt).toBe(NOW + REQUEST_NEXT_MOVE_MS);
  });
});
