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
// it stands, the frame carries its end in whole wall-clock ms, anchored to the wall time of the lane's last observation of the
// accumulator (its stamp's `mono`, read on the watcher's sample of the lane's last pass, `GenerationLaneSample`) plus the
// observed time left. So the end does not move from frame to frame between lane passes, and is an estimate a box that sleeps
// pushes later (fix round 1 of review 6536, F1 and F5). The same sample says whether the lane renews (`lane`, live or shadow,
// by the rule the Renew now door asks): in shadow a due never starts, and a Renew now is recorded only (F3, F12).
import type {
  GenerationDue, GenerationHeadroom, GenerationHoldOff, GenerationPhase, SessionGeneration,
} from '../../../shared/sessionGeneration.js';
import type { GenerationState, RenewalTrigger, TriggerClass } from '../../../shared/continuity.js';
import { identityOf, type DesignationFact } from '../roleOf.js';
import { notVerifiedOf } from './generationMachine.js';
import { RENEWING_STATES, holdOffStands } from './renewalFeed.js';

/** The columns of a live generation this decision reads (a `GenRow` is one). */
export interface FleetGenerationRow {
  readonly id: number; readonly identity: string; readonly term: number; readonly n: number; readonly state: GenerationState;
  readonly dueWhy: RenewalTrigger | null; readonly dueClass: TriggerClass | null;
  /** The identity's observed-time accumulator as the lane last advanced it (`ms` so far, at the `mono` reading of process
   *  `proc`), and the hold-off's end on it (absolute, null when none was set): `continuityStore.ts`'s columns. */
  readonly observed: { readonly ms: number; readonly mono: number; readonly proc: string };
  readonly holdOffUntilObservedMs: number | null;
  /** Why it runs and is not verified (#5670, `continuity_generations.notVerified`). Absent or null: it carries no such mark. */
  readonly notVerified?: string | null;
  /** The stored proof and who made it (#5670): while renewal is live only a live check's counts (`proofCounts`). */
  readonly proven: boolean; readonly provenBy?: string | null;
}

/** The generations lane's last pass, sampled by the process whose lane stamps the accumulators (`proc`, the lane's own) right
 *  after it: both clocks at one moment (what puts a stamp's `mono` on the wall clock), and whether the `continuity` row was live
 *  for that pass (`laneArmRowViewOf`, the Renew now door's rule). Null before this process's first pass. */
export interface GenerationLaneSample {
  readonly wallMs: number; readonly monoMs: number; readonly proc: string; readonly live: boolean;
}

/** One assembly's reads: the live generations, or what could not be read (`the generations` or `the designation`). `renewal`: the
 *  store's own renewal switch, read where the lane has given no sample yet (#5670); absent where nothing asked it. */
export type FleetGenerationReads =
  | { readonly ok: true; readonly rows: readonly FleetGenerationRow[]; readonly designation: DesignationFact;
      readonly renewal?: 'live' | 'off' | 'unread' }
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

/** The row's hold-off while it stands (`holdOffStands`, the feed's own rule, on the same absolute frame), its end in whole
 *  wall-clock ms: the wall time of the stamp's `mono` on `sample`, plus the observed time left. Null when none stands, and when
 *  the stamp is not the sampling process's (no sample yet, or a stamp from before a restart, until the lane's next pass
 *  re-anchors it): another process's `mono` means nothing here. The same row and sample answer the same end on every frame. */
export function generationHoldOffOf(row: Pick<FleetGenerationRow, 'observed' | 'holdOffUntilObservedMs'>,
  sample: GenerationLaneSample | null): GenerationHoldOff | null {
  const until = row.holdOffUntilObservedMs;
  if (typeof until !== 'number' || !holdOffStands({ generationAgeObservedMs: row.observed.ms, holdOffUntilObservedMs: until })) return null;
  if (sample === null || row.observed.proc !== sample.proc) return null;
  const end = Math.round(sample.wallMs + (row.observed.mono - sample.monoMs) + (until - row.observed.ms));
  return Number.isSafeInteger(end) && end > 0 ? { until: end } : null;
}

/** The row's generation: the identity's live one, `none` when it has none, `unmeasured` (for every row) when a read failed.
 *  `headroom` absent (a caller the lane feeds nothing) leaves the key out: this server does not say. `sample` absent or null (a
 *  caller the lane feeds nothing, or a process whose lane has not passed) leaves `holdOff` and `lane` out; present, `lane`
 *  says the lane's mode and `holdOff` rides only while a hold-off stands. */
export function fleetGenerationOf(reads: FleetGenerationReads, sessionId: string,
  headroom?: ReadonlyMap<number, GenerationHeadroom>, sample?: GenerationLaneSample | null): SessionGeneration {
  if (!reads.ok) return { kind: 'unmeasured', what: reads.what };
  const row = identityGenerationOf(reads.rows, reads.designation, sessionId);
  if (row === undefined) return { kind: 'none' };
  const phase = generationPhaseOf(row.state);
  const holdOff = generationHoldOffOf(row, sample ?? null);
  // #5670: only a running generation reads "not verified": one in a walk or degraded has its phase's words. Before the lane's first
  // pass there is no sample, so the store's switch says whether only a live proof counts, and one that could not be read claims no
  // more than one that is live. A caller that read neither is told the row's own mark alone.
  const unverified = notVerifiedOf(row, sample?.live ?? (reads.renewal !== undefined && reads.renewal !== 'off'));
  return {
    kind: 'live', term: row.term, n: row.n, ...(phase === null ? {} : { phase }), due: generationDueOf(row),
    ...(headroom === undefined ? {} : { headroom: headroom.get(row.id) ?? NOT_JUDGED }),
    ...(holdOff === null ? {} : { holdOff }),
    ...(sample === undefined || sample === null ? {} : { lane: sample.live ? 'live' : 'shadow' }),
    ...(unverified === null ? {} : { notVerified: { why: unverified } }),
  };
}
