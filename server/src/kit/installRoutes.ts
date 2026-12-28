// L4 delivery, context C12 (Kit): the package install doors (Kit W25, plan Decisions 6, 8, 10, 12).
//
//   POST /api/kit/installs                     body { source }: starts one install (the test box fetches and checks it, off the request); answers { id }
//   GET  /api/kit/installs                     the newest 20 installs, one install past its day read `expired`
//   POST /api/kit/installs/:id/confirm         body { revision, trustSource }: releases, delivers and records a checked install (the STEP-UP when it widens)
//   POST /api/kit/installs/:id/decline         body { revision }: declines it and drops its tar
//
// THE GATES. Every door asks the account gate (`accounts/gate.ts`) first, with `cap: null`, so each refuses `auth-off` while
// sign-in is dark and `unauthenticated` without a session. Confirm asks it a second time with the step-up only when
// `installActOf` says so, once the install has been read: three arms (plan Decision 6, D-9972), the body trusts the source, a layer
// already names one of the install's packages, or a programme's flow already draws on one (the flow arm, which fails closed on a
// flow it cannot read). None consults the box token and none is EXEMPT: a session never installs a package.
//
// DECIDE IN L1, ACT HERE. `installActOf` decides, the writers in `kitStore.ts` keep their guards, and `installLane.ts` runs the box
// and the delivery. A refusal sends nothing to the box: no release, no pull and no drop leave on one. The boot settle runs where
// the doors register, once per server start, before the first request (plan Decision 12).
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { readKitInstallSource, type KitInstallView } from '../../../shared/kitInstall.js';
import type { AccountGate } from '../accounts/gate.js';
import { KIT_INSTALL_CAP, capSupported } from '../ccdargv.js';
import type { FleetState } from '../fleetstate.js';
import { refuseRoute } from '../refuse.js';
import { pinnedFlowLayersOf, type FlowLayerReads } from './flowLayerRead.js';
import { flowNamedOf, installActOf, installStartRefusalOf, type InstallAct } from './installDecide.js';
import type { InstallLane } from './installLane.js';
import { installViewOf, installsView, kitStoreView, settleInterruptedInstalls } from './kitStore.js';

export interface KitInstallRouteDeps {
  readonly gate: AccountGate;
  readonly db: () => DatabaseSync | undefined;
  /** The one install lane, or undefined when this server has none (`store-unavailable`). */
  readonly lane: () => InstallLane | undefined;
  readonly fleetState: () => Pick<FleetState, 'ccdVerbs'> | undefined;
  readonly now: () => number;
  /** The Flows store's readers, as `kit/routes.ts` takes them: a Confirm takes the step-up when a programme's flow already draws on one
   *  of the install's packages (an update moves its version for every such programme). Absent: no flow arm, as in that file. */
  readonly flowReads?: () => FlowLayerReads | undefined;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ID_RE = /^[0-9a-f]{32}$/;

export function registerKitInstallRoutes(app: FastifyInstance, deps: KitInstallRouteDeps): void {
  // The boot settle (Decision 12): an install a restart found mid-way ends before any door answers.
  const boot = deps.db();
  if (boot !== undefined) {
    try {
      const n = settleInterruptedInstalls(boot, deps.now());
      if (n > 0) console.warn(`ccrc-server: kit install: ${n} interrupted install(s) ended at start`);
    } catch (e) { console.warn(`ccrc-server: kit install: the boot settle failed: ${e instanceof Error ? e.message : String(e)}`); }
  }

  const storeOf = (reply: FastifyReply): { db: DatabaseSync; lane: InstallLane } | null => {
    const db = deps.db();
    const lane = deps.lane();
    if (db === undefined || lane === undefined) { refuseRoute(reply, 'store-unavailable', { detail: 'the coordination store is not wired on this server' }); return null; }
    return { db, lane };
  };

  /** The install's package names that a programme's flow draws on, read through the reader `GET /api/kit` uses for the flow layer. A
   *  flow read that fails names them ALL: an unread flow is never "names nothing" (the step-up then asks). No reader wired: none. */
  const flowNamedFact = (db: DatabaseSync, view: KitInstallView): readonly string[] => {
    const reads = deps.flowReads?.();
    if (reads === undefined || view.check === null) return [];
    const names = view.check.packages.map((p) => p.name);
    const store = kitStoreView(db);
    if (store.kind === 'unreadable') return names;
    const layers = pinnedFlowLayersOf(reads, store.value);
    return 'unreadable' in layers ? names : flowNamedOf(layers, names);
  };

  /** The install the path names, or the refusal that has already answered. */
  const installOf = (reply: FastifyReply, db: DatabaseSync, params: unknown): KitInstallView | null => {
    const id = isRecord(params) ? params['id'] : undefined;
    if (typeof id !== 'string' || !ID_RE.test(id)) { refuseRoute(reply, 'unknown-install'); return null; }
    const read = installViewOf(db, id, deps.now());
    if (read.kind === 'unreadable') { refuseRoute(reply, 'store-unreadable', { detail: read.detail }); return null; }
    if (read.value === null) { refuseRoute(reply, 'unknown-install'); return null; }
    return read.value;
  };

  app.post('/api/kit/installs', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    const source = readKitInstallSource(isRecord(req.body) ? req.body['source'] : undefined);
    if (source === null) return refuseRoute(reply, 'bad-source', { detail: 'the body is { source } in the install source grammar' });
    const got = storeOf(reply);
    if (got === null) return reply;
    // The store is seeded first (D-9971): an install is the first writer of `kit_packages`, and the seed refuses once any row
    // stands. `installStartRefusalOf` (L1) decides, through `seededOf`, the one reading of "seeded"; `recordInstall` asks it again.
    const startRefusal = installStartRefusalOf(kitStoreView(got.db));
    if (startRefusal !== null) return refuseRoute(reply, startRefusal.refusal, { detail: startRefusal.detail });
    const started = got.lane.start(String(gate.actor), source);
    if (started === 'busy') return refuseRoute(reply, 'busy', { detail: 'another install is being fetched or placed' });
    if (started === 'no-store') return refuseRoute(reply, 'store-unavailable');
    return { ok: true, id: started.id };
  });

  app.get('/api/kit/installs', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    const db = deps.db();
    if (db === undefined) return refuseRoute(reply, 'store-unavailable', { detail: 'the coordination store is not wired on this server' });
    const read = installsView(db, deps.now());
    if (read.kind === 'unreadable') return refuseRoute(reply, 'store-unreadable', { detail: read.detail });
    return { ok: true, installs: read.value };
  });

  /** Confirm and Decline share their reading of the body's revision, the install and the decider's verdict. */
  const act = (which: InstallAct) => async (req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | Record<string, unknown>> => {
    const first = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!first.pass) return reply;
    const body = isRecord(req.body) ? req.body : {};
    const revision = body['revision'];
    const trust = body['trustSource'];
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0
      || (which === 'confirm' ? trust !== undefined && typeof trust !== 'boolean' : trust !== undefined)) {
      return refuseRoute(reply, 'bad-request', { detail: which === 'confirm' ? 'the body is { revision, trustSource }' : 'the body is { revision }' });
    }
    const got = storeOf(reply);
    if (got === null) return reply;
    const view = installOf(reply, got.db, req.params);
    if (view === null) return reply;
    const verdict = installActOf(view, which, { revision, trustSource: trust === true }, deps.now(),
      { capKitInstall: capSupported(deps.fleetState(), KIT_INSTALL_CAP), sourceTrusted: view.sourceTrusted, layered: view.layered,
        flowNamed: which === 'confirm' ? flowNamedFact(got.db, view) : [] });
    if (!verdict.ok) return refuseRoute(reply, verdict.refusal);
    const gate = verdict.stepUp ? deps.gate(req, reply, { cap: null, stepUp: true }) : first;
    if (!gate.pass) return reply;
    const moved = which === 'confirm' ? got.lane.confirm(view, verdict.trust, String(gate.actor)) : got.lane.decline(view);
    if (!moved.ok) {
      return refuseRoute(reply, moved.reason === 'stale' ? 'stale-revision' : moved.reason === 'absent' ? 'unknown-install' : 'busy');
    }
    return { ok: true, id: view.id, state: which === 'confirm' ? 'placing' : 'declined' };
  };

  app.post('/api/kit/installs/:id/confirm', act('confirm'));
  app.post('/api/kit/installs/:id/decline', act('decline'));
}
