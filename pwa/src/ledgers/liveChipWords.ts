// Programme console C5 (spec 2026-12-15 §5.3 and §5.3a; the operator's rulings of 2026-12-15 on stuck runs). Ring L1: pure, no
// store, no component. The work map, the epic page, the run drawer and the Runs & claims row draw what these decide.
//
// THE LIVE CHIP. A ticket's run as one chip: its run state (the run row's own word, `runStateWord`), its worker's state and the
// time of its last move. The worker's state is decided once here (`workerStateOf`): stalled when the stall watch escalated the
// run to the operator, else what the fleet row says (asleep, working, idle, gone), and "not heard" before the fleet frame landed,
// never a guess. Tapping the chip opens the run drawer; the ticket's NAME opens the ticket (`ticketTargetOf`): two targets.
//
// THE FALLBACK. Machinery acts on a stuck run, and the coordinator abandons and re-dispatches. Abandon run is offered only on an
// open run the stall watch escalated to the operator at its last rung (`RunSummary.stallEscalation`, decided on the server by
// `stallEscalation.ts`), and Reclaim beside it only when that run's claimant reads gone (`coordinatorGone`), so both stay a
// visible fallback (`fallbackActsOf`). The doors re-measure; this decides only what is offered.
//
// THE BADGES. A node carries every open operator item that blocks it or a node under it, each once, in id order
// (`blockingItemsOf`): a ticket its own (`WorkItemView.itemIds`), a checkpoint its own item and its tickets', an epic all of them.
import { elapsedWords } from '@overlord/ui';
import type { FleetSession, RunSummary } from '../../../shared/api';
import type { PlanView, TicketState, TicketView } from '../../../shared/plan';
import { hibernatedSince } from '../fleet/hibernated';
import { paneGone } from '../fleet/presence';
import { isRunClosed, runStateWord, workerOf } from '../fleet/runWords';
import { linearHref } from './epicWords';

/** A worker's state on the chip. */
export type WorkerState = 'working' | 'idle' | 'asleep' | 'stalled' | 'gone' | 'none' | 'unheard';
export const WORKER_STATE_WORD: Readonly<Record<WorkerState, string>> = {
  working: 'working', idle: 'idle', asleep: 'asleep', stalled: 'stalled', gone: 'worker gone', none: 'no worker', unheard: 'worker not heard',
};
/** The tone key of each worker state, read through the one tone table (`toneOf`). */
export const WORKER_STATE_TONE: Readonly<Record<WorkerState, string>> = {
  working: 'working', idle: 'open', asleep: 'open', stalled: 'stuck', gone: 'failed', none: 'open', unheard: 'unknown',
};

/** The worker's state: stalled (escalated), no worker (no session bound), not heard (no fleet frame yet), gone (no fleet row for
 *  the run's worker, or its pane not shown running and not asleep: `paneGone`, a word no door hangs on), asleep
 *  (`hibernatedSince`: a gone pane the sleep lane put down), working (busy), else idle. `session` is `workerOf`'s answer. */
export function workerStateOf(
  run: Pick<RunSummary, 'sessionId' | 'stallEscalation'>, session: Pick<FleetSession, 'status' | 'hibernatedAt'> | null, sessionsHeard: boolean,
): WorkerState {
  if (run.stallEscalation !== undefined) return 'stalled';
  if (run.sessionId === null) return 'none';
  if (!sessionsHeard) return 'unheard';
  if (session === null) return 'gone';
  if (hibernatedSince(session) !== null) return 'asleep';
  if (paneGone(session)) return 'gone';
  return session.status === 'busy' ? 'working' : 'idle';
}

/** One live chip: the run, its state word and tone key, its worker's state, and its last move (absent: not read). */
export interface LiveChip {
  readonly runId: number;
  readonly wave: number | null;
  readonly word: string;
  readonly state: string;
  readonly worker: WorkerState;
  readonly lastMoveAt?: number | null;
}

/** The chip of a live run (one the runs frame holds). */
export function liveChipOf(run: RunSummary, session: Pick<FleetSession, 'status' | 'hibernatedAt'> | null, sessionsHeard: boolean): LiveChip {
  const worker = workerStateOf(run, session, sessionsHeard);
  return {
    runId: run.id, wave: run.wave, word: runStateWord(run), state: worker === 'stalled' ? 'stuck' : run.state, worker,
    ...(run.lastMoveAt === undefined ? {} : { lastMoveAt: run.lastMoveAt }),
  };
}

/** The chips of every run the runs frame holds, by id (null: the frame has not landed, so there are none). `slug`, when given,
 *  keeps one programme's runs. */
export function liveChipsOf(runs: readonly RunSummary[] | null, sessions: readonly FleetSession[] | null, slug: string | null = null): ReadonlyMap<number, LiveChip> {
  const byId = new Map((sessions ?? []).map((s) => [s.id, s]));
  const out = new Map<number, LiveChip>();
  for (const run of runs ?? []) if (slug === null || run.program === slug) out.set(run.id, liveChipOf(run, workerOf(run, byId), sessions !== null));
  return out;
}

/** The chip's words: "W3 #12 working", the worker's word, and "moved 5m ago" when the last move was read. */
export function chipParts(chip: LiveChip, now: number): string[] {
  return [
    [...(chip.wave === null ? [] : [`W${chip.wave}`]), `#${chip.runId}`, chip.word].join(' '),
    WORKER_STATE_WORD[chip.worker],
    ...(typeof chip.lastMoveAt === 'number' ? [`moved ${elapsedWords(Math.max(0, now - chip.lastMoveAt))} ago`] : []),
  ];
}
/** The chip's accessible name: what tapping it does, then its words. */
export const chipLabel = (runId: number, parts: readonly string[]): string => `Open run ${runId}: ${parts.join(', ')}`;

/** What the fallback offers on a run (the operator's ruling): Abandon on an escalated open run, Reclaim too when its claimant
 *  reads gone. Nothing on a closed run, a run the frame does not hold (`null`), or one the stall watch has not escalated. */
export function fallbackActsOf(run: Pick<RunSummary, 'state' | 'stallEscalation' | 'coordinatorGone' | 'claimedBy'> | null): {
  readonly abandon: boolean; readonly reclaim: boolean;
} {
  const abandon = run !== null && !isRunClosed(run) && run.stallEscalation !== undefined;
  return { abandon, reclaim: abandon && run.coordinatorGone === true && run.claimedBy !== null };
}

/** The stall rung's words in the drawer: "The stall watch told you at r3 of the quiet ladder, 2h ago". */
export function escalationWords(e: NonNullable<RunSummary['stallEscalation']>, now: number): string {
  return `The stall watch told you (${e.arm}, rung ${e.rung}) ${elapsedWords(Math.max(0, now - e.at))} ago, and nothing has moved since.`;
}

/** What abandoning the run does to its ticket, from the abandon arm (`closeDecide.ts#abandonMove`: the run ends `failed`) and
 *  the plan's ticket rule (`planStore.ts#onRunAdvancedInTx`: a ticket `open` or `started` whose run fails goes back to `open`
 *  with no run). Null for a run with no ticket. */
export function abandonTicketLine(ticket: { readonly key: string; readonly state: TicketState } | null): string | null {
  if (ticket === null) return null;
  if (ticket.state === 'done' || ticket.state === 'dropped') return `Its ticket ${ticket.key} is ${ticket.state} and stays so.`;
  return `Its ticket ${ticket.key} goes back to open with no run, so its coordinator can dispatch it again; nothing marks it done.`;
}

/** The ticket a run holds in the plan (`TicketView.runId`), named for the abandon sheet with its line; null for none. */
export function abandonTicketOf(runId: number, plan: PlanView | null): { readonly key: string; readonly title: string; readonly line: string | null } | null {
  const t = (plan?.epics ?? []).flatMap((e) => e.tickets).find((x) => x.runId === runId);
  return t === undefined ? null : { key: t.key, title: t.title, line: abandonTicketLine(t) };
}

/** The items that block a node and every node under it, each once, ascending (a ticket's, its checkpoint's own). */
export function blockingItemsOf(own: readonly number[], under: readonly (readonly number[])[]): number[] {
  return [...new Set([...own, ...under.flat()])].sort((a, b) => a - b);
}
/** A badge's words: "Waiting on you · #42". */
export const blockingBadgeWords = (itemId: number): string => `Waiting on you · #${itemId}`;
export const blockingBadgeLabel = (itemId: number): string => `Item ${itemId} waits on you: open it`;

/** What a ticket's name opens (spec §5.3a; trackers other than Linear are wave C7): the bound Linear issue when its binding has
 *  an address, else the brief, with a note when a binding stands that cannot be opened, so the name is never a dead link. */
export type TicketTarget =
  | { readonly kind: 'linear'; readonly url: string; readonly identifier: string | null }
  | { readonly kind: 'brief'; readonly note: string | null };
export function ticketTargetOf(ticket: Pick<TicketView, 'url' | 'identifier' | 'sync' | 'syncWord'> | null): TicketTarget {
  if (ticket === null) return { kind: 'brief', note: null };
  const url = ticket.sync === 'retired' ? null : linearHref(ticket.url);
  if (url !== null) return { kind: 'linear', url, identifier: ticket.identifier };
  switch (ticket.sync) {
    case 'failed': return { kind: 'brief', note: `Its Linear issue could not be read: ${ticket.syncWord ?? 'the sync failed'}.` };
    case 'pending': return { kind: 'brief', note: 'Its Linear issue is not made yet.' };
    case 'retired': return { kind: 'brief', note: 'Its Linear issue was set aside.' };
    case 'bound': return { kind: 'brief', note: `Its Linear issue${ticket.identifier === null ? '' : ` ${ticket.identifier}`} has no address to open.` };
    default: return { kind: 'brief', note: ticket.identifier === null ? null : `Its Linear issue ${ticket.identifier} has no address to open.` };
  }
}
export const ticketNameLabel = (key: string, target: TicketTarget): string =>
  target.kind === 'linear' ? `Open ticket ${key} in Linear` : `Open the brief of ticket ${key}`;

/** The run drawer's words (`RunDrawer.tsx`). */
export const RUN_DRAWER_WORDS = {
  title: (runId: number): string => `Run ${runId}`,
  state: 'State', worker: 'Worker', lastMove: 'Last move', lastReport: 'Last report', tip: 'Tip', checks: 'Checks', stall: 'Stall watch',
  reading: 'Reading the run…', failed: 'The run could not be read.', none: 'none yet', notRead: 'not read', noMove: 'no move yet',
  noEscalation: 'The stall watch has not escalated this run to you.',
  openRun: 'Open the run page', claims: 'Its claims', close: 'Close',
  mail: (unread: number): string => (unread > 0 ? `Its mail (${unread} unread)` : 'Its mail'),
  fallbackLead: 'Its coordinator abandons or re-dispatches a stuck run. The stall watch escalated this one to you, so you can step in.',
  abandon: 'Abandon run', reclaim: 'Reclaim',
} as const;

/** The brief drawer's words (`BriefDrawer.tsx`; D-9809: a brief is mail, so it opens in a drawer of its own). */
export const BRIEF_WORDS = {
  title: (key: string): string => `Ticket ${key}`,
  reading: 'Reading the brief…', failed: 'The brief could not be read.',
  from: (runId: number): string => `The brief run ${runId} was dispatched with`,
  noBrief: (runId: number): string => `Run ${runId} was sent no brief this server recorded.`,
  noRun: 'No run has carried this ticket yet, so it has no brief. The plan says:',
  epic: 'Epic', checkpoint: 'Checkpoint', close: 'Close',
} as const;
