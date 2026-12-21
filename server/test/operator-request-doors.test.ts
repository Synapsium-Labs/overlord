// The operator's five request doors (Overlord W2; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-operator-request-doors.md
// Task 3 Step 1): `answer`, `confirm`, `withdraw`, `take` and `hand-back`. Real stores over a fixture coord.db; the account gate, the
// identity and the journal are doubles (`operatorRequestDoorHarness.ts`). Neutral names only.
import { describe, expect, it } from 'vitest';
import { OPERATOR_REQUEST_DOORS, OPERATOR_REQUEST_MAIL } from '../../shared/overlordRequests.js';
import { planRequestMoveInTx, stampRequestNewsInTx } from '../src/coord/overlordRequestStore.js';
import { tx } from '../src/coord/tx.js';
import {
  NOW, OPERATOR_ID, SECRET, mailOf, makeOperatorRig, moveWithAct, outcomeOf, seedDoneAct, tap, tapAnswerOf, useOperatorRigs, type OperatorRig,
} from './operatorRequestDoorHarness.js';
import {
  changedTables, moveRequest, movesOfRequest, openProgrammes, openRequest, rowOf, seedInProgress, seedRouted, tableCounts, useRigs,
} from './requestDoorHarness.js';

useRigs();
useOperatorRigs();

const rev = (rig: OperatorRig, id: number): number => rowOf(rig, id).revision;
const lastMove = (rig: OperatorRig, id: number) => movesOfRequest(rig, id).at(-1)!;

/** An in-progress request its owner acknowledged, then held for the operator by the server. */
function seedNeedsYouAcked(rig: OperatorRig): number {
  const id = seedInProgress(rig);
  moveRequest(rig, id, 'needs-you');
  return id;
}
/** A routed request nobody acknowledged, held for the operator by the server. */
function seedNeedsYouUnacked(rig: OperatorRig): number {
  const id = seedRouted(rig);
  moveRequest(rig, id, 'needs-you');
  return id;
}
function seedDoneUnverified(rig: OperatorRig): number {
  const id = seedInProgress(rig);
  moveRequest(rig, id, 'close-unverified');
  return id;
}

describe('the five doors answer 200 with one operator move', () => {
  it('answer on an acknowledged needs-you request moves it on, as the operator', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const id = seedNeedsYouAcked(rig);
    const res = await tap(rig, 'answer', id, { revision: rev(rig, id) });
    expect(res.statusCode).toBe(200);
    const a = tapAnswerOf(res);
    expect(a).toMatchObject({ ok: true, applied: true, request: { id, state: 'in-progress', takenFrom: null }, outcomes: [], mailed: true });
    expect(lastMove(rig, id)).toMatchObject({ move: 'answer', actorKind: 'operator', actor: OPERATOR_ID, toState: 'in-progress' });
  });

  it('answer on an unacknowledged needs-you request is recorded: it stays needs-you', async () => {
    const rig = await makeOperatorRig();
    const id = seedNeedsYouUnacked(rig);
    const a = tapAnswerOf(await tap(rig, 'answer', id, { revision: rev(rig, id) }));
    expect(a).toMatchObject({ ok: true, applied: true, request: { state: 'needs-you' } });
    expect(a).not.toHaveProperty('mailed');
    expect(lastMove(rig, id)).toMatchObject({ move: 'answer-recorded', actorKind: 'operator', actor: OPERATOR_ID });
  });

  it('confirm closes a done-unverified request with the fixed note', async () => {
    const rig = await makeOperatorRig();
    const id = seedDoneUnverified(rig);
    const a = tapAnswerOf(await tap(rig, 'confirm', id, { revision: rev(rig, id) }));
    expect(a).toMatchObject({ ok: true, applied: true, request: { state: 'done' } });
    expect(a).not.toHaveProperty('mailed');
    expect(lastMove(rig, id)).toMatchObject({ move: 'confirm', actorKind: 'operator', actor: OPERATOR_ID });
    expect(rowOf(rig, id).closeNote).toBe('Confirmed by the operator.');
  });

  it('withdraw drops a routed request with the fixed note', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const id = seedRouted(rig);
    const a = tapAnswerOf(await tap(rig, 'withdraw', id, { revision: rev(rig, id) }));
    expect(a).toMatchObject({ ok: true, applied: true, request: { state: 'dropped' }, mailed: true });
    expect(lastMove(rig, id)).toMatchObject({ move: 'withdraw', actorKind: 'operator', actor: OPERATOR_ID });
    expect(rowOf(rig, id).closeNote).toBe('Withdrawn by the operator.');
  });

  it('take from routed holds the request and remembers where it was; hand back restores it', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const id = seedRouted(rig);
    const t = tapAnswerOf(await tap(rig, 'take', id, { revision: rev(rig, id) }));
    expect(t).toMatchObject({ ok: true, applied: true, request: { state: 'needs-you', takenFrom: 'routed' } });
    expect(lastMove(rig, id)).toMatchObject({ move: 'take', actorKind: 'operator', actor: OPERATOR_ID, reason: 'operator-took-it' });
    const h = tapAnswerOf(await tap(rig, 'hand-back', id, { revision: rev(rig, id) }));
    expect(h).toMatchObject({ ok: true, applied: true, request: { state: 'routed', takenFrom: null } });
    expect(lastMove(rig, id)).toMatchObject({ move: 'hand-back-routed', actorKind: 'operator', actor: OPERATOR_ID });
    expect(rowOf(rig, id).takenFrom).toBeNull();
  });
});

describe('the gate', () => {
  it('answers auth-off while dark, on every door, and writes nothing', async () => {
    const rig = await makeOperatorRig({ mode: 'dark' });
    const id = seedRouted(rig);
    const before = tableCounts(rig);
    for (const door of OPERATOR_REQUEST_DOORS) {
      const res = await tap(rig, door, id, { revision: rev(rig, id) });
      expect(res.statusCode, door).toBe(501);
      expect(tapAnswerOf(res).error, door).toBe('auth-off');
    }
    expect(changedTables(before, tableCounts(rig))).toEqual([]);
    expect(rig.emits.count).toBe(0);
  });

  it('asks the step-up for hand back alone, and never an account capability', async () => {
    const rig = await makeOperatorRig();
    for (const door of OPERATOR_REQUEST_DOORS) await tap(rig, door, 999_999, { revision: 0 });
    expect(rig.asks).toEqual([{ cap: null }, { cap: null }, { cap: null }, { cap: null }, { cap: null, stepUp: true }]);
    expect(OPERATOR_REQUEST_DOORS).toEqual(['answer', 'confirm', 'withdraw', 'take', 'hand-back']);
  });

  it('refuses hand back without a fresh step-up, and lets the other four through', async () => {
    const rig = await makeOperatorRig({ mode: 'no-step-up' });
    openProgrammes(rig);
    const id = seedRouted(rig);
    const t = await tap(rig, 'take', id, { revision: rev(rig, id) });
    expect(t.statusCode).toBe(200);
    const before = tableCounts(rig);
    const h = await tap(rig, 'hand-back', id, { revision: rev(rig, id) });
    expect(h.statusCode).toBe(403);
    expect(tapAnswerOf(h).error).toBe('step-up-required');
    expect(changedTables(before, tableCounts(rig))).toEqual([]);
    expect(rowOf(rig, id).state).toBe('needs-you');
  });

  it('answers not-configured when the store or the journal is absent', async () => {
    for (const o of [{ coord: false }, { journal: false }]) {
      const rig = await makeOperatorRig(o);
      const res = await tap(rig, 'take', 1, { revision: 0 });
      expect(res.statusCode).toBe(501);
      expect(tapAnswerOf(res).error).toBe('not-configured');
    }
  });
});

describe('the body and the id', () => {
  it('refuses a body with another field, no revision, a negative or fractional one, and no body', async () => {
    const rig = await makeOperatorRig();
    const id = seedRouted(rig);
    const before = tableCounts(rig);
    for (const body of [{ revision: 0, note: 'x' }, {}, { revision: -1 }, { revision: 1.5 }, { revision: '0' }, { note: 'x' }, [0], undefined]) {
      const res = await tap(rig, 'take', id, body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
      expect(tapAnswerOf(res).error, JSON.stringify(body)).toBe('bad-request');
    }
    expect(changedTables(before, tableCounts(rig))).toEqual([]);
  });

  it('refuses an id that is not a positive integer, and answers not-found for one no request has', async () => {
    const rig = await makeOperatorRig();
    for (const bad of ['abc', '0', '-1', '01', '1.5']) {
      expect(tapAnswerOf(await tap(rig, 'take', bad, { revision: 0 })).error, bad).toBe('bad-request');
    }
    const res = await tap(rig, 'take', 424_242, { revision: 0 });
    expect(res.statusCode).toBe(404);
    expect(tapAnswerOf(res).error).toBe('not-found');
  });
});

describe('a tap that raced an Overlord or server act', () => {
  it('a stale-revision take applies, and the raced re-relay act is superseded', async () => {
    const rig = await makeOperatorRig();
    const id = seedRouted(rig);
    const seen = rev(rig, id);
    const act = seedDoneAct(rig);
    moveWithAct(rig, id, 're-relay', 'overlord', act, { set: { owner: 'prog-a' } });
    const a = tapAnswerOf(await tap(rig, 'take', id, { revision: seen }));
    expect(a).toMatchObject({ ok: true, applied: true, request: { state: 'needs-you' }, outcomes: [{ actId: act, outcome: 'superseded' }] });
    expect(outcomeOf(rig, act)).toBe('superseded');
  });

  it('a withdraw on a row the Overlord dropped answers applied false and the act concurred', async () => {
    const rig = await makeOperatorRig();
    const id = openRequest(rig);
    const seen = rev(rig, id);
    const act = seedDoneAct(rig);
    moveWithAct(rig, id, 'drop', 'overlord', act, { reason: 'dropped', set: { closeNote: 'dropped' } });
    const before = movesOfRequest(rig, id).length;
    const res = await tap(rig, 'withdraw', id, { revision: seen });
    expect(res.statusCode).toBe(200);
    expect(tapAnswerOf(res)).toMatchObject({ ok: true, applied: false, outcomes: [{ actId: act, outcome: 'concurred' }] });
    expect(outcomeOf(rig, act)).toBe('concurred');
    expect(movesOfRequest(rig, id)).toHaveLength(before);
    expect(rig.emits.count).toBe(1);
  });

  it('a withdraw on a row the server closed answers applied false and the act concurred', async () => {
    const rig = await makeOperatorRig();
    const id = openRequest(rig);
    const seen = rev(rig, id);
    const act = seedDoneAct(rig);
    moveWithAct(rig, id, 'close-unowned', 'server', act);
    const a = tapAnswerOf(await tap(rig, 'withdraw', id, { revision: seen }));
    expect(a).toMatchObject({ ok: true, applied: false, outcomes: [{ actId: act, outcome: 'concurred' }] });
    expect(outcomeOf(rig, act)).toBe('concurred');
  });

  it('a confirm on a needs-you row a raced act moved there answers raced, names the act and writes nothing', async () => {
    const rig = await makeOperatorRig();
    const id = openRequest(rig);
    const seen = rev(rig, id);
    const act = seedDoneAct(rig);
    moveWithAct(rig, id, 'relay-held', 'server', act, { reason: 'unnamed-widening' });
    const before = tableCounts(rig);
    const res = await tap(rig, 'confirm', id, { revision: seen });
    expect(res.statusCode).toBe(409);
    expect(tapAnswerOf(res)).toMatchObject({ ok: false, error: 'bad-transition', detail: 'raced', raced: [act] });
    expect(outcomeOf(rig, act)).toBeNull();
    expect(changedTables(before, tableCounts(rig))).toEqual([]);
    expect(rig.emits.count).toBe(0);
  });

  it('a confirm on a routed row with no race answers state', async () => {
    const rig = await makeOperatorRig();
    const id = seedRouted(rig);
    const res = await tap(rig, 'confirm', id, { revision: rev(rig, id) });
    expect(res.statusCode).toBe(409);
    const a = tapAnswerOf(res);
    expect(a).toMatchObject({ ok: false, error: 'bad-transition', detail: 'state' });
    expect(a).not.toHaveProperty('raced');
    expect(a.request).toMatchObject({ id, state: 'routed' });
    expect(a.lastMove).toMatchObject({ move: 'route' });
  });

  it('a refusal names the row and its last move by ids, words and times only: no summary, news or actor id', async () => {
    const rig = await makeOperatorRig();
    const id = seedRouted(rig, { summary: 'SUMMARY-WORDS-xyz' });
    tx(rig.db, () => { stampRequestNewsInTx(rig.db, id, `the token is ${SECRET}`, NOW - 1_000); });
    const res = await tap(rig, 'confirm', id, { revision: rev(rig, id) });
    expect(res.statusCode).toBe(409);
    const a = tapAnswerOf(res);
    expect(Object.keys(a.request ?? {}).sort()).toEqual(['id', 'revision', 'state', 'takenFrom']);
    expect(Object.keys(a.lastMove as object).sort()).toEqual(['actorKind', 'at', 'move', 'toState']);
    for (const text of ['SUMMARY-WORDS-xyz', SECRET, 'lane-a']) expect(res.body).not.toContain(text);
  });
});

describe('a repeated tap', () => {
  it('a second hand back answers satisfied: 200, applied false, no move, no emit', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const id = seedRouted(rig);
    await tap(rig, 'take', id, { revision: rev(rig, id) });
    await tap(rig, 'hand-back', id, { revision: rev(rig, id) });
    const moves = movesOfRequest(rig, id).length;
    const emitted = rig.emits.count;
    const res = await tap(rig, 'hand-back', id, { revision: rev(rig, id) });
    expect(res.statusCode).toBe(200);
    const a = tapAnswerOf(res);
    expect(a).toMatchObject({ ok: true, applied: false, outcomes: [] });
    expect(a).not.toHaveProperty('mailed');
    expect(movesOfRequest(rig, id)).toHaveLength(moves);
    expect(rig.emits.count).toBe(emitted);
  });

  it('two devices: a stale second take marks no act the real take had in view (plan OD3 "Repeated" writes nothing)', async () => {
    const rig = await makeOperatorRig();
    const id = seedRouted(rig);
    const seenByB = rev(rig, id); // device B reads the row, then goes quiet
    const act = seedDoneAct(rig);
    moveWithAct(rig, id, 're-relay', 'overlord', act, { set: { owner: 'prog-a' } });
    // device A, which saw the act's move, takes the request: the act did not race A
    const first = tapAnswerOf(await tap(rig, 'take', id, { revision: rev(rig, id) }));
    expect(first).toMatchObject({ ok: true, applied: true, request: { state: 'needs-you' }, outcomes: [] });
    const moves = movesOfRequest(rig, id).length;
    const emitted = rig.emits.count;
    // device B taps take at its stale revision: row 1, a repeated tap, which did nothing and marks nothing
    const res = await tap(rig, 'take', id, { revision: seenByB });
    expect(res.statusCode).toBe(200);
    expect(tapAnswerOf(res)).toMatchObject({ ok: true, applied: false, outcomes: [] });
    expect(outcomeOf(rig, act)).toBeNull();
    expect(movesOfRequest(rig, id)).toHaveLength(moves);
    expect(rig.emits.count).toBe(emitted);
  });
});

describe('resume-parent (F4): the hold ends when the server moves the request on', () => {
  it('leaves no takenFrom, plans no further answer, satisfies hand back and no longer holds the Overlord out', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const id = seedInProgress(rig);
    expect(tapAnswerOf(await tap(rig, 'take', id, { revision: rev(rig, id) })).request).toMatchObject({ state: 'needs-you', takenFrom: 'in-progress' });
    await tap(rig, 'answer', id, { revision: rev(rig, id) });
    expect(lastMove(rig, id)).toMatchObject({ move: 'answer-recorded' });
    moveRequest(rig, id, 'resume-parent');
    expect(rowOf(rig, id)).toMatchObject({ state: 'in-progress', takenFrom: null });

    const moves = movesOfRequest(rig, id).length;
    const further = await tap(rig, 'answer', id, { revision: rev(rig, id) });
    expect(further.statusCode).toBe(409);
    expect(tapAnswerOf(further)).toMatchObject({ error: 'bad-transition', detail: 'state' });
    expect(movesOfRequest(rig, id)).toHaveLength(moves);

    const back = tapAnswerOf(await tap(rig, 'hand-back', id, { revision: rev(rig, id) }));
    expect(back).toMatchObject({ ok: true, applied: false });

    // The Overlord is no longer refused `taken`: the refusal is the move table's own `not-from`.
    const p = tx(rig.db, () => planRequestMoveInTx(rig.db, { id, move: 'drop', actor: 'overlord', actorId: 'overlord-a', at: 1, expectRevision: null,
      reason: 'dropped', promiseAt: null, set: { closeNote: 'dropped' } }));
    expect(p).toMatchObject({ ok: false, why: 'not-from' });
  });
});

describe("the owner's mail", () => {
  it('take, hand back, withdraw and an answer to in-progress each queue one fixed mail from operator to the coordinator', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    // take, then hand back
    const a = seedRouted(rig);
    await tap(rig, 'take', a, { revision: rev(rig, a) });
    await tap(rig, 'hand-back', a, { revision: rev(rig, a) });
    const mailA = mailOf(rig, a);
    expect(mailA).toHaveLength(2);
    expect(mailA[0]).toMatchObject({ fromId: 'operator', toId: 'lane-a', kind: 'status', requestId: a, ...OPERATOR_REQUEST_MAIL.take(a) });
    expect(mailA[1]).toMatchObject({ fromId: 'operator', toId: 'lane-a', requestId: a, ...OPERATOR_REQUEST_MAIL['hand-back-routed'](a) });
    // withdraw
    const w = seedRouted(rig);
    await tap(rig, 'withdraw', w, { revision: rev(rig, w) });
    expect(mailOf(rig, w)).toMatchObject([{ fromId: 'operator', toId: 'lane-a', requestId: w, ...OPERATOR_REQUEST_MAIL.withdraw(w) }]);
    // an answer that moves the request to in-progress
    const n = seedNeedsYouAcked(rig);
    await tap(rig, 'answer', n, { revision: rev(rig, n) });
    expect(mailOf(rig, n)).toMatchObject([{ fromId: 'operator', toId: 'lane-a', requestId: n, ...OPERATOR_REQUEST_MAIL.answer(n) }]);
  });

  it('queues none on answer-recorded or on confirm', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const r = seedNeedsYouUnacked(rig);
    await tap(rig, 'answer', r, { revision: rev(rig, r) });
    const c = seedDoneUnverified(rig);
    await tap(rig, 'confirm', c, { revision: rev(rig, c) });
    expect(mailOf(rig, r)).toEqual([]);
    expect(mailOf(rig, c)).toEqual([]);
  });

  it('answers mailed false, and writes no mail, when the programme has no coordinator', async () => {
    const rig = await makeOperatorRig();
    const id = seedRouted(rig); // no programme was opened: nobody coordinates prog-a
    const a = tapAnswerOf(await tap(rig, 'take', id, { revision: rev(rig, id) }));
    expect(a).toMatchObject({ ok: true, applied: true, mailed: false });
    expect(mailOf(rig, id)).toEqual([]);
  });

  it('leaves mailed out when the request has no owner', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const id = openRequest(rig);
    const a = tapAnswerOf(await tap(rig, 'withdraw', id, { revision: rev(rig, id) }));
    expect(a).toMatchObject({ ok: true, applied: true });
    expect(a).not.toHaveProperty('mailed');
    expect(mailOf(rig, id)).toEqual([]);
  });
});

describe("the 'requests' topic", () => {
  it('fires once per applied move and per written outcome, and never on a refusal', async () => {
    const rig = await makeOperatorRig();
    openProgrammes(rig);
    const id = seedRouted(rig);
    await tap(rig, 'confirm', id, { revision: rev(rig, id) }); // refused: state
    expect(rig.emits.count).toBe(0);
    await tap(rig, 'take', id, { revision: rev(rig, id) });
    expect(rig.emits.count).toBe(1);
    await tap(rig, 'take', id, { revision: rev(rig, id) }); // satisfied, nothing written
    expect(rig.emits.count).toBe(1);
    await tap(rig, 'hand-back', id, { revision: rev(rig, id) });
    expect(rig.emits.count).toBe(2);
    await tap(rig, 'take', 424_242, { revision: 0 }); // not found
    await tap(rig, 'take', id, { revision: 'x' }); // bad request
    expect(rig.emits.count).toBe(2);
  });
});
