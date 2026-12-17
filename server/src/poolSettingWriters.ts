// The pool doors' acts and their settings writers (settings plan 2026-12-13, wave S4, Task 2): an account's pool
// (`POST /api/pools/accounts/:id`) and a project's pool tag (`POST /api/projects/:project/pool`). L4, context C1, beside the
// deciders it calls (`poolSettingDecide.ts`). Each act is lifted out of its route in `server.ts` as it was (the store write and the
// epoch read, the skew gate, the argv entry, the ccd run and the measured re-read), so the door and Apply write with one
// sequence. This file decides nothing a decider can: a route sends an act's answer as a reply, a writer maps it to a `WriteResult`.
//
// THE WRITERS (the settings writer contract, `settings/ports.ts`), one per catalogue entry. Each `check` is its door's body
// decider over the resolved value, with the door's warning as the line's `warning` (never a refusal); each asks no step-up, as
// neither door asks one; each `write` reads the live pool, asks the decider's `decide<Door>PoolWrite`, runs the act, then
// RE-MEASURES, and answers `applied` only for a pool it read back, `unmeasured` with what it read otherwise; it never throws.
// - The account's pool is the central edge in `coord.db`; the live value is the RESOLVED pool (`resolvedAccountPool`: central,
//   then declared, what Export shows). Every step is synchronous, so the moved check and the write have no `await` between them.
//   Clearing removes the central edge only, so an account whose roster entry declares a pool reads that pool after a clear: such a
//   clear is REFUSED (`declared-pool`) in the check and again in the write, which acts on nothing.
// - The project's pool is a file on the fleet box, written by a verb: the writer runs the door's act, whose optional `guard`
//   (the moved check) is asked on the act's OWN read of the tag, immediately before the verb, so no separate earlier read can
//   go stale (the scope sweep's act, `applyScopeSweep`, is the model).
import { withoutCcdRefusal } from '../../shared/ccd-refusal.js';
import type { ProjectPoolWire } from '../../shared/api.js';
import type { Roster } from '../../shared/roster.js';
import { CCD_ARGV, ccdCan } from './ccdargv.js';
import { safeCheck, safeWrite, valueOf } from './coord/coordSettingActs.js';
import type { PoolEdgeLog } from './coord/pooledgelog.js';
import type { CoordStore } from './coord/store.js';
import type { Deps } from './deps.js';
import type { FleetState } from './fleetstate.js';
import {
  ACCOUNT_POOL_ENTRY, PROJECT_POOL_ENTRY, accountOfPoolPath, accountPoolClearRefusal, accountPoolLineWarning, accountPoolLive, declaredPoolOf,
  decideAccountId, decideAccountPoolBody,
  decideAccountPoolWrite, decideProjectPoolBody, decideProjectPoolWrite, poolProof, projectOfPoolPath, projectPoolLineWarning, projectPoolLive,
  type PoolWriteStop,
} from './poolSettingDecide.js';
import { resolvedAccountPool } from './poolrule.js';
import type { OwnerCheck, SettingWriter } from './settings/ports.js';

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

/** What the account pool writer reads: the store with its central edges, the journal, and the roster (read when asked). */
export interface AccountPoolWriterDeps {
  readonly coord: Pick<CoordStore, 'setAccountPools' | 'poolEpoch' | 'accountPoolEdges'> | undefined;
  readonly poolEdgeLog: PoolEdgeLog | undefined;
  readonly cfg: { readonly roster: Roster };
}

/** The door's 501 for a server built with no store or no journal, in the door's word. */
const NOT_CONFIGURED = { word: 'not-configured', detail: 'this server has no coordination store or pool journal' } as const;

/** The check's answer with the line's warning: a refusal, a warning, or neither. A read that threw is a warning on the line (the
 *  write then answers for itself), as `safeCheck` says. */
const checkWithWarning = async (run: () => Promise<OwnerCheck>): Promise<OwnerCheck> => {
  let out: OwnerCheck = { refusal: null, warning: null };
  const r = await safeCheck(async () => { out = await run(); return out.refusal; });
  return r.warning !== null ? r : out;
};

const notAnAccountPath = { word: 'bad-request', detail: 'the path names no account' } as const;

function accountPoolWriter(deps: AccountPoolWriterDeps): SettingWriter {
  const liveOf = (coord: NonNullable<AccountPoolWriterDeps['coord']>, id: string) =>
    accountPoolLive(resolvedAccountPool(id, deps.cfg.roster.byId.get(id), coord.accountPoolEdges()));
  return {
    check: (c) => checkWithWarning(async () => {
      if (deps.coord === undefined || deps.poolEdgeLog === undefined) return { refusal: NOT_CONFIGURED, warning: null };
      const id = accountOfPoolPath(c.path);
      if (id === null) return { refusal: notAnAccountPath, warning: null };
      const to = valueOf(c.to);
      const d = decideAccountPoolBody(id, { pools: typeof to === 'string' ? [to] : to === null ? [] : to });
      if (!d.ok) return { refusal: { word: d.word, detail: d.detail }, warning: null };
      const clear = accountPoolClearRefusal(to, declaredPoolOf(deps.cfg.roster, id));
      if (clear !== null) return { refusal: clear, warning: null };
      return { refusal: null, warning: accountPoolLineWarning(deps.cfg.roster, id) };
    }),
    stepUp: () => false,
    write: (c) => safeWrite(async () => {
      const coord = deps.coord;
      const log = deps.poolEdgeLog;
      if (coord === undefined || log === undefined) return { kind: 'refused', ...NOT_CONFIGURED };
      const id = accountOfPoolPath(c.path);
      if (id === null) return { kind: 'refused', ...notAnAccountPath };
      const idOk = decideAccountId(id);
      if (!idOk.ok) return { kind: 'refused', word: idOk.word, detail: idOk.detail };
      const to = valueOf(c.to);
      // The live pool, the decision and the write stand on one synchronous run: no `await` between the moved check and the store.
      const d = decideAccountPoolWrite(c.from, to, liveOf(coord, id), declaredPoolOf(deps.cfg.roster, id));
      if (d.kind !== 'write') return d;
      const w = applyAccountPools({ coord, poolEdgeLog: log }, id, d.pools);
      if (!w.ok) return { kind: 'refused', word: w.error, detail: w.error };
      return poolProof(liveOf(coord, id), to as string | null);
    }),
  };
}

// ── a project's pool ───────────────────────────────────────────────────────────────────────────────────────────────────

/** What the project pool act reads and runs: the one reader of a project's tag, the one path to `ccd` and the fleet box's caps. */
export interface ProjectPoolActDeps {
  /** One project's pool tag, MEASURED: a fresh listing and one read (`readProjectPools` and `poolFor`, within the route's
   *  `PROJECT_POOLS_REQUEST_BUDGET_MS`), as `server.ts` builds it for the door. A port declared here by its consumer, so this
   *  file keeps no copy of the budget or of the registry's layout. */
  readonly readPool: (project: string) => Promise<ProjectPoolWire>;
  /** The ONLY path to `ccd` (`Deps.runCcd`). */
  readonly runCcd: Deps['runCcd'];
  /** The fleet box's measured `ccd caps`, read when asked, never held. */
  readonly fleetState: () => Pick<FleetState, 'ccdVerbs'> | undefined;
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
    const stop = guard(await deps.readPool(project));
    if (stop !== null) return { kind: 'guarded', stop };
  }
  const res = await deps.runCcd(argv);
  if (!res.ok) return { kind: 'failed', stderr: withoutCcdRefusal(res.stderr) };
  return { kind: 'applied', pool: await deps.readPool(project) };
}

const notAProjectPath = { word: 'bad-request', detail: 'the path names no project' } as const;

/** What the project pool writer reads: the act's, and the roster (read when asked) for the `unknown-pool` warning. */
export type ProjectPoolWriterDeps = ProjectPoolActDeps & { readonly cfg: { readonly roster: Roster } };

function projectPoolWriter(deps: ProjectPoolWriterDeps): SettingWriter {
  return {
    check: (c) => checkWithWarning(async () => {
      if (projectOfPoolPath(c.path) === null) return { refusal: notAProjectPath, warning: null };
      const to = valueOf(c.to);
      const d = decideProjectPoolBody({ pool: to });
      if (!d.ok) return { refusal: { word: d.word, detail: d.detail }, warning: null };
      if (!ccdCan(deps.fleetState(), d.pool === null ? 'projectPoolClear' : 'projectPoolSet')) {
        return { refusal: { word: 'unsupported', detail: 'unsupported' }, warning: null };
      }
      return { refusal: null, warning: projectPoolLineWarning(deps.cfg.roster, d.pool) };
    }),
    stepUp: () => false,
    write: (c) => safeWrite(async () => {
      const project = projectOfPoolPath(c.path);
      if (project === null) return { kind: 'refused', ...notAProjectPath };
      const to = valueOf(c.to);
      // The body's shape is refused before any I/O; the act reads the tag once and asks the guard on that read, right before the verb.
      const body = decideProjectPoolBody({ pool: to });
      if (!body.ok) return { kind: 'refused', word: body.word, detail: body.detail };
      const r = await applyProjectPool(deps, project, body.pool, (before) => {
        const d = decideProjectPoolWrite(c.from, to, projectPoolLive(before));
        return d.kind === 'write' ? null : d;
      });
      if (r.kind === 'guarded') return r.stop;
      if (r.kind === 'unsupported') return { kind: 'refused', word: 'unsupported', detail: 'unsupported' };
      if (r.kind === 'failed') return { kind: 'refused', word: 'fleetFailed', detail: r.stderr === '' ? 'fleetFailed' : r.stderr };
      return poolProof(projectPoolLive(r.pool), body.pool);
    }),
  };
}

// ── the factory ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Everything the two pool writers read and write: one set, handed by the composition root from the deps its two doors use. */
export type PoolSettingWriterDeps = AccountPoolWriterDeps & ProjectPoolWriterDeps;

/** Both writers, by their catalogue entries' own paths (`accounts.<id>.pool`, `projects.<name>.pool`). */
export function poolSettingWriters(deps: PoolSettingWriterDeps): ReadonlyMap<string, SettingWriter> {
  return new Map<string, SettingWriter>([
    [ACCOUNT_POOL_ENTRY.path, accountPoolWriter(deps)],
    [PROJECT_POOL_ENTRY.path, projectPoolWriter(deps)],
  ]);
}
