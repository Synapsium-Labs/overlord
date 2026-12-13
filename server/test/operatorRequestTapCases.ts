// The operator's request doors' deciders' cases (Overlord W2 operator request doors, Task 1; plan docs/superpowers/plans/
// 2026-11-16-overlord-w2/w2-operator-request-doors.md §4 Table 2, §5 Table 3, §9 Task 1), written once as suite cases over a
// module: `operator-request-taps.test.ts` runs them on the real `server/src/coord/operatorRequestTaps.ts`, and
// `sim/operatorRequestTapSets.ts` runs them against each named mutant. Every expected answer is spelled out from the plan, never
// read from the code the cases judge.
import { expect } from 'vitest';
import type { SuiteCase } from './sim/mutate.js';
import {
  OPERATOR_REQUEST_DOORS, OPERATOR_REQUEST_NOTES, REQUEST_DONE_SHOWN_MS, REQUEST_STATES, REQUEST_TRANSITIONS, TAP_INTENT_STATES,
  isRequestMove, movesOfDoor, type OperatorRequestDoor, type RequestGroup, type RequestMove,
} from '../../shared/overlordRequests.js';

export type OperatorRequestTaps = typeof import('../src/coord/operatorRequestTaps.js');
type Plan = ReturnType<OperatorRequestTaps['operatorTapPlan']>;
type Facts = Parameters<OperatorRequestTaps['operatorTapPlan']>[2];

const NONE: Facts = { ownerAcknowledged: false, lastMove: null, raced: [] };
const facts = (o: Partial<Facts> = {}): Facts => ({ ...NONE, ...o });
const byOperator = (move: string) => ({ move, actorKind: 'operator' });
const apply = (move: RequestMove, to: string, reason: string | null, set: Record<string, string>) =>
  ({ kind: 'apply', move, to, reason, set });
/** Table 2 row 1 (a repeated tap: it did nothing) and row 2 (the intent holds, by a real move) both answer `satisfied`; only row 2
 *  marks raced acts (plan OD3), so the plan tells them apart. */
const repeated = { kind: 'satisfied', repeated: true };
const holds = { kind: 'satisfied', repeated: false };
const HOLDS: Plan = { kind: 'satisfied', repeated: false };
const REPEATED: Plan = { kind: 'satisfied', repeated: true };
const refuse = (detail: 'raced' | 'state') => ({ kind: 'refuse', word: 'bad-transition', detail });
const RACED_ONE = [{ actId: 7, toState: 'needs-you' }];

export function operatorTapPlanCases(m: OperatorRequestTaps): Record<string, SuiteCase> {
  const plan = (door: OperatorRequestDoor, state: string, takenFrom: string | null, f: Facts = NONE): Plan =>
    m.operatorTapPlan(door, { state, takenFrom }, f);
  const cases: Record<string, SuiteCase> = {
    'row 1: a second hand back by the operator is satisfied': () => {
      expect(plan('hand-back', 'routed', null, facts({ lastMove: byOperator('hand-back-routed') }))).toEqual(repeated);
    },
    'row 1: a second answer by the operator is satisfied': () => {
      expect(plan('answer', 'needs-you', 'in-progress', facts({ lastMove: byOperator('answer-recorded') }))).toEqual(repeated);
    },
    'row 1: a second take by the operator is satisfied': () => {
      expect(plan('take', 'needs-you', 'routed', facts({ lastMove: byOperator('take') }))).toEqual(repeated);
    },
    'row 1: a move of the door made by the overlord is not a repeated tap': () => {
      expect(plan('take', 'needs-you', null, facts({ lastMove: { move: 'take', actorKind: 'overlord' } }))).toEqual(holds);
      // the row is still `needs-you`, so row 2 holds it; the case below pins the same move where row 2 cannot
      expect(plan('answer', 'needs-you', 'routed', facts({ lastMove: { move: 'answer-recorded', actorKind: 'overlord' } })))
        .toEqual(apply('answer-recorded', 'needs-you', null, {}));
    },
    'row 1: a move of the door made by the server is not a repeated tap': () => {
      expect(plan('answer', 'needs-you', 'routed', facts({ lastMove: { move: 'answer-recorded', actorKind: 'server' } })))
        .toEqual(apply('answer-recorded', 'needs-you', null, {}));
    },
    'row 1: another door\'s move by the operator is not a repeated tap': () => {
      expect(plan('answer', 'needs-you', 'routed', facts({ lastMove: byOperator('take') })))
        .toEqual(apply('answer-recorded', 'needs-you', null, {}));
    },
    'row 1 precedes row 2: a repeated hand back on a row with takenFrom is satisfied by the last move': () => {
      expect(plan('hand-back', 'needs-you', 'routed', facts({ lastMove: byOperator('hand-back-in-progress') }))).toEqual(repeated);
    },
    'row 1 precedes row 2: a repeated take on needs-you is repeated, though the intent holds too': () => {
      expect(plan('take', 'needs-you', null, facts({ lastMove: byOperator('take') }))).toEqual(repeated);
      expect(plan('withdraw', 'dropped', null, facts({ lastMove: byOperator('withdraw') }))).toEqual(repeated);
    },
    'row 2: a confirm on done is satisfied': () => { expect(plan('confirm', 'done', null)).toEqual(holds); },
    'row 2: a confirm on failed is not satisfied (confirm\'s intent state is done only)': () => {
      expect(plan('confirm', 'failed', null)).toEqual(refuse('state'));
    },
    'row 2: a withdraw on every terminal state is satisfied': () => {
      for (const s of ['done', 'failed', 'dropped']) expect(plan('withdraw', s, null), s).toEqual(holds);
    },
    'row 2: a take on needs-you is satisfied': () => { expect(plan('take', 'needs-you', null)).toEqual(holds); },
    'row 2: a hand back on every open state but needs-you is satisfied when takenFrom is empty': () => {
      for (const s of ['received', 'routed', 'in-progress', 'blocked', 'declined', 'done-unverified']) {
        expect(plan('hand-back', s, null), s).toEqual(holds);
      }
    },
    'row 2: a hand back on a state with takenFrom set is not satisfied by row 2': () => {
      expect(plan('hand-back', 'routed', 'routed')).toEqual(refuse('state'));
    },
    'row 2: a hand back on needs-you with no takenFrom is not satisfied and cannot apply': () => {
      expect(plan('hand-back', 'needs-you', null)).toEqual(refuse('state'));
    },
    'row 2: an answer has no intent state': () => {
      for (const s of ['done', 'routed', 'in-progress', 'dropped']) expect(plan('answer', s, null), s).toEqual(refuse('state'));
    },
    'row 3: an answer on needs-you with takenFrom is recorded, whoever acknowledged': () => {
      for (const ack of [true, false]) {
        expect(plan('answer', 'needs-you', 'in-progress', facts({ ownerAcknowledged: ack })), String(ack))
          .toEqual(apply('answer-recorded', 'needs-you', null, {}));
      }
    },
    'row 3 misses: an answer on a state other than needs-you with takenFrom set is refused': () => {
      expect(plan('answer', 'routed', 'in-progress', facts({ ownerAcknowledged: true }))).toEqual(refuse('state'));
    },
    'row 4: an answer on needs-you, acknowledged by the owner, moves to in-progress': () => {
      expect(plan('answer', 'needs-you', null, facts({ ownerAcknowledged: true }))).toEqual(apply('answer', 'in-progress', null, {}));
    },
    'row 5: an answer on needs-you, never acknowledged, is recorded': () => {
      expect(plan('answer', 'needs-you', null, facts({ ownerAcknowledged: false }))).toEqual(apply('answer-recorded', 'needs-you', null, {}));
    },
    'row 6: a hand back on needs-you with each takenFrom applies its own move': () => {
      expect(plan('hand-back', 'needs-you', 'routed')).toEqual(apply('hand-back-routed', 'routed', null, {}));
      expect(plan('hand-back', 'needs-you', 'in-progress')).toEqual(apply('hand-back-in-progress', 'in-progress', null, {}));
      expect(plan('hand-back', 'needs-you', 'blocked')).toEqual(apply('hand-back-blocked', 'blocked', null, {}));
    },
    'row 6 misses: a takenFrom naming no hand-back target falls through to a refusal': () => {
      for (const t of ['received', 'declined', 'unknown-word', 'needs-you', 'done']) {
        expect(plan('hand-back', 'needs-you', t), t).toEqual(refuse('state'));
      }
    },
    'row 6 misses: a hand back with takenFrom on another state is not applied': () => {
      expect(plan('hand-back', 'blocked', 'routed')).toEqual(refuse('state'));
      expect(plan('hand-back', 'in-progress', 'routed')).toEqual(refuse('state'));
    },
    'row 6 misses: a take, confirm or withdraw never applies a hand back': () => {
      expect(plan('take', 'received', 'routed')).toEqual(refuse('state'));
    },
    'row 7: a take applies from routed, in-progress and blocked, with its reason and no takenFrom': () => {
      for (const s of ['routed', 'in-progress', 'blocked']) {
        expect(plan('take', s, null), s).toEqual(apply('take', 'needs-you', 'operator-took-it', {}));
      }
    },
    'row 7: a take from received, declined or done-unverified is refused': () => {
      for (const s of ['received', 'declined', 'done-unverified']) expect(plan('take', s, null), s).toEqual(refuse('state'));
    },
    'row 7: a withdraw applies from every open state with its note': () => {
      for (const s of ['received', 'routed', 'in-progress', 'blocked', 'declined', 'needs-you', 'done-unverified']) {
        expect(plan('withdraw', s, null), s).toEqual(apply('withdraw', 'dropped', null, { closeNote: 'Withdrawn by the operator.' }));
      }
      expect(OPERATOR_REQUEST_NOTES.withdraw).toBe('Withdrawn by the operator.');
    },
    'row 7: a confirm applies from done-unverified with its note': () => {
      expect(plan('confirm', 'done-unverified', null)).toEqual(apply('confirm', 'done', null, { closeNote: 'Confirmed by the operator.' }));
    },
    'row 7 misses: a confirm on any other open state is refused': () => {
      for (const s of ['received', 'routed', 'in-progress', 'blocked', 'declined']) expect(plan('confirm', s, null), s).toEqual(refuse('state'));
    },
    'row 8: a confirm on needs-you with one raced act is refused raced': () => {
      expect(plan('confirm', 'needs-you', null, facts({ raced: RACED_ONE }))).toEqual(refuse('raced'));
    },
    'row 9: the same confirm on routed with no raced act is refused state': () => {
      expect(plan('confirm', 'routed', null)).toEqual(refuse('state'));
    },
    'a state word this build lacks never throws and is refused': () => {
      expect(plan('confirm', 'brand-new', null)).toEqual(refuse('state'));
      expect(plan('take', 'brand-new', 'routed')).toEqual(refuse('state'));
      expect(plan('answer', 'brand-new', 'routed', facts({ raced: RACED_ONE }))).toEqual(refuse('raced'));
    },
    'exhaustive: every plan is one of three kinds and an apply obeys the table': () => {
      const states = [...REQUEST_STATES, 'unknown-word'];
      const takens = [null, 'routed', 'in-progress', 'blocked', 'unknown-word'];
      const lastMoves: (Facts['lastMove'])[] = [null, { move: 'route', actorKind: 'overlord' }];
      for (const d of OPERATOR_REQUEST_DOORS) for (const mv of movesOfDoor(d)) lastMoves.push(byOperator(mv));
      for (const door of OPERATOR_REQUEST_DOORS) for (const state of states) for (const takenFrom of takens) {
        for (const ownerAcknowledged of [true, false]) for (const lastMove of lastMoves) {
          const label = JSON.stringify({ door, state, takenFrom, ownerAcknowledged, lastMove });
          const p = plan(door, state, takenFrom, { ownerAcknowledged, lastMove, raced: [] });
          expect(['apply', 'satisfied', 'refuse'], label).toContain(p.kind);
          if (p.kind === 'refuse') { expect(p, label).toEqual(refuse('state')); continue; }
          if (p.kind === 'satisfied') continue;
          expect(movesOfDoor(door), label).toContain(p.move);
          expect(isRequestMove(p.move), label).toBe(true);
          const row = REQUEST_TRANSITIONS[p.move];
          expect((row.from as readonly string[]), label).toContain(state);
          expect(p.to, label).toBe(row.to);
          expect(p.reason, label).toBe(p.move === 'take' ? 'operator-took-it' : null);
          expect(p.set, label).not.toHaveProperty('takenFrom');
          if (door === 'hand-back') expect(p.to, label).toBe(takenFrom);
          if (p.move === 'answer') { expect(ownerAcknowledged, label).toBe(true); expect(takenFrom, label).toBeNull(); }
          // a repeated tap is never applied, and an intent state is never applied
          expect(TAP_INTENT_STATES[door], label).not.toContain(state);
        }
      }
    },
    'monotonicity: fewer raced acts never turn an apply or satisfied into a refusal, nor change the move': () => {
      const states = [...REQUEST_STATES, 'unknown-word'];
      const racedSets = [[], RACED_ONE, [...RACED_ONE, { actId: 8, toState: 'routed' }]];
      for (const door of OPERATOR_REQUEST_DOORS) for (const state of states) for (const takenFrom of [null, 'routed', 'blocked']) {
        for (const ownerAcknowledged of [true, false]) {
          const plans = racedSets.map((raced) => plan(door, state, takenFrom, { ownerAcknowledged, lastMove: null, raced }));
          for (let i = 0; i < plans.length - 1; i++) {
            const more = plans[i + 1]!; const fewer = plans[i]!;
            const label = JSON.stringify({ door, state, takenFrom, ownerAcknowledged, i });
            if (more.kind === 'apply') expect(fewer, label).toEqual(more);
            else if (more.kind === 'satisfied') expect(fewer, label).toEqual(more);
            else if (fewer.kind === 'refuse') expect(fewer.detail === 'state' || fewer.detail === 'raced', label).toBe(true);
            if (fewer.kind === 'refuse') expect(more.kind === 'refuse', label).toBe(true);
            if (fewer.kind === 'refuse' && more.kind === 'refuse') expect(fewer.detail === 'raced' ? more.detail : 'raced', label).toBe('raced');
          }
        }
      }
    },
  };
  return cases;
}

export function racedActOutcomesCases(m: OperatorRequestTaps): Record<string, SuiteCase> {
  const planFor = (door: OperatorRequestDoor, state: string, takenFrom: string | null = null): Plan =>
    m.operatorTapPlan(door, { state, takenFrom }, NONE);
  const out = (door: OperatorRequestDoor, p: Plan, raced: { actId: number; toState: string }[]) => m.racedActOutcomes(p, door, raced);
  return {
    'a drop raced by a withdraw concurred': () => {
      expect(out('withdraw', planFor('withdraw', 'needs-you'), [{ actId: 1, toState: 'dropped' }])).toEqual([{ actId: 1, outcome: 'concurred' }]);
    },
    'a close-unowned raced by a withdraw concurred': () => {
      expect(out('withdraw', planFor('withdraw', 'received'), [{ actId: 2, toState: 'done' }])).toEqual([{ actId: 2, outcome: 'concurred' }]);
    },
    'a re-relay raced by a take from routed is superseded': () => {
      expect(out('take', planFor('take', 'routed'), [{ actId: 3, toState: 'routed' }])).toEqual([{ actId: 3, outcome: 'superseded' }]);
    },
    'a relay-held raced by a withdraw from needs-you is superseded': () => {
      expect(out('withdraw', planFor('withdraw', 'needs-you'), [{ actId: 4, toState: 'needs-you' }])).toEqual([{ actId: 4, outcome: 'superseded' }]);
    },
    'a satisfied take with a raced act to needs-you concurred': () => {
      expect(out('take', HOLDS, [{ actId: 5, toState: 'needs-you' }])).toEqual([{ actId: 5, outcome: 'concurred' }]);
    },
    'a satisfied take with a raced act to routed is superseded': () => {
      expect(out('take', HOLDS, [{ actId: 6, toState: 'routed' }])).toEqual([{ actId: 6, outcome: 'superseded' }]);
    },
    'a satisfied withdraw concurs with any terminal state': () => {
      for (const s of ['done', 'failed', 'dropped']) {
        expect(out('withdraw', HOLDS, [{ actId: 9, toState: s }]), s).toEqual([{ actId: 9, outcome: 'concurred' }]);
      }
    },
    'a satisfied answer has no intent state, so every raced act is superseded': () => {
      expect(out('answer', HOLDS, [{ actId: 9, toState: 'in-progress' }])).toEqual([{ actId: 9, outcome: 'superseded' }]);
    },
    'a repeated tap (Table 2 row 1) names no outcome, whatever raced (plan OD3 "Repeated": writes nothing)': () => {
      for (const door of OPERATOR_REQUEST_DOORS) for (const toState of ['needs-you', 'routed', 'dropped', 'done', 'in-progress']) {
        expect(out(door, REPEATED, [{ actId: 40, toState }, { actId: 41, toState: 'routed' }]), `${door} ${toState}`).toEqual([]);
      }
      // the decider's own row 1 plan, not a hand-built one
      const again = m.operatorTapPlan('take', { state: 'needs-you', takenFrom: 'routed' }, { ...NONE, lastMove: byOperator('take') });
      expect(out('take', again, [{ actId: 42, toState: 'routed' }])).toEqual([]);
    },
    'an apply concurs when the raced act reached the plan target': () => {
      expect(out('take', planFor('take', 'in-progress'), [{ actId: 10, toState: 'needs-you' }])).toEqual([{ actId: 10, outcome: 'concurred' }]);
      expect(out('hand-back', planFor('hand-back', 'needs-you', 'blocked'), [{ actId: 11, toState: 'blocked' }]))
        .toEqual([{ actId: 11, outcome: 'concurred' }]);
    },
    'an answer apply concurs with a raced act that reached its target, and supersedes another': () => {
      const recorded = m.operatorTapPlan('answer', { state: 'needs-you', takenFrom: 'routed' }, NONE);
      expect(out('answer', recorded, [{ actId: 12, toState: 'needs-you' }, { actId: 13, toState: 'routed' }]))
        .toEqual([{ actId: 12, outcome: 'concurred' }, { actId: 13, outcome: 'superseded' }]);
      const moved = m.operatorTapPlan('answer', { state: 'needs-you', takenFrom: null }, { ...NONE, ownerAcknowledged: true });
      expect(out('answer', moved, [{ actId: 14, toState: 'in-progress' }, { actId: 15, toState: 'needs-you' }]))
        .toEqual([{ actId: 14, outcome: 'concurred' }, { actId: 15, outcome: 'superseded' }]);
    },
    'one outcome per raced act, in input order': () => {
      const raced = [{ actId: 30, toState: 'routed' }, { actId: 20, toState: 'dropped' }, { actId: 10, toState: 'done' }];
      expect(out('withdraw', planFor('withdraw', 'in-progress'), raced)).toEqual([
        { actId: 30, outcome: 'superseded' }, { actId: 20, outcome: 'concurred' }, { actId: 10, outcome: 'concurred' },
      ]);
    },
    'no raced act gives no outcomes, for every kind of plan': () => {
      expect(out('withdraw', planFor('withdraw', 'routed'), [])).toEqual([]);
      expect(out('withdraw', HOLDS, [])).toEqual([]);
      expect(out('withdraw', REPEATED, [])).toEqual([]);
      expect(out('withdraw', { kind: 'refuse', word: 'bad-transition', detail: 'state' }, [])).toEqual([]);
    },
    'a refuse plan gives no outcomes whatever raced': () => {
      const raced = [{ actId: 1, toState: 'dropped' }];
      expect(out('withdraw', { kind: 'refuse', word: 'bad-transition', detail: 'raced' }, raced)).toEqual([]);
      expect(out('confirm', { kind: 'refuse', word: 'bad-transition', detail: 'state' }, raced)).toEqual([]);
    },
    'an outcome is never overturned': () => {
      const all = ['received', 'routed', 'in-progress', 'blocked', 'declined', 'needs-you', 'done-unverified', 'done', 'failed', 'dropped'];
      for (const door of OPERATOR_REQUEST_DOORS) for (const s of all) {
        const o = out(door, planFor(door, 'routed', 'routed'), [{ actId: 1, toState: s }]);
        for (const x of o) expect(['concurred', 'superseded']).toContain(x.outcome);
      }
    },
  };
}

export function requestGroupOfCases(m: OperatorRequestTaps): Record<string, SuiteCase> {
  const NOW = 10_000_000_000;
  const g = (state: string, runs: string[] = [], closedAt: number | null = null): RequestGroup | null =>
    m.requestGroupOf({ state, closedAt }, runs, NOW);
  return {
    'row 0: a terminal request closed seven days ago is off the list, whatever the runs': () => {
      for (const s of ['done', 'failed', 'dropped']) {
        for (const runs of [[], ['awaiting-review'], ['merging'], ['working']]) {
          expect(g(s, runs, NOW - REQUEST_DONE_SHOWN_MS), `${s} ${runs}`).toBeNull();
          expect(g(s, runs, NOW - REQUEST_DONE_SHOWN_MS - 1), `${s} ${runs}`).toBeNull();
          expect(g(s, runs, 0), `${s} ${runs}`).toBeNull();
        }
      }
    },
    'row 0 misses: one millisecond younger is shown, in row 2, 3 and 6': () => {
      const at = NOW - REQUEST_DONE_SHOWN_MS + 1;
      expect(g('done', [], at)).toBe('done');
      expect(g('failed', ['awaiting-review'], at)).toBe('review');
      expect(g('dropped', ['merging'], at)).toBe('landing');
    },
    'row 0 misses: a terminal request with no closedAt is shown': () => {
      expect(g('done', [], null)).toBe('done');
      expect(g('dropped', ['closing'], null)).toBe('landing');
    },
    'row 0 misses: an open request is never cut by its closedAt': () => {
      expect(g('routed', [], 0)).toBe('idle');
      expect(g('needs-you', [], 0)).toBe('needs-you');
    },
    'row 1: needs-you, done-unverified and declined are needs-you whatever the runs': () => {
      for (const s of ['needs-you', 'done-unverified', 'declined']) {
        expect(g(s), s).toBe('needs-you');
        expect(g(s, ['awaiting-review', 'merging', 'working']), s).toBe('needs-you');
      }
    },
    'row 2: an awaiting-review run is review, before landing and working': () => {
      for (const s of ['in-progress', 'routed', 'blocked', 'received', 'done']) {
        expect(g(s, ['working', 'merging', 'awaiting-review'], s === 'done' ? NOW : null), s).toBe('review');
      }
    },
    'row 3: a merging or closing run is landing, before working': () => {
      expect(g('in-progress', ['working', 'merging'])).toBe('landing');
      expect(g('in-progress', ['closing'])).toBe('landing');
      expect(g('blocked', ['merging'])).toBe('landing');
    },
    'row 4: in-progress with an active run is working': () => {
      for (const r of ['dispatched', 'working', 'unknown']) expect(g('in-progress', [r]), r).toBe('working');
    },
    'row 4 misses: an active run beside a request not in-progress is idle': () => {
      for (const s of ['received', 'routed', 'blocked']) expect(g(s, ['working']), s).toBe('idle');
    },
    'row 4 misses: in-progress with no active run is idle': () => {
      expect(g('in-progress', [])).toBe('idle');
      expect(g('in-progress', ['planned', 'closed'])).toBe('idle');
    },
    'row 5: received, routed, blocked and in-progress with no run are idle': () => {
      for (const s of ['received', 'routed', 'blocked', 'in-progress']) expect(g(s), s).toBe('idle');
    },
    'row 6: a fresh done, failed or dropped is done': () => {
      for (const s of ['done', 'failed', 'dropped']) expect(g(s, [], NOW - 1000), s).toBe('done');
    },
    'row 7: a state word this build lacks is idle, never dropped': () => {
      expect(g('brand-new')).toBe('idle');
      expect(g('brand-new', [], 0)).toBe('idle');
      expect(g('brand-new', ['working'])).toBe('idle');
    },
    'property: a terminal state at the seven-day cut is null whatever the runs, and just younger is not': () => {
      for (const s of ['done', 'failed', 'dropped']) for (const runs of [[], ['awaiting-review'], ['merging'], ['working', 'closing']]) {
        for (const age of [REQUEST_DONE_SHOWN_MS, REQUEST_DONE_SHOWN_MS + 5, REQUEST_DONE_SHOWN_MS * 3]) {
          expect(g(s, runs, NOW - age), `${s} ${runs} ${age}`).toBeNull();
        }
        expect(g(s, runs, NOW - REQUEST_DONE_SHOWN_MS + 1), `${s} ${runs}`).not.toBeNull();
      }
    },
  };
}

type OrderRow = Parameters<OperatorRequestTaps['requestListOrder']>[0];

export function requestListOrderCases(m: OperatorRequestTaps): Record<string, SuiteCase> {
  const r = (id: number, state: string, group: RequestGroup, lastNewsAt: number | null = null): OrderRow =>
    ({ id, state, group, lastNewsAt });
  const order = (rows: OrderRow[]): number[] => [...rows].sort(m.requestListOrder).map((x) => x.id);
  return {
    'the open requests come before the ended ones, whatever their group': () => {
      expect(order([r(1, 'done', 'review', 900), r(2, 'routed', 'idle', 10)])).toEqual([2, 1]);
      expect(order([r(3, 'failed', 'needs-you'), r(4, 'blocked', 'done')])).toEqual([4, 3]);
    },
    'a state word this build lacks counts as open': () => {
      expect(order([r(5, 'dropped', 'needs-you', 50), r(6, 'brand-new', 'idle', 1)])).toEqual([6, 5]);
    },
    'within a part, by group in REQUEST_GROUPS order': () => {
      expect(order([r(1, 'routed', 'idle', 900), r(2, 'in-progress', 'working', 800), r(3, 'routed', 'landing', 1),
        r(4, 'routed', 'review', 2), r(5, 'needs-you', 'needs-you', 3)])).toEqual([5, 4, 3, 2, 1]);
    },
    'within a group, the newest news first, and none last': () => {
      expect(order([r(1, 'routed', 'idle', 100), r(2, 'routed', 'idle', 300), r(3, 'routed', 'idle', null),
        r(4, 'routed', 'idle', 200)])).toEqual([2, 4, 1, 3]);
    },
    'news at zero still sorts above none': () => {
      expect(order([r(2, 'routed', 'idle', null), r(1, 'routed', 'idle', 0)])).toEqual([1, 2]);
    },
    'a tie on news falls to the newest id': () => {
      expect(order([r(1, 'routed', 'idle', 50), r(3, 'routed', 'idle', 50), r(2, 'routed', 'idle', 50)])).toEqual([3, 2, 1]);
      expect(order([r(7, 'done', 'done'), r(9, 'done', 'done')])).toEqual([9, 7]);
    },
  };
}
