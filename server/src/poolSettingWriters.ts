// The pool doors' acts and their settings writers (settings plan 2026-12-13, wave S4, Task 2): an account's pool
// (`POST /api/pools/accounts/:id`) and a project's pool tag (`POST /api/projects/:project/pool`). L4, context C1, beside the
// deciders it calls (`poolSettingDecide.ts`). Each act is lifted out of its route in `server.ts` as it was (the store write and the
// epoch read, the skew gate, the argv entry, the ccd run and the measured re-read), so the door and Apply write with one
// sequence. This file decides nothing a decider can: a route sends an act's answer as a reply, a writer maps it to a `WriteResult`.
import { withoutCcdRefusal } from '../../shared/ccd-refusal.js';
import type { ProjectPoolWire } from '../../shared/api.js';
import { CCD_ARGV, ccdCan } from './ccdargv.js';
import type { CcrcConfig } from './config.js';
import type { PoolEdgeLog } from './coord/pooledgelog.js';
import type { CoordStore } from './coord/store.js';
import type { Deps } from './deps.js';
import type { FleetState } from './fleetstate.js';
import type { FleetIO } from './io.js';
import type { PoolWriteStop } from './poolSettingDecide.js';
import { poolFor, readProjectPools } from './pools.js';

// ── an account's pool ──────────────────────────────────────────────────────────────────────────────────────────────────

/** What the account pool act reads and writes: the store's one writer, its epoch, and the journal the write appends to inside its
 *  transaction. */
export interface AccountPoolActDeps {
  readonly coord: Pick<CoordStore, 'setAccountPools' | 'poolEpoch'>;
  readonly poolEdgeLog: PoolEdgeLog;
}

export type AccountPoolsApply =
  | { readonly ok: true; readonly epoch: number }
  | { readonly ok: false; readonly error: string; readonly pools: readonly string[] };

/** `POST /api/pools/accounts/:id`'s write, over a body the decider let through: the store's one writer
 *  (`CoordStore.setAccountPools`), its result BOUND and discriminated on `.ok`, then the epoch read after the write. The one-pool
 *  rule is the store's (`multi-pool-not-supported`), answered here as the store says it.
 *
 *  THE OBLIGATION THE TYPE SYSTEM WILL NOT ENFORCE (`store.ts#setAccountPools`): the result MUST be bound and its `.ok`
 *  discriminated before any effect is drawn from it. Discarding the call compiles clean and silent, and a refusal would then read
 *  as a success. `addedBy` is NULL here and that is a real answer, not a gap: there is no session-id accessor on an armed request,
 *  and identity on this fleet is attribution, never authentication. A later wave that wants a name must add a reader, not guess one. */
export function applyAccountPools(deps: AccountPoolActDeps, id: string, pools: readonly string[]): AccountPoolsApply {
  const written = deps.coord.setAccountPools({ accountId: id, pools, addedBy: null }, deps.poolEdgeLog);
  if (!written.ok) return { ok: false, error: written.error, pools: written.pools };
  return { ok: true, epoch: deps.coord.poolEpoch().epoch };
}

// ── a project's pool ───────────────────────────────────────────────────────────────────────────────────────────────────

/** What the project pool act reads and runs: the registry's pool tags, the one path to `ccd` and the fleet box's caps. */
export interface ProjectPoolActDeps {
  readonly io: FleetIO;
  readonly cfg: CcrcConfig;
  /** The ONLY path to `ccd` (`Deps.runCcd`). */
  readonly runCcd: Deps['runCcd'];
  /** The fleet box's measured `ccd caps`, read when asked, never held. */
  readonly fleetState: () => Pick<FleetState, 'ccdVerbs'> | undefined;
  /** The bound on the tag's re-read (`PROJECT_POOLS_REQUEST_BUDGET_MS`, the route's own). */
  readonly requestBudgetMs: number;
}

export type ProjectPoolApply =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'failed'; readonly stderr: string }
  | { readonly kind: 'applied'; readonly pool: ProjectPoolWire };

/** What the writer's guard found on the tag the verb was about to change: `unmeasured`, `moved`, `unchanged` or a refusal. */
export type ProjectPoolStop = PoolWriteStop;

/** The writer's guard, asked on the act's own read of the tag immediately before the verb runs, with no `await` between: a stop,
 *  or `null` to run it. */
export type ProjectPoolGuard = (before: ProjectPoolWire) => ProjectPoolStop | null;

export type ProjectPoolApplyGuarded = ProjectPoolApply | { readonly kind: 'guarded'; readonly stop: ProjectPoolStop };

/** One project's pool tag, read from the registry listing and the tag file (`readProjectPools`, the route's one reader) within
 *  the request budget. */
const readProjectPool = async (deps: ProjectPoolActDeps, project: string): Promise<ProjectPoolWire> => poolFor(await readProjectPools(
  deps.io,
  deps.cfg,
  (timeoutMs, signal) => deps.io.readdir(deps.cfg.registryDir, timeoutMs, signal),
  deps.requestBudgetMs,
), project);

/** `POST /api/projects/:project/pool`'s act, over a body the decider let through (`pool` is a name, or `null` to clear): the skew
 *  gate (`unsupported` for a box whose `ccd caps` lacks the verb), `ccd project-pool` through the agent's whitelist (the ternary
 *  picks the argv ENTRY, both spellings being enumerated by `whitelist-subset.test.ts`), a failure's stripped stderr, and the
 *  MEASURED re-read of the tag, a fresh listing and one read. The settings writer passes a `guard` (its moved check): the act then
 *  reads the tag first and asks it on that read, right before the verb. `:project` goes through unvalidated, as the door says. */
export function applyProjectPool(deps: ProjectPoolActDeps, project: string, pool: string | null): Promise<ProjectPoolApply>;
export function applyProjectPool(deps: ProjectPoolActDeps, project: string, pool: string | null, guard: ProjectPoolGuard): Promise<ProjectPoolApplyGuarded>;
export async function applyProjectPool(
  deps: ProjectPoolActDeps, project: string, pool: string | null, guard?: ProjectPoolGuard,
): Promise<ProjectPoolApplyGuarded> {
  const argv = pool === null
    ? CCD_ARGV.projectPoolClear(project)
    : CCD_ARGV.projectPoolSet(project, pool);
  if (!ccdCan(deps.fleetState(), pool === null ? 'projectPoolClear' : 'projectPoolSet')) return { kind: 'unsupported' };
  if (guard !== undefined) {
    const stop = guard(await readProjectPool(deps, project));
    if (stop !== null) return { kind: 'guarded', stop };
  }
  const res = await deps.runCcd(argv);
  if (!res.ok) return { kind: 'failed', stderr: withoutCcdRefusal(res.stderr) };
  return { kind: 'applied', pool: await readProjectPool(deps, project) };
}
