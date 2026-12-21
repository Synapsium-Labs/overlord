// `GET /api/settings`, the settings document (settings plan 2026-12-13, wave S1, Task 4; spec 2026-12-08 §2.1). L4, context K:
// it asks the credential, gathers the readings (`readings.ts`, L3), composes the document (`compose.ts`, L1) and answers it.
// It decides nothing. The box arm comes from a fresh `show` per box (`update/boxSettingsFresh.ts`, settings S6), never the
// five-minute file, so the export carries the same box values and revision that Check and Apply use.
//
// EXEMPT-BUT-AUTHENTICATED, the dual-credential shape of `GET /api/landing`: the console reads it with a session and the
// settings CLI will read it cookieless through `ccrc-api` with the box token once S6 adds its row. With sign-in armed, a caller holding neither
// is refused 401 before any read; while sign-in is dark it answers, as every dual-credential read does.
//
// THE HELD SNAPSHOTS: each answered document is held by its revision in a bounded map on the instance (16 entries, the
// oldest dropped first), never module scope, so two servers in one process share nothing. S2's plan reads `held(revision)`
// to tell a stale paste which keys moved; a revision no longer held, or one from before a restart, answers `undefined`, and
// S2 says the list is unknown (D-9659).
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { SettingsDocument } from '../../../shared/settingsDoc.js';
import type { GateDecision } from '../auth/gate.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import { refuseRoute } from '../refuse.js';
import { composeDocument, type SettingsReadings } from './compose.js';
import type { BoxSettingsSource } from './readings.js';

/** How many documents are held by revision. */
export const SETTINGS_HELD_MAX = 16;

/** The documents Export answered, by revision, oldest first. */
export class SettingsSnapshots {
  private readonly docs = new Map<string, SettingsDocument>();
  hold(doc: SettingsDocument): void {
    this.docs.delete(doc.revision);
    this.docs.set(doc.revision, doc);
    while (this.docs.size > SETTINGS_HELD_MAX) this.docs.delete(this.docs.keys().next().value as string);
  }
  held(revision: string): SettingsDocument | undefined {
    return this.docs.get(revision);
  }
}

export interface SettingsRouteDeps {
  /** `cfg.authEnabled`. */
  readonly authEnabled: boolean;
  readonly sessionAuth: (req: FastifyRequest) => GateDecision;
  /** The box token as the server holds it, or null when it was never given one. */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** One fresh read of every box's settings (`update/boxSettingsFresh.ts`), as the port the readings take. Never rejects. */
  readonly freshBox: () => Promise<BoxSettingsSource>;
  /** Every reading Export composes (`readings.ts#gatherReadings`, bound in `server.ts`), over the box source a fresh read filled.
   *  Never rejects. */
  readonly read: (box: BoxSettingsSource) => Promise<SettingsReadings>;
  readonly snapshots: SettingsSnapshots;
}

export function registerSettingsRoutes(app: FastifyInstance, deps: SettingsRouteDeps): void {
  app.get('/api/settings', async (req, reply) => {
    if (deps.authEnabled) {
      const session = deps.sessionAuth(req);
      if (session.reason !== 'session'
        && checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/settings') !== 'ok') {
        return refuseRoute(reply, 'unauthenticated', { verdict: session.verdict, detail: 'GET /api/settings takes a session cookie OR ' +
          `the box token (${MAIL_TOKEN_HEADER})` });
      }
    }
    const document = composeDocument(await deps.read(await deps.freshBox()));
    deps.snapshots.hold(document);
    return reply.code(200).header('cache-control', 'no-store').send({ ok: true, document });
  });
}
