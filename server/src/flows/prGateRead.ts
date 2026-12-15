// The PR-state gate's read of one session (Kit wave 16, final review M1). Ring: L1, context Coordination (C5): pure, no I/O.
// `routes.ts` (L4) reads the registry and the watcher's PR sweep and hands the result here; this decides which of the gate's
// four answers it is, so a standing state is never folded into a failed read (no overloaded null at a seam).
import type { PrPhase } from '../../../shared/api.js';
import type { PrGateRead } from '../../../shared/flows.js';

/** What the registry read of one session came to, with the session's PR reading when the row was found. `found` with `pr`
 *  null is a session with no PR (a main checkout); the other kinds are `registry.ts#SingleRead`'s. */
export type SessionPrSource =
  | { kind: 'found'; pr: { phase: PrPhase; number: number | null } | null }
  | { kind: 'absent' | 'bad-id' | 'unlistable' | 'unmeasurable' };

export function prGateReadOf(sessionId: string, src: SessionPrSource): PrGateRead {
  switch (src.kind) {
    case 'found':
      return src.pr === null
        ? { kind: 'standing', detail: `session ${sessionId} has no PR: it is a main checkout, or has not opened one` }
        : { kind: 'measured', phase: src.pr.phase, number: src.pr.number };
    case 'absent':
      return { kind: 'standing', detail: `session ${sessionId} is not in the registry` };
    case 'bad-id':
      return { kind: 'standing', detail: `${sessionId} is not a session id the registry can hold` };
    default:
      return { kind: 'unreadable', detail: `the registry row of ${sessionId} could not be read (${src.kind})` };
  }
}
