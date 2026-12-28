// L4 delivery, context C12 (Kit): the read composition for what a Live request on a Kit launch row learns before it is decided (Kit W24, D-9906).
// It awaits the reads and asks `kitArm.ts` (L1) for the verdict; it decides nothing itself. Every Live door awaits it BEFORE the
// verdict and outside the coordination hold, because it runs ccd over the agent link: the decider that follows is synchronous.
//
// WHEN IT ASKS: only for a Live choice on a row that is a Kit launch row (`KIT_ROLE_LANES`), or on the Atlassian CLI's row (Kit
// wave 23), whose own facts `twgArm` measures without ccd. A Shadow choice and every other lane answer `not-asked` without touching
// ccd or the store, so the common switch costs nothing.
//
// THE FAILURES KEEP THEIR WORDS (no overloaded null): a ccd too old for the census verb is `store-unmeasured`; a census that
// could not be read, a catalogue that could not be read and a pinned flow that could not be read are each `store-unreadable` with
// what the read said. None folds into "no gaps".
import type { LaneArmLane, KitLaunchRole } from '../../../shared/lane-arm.js';
import { KIT_GATEWAY_CLI_LANE, KIT_ROLE_LANES, kitLaunchRoleOfLane } from '../../../shared/lane-arm.js';
import { packageStoreOf, type CensusLine } from '../../../shared/kit.js';
import { laneArmRowViewOf, type LaneArmKitRead, type LaneArmRead } from '../coord/laneArm.js';
import type { RunCcd } from '../coord/ports.js';
import type { CoordStore } from '../coord/store.js';
import type { FleetState } from '../fleetstate.js';
import { kitArmNamesOf, kitArmReadsFlows, kitArmVerdictOf,type KitArmVerdict, type KitRowStates } from './kitArm.js';
import { pinnedFlowLayersOf, type FlowLayerReads } from './flowLayerRead.js';
import { readHomeCensus } from './homeCensus.js';
import type { TwgArmVerdict } from './twgArm.js';
import { kitStoreRead } from './kitDispatch.js';

/** The reads a Live request asks for: the coordination store (the catalogue and the pinned flows), the ONLY path to ccd, and the
 *  fleet box's measured verbs, read when asked. */
export interface KitArmReadDeps {
  readonly coord: Pick<CoordStore, 'db'> & FlowLayerReads;
  readonly runCcd: RunCcd;
  readonly fleetState: () => Pick<FleetState, 'ccdVerbs'> | undefined;
  /** What the Atlassian CLI's row asks before Live (Kit wave 23, `twgWiring.ts`), measured when asked. Absent (a narrow test): that
   *  row's Live answers `not-asked`, which the decision refuses. */
  readonly twgArm?: () => Promise<TwgArmVerdict>;
}

const NOT_ASKED: LaneArmKitRead = { kind: 'not-asked' };
const read = (verdict: KitArmVerdict): LaneArmKitRead => ({ kind: 'read', verdict });

/** One census read, or the verdict a census that could not be read is: the ONE reading both Live doors share (the Shadow lanes
 *  row's, above, and the layer door's, `routes.ts`), so the two words never drift. */
export type KitCensusRead =
  | { readonly kind: 'read'; readonly line: CensusLine }
  | { readonly kind: 'unread'; readonly verdict: Extract<KitArmVerdict, { kind: 'store-unmeasured' | 'store-unreadable' }> };

export async function kitCensusFor(deps: Pick<KitArmReadDeps, 'runCcd' | 'fleetState'>): Promise<KitCensusRead> {
  const census = await readHomeCensus(deps.runCcd, deps.fleetState());
  if (census.kind === 'ccd-too-old') {
    return { kind: 'unread', verdict: { kind: 'store-unmeasured', detail: "the fleet box's ccd has no kit-homes verb, so its package store cannot be measured" } };
  }
  if (census.kind === 'unreadable') return { kind: 'unread', verdict: { kind: 'store-unreadable', detail: `the census could not be read: ${census.detail}` } };
  return { kind: 'read', line: census.line };
}

/** The Kit launch rows a layer write asks about, through the row's one reading (`laneArmRowViewOf`): the roles whose row is Live
 *  (exact `live`, gate open), and, separately, those whose state could not be read (`unreadable`) or holds a token this build does
 *  not know (`unknown`). It reports the facts; `kitArm.ts#layerStoreCheckNeededOf` decides that doubt requires the check. An absent
 *  row (never written) is the owner's own Shadow reading. */
export function kitRowStatesOf(laneArm: (lane: LaneArmLane) => LaneArmRead): KitRowStates {
  const liveRoles: KitLaunchRole[] = [];
  const unreadableRoles: KitLaunchRole[] = [];
  for (const role of Object.keys(KIT_ROLE_LANES) as KitLaunchRole[]) {
    const view = laneArmRowViewOf(KIT_ROLE_LANES[role], laneArm(KIT_ROLE_LANES[role]));
    if (view.live) liveRoles.push(role);
    else if (view.stored === 'unreadable' || view.stored === 'unknown') unreadableRoles.push(role);
  }
  return { liveRoles, unreadableRoles };
}

export async function kitArmReadFor(deps: KitArmReadDeps, lane: LaneArmLane, live: boolean): Promise<LaneArmKitRead> {
  if (!live) return NOT_ASKED;
  if (lane === KIT_GATEWAY_CLI_LANE) return deps.twgArm === undefined ? NOT_ASKED : { kind: 'twg', verdict: await deps.twgArm() };
  const role = kitLaunchRoleOfLane(lane);
  if (role === null) return NOT_ASKED;

  const census = await kitCensusFor(deps);
  if (census.kind === 'unread') return read(census.verdict);

  const catalogue = kitStoreRead(deps.coord.db);
  if (catalogue.kind === 'unreadable') return read({ kind: 'store-unreadable', detail: `the kit catalogue could not be read: ${catalogue.detail}` });
  const { layers, store } = catalogue.value;

  // A flow a programme pins adds its packages to a reviewer's and a worker's kit; the read is skipped for the roles it never reaches.
  let flowPackages: string[] = [];
  if (kitArmReadsFlows(role)) {
    const flows = pinnedFlowLayersOf(deps.coord, store);
    if ('unreadable' in flows) return read({ kind: 'store-unreadable', detail: `the pinned flows could not be read: ${flows.unreadable}` });
    flowPackages = flows.flatMap((row) => [...row.packages]);
  }

  return read(kitArmVerdictOf({
    names: kitArmNamesOf(role, layers, flowPackages), store, hold: packageStoreOf(census.line), ccrc: census.line.ccrcPackage,
  }));
}
