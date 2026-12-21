// The engine's state for one entry, read once (Kit wave 16, final review I1). L4 delivery, context Coordination (C5): the I/O
// half of the entry that BOTH doors (`outcomeRoute.ts`, the report; `coord/ledgersRoutes.ts`, the operator's tick) make before
// `entry.ts#decideEntry` decides: the `flows-engine` row's state and, only while it is Live and `next` is a block the engine
// enters, the programme's run facts. One reader, one set of words: a programme that cannot be found is `conflict` at both.
import { FLOWS_ENGINE_LANE } from '../../../shared/lane-arm.js';
import { laneArmRowViewOf } from '../coord/laneArm.js';
import type { CoordStore } from '../coord/store.js';
import type { FlowDoc } from '../../../shared/flows.js';
import { entersStep, type FlowEntryInput } from './entry.js';

/** The two reads this makes, and nothing else; `CoordStore` satisfies it. */
export type EngineReadStore = Pick<CoordStore, 'laneArmSetting' | 'flowEntryFacts'>;

export type EngineRead =
  | { ok: true; engine: FlowEntryInput['engine'] }
  | { ok: false; refusal: 'unavailable' | 'conflict'; detail: string };

/** The row's state (an unreadable or unknown row is Shadow: doubt never arms a lane), and the run facts only for a step the
 *  engine enters while Live (`entersStep`: an instruction, a skill or, since Kit wave 16, an approval gate): a protocol step, a
 *  PR-state gate and an attested gate are observations whatever the row says. A store that cannot be read is `unavailable`; a
 *  programme the store does not hold is `conflict`. */
export function readEngine(coord: EngineReadStore, doc: FlowDoc, next: string, slug: string): EngineRead {
  const live = laneArmRowViewOf(FLOWS_ENGINE_LANE, coord.laneArmSetting(FLOWS_ENGINE_LANE)).live;
  if (!live || !entersStep(doc, next)) return { ok: true, engine: { live: false } };
  const read = coord.flowEntryFacts(slug);
  if (!read.ok) return { ok: false, refusal: 'unavailable', detail: read.detail };
  if (read.value === null) return { ok: false, refusal: 'conflict', detail: `programme ${slug} cannot be found` };
  return { ok: true, engine: { live: true, facts: read.value } };
}
