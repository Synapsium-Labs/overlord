import type { RouteFields } from '../../../shared/api.js';
import { validPreparedWorker } from './dispatchDecide.js';

/** One immutable observation per admitted request. Its identity also separates stores with identical local keys. */
export interface WorkerScope {
  readonly project: string;
  readonly program: string;
  readonly id: number;
  readonly kind: 'work';
  readonly sessionId: string | null;
  readonly childSlug: string | null;
  readonly route: Readonly<RouteFields> | null;
  readonly routeDefaulted: boolean;
}

interface Reservation { readonly reservation: string; readonly generation: number }
interface Prepared extends Reservation {
  readonly scope: WorkerScope;
  readonly sessionId: string;
  readonly workspace: string;
  readonly branch: string;
}

type Selection = { kind: 'reference' } | { kind: 'held' } | ({ kind: 'alternative' } & Reservation);

/**
 * The host fixes the mode for the store's lifetime. A participating store keeps that mode even if its
 * selector becomes unavailable. Its facts reader returns unmeasured for unknown and non-reference pins.
 * Only the host can establish custody, unique reservation, current kit, effective route and hold.
 * Preparation is inert. current must retain exclusive authority through the synchronous store write.
 */
export type WorkerHarness = { readonly mode: 'reference' } | {
  readonly mode: 'participating';
  select(scope: WorkerScope): Selection;
  prepare(scope: WorkerScope, reservation: Reservation): Prepared | null;
  current(scope: WorkerScope, prepared: Prepared): boolean;
};

export const referenceHarness: WorkerHarness = Object.freeze({ mode: 'reference' });
type Decision = { kind: 'reference' } | { kind: 'held' } |
  { kind: 'alternative'; destination: Prepared; current(): boolean };

const held = { kind: 'held' } as const;
const nonempty = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0;

// A new dependency bag or a lost callback must not change the mode of an open store.
// On reopening a participating database the host must restore this same mode and its independent pins.
const modes = new WeakMap<object, { mode: WorkerHarness['mode'] | 'unknown'; facts?: unknown }>();

export function workerBinding<T>(store: object, deps: { readonly workerHarness?: WorkerHarness; workerFacts?: T }) {
  const prior = modes.get(store);
  const refuse = () => {
    // A previous unreadable configuration cannot later be interpreted as a verified absence.
    if (!modes.has(store)) modes.set(store, { mode: 'unknown' });
    return { harness: null, workerFacts: undefined };
  };
  try {
    const supplied = deps.workerHarness;
    if (supplied === undefined && prior?.mode === 'unknown') return refuse();
    const host = supplied === undefined ? referenceHarness : supplied;
    const mode = host.mode;
    if (mode !== 'reference' && mode !== 'participating') return refuse();
    if (prior && prior.mode !== 'unknown' && prior.mode !== mode) return refuse();
    // Preserve the known mode even if reading the admission port fails.
    if (!prior || prior.mode === 'unknown') modes.set(store, { mode });
    const workerFacts = deps.workerFacts;
    if (mode === 'participating' && (typeof workerFacts !== 'function' ||
        (prior?.facts !== undefined && prior.facts !== workerFacts))) return refuse();
    if (mode === 'participating' && prior?.facts === undefined) modes.set(store, { mode, facts: workerFacts });
    return { harness: mode === 'reference' ? referenceHarness : host, workerFacts };
  } catch { return refuse(); }
}

// A mistakenly async port cannot confirm a synchronous operation. Observe its rejection locally.
function synchronous<T>(value: T): T {
  if (value instanceof Promise) {
    void value.catch(() => {});
    throw Error('asynchronous worker port');
  }
  return value;
}

export function selectWorker(host: WorkerHarness | null, request: WorkerScope, claimant: string | null): Decision {
  try {
    if (host === referenceHarness) return { kind: 'reference' };
    if (!host || host.mode !== 'participating') return held;
    const scope = Object.freeze({ ...request, route: request.route === null ? null : Object.freeze({ ...request.route }) });
    const selected = synchronous(host.select(scope));
    const kind = selected.kind;
    if (kind === 'reference') return Reflect.ownKeys(selected).length === 1 &&
      Object.hasOwn(selected, 'kind') ? { kind } : held;
    if (kind !== 'alternative' || scope.childSlug !== null || scope.sessionId !== null) return held;
    const { reservation, generation } = selected;
    if (!nonempty(reservation) || !Number.isSafeInteger(generation) || generation < 1) return held;
    const result = synchronous(host.prepare(scope, Object.freeze({ reservation, generation })));
    if (result === null || result.scope !== scope || result.reservation !== reservation || result.generation !== generation) return held;
    const { sessionId, workspace, branch } = result;
    if (!validPreparedWorker(sessionId, claimant) || !nonempty(workspace) || !nonempty(branch)) return held;
    const destination = Object.freeze({ scope, reservation, generation, sessionId, workspace, branch });
    return { kind, destination, current() {
      try { return synchronous(host.current(scope, destination)) === true; } catch { return false; }
    } };
  } catch {
    // The port's diagnostics can contain host-private information.
    return held;
  }
}
