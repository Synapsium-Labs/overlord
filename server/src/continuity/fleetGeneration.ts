// L1, context C3 (Session Conversation): `FleetSession.generation`, decided (Overlord wave 355, the operator's request: the
// session's side panel shows its generation next to Renew now, and how close it is to its renewal). Pure: the generations and
// the designation arrive as one assembly's reads (`readGenerations`, `fleet.ts`), the headroom as the generations lane's last
// pass left it (`renewalHeadroom` over the lane's own inputs, keyed by generation id), and this answers each row from them.
//
// The identity is the one the lane mints under (`identityOf`), so the Overlord's designated body reads the `overlord`
// identity's generation, by the same lookup `liveGenerationOf` makes. The phase reads the `state` column, the one the mail gate
// reads (`RENEWING_STATES`, slug gate-reads-state-only), never the shadow column: a walk begun in shadow renews nothing, so the
// console does not say it is renewing. The due is the row's own stored `dueWhy` and `dueClass`, from the same read.
//
// The hold-off (wave 410, Renew now for the Overlord): the lane keeps it in observed time on the identity's accumulator
// (`continuityStore.ts#setHoldOff`), and decides whether it stands by the one rule the feed's permit asks (`holdOffStands`). While
// it stands, the frame carries its end in wall-clock ms: the assembly's clock plus the observed time left, measured against the
// accumulator as the lane last advanced it, so the end is an estimate a box that sleeps pushes later.
import type {
  GenerationDue, GenerationHeadroom, GenerationHoldOff, GenerationPhase, SessionGeneration,
} from '../../../shared/sessionGeneration.js';
import type { GenerationState, RenewalTrigger, TriggerClass } from '../../../shared/continuity.js';
import { identityOf, type DesignationFact } from '../roleOf.js';
import { RENEWING_STATES, holdOffStands } from './renewalFeed.js';

/** The columns of a live generation this decision reads (a `GenRow` is one). */
export interface FleetGenerationRow {
  readonly id: number; readonly identity: string; readonly term: number; readonly n: number; readonly state: GenerationState;
  readonly dueWhy: RenewalTrigger | null; readonly dueClass: TriggerClass | null;
  /** The identity's observed-time accumulator as the lane last advanced it, and the hold-off's end on it (absolute, null when
   *  none was set): `continuityStore.ts`'s columns. */
  readonly observed: { readonly ms: number }; readonly holdOffUntilObservedMs: number | null;
}

/** One assembly's reads: the live generations, or what could not be read (`the generations` or `the designation`). */
export type FleetGenerationReads =
  | { readonly ok: true; readonly rows: readonly FleetGenerationRow[]; readonly designation: DesignationFact }
  | { readonly ok: false; readonly what: string };

/** The phase a generation's `state` column says, or none when it is plainly live. `ended` never reaches here: the read
 *  lists only generations that are not ended. */
export function generationPhaseOf(state: GenerationState): GenerationPhase | null {
  if (RENEWING_STATES.has(state)) return 'renewing';
  return state === 'degraded' ? 'degraded' : null;
}

/** The row's due: both columns set, neither set, or (one without the other) what this decision cannot read. */
export function generationDueOf(row: Pick<FleetGenerationRow, 'dueWhy' | 'dueClass'>): GenerationDue {
  if (row.dueWhy === null && row.dueClass === null) return { kind: 'none' };
  if (row.dueWhy === null || row.dueClass === null) return { kind: 'unmeasured' };
  return { kind: 'due', why: row.dueWhy, cls: row.dueClass };
}

/** The live generation of the identity the lane mints `sessionId`'s generations under, among the rows one read listed: the one
 *  lookup `liveGenerationOf` and the fleet row share. */
export function identityGenerationOf<R extends { readonly identity: string }>(rows: readonly R[], designation: DesignationFact,
  sessionId: string): R | undefined {
  const identity = identityOf(sessionId, designation);
  return rows.find((g) => g.identity === identity);
}

/** The headroom of a generation the lane's last pass did not judge (one in a walk, or none run yet): the lane read nothing. */
const NOT_JUDGED: GenerationHeadroom = { kind: 'unmeasured', why: 'the generations lane has not judged it' };

/** The row's hold-off while it stands (`holdOffStands`, the feed's own rule, on the same absolute frame), its end in wall-clock
 *  ms from `nowMs`; null when none stands. */
export function generationHoldOffOf(row: Pick<FleetGenerationRow, 'observed' | 'holdOffUntilObservedMs'>,
  nowMs: number): GenerationHoldOff | null {
  const until = row.holdOffUntilObservedMs;
  if (typeof until !== 'number' || !holdOffStands({ generationAgeObservedMs: row.observed.ms, holdOffUntilObservedMs: until })) return null;
  return { until: nowMs + (until - row.observed.ms) };
}

/** The row's generation: the identity's live one, `none` when it has none, `unmeasured` (for every row) when a read failed.
 *  `headroom` absent (a caller the lane feeds nothing) leaves the key out: this server does not say. `nowMs` absent (a caller
 *  that draws no frame) leaves `holdOff` out; present, `holdOff` rides only while a hold-off stands. */
export function fleetGenerationOf(reads: FleetGenerationReads, sessionId: string,
  headroom?: ReadonlyMap<number, GenerationHeadroom>, nowMs?: number): SessionGeneration {
  if (!reads.ok) return { kind: 'unmeasured', what: reads.what };
  const row = identityGenerationOf(reads.rows, reads.designation, sessionId);
  if (row === undefined) return { kind: 'none' };
  const phase = generationPhaseOf(row.state);
  const holdOff = nowMs === undefined ? null : generationHoldOffOf(row, nowMs);
  return {
    kind: 'live', term: row.term, n: row.n, ...(phase === null ? {} : { phase }), due: generationDueOf(row),
    ...(headroom === undefined ? {} : { headroom: headroom.get(row.id) ?? NOT_JUDGED }),
    ...(holdOff === null ? {} : { holdOff }),
  };
}
