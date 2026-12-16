// A block that names a ticket holds that ticket alone (coordinator unattended work U5, step 0; review 6066's F-A and its two
// minors; spec 2026-12-12 §3.7 and D-9588). U4-1 let a `block` call carry a ticket. Two readers older than U4 still read every
// live block as a hold on the whole coordinator:
// - the coord-ball notice's input (`coordBallLane.ts#coordBallInputOf`), whose `liveBlock` silences the notice;
// - the admission wake (`admissionWake.ts#blockWokenWith`), which wakes a capacity block that names no run with the first wake
//   of its programme, so a ticket's block was spent on another run's room and never got its own wake mail.
// A block that names no ticket keeps its old reading in both. A ticket block silences nothing and is woken on its own, with
// the block lane's mail naming the ticket inside the untrusted block (`coordCalls.ts#blockWakeMail`). Neutral names only.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { coordBallInputOf } from '../src/coord/coordBallLane.js';
import { blockWokenWith, blocksNoWaiterWakes, capacityBlockWakes, type AdmissionWaiter } from '../src/coord/admissionWake.js';
import { queueAdmissionWake } from '../src/coord/admissionWakeTx.js';
import { blockWakeMail, type CallRow } from '../src/coord/coordCalls.js';
import { blockNamesTicket, blockScopeOf } from '../src/coord/unattended.js';
import type { WatcherCoordPort } from '../src/coord/ports.js';
import type { StallSessionInput } from '../src/coord/stall.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const COORD = 'coord-a';
const PROG = 'prog-a';

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-uw-u5-blocks-'), '.ccrc', 'coord.db')));

/** One block row written straight into the call table (the door's plan check is U4-1's, pinned in its own suite). */
function putBlock(s: CoordStore, o: { runId?: number | null; ticketKey?: string | null; wakeOn?: string; expiresAt?: number; wokenAt?: number | null; at?: number }): number {
  const r = s.db.prepare(
    'INSERT INTO coordinator_calls (program, runId, madeBy, class, question, options, chosen, why, reversible, wakeOn, expiresAt, at, build, ticketKey, wokenAt) '
    + "VALUES (?, ?, ?, 'block', NULL, NULL, 'waiting on the shared build', 'it runs', 1, ?, ?, ?, NULL, ?, ?)",
  ).run(PROG, o.runId ?? null, COORD, o.wakeOn ?? 'capacity', o.expiresAt ?? NOW + HOUR, o.at ?? NOW - HOUR, o.ticketKey ?? null, o.wokenAt ?? null);
  return Number(r.lastInsertRowid);
}

describe('blockNamesTicket: the one reading of a ticket block', () => {
  it('a ticket key is a ticket block; null or absent is not', () => {
    expect(blockNamesTicket({ ticketKey: 't1' })).toBe(true);
    expect(blockNamesTicket({ ticketKey: null })).toBe(false);
    expect(blockNamesTicket({})).toBe(false);
  });
  it('blockScopeOf reads through it: a ticket block defers its ticket, any other holds the programme', () => {
    expect(blockScopeOf([{ ticketKey: 't1' }])).toEqual({ programme: false, tickets: new Set(['t1']) });
    expect(blockScopeOf([{ ticketKey: null }, { ticketKey: 't2' }])).toEqual({ programme: true, tickets: new Set(['t2']) });
  });
});

// ── the coord-ball notice ───────────────────────────────────────────────────────────────────────────────────────────────

/** The coord-ball input's port: a planned run claimed by the coordinator (no worker, so no mail read), and the real store's
 *  live blocks, so an expired or woken block is filtered by the store's own predicate. */
function ballPort(s: CoordStore): WatcherCoordPort {
  const run = { id: 1, kind: 'work', state: 'planned', sessionId: null, claimedBy: COORD, dispatchedAt: null, program: PROG, wave: 1, waveOf: 2, project: 'project-a', workspace: null };
  const fake = {
    bindingRunsOf: () => ({ ok: true, runs: [{ ...run, openedAt: 0, closedAt: null, sessionBornAt: null, sessionBornFor: null, dispatchStartedAt: null }] }),
    run: () => ({ ok: true, run }),
    runEvents: () => [],
    programmeHasBlockingItem: () => false,
    liveBlocksOf: (id: string, now: number) => s.liveBlocksOf(id, now),
  };
  return fake as unknown as WatcherCoordPort;
}
const SI = { sessionId: COORD, worker: { present: false }, mail: [], deliveries: [], arming: {}, coordinationPaused: false } as unknown as StallSessionInput;
const liveBlockOf = (s: CoordStore): boolean => {
  const input = coordBallInputOf(ballPort(s), SI, NOW, () => {});
  if (input === null) throw new Error('fixture: the coord-ball input did not read');
  return input.liveBlock;
};

describe('the coord-ball notice: only a block that names no ticket silences it (F-A)', () => {
  it('a run-less block with no ticket still silences it', () => {
    const s = store();
    putBlock(s, { wakeOn: 'disk' });
    expect(liveBlockOf(s)).toBe(true);
  });
  it('a block naming a run still silences it (its reading is unchanged)', () => {
    const s = store();
    const o = s.openRun({ program: PROG, title: PROG, project: 'project-a', wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in o)) throw new Error('fixture: openRun refused');
    putBlock(s, { runId: o.id, wakeOn: 'disk' });
    expect(liveBlockOf(s)).toBe(true);
  });
  it('a block that names a ticket does not', () => {
    const s = store();
    putBlock(s, { ticketKey: 't1', wakeOn: 'disk' });
    expect(liveBlockOf(s)).toBe(false);
  });
  it('a ticket block beside a run-less one: the run-less one still silences', () => {
    const s = store();
    putBlock(s, { ticketKey: 't1', wakeOn: 'disk' });
    putBlock(s, { wakeOn: 'disk' });
    expect(liveBlockOf(s)).toBe(true);
  });
  it('an expired or ended ticket block does not, and neither does one of a run-less block', () => {
    const s = store();
    putBlock(s, { ticketKey: 't1', wakeOn: 'disk', expiresAt: NOW - 1 });
    putBlock(s, { ticketKey: 't2', wakeOn: 'disk', wokenAt: NOW - 1 });
    putBlock(s, { wakeOn: 'disk', expiresAt: NOW - 1 });
    expect(liveBlockOf(s)).toBe(false);
  });
});

// ── the admission wake ──────────────────────────────────────────────────────────────────────────────────────────────────

const waiter = (o: Partial<AdmissionWaiter> = {}): AdmissionWaiter =>
  ({ runId: 7, program: PROG, claimedBy: COORD, since: NOW - HOUR, lastRefusedAt: NOW - HOUR, sendBack: false, ...o });
const cap = (o: Partial<CallRow> = {}): CallRow => ({
  id: 1, program: PROG, runId: null, madeBy: COORD, class: 'block', question: null, options: null, chosen: 'waiting for room', why: 'cap',
  reversible: true, wakeOn: 'capacity', expiresAt: NOW + HOUR, at: NOW - HOUR, seenAt: null, overturnedAt: null, overturnNote: null,
  wokenAt: null, build: null, ticketKey: null, ...o,
} as CallRow);

describe('the admission wake: a ticket block is not the coordinator\'s whole wait (F-A)', () => {
  it('a run-less capacity block with no ticket is still woken by a wake in its programme', () => {
    expect(blockWokenWith(cap(), waiter())).toBe(true);
    expect(blocksNoWaiterWakes([cap()], [waiter()])).toEqual([]);
  });
  it('a capacity block that names a ticket is not woken by another run\'s wake: it waits for its own', () => {
    expect(blockWokenWith(cap({ ticketKey: 't1' }), waiter())).toBe(false);
    expect(blocksNoWaiterWakes([cap({ ticketKey: 't1' })], [waiter()]).map((b) => b.id)).toEqual([1]);
    expect(capacityBlockWakes([cap({ ticketKey: 't1' })], [waiter()], 1, [], NOW).chosen.map((b) => b.id)).toEqual([1]);
  });
  it('the wake\'s transaction leaves a ticket block live and wakes the run-less one with it', () => {
    const s = store();
    const o = s.openRun({ program: PROG, title: PROG, project: 'project-a', wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in o)) throw new Error('fixture: openRun refused');
    s.stampAdmissionWait(o.id, NOW - HOUR);
    const plain = putBlock(s, {});
    const ticket = putBlock(s, { ticketKey: 't1' });
    const w = s.admissionWaiters().find((x) => x.runId === o.id);
    if (w === undefined) throw new Error('fixture: no waiter');
    expect(queueAdmissionWake(s, w, NOW).queued).toBe(true);
    expect(s.liveBlocksOf(COORD, NOW).map((b) => b.id)).toEqual([ticket]);
    expect(s.liveBlocksOf(COORD, NOW).map((b) => b.id)).not.toContain(plain);
  });
  it('an expired or ended ticket block is never woken: the store lists none to wake', () => {
    const s = store();
    putBlock(s, { ticketKey: 't1', expiresAt: NOW - 1 });
    putBlock(s, { ticketKey: 't2', wokenAt: NOW - 1 });
    expect(capacityBlockWakes(s.liveBlocksOf(COORD, NOW), [], 5, [], NOW).chosen).toEqual([]);
  });
});

describe('the block\'s own wake mail names its ticket, as data (minor 3)', () => {
  it('a ticket block\'s wake mail names the ticket inside the untrusted block', () => {
    const body = blockWakeMail(cap({ id: 9, ticketKey: 't1' })).body;
    const fenceAt = body.indexOf('```');
    expect(fenceAt).toBeGreaterThan(-1);
    expect(body.slice(fenceAt)).toContain('t1');
    expect(body.slice(0, fenceAt)).not.toContain('t1');
    expect(body.slice(0, fenceAt)).toMatch(/ticket/);
  });
  it('a block with no ticket says nothing of a ticket', () => {
    expect(blockWakeMail(cap({ id: 9 })).body).not.toMatch(/ticket/);
  });
});
