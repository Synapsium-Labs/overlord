// The account doors' acts and their settings writers (settings plan 2026-12-13, wave S4, Task 2). L4, context C1, beside the
// deciders they call (`rosterFactsDecide.ts`): each act is lifted out of its route in `routes.ts`, the op run, the route's
// reading of its answer and the `account_events` audit row as they were, so the door and Apply write with one sequence. This
// file decides nothing a decider can: a route turns an act's outcome into a reply, a writer maps it to a `WriteResult`.
//
// The acts:
//  - `applyAccountSwitch`: `POST /api/accounts/:id/check`, `/enable` and `/disable` (`ccrc account check|enable|disable`): the
//    op, `routeOutcomeOf`'s reading of it, and one audit row. The settings writer passes a `guard` (its moved check), asked on
//    the act's own registry listing immediately before the op.
//  - `applyRosterFacts`: `POST /api/accounts/:id/set`: the op with the stated account on stdin (its bytes zeroed once the op
//    answered), `routeOutcomeOf`'s reading of it, and one audit row.
//
// THE WRITERS (the settings writer contract, `settings/ports.ts`), one per catalogue entry, `accountSettingWriters`:
//  - `accounts.<id>.enabled` goes through the `enable` and `disable` verbs, which decide on the box; its `check` asks nothing of
//    the box, only what the door refuses with no body (the account gate's cap, an off-grammar id, an id the roster lacks).
//  - `accounts.<id>.costliestClassIncluded` goes through `set` as `fableBilling` (`included` or `credits`); it asks the door's
//    step-up for a widening fact (`factsChangeWidens`).
// Each `write` answers `applied` only for a state it RE-MEASURED (the kill switch's marker in a fresh registry listing, the
// roster the op's answer reloaded), `unmeasured` with a why otherwise, and `refused` with the door's own word for a refusal the
// box decided (`last-enabled-home`, `not-ready`, `lane-busy`, …). The audit row's actor is the account gate's operator, read back
// from the recorded actor by `accountActorOf`.
import { ACCOUNT_CAPS, type AccountSub } from '../../../shared/api.js';
import type { ProviderId } from '../../../shared/providers.js';
import { ACCOUNT_ID_RE } from '../../../shared/roster.js';
import { factsChangeWidens } from '../../../shared/rosterFacts.js';
import { isAccountGateOperator } from '../auth/attributionIdentity.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import { capSupported } from '../ccdargv.js';
import type { CcrcConfig } from '../config.js';
import { safeCheck, safeWrite, valueOf } from '../coord/coordSettingActs.js';
import type { FleetState } from '../fleetstate.js';
import type { FleetIO, MeasuredDirectoryRead } from '../io.js';
import { disabledLanesOf } from '../limits.js';
import type { SettingWriter, WriteResult } from '../settings/ports.js';
import { actorOf, type AccountActor, type AccountAudit, type AccountEventInput } from './audit.js';
import type { AccountOpResult, AccountOps } from './ops.js';
import {
  ACCOUNT_COSTLIEST_ENTRY, ACCOUNT_ENABLED_ENTRY, costliestClassOf, decideAccountEnabledBody, decideAccountEnabledWrite, decideCostliestBody, decideCostliestWrite,
  decideRosterFactsSet, fableBillingOf, type AccountEnabledNow, type AccountWriteDecision,
} from './rosterFactsDecide.js';
import { routeOutcomeOf, type RouteOutcome } from './opOutcome.js';
import type { AccountRouteDeps } from './routes.js';

// ── the acts ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** What the acts run and record: the one `AccountOps` arm (the reconciling wrapper), the audit writer and the fleet node's id.
 *  `AccountRouteDeps` holds all three, so a route hands its own. */
export interface AccountActDeps {
  readonly ops: Pick<AccountOps, 'run'>;
  readonly audit?: Pick<AccountAudit, 'write'>;
  /** The node-id of the fleet the act ran against, or null when it is not known. */
  readonly fleetIdentity: () => string | null;
}

/** What the guarded switch act lists: the registry, once, for the guard. */
export interface AccountSwitchGuardDeps extends AccountActDeps {
  readonly io: Pick<FleetIO, 'readdirMeasured'>;
  readonly registryDir: string;
}

/** The lane an act touches, for its audit row: its provider (null when the roster names none). */
export interface AccountActLane { readonly provider: ProviderId | null }

/** One run, and the route's reading of it. */
export interface AccountSwitchRun { readonly ran: AccountOpResult; readonly outcome: RouteOutcome }

/** What the writer's guard found on the listing the verb was about to be run over: `unmeasured`, `moved`, `unchanged` or a refusal. */
export type AccountSwitchStop = Exclude<AccountWriteDecision<unknown>, { readonly kind: 'write' }>;

/** The writer's guard, asked on the act's own listing immediately before the op, with no `await` between: a stop, or `null` to
 *  run it. A change between two listings is never one the guard decided on. */
export type AccountSwitchGuard = (before: AccountEnabledNow) => AccountSwitchStop | null;

/** One account's kill switch in a registry listing: `<id>-disabled` present is off (`disabledLanesOf`, the one narrowing), and a
 *  listing that failed is not measured, never "on". */
export const enabledNowOf = (read: MeasuredDirectoryRead, id: string): AccountEnabledNow =>
  !read.ok ? 'unmeasured' : disabledLanesOf(read.entries).has(id) ? 'off' : 'on';

/** One audit row's outcome and code, off a route outcome. */
const endedOf = (o: RouteOutcome): Pick<AccountEventInput, 'outcome' | 'code'> =>
  o.kind === 'ok' ? { outcome: 'ok' } : { outcome: o.audit, code: o.word };

/** `POST /api/accounts/:id/check`, `/enable` and `/disable`'s act: `ccrc account <sub>` through the ops port, its reading, and
 *  one `account_events` row naming the act, the lane, its provider, how it ended, the node and the actor. The answer's `ran`
 *  is returned for `check`, whose route reads the verb's own measurement off it. With a `guard` (the settings writer's moved
 *  check), the act lists the registry once and asks it on that listing right before the op; a stop runs nothing and writes no row. */
export function applyAccountSwitch(
  deps: AccountActDeps, sub: Extract<AccountSub, 'check' | 'enable' | 'disable'>, id: string, lane: AccountActLane, actor: AccountActor,
): Promise<AccountSwitchRun>;
export function applyAccountSwitch(
  deps: AccountSwitchGuardDeps, sub: Extract<AccountSub, 'check' | 'enable' | 'disable'>, id: string, lane: AccountActLane, actor: AccountActor,
  guard: AccountSwitchGuard,
): Promise<AccountSwitchRun | { readonly guarded: AccountSwitchStop }>;
export async function applyAccountSwitch(
  deps: AccountActDeps | AccountSwitchGuardDeps, sub: Extract<AccountSub, 'check' | 'enable' | 'disable'>, id: string, lane: AccountActLane,
  actor: AccountActor, guard?: AccountSwitchGuard,
): Promise<AccountSwitchRun | { readonly guarded: AccountSwitchStop }> {
  if (guard !== undefined) {
    const g = deps as AccountSwitchGuardDeps;
    const stop = guard(enabledNowOf(await g.io.readdirMeasured(g.registryDir), id));
    if (stop !== null) return { guarded: stop };
  }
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

// ── the writers ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Everything the two writers read and run. `cfg` is the live config object, never a copy of its roster: the op's answer
 *  reloads `cfg.roster` (`config.ts#reloadRoster`), and the writer's re-measure reads it after the op. */
export interface AccountSettingWriterDeps extends AccountActDeps {
  /** The roster's lane by id (null for an id the roster does not hold): the server's own, as the routes' (`AccountRouteDeps`). */
  readonly laneOf: AccountRouteDeps['laneOf'];
  readonly cfg: Pick<CcrcConfig, 'roster' | 'registryDir'>;
  /** The registry listing (measured): the kill switch's marker lives there. */
  readonly io: Pick<FleetIO, 'readdirMeasured'>;
  /** The fleet box's measured state, for the account gate's cap. */
  readonly fleetState: () => FleetState | undefined;
}

/** The account id a concrete change path names: the segment between `accounts.` and the last `.` (an id has no dot,
 *  `ACCOUNT_ID_RE`), or `null` for a path of another shape. */
export function accountIdOfPath(path: string): string | null {
  const head = 'accounts.';
  const last = path.lastIndexOf('.');
  if (!path.startsWith(head) || last < head.length) return null;
  return path.slice(head.length, last);
}

/** The account gate's actor for the audit row, read back from the recorded actor Apply minted from it
 *  (`callerIdentity.operator`): its subject is `String(accountActor)`, `<label> <8 hex>`, so the label is everything before the
 *  LAST space and the hash the 8 hex after it. `null` for an actor that is not an operator or whose subject is not that shape. */
export function accountActorOf(actor: RecordedActor): AccountActor | null {
  // The gate's mint only: the console's sign-in mint is an `operator` too (issuer `session-cookie`, subject `device:<label>`),
  // and a device labelled `phone 1a2b3c4d` would otherwise be read back as label `device:phone`.
  if (!isAccountGateOperator(actor)) return null;
  const at = actor.subject.lastIndexOf(' ');
  const hash = actor.subject.slice(at + 1);
  if (at <= 0 || !/^[0-9a-f]{8}$/.test(hash)) return null;
  return actorOf(actor.subject.slice(0, at), hash);
}

const NOT_GATE_OPERATOR = 'the actor is not the account gate\'s operator, so no account act is attributed to it';

/** A refusal's detail: the route word, and any reason or fact the verb named beside it. */
const refusalDetail = (o: Extract<RouteOutcome, { kind: 'refuse' }>): string => {
  const parts = Object.entries(o.extra).map(([k, v]) => `${k} ${typeof v === 'object' ? v.join(', ') : String(v)}`);
  return parts.length === 0 ? o.word : `${o.word} (${parts.join('; ')})`;
};

/** An act's refusal as a writer's answer: an outcome the box may have changed is `unmeasured`, every other word is the door's own. */
const writeResultOfRefusal = (o: Extract<RouteOutcome, { kind: 'refuse' }>): WriteResult =>
  o.word === 'outcome-unknown'
    ? { kind: 'unmeasured', why: 'the box may have acted and its answer was lost; the account was reconciled, and the setting is not re-measured here' }
    : { kind: 'refused', word: o.word, detail: refusalDetail(o) };

/** What the account gate asks of the lane before the op, with no body (its order: the cap, then the id, then the roster). */
function doorRefusal(deps: AccountSettingWriterDeps, id: string | null): { word: string; detail: string } | null {
  if (!capSupported(deps.fleetState(), ACCOUNT_CAPS[0])) return { word: 'unsupported', detail: 'unsupported' };
  if (id === null || !ACCOUNT_ID_RE.test(id)) return { word: 'bad-account-id', detail: 'bad-account-id' };
  if (deps.laneOf(id) === null) return { word: 'not-found', detail: 'not-found' };
  return null;
}

/** `accounts.<id>.enabled`: through `enable` and `disable`. */
function enabledWriter(deps: AccountSettingWriterDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const refusal = doorRefusal(deps, accountIdOfPath(c.path));
      if (refusal !== null) return refusal;
      const b = decideAccountEnabledBody(valueOf(c.to));
      return b.ok ? null : { word: b.word, detail: b.detail };
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async (): Promise<WriteResult> => {
      const to = valueOf(c.to);
      const body = decideAccountEnabledBody(to);
      if (!body.ok) return { kind: 'refused', word: body.word, detail: body.detail };
      const id = accountIdOfPath(c.path);
      const refusal = doorRefusal(deps, id);
      if (refusal !== null) return { kind: 'refused', ...refusal };
      const lane = deps.laneOf(id!)!;
      const by = accountActorOf(actor);
      if (by === null) return { kind: 'unmeasured', why: NOT_GATE_OPERATOR };
      // The moved check on a fresh listing; the act lists again and asks the guard on ITS listing, right before the op.
      const decide = (before: AccountEnabledNow): AccountWriteDecision<{ readonly enable: boolean }> =>
        decideAccountEnabledWrite(c.from, to, before);
      const d = decide(enabledNowOf(await deps.io.readdirMeasured(deps.cfg.registryDir), id!));
      if (d.kind !== 'write') return d;
      const r = await applyAccountSwitch(
        { ...deps, registryDir: deps.cfg.registryDir }, d.write.enable ? 'enable' : 'disable', id!, lane, by,
        (before) => { const g = decide(before); return g.kind === 'write' ? null : g; },
      );
      if ('guarded' in r) return r.guarded;
      if (r.outcome.kind === 'refuse') return writeResultOfRefusal(r.outcome);
      const requested: AccountEnabledNow = d.write.enable ? 'on' : 'off';
      const after = enabledNowOf(await deps.io.readdirMeasured(deps.cfg.registryDir), id!);
      if (after === requested) return { kind: 'applied' };
      return { kind: 'unmeasured', why: after === 'unmeasured'
        ? 'the registry could not be listed after the verb ran, so the kill switch is not re-measured'
        : `the kill switch reads ${after} after the verb ran, not ${requested}` };
    }),
  };
}

/** `accounts.<id>.costliestClassIncluded`: through `set` as `fableBilling`. */
function costliestClassWriter(deps: AccountSettingWriterDeps): SettingWriter {
  const billingOf = (id: string) => deps.cfg.roster.byId.get(id)?.fableBilling ?? null;
  return {
    check: (c) => safeCheck(async () => {
      const refusal = doorRefusal(deps, accountIdOfPath(c.path));
      if (refusal !== null) return refusal;
      const b = decideCostliestBody(valueOf(c.to));
      if (!b.ok) return { word: 'bad-request', detail: b.detail };
      const d = decideRosterFactsSet(b.body);
      return d.ok ? null : { word: d.word, detail: d.word };
    }),
    // The door's own rule: a widening fact (`included`) takes the step-up, whatever is stored.
    stepUp: (c) => {
      const b = decideCostliestBody(valueOf(c.to));
      return b.ok && factsChangeWidens(b.body);
    },
    write: (c, actor) => safeWrite(async (): Promise<WriteResult> => {
      const to = valueOf(c.to);
      const body = decideCostliestBody(to);
      if (!body.ok) return { kind: 'refused', word: 'bad-request', detail: body.detail };
      const id = accountIdOfPath(c.path);
      const refusal = doorRefusal(deps, id);
      if (refusal !== null) return { kind: 'refused', ...refusal };
      const lane = deps.laneOf(id!)!;
      const by = accountActorOf(actor);
      if (by === null) return { kind: 'unmeasured', why: NOT_GATE_OPERATOR };
      // The roster is in memory: the moved check and the op's start have no `await` between them.
      const d = decideCostliestWrite(c.from, to, billingOf(id!));
      if (d.kind !== 'write') return d;
      const outcome = await applyRosterFacts(deps, id!, lane, d.write.fields, undefined, by);
      if (outcome.kind === 'refuse') return writeResultOfRefusal(outcome);
      // The op's answer reloaded the roster (`config.ts#reloadRoster`): applied only when it now reads the requested value.
      const after = costliestClassOf(billingOf(id!));
      if (after === to) return { kind: 'applied' };
      const word = (v: boolean | null): string => (v === null ? 'no value' : fableBillingOf(v));
      return { kind: 'unmeasured', why: `the roster reads ${word(after)} after the verb ran, not ${word(to as boolean)}` };
    }),
  };
}

/** The two writers of the account doors, by their catalogue entries' own paths (`accounts.<id>.enabled` and
 *  `accounts.<id>.costliestClassIncluded`). */
export function accountSettingWriters(deps: AccountSettingWriterDeps): ReadonlyMap<string, SettingWriter> {
  return new Map<string, SettingWriter>([
    [ACCOUNT_ENABLED_ENTRY.path, enabledWriter(deps)],
    [ACCOUNT_COSTLIEST_ENTRY.path, costliestClassWriter(deps)],
  ]);
}
