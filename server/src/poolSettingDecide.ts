// The pool doors' deciders (settings plan 2026-12-13, wave S4, Task 2; account pools design 2026-09-18 §5.4.2 and §5.5). L1, context
// C1: pure, no I/O. Lifted out of `POST /api/pools/accounts/:id` and `POST /api/projects/:project/pool` in `server.ts` so each door
// and its settings writer (`poolSettingWriters.ts`) decide with one rule: the body's shape and words, the two warnings, what a
// writer does with one change, and what a re-read must show before a write counts as applied.
//
// What stays out: the one-pool-per-account rule is the STORE's (`multi-pool-not-supported`, `CoordStore.setAccountPools`), so it
// is not spelled here; the project's `:project` segment goes through unvalidated, as the door says (`_ws_project_valid` on the
// box is the grammar).
import type { ProjectPoolWire } from '../../shared/api.js';
import type { AccountPoolWire } from '../../shared/poolrule.js';
import { ACCOUNT_ID_RE, POOL_NAME_RE, type Roster } from '../../shared/roster.js';
import { SETTINGS_CATALOGUE, type SettingEntry } from '../../shared/settingsCatalogue.js';
import { documentValue } from '../../shared/settingsDoc.js';
import { poolRostered } from './poolrule.js';

/** The catalogue entries the two writers write, found by their own paths: their defaults (`null`, untagged) are read by
 *  `documentValue`, never spelled here. */
export const ACCOUNT_POOL_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'accounts.<id>.pool')!;
export const PROJECT_POOL_ENTRY: SettingEntry = SETTINGS_CATALOGUE.find((e) => e.path === 'projects.<name>.pool')!;

// ── the doors' bodies ─────────────────────────────────────────────────────────────────────────────────────────────────

export type AccountPoolWord = 'bad-account-id' | 'bad-request' | 'bad-pool-name';
export type ProjectPoolWord = 'bad-request' | 'bad-pool-name';

const ACCOUNT_POOL_DETAIL: Readonly<Record<AccountPoolWord, string>> = {
  'bad-account-id': 'the account id is not on the roster grammar',
  'bad-request': 'the pools are a list of pool names',
  'bad-pool-name': 'a pool name is not on the pool name grammar',
};
const PROJECT_POOL_DETAIL: Readonly<Record<ProjectPoolWord, string>> = {
  'bad-request': 'the pool is a pool name or null',
  'bad-pool-name': 'the pool name is not on the pool name grammar',
};

export type AccountPoolBody =
  | { readonly ok: true; readonly pools: string[] }
  | { readonly ok: false; readonly word: AccountPoolWord; readonly detail: string };

/** A refusal in the door's word, with its detail from the door's table. Spelled `refused('<word>'` so the route census
 *  (`refusal-status.test.ts`' `DECIDER_WORD`) sees each word the doors send through `refuseRoute(reply, body.word)`. */
const refused = <W extends string>(word: W, details: Readonly<Record<W, string>>): { readonly ok: false; readonly word: W; readonly detail: string } =>
  ({ ok: false, word, detail: details[word] });

/** The account door's `:id`: on {@link ACCOUNT_ID_RE}, or `bad-account-id`. An id off the grammar poisons the pool-epoch
 *  document `ccd-pool-sync` renders (the whole document, not one row), so the check comes before the store is reached. */
export function decideAccountId(id: string): { readonly ok: true } | { readonly ok: false; readonly word: 'bad-account-id'; readonly detail: string } {
  return ACCOUNT_ID_RE.test(id) ? { ok: true } : { ok: false, word: 'bad-account-id', detail: ACCOUNT_POOL_DETAIL['bad-account-id'] };
}

/** The account door's body, `{pools: string[]}`: not a list of strings is `bad-request`, a name off `POOL_NAME_RE`
 *  `bad-pool-name`. A list of more than one is the STORE's refusal (`multi-pool-not-supported`), not this decider's. The caller
 *  has checked the id (`decideAccountId`). */
export function decideAccountPools(body: unknown): AccountPoolBody {
  const b = (body ?? {}) as { pools?: unknown };
  if (!Array.isArray(b.pools) || b.pools.some((p) => typeof p !== 'string')) return refused('bad-request', ACCOUNT_POOL_DETAIL);
  const pools = b.pools as string[];
  if (pools.some((p) => !POOL_NAME_RE.test(p))) return refused('bad-pool-name', ACCOUNT_POOL_DETAIL);
  return { ok: true, pools };
}

/** The whole account door's decision, in its order: the id, then the body. */
export function decideAccountPoolBody(id: string, body: unknown): AccountPoolBody {
  const i = decideAccountId(id);
  return i.ok ? decideAccountPools(body) : refused(i.word, ACCOUNT_POOL_DETAIL);
}

export type ProjectPoolBody =
  | { readonly ok: true; readonly pool: string | null }
  | { readonly ok: false; readonly word: ProjectPoolWord; readonly detail: string };


/** The project door's body, `{pool: string | null}`: neither a string nor null is `bad-request`, a string off `POOL_NAME_RE`
 *  `bad-pool-name`. `null` clears. */
export function decideProjectPoolBody(body: unknown): ProjectPoolBody {
  const b = (body ?? {}) as { pool?: unknown };
  if (b.pool !== null && typeof b.pool !== 'string') return refused('bad-request', PROJECT_POOL_DETAIL);
  if (b.pool !== null && !POOL_NAME_RE.test(b.pool)) return refused('bad-pool-name', PROJECT_POOL_DETAIL);
  return { ok: true, pool: b.pool };
}

// ── the warnings ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** A WARNING, never a refusal (O4): this box's `accounts.json` is one of two hand-owned copies and can lag the fleet's. */
export type AccountPoolWarning = 'unknown-account';
export type ProjectPoolWarning = 'unknown-pool';

/** The account door's warning: no rostered account carries the id. */
export function accountPoolWarning(roster: Pick<Roster, 'byId'>, id: string): AccountPoolWarning | null {
  return roster.byId.has(id) ? null : 'unknown-account';
}

/** The project door's warning: no rostered account carries the pool name (`poolRostered`, the one reader). Never on a clear. */
export function projectPoolWarning(roster: Roster, pool: string | null): ProjectPoolWarning | null {
  return pool !== null && !poolRostered(roster, pool) ? 'unknown-pool' : null;
}

/** The sentence each warning word carries on a settings line. */
export const POOL_WARNING_DETAIL: Readonly<Record<AccountPoolWarning | ProjectPoolWarning, string>> = {
  'unknown-account': 'no account on this box\'s accounts file carries that id',
  'unknown-pool': 'no account on this box\'s accounts file carries that pool name',
};

/** The pool the accounts file DECLARES for an account, `null` for none or for an id the roster does not have. */
export const declaredPoolOf = (roster: Pick<Roster, 'byId'>, id: string): string | null => roster.byId.get(id)?.pool ?? null;

/** The account writer's REFUSAL of a CLEAR over an account whose accounts file declares a pool: clearing removes the central edge
 *  only, and the resolved pool (central, then declared, then untagged) falls back to the declared one, so a clear can never reach
 *  none, and with a central edge to another pool it would move the account to the declared one, which is neither `from` nor `to`.
 *  Writing the declared pool's own name stays allowed: it sets the central edge. `null` when the change is not such a clear. */
export function accountPoolClearRefusal(to: unknown, declared: string | null): { readonly word: 'declared-pool'; readonly detail: string } | null {
  return to === null && declared !== null
    ? { word: 'declared-pool', detail: `the accounts file declares ${declared} for this account, so a clear cannot reach none; change it in the accounts file` }
    : null;
}

const warningLine = (word: AccountPoolWarning | ProjectPoolWarning): string => `${word}: ${POOL_WARNING_DETAIL[word]}`;

/** The account writer's `warning` for one line: `unknown-account` as the door says it. `null` when it does not hold. */
export function accountPoolLineWarning(roster: Pick<Roster, 'byId'>, id: string): string | null {
  const unknown = accountPoolWarning(roster, id);
  return unknown === null ? null : warningLine(unknown);
}

/** The project writer's `warning` for one line: `unknown-pool` as the door says it. */
export function projectPoolLineWarning(roster: Roster, to: string | null): string | null {
  const w = projectPoolWarning(roster, to);
  return w === null ? null : warningLine(w);
}

// ── the catalogue path's one variable segment ────────────────────────────────────────────────────────────────────────

const segmentOf = (path: string, prefix: string, suffix: string): string | null => {
  if (!path.startsWith(prefix) || !path.endsWith(suffix) || path.length <= prefix.length + suffix.length) return null;
  return path.slice(prefix.length, path.length - suffix.length);
};

/** `accounts.<id>.pool` as an instance: the account id between `accounts.` and the last `.pool`, or `null` for any other path. */
export const accountOfPoolPath = (path: string): string | null => segmentOf(path, 'accounts.', '.pool');

/** `projects.<name>.pool` as an instance: the project name between `projects.` and the last `.pool`, or `null`. */
export const projectOfPoolPath = (path: string): string | null => segmentOf(path, 'projects.', '.pool');

// ── what a writer reads and what it writes ────────────────────────────────────────────────────────────────────────────

/** A pool as the writer reads it: one name or none, or the reason it could not be read (never folded into none). */
export type PoolLive =
  | { readonly kind: 'measured'; readonly pool: string | null }
  | { readonly kind: 'unmeasured'; readonly why: string };

/** An account's RESOLVED pool (`resolvedAccountPool`: central, then declared) as one name or none. More than one name cannot be
 *  one document value, so it is unmeasured with its names. */
export function accountPoolLive(wire: AccountPoolWire): PoolLive {
  switch (wire.state) {
    case 'untagged': return { kind: 'measured', pool: null };
    case 'tagged':
      return wire.pools.length === 1 ? { kind: 'measured', pool: wire.pools[0] }
        : { kind: 'unmeasured', why: `the account reads ${wire.pools.length} pools (${wire.pools.join(', ')}), not one` };
    default: return { kind: 'unmeasured', why: `the account's pool reads ${wire.state}` };
  }
}

/** A project's tag as the writer reads it: `malformed` and `unreadable` are unmeasured, never untagged. */
export function projectPoolLive(wire: ProjectPoolWire): PoolLive {
  switch (wire.state) {
    case 'untagged': return { kind: 'measured', pool: null };
    case 'tagged': return { kind: 'measured', pool: wire.name };
    default: return { kind: 'unmeasured', why: `the project's pool tag reads ${wire.state}` };
  }
}

const spell = (pool: string | null): string => (pool === null ? 'none' : pool);

/** What the re-read after a write must show: the requested pool (`null`: none). `applied` only for that, `unmeasured` with what
 *  it read otherwise, so a writer never answers `applied` for a state it did not measure. */
export function poolProof(after: PoolLive, to: string | null): { readonly kind: 'applied' } | { readonly kind: 'unmeasured'; readonly why: string } {
  if (after.kind === 'unmeasured') return { kind: 'unmeasured', why: after.why };
  return after.pool === to ? { kind: 'applied' }
    : { kind: 'unmeasured', why: `the pool reads ${spell(after.pool)} after the write, not ${spell(to)}` };
}

/** What a settings writer does with one change (plan section 3, the writer contract): the door's body refusal, unchanged; a pool
 *  that could not be read `unmeasured`; a live pool that is not the change's `from` (`null`, the document's default, read by
 *  `documentValue`) `moved`; the live pool again `unchanged`; else the write. */
export type PoolWriteStop =
  | { readonly kind: 'refused'; readonly word: string; readonly detail: string }
  | { readonly kind: 'unmeasured'; readonly why: string }
  | { readonly kind: 'moved'; readonly detail: string }
  | { readonly kind: 'unchanged' };

export type AccountPoolWriteDecision = PoolWriteStop | { readonly kind: 'write'; readonly pools: string[] };
export type ProjectPoolWriteDecision = PoolWriteStop | { readonly kind: 'write'; readonly pool: string | null };

function decideAgainstLive(entry: SettingEntry, from: unknown, to: string | null, live: PoolLive): PoolWriteStop | null {
  if (live.kind === 'unmeasured') return { kind: 'unmeasured', why: live.why };
  if (documentValue(entry, from) !== live.pool) return { kind: 'moved', detail: `the pool is ${spell(live.pool)} now` };
  return live.pool === to ? { kind: 'unchanged' } : null;
}

/** The account writer's decision. `to` is a pool name or `null` (none), the document's one value; it is sent as the door's list
 *  of one or none. The caller has checked the id (`decideAccountId`). */
export function decideAccountPoolWrite(from: unknown, to: unknown, live: PoolLive, declared: string | null): AccountPoolWriteDecision {
  const body = decideAccountPools({ pools: typeof to === 'string' ? [to] : to === null ? [] : to });
  if (!body.ok) return { kind: 'refused', word: body.word, detail: body.detail };
  const clear = accountPoolClearRefusal(to, declared);
  if (clear !== null) return { kind: 'refused', ...clear };
  const stop = decideAgainstLive(ACCOUNT_POOL_ENTRY, from, body.pools[0] ?? null, live);
  return stop ?? { kind: 'write', pools: body.pools };
}

/** The project writer's decision, over the door's body `{pool: to}`. */
export function decideProjectPoolWrite(from: unknown, to: unknown, live: PoolLive): ProjectPoolWriteDecision {
  const body = decideProjectPoolBody({ pool: to });
  if (!body.ok) return { kind: 'refused', word: body.word, detail: body.detail };
  const stop = decideAgainstLive(PROJECT_POOL_ENTRY, from, body.pool, live);
  return stop ?? { kind: 'write', pool: body.pool };
}
