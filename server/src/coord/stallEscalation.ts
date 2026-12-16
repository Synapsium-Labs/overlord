// Programme console C5: THE STALL WATCH'S ESCALATION OF A RUN TO THE OPERATOR, and the one in-memory reader of it. L1: no I/O,
// no clock.
//
// WHAT IT IS. The operator's ruling of 2026-12-15: machinery acts on a stuck run, and the console's Abandon run (and Reclaim, when
// the claimant measures gone) is a visible fallback, offered only once the stall watch has escalated the run to the operator at its
// last rung. This module says when that holds. The server never acts on it: the coordinator abandons and re-dispatches, and the
// server does not auto-abandon (the same ruling).
//
// WHICH RUNG. `STALL_OPERATOR_FINAL_RUNG` names, per arm, the rung whose recipient is the operator alone and after which the arm
// sends nothing more, for the arms that say the run's worker is not moving. It is total over the arms (`StallArm`), so an arm
// added in `shared/stall-watch.ts` is a compile error here until it is placed. `null` where no rung qualifies:
//   - `frozen`, `dead` (rung 1) and `failed` (rung 2) go to the coordinator OR the operator, and the stored detail
//     (`stall:<arm>:<rung>:<key>`, `stall.ts#stallDetail`) does not say which, so the row cannot tell an operator escalation;
//   - `coord-ball` pushes the operator at rung 1 and then mails the worker (rungs 2 and 3): the operator's rung is not the last;
//   - `restarted`, `orphan-e` never reach the operator;
//   - `coord-deaf`, `mail-stuck`, `marker-unreadable` and `coord-blocked` push the operator about a coordinator or about mail,
//     not about the run's worker, and abandoning the run is not their remedy.
//
// WHERE IT COMES FROM. The stall sweep reads every judged run's notices already (`watch.ts`, `stallNoticesOf` over one
// `runEvents` read a subject); it hands its judged inputs to `stallEscalationsOf` once the workers are judged and swaps the
// board's whole answer in with `replace`, as the worker heartbeat does (`workerSeen.ts`). No new read and no new loop. A shadow
// row (`stall-shadow:`) is no escalation: nothing reached the operator.
//
// WHEN IT STOPS. At the stamp (`withStallEscalation`): a run whose last move (`lastMoveAt`) came after the escalation has moved
// again, so it carries none; one whose last move was not read carries none either (unmeasured never reads as escalated).
import type { RunStallEscalation } from '../../../shared/runWorker.js';
import type { StallArm } from '../../../shared/stall-watch.js';
import type { StallNotice } from './stall.js';

/** Per arm, the rung that is the operator's alone and the arm's last, for the arms about a worker not moving (header). */
export const STALL_OPERATOR_FINAL_RUNG: Readonly<Record<StallArm, 1 | 2 | 3 | null>> = {
  quiet: 3, asleep: 2, 'limit-cap': 1, 'dialog-cap': 1, 'orphan-d': 2,
  frozen: null, dead: null, failed: null, 'coord-ball': null, restarted: null, 'orphan-e': null,
  'coord-deaf': null, 'mail-stuck': null, 'marker-unreadable': null, 'coord-blocked': null,
};

/** The newest LIVE notice at its arm's operator-final rung, or null for none. Ties on `at` go to the later row. */
export function stallEscalationOf(notices: readonly StallNotice[]): RunStallEscalation | null {
  let out: RunStallEscalation | null = null;
  for (const n of notices) {
    if (n.mode !== 'live' || STALL_OPERATOR_FINAL_RUNG[n.arm] !== n.rung) continue;
    if (out === null || n.at >= out.at) out = { arm: n.arm, rung: n.rung, at: n.at };
  }
  return out;
}

/** The sweep's judged inputs, as `UnattendedJudged.runs` holds them: each run's input carries its subject's notices, which are
 *  read off the subject's PRIMARY run. Only that run is escalated: its row is the one the rung was recorded on. */
export function stallEscalationsOf(
  judged: ReadonlyMap<number, { readonly input: { readonly subject: { readonly primary: { readonly id: number } }; readonly notices: readonly StallNotice[] } }>,
): Map<number, RunStallEscalation> {
  const out = new Map<number, RunStallEscalation>();
  for (const [runId, { input }] of judged) {
    if (input.subject.primary.id !== runId) continue;
    const e = stallEscalationOf(input.notices);
    if (e !== null) out.set(runId, e);
  }
  return out;
}

/** The reader the run answers stamp from (`withStallEscalation`). */
export interface StallEscalationReader { of(runId: number): RunStallEscalation | null }
/** The board the stall sweep writes: `replace` swaps the whole answer, keyed by run id. */
export interface StallEscalationBoard extends StallEscalationReader { replace(next: ReadonlyMap<number, RunStallEscalation>): void }

export function createStallEscalations(): StallEscalationBoard {
  let held: ReadonlyMap<number, RunStallEscalation> = new Map();
  return {
    replace(next) { held = new Map(next); },
    of(runId) { return held.get(runId) ?? null; },
  };
}

/** `stallEscalation` on every answer the heartbeat rides (`withWorkerSeen`): the runs frame, its cold start and the run routes.
 *  Stamped only while the run has not moved since: `lastMoveAt` a number no later than the escalation, or null (no move ever). */
export function withStallEscalation<R extends { readonly id: number; readonly lastMoveAt?: number | null }>(
  reader: StallEscalationReader, runs: readonly R[],
): (R & { readonly stallEscalation?: RunStallEscalation })[] {
  return runs.map((run) => {
    const e = reader.of(run.id);
    if (e === null || run.lastMoveAt === undefined || (run.lastMoveAt !== null && run.lastMoveAt > e.at)) return run;
    return { ...run, stallEscalation: e };
  });
}
