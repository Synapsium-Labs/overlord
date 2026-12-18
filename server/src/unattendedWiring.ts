// The stall pass's wiring of the unattended-step lane (coordinator unattended work design 2026-12-12 §6.1; plan
// `2026-12-12-coordinator-unattended-work.md` Task U1-7). Ring L4, context K (`watch.ts`'s own): by its imports alone (no fastify, no
// stored timer, no I/O module of its own) `rings/ring.ts#serverRing` would read it L1, but it is delivery code, which reads the
// fleet through closures the watcher binds and hands what it read to the lane. It holds what `stallPass` would otherwise grow by, as
// module-level functions (never `FleetWatcher` methods), and imports nothing from `watch.ts`:
// - the fill's read block (`unattendedFillRow`), for a bound coordinator the judges never reach;
// - the cap read (`unattendedCapOf`): the only importer of the dispatch modules on the lane's path, which hands the lane a tagged fact;
// - the lane's judged and count-only entries (`unattendedStep`, `unattendedCountOnlyStep`), and the one composition of a ready list
//   for a caller outside the lane (`readyListFor`).
import type { FleetSession } from '../../shared/api.js';
import { isProgramState } from '../../shared/api.js';
import type { FleetIO } from './io.js';
import { measuredIdentity, type SessionRecord } from './registry.js';
import { readTurnMarkMeasured } from './turnmark.js';
import {
  capCountsWorkingArmed, capsMeasured, workerReadings, type AdaptiveLanePassPort, type CapPorts, type HostMachinePort,
} from './coord/dispatch.js';
import { capRefusalOf, freedSlotPending } from './coord/dispatchDecide.js';
import type { WatcherCoordPort } from './coord/ports.js';
import type { RunVerdicts } from './coord/runVerdicts.js';
import { landingReadOnce } from './coord/workMapFacts.js';
import {
  BACKLOG_HORIZON_MS, type LiveWordRead, type StallArming, type StallSessionInput, type StallWorker, type TurnMarkRead,
} from './coord/stall.js';
import type { PlanStorePort } from './coord/planStore.js';
import { readyStepsOf, type ReadyList, type UnattendedCap } from './coord/unattended.js';
import {
  ticketFactsOf, unattendedCountOnly, unattendedPass, type UnattendedJudged, type UnattendedLaneCoord, type UnattendedLaneDeps,
} from './coord/unattendedLane.js';
import { verdictsReadOf, type WorkMapInput } from './coord/workMap.js';

// ── the fill ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The live read the watcher's private `stallLiveRead` answers: the raw word and the live process's start. */
export interface FillLive { readonly live: LiveWordRead; readonly startedAt: number | null }
/** What the fill reads through, bound by the stall pass: the agent link's reads, the tick's rows and pane pids, the mail read and the
 *  two private reads (`stallLiveRead`, `stallWorkerFor`) as closures. */
export interface FillReads {
  readonly io: FleetIO; readonly registryDir: string; readonly store: Pick<WatcherCoordPort, 'stallMailFor'>;
  readonly sessions: readonly FleetSession[]; readonly panePids: ReadonlyMap<string, number | null>;
  readonly now: number; readonly arming: StallArming; readonly paused: boolean;
  readonly live: (id: string, wrapper: string) => Promise<FillLive>;
  readonly worker: (s: FleetSession | undefined, lr: FillLive | null) => StallWorker;
}
/** `watch.ts#registrySessionInput`, handed in: it takes the read values and reads nothing. */
export type RegistrySessionBuild = (
  id: string, worker: StallWorker, mark: TurnMarkRead, liveStartedAt: number | null,
  read: { readonly mail: StallSessionInput['mail']; readonly deliveries: StallSessionInput['deliveries'] }, arming: StallArming, paused: boolean,
) => StallSessionInput;

/** The judged input of a bound coordinator's registry row, read as `judgeStallOrphan` reads it, or none for a row with no readable
 *  identity, no live pane or no readable mail (it reads `coordinator-unmeasured`). It applies no verdict and calls nothing of the
 *  orphan arm. Its own `catch`: a throw is none, never the stall pass's. */
export async function unattendedFillRow(row: SessionRecord, reads: FillReads, build: RegistrySessionBuild): Promise<StallSessionInput | null> {
  try {
    const ident = measuredIdentity(row);
    if (ident === null || !reads.panePids.get(row.id)) return null;
    const mark = await readTurnMarkMeasured(reads.io, reads.registryDir, row.id, ident.uuid, null);
    const s = reads.sessions.find((x) => x.id === row.id);
    const lr = s === undefined ? null : await reads.live(row.id, s.wrapper);
    const worker = reads.worker(s, lr);
    const read = reads.store.stallMailFor(row.id, [], reads.now - BACKLOG_HORIZON_MS);
    return read.ok ? build(row.id, worker, mark, lr?.startedAt ?? null, read, reads.arming, reads.paused) : null;
  } catch {
    return null;
  }
}

/** The bound coordinators of the subject programmes, read once a pass (§6.1); a failed read warns and answers none, so no row is
 *  filled and each such coordinator reads `coordinator-unmeasured`. */
export function unattendedBoundOf(store: Pick<WatcherCoordPort, 'activeBoundProgrammesOf'>): ReadonlySet<string> {
  try {
    return new Set(store.activeBoundProgrammesOf().map((p) => p.coordinator));
  } catch (err) {
    console.warn(`ccrc-server: the unattended lane could not read the bound coordinators (${err instanceof Error ? err.message : String(err)}) — no row filled`);
    return new Set();
  }
}

// ── the cap ────────────────────────────────────────────────────────────────────────────────────────────────────────────

type CapCoord = Pick<WatcherCoordPort, 'caps' | 'capMode' | 'capsCountedRuns' | 'adaptiveCapRead' | 'laneArmSetting'>;

/** The cap as the lane receives it (§3.6, §6.1): today's count first, `capsMeasured` unarmed; `room` when it has room, and nothing
 *  more is read. When it reads full while the `cap-counts-working` row is Live, the armed reading too, as `dispatchRun` re-reads it,
 *  which leaves out `waiting` and `gone` workers. Answered through `capRefusalOf` with a freed slot read as not admitted, so it never
 *  turns `full` into `room`: the armed reading sets only `freedSlot`. Never `admitFreedSlot`, which records into the freed-slot window.
 *  A read that throws is `unmeasured`. */
export async function unattendedCapOf(
  coord: CapCoord, hostMachine: HostMachinePort | undefined, adaptiveLanePass: AdaptiveLanePassPort | undefined, workerFacts: CapPorts['workerFacts'],
): Promise<UnattendedCap> {
  try {
    if (capRefusalOf(capsMeasured(coord, hostMachine, null, false, adaptiveLanePass), false) === null) return { kind: 'room' };
    if (!capCountsWorkingArmed(coord)) return { kind: 'full', freedSlot: false };
    const armed = capsMeasured(coord, hostMachine, await workerReadings(coord, workerFacts), true, adaptiveLanePass);
    return { kind: 'full', freedSlot: freedSlotPending(armed) };
  } catch (err) {
    return { kind: 'unmeasured', why: err instanceof Error ? err.message : String(err) };
  }
}

// ── the lane's entries ─────────────────────────────────────────────────────────────────────────────────────────────────

/** What the judged step reaches on the store: the lane's members and the cap's, as ONE narrow `Pick` of the port, so the store
 *  census (`rings/watcher-store-port.test.ts`) counts them from the watcher's call (an intersection is no narrow slot, and the lane
 *  file sits under `coord/`, outside the census's scope). */
export type UnattendedStepCoord = Pick<WatcherCoordPort, keyof UnattendedLaneCoord | keyof CapCoord>;

export interface UnattendedStepArgs {
  readonly paused: boolean; readonly arming: StallArming; readonly now: number; readonly gapMs: number;
  readonly runVerdicts: Pick<RunVerdicts, 'all'>; readonly hostMachine: HostMachinePort | undefined;
  readonly adaptiveLanePass: AdaptiveLanePassPort | undefined; readonly workerFacts: CapPorts['workerFacts'];
}

/** One judged pass of the lane: the cap fact (read once, here) and the work map's verdicts reading, then the lane. */
export async function unattendedStep(
  deps: UnattendedLaneDeps, store: UnattendedStepCoord, judged: UnattendedJudged, args: UnattendedStepArgs,
): Promise<void> {
  const cap = await unattendedCapOf(store, args.hostMachine, args.adaptiveLanePass, args.workerFacts);
  // D-9758: the pass is synchronous, so every programme on one project shares one landing read for the whole pass.
  unattendedPass(deps, landingReadOnce(store), judged, {
    paused: args.paused, arming: args.arming, now: args.now, gapMs: args.gapMs, verdicts: verdictsReadOf(args.runVerdicts.all()), cap,
  });
}

/** The count-only pass, for a stall pass that judged nothing (`why`: its own sentence). */
export function unattendedCountOnlyStep(
  store: Pick<UnattendedLaneCoord, 'activeBoundProgrammesOf' | 'countUnmeasured' | 'openUnattendedPrograms' | 'programmeReviewRuns' | 'programmeWorkRuns'>, why: string, _now: number,
): void {
  unattendedCountOnly(store, why);
}

/** The one composition of a programme's ready list for a caller outside the lane (the card's facts, the wake's facts): the
 *  `TicketFacts` through U0's reader and the stored holds, then `readyStepsOf`. `reads.pause` is the fleet pause marker's
 *  word as the caller measured it: `unread` (the registry listing could not be read) becomes the fact's `unmeasured`, which
 *  `readyStepsOf` answers itself, after the definite holds (a set pause, a held programme, an ended plan) and before the rest. */
export function readyListFor(
  coord: UnattendedLaneCoord, reads: { plan: PlanStorePort | undefined; verdicts: WorkMapInput['verdicts']; pause: 'set' | 'clear' | 'unread' }, program: string, now: number,
): ReadyList {
  const row = coord.programmeLifecycleRow(program);
  const state = row !== null && isProgramState(row.state) ? row.state : 'unknown';
  const pause = reads.pause === 'unread' ? 'unmeasured' : reads.pause;
  return readyStepsOf(ticketFactsOf(reads.plan, coord, program, now, reads.verdicts, pause, state, (l) => console.warn(l)));
}
