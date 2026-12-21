// The facts a request tap is decided from (Overlord W2, plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-operator-request-doors.md
// section 1 OD2 "What raced the tap", section 4 "The facts, and where they are read", Task 2). Ring L3 (an adapter: reads), context C5
// (Coordination). It COMPOSES the two stores' own readers, `movesOf` (the request store) and `actById` (the act store), and names
// neither table in SQL of its own, so each table keeps its one SQL owner. It decides nothing: `operatorRequestTaps.ts` (L1) does.
//
// WHAT RACED THE TAP. A move above the tap's revision that carries an act, WHATEVER its actor (an Overlord drop, a server
// close-unowned and a server relay-held all count), when that act is settled and has no outcome yet: the operator is tapping on a
// card the Overlord already acted on. No act text is read. An unreadable move list or act is `unmeasured`, never an empty answer.
import { ACT_SETTLED_STATES } from '../../../shared/overlordActs.js';
import { actById } from './overlordActsStore.js';
import { movesOf, ownerAcknowledgedOf, type RequestMoveRow } from './overlordRequestStore.js';
import type { RacedAct, TapFacts } from './operatorRequestTaps.js';

export type TapFactsRead =
  | { readonly kind: 'measured'; readonly facts: TapFacts }
  | { readonly kind: 'unmeasured'; readonly why: string };

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The handle, named through the store's own reader: this file composes two readers and holds no handle of its own. */
type Db = Parameters<typeof movesOf>[0];

/** Inside the door's transaction: the facts of request `id` for a tap that read it at `revision`. */
export function tapFactsOf(db: Db, id: number, revision: number): TapFactsRead {
  let moves: readonly RequestMoveRow[];
  try { moves = movesOf(db, id); } catch (e) { return { kind: 'unmeasured', why: errText(e) }; }
  const last = moves.at(-1);
  const raced = new Map<number, RacedAct>();
  for (const m of moves) {
    if (m.actId === null || m.revision <= revision) continue;
    const act = actById(db, m.actId);
    if (act.kind === 'unmeasured') return { kind: 'unmeasured', why: act.why };
    const row = act.value;
    if (row === 'absent') continue;
    if (!ACT_SETTLED_STATES.some((s) => s === row.state) || row.outcome !== null) continue;
    // One entry per act, in the order of its first move row, with the newest move's state.
    raced.set(m.actId, { actId: m.actId, toState: m.toState });
  }
  return {
    kind: 'measured',
    facts: {
      // the move writer's own test, never a second copy of it
      ownerAcknowledged: ownerAcknowledgedOf(moves),
      lastMove: last === undefined ? null : { move: last.move, actorKind: last.actorKind },
      raced: [...raced.values()],
    },
  };
}
