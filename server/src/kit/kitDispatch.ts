// L4 delivery, context C12 (Kit): the reads for the kit a session is minted with (Kit W2, Task 4; D-9193; Kit W3: every role).
// It hands `kitRouteFor` the session's role, the fleet box's two cap facts and two lazy readers, the role's row and the store,
// and returns that decider's answer whole: every rule (which roles take a kit, which row states mint one, what an unreadable
// store means) is `kitRouteFor`'s, and the reads happen only when it asks (review 4421 F8). A read that throws answers null,
// which `kitRouteFor` reads as "cannot be read". `routeWithKit` is the creates' one act on that answer: it asks
// `kitRouteFieldOf` whether the field rides, adds it, and logs an omission, so no create spells the rule again.
import type { DatabaseSync } from 'node:sqlite';
import type { RouteFields } from '../../../shared/api.js';
import type { FleetRole } from '../../../shared/fleetRoles.js';
import type { FlowDoc } from '../../../shared/flows.js';
import type { FlowNeedsView, KitLayer } from '../../../shared/kit.js';
import { KIT_LIVE_CAP, KIT_ROLES_CAP, KIT_ROUTE_CAP, ROUTE_ARGV_CAP, capSupported } from '../ccdargv.js';
import type { FleetState } from '../fleetstate.js';
import type { CoordStore } from '../coord/store.js';
import { laneArmRowViewOf } from '../coord/laneArm.js';
import type { KitStoreSeedView, KitStoreView } from './decideKit.js';
import { flowLayerOfProgramme, flowNeedsOf, type FlowLayerReads } from './flowLayerRead.js';
import { kitStoreView, type KitRead } from './kitStore.js';
import { kitRoleOfRun, kitRouteFieldOf, kitRouteFor, type KitMintCaps, type KitRouteDecision } from './kitRoute.js';

type KitCoord = Pick<CoordStore, 'db' | 'laneArmSetting'> & FlowLayerReads;

/** The kit store as a mint reads it (its layers and its view), or null: no database, a read that throws and a store that is not
 *  readable all answer null, which `kitRouteFor` reads as "cannot be read". The one such read, so no caller spells it again. */
export function kitStoreOrNull(db: DatabaseSync | undefined): { layers: readonly KitLayer[]; store: KitStoreView } | null {
  const read = kitStoreRead(db);
  return read.kind === 'read' ? read.value : null;
}

/** The same read with its reason kept (`KitRead`): no database, a read that throws and a store that is not readable are each
 *  `unreadable` with a detail, so a caller that tells the operator why (the Flows screen's needs) never loses what the store said.
 *  `kitStoreOrNull` is this read with the reason dropped, for the mint, which refuses `store-unreadable` for every one of them.
 *  The view keeps the store's recorded seed (`seededAt`), so the needs read can tell a store never seeded (review 6213 F1). */
export function kitStoreRead(db: DatabaseSync | undefined): KitRead<{ layers: readonly KitLayer[]; store: KitStoreSeedView }> {
  if (db === undefined) return { kind: 'unreadable', detail: 'the coordination database is not open' };
  let read;
  try { read = kitStoreView(db); } catch (err) { return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) }; }
  return read.kind === 'read' ? { kind: 'read', value: { layers: read.value.layers, store: read.value } } : read;
}

/** The Flows screen's read of a stored draft's needs against the kit store, for `registerFlowsRoutes`'s `needsOf`. The store is read
 *  only when the document names a package (`flowNeedsOf`), and a store that cannot be read is `unreadable`, never no needs. */
export function flowNeedsPortOf(db: () => DatabaseSync | undefined): (doc: FlowDoc) => FlowNeedsView {
  return (doc) => flowNeedsOf(doc, () => {
    const read = kitStoreRead(db());
    return read.kind === 'read' ? read.value.store : { unreadable: read.detail };
  });
}

/** The kit a session of `role` in `project` is minted with. A `programme` (a dispatched run's) adds the layer of the flow it pins;
 *  a mint with none (a console create, the designation's) asks no flow layer. */
export function kitRouteForSession(coord: KitCoord, s: { role: FleetRole; project: string; programme?: string }, caps: KitMintCaps): KitRouteDecision {
  const programme = s.programme;
  return kitRouteFor({
    role: s.role, project: s.project, liveArm: caps.liveArm, rolesArm: caps.rolesArm,
    ...(programme !== undefined ? { readFlowLayer: (store: KitStoreView) => flowLayerOfProgramme(coord, programme, store) } : {}),
    readLane: (lane) => { try { return laneArmRowViewOf(lane, coord.laneArmSetting(lane)); } catch { return null; } },
    readStore: () => kitStoreOrNull(coord.db),
  });
}

/** The kit a run's session is minted with: a review run's is a reviewer, any other run's a worker, with the layer of the flow the
 *  run's programme pins. */
export function kitRouteForDispatch(coord: KitCoord, run: { kind: string; project: string; program?: string }, caps: KitMintCaps): KitRouteDecision {
  return kitRouteForSession(coord, { role: kitRoleOfRun(run.kind), project: run.project, ...(run.program !== undefined ? { programme: run.program } : {}) }, caps);
}

/** A create's route with the decided kit added, as `kitRouteFieldOf` rules (a create the server makes knows its role: the
 *  console's creates are `plain`, the designation's `overlord`). No store (`coord` absent) mints nothing. An omission is one
 *  server log line, never a refusal of the create. `route` is returned as it came when no kit rides. */
export function routeWithKit(coord: KitCoord | undefined, fleet: Pick<FleetState, 'ccdVerbs'> | undefined, role: FleetRole, project: string,
  route: RouteFields | null): RouteFields | null {
  if (coord === undefined) return route;
  const d = kitRouteForSession(coord, { role, project }, { liveArm: capSupported(fleet, KIT_LIVE_CAP), rolesArm: capSupported(fleet, KIT_ROLES_CAP) });
  const f = kitRouteFieldOf(d, { kitRoute: capSupported(fleet, KIT_ROUTE_CAP), routeArgv: capSupported(fleet, ROUTE_ARGV_CAP) });
  // The dispatch's run event's word, `kit-omitted:<word>`, so a create with no run (the console's, the Overlord's) logs the same one (review 4574 F10).
  if (f.omitted !== null) console.warn(`ccrc-server: kit-omitted:${f.omitted} (a ${role} session in ${project} minted without a kit)`);
  return f.kit === null ? route : { ...(route ?? {}), kit: f.kit };
}
