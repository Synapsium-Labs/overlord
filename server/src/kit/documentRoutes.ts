// `GET /api/kit/document`, the kit read as one JSON document (Kit W26, slice kit-document-read; spec
// docs/superpowers/specs/2026-12-25-kit-json-document-design.md §2 and §7). L4, context C12: it asks the credential, reads the store
// (`kitStore.ts`, L3), composes the document (`kitDocument.ts`, L1) and answers it. It decides nothing and writes nothing.
//
// EXEMPT-BUT-AUTHENTICATED, the dual-credential shape of `GET /api/settings`: the Kit page's Edit as JSON reads it with a session,
// `ccrc kit show` cookieless through `ccrc-api` with the box token. With sign-in armed, a caller holding neither is refused 401
// before any read; while sign-in is dark it answers, as every dual-credential read does.
//
// A STORE THAT CANNOT BE READ WHOLE IS REFUSED, never answered as a smaller document: `store-unreadable` when a stored row no longer
// parses, `store-unavailable` when this server has no store. The string values are masked by the one answer hook (`server.ts`'s
// `MASKED_GET_ROUTES`), after the digest was taken. No log line here carries any part of a document.
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { GateDecision } from '../auth/gate.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import { refuseRoute } from '../refuse.js';
import { composeKitDocument } from './kitDocument.js';
import { kitStoreView } from './kitStore.js';

export interface KitDocumentRouteDeps {
  /** `cfg.authEnabled`. */
  readonly authEnabled: boolean;
  readonly sessionAuth: (req: FastifyRequest) => GateDecision;
  /** The box token as the server holds it, or null when it was never given one. */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** coord.db, which holds the kit store, or undefined on a server without one. */
  readonly db: () => DatabaseSync | undefined;
}

export function registerKitDocumentRoutes(app: FastifyInstance, deps: KitDocumentRouteDeps): void {
  app.get('/api/kit/document', async (req, reply) => {
    if (deps.authEnabled) {
      const session = deps.sessionAuth(req);
      if (session.reason !== 'session'
        && checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/kit/document') !== 'ok') {
        return refuseRoute(reply, 'unauthenticated', { verdict: session.verdict, detail: 'GET /api/kit/document takes a session cookie OR ' +
          `the box token (${MAIL_TOKEN_HEADER})` });
      }
    }
    const db = deps.db();
    if (db === undefined) return refuseRoute(reply, 'store-unavailable', { detail: 'the coordination store is not wired on this server' });
    const read = kitStoreView(db);
    if (read.kind === 'unreadable') return refuseRoute(reply, 'store-unreadable', { detail: read.detail });
    return reply.code(200).header('cache-control', 'no-store').send({ ok: true, document: composeKitDocument(read.value) });
  });
}
