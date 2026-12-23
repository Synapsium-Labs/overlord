// L4 delivery, context C12 (Kit): the kit's six operator doors (Kit W1, Task A8; spec §10, "every write is the signed-in operator's"),
// and one box-token read for `ccrc run` (Kit W3 PR B).
//
//   GET  /api/kit                      the store view (packages, sources, layers), the gateway's record (Kit W4) and the newest 50 events
//   GET  /api/kit/drift                every live session's home against the kit it would get, with the census counts
//   GET  /api/kit/seed                 the seed's preview, which writes nothing, with `roleLayersHeld` (the apply refuses `role-layers-exist` over any); `{ seeded: true }` once seeded
//   POST /api/kit/seed                 the seed, apply: re-reads the census and refuses `census-changed` when a count or the plan digest moved
//   PUT  /api/kit/layers/:scope/:key   one layer's package names (role: a `FleetRole`, refused `seed-first` before the seed; project: the registry's project grammar)
//   PUT  /api/kit/sources/:name        one source's trust
//   GET  /api/kit/route                the kit a hand run starts with (`?role=plain&project=<p>`): `{ route }`, the composed route
//                                      value `kitHandRouteOf` decides. BOX TOKEN, whatever the flag, no cookie accepted: its one
//                                      caller is `ccrc run`, the operator's own shell on the fleet box through `ccrc-api`, which
//                                      holds the token and no session (the coordinator's ruling on Kit W3's open choice 9). It
//                                      writes nothing and answers names and versions only, the same text a minted route carries.
//
// THE GATES. The three reads carry no account gate: the server's session gate covers them while sign-in is armed, and they work
// dark, like the other operator reads. Every write asks the account gate (`accounts/gate.ts`), so each refuses `auth-off` while
// sign-in is dark and `unauthenticated` without a session, and each takes the step-up the spec names: the seed apply always (it
// also needs `kit-homes-v1`, the census verb's cap), a layer write only when it WIDENS (`layerWidens`: it names a package the
// stored row does not), a source only when it sets `trusted` true. A layer write asks the gate twice: once first, with no
// step-up, so the caller is known before any body or store is read, and again with the step-up only when the write widens,
// which no one can know before the stored row is read. No operator door consults the box token; the hand run's read is the one
// door that does, and it asks no account gate (its caller has no session).
//
// THE PACKAGE STORE (Kit W24). A layer write is refused `version-not-concrete` for a package recorded at a version no staged tree
// can match (`layerRefusalOf`), and, with a Live Kit launch row composing the layer, `kit-store` for an ADDED package the fleet box's
// store does not stage (`layerStoreRefusalOf`; `kitArm.ts`). The census behind that is read only when the decider says the write
// needs it (`layerStoreCheckNeededOf`), before any step-up and outside any hold; a check that cannot be made refuses.
//
// DECIDE IN L1, ACT HERE. The handlers read (the store, the census, the live fleet, the launch-profile lane's roles), ask the
// deciders (`seededOf`, `roleLayersHeldOf`, `layerWidens`, `layerRefusalOf`, `layerSeedRefusalOf`, `seedOf`, `driftOf`, `decideKit`) and pass the verdict to the store's
// writers, which are the only writers of a kit table (`kitStore.ts`). A store write that throws answers the table's
// `write-failed`, logged as `ccrc-server: …`; a stored row that no longer parses answers `store-unreadable`, never a smaller store.
//
// THE FLOW LAYER (Kit wave 19). With the flow readers wired (`flowReads`), `GET /api/kit` answers `flowLayers` (one row per pinned flow
// version, or `{ unreadable }`) and each drift row carries `flow`, the layers of the programmes the session's open runs belong to; a
// row's kit includes their met packages, and one whose flow cannot be read reads `unmeasured` (`kit-refused:flow-unreadable`).
//
// A SESSION'S ROLE IS THE LAUNCH-PROFILE LANE'S. The drift read assembles no role facts: it takes the roles the lane's last pass
// decided (`profileRoles`, `FleetWatcher.lastProfileRoles`) and reads a session the pass did not decide as `unmeasured`, so a role
// is never guessed. The answer carries the time of that pass (`rolesAt`), or null when there has been none.
//
// NOTHING IS STORED BY A READ. Each drift or preview read asks ccd once (`readHomeCensus`), and no census is kept. Every answer
// text a ccd or a home could shape (a census `detail`, a name) leaves through the one answer hook, which masks these three GETs
// (`MASKED_GET_ROUTES`) and every write's answer.
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { FleetSession } from '../../../shared/api.js';
import { FLEET_ROLES, isFleetRole, type FleetRole } from '../../../shared/fleetRoles.js';
import {
  KIT_LAYER_SCOPES, packageStoreOf, type CensusHome, type GatewayRecordView, type KitDriftAnswer, type KitLayer, type KitLayerScope, type KitSeedAnswer,
  type KitStoreAnswer, type LaunchCensusEntry,
} from '../../../shared/kit.js';
import { isWsProject } from '../../../shared/slug.js';
import type { AccountGate } from '../accounts/gate.js';
import { KIT_HOMES_CAP } from '../ccdargv.js';
import type { LaneArmLane } from '../../../shared/lane-arm.js';
import type { LaneArmRead } from '../coord/laneArm.js';
import type { RunCcd } from '../coord/ports.js';
import { MAIL_TOKEN_HEADER, TOKEN_DETAIL, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import type { FleetState } from '../fleetstate.js';
import { refuseRoute } from '../refuse.js';
import { measuredWrapperOf, rowStanding, type RowStandingFacts } from '../sessionReading.js';
import { decideKit, layerRefusalOf, layerSeedRefusalOf, layerWidens, roleLayersHeldOf, seededOf, type KitStoreView } from './decideKit.js';
import { driftHomesOf, driftOf, type DriftSession } from './driftOf.js';
import { KIT_HAND_ROLE, kitHandRouteOf } from './handRoute.js';
import { layerStoreCheckNeededOf, layerStoreRefusalOf, layerStoreWordOf, STORE_UNMEASURED_DETAIL } from './kitArm.js';
import { kitCensusFor, kitRowStatesOf } from './kitArmRead.js';
import { pinnedFlowLayersOf, sessionFlowView, type FlowLayerReads } from './flowLayerRead.js';
import { readHomeCensus } from './homeCensus.js';
import { readLaunchCensus } from './launchCensus.js';
import { kitPinViewIn, type KitPinFacts } from './kitRoute.js';
import { applySeed, kitEvents, kitStoreView, setLayer, setSourceTrust, type KitRead } from './kitStore.js';
import { seedExpectationMatches, seedExpectationOf, seedOf, type SeedRefusal } from './seedOf.js';

/** How many of the newest events `GET /api/kit` answers. */
export const KIT_EVENTS_SHOWN = 50;

/** The roles the launch-profile lane last decided, and when (`FleetWatcher.lastProfileRoles`); null before its first pass. */
export interface KitProfileRoles { readonly at: number; readonly roles: ReadonlyMap<string, FleetRole> }

export interface KitRouteDeps {
  readonly gate: AccountGate;
  /** The coordination database the kit tables live in, or undefined when this server has none (`store-unavailable`). */
  readonly db: () => DatabaseSync | undefined;
  readonly runCcd: RunCcd;
  readonly fleetState: () => Pick<FleetState, 'ccdVerbs'> | undefined;
  /** The current measured fleet listing, or null when the latest listing failed or is not available (`fleet-unmeasured`). */
  readonly fleet: () => readonly (Pick<FleetSession, 'id' | 'wrapper' | 'project' | 'unmeasured'> & RowStandingFacts)[] | null;
  /** The kit pins of the latest listed tick, keyed by session id (Kit W2, D-9193; `FleetWatcher.currentKitPins`). Failure
   *  contract: null when no tick has listed (the pins are unmeasured); an id with no entry has no pin; an entry's `pin` is the
   *  pin, `unreadable` (its read failed) or `malformed` (read, not of its grammar). The three are never folded into no pin. */
  readonly kitPins: () => ReadonlyMap<string, KitPinFacts> | null;
  readonly profileRoles: () => KitProfileRoles | null;
  readonly now: () => number;
  /** The credential gateway's in-memory record (Kit W4; `gatewayRoutes.ts#GatewayShadowRing.view`), answered as `gateway`. */
  readonly gateway: () => GatewayRecordView;
  /** The passthrough services' record (Kit W5; `gatewayRoutes.ts`'s `oauthRing.view`), the `kit-gateway-oauth` row's line beside
   *  `kit-gateway`'s, answered as `gatewayOAuth`. `server.ts` wires it to the gateway doors' `oauthRing`, with the sign-in
   *  composition's `catalogFailed` beside it when a service's last catalog fetch failed; a rig that wires none gets an answer with
   *  no `gatewayOAuth` field (absent, never an empty record). */
  readonly gatewayOAuth?: () => GatewayRecordView;
  /** The Atlassian CLI's record (Kit wave 23; `gatewayRoutes.ts`'s `cliRing.view`), the `kit-gateway-cli` row's line, answered as
   *  `gatewayCli`; a rig that wires none gets no such field. */
  readonly gatewayCli?: () => GatewayRecordView;
  /** The box token `GET /api/kit/route` checks (`checkMailToken`); null when this server was given none (`unconfigured`). */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** The Flows store's readers (Kit wave 19): what `GET /api/kit` and the drift read to show the flow layer, a programme's pinned flow
   *  beside the role and project layers. Failure contract: each read answers its own `unreadable` (`flowLayerRead.ts`), never an empty
   *  list. Absent, or answering undefined (no coordination store): no flow reading, no `flowLayers` and no row `flow`, as before. */
  readonly flowReads?: () => FlowLayerReads | undefined;
  /** One Shadow lanes row as stored (`CoordStore.laneArmSetting`; Kit W24): which Kit launch rows are Live decides whether a layer
   *  write is asked of the package store. Failure contract: the row's own `absent` and `unreadable` answers. Read through
   *  `laneArmRowViewOf`, the one reading of a row, an `unreadable` row (or an unknown token) is doubt, and doubt requires the
   *  check (`kitArm.ts#layerStoreCheckNeededOf`); an `absent` row is Shadow. REQUIRED, so a composition that wires none does not compile. */
  readonly laneArm: (lane: LaneArmLane) => LaneArmRead;
}

/** One sentence for each word the seed decider refuses with (the doors' `detail`). */
const SEED_REFUSAL_DETAIL: Readonly<Record<SeedRefusal, string>> = {
  'no-homes-read': 'no account home could be read, so there is nothing to seed from',
  'store-unmeasured': STORE_UNMEASURED_DETAIL,
  'store-unreadable': "the fleet box's package store could not be listed, so staged packages cannot be told from unstaged ones",
};

type View = Extract<KitRead<KitStoreView & { layers: readonly KitLayer[]; seededAt: number | null }>, { kind: 'read' }>['value'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const asView = (r: KitRead<View>): View | null => (r.kind === 'read' ? r.value : null);

export function registerKitRoutes(app: FastifyInstance, deps: KitRouteDeps): void {
  /** The store's view, or the refusal that has already answered the request. */
  const viewOf = (reply: FastifyReply): { db: DatabaseSync; view: View } | null => {
    const db = deps.db();
    if (db === undefined) { refuseRoute(reply, 'store-unavailable', { detail: 'the coordination store is not wired on this server' }); return null; }
    const read = kitStoreView(db);
    const view = asView(read);
    if (view === null) {
      refuseRoute(reply, 'store-unreadable', { detail: read.kind === 'unreadable' ? read.detail : 'the kit store could not be read' });
      return null;
    }
    return { db, view };
  };

  /** One census read, or the refusal that has already answered the request. */
  const censusOf = async (reply: FastifyReply): Promise<Extract<Awaited<ReturnType<typeof readHomeCensus>>, { kind: 'read' }>['line'] | null> => {
    const c = await readHomeCensus(deps.runCcd, deps.fleetState());
    if (c.kind === 'read') return c.line;
    if (c.kind === 'ccd-too-old') refuseRoute(reply, 'ccd-too-old', { detail: 'ccd on the fleet box has no kit-homes verb' });
    else refuseRoute(reply, 'census-unreadable', { detail: c.detail });
    return null;
  };

  /** The seed decider's refusal as the door's answer: the word is the decider's own, the status is the table's. */
  const seedRefused = (reply: FastifyReply, refusal: SeedRefusal): FastifyReply => refuseRoute(reply, refusal, { detail: SEED_REFUSAL_DETAIL[refusal] });

  const storeWrite = (reply: FastifyReply, what: string, write: () => unknown): { ok: true; value: unknown } | { ok: false } => {
    try { return { ok: true, value: write() }; } catch (e) {
      console.warn(`ccrc-server: kit: the ${what} write failed: ${e instanceof Error ? e.message : String(e)}`);
      refuseRoute(reply, 'write-failed', { detail: `the ${what} could not be written` });
      return { ok: false };
    }
  };

  app.get('/api/kit', async (_req, reply) => {
    const got = viewOf(reply);
    if (got === null) return reply;
    const { db, view } = got;
    // Kit wave 19: one row per pinned flow version (or why they cannot be read); absent with no port, as before.
    const flowReads = deps.flowReads?.();
    // The events ride beside the console's typed fields (the console never reads them), so the typed part is checked as its own value.
    const answer = {
      ok: true, seeded: seededOf(view), seededAt: view.seededAt,
      packages: [...view.packages.values()], sources: [...view.sources.values()], layers: view.layers, gateway: deps.gateway(),
      ...(deps.gatewayOAuth === undefined ? {} : { gatewayOAuth: deps.gatewayOAuth() }),
      ...(deps.gatewayCli === undefined ? {} : { gatewayCli: deps.gatewayCli() }),
      ...(flowReads === undefined ? {} : { flowLayers: pinnedFlowLayersOf(flowReads, view) }),
    } satisfies KitStoreAnswer;
    return { ...answer, events: kitEvents(db, KIT_EVENTS_SHOWN) };
  });

  app.get('/api/kit/drift', async (_req, reply) => {
    const got = viewOf(reply);
    if (got === null) return reply;
    const { view } = got;
    const line = await censusOf(reply);
    if (line === null) return reply;
    const fleet = deps.fleet();
    if (fleet === null) return refuseRoute(reply, 'fleet-unmeasured', { detail: 'no current fleet listing could be measured' });
    const lane = deps.profileRoles();
    const flowReads = deps.flowReads?.();
    const pins = deps.kitPins();
    const census = new Map<string, CensusHome>(line.homes.map((h) => [h.account, h]));
    // Kit W3 PR B: what each live launch's own settings file loads (`ccd kit-launches --all`). A ccd without the verb is asked
    // nothing and no row claims a launch file; a census that cannot be read reads `unmeasured` on every live row, never clean.
    const lc = await readLaunchCensus(deps.runCcd, deps.fleetState());
    const launchOf = (id: string): LaunchCensusEntry | 'unmeasured' | undefined =>
      lc.kind === 'ccd-too-old' ? undefined : lc.kind === 'unreadable' ? 'unmeasured' : lc.line.launches.find((l) => l.id === id) ?? 'unmeasured';
    const seeded = seededOf(view);
    const layerOf = (scope: KitLayerScope, key: string): KitLayer | null => view.layers.find((l) => l.scope === scope && l.key === key) ?? null;
    const rows = fleet.filter((s) => rowStanding(s) !== 'gone').map((s) => {
      const session: DriftSession = { sessionId: s.id, account: measuredWrapperOf(s), project: s.project, role: lane?.roles.get(s.id) ?? 'unmeasured' };
      // Kit W2: the pin re-measured against the route's `kit` (`kitPinViewIn`), which the drift also reads for a live pin that holds.
      const pin = kitPinViewIn(pins, s.id);
      // Kit wave 19: the programmes the session's open runs belong to pin flows, the kit's third layer. With no port the row carries
      // no reading and the kit is today's.
      const flow = flowReads === undefined ? undefined : sessionFlowView(flowReads, s.id, view);
      const row = driftOf(session, census, (role, flowPackages) => decideKit({
        role, profile: FLEET_ROLES[role].launchProfile, roleLayer: layerOf('role', role), projectLayer: layerOf('project', s.project),
        flowPackages, store: view,
      }), seeded, line.ccrcPackage, pin, launchOf(s.id), flow);
      return { ...row, pin };
    });
    // The drift's own count of its homes (the parts a row reports on), not the seed's.
    return { ok: true, rows, census: driftHomesOf(line), rolesAt: lane?.at ?? null } satisfies KitDriftAnswer;
  });

  app.get('/api/kit/seed', async (_req, reply) => {
    const got = viewOf(reply);
    if (got === null) return reply;
    if (seededOf(got.view)) return { ok: true, seeded: true } satisfies KitSeedAnswer;
    const line = await censusOf(reply);
    if (line === null) return reply;
    const plan = seedOf(line);
    if ('kind' in plan) return seedRefused(reply, plan.refusal);
    return { ok: true, seeded: false, plan, expect: seedExpectationOf(plan), roleLayersHeld: roleLayersHeldOf(got.view.layers) } satisfies KitSeedAnswer;
  });

  app.post('/api/kit/seed', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: KIT_HOMES_CAP, stepUp: true });
    if (!gate.pass) return reply;
    const body = isRecord(req.body) ? req.body : {};
    const expected = body['expect'];
    const { homesRead, homesUnread, digest } = isRecord(expected) ? expected : {};
    if (!isCount(homesRead) || !isCount(homesUnread) || typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest)) {
      return refuseRoute(reply, 'bad-request', { detail: 'expected the counts and digest from the seed preview' });
    }
    const got = viewOf(reply);
    if (got === null) return reply;
    // A seeded store answers before the census is read: the stale counts of a second apply are not the reason it is refused.
    if (seededOf(got.view)) return refuseRoute(reply, 'already-seeded');
    const line = await censusOf(reply);
    if (line === null) return reply;
    const plan = seedOf(line);
    if ('kind' in plan) return seedRefused(reply, plan.refusal);
    const now = seedExpectationOf(plan);
    if (!seedExpectationMatches({ homesRead, homesUnread, digest }, now)) {
      return refuseRoute(reply, 'census-changed', { now: { homesRead: now.homesRead, homesUnread: now.homesUnread } });
    }
    const w = storeWrite(reply, 'seed', () => applySeed(got.db, plan, String(gate.actor), deps.now()));
    if (!w.ok) return reply;
    if (w.value === 'already-seeded') return refuseRoute(reply, 'already-seeded');
    if (w.value === 'role-layers-exist') return refuseRoute(reply, 'role-layers-exist');
    return { ok: true, seeded: true, packages: plan.packages.length, sources: plan.sources.length, layers: plan.roleLayers.length };
  });

  app.put('/api/kit/layers/:scope/:key', async (req, reply) => {
    // First ask: who is calling, before a body or the store is read. The step-up waits for the widening it depends on.
    const first = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!first.pass) return reply;
    const { scope, key } = req.params as { scope: string; key: string };
    if (!(KIT_LAYER_SCOPES as readonly string[]).includes(scope)) return refuseRoute(reply, 'bad-scope');
    if (scope === 'role' ? !isFleetRole(key) : !isWsProject(key)) return refuseRoute(reply, scope === 'role' ? 'bad-role' : 'bad-project');
    const packages = isRecord(req.body) ? req.body['packages'] : undefined;
    if (!isStrings(packages)) return refuseRoute(reply, 'bad-request', { detail: 'the body is { packages: string[] }' });
    const got = viewOf(reply);
    if (got === null) return reply;
    const after: KitLayer = { scope: scope as KitLayerScope, key, packages };
    const seedFirst = layerSeedRefusalOf(after, got.view);
    if (seedFirst !== null) return refuseRoute(reply, seedFirst);
    const refusal = layerRefusalOf(after, got.view);
    if (refusal !== null) return refuseRoute(reply, refusal.word, { packages: refusal.packages });
    const before = got.view.layers.find((l) => l.scope === after.scope && l.key === after.key) ?? null;
    // Kit W24 (D-9907): a write that ADDS a name to a layer a Live Kit launch row composes is asked of the fleet box's package store,
    // read here (ccd over the agent link, outside any hold) only when the decider says it matters. A check that cannot be made refuses.
    const rows = kitRowStatesOf(deps.laneArm);
    if (layerStoreCheckNeededOf({ before, after, ...rows })) {
      const c = await kitCensusFor(deps);
      const verdict = c.kind === 'unread' ? c.verdict : layerStoreRefusalOf({ before, after, ...rows, store: got.view, hold: packageStoreOf(c.line) });
      if (verdict.kind !== 'ok') {
        const { word, detail, gaps } = layerStoreWordOf(verdict);
        return refuseRoute(reply, word, word === 'kit-store' ? { detail, gaps } : { detail });
      }
    }
    const widens = layerWidens(before, after);
    const gate = widens ? deps.gate(req, reply, { cap: null, stepUp: true }) : first;
    if (!gate.pass) return reply;
    const w = storeWrite(reply, 'layer', () => setLayer(got.db, after, String(gate.actor), deps.now()));
    if (!w.ok) return reply;
    return { ok: true, scope: after.scope, key: after.key, packages: [...new Set(packages)].sort(), widened: widens, before: (w.value as { before: KitLayer | null }).before };
  });

  app.put('/api/kit/sources/:name', async (req, reply) => {
    const body = isRecord(req.body) ? req.body : {};
    const trusted = body['trusted'];
    // Trusting a source is the widening: it lets its packages into a launch. Distrusting narrows, and asks no step-up.
    const gate = deps.gate(req, reply, { cap: null, stepUp: trusted === true });
    if (!gate.pass) return reply;
    if (typeof trusted !== 'boolean') return refuseRoute(reply, 'bad-request', { detail: 'the body is { trusted: boolean }' });
    const { name } = req.params as { name: string };
    const got = viewOf(reply);
    if (got === null) return reply;
    const w = storeWrite(reply, 'source trust', () => setSourceTrust(got.db, name, trusted, String(gate.actor), deps.now()));
    if (!w.ok) return reply;
    if (w.value === 'absent') return refuseRoute(reply, 'unknown-source');
    return { ok: true, name, trusted };
  });

  app.get('/api/kit/route', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/kit/route');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const q = isRecord(req.query) ? req.query : {};
    if (q['role'] !== KIT_HAND_ROLE) return refuseRoute(reply, 'bad-role', { detail: `a hand run starts with the ${KIT_HAND_ROLE} role's kit only` });
    const project = q['project'];
    if (typeof project !== 'string' || !isWsProject(project)) return refuseRoute(reply, 'bad-project');
    const got = viewOf(reply);
    if (got === null) return reply;
    const d = kitHandRouteOf({ project, layers: got.view.layers, store: got.view });
    if (d.kind === 'refused') return refuseRoute(reply, 'kit-refused', { refusal: d.refusal });
    if (d.kind === 'none') return refuseRoute(reply, 'kit-refused', { refusal: 'none' });
    return { ok: true, route: d.value };
  });
}
