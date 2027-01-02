// L4 delivery, context C3 (Session Conversation): the renewal act's wiring for the watcher (W1a renewal act Task 4). It
// composes, for one generations pass, the box's renew capability (`hibernate-fresh`), the gather's drain read (a session's
// row and live reads asked of the hold table, `drainVerdict`), and the acts' runner over the ccd adapter of `SessionHost`
// (`ccdSessionHost`) with its send, usage and receipt reads, so `watch.ts` hands the pass three values and the runner its
// plan. It decides nothing: every decision is in `renewalFeed.ts`, `renewalDrain.ts` and the machine.
import type { SessionRecord } from '../registry.js';
import { isRegistryId, type FleetSession } from '../../../shared/api.js';
import { CCD_ARGV, HIBERNATE_FRESH_CAP, capSupported, ccdCan, sweepDec } from '../ccdargv.js';
import { routeSetOutcome } from '../routeSetOutcome.js';
import type { WatcherDeps } from '../deps.js';
import type { WatcherCoordPort } from '../coord/ports.js';
import { registryUuidOf } from '../coord/attribution.js';
import { queueSystemMail } from '../coord/rundefsTx.js';
import { sendPrompt } from '../inject/send.js';
import { INJECTED_PROMPTS } from '../../../shared/injected-prompts.mjs';
import { liveWordFor, turnMarkFor, type TurnReadDeps } from '../turnverdict.js';
import { readUsageMeasured } from '../usage.js';
import { ccdSessionHost } from './ccdSessionHost.js';
import type { SessionHost } from './sessionHost.js';
import { WAKE_NOTICE_KIND, type PlannedAct } from './generationsLane.js';
import { notify } from '../notice.js';
import { namedBefore, runRenewalActs, type ActsResult, type PrecompactWrite, type RenewalActsDeps, type RenewTurns } from './renewalActs.js';
import { drainVerdict, type DrainRead } from './renewalDrain.js';
import type { GenRow } from './continuityStore.js';
import { isHandoverAsk } from './renewalFeed.js';
import { ALL_STARTS, conversationVerdict } from './renewalPreCall.js';
import type { RegistryUuidRead } from '../coord/incarnationRebindPolicy.js';
import type { Cancel } from '../time/ports.js';

/** The actor the precompact route writes are journalled under on the box. */
const PRECOMPACT_ACTOR = 'generations lane';
// `onDraft: 'stash'` is written at each call: `lane-draft-never-blocks.test.ts` reads the policy off the call itself.
const SEND_OPTS = { holdIfAutoContinueArmed: true, refuseIfTurnRunning: true } as const;

/** How long one reading of the registry's conversation may take (#6002): a key or a restart waits for it, and the session's queue with them. */
export const REGISTRY_READ_MS = 2_000;
/** The conversation the registry names for a session now. One that throws, or has not answered in time, has not named one (#5670). */
export async function registryUuidInTime(deps: Pick<WatcherDeps, 'io' | 'cfg' | 'time'>, id: string): Promise<RegistryUuidRead> {
  let cancel: Cancel | undefined;
  const late = new Promise<RegistryUuidRead>((resolve) => {
    cancel = deps.time.scheduler.after(REGISTRY_READ_MS, () => { resolve({ kind: 'unmeasured', detail: `it did not answer within ${REGISTRY_READ_MS / 1000} s` }); });
  });
  try { return await Promise.race([registryUuidOf(deps.io, deps.cfg, id), late]); }
  catch (e) { return { kind: 'unmeasured', detail: e instanceof Error ? e.message : String(e) }; }
  finally { cancel?.(); }
}

/** #6002: the sender's two questions for one due mail, when it is the renewal's own handover ask, else none: does the registry still name
 *  the conversation of the generation that asked? `g` is that session's live generation. Every other mail is sent as it was. */
export function handoverQuestionOf(deps: Pick<WatcherDeps, 'io' | 'cfg' | 'time'>, coord: Pick<WatcherCoordPort, 'startsOf'>, g: GenRow | undefined,
  origin: { readonly fromId: string; readonly subject: string } | null): { readonly beforeLook: () => Promise<void>; readonly stillMeant: () => 'go' | 'stop' } | null {
  const beside = g === undefined || !isHandoverAsk(g.state, origin) ? undefined : namedBefore((id) => registryUuidInTime(deps, id), g.sessionId);
  return g === undefined || beside === undefined ? null
    : { beforeLook: beside.beforeLook, stillMeant: () => (conversationVerdict(coord.startsOf(g.sessionId, ALL_STARTS), g.startId, beside.named()).go ? 'go' : 'stop') };
}

export interface RenewalWiring {
  readonly canRenew: boolean;
  readonly drainOf: (id: string) => Promise<DrainRead>;
  readonly run: (planned: readonly PlannedAct[]) => Promise<ActsResult>;
  /** Write `precompact=allow` for each session the pass retracts (`GenerationsResult.retract`), live or shadow. */
  readonly retract: (sessionIds: readonly string[]) => Promise<void>;
}

/** The `SessionHost` over ccd, one construction for the renewal acts and for the designation door's first prompt (Overlord W1
 *  designation A). Its `renew` takes no lock of its own: the renewal act calls it inside the turn it took (wave 360,
 *  `renewalActs.ts`'s `RenewTurns`), and the session's queue is not re-entrant. */
export function renewalHostOf(
  deps: Pick<WatcherDeps, 'io' | 'cfg' | 'runCcd' | 'fleetState' | 'tmux' | 'queue' | 'time'>,
  coord: Pick<WatcherCoordPort, 'startsOf'>,
): SessionHost {
  const now = (): number => deps.time.clock.wall();
  return ccdSessionHost({
    runCcd: deps.runCcd, fleetState: deps.fleetState,
    // One `sendPrompt` per row the port can name (`RenewalPrompt` has five: the three first lines, D-9704's carry-on line and
    // the continue nudge), each typed by reference to the list.
    send: (id, key, beforeTyping, stillMeant, more) => {
      const hook = { ...(beforeTyping === undefined ? {} : { beforeTyping }), ...(stillMeant === undefined ? {} : { stillMeant }),
        ...(more?.beforeLook === undefined ? {} : { beforeLook: more.beforeLook }), ...(more?.finish === undefined ? {} : { resumeIfOwn: 'whole' as const }) };
      switch (key) {
        case 'overlord-first-prompt':
          return sendPrompt({ tmux: deps.tmux, queue: deps.queue }, id, INJECTED_PROMPTS['overlord-first-prompt'].text, { onDraft: 'stash', ...SEND_OPTS, ...hook });
        case 'coordinator-renewal-first-prompt':
          return sendPrompt({ tmux: deps.tmux, queue: deps.queue }, id, INJECTED_PROMPTS['coordinator-renewal-first-prompt'].text, { onDraft: 'stash', ...SEND_OPTS, ...hook });
        case 'renewal-continue':
          return sendPrompt({ tmux: deps.tmux, queue: deps.queue }, id, INJECTED_PROMPTS['renewal-continue'].text, { onDraft: 'stash', ...SEND_OPTS, ...hook });
        case 'renewal-continue-nudge':
          return sendPrompt({ tmux: deps.tmux, queue: deps.queue }, id, INJECTED_PROMPTS['renewal-continue-nudge'].text, { onDraft: 'stash', ...SEND_OPTS, ...hook });
        case 'renewal-first-prompt':
          return sendPrompt({ tmux: deps.tmux, queue: deps.queue }, id, INJECTED_PROMPTS['renewal-first-prompt'].text, { onDraft: 'stash', ...SEND_OPTS, ...hook });
        default: { const never: never = key; return never; }
      }
    },
    usage: (id) => readUsageMeasured(deps.io, deps.cfg.registryDir, id, Math.floor(now() / 1000)),
    startsOf: (id, limit) => coord.startsOf(id, limit),
    log: (line) => console.warn(line),
  });
}

/** The pass's renewal pieces. `beforeRenew` is the Overlord's write-set step (designation B, Task 10), passed through untouched,
 *  and so is `designationPrompted`, the doors' record of their own first prompts (wave 357, fix B).
 *  `serial` is the stop-and-done serialiser (null before the sleep lanes start). The renew act's turns are built from it and the
 *  per-session queue (wave 360): its claim and seal on both, its call on the queue alone, or on both for the role the act's
 *  rule names; before the serialiser is handed over, the queue alone. `memo` is the acts' memo (`RenewalActsDeps.memo`), kept
 *  by the watcher across passes. */
/** Plan M2-3: the wake's once-only record, the idle nudge's: a record-only `nudge` feed row keyed by the wake's key, read back
 *  by `hasNotice`. A row that did not land answers false, and nothing is typed. */
export function wakeNoticeOf(deps: Pick<WatcherDeps, 'notifyLog'>, coord: Pick<WatcherCoordPort, 'hasNotice' | 'recordFeedEvent'>): NonNullable<RenewalActsDeps['notice']> {
  return {
    has: (id, key) => coord.hasNotice(WAKE_NOTICE_KIND, id, key),
    record: (id, key) => notify({ notifyLog: deps.notifyLog, coord }, { kind: WAKE_NOTICE_KIND, sessionId: id, runId: null,
      title: '↻ Continuing after a renewal or compaction', body: `continue nudge ${key}` }, 'record-only',
    { dedupeKey: key, degraded: 'the continue nudge was not recorded, feed archive degraded' }).archived === 'landed',
  };
}

export function renewalActsOf(
  deps: Pick<WatcherDeps, 'io' | 'cfg' | 'runCcd' | 'fleetState' | 'tmux' | 'queue' | 'time' | 'notifyLog'>,
  coord: WatcherCoordPort, records: readonly SessionRecord[], reads: TurnReadDeps,
  rowAtAct: (rec: SessionRecord) => Promise<{ ok: true; row: FleetSession } | { ok: false }>,
  serial: (<T>(fn: () => Promise<T>) => Promise<T>) | null, memo?: Set<string>,
  beforeRenew?: RenewalActsDeps['beforeRenew'], designationPrompted?: RenewalActsDeps['designationPrompted'],
): RenewalWiring {
  const now = (): number => deps.time.clock.wall();
  const unmeasured: DrainRead = { held: true, reason: 'unmeasured' };
  const host = renewalHostOf(deps, coord);
  const both = <T>(id: string, fn: () => Promise<T>): Promise<T> => (serial === null ? deps.queue.run(id, fn) : serial(() => deps.queue.run(id, fn)));
  const turns: RenewTurns = {
    locked: both,
    call: (id, holdSerialiser, fn) => (holdSerialiser ? both(id, fn) : deps.queue.run(id, fn)),
  };
  // The PreCompact arm's field (the renewal hand-offs, Task 6): one `route --set precompact=` behind the `route` verb's cap.
  const routePrecompact = async (id: string, value: 'refuse' | 'allow'): Promise<PrecompactWrite> => {
    if (!isRegistryId(id)) return { kind: 'refused', reason: 'not a registry id' };
    if (!ccdCan(deps.fleetState, 'routeSet')) return { kind: 'capability-missing' };
    const res = await deps.runCcd(CCD_ARGV.routeSet(id, { precompact: value }, sweepDec(deps.fleetState, PRECOMPACT_ACTOR)));
    return routeSetOutcome(res);
  };
  return {
    canRenew: capSupported(deps.fleetState, HIBERNATE_FRESH_CAP),
    drainOf: async (id) => {
      const rec = records.find((r) => r.id === id);
      if (rec === undefined) return unmeasured;
      const row = await rowAtAct(rec);
      if (!row.ok) return unmeasured;
      const w = await liveWordFor(reads, rec);
      const mark = await turnMarkFor(reads, rec);
      return drainVerdict(row.row, { kind: 'read', word: w.ok ? { ok: true, word: w.word } : { ok: false, reason: w.reason }, mark }, now());
    },
    run: (planned) => runRenewalActs({
      coord, host, now, log: (line) => console.warn(line), memo,
      routePrecompact, beforeRenew, designationPrompted, turns, notice: wakeNoticeOf(deps, coord), sessionVerdict: (id) => deps.tmux.sessionVerdict(id),
      registryUuid: (id) => registryUuidInTime(deps, id),
      mail: (toId, subject, body) => queueSystemMail(coord, null, { fromId: 'operator', toId, runId: null, kind: 'status', subject, body }).queued,
    }, planned),
    retract: async (ids) => {
      for (const id of ids) {
        const w = await routePrecompact(id, 'allow');
        if (w.kind !== 'written') {
          console.warn(`ccrc-server: renewal: ${id}: precompact=allow (retraction) was not written (${w.kind}${'reason' in w ? `: ${w.reason}` : 'detail' in w ? `: ${w.detail}` : ''})`);
        }
      }
    },
  };
}
