// The Overlord's four request doors (Overlord W2, request record PR B, second part; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md` §6, §8, Tasks B3 and B4; task note
// `docs/superpowers/programs/overlord/w2-request-record-b2.md`). Ring L4, context C5: four box-token machine lanes behind the
// Overlord gate, `POST /api/overlord/requests`, `.../requests/:id/drop`, `.../requests/:id/close` and `.../requests/:id/escalate`.
// The file is its own because each box-token Overlord door's routes file is a census lane source of its own (C15), and the
// operator doors' file (`overlordRoutes.ts`) holds no lane (task note §2, `request-doors-file-of-their-own`).
//
// THE FORM (`overlord-gate-census.test.ts`): the registration's `onRequest` checks the box token and nothing else; the handler
// parses `byId` and `byUuid`, asks the ONE gate with its own row's key and returns on `refused` or `replay`, and only then reads
// the body or a store. Each row carries `overlord-route-v1`, which no server advertises yet, so the gate refuses every call
// `capability-missing` at step 2 until that word ships: at merge nothing a running session sees changes. The word must not ship
// before act journal B's adoption (the act writer's first production caller is here; task note §5).
//
// THE ORDER (Figure 3, Figure 4; RQ18, F1): every refusal comes before the act journal's first append. The open door reads
// what is slow before its transaction (the private store's citing read, the shortlist, the goals and the decision model), then in
// ONE transaction plans the insert, asks `mayActW2`, applies the insert (the request, its citations, its `open` move with no act)
// and writes the act through `writeActInTx`, which decides everything it can refuse before it appends. A move door plans its
// move, asks `mayActW2`, writes the act, then applies the move with the act's id. A refusal inside the transaction throws a
// `Stop`, which rolls the transaction back; nothing was appended. After the commit the open door spends (a root) or settles (a
// child) each cited message in the private store; a failure there is logged and the request stands.
//
// The handler decides nothing (`overlordRequestDoors.ts`, `overlordRequests.ts`, `citationVerdict`, `mayActW2`, the store's plans
// are the deciders). No operator word reaches `coord.db` unmasked: the summary and a drop's reason pass the masker first.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import { OP_KEY_HEADER, OP_KEY_SHAPE } from '../../../shared/continuity-door.js';
import { decisionMarkOf, type DecisionCheck } from '../../../shared/decisionModel.js';
import type { IsolationRead } from '../../../shared/isolation.js';
import type { ReadTurnState } from '../../../shared/operatorMessages.js';
import type { OperatorModelStore } from '../operatorModel/store.js';
import { moveOperatorMessage } from '../operatorModel/messageLine.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from './token.js';
import type { overlordGateRun, OverlordGateDeps } from './overlordGateRun.js';
import { TOKEN_DETAIL, callerOf, overlordRow } from './overlordInboxRoutes.js';
import { rungStep } from './overlordLadder.js';
import { opCallSha256 } from './overlordOpKey.js';
import { actNaturalKey } from './overlordActs.js';
import { actKindsOnRequest, writeActInTx, type ActJournalPort, type ActWrite } from './overlordActsStore.js';
import { mayActW2 } from './overlordMayActW2.js';
import {
  applyRequestInsertInTx, applyRequestMoveInTx, childrenOf, movesOf, planRequestInsertInTx, planRequestMoveInTx, requestById,
  requestCitationsOf, type RequestRow,
} from './overlordRequestStore.js';
import { answeredSinceNeedsYou, citationVerdict, type CitationFact } from './overlordRequests.js';
import {
  OPEN_REQUEST_ROWS, REQUEST_DOOR_MOVES, actWriteRefusal, candidateGoalsOf, citationFactOf, citationMovesOf, closeDoorHeldBy,
  closeDoorVerdict, consultedMaskRefusal, doorCellOf, insertPlanRefusal, isolationText, mayActRefusal, movePlanRefusal, moveReasonOf,
  openOrigin, parseMoveRequestBody,
  parseOpenRequestBody, pickAsk, requestActGathered, requestActLinks, requestActTexts, requestIdParam,
  type DoorRefusal, type MoveRequestBody, type RequestDoorKind, type RequestMoveDoor,
} from './overlordRequestDoors.js';
import { goalsText } from './overlaps.js';
import { readShortlist, type ShortlistCoord, type ShortlistReadDeps } from './requestShortlistRead.js';
import { gatherDecisions, type DecisionAskDeps } from './decisionModelAsk.js';
import type { CoordStore } from './store.js';
import { tx } from './tx.js';

export interface OverlordRequestRoutesDeps {
  /** The box token, read at request time as every lane reads it; null is a server never given one (refuses every call). */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** The Overlord gate's runner (`overlordGateRun`, built once in `server.ts`). */
  readonly gate: ReturnType<typeof overlordGateRun>;
  /** The coordination store: its handle for the transaction, the goals read and the shortlist's reads; undefined refuses. */
  readonly coord: (Pick<CoordStore, 'db' | 'goalsFor'> & ShortlistCoord) | undefined;
  /** The act journal's port (`deps.actJournal`); undefined refuses every door `unavailable`. */
  readonly journal: ActJournalPort | undefined;
  /** The private store's citing read and its message writer; undefined on a server that never opened it. */
  readonly citations: Pick<OperatorModelStore, 'citedMessageFacts' | 'moveMessage'> | undefined;
  /** The shortlist's agent links, history port and time ports (`readShortlist`'s, less the store). */
  readonly shortlist: Omit<ShortlistReadDeps, 'coord'>;
  /** Decision model A's ask (`deps.decisions.ask`); absent, the open door asks nothing and records no check. */
  readonly ask: DecisionAskDeps | undefined;
  /** The ladder's composed read, the gate's own port: the door re-reads step 10's cell for its act. */
  readonly ladder: OverlordGateDeps['ladder'];
  /** The isolation read (`IsolationReader.read`). */
  readonly isolation: () => IsolationRead;
  /** The caller's turn state, as the read runner reads it, for the private store's ledger line. */
  readonly turn: (sessionId: string, uuid: string) => Promise<ReadTurnState>;
  readonly masker: { maskText(text: string): string };
  readonly now: () => number;
}

/** The gate's pass, as a door holds it after its own gate call. */
type GatePass = Extract<Awaited<ReturnType<ReturnType<typeof overlordGateRun>>>, { kind: 'pass' }>;

/** What every door holds once its prelude passed: the operation key and the call's hash, step 10's cell, and the two stores. */
interface Prelude {
  readonly opKey: string; readonly callSha256: string; readonly cell: ActWrite['cell'];
  readonly coord: NonNullable<OverlordRequestRoutesDeps['coord']>; readonly journal: ActJournalPort;
}

/** A refusal decided inside the transaction: thrown so the transaction rolls back, and answered by the handler. */
class Stop extends Error {
  constructor(readonly refusal: DoorRefusal & { readonly extra?: Readonly<Record<string, unknown>> }) { super(refusal.word); }
}
const stop = (r: DoorRefusal, extra?: Readonly<Record<string, unknown>>): never => { throw new Stop({ ...r, extra }); };
const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** What a door answers about a request: its id, state and revision, never its summary (the Overlord wrote it). */
const requestView = (r: RequestRow): { id: number; state: string; revision: number } => ({ id: r.id, state: r.state, revision: r.revision });

export function registerOverlordRequestRoutes(app: FastifyInstance, deps: OverlordRequestRoutesDeps): void {
  const RATE = { rateLimit: { max: 600, timeWindow: '1 minute' } };
  const answerRefusal = (reply: FastifyReply, r: DoorRefusal & { readonly extra?: Readonly<Record<string, unknown>> }, door: RequestDoorKind): FastifyReply => {
    if (r.word === 'internal') console.warn(`ccrc-server: overlord request door ${door}: refused internal: ${r.detail}`);
    return refuseRoute(reply, r.word, { detail: r.detail, ...(r.extra ?? {}) });
  };

  /** Step 10's cell, re-read from the ladder (a TOCTOU re-check of the gate's read): each door reads it with no await between
   *  the read and its transaction, so a rung lowering that lands after the gate, or while the open door waits, is honoured. */
  const cellNow = (door: RequestDoorKind): DoorRefusal | Prelude['cell'] => {
    let ladder: ReturnType<OverlordGateDeps['ladder']>;
    try { ladder = deps.ladder(); } catch (e) { ladder = { kind: 'unmeasured', why: errText(e) }; }
    if (ladder.kind === 'unmeasured') return { word: 'unavailable', detail: 'the ladder could not be read' };
    return doorCellOf(rungStep(ladder.rung.rung, overlordRow(door).ladderClass, door));
  };

  /** The shared prelude after the gate: the operation key and its call hash, the stores, and step 10's cell re-read. */
  const prelude = (req: FastifyRequest, door: RequestDoorKind): DoorRefusal | Prelude => {
    const rawKey = req.headers[OP_KEY_HEADER];
    if (typeof rawKey !== 'string' || !OP_KEY_SHAPE.test(rawKey)) return { word: 'bad-request', detail: 'the operation key' };
    const callSha256 = opCallSha256(door, req.params, req.body);
    if (callSha256 === null) return { word: 'bad-request', detail: 'the call could not be hashed' };
    if (deps.coord === undefined) return { word: 'unavailable', detail: 'no coordination store' };
    if (deps.journal === undefined) return { word: 'unavailable', detail: 'the act journal is not open' };
    const cell = cellNow(door);
    if (typeof cell !== 'string') return cell;
    return { opKey: rawKey, callSha256, cell, coord: deps.coord, journal: deps.journal };
  };

  /** The act row's fields every door shares, less what each door's own act carries. */
  const actBase = (pass: GatePass, door: RequestDoorKind,
    p: { opKey: string; callSha256: string; cell: ActWrite['cell'] }, isolation: IsolationRead) => {
    const gen = pass.generation!;
    return {
      kind: door, state: 'done' as const, effect: null, programme: null, cell: p.cell, widens: null, authority: 'none',
      actor: pass.caller.actor, identityStrength: pass.caller.actor.strength, isolation: isolationText(isolation),
      fence: { term: gen.term, generationId: gen.id, model: null, lane: null },
      op: { key: p.opKey, door, callSha256: p.callSha256, sessionId: pass.caller.sessionId }, journalHighest: null,
    };
  };

  // ------------------------------------------------------------------------------------------------------------- the open door

  /**
   * `POST /api/overlord/requests { byId, byUuid, cites?, summary, expectedPaths?, parentRequestId?, consulted? }`, with the
   * operation key header. Figure 3's order: the gate; the body; the citing reads, `citationVerdict`; the shortlist; the goals and
   * the decision model; then one transaction; then the private store's spend or settle. The answer is the request's id, state
   * and revision, the act's id, the shortlist, and each decision check's mark.
   */
  app.post('/api/overlord/requests', {
    config: RATE,
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/overlord/requests');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = callerOf(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'open-request', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    if (g.kind !== 'pass' || g.generation === null) return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const parsed = parseOpenRequestBody(req.body);
    if (!parsed.ok) return refuseRoute(reply, parsed.word, { detail: parsed.detail });
    const body = parsed.body;
    const unmasked = consultedMaskRefusal(body.consulted, body.consulted.map((e) => deps.masker.maskText(e)));
    if (unmasked !== null) return refuseRoute(reply, unmasked.word, { detail: unmasked.detail });
    const pre = prelude(req, 'open-request');
    if ('word' in pre) return answerRefusal(reply, pre, 'open-request');
    const store = deps.citations;
    if (body.cites.length > 0 && store === undefined) return refuseRoute(reply, 'unmeasured', { detail: 'the private store is not open' });
    const { coord } = pre;
    const now = deps.now();
    // The parent, read before the transaction for its root citations and its origin; the plan re-checks it inside.
    let parent: RequestRow | 'absent' | null = null;
    let rootCites: ReadonlySet<number> | null = null;
    try {
      if (body.parentRequestId !== null) {
        parent = requestById(coord.db, body.parentRequestId);
        if (parent !== 'absent') rootCites = new Set(requestCitationsOf(coord.db, parent.id).map((x) => x.messageId));
      }
    } catch (e) { return refuseRoute(reply, 'unmeasured', { detail: `the parent could not be read: ${errText(e)}` }); }
    if (parent === 'absent') return refuseRoute(reply, 'bad-transition', { detail: 'parent-not-open' });
    // 1. The citing reads, one ledger line each, then the verdict (Table 6).
    let turnState: ReadTurnState;
    try { turnState = await deps.turn(g.caller.sessionId, g.caller.uuid); } catch { turnState = 'unmeasured'; }
    const facts = new Map<number, CitationFact>();
    for (const id of body.cites) {
      const reader = { at: now, caller: 'overlord' as const, generation: g.generation.n, generationRead: 'measured' as const, turnState };
      let fact: CitationFact;
      try { fact = citationFactOf(store!.citedMessageFacts(id, reader)); } catch (e) { fact = { read: 'unmeasured', why: errText(e) }; }
      facts.set(id, fact);
    }
    const cited = citationVerdict({ root: body.parentRequestId === null, rootCites, now, ids: body.cites, facts });
    if (cited.kind === 'refused') return refuseRoute(reply, cited.word, { detail: cited.detail, ...(cited.id === null ? {} : { id: cited.id }) });
    // 2. The shortlist (B1's reader: its own 5 s wait), then the goals and the decision model, each outside any transaction.
    const shortlist = await readShortlist({ coord, ...deps.shortlist }, body.expectedPaths);
    const summary = deps.masker.maskText(body.summary);
    let checks: readonly DecisionCheck[] = [];
    if (deps.ask !== undefined) {
      try {
        const pickOn = deps.ask.arming('programme.pick').mode !== 'off';
        const candidates = pickOn ? shortlist.candidates.map((x) => {
          let goals;
          try { goals = coord.goalsFor(x.programme); } catch { goals = 'unmeasured' as const; }
          return { slug: x.programme, goals: candidateGoalsOf(goals, goalsText) };
        }) : [];
        const a = pickAsk(summary, candidates);
        checks = await gatherDecisions(deps.ask, {
          rows: OPEN_REQUEST_ROWS, fields: new Map([['programme.pick', a.fields]]), refs: new Map([['programme.pick', a.refs]]),
        });
      } catch (e) {
        console.warn(`ccrc-server: overlord request door open-request: the decision ask failed: ${errText(e)}`);
        checks = [];
      }
    }
    // 3. One transaction: decide, then apply (§6). A refusal throws `Stop` and rolls it back; nothing was appended. Step 10's cell
    // is read again here, after the door's last await and with none before the transaction, and the transaction decides on it
    // (review 5918 F1): a rung lowered while the door waited in the reads above is honoured.
    const cell = cellNow('open-request');
    if (typeof cell !== 'string') return answerRefusal(reply, cell, 'open-request');
    const isolation = deps.isolation();
    let written: { readonly row: RequestRow; readonly actId: number };
    try {
      written = tx(coord.db, () => {
        const plan = planRequestInsertInTx(coord.db, {
          origin: openOrigin(body.cites.length, parent === null ? null : (parent.origin === 'operator' ? 'operator' : 'overlord')),
          summary, parentRequestId: body.parentRequestId, consulted: body.consulted, expectedPaths: body.expectedPaths,
          cites: cited.cites, journalHighest: null, actor: 'overlord', actorId: g.caller.sessionId, at: now,
        });
        if (!plan.ok) return stop(insertPlanRefusal(plan.why, plan.detail));
        const links = requestActLinks('open-request', plan.plan.id, 0);
        const natural = actNaturalKey('open-request', links.target);
        if (natural === null) return stop({ word: 'internal', detail: 'the act has no natural key' });
        const answer = mayActW2('open-request', null, { programme: null, startedBy: null },
          requestActGathered({ strength: g.caller.actor.strength, isolation, cell, naturalKey: natural.key, generation: g.generation!.id }), now);
        if (answer.kind !== 'allowed') return stop(mayActRefusal(answer));
        const applied = applyRequestInsertInTx(coord.db, plan.plan);
        const texts = requestActTexts({ kind: 'open', summary });
        const act = writeActInTx(coord.db, pre.journal, {
          ...actBase(g, 'open-request', { ...pre, cell }, isolation), ...links, ...texts, allow: answer.allow, checks,
        }, now);
        if (!act.ok) return stop(actWriteRefusal(act.error));
        return { row: applied.row, actId: act.act.id };
      });
    } catch (e) {
      if (e instanceof Stop) return answerRefusal(reply, e.refusal, 'open-request');
      console.warn(`ccrc-server: overlord request door open-request: the transaction failed: ${errText(e)}`);
      return refuseRoute(reply, 'internal', { detail: 'the transaction failed' });
    }
    // 4. After the commit: spend each root citation, settle each child's not yet settled (§6; `citationMovesOf` decides from the
    // facts read before the commit and the real move table), each through the one combinator, which writes the message's
    // sequence line when its state word changed (§10.4). A failure is logged; the request stands.
    const lineDeps = { coordDb: coord.db, warn: (line: string) => { console.warn(line); }, store: store! };
    for (const x of citationMovesOf(cited.cites, facts)) {
      try {
        const moved = moveOperatorMessage(lineDeps, x.messageId, x.event, 'citing-door', now);
        if (!moved.ok) console.warn(`ccrc-server: overlord request door open-request: message ${x.messageId} was not moved: ${moved.error}`);
      } catch (e) {
        console.warn(`ccrc-server: overlord request door open-request: message ${x.messageId} was not moved: ${errText(e)}`);
      }
    }
    return reply.code(200).send({
      ok: true, request: requestView(written.row), act: { id: written.actId }, shortlist, marks: checks.map(decisionMarkOf),
    });
  });

  // ------------------------------------------------------------------------------------------------------------- the move doors

  /** A move door's work after its gate passed: the three doors' handlers each make their own gate call (the gate census reads
   *  that call in the handler, `overlord-gate-census.test.ts`), then hand the pass here. */
  const moveAfterGate = (req: FastifyRequest, reply: FastifyReply, door: RequestMoveDoor, g: GatePass): FastifyReply => {
    if (g.generation === null) return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const id = requestIdParam((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'not-found', { detail: 'request' });
    const parsed = parseMoveRequestBody(door, req.body);
    if (!parsed.ok) return refuseRoute(reply, parsed.word, { detail: parsed.detail });
    const body: MoveRequestBody = parsed.body;
    const pre = prelude(req, door);
    if ('word' in pre) return answerRefusal(reply, pre, door);
    const { coord } = pre;
    const now = deps.now();
    const isolation = deps.isolation();
    const reason = body.door === 'drop-request' ? deps.masker.maskText(body.reason) : null;
    let out: { readonly row: RequestRow; readonly move: string; readonly actId: number };
    try {
      out = tx(coord.db, () => {
        const row = requestById(coord.db, id);
        if (row === 'absent') return stop({ word: 'not-found', detail: 'request' });
        const held = (r: RequestRow) => ({ row: { id: r.id, state: r.state, revision: r.revision, takenFrom: r.takenFrom } });
        if (door === 'close-request') {
          const h = closeDoorHeldBy(row, answeredSinceNeedsYou(movesOf(coord.db, id)));
          if (h !== null) return stop(h, { ...held(row), lastMove: movesOf(coord.db, id).at(-1) ?? null });
        }
        const common = {
          id, at: now, expectRevision: body.revision, promiseAt: null,
          reason: moveReasonOf(body),
          set: reason === null ? {} : { closeNote: reason },
        } as const;
        // The close door's `close-unowned` is the server's move (slug close-unowned-is-its-own-move); drop and escalate are the
        // Overlord's. Each call passes its actor as a literal (`request-move-callers.test.ts`).
        const plan = door === 'close-request'
          ? planRequestMoveInTx(coord.db, { ...common, move: 'close-unowned', actor: 'server', actorId: 'server' })
          : planRequestMoveInTx(coord.db, { ...common, move: REQUEST_DOOR_MOVES[door].move, actor: 'overlord', actorId: g.caller.sessionId });
        if (!plan.ok) {
          const r = movePlanRefusal(plan.why);
          return stop(r, r.word === 'operator-has-it' && plan.row !== null ? { ...held(plan.row), lastMove: plan.lastMove } : undefined);
        }
        if (door === 'close-request') {
          const kinds = actKindsOnRequest(coord.db, id);
          if (kinds.kind === 'unmeasured') return stop({ word: 'unmeasured', detail: 'the acts on the request could not be read' });
          const v = closeDoorVerdict({ state: plan.plan.from, actKindsOnIt: kinds.value, childStates: childrenOf(coord.db, id).map((x) => x.state) });
          if (v !== null) return stop(v);
        }
        const links = requestActLinks(door, id, body.revision);
        const natural = actNaturalKey(door, links.target);
        if (natural === null) return stop({ word: 'internal', detail: 'the act has no natural key' });
        const answer = mayActW2(door, null, { programme: null, startedBy: null },
          requestActGathered({ strength: g.caller.actor.strength, isolation, cell: pre.cell, naturalKey: natural.key, generation: g.generation!.id }), now);
        if (answer.kind !== 'allowed') return stop(mayActRefusal(answer));
        const texts = requestActTexts(reason === null ? body : { ...body, reason } as MoveRequestBody);
        const act = writeActInTx(coord.db, pre.journal, {
          ...actBase(g, door, pre, isolation), ...links, ...texts, allow: answer.allow, checks: [],
        }, now);
        if (!act.ok) return stop(actWriteRefusal(act.error));
        const applied = applyRequestMoveInTx(coord.db, plan.plan, act.act.id);
        return { row: applied.row, move: applied.move.move, actId: act.act.id };
      });
    } catch (e) {
      if (e instanceof Stop) return answerRefusal(reply, e.refusal, door);
      console.warn(`ccrc-server: overlord request door ${door}: the transaction failed: ${errText(e)}`);
      return refuseRoute(reply, 'internal', { detail: 'the transaction failed' });
    }
    return reply.code(200).send({ ok: true, request: requestView(out.row), move: out.move, act: { id: out.actId } });
  };

  /** `POST /api/overlord/requests/:id/drop { byId, byUuid, revision, reason }`: `drop`, the reason masked onto the close note. */
  app.post('/api/overlord/requests/:id/drop', {
    config: RATE,
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/overlord/requests/:id/drop');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = callerOf(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'drop-request', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    return moveAfterGate(req, reply, 'drop-request', g);
  });

  /** `POST /api/overlord/requests/:id/close { byId, byUuid, revision }`: `close-unowned` by the server, behind the close guards. */
  app.post('/api/overlord/requests/:id/close', {
    config: RATE,
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/overlord/requests/:id/close');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = callerOf(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'close-request', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    return moveAfterGate(req, reply, 'close-request', g);
  });

  /** `POST /api/overlord/requests/:id/escalate { byId, byUuid, revision, reason }`: `escalate` to `needs-you`; no mail. */
  app.post('/api/overlord/requests/:id/escalate', {
    config: RATE,
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/overlord/requests/:id/escalate');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = callerOf(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'escalate-request', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    return moveAfterGate(req, reply, 'escalate-request', g);
  });
}
