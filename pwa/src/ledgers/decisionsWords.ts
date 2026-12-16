// The Decisions tab's words and groups (programme console C3; spec 2026-12-15 §5.3, §5.4 items 2 and 3, §6 calls 7 and 8). Ring
// L1: no fetch, no store, no component. What the coordinators decided on the operator's behalf, read from the programme's call
// record (`GET /api/programmes/:slug/decisions`): big calls first, each the operator may mark Seen or overturn; the threads parked
// on a condition (block calls); the routine calls, folded. No deviations: no read gives a programme's deviations (call 8).
import type { CallView, CoordCallClass } from '../../../shared/api';
import { isEndProgrammeAction, type AsksMeasure, type ItemView, type WaitingView } from '../../../shared/ledgers';
import { callLine } from './callWords';
import { ageWords } from './ledgerWords';

/** The tab's name. */
export const DECISIONS_WORD = 'Decisions';
/** The tab's one-line header (spec §5.4 item 2), verbatim: deciding alone is safe because it is visible and reversible. */
export const DECISIONS_HEAD = 'Coordinators decide alone and record it here. You see every big call and can overturn it.';

export const DECISIONS_TEXT = {
  reading: 'Reading this programme\'s decisions…',
  unreadable: 'This programme\'s decisions could not be read.',
  none: 'No coordinator has recorded a call for this programme yet.',
  big: 'Big calls',
  block: (n: number): string => `Threads parked on a condition (${n})`,
  routine: (n: number): string => `Routine calls (${n})`,
  absent: 'That call is not among this programme\'s recent calls.',
  endProposal: 'The coordinator proposes to end this programme:',
} as const;

/** The asks measure as one line (spec §5.4 item 3). */
export function asksLine(m: AsksMeasure): string {
  if (m.raised === 0) return 'Asks in the last 7 days: none raised.';
  return `Asks in the last 7 days: ${m.raised} raised, ${m.answered} answered by you, `
    + `${m.sentBack} sent back with "Decide this yourself", ${m.withdrawn} withdrawn unanswered.`;
}

/** The calls by class, each newest first (the id breaks a tie). A copy: the input is not touched. */
export type DecisionGroups = Readonly<Record<CoordCallClass, readonly CallView[]>>;
export function decisionGroups(calls: readonly CallView[]): DecisionGroups {
  const newest = [...calls].sort((a, b) => b.at - a.at || b.id - a.id);
  return { big: newest.filter((c) => c.class === 'big'), block: newest.filter((c) => c.class === 'block'), routine: newest.filter((c) => c.class === 'routine') };
}

/** Where a big call stands with the operator: still to see, seen, or overturned (an overturn outranks a Seen). */
export type CallState = 'open' | 'seen' | 'overturned';
export const callStateOf = (c: CallView): CallState => (c.overturnedAt !== null ? 'overturned' : c.seenAt !== null ? 'seen' : 'open');

/** A settled big call's state and when, or null for one still to see (its row carries Seen and Overturn… instead). */
export function callStateLine(c: CallView, now: number): string | null {
  if (c.overturnedAt !== null) return `Overturned ${ageWords(c.overturnedAt, now)}`;
  if (c.seenAt !== null) return `Seen ${ageWords(c.seenAt, now)}`;
  return null;
}

/** A block call's line: the call, and what its thread waits on. */
export function blockLine(c: CallView, now: number): string {
  const wake = c.wakeOn === null ? 'nothing named' : c.wakeOn.startsWith('time:') ? 'the time set' : c.wakeOn;
  return `${callLine(c, now)} · Waits on: ${wake}`;
}

/** Where the call a link names (`?call=<id>`) is on the tab: in its class's list, or not among the calls read. */
export type DecisionTarget = { at: CoordCallClass; call: CallView } | { at: 'absent' };
export function decisionTargetOf(calls: readonly CallView[], id: number): DecisionTarget {
  const call = calls.find((c) => c.id === id);
  return call === undefined ? { at: 'absent' } : { at: call.class, call };
}

/** The programme's open end proposal (programme lifecycle W2's `end-programme` item), or null. */
export function endProposalOf(view: WaitingView | null, program: string): ItemView | null {
  return view?.items.find((i) => i.program === program && i.state === 'open' && isEndProgrammeAction(i.action ?? null)) ?? null;
}
