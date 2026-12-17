// L4 read composition, context C12 (Kit): what a Live request on a Kit launch row learns before it is decided (Kit W24, D-9906).
// It awaits the reads and asks `kitArm.ts` (L1) for the verdict; it decides nothing itself. Every Live door awaits it BEFORE the
// verdict and outside the coordination hold, because it runs ccd over the agent link: the decider that follows is synchronous.
//
// WHEN IT ASKS: only for a Live choice on a row that is a Kit launch row (`KIT_ROLE_LANES`). A Shadow choice and every other lane
// answer `not-asked` without touching ccd or the store, so the common switch costs nothing.
//
// THE FAILURES KEEP THEIR WORDS (no overloaded null): a ccd too old for the census verb is `store-unmeasured`; a census that
// could not be read, a catalogue that could not be read and a pinned flow that could not be read are each `store-unreadable` with
// what the read said. None folds into "no gaps".
import type { LaneArmLane } from '../../../shared/lane-arm.js';
import { kitLaunchRoleOfLane } from '../../../shared/lane-arm.js';
import { packageStoreOf } from '../../../shared/kit.js';
import type { LaneArmKitRead } from '../coord/laneArm.js';
import type { RunCcd } from '../coord/ports.js';
import type { CoordStore } from '../coord/store.js';
import type { FleetState } from '../fleetstate.js';
import { kitArmNamesOf, kitArmVerdictOf, type KitArmVerdict } from './kitArm.js';
import { pinnedFlowLayersOf, type FlowLayerReads } from './flowLayerRead.js';
import { readHomeCensus } from './homeCensus.js';
import { kitStoreRead } from './kitDispatch.js';

/** The reads a Live request asks for: the coordination store (the catalogue and the pinned flows), the ONLY path to ccd, and the
 *  fleet box's measured verbs, read when asked. */
export interface KitArmReadDeps {
  readonly coord: Pick<CoordStore, 'db'> & FlowLayerReads;
  readonly runCcd: RunCcd;
  readonly fleetState: () => Pick<FleetState, 'ccdVerbs'> | undefined;
}

const NOT_ASKED: LaneArmKitRead = { kind: 'not-asked' };
const read = (verdict: KitArmVerdict): LaneArmKitRead => ({ kind: 'read', verdict });

export async function kitArmReadFor(deps: KitArmReadDeps, lane: LaneArmLane, live: boolean): Promise<LaneArmKitRead> {
  const role = kitLaunchRoleOfLane(lane);
  if (!live || role === null) return NOT_ASKED;

  const census = await readHomeCensus(deps.runCcd, deps.fleetState());
  if (census.kind === 'ccd-too-old') {
    return read({ kind: 'store-unmeasured', detail: "the fleet box's ccd has no kit-homes verb, so its package store cannot be measured" });
  }
  if (census.kind === 'unreadable') return read({ kind: 'store-unreadable', detail: `the census could not be read: ${census.detail}` });

  const catalogue = kitStoreRead(deps.coord.db);
  if (catalogue.kind === 'unreadable') return read({ kind: 'store-unreadable', detail: `the kit catalogue could not be read: ${catalogue.detail}` });
  const { layers, store } = catalogue.value;

  // A flow a programme pins adds its packages to a reviewer's and a worker's kit; the read is skipped for the roles it never reaches.
  let flowPackages: string[] = [];
  if (role === 'reviewer' || role === 'worker') {
    const flows = pinnedFlowLayersOf(deps.coord, store);
    if ('unreadable' in flows) return read({ kind: 'store-unreadable', detail: `the pinned flows could not be read: ${flows.unreadable}` });
    flowPackages = flows.flatMap((row) => [...row.packages]);
  }

  return read(kitArmVerdictOf({
    names: kitArmNamesOf(role, layers, flowPackages), store, hold: packageStoreOf(census.line), ccrc: census.line.ccrcPackage,
  }));
}
