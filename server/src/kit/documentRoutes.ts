// The kit as one JSON document: `GET /api/kit/document` reads it, `POST /api/kit/document/plan` previews an edited one and
// `PUT /api/kit/document` applies it (Kit W26; spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md §2 to §5 and §7). L4,
// context C12: they ask who calls, read the store (`kitStore.ts`, L3), have the document composed and planned (`kitDocument.ts`, L1)
// and answer. They decide nothing.
//
// THE READ AND THE PREVIEW ARE EXEMPT-BUT-AUTHENTICATED, the dual-credential shape of `GET /api/settings`: the Kit page asks with a
// session, the terminal cookieless through `ccrc-api` with the box token. With sign-in armed, a caller holding neither is refused 401
// before a body or the store is read; while sign-in is dark both answer, since neither changes anything.
//
// THE APPLY IS THE OPERATOR'S: the account gate before the body is read, so it refuses `auth-off` dark, and no box token and no EXEMPT
// row. It asks the gate once more for the whole document just before it writes, with the step-up when the plan widens.
//
// THE REFUSALS ANSWER IN ONE ORDER (the spec's Table 2a): who calls, the document's shape, the store, a store that moved, the lines, a
// preview that moved, the step-up. Each writes nothing. The fleet box's package store is read at most once a request, outside any hold,
// and only when the plan asks for it; the kit store is read again after that wait, so the plan stands on one reading.
//
// A STORE THAT CANNOT BE READ WHOLE IS REFUSED, never answered as a smaller document: `store-unreadable` when a stored row no longer
// parses, `store-unavailable` when this server has no store. Every answer is masked by the one answer hook (`server.ts`), after the
// digest was taken. NO LOG LINE HERE CARRIES ANY PART OF A DOCUMENT: a failed write is logged by its error alone.
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { packageStoreOf } from '../../../shared/kit.js';
import { KIT_DOCUMENT_MAX_BYTES, readKitDocument, type KitDocument } from '../../../shared/kitDocument.js';
import type { LaneArmLane } from '../../../shared/lane-arm.js';
import type { AccountGate } from '../accounts/gate.js';
import type { GateDecision } from '../auth/gate.js';
import type { LaneArmRead } from '../coord/laneArm.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import { refuseRoute } from '../refuse.js';
import { kitCensusFor, kitRowStatesOf, type KitArmReadDeps } from './kitArmRead.js';
import { composeKitDocument, planKitDocument, refusedLinesOf, type KitDocumentPlanned, type KitDocumentStoreRead } from './kitDocument.js';
import { applyKitDocument, kitStoreView, type KitDocumentWrite } from './kitStore.js';

/** The longest body a door here reads: a text at the document's limit whose every byte `JSON.stringify` writes as a six-byte escape,
 *  and room for what wraps it, so a text a little over the limit gets the reader's `too-large`. Anything longer is Fastify's 413. */
export const KIT_DOCUMENT_BODY_MAX = KIT_DOCUMENT_MAX_BYTES * 6 + 4096;

export interface KitDocumentRouteDeps extends Pick<KitArmReadDeps, 'runCcd' | 'fleetState'> {
  /** `cfg.authEnabled`. */
  readonly authEnabled: boolean;
  readonly sessionAuth: (req: FastifyRequest) => GateDecision;
  /** The box token as the server holds it, or null when it was never given one. */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** coord.db, which holds the kit store, or undefined on a server without one. */
  readonly db: () => DatabaseSync | undefined;
  readonly gate: AccountGate;
  /** Which Kit launch rows are Live, as the layer door asks (`routes.ts`). */
  readonly laneArm: (lane: LaneArmLane) => LaneArmRead;
  /** The answer hook's masker: what the read showed in a stored value's place. */
  readonly masker: { maskDeep<T>(value: T): T };
  readonly now: () => number;
}

/** A body that is exactly these keys, each a string; null for any other. */
function textsOf<K extends string>(body: unknown, keys: readonly K[]): Record<K, string> | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const o = body as Record<string, unknown>;
  return Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k) && typeof o[k] === 'string') ? o as Record<K, string> : null;
}

export function registerKitDocumentRoutes(app: FastifyInstance, deps: KitDocumentRouteDeps): void {
  /** The store and its document, or null once the reply was refused. */
  const storeOf = (reply: FastifyReply) => {
    const db = deps.db();
    if (db === undefined) { refuseRoute(reply, 'store-unavailable', { detail: 'the coordination store is not wired on this server' }); return null; }
    const read = kitStoreView(db);
    if (read.kind === 'unreadable') { refuseRoute(reply, 'store-unreadable', { detail: read.detail }); return null; }
    return { db, view: read.value, stored: composeKitDocument(read.value) };
  };

  /** Steps 2 to 5 of the order, shared by the preview and the apply, or null once the reply was refused. */
  const planOf = async (reply: FastifyReply, text: string): Promise<{ db: DatabaseSync; document: KitDocument; planned: KitDocumentPlanned } | null> => {
    const given = readKitDocument(text);
    if (!given.ok) {
      refuseRoute(reply, 'bad-document', { problems: given.problems, ...(given.more === undefined ? {} : { more: given.more }) });
      return null;
    }
    const { document } = given;
    const planNow = (store: KitDocumentStoreRead | null) => {
      const got = storeOf(reply);
      if (got === null) return null;
      const { db, view, stored } = got;
      if (document.storeDigest !== stored.storeDigest) { refuseRoute(reply, 'store-moved', { storeDigest: stored.storeDigest }); return null; }
      // Masked as the read's whole answer is, one frame, so each value is masked here as it was there.
      const shown = deps.masker.maskDeep({ ok: true, document: stored }).document;
      return { db, document, planned: planKitDocument({ document, view, stored, shown, rows: kitRowStatesOf(deps.laneArm), store }) };
    };
    const first = planNow(null);
    if (first === null || !first.planned.asksStore) return first;
    const census = await kitCensusFor(deps);
    return planNow(census.kind === 'unread' ? census : { kind: 'read', hold: packageStoreOf(census.line) });
  };

  app.get('/api/kit/document', async (req, reply) => {
    if (deps.authEnabled) {
      const session = deps.sessionAuth(req);
      if (session.reason !== 'session'
        && checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/kit/document') !== 'ok') {
        return refuseRoute(reply, 'unauthenticated', { verdict: session.verdict, detail: 'GET /api/kit/document takes a session cookie OR ' +
          `the box token (${MAIL_TOKEN_HEADER})` });
      }
    }
    const got = storeOf(reply);
    if (got === null) return reply;
    return reply.code(200).header('cache-control', 'no-store').send({ ok: true, document: got.stored });
  });

  app.post('/api/kit/document/plan', {
    bodyLimit: KIT_DOCUMENT_BODY_MAX,
    // Here and not in the handler, which a body that does not parse never reaches: who calls is answered first.
    onRequest: async (req, reply) => {
      if (!deps.authEnabled) return;
      const session = deps.sessionAuth(req);
      if (session.reason !== 'session'
        && checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/kit/document/plan') !== 'ok') {
        return refuseRoute(reply, 'unauthenticated', { verdict: session.verdict, detail: 'POST /api/kit/document/plan takes a session cookie OR ' +
          `the box token (${MAIL_TOKEN_HEADER})` });
      }
    },
  }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const body = textsOf(req.body, ['text']);
    if (body === null) return refuseRoute(reply, 'bad-request', { detail: 'the body is { text }, the document as text' });
    const got = await planOf(reply, body.text);
    if (got === null) return reply;
    return reply.code(200).send({ ok: true, plan: got.planned.plan });
  });

  app.put('/api/kit/document', {
    bodyLimit: KIT_DOCUMENT_BODY_MAX,
    // The first ask, with no step-up, before the body is read.
    onRequest: async (req, reply) => { if (!deps.gate(req, reply, { cap: null }).pass) return reply; },
  }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const body = textsOf(req.body, ['text', 'planHash']);
    if (body === null) return refuseRoute(reply, 'bad-request', { detail: 'the body is { text, planHash }, the document as text and the hash of its preview' });
    const got = await planOf(reply, body.text);
    if (got === null) return reply;
    const { plan, writes } = got.planned;
    if (refusedLinesOf(plan).length > 0) return refuseRoute(reply, 'has-refused', { plan });
    if (plan.planHash !== body.planHash) return refuseRoute(reply, 'plan-moved', { plan });
    // The second ask, once for the whole document: with the step-up when a layer gains a name or a source becomes trusted.
    const gate = deps.gate(req, reply, { cap: null, stepUp: plan.stepUp });
    if (!gate.pass) return reply;
    let wrote: KitDocumentWrite;
    try {
      wrote = applyKitDocument(got.db, { ...writes, storeDigest: got.document.storeDigest }, String(gate.actor), deps.now());
    } catch (err) {
      console.warn(`ccrc-server: kit: the document write failed: ${err instanceof Error ? err.message : String(err)}`);
      return refuseRoute(reply, 'write-failed', { detail: 'the document could not be written' });
    }
    if (wrote.kind === 'store-moved') return refuseRoute(reply, 'store-moved', { storeDigest: wrote.storeDigest });
    if (wrote.kind === 'store-unreadable') return refuseRoute(reply, 'store-unreadable', { detail: wrote.detail });
    return reply.code(200).send({ ok: true, plan, storeDigest: wrote.storeDigest });
  });
}
