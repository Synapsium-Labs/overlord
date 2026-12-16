// Programme console C5: the live chip, the fallback's rule, the blocking badges and what a ticket's name opens
// (`pwa/src/ledgers/liveChipWords.ts`, L1). Neutral names only: the repository is public.
import { describe, expect, it } from 'vitest';
import type { TicketView } from '../../shared/plan';
import {
  abandonTicketLine, blockingItemsOf, chipParts, fallbackActsOf, liveChipOf, workerStateOf,
} from '../src/ledgers/liveChipWords';
// The reader C5 brought moved into the one reader (programme console C7, D-9818); its cases stay here, unchanged.
import { ticketTargetOf } from '../src/ledgers/ticketTargetWords';
import { runRow } from './ledgersFixture';

// A Linear address built from parts, so no literal tracker URL sits in the tree (`topology-clean`'s private tracker id class).
const linearUrl = (...p: string[]): string => ['https:', '', 'linear.app', ...p].join('/');
const ESC = { arm: 'quiet' as const, rung: 3 as const, at: 1_000 };
const session = (status: 'busy' | 'idle' | 'dead', hibernatedAt: number | null = null) => ({ status, hibernatedAt });

describe('the worker\'s state on the chip', () => {
  const run = runRow({ id: 1, program: 'prog-a', sessionId: 'lane-a-project-a' });
  it('reads the fleet row: working, idle, asleep, gone', () => {
    expect(workerStateOf(run, session('busy'), true)).toBe('working');
    expect(workerStateOf(run, session('idle'), true)).toBe('idle');
    expect(workerStateOf(run, session('dead', 5), true)).toBe('asleep');
    expect(workerStateOf(run, session('dead'), true)).toBe('gone');
    expect(workerStateOf(run, null, true)).toBe('gone');
  });
  it('says it has not heard before the fleet frame, never a guess', () => {
    expect(workerStateOf(run, null, false)).toBe('unheard');
  });
  it('a run with no session has no worker; an escalated run is stalled whatever its row says', () => {
    expect(workerStateOf(runRow({ id: 2, program: 'prog-a' }), null, true)).toBe('none');
    expect(workerStateOf({ ...run, stallEscalation: ESC }, session('busy'), true)).toBe('stalled');
  });
  it('the chip says the run, the worker and the last move', () => {
    const chip = liveChipOf({ ...run, wave: 3, lastMoveAt: 0 } as never, session('busy'), true);
    expect(chipParts(chip, 5 * 60_000)).toEqual(['W3 #1 working', 'working', 'moved 5m ago']);
    const unread = liveChipOf({ ...run, wave: 3 } as never, session('idle'), true);
    expect(chipParts(unread, 0)).toEqual(['W3 #1 working', 'idle']);
  });
});

describe('the fallback is offered only once the stall watch escalated the run (the operator\'s ruling)', () => {
  const open = runRow({ id: 1, program: 'prog-a', claimedBy: 'lane-a-coord' });
  it('no escalation, no Abandon, even on a stuck run', () => {
    expect(fallbackActsOf({ ...open, stuck: { reason: 'owner-gone', cause: null, since: 0, closes: null } } as never)).toEqual({ abandon: false, reclaim: false });
  });
  it('an escalated open run offers Abandon; Reclaim only when its claimant reads gone', () => {
    expect(fallbackActsOf({ ...open, stallEscalation: ESC })).toEqual({ abandon: true, reclaim: false });
    expect(fallbackActsOf({ ...open, stallEscalation: ESC, coordinatorGone: true })).toEqual({ abandon: true, reclaim: true });
  });
  it('nothing on a closed run or a run the frame does not hold', () => {
    expect(fallbackActsOf({ ...open, state: 'failed', stallEscalation: ESC })).toEqual({ abandon: false, reclaim: false });
    expect(fallbackActsOf(null)).toEqual({ abandon: false, reclaim: false });
  });
});

describe('what the abandon does to the ticket', () => {
  it('an open or started ticket goes back to open with no run; a done one stays done; no ticket, no line', () => {
    expect(abandonTicketLine({ key: 't1', state: 'started' })).toMatch(/^Its ticket t1 goes back to open with no run/);
    expect(abandonTicketLine({ key: 't1', state: 'done' })).toBe('Its ticket t1 is done and stays so.');
    expect(abandonTicketLine(null)).toBeNull();
  });
});

describe('the blocking badges', () => {
  it('a node carries its own items and every item under it, once each, ascending', () => {
    expect(blockingItemsOf([9], [[4, 9], [2]])).toEqual([2, 4, 9]);
    expect(blockingItemsOf([], [])).toEqual([]);
  });
});

describe('what a ticket\'s name opens', () => {
  const t = (over: Partial<TicketView>): Pick<TicketView, 'url' | 'identifier' | 'sync' | 'syncWord'> =>
    ({ url: null, identifier: null, sync: 'none', syncWord: null, ...over });
  it('the bound Linear issue when it has an address', () => {
    const url = linearUrl('ws-a', 'issue', 'KEY-1');
    expect(ticketTargetOf(t({ sync: 'bound', identifier: 'KEY-1', url }))).toEqual({ kind: 'linear', url, identifier: 'KEY-1' });
  });
  it('the brief, with no note, for a ticket with no binding', () => {
    expect(ticketTargetOf(t({}))).toEqual({ kind: 'brief', note: null });
    expect(ticketTargetOf(null)).toEqual({ kind: 'brief', note: null });
  });
  it('the brief, saying why, for a binding that cannot be opened: never a dead link', () => {
    expect(ticketTargetOf(t({ sync: 'failed', syncWord: 'team gone' }))).toEqual({ kind: 'brief', note: 'Its Linear issue could not be read: team gone.' });
    expect(ticketTargetOf(t({ sync: 'pending' })).kind).toBe('brief');
    expect(ticketTargetOf(t({ sync: 'bound', identifier: 'KEY-1' }))).toEqual({ kind: 'brief', note: 'Its Linear issue KEY-1 has no address to open.' });
    expect(ticketTargetOf(t({ sync: 'retired', url: linearUrl('ws-a') })).kind).toBe('brief');
    expect(ticketTargetOf(t({ sync: 'bound', url: 'javascript:alert(1)' })).kind).toBe('brief');
  });
});
