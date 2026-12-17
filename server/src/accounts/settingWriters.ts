// The account doors' acts (settings plan 2026-12-13, wave S4, Task 2). L4, context C1, beside the decider they call
// (`rosterFactsDecide.ts`): each act is lifted out of its route in `routes.ts`, the op run, the route's reading of its answer
// and the `account_events` audit row as they were, so the door and Apply write with one sequence. This file decides nothing a
// decider can: a route turns an act's outcome into a reply.
//
// The acts:
//  - `applyAccountSwitch`: `POST /api/accounts/:id/check`, `/enable` and `/disable` (`ccrc account check|enable|disable`): the
//    op, `routeOutcomeOf`'s reading of it, and one audit row.
//  - `applyRosterFacts`: `POST /api/accounts/:id/set`: the op with the stated account on stdin (its bytes zeroed once the op
//    answered), `routeOutcomeOf`'s reading of it, and one audit row.
import type { AccountSub } from '../../../shared/api.js';
import type { ProviderId } from '../../../shared/providers.js';
import type { AccountActor, AccountAudit, AccountEventInput } from './audit.js';
import type { AccountOpResult, AccountOps } from './ops.js';
import { routeOutcomeOf, type RouteOutcome } from './routes.js';

/** What the acts run and record: the one `AccountOps` arm (the reconciling wrapper), the audit writer and the fleet node's id.
 *  `AccountRouteDeps` holds all three, so a route hands its own. */
export interface AccountActDeps {
  readonly ops: Pick<AccountOps, 'run'>;
  readonly audit?: Pick<AccountAudit, 'write'>;
  /** The node-id of the fleet the act ran against, or null when it is not known. */
  readonly fleetIdentity: () => string | null;
}

/** The lane an act touches, for its audit row: its provider (null when the roster names none). */
export interface AccountActLane { readonly provider: ProviderId | null }

/** One run, and the route's reading of it. */
export interface AccountSwitchRun { readonly ran: AccountOpResult; readonly outcome: RouteOutcome }

/** One audit row's outcome and code, off a route outcome. */
const endedOf = (o: RouteOutcome): Pick<AccountEventInput, 'outcome' | 'code'> =>
  o.kind === 'ok' ? { outcome: 'ok' } : { outcome: o.audit, code: o.word };

/** `POST /api/accounts/:id/check`, `/enable` and `/disable`'s act: `ccrc account <sub>` through the ops port, its reading, and
 *  one `account_events` row naming the act, the lane, its provider, how it ended, the node and the actor. The answer's `ran`
 *  is returned for `check`, whose route reads the verb's own measurement off it. */
export async function applyAccountSwitch(
  deps: AccountActDeps, sub: Extract<AccountSub, 'check' | 'enable' | 'disable'>, id: string, lane: AccountActLane, actor: AccountActor,
): Promise<AccountSwitchRun> {
  const ran = await deps.ops.run(sub, id, {});
  const outcome = routeOutcomeOf(ran);
  deps.audit?.write({
    act: sub, laneId: id, provider: lane.provider, ...endedOf(outcome), fleetIdentity: deps.fleetIdentity(), actor,
  });
  return { ran, outcome };
}

/** `POST /api/accounts/:id/set`'s act, over a body the decider let through: `ccrc account set` with `fields`, the stated
 *  account (when the body named one) on stdin and zeroed once the op answered, the route's reading of the answer, and one
 *  `account_events` row. */
export async function applyRosterFacts(
  deps: AccountActDeps, id: string, lane: AccountActLane, fields: Readonly<Record<string, string>>, stated: string | undefined, actor: AccountActor,
): Promise<RouteOutcome> {
  const bytes = stated === undefined ? undefined : Buffer.from(stated, 'utf8');
  let ran: AccountOpResult;
  try { ran = await deps.ops.run('set', id, fields, bytes); } finally { bytes?.fill(0); }
  const outcome = routeOutcomeOf(ran);
  deps.audit?.write({ act: 'set', laneId: id, provider: lane.provider, ...endedOf(outcome), fleetIdentity: deps.fleetIdentity(), actor });
  return outcome;
}
