// The shared rig of the operator's request-door suites (Overlord W2, plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-operator-request-doors.md Tasks 3 and 4). A bare Fastify app with `registerOperatorRequestRoutes` over the fixture `coord.db`
// that `requestDoorHarness.ts` migrates once per file; neutral names only (`lane-a`, `prog-a`, `acct:operator-a`).
//
// THE DOUBLES. The account gate has three modes: `armed` passes; `dark` refuses `auth-off` as the real gate does; `no-step-up`
// refuses `step-up-required` only for an ask that carries `stepUp: true`. Every ask it receives is recorded. The identity is a double
// whose `operator` answers the subject `acct:operator-a`. The journal runs `apply()`. The masker replaces `SECRET123` with
// `[masked]`. `emitRequests` is counted. `now` is the shared fixed `NOW`.
//
// SEEDING reuses `requestDoorHarness.ts`'s writers (request insert and move through their own plan and apply), and writes an act
// through `writeActInTx`, attached to a move the way the Overlord's and the server's moves carry theirs.
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { LightMyRequestResponse } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach } from 'vitest';
import { actRow } from '../../shared/overlord.js';
import type { OperatorRequestDoor, RequestMove } from '../../shared/overlordRequests.js';
import { gateActorOf } from '../src/accounts/audit.js';
import type { AccountGateAsk } from '../src/accounts/gate.js';
import { serverActorOf } from '../src/auth/attributionIdentity.js';
import { actNaturalKey } from '../src/coord/overlordActs.js';
import { actById, writeActInTx, type ActJournalPort, type ActWrite } from '../src/coord/overlordActsStore.js';
import * as mayAct from '../src/coord/overlordMayAct.js';
import { applyRequestMoveInTx, planRequestMoveInTx, type RequestMoveInput } from '../src/coord/overlordRequestStore.js';
import { registerOperatorRequestRoutes } from '../src/coord/requestRoutes.js';
import { tx } from '../src/coord/tx.js';
import { refuseRoute } from '../src/refuse.js';
import { allowFor } from './actCases.js';
import { MASKED, NOW, SECRET, makeRig, type Rig } from './requestDoorHarness.js';

export { MASKED, NOW, SECRET };

export type GateMode = 'armed' | 'dark' | 'no-step-up';
export const OPERATOR_ID = 'acct:operator-a';

export interface OperatorRig extends Rig {
  /** The gate's mode, changeable between calls. */
  mode: { value: GateMode };
  /** Every ask the gate received, in order. */
  asks: AccountGateAsk[];
  /** How often `emitRequests` fired. */
  emits: { count: number };
}

const apps: FastifyInstance[] = [];
/** Closes the operator doors' apps; register it once per suite beside `useRigs`. */
export const useOperatorRigs = (): void => { afterEach(async () => { for (const a of apps.splice(0)) await a.close(); }); };

export const journalDouble = (): ActJournalPort => ({
  appendInTx(_db: DatabaseSync, records: readonly unknown[], apply: () => void) { apply(); return { ok: true as const, sequence: records.length }; },
});

export async function makeOperatorRig(o: { journal?: boolean; coord?: boolean; mode?: GateMode } = {}): Promise<OperatorRig> {
  const base = await makeRig();
  const app = Fastify({ logger: false });
  apps.push(app);
  const mode = { value: o.mode ?? 'armed' as GateMode };
  const asks: AccountGateAsk[] = [];
  const emits = { count: 0 };
  registerOperatorRequestRoutes(app, {
    coord: o.coord === false ? undefined : base.coord,
    gate: (_req: FastifyRequest, reply: FastifyReply, ask: AccountGateAsk) => {
      asks.push(ask);
      if (mode.value === 'dark') { void refuseRoute(reply, 'auth-off'); return { pass: false } as const; }
      if (mode.value === 'no-step-up' && ask.stepUp === true) { void refuseRoute(reply, 'step-up-required'); return { pass: false } as const; }
      return { pass: true, actor: gateActorOf('device:operator-a', ''), sessionIdHash: 'h'.repeat(8) } as const;
    },
    identity: { operator: () => ({ subject: OPERATOR_ID }) as never },
    journal: o.journal === false ? undefined : journalDouble(),
    masker: { maskText: (t) => t.split(SECRET).join(MASKED) },
    emitRequests: () => { emits.count++; },
    now: () => base.clock.now,
  });
  await app.ready();
  return { ...base, app, mode, asks, emits };
}

// ------------------------------------------------------------------------------------------------------------------- calls

export const tapUrl = (door: OperatorRequestDoor, id: number | string): string => `/api/requests/${id}/${door}`;

export interface TapAnswer {
  ok: boolean; error?: string; detail?: string; applied?: boolean; mailed?: boolean; raced?: number[];
  request?: { id: number; state: string; revision: number; takenFrom: string | null };
  outcomes?: { actId: number; outcome: string }[]; lastMove?: unknown; [k: string]: unknown;
}
export const tapAnswerOf = (res: LightMyRequestResponse): TapAnswer => res.json() as TapAnswer;

export function tap(rig: OperatorRig, door: OperatorRequestDoor, id: number | string, body: unknown): Promise<LightMyRequestResponse> {
  return rig.app.inject({ method: 'POST', url: tapUrl(door, id), payload: body as never });
}
export const readRequests = (rig: OperatorRig): Promise<LightMyRequestResponse> => rig.app.inject({ method: 'GET', url: '/api/requests' });

// ------------------------------------------------------------------------------------------------------------------- acts

let opSeed = 0;
const opKey = (): string => (++opSeed).toString(16).padStart(32, '0');
let nextTarget = 100;
const AT = NOW - 20_000;

/** One `done` relay act, written through `writeActInTx` with an allow minted for exactly that write. */
export function seedDoneAct(rig: Rig): number {
  const n = nextTarget++;
  const kind = 'relay';
  const base: Omit<ActWrite, 'allow'> = {
    kind, effect: null, programme: null, cell: 'allow', state: 'done', target: { kind: 'request', id: n, revision: 0 },
    targets: [{ kind: 'request', id: String(n), revision: 0 }], requestId: n, widens: null, opens: null, summary: 'route it', why: 'its owner',
    authority: 'own', actor: serverActorOf('lane-a'), identityStrength: 'attributed', isolation: 'shared-user',
    fence: { term: 1, generationId: 2, model: null, lane: null },
    op: { key: opKey(), door: 'relay', callSha256: 'c'.repeat(64), sessionId: 'overlord-a' }, checks: [], journalHighest: null,
  };
  const allow = allowFor(mayAct, { act: base.kind, effect: base.effect, programme: null, cell: 'allow',
    naturalKey: actNaturalKey(base.kind, base.target)?.key ?? 'no-key', generation: base.fence.generationId,
    answer: actRow(kind)?.answer === true ? { kind: 'answer', evidence: 'enough', askOrAct: 'act', blindCheck: 'clear-yes' } : undefined });
  const r = tx(rig.db, () => writeActInTx(rig.db, journalDouble(), { ...base, allow }, AT));
  if (!r.ok) throw new Error(`act write refused: ${r.error} ${r.detail}`);
  return r.act.id;
}

/** One move that carries an act, as the Overlord's and the server's moves do; answers the revision after it. */
export function moveWithAct(rig: Rig, id: number, move: RequestMove, actor: RequestMoveInput['actor'], actId: number,
  over: Partial<RequestMoveInput> = {}): number {
  const actorId = { overlord: 'overlord-a', owner: 'lane-a', server: 'server', operator: OPERATOR_ID }[actor];
  return tx(rig.db, () => {
    const p = planRequestMoveInTx(rig.db, { id, move, actor, actorId, at: NOW - 4_000, expectRevision: null, reason: null,
      promiseAt: null, set: {}, ...over });
    if (!p.ok) throw new Error(`${move} refused: ${p.why}`);
    return applyRequestMoveInTx(rig.db, p.plan, actId).row.revision;
  });
}

/** The act's stored outcome, or null: the one read the suites make of an act row. */
export function outcomeOf(rig: Rig, actId: number): string | null {
  const r = actById(rig.db, actId);
  if (r.kind === 'unmeasured') throw new Error(r.why);
  if (r.value === 'absent') throw new Error(`act ${actId} is absent`);
  return r.value.outcome;
}

/** The mail rows naming a request, oldest first. */
export function mailOf(rig: Rig, requestId: number): { fromId: string; toId: string; kind: string; subject: string; body: string; requestId: number }[] {
  return rig.db.prepare('SELECT fromId, toId, kind, subject, body, requestId FROM mail WHERE requestId = ? ORDER BY id').all(requestId) as
    { fromId: string; toId: string; kind: string; subject: string; body: string; requestId: number }[];
}
