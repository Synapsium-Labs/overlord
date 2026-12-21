// What the server measured of a run's worker, on the wire (L0: one type import from a sibling, erased at build). Moved here from
// `shared/api.ts` by programme console C5 beside the facts that wave adds, so the run's worker facts have one home outside the
// capped file: its last turn (D-8285), the stall watch's escalation of the run to the operator, and the run record's two mail
// facts. `RunSummary` and `RunRecordAnswer` (`shared/api.ts`) extend the two field sets; additive and optional, `FLEET_PROTO`
// is not bumped.
import type { StallArm } from './stall-watch.js';

/** D-8285: a run worker's last turn, from its turn marker: `working` (a turn open since `startedAt`), `done` (its last Stop
 *  at `endedAt`) or `failed` (a turn that ended on a StopFailure at `endedAt`). Either time is null when the marker has none. */
export interface RunWorkerTurn {
  readonly state: 'working' | 'done' | 'failed';
  readonly startedAt: number | null;
  readonly endedAt: number | null;
}

/** Programme console C5: the stall rung that raised the watch's last alarm on a run's worker, and when it was recorded. */
export interface RunStallEscalation { readonly arm: StallArm; readonly rung: 1 | 2 | 3; readonly at: number }

export interface RunStallEscalationField {
  /** Programme console C5: the stall watch raised its arm's last alarm that this run's worker is not moving, and nothing has
   *  moved on the run since (`server/src/coord/stallEscalation.ts#STALL_FALLBACK_RUNG`; D-9877 added frozen, dead and failed,
   *  which reach the coordinator or the operator). Absent means not escalated, or not measured (before the first sweep,
   *  the watch disabled, the last move unread): both offer the operator nothing, so they are one answer. Read it ONLY through
   *  `fallbackActsOf` and `workerStateOf` (`pwa/src/ledgers/liveChipWords.ts`). */
  stallEscalation?: RunStallEscalation;
}

/** Programme console C5: `GET /api/runs/:id/record`'s two mail facts. OPTIONAL: an older server omits them. */
export interface RunRecordMailFacts {
  /** The newest wave brief the run was sent (masked), or null for none. */
  brief?: { readonly at: number; readonly body: string } | null;
  /** The subject of the newest mail the run's worker sent on it (masked), or null for none. */
  lastReport?: { readonly at: number; readonly subject: string } | null;
}
