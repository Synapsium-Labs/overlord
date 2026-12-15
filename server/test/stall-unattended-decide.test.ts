// The unattended-step decider (coordinator unattended work design 2026-12-12 §3, §4, §6.2 to §6.4; plan Task U1-4):
// `server/src/coord/unattended.ts`, L1, pure, `now` an argument. One case per row of the plan's Step 1: every branch of
// Figure 1, every §3.1 filter, the current phase, standing-ready and the suspension words, Table 2's moving rule with the
// turn fact's order (marker, ceiling, live word), Table 3's holds, the cap fact, the due rungs and the digest, Table 5a's
// nine suspensions, the 24-hour block ceiling, Table 5's ends and §4.1's two more, Table 8's thresholds, the watch-notice
// clearance, §3.8's operator-owed hold and the mail hold. The work map and the phase loop are the REAL `workMapOf`, so the
// facts are the ones the lane would gather; no store, no clock, no I/O. Neutral names only (prog-a, coord-a, lane-a).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { EpicView, PhaseView, TicketView, WorkMapView } from '../../shared/plan.js';
import { MAIL_DISABLED_MARKER } from '../../shared/switches.js';
import { UNATTENDED_MAIL_PREFIX, type CoordSuspension, type StepSuspension, type Suspension } from '../../shared/unattended.js';
import { workMapOf, type WorkMapInput, type WorkMapRun } from '../src/coord/workMap.js';
import type { StallArming, StallDeliveryRow, StallMailRow, StallSessionInput, StallWorker, TurnMark } from '../src/coord/stall.js';
import {
  UNATTENDED_TURN_CEILING_MS, episodeSteps, movingOf, openUnsuspendedCountOf, readinessOf, readyStepsOf, standsReady,
  suspensionsOf, turnFactOf, unattendedDigest, unattendedMailHold, unattendedRung,
  type DueRung, type EpisodeRow, type EpisodeStep, type Fact, type ReadyList, type ReadyStep, type Readiness, type RungFacts,
  type RunFacts, type TicketFacts, type UnattendedCap, type UnattendedFacts, type UnattendedRun,
} from '../src/coord/unattended.js';
import { REPO_ROOT, sourceOfSymbol } from './scan/symbols.js';

const MIN = 60_000;
const H = 60 * MIN;
const NOW = Date.parse('2026-12-14T12:00:00Z');

// ── plan builders: the real work map over a small plan ───────────────────────────────────────────────────────────────

const tk = (key: string, over: Partial<TicketView> = {}): TicketView => ({
  key, kind: 'work', title: `T ${key}`, project: 'project-a', checkpoint: null, source: 'plan', state: 'open', runId: null,
  identifier: null, url: null, sync: 'none', syncWord: null, ...over,
});
const ep = (key: string, tickets: TicketView[], over: Partial<EpicView> = {}): EpicView => ({
  key, title: `Epic ${key}`, summary: 's', project: 'project-a', waves: [1], state: 'active', url: null, sync: 'none',
  syncWord: null, checkpoints: [], tickets, ...over,
});
type Ref = { kind: 'epic' | 'ticket'; key: string; carriedTo?: string | null; carriedAt?: number | null };
const ph = (key: string, refs: Ref[], over: Partial<PhaseView> = {}): PhaseView => ({
  key, number: null, title: `Phase ${key}`, summary: 'p', dropped: false,
  refs: refs.map((r) => ({ kind: r.kind, key: r.key, carriedTo: r.carriedTo ?? null, carriedAt: r.carriedAt ?? null })), ...over,
});
const tref = (key: string, carriedTo: string | null = null, carriedAt: number | null = null): Ref => ({ kind: 'ticket', key, carriedTo, carriedAt });
const eref = (key: string): Ref => ({ kind: 'epic', key });
const wrun = (id: number, state: WorkMapRun['state'], over: Partial<WorkMapRun> = {}): WorkMapRun => ({
  id, kind: 'work', state, wave: id, programTitle: 'Prog A', runTitle: `Run ${id}`, lastMoveAt: null, ticketKey: null, ...over,
});
type In = {
  epics?: EpicView[]; phases?: PhaseView[]; end?: WorkMapView['end']; runs?: WorkMapRun[];
  openItems?: { id: number; runId: number | null }[];
  done?: [string, { at: number | null; evidence: { runId: number } | { pr: number } | 'malformed' | null }][];
  evidence?: [string, { holds: true } | { holds: false; reason: string }][];
};
type TOver = In & {
  pause?: TicketFacts['pause']; state?: TicketFacts['state']; blocked?: string[]; planWhy?: string;
  /** Ticket keys the id map leaves out (the plan store's ids were not read for them). */
  noIds?: string[];
};
/** A ticket's numeric plan id in the fixtures: the digits of its key (`t1` is 1, `t2` is 2). */
const idOf = (key: string): number => Number(key.replace(/\D/g, ''));
const workInput = (o: In): WorkMapInput => ({
  plan: {
    program: 'prog-a', planned: (o.epics ?? []).length > 0, initiatives: [], epics: o.epics ?? [], doneWhen: [],
    ...(o.phases === undefined ? {} : { phases: o.phases }), declared: true, end: o.end ?? null, done: new Map(o.done ?? []),
  },
  runs: o.runs ?? [], verdicts: new Map(), openItems: o.openItems ?? [], checkpointItems: new Map(),
  evidence: new Map(o.evidence ?? []), closed: new Map(), prLinks: new Map(),
});
const tfacts = (o: TOver = {}): TicketFacts => {
  const input = workInput(o);
  return {
    program: 'prog-a', pause: o.pause ?? 'clear', state: o.state ?? 'active',
    plan: o.planWhy !== undefined ? { kind: 'unmeasured', why: o.planWhy } : { kind: 'read', view: input.plan, work: workMapOf(input) },
    blockedTickets: new Set(o.blocked ?? []),
    ticketIds: new Map((o.epics ?? []).flatMap((e) => e.tickets.map((t): [string, number] => [t.key, idOf(t.key)]))
      .filter(([key]) => !(o.noIds ?? []).includes(key))),
  };
};
/** One ready ticket in one phase: the plan most cases start from. */
const ONE: In = { epics: [ep('e1', [tk('t1')])], phases: [ph('p1', [eref('e1')])] };
const readOnly = (o: TOver): Extract<ReadyList, { kind: 'read' }> => {
  const r = readyStepsOf(tfacts(o));
  if (r.kind !== 'read') throw new Error(`expected a read list, got ${JSON.stringify(r)}`);
  return r;
};
const keys = (r: Extract<ReadyList, { kind: 'read' }>): string[] => r.ready.map((s) => s.ticketKey);
const classOf = (r: Extract<ReadyList, { kind: 'read' }>, key: string): string | undefined => r.notReady.get(key);
const HOLDS = { holds: true } as const;
/** A done ticket whose stored evidence is a run, with the given verdict (none stored: the evidence was not read). */
const doneT = (key: string, verdict: { holds: true } | { holds: false; reason: string } | null = HOLDS, runId = 5) => ({
  ticket: tk(key, { state: 'done', runId }), run: wrun(runId, 'done', { ticketKey: key }),
  done: [key, { at: 500, evidence: { runId } }] as [string, { at: number; evidence: { runId: number } }],
  evidence: verdict === null ? [] : [[key, verdict] as [string, { holds: true } | { holds: false; reason: string }]],
});

// ── fact builders ─────────────────────────────────────────────────────────────────────────────────────────────────────

const at = (t: number): Fact => ({ kind: 'at', at: t });
const NONE: Fact = { kind: 'none' };
const UNM: Fact = { kind: 'unmeasured', why: 'unread' };
const rf = (over: Partial<RunFacts> = {}): RunFacts => ({
  state: 'working', producedAt: NONE, turn: NONE, tipSeenAt: NONE, dispatchedAt: NONE, longTurn: false, ...over,
});
const urun = (over: Partial<RunFacts> = {}, runId = 7): UnattendedRun => ({ runId, inPlace: false, facts: rf(over) });

type PresentWorker = Extract<StallWorker, { present: true }>;
const liveWorker = (word: string, over: Partial<PresentWorker> = {}): PresentWorker => ({
  present: true, unmeasured: false, lifecycle: 'running', limits: { five: 12, seven: 34 }, dialogPending: false, stranded: false,
  swapBlocked: false, live: { ok: true, word, since: NOW - 90 * MIN }, hookAsk: { kind: 'none' }, askRow: { kind: 'none' },
  autoContinueHeldAt: null, ...over,
});
const MARK: TurnMark = {
  crons: null, sessionId: 'uuid-c', state: 'done', event: 'Stop', at: NOW - 2 * H, turnAt: NOW - 2 * H - 20 * MIN, stopAt: NOW - 2 * H,
  bg: 0, bgKinds: [], bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [], graceUntil: null,
};
const ARMING: StallArming = { disabled: false, live: true, escalate: true, w2Live: true };
const coordOf = (over: { worker?: StallWorker; word?: string; deliveries?: readonly StallDeliveryRow[]; mail?: readonly StallMailRow[] } = {}): StallSessionInput => ({
  sessionId: 'coord-a', role: 'coordinator', run: null, worker: over.worker ?? liveWorker(over.word ?? 'idle'),
  mark: { ok: true, ...MARK }, liveStartedAt: NOW - 30 * H, markUnreadableSince: null, mail: over.mail ?? [],
  deliveries: over.deliveries ?? [], notices: [], arming: ARMING, coordinationPaused: false,
});
const queued = (): StallDeliveryRow => ({ id: 1, mailId: 1, toId: 'coord-a', state: 'queued', deliveredAt: null, ackedAt: null, lastGate: null, gateSince: null, replayCount: 0 });

type UOver = Omit<TOver, 'runs'> & {
  runs?: UnattendedRun[]; cap?: UnattendedCap; blocks?: UnattendedFacts['blocks']; coordinator?: StallSessionInput | null; renewing?: boolean;
};
const ufacts = (o: UOver = {}): UnattendedFacts => ({
  ...tfacts({ ...ONE, ...o, runs: [] }), runs: o.runs ?? [], cap: o.cap ?? { kind: 'room' }, blocks: o.blocks ?? { kind: 'read', value: false },
  coordinator: o.coordinator === undefined ? coordOf() : o.coordinator, renewing: o.renewing ?? false,
});
const reading = (o: UOver = {}): Extract<Readiness, { kind: 'read' }> => {
  const r = readinessOf(ufacts(o), NOW);
  if (r.kind !== 'read') throw new Error(`expected a read reading, got ${JSON.stringify(r)}`);
  return r;
};

// ── Figure 1: the ticket half, `readyStepsOf` ────────────────────────────────────────────────────────────────────────

describe('readyStepsOf: Figure 1, every branch', () => {
  it('a programme-wide hold is a held list, in Table 3 order, before any plan read', () => {
    expect(readyStepsOf(tfacts({ ...ONE, pause: 'set' }))).toEqual({ kind: 'held', hold: 'paused' });
    expect(readyStepsOf(tfacts({ ...ONE, state: 'paused' }))).toEqual({ kind: 'held', hold: 'programme-paused' });
    expect(readyStepsOf(tfacts({ ...ONE, state: 'done' }))).toEqual({ kind: 'held', hold: 'programme-done' });
    expect(readyStepsOf(tfacts({ ...ONE, state: 'abandoned' }))).toEqual({ kind: 'held', hold: 'programme-abandoned' });
    expect(readyStepsOf(tfacts({ ...ONE, end: { outcome: 'done', why: null, at: 9_000 } }))).toEqual({ kind: 'held', hold: 'plan-ended' });
  });
  it('the fleet pause beats the programme state, which beats the plan end', () => {
    const ended = { outcome: 'done', why: null, at: 9_000 } as const;
    expect(readyStepsOf(tfacts({ ...ONE, pause: 'set', state: 'paused', end: ended }))).toEqual({ kind: 'held', hold: 'paused' });
    expect(readyStepsOf(tfacts({ ...ONE, state: 'paused', end: ended }))).toEqual({ kind: 'held', hold: 'programme-paused' });
  });
  it('a hold that cannot be read is unmeasured, never "not held": the state, the pause marker and the plan', () => {
    expect(readyStepsOf(tfacts({ ...ONE, state: 'unknown' }))).toEqual({ kind: 'unmeasured', why: 'programme-state-unknown' });
    expect(readyStepsOf(tfacts({ ...ONE, pause: 'unmeasured' }))).toEqual({ kind: 'unmeasured', why: 'pause-unread' });
    expect(readyStepsOf(tfacts({ ...ONE, planWhy: 'plan unread' }))).toEqual({ kind: 'unmeasured', why: 'plan unread' });
  });
  it('a ready ticket with no numeric id in the map is unmeasured for the programme, never a step with a guessed id', () => {
    expect(readyStepsOf(tfacts({ ...ONE, noIds: ['t1'] }))).toEqual({ kind: 'unmeasured', why: 'ticket-id-unread' });
    // a ticket that is not ready needs no id: the map is read only for a ready step
    const r = readOnly({ epics: [ep('e1', [tk('t1'), tk('t2')])], phases: [ph('p1', [tref('t1')])], noIds: ['t2'] });
    expect(keys(r)).toEqual(['t1']);
  });
  it('a definite hold beats a doubt elsewhere', () => {
    expect(readyStepsOf(tfacts({ ...ONE, state: 'paused', pause: 'unmeasured' }))).toEqual({ kind: 'held', hold: 'programme-paused' });
  });
  it('a not-started declared ticket the current phase lists is a ready step, with its key, title, source, epic and phase', () => {
    const r = readOnly(ONE);
    expect(r.ready).toEqual<ReadyStep[]>([{
      ticketId: 1, ticketKey: 't1', title: 'T t1', source: 'plan', epic: { key: 'e1', title: 'Epic e1' }, phase: { key: 'p1', number: 1 },
    }]);
    expect(r.notReady.size).toBe(0);
    expect(r.hasCurrentPhase).toBe(true);
    expect(r.counts).toEqual({ skippedEmpty: 0, unsequenced: 0, unsequencedActiveEpic: 0, failedRetry: 0 });
  });
  it('a ticket whose status leaves not-started is not a candidate: a run holds it, an item waits on the operator', () => {
    const working: In = { epics: [ep('e1', [tk('t1', { state: 'started', runId: 7 })])], phases: ONE.phases!, runs: [wrun(7, 'working', { ticketKey: 't1' })] };
    for (const state of ['working', 'awaiting-review', 'merging', 'planned'] as const) {
      const r = readOnly({ ...working, runs: [wrun(7, state, { ticketKey: 't1' })] });
      expect([state, keys(r), classOf(r, 't1')]).toEqual([state, [], 'not-candidate']);
    }
    const waiting = readOnly({ ...working, openItems: [{ id: 1, runId: 7 }] });
    expect(classOf(waiting, 't1')).toBe('not-candidate');
  });
  it('an unreadable ticket status is unmeasured for the programme', () => {
    const lost: In = { epics: [ep('e1', [tk('t1', { state: 'started', runId: 9 })])], phases: ONE.phases! };
    expect(readyStepsOf(tfacts(lost))).toEqual({ kind: 'unmeasured', why: 'ticket-state-unknown' });
  });
  it('a dropped or done ticket is not a candidate', () => {
    const d = doneT('t2');
    const r = readOnly({
      epics: [ep('e1', [tk('t1', { state: 'dropped' }), d.ticket])], phases: ONE.phases!, runs: [d.run], done: [d.done], evidence: d.evidence,
    });
    expect([classOf(r, 't1'), classOf(r, 't2'), keys(r)]).toEqual(['not-candidate', 'not-candidate', []]);
  });
  it('a plan whose work map source is not "plan" yields no candidates', () => {
    const empty = readOnly({ epics: [], phases: [] });
    expect([keys(empty), empty.counts]).toEqual([[], { skippedEmpty: 0, unsequenced: 0, unsequencedActiveEpic: 0, failedRetry: 0 }]);
  });
});

describe('readyStepsOf: §3.1 eligibility, one filter per case', () => {
  it('an automatic ticket is not a candidate', () => {
    const r = readOnly({ epics: [ep('e1', [tk('run-9')])], phases: ONE.phases! });
    expect([keys(r), classOf(r, 'run-9')]).toEqual([[], 'not-candidate']);
  });
  it('a follow-up is never ready by itself; work, task and bug are', () => {
    const r = readOnly({
      epics: [ep('e1', [tk('t1', { kind: 'follow-up' }), tk('t2', { kind: 'task' }), tk('t3', { kind: 'bug' })])], phases: ONE.phases!,
    });
    expect([keys(r), classOf(r, 't1')]).toEqual([['t2', 't3'], 'not-candidate']);
  });
  it('a worker or inbound ticket is ready only when the current phase names it by its own key', () => {
    for (const source of ['worker', 'inbound', 'fleet'] as const) {
      const whole = readOnly({ epics: [ep('e1', [tk('t1', { source })])], phases: [ph('p1', [eref('e1')])] });
      expect([source, keys(whole), classOf(whole, 't1'), whole.counts.unsequenced]).toEqual([source, [], 'unsequenced', 1]);
      const named = readOnly({ epics: [ep('e1', [tk('t1', { source })])], phases: [ph('p1', [tref('t1')])] });
      expect([source, keys(named)]).toEqual([source, ['t1']]);
    }
  });
  it('a ticket stored started with no run is excluded', () => {
    const r = readOnly({ epics: [ep('e1', [tk('t1', { state: 'started', runId: null })])], phases: ONE.phases! });
    expect([keys(r), classOf(r, 't1')]).toEqual([[], 'not-candidate']);
  });
  it('a failed retry is counted and never ready: the retry path owns it', () => {
    const r = readOnly({ ...ONE, runs: [wrun(3, 'failed', { ticketKey: 't1' })] });
    expect([keys(r), classOf(r, 't1'), r.counts.failedRetry]).toEqual([[], 'failed-retry', 1]);
  });
  it('an epic that is not planned or active is not a live epic', () => {
    for (const state of ['done', 'dropped'] as const) {
      const r = readOnly({ epics: [ep('e1', [tk('t1')], { state })], phases: ONE.phases! });
      expect([state, keys(r), classOf(r, 't1')]).toEqual([state, [], 'not-candidate']);
    }
    const planned = readOnly({ epics: [ep('e1', [tk('t1')], { state: 'planned' })], phases: ONE.phases! });
    expect(keys(planned)).toEqual(['t1']);
  });
  it('the upkeep epic and a fleet ticket are never candidates', () => {
    const upkeep = readOnly({ epics: [ep('upkeep', [tk('t1')])], phases: [ph('p1', [eref('upkeep')])] });
    expect([keys(upkeep), classOf(upkeep, 't1')]).toEqual([[], 'not-candidate']);
    const fleet = readOnly({ epics: [ep('e1', [tk('fleet-pr-3')])], phases: ONE.phases! });
    expect([keys(fleet), classOf(fleet, 'fleet-pr-3')]).toEqual([[], 'not-candidate']);
  });
});

describe('readyStepsOf: the sequence, the current phase', () => {
  it('a ticket in a later phase is sequenced, and one in no live phase is unsequenced and counted', () => {
    const r = readOnly({
      epics: [ep('e1', [tk('t1'), tk('t2'), tk('t3')])], phases: [ph('p1', [tref('t1')]), ph('p2', [tref('t2')])],
    });
    expect([keys(r), classOf(r, 't2'), classOf(r, 't3'), r.counts.unsequenced, r.counts.unsequencedActiveEpic]).toEqual([['t1'], 'sequenced', 'unsequenced', 1, 0]);
  });
  it('a ticket carried out of the current phase is sequenced, its carry read as progress, never ready', () => {
    const r = readOnly({
      epics: [ep('e1', [tk('t1'), tk('t2')])], phases: [ph('p1', [tref('t1', 'p2', 100), tref('t2')]), ph('p2', [tref('t1')])],
    });
    expect([keys(r), classOf(r, 't1'), r.progress.get('t1')]).toEqual([['t2'], 'sequenced', 'carried-out']);
  });
  it('a phase with no work of its own is skipped and counted as empty', () => {
    const r = readOnly({
      epics: [ep('e1', [tk('t1'), tk('t0', { state: 'dropped' })])], phases: [ph('p0', [tref('t0')]), ph('p1', [tref('t1')])],
    });
    expect([keys(r), r.counts.skippedEmpty, r.hasCurrentPhase]).toEqual([['t1'], 1, true]);
    expect(r.ready[0]!.phase).toEqual({ key: 'p1', number: 2 });
  });
  it('a phase whose every ticket was carried out is read as finished, and is not counted', () => {
    const r = readOnly({
      epics: [ep('e1', [tk('t1')])], phases: [ph('p0', [tref('t1', 'p1', 100)]), ph('p1', [tref('t1')])],
    });
    expect([keys(r), r.counts.skippedEmpty, r.ready[0]!.phase.key]).toEqual([['t1'], 0, 'p1']);
  });
  it('a finished phase is passed and the next unfinished one is current', () => {
    const d = doneT('t0');
    const r = readOnly({
      epics: [ep('e1', [d.ticket, tk('t1')])], phases: [ph('p0', [tref('t0')]), ph('p1', [tref('t1')])],
      runs: [d.run], done: [d.done], evidence: d.evidence,
    });
    expect([keys(r), r.ready[0]!.phase.key]).toEqual([['t1'], 'p1']);
  });
  it('a live block that names the ticket defers it (Q2)', () => {
    const r = readOnly({ ...ONE, blocked: ['t1'] });
    expect([keys(r), classOf(r, 't1')]).toEqual([[], 'deferred']);
  });
  it('a current phase holding a done ticket whose evidence was not read makes the reading unmeasured, its finish being unknown', () => {
    const d = doneT('t0', null);
    const lost = readyStepsOf(tfacts({
      epics: [ep('e1', [d.ticket, tk('t1')])], phases: [ph('p0', [tref('t0'), tref('t1')])], runs: [d.run], done: [d.done], evidence: d.evidence,
    }));
    expect(lost).toEqual({ kind: 'unmeasured', why: 'evidence-unread' });
    const landing = doneT('t0', { holds: false, reason: 'the landing line could not be read (boom)' });
    expect(readyStepsOf(tfacts({
      epics: [ep('e1', [landing.ticket, tk('t1')])], phases: [ph('p0', [tref('t0'), tref('t1')])], runs: [landing.run], done: [landing.done],
      evidence: landing.evidence,
    }))).toEqual({ kind: 'unmeasured', why: 'evidence-unread' });
    const refuted = doneT('t0', { holds: false, reason: 'run 5 is failed, not done' });
    const r = readOnly({
      epics: [ep('e1', [refuted.ticket, tk('t1')])], phases: [ph('p0', [tref('t0'), tref('t1')])], runs: [refuted.run], done: [refuted.done],
      evidence: refuted.evidence,
    });
    expect(keys(r)).toEqual(['t1']);
  });
});

describe('readyStepsOf: no current phase', () => {
  it('a plan with no phases and an active-epic candidate: no ready step, hasCurrentPhase false, the active-epic subtotal 1', () => {
    const r = readOnly({ epics: [ep('e1', [tk('t1')])] });
    expect([keys(r), r.hasCurrentPhase, r.counts, classOf(r, 't1')]).toEqual([
      [], false, { skippedEmpty: 0, unsequenced: 1, unsequencedActiveEpic: 1, failedRetry: 0 }, 'unsequenced',
    ]);
  });
  it('a candidate in a planned epic of such a plan is unsequenced but not an active-epic one', () => {
    const r = readOnly({ epics: [ep('e1', [tk('t1')], { state: 'planned' })] });
    expect([r.counts.unsequenced, r.counts.unsequencedActiveEpic]).toEqual([1, 0]);
  });
  it('a plan whose phases are all finished with a candidate left answers the same', () => {
    const d = doneT('t0');
    const r = readOnly({
      epics: [ep('e1', [d.ticket, tk('t1')])], phases: [ph('p0', [tref('t0')])], runs: [d.run], done: [d.done], evidence: d.evidence,
    });
    expect([keys(r), r.hasCurrentPhase, r.counts.unsequenced, r.counts.unsequencedActiveEpic]).toEqual([[], false, 1, 1]);
  });
  it('a plan whose phases are all finished with no candidate left has no work: hasCurrentPhase false and every count 0', () => {
    const d = doneT('t0');
    const r = readOnly({ epics: [ep('e1', [d.ticket])], phases: [ph('p0', [tref('t0')])], runs: [d.run], done: [d.done], evidence: d.evidence });
    expect([keys(r), r.hasCurrentPhase, r.counts]).toEqual([[], false, { skippedEmpty: 0, unsequenced: 0, unsequencedActiveEpic: 0, failedRetry: 0 }]);
  });
  it('a plan with phases and a current one answers hasCurrentPhase true, even with a stray unsequenced candidate', () => {
    const r = readOnly({ epics: [ep('e1', [tk('t1'), tk('t2')])], phases: [ph('p1', [tref('t1')])] });
    expect([keys(r), r.hasCurrentPhase, r.counts.unsequenced, r.counts.unsequencedActiveEpic]).toEqual([['t1'], true, 1, 0]);
  });
});

describe('readyStepsOf: a ticket that stopped being ready reads as progress when its own act did it', () => {
  it('a run opened, a drop, a done, an epic dropped', () => {
    const d = doneT('t4');
    const r = readOnly({
      epics: [
        ep('e1', [tk('t1', { state: 'started', runId: 7 }), tk('t2', { state: 'dropped' }), d.ticket]),
        ep('e2', [tk('t5')], { state: 'dropped' }),
      ],
      phases: [ph('p1', [eref('e1'), eref('e2')])], runs: [wrun(7, 'working', { ticketKey: 't1' }), d.run], done: [d.done], evidence: d.evidence,
    });
    expect([r.progress.get('t1'), r.progress.get('t2'), r.progress.get('t4'), r.progress.get('t5')]).toEqual([
      'run-opened', 'ticket-dropped', 'ticket-done', 'epic-dropped',
    ]);
  });
});

// ── standing ready, and the suspension words ────────────────────────────────────────────────────────────────────────

describe('standsReady, openUnsuspendedCountOf and suspensionsOf', () => {
  it('standsReady: null answers true and each of the three step-side words false', () => {
    expect(standsReady(null)).toBe(true);
    for (const w of ['moving', 'cap-full', 'block'] as const) expect([w, standsReady(w)]).toEqual([w, false]);
  });
  it('the type admits no coordinator-side word', () => {
    // @ts-expect-error a coordinator-side word is not a step-side word: it defers delivery and never changes a count
    standsReady('limit');
    // @ts-expect-error `busy` is a coordinator-side word too
    standsReady('busy');
  });
  it('openUnsuspendedCountOf counts the rows whose step word stands ready', () => {
    const rows: { stepWord: StepSuspension | null }[] = [{ stepWord: null }, { stepWord: null }, { stepWord: 'cap-full' }, { stepWord: 'moving' }];
    expect(openUnsuspendedCountOf(rows)).toBe(2);
    expect(openUnsuspendedCountOf([])).toBe(0);
  });
  it.each<[readonly Suspension[], { step: StepSuspension | null; coord: CoordSuspension | null }]>([
    [['busy', 'cap-full'], { step: 'cap-full', coord: 'busy' }],
    [['renewing', 'moving'], { step: 'moving', coord: 'renewing' }],
    [['busy'], { step: null, coord: 'busy' }],
    [['coordinator-unmeasured'], { step: null, coord: 'coordinator-unmeasured' }],
    [['limit'], { step: null, coord: 'limit' }],
    [['limit', 'block'], { step: 'block', coord: 'limit' }],
    [[], { step: null, coord: null }],
    [['block', 'cap-full', 'moving'], { step: 'moving', coord: null }],
    [['renewing', 'limit', 'queued-mail', 'dialog', 'busy'], { step: null, coord: 'busy' }],
    [['renewing', 'limit', 'queued-mail'], { step: null, coord: 'queued-mail' }],
  ])('suspensionsOf %j takes each side\'s first word in that side\'s own order', (held, want) => {
    expect(suspensionsOf(held)).toEqual(want);
  });
});

// ── Table 2: the turn fact and the moving rule ──────────────────────────────────────────────────────────────────────

describe('turnFactOf: the marker decides first, then the ceiling, then the live word', () => {
  const busy = { ok: true, word: 'busy', since: NOW - MIN } as const;
  const noPane = { ok: false, reason: 'no-pane' } as const;
  it('the ceiling is 2 hours', () => {
    expect(UNATTENDED_TURN_CEILING_MS).toBe(2 * H);
  });
  it('a view that is not working is none whatever the live word says, a dead worker\'s no-pane read included', () => {
    for (const view of ['done', 'failed'] as const) {
      expect(turnFactOf(view, NOW - 5 * MIN, noPane, NOW)).toEqual({ fact: NONE, longTurn: false });
      expect(turnFactOf(view, NOW - 5 * MIN, busy, NOW)).toEqual({ fact: NONE, longTurn: false });
    }
  });
  it('a null view (no marker reads: absent, foreign) is unmeasured', () => {
    expect(turnFactOf(null, NOW - 5 * MIN, busy, NOW).fact.kind).toBe('unmeasured');
  });
  it('a working view with no turnAt is unmeasured', () => {
    expect(turnFactOf('working', null, busy, NOW).fact.kind).toBe('unmeasured');
  });
  it('a working view past the ceiling under no-pane is none with longTurn false, never unmeasured', () => {
    expect(turnFactOf('working', NOW - 2 * H - 10 * MIN, noPane, NOW)).toEqual({ fact: NONE, longTurn: false });
  });
  it('a working view past the ceiling under a busy word is none with longTurn set', () => {
    expect(turnFactOf('working', NOW - 2 * H - 10 * MIN, busy, NOW)).toEqual({ fact: NONE, longTurn: true });
  });
  it('the ceiling at its boundary: 1:59:59 is a turn in progress, 2:00:00 and past it is none with longTurn set', () => {
    expect(turnFactOf('working', NOW - (2 * H - 1000), busy, NOW)).toEqual({ fact: at(NOW - (2 * H - 1000)), longTurn: false });
    expect(turnFactOf('working', NOW - 2 * H, busy, NOW)).toEqual({ fact: NONE, longTurn: true });
    expect(turnFactOf('working', NOW - 2 * H - 1000, busy, NOW)).toEqual({ fact: NONE, longTurn: true });
  });
  it('under the ceiling, idle, shell and the raw waiting word are none; a busy word is the marker\'s turnAt', () => {
    for (const word of ['idle', 'shell', 'waiting']) {
      expect([word, turnFactOf('working', NOW - 5 * MIN, { ok: true, word, since: null }, NOW)]).toEqual([word, { fact: NONE, longTurn: false }]);
    }
    expect(turnFactOf('working', NOW - 5 * MIN, busy, NOW)).toEqual({ fact: at(NOW - 5 * MIN), longTurn: false });
  });
  it('under the ceiling, another word that maps to unknown is unmeasured, and so is a live read that did not read', () => {
    expect(turnFactOf('working', NOW - 5 * MIN, { ok: true, word: 'mystery', since: null }, NOW).fact.kind).toBe('unmeasured');
    expect(turnFactOf('working', NOW - 5 * MIN, noPane, NOW).fact.kind).toBe('unmeasured');
  });
});

describe('movingOf: Table 2, per run kind', () => {
  const fresh = (t = NOW - 29 * MIN - 59_000): Fact => at(t);
  const stale = (): Fact => at(NOW - 30 * MIN);
  it('producedAt, a tip first-seen time and the run\'s own dispatch are each moving inside 30 minutes and still at 30:00', () => {
    for (const field of ['producedAt', 'tipSeenAt', 'dispatchedAt'] as const) {
      const others = { producedAt: NONE, turn: NONE, tipSeenAt: NONE, dispatchedAt: NONE };
      expect([field, movingOf(rf({ ...others, [field]: fresh() }), NOW)]).toEqual([field, 'moving']);
      expect([field, movingOf(rf({ ...others, [field]: stale() }), NOW)]).toEqual([field, 'still']);
    }
  });
  it('a turn in progress is moving, and a fact that read no turn is not', () => {
    expect(movingOf(rf({ turn: at(NOW - 90 * MIN) }), NOW)).toBe('moving');
    expect(movingOf(rf({ turn: NONE }), NOW)).toBe('still');
  });
  it('merging and closing are moving, whatever the facts say', () => {
    for (const state of ['merging', 'closing'] as const) {
      expect([state, movingOf(rf({ state, producedAt: UNM, turn: UNM, tipSeenAt: UNM, dispatchedAt: UNM }), NOW)]).toEqual([state, 'moving']);
    }
  });
  it('a working run with every fact measured and stale is still: the state word is never read', () => {
    expect(movingOf(rf({ state: 'working', producedAt: stale(), tipSeenAt: stale(), dispatchedAt: stale() }), NOW)).toBe('still');
    expect(movingOf(rf({ state: 'planned', dispatchedAt: stale() }), NOW)).toBe('still');
  });
  it('a stale run with one fact unmeasured is unmeasured; a fresh fact still makes it moving beside an unmeasured one', () => {
    expect(movingOf(rf({ producedAt: stale(), tipSeenAt: UNM }), NOW)).toBe('unmeasured');
    expect(movingOf(rf({ producedAt: fresh(), tipSeenAt: UNM }), NOW)).toBe('moving');
  });
  it('an in-place run (turn, tip and dispatch unmeasured) is unmeasured unless it is at merging or closing', () => {
    const inPlace = { producedAt: UNM, turn: UNM, tipSeenAt: UNM, dispatchedAt: UNM };
    expect(movingOf(rf({ ...inPlace, state: 'working' }), NOW)).toBe('unmeasured');
    expect(movingOf(rf({ ...inPlace, state: 'merging' }), NOW)).toBe('moving');
  });
});

describe('readinessOf: the programme\'s reading', () => {
  it('a held or unmeasured ticket half is the reading', () => {
    expect(readinessOf(ufacts({ pause: 'set' }), NOW)).toEqual({ kind: 'held', hold: 'paused' });
    expect(readinessOf(ufacts({ planWhy: 'plan unread' }), NOW)).toEqual({ kind: 'unmeasured', why: 'plan unread' });
  });
  it('with no run it reads the ready list, not moving, no suspension', () => {
    const r = reading();
    expect([r.moving, r.longTurn, r.parkedRuns, r.suspensions, r.ready.map((s) => s.ticketKey)]).toEqual([false, false, 0, [], ['t1']]);
  });
  it('a moving run reads moving and lists its suspension, and the ready list still names the step', () => {
    const r = reading({ runs: [urun({ producedAt: at(NOW - 5 * MIN) })] });
    expect([r.moving, r.suspensions, r.ready.map((s) => s.ticketKey), r.parkedRuns]).toEqual([true, ['moving'], ['t1'], 0]);
  });
  it('a working run that is still is parked, and counted', () => {
    expect(reading({ runs: [urun({}, 7), urun({ producedAt: at(NOW - 5 * MIN) }, 8), urun({ state: 'planned' }, 9)] }).parkedRuns).toBe(1);
    expect(reading({ runs: [urun({}, 7)] }).parkedRuns).toBe(1);
  });
  it('a planned run is not moving and not unmeasured', () => {
    const r = reading({ runs: [urun({ state: 'planned', dispatchedAt: UNM, producedAt: UNM })] });
    expect([r.moving, r.suspensions]).toEqual([false, []]);
  });
  it('two runs of one worker each read their own dispatch time and share the marker and the tip row', () => {
    const shared = { producedAt: NONE, turn: NONE, tipSeenAt: at(NOW - 3 * H) };
    const r = reading({ runs: [urun({ ...shared, dispatchedAt: at(NOW - 3 * H) }, 7), urun({ ...shared, dispatchedAt: at(NOW - 2 * MIN) }, 8)] });
    expect(r.moving).toBe(true);
    expect(reading({ runs: [urun({ ...shared, dispatchedAt: at(NOW - 3 * H) }, 7), urun({ ...shared, dispatchedAt: at(NOW - 4 * H) }, 8)] }).moving).toBe(false);
  });
  it('a worker run with no judged input is unmeasured', () => {
    expect(readinessOf(ufacts({ runs: [{ runId: 7, inPlace: false, facts: null }] }), NOW)).toEqual({ kind: 'unmeasured', why: 'no-judged-input' });
  });
  it('an in-place run not at merging or closing is unmeasured, and one at merging is moving', () => {
    const facts = (state: RunFacts['state']): UnattendedRun => ({
      runId: 7, inPlace: true, facts: rf({ state, producedAt: UNM, turn: UNM, tipSeenAt: UNM, dispatchedAt: UNM }),
    });
    expect(readinessOf(ufacts({ runs: [facts('working')] }), NOW)).toEqual({ kind: 'unmeasured', why: 'in-place-run' });
    expect(reading({ runs: [facts('merging')] }).moving).toBe(true);
  });
  it('a fact whose read failed makes the programme unmeasured, named by that fact\'s own reason (Table 9b; D-9679)', () => {
    const tip: Fact = { kind: 'unmeasured', why: 'tipUnread' };
    const live: Fact = { kind: 'unmeasured', why: 'liveUnread' };
    expect(readinessOf(ufacts({ runs: [urun({ producedAt: NONE, tipSeenAt: tip })] }), NOW)).toEqual({ kind: 'unmeasured', why: 'tipUnread' });
    expect(readinessOf(ufacts({ runs: [urun({ producedAt: NONE, tipSeenAt: NONE, turn: live })] }), NOW)).toEqual({ kind: 'unmeasured', why: 'liveUnread' });
    // Two unread facts: the first in `movingOf`'s order (produced, tip, dispatch, turn) names the reading.
    expect(readinessOf(ufacts({ runs: [urun({ producedAt: UNM, tipSeenAt: tip })] }), NOW)).toEqual({ kind: 'unmeasured', why: 'unread' });
  });
  it('longTurn is carried from a run\'s facts to the reading: one run with it set gives it, none gives false', () => {
    expect(reading({ runs: [urun({ longTurn: true }, 7), urun({}, 8)] }).longTurn).toBe(true);
    expect(reading({ runs: [urun({}, 7), urun({}, 8)] }).longTurn).toBe(false);
  });
  it('the cap fact: full suspends cap-full, with freedSlot it is reported for capFullFreedSlot, room is no suspension', () => {
    const full = reading({ cap: { kind: 'full', freedSlot: false } });
    expect([full.suspensions, full.capFreedSlot]).toEqual([['cap-full'], false]);
    const freed = reading({ cap: { kind: 'full', freedSlot: true } });
    expect([freed.suspensions, freed.capFreedSlot]).toEqual([['cap-full'], true]);
    const room = reading({ cap: { kind: 'room' } });
    expect([room.suspensions, room.capFreedSlot]).toEqual([[], false]);
  });
  it('an unmeasured cap makes the programme unmeasured, never room', () => {
    expect(readinessOf(ufacts({ cap: { kind: 'unmeasured', why: 'cap read threw' } }), NOW)).toEqual({ kind: 'unmeasured', why: 'cap read threw' });
  });
  it('a live programme block suspends block, and an unreadable block read is unmeasured', () => {
    expect(reading({ blocks: { kind: 'read', value: true } }).suspensions).toEqual(['block']);
    expect(readinessOf(ufacts({ blocks: { kind: 'unmeasured', why: 'block read threw' } }), NOW)).toEqual({ kind: 'unmeasured', why: 'block read threw' });
  });
  it('the coordinator side is read live: a coordinator with no input, or an unmeasured live word, is coordinator-unmeasured', () => {
    expect(reading({ coordinator: null }).suspensions).toEqual(['coordinator-unmeasured']);
    const unread = coordOf({ worker: liveWorker('idle', { live: { ok: false, reason: 'unmeasured' } }) });
    expect(reading({ coordinator: unread }).suspensions).toEqual(['coordinator-unmeasured']);
    expect(reading({ coordinator: coordOf({ worker: { present: false } }) }).suspensions).toEqual(['coordinator-unmeasured']);
  });
  it('the coordinator side words: busy, dialog, queued mail, limit and renewing, in that side\'s order, beside a step word', () => {
    expect(reading({ coordinator: coordOf({ word: 'busy' }) }).suspensions).toEqual(['busy']);
    expect(reading({ coordinator: coordOf({ word: 'shell' }) }).suspensions).toEqual(['busy']);
    expect(reading({ coordinator: coordOf({ worker: liveWorker('idle', { dialogPending: true }) }) }).suspensions).toEqual(['dialog']);
    expect(reading({ coordinator: coordOf({ deliveries: [queued()] }) }).suspensions).toEqual(['queued-mail']);
    expect(reading({ coordinator: coordOf({ worker: liveWorker('idle', { limits: { five: 100, seven: 3 } }) }) }).suspensions).toEqual(['limit']);
    expect(reading({ renewing: true }).suspensions).toEqual(['renewing']);
    const both = reading({ renewing: true, coordinator: coordOf({ word: 'busy', deliveries: [queued()] }), cap: { kind: 'full', freedSlot: false } });
    expect(suspensionsOf(both.suspensions)).toEqual({ step: 'cap-full', coord: 'busy' });
    expect([...both.suspensions].sort()).toEqual(['busy', 'cap-full', 'queued-mail', 'renewing']);
  });
  it('coordinator-side doubt never changes the ready list', () => {
    expect(reading({ coordinator: null }).ready.map((s) => s.ticketKey)).toEqual(['t1']);
  });
  it('the counts and the class map come from the ticket half', () => {
    const r = reading({ epics: [ep('e1', [tk('t1'), tk('t2')])], phases: [ph('p1', [tref('t1')])] });
    expect([r.counts.unsequenced, r.notReady.get('t2'), r.hasCurrentPhase]).toEqual([1, 'unsequenced', true]);
  });
});

// ── the episode's steps ─────────────────────────────────────────────────────────────────────────────────────────────────

const step = (key: string): ReadyStep => ({
  ticketId: idOf(key), ticketKey: key, title: `T ${key}`, source: 'plan', epic: { key: 'e1', title: 'Epic e1' }, phase: { key: 'p1', number: 1 },
});
const readOf = (over: Partial<Extract<Readiness, { kind: 'read' }>> = {}): Extract<Readiness, { kind: 'read' }> => ({
  kind: 'read', program: 'prog-a', moving: false, ready: [step('t1')], notReady: new Map(), progress: new Map(),
  counts: { skippedEmpty: 0, unsequenced: 0, unsequencedActiveEpic: 0, failedRetry: 0 }, longTurn: false, hasCurrentPhase: true,
  parkedRuns: 0, suspensions: [], capFreedSlot: false, ...over,
});
const row = (o: Partial<EpisodeRow> = {}): EpisodeRow => ({
  program: 'prog-a', ticketId: 1, ticketKey: 't1', source: 'plan', coordinator: 'coord-a', startedAt: NOW - 40 * MIN, endedAt: null,
  endedBy: null, r1At: null, r2At: null, r3At: null, viaCeiling: false, r1Mail: null, delivery: null, parkedRuns: 0, contextAtR1: null,
  suspendedMs: 0, blockSuspendedMs: 0, stepWord: null, lastBlockedAt: null, rungsInLongTurn: 0, ...o,
});
const KEY = { program: 'prog-a', ticketId: 1, startedAt: NOW - 40 * MIN };
const steps = (open: readonly EpisodeRow[], r: Readiness, o: { coordinator?: string | null; lastJudgedAt?: number | null } = {}): readonly EpisodeStep[] =>
  episodeSteps(open, r, o.coordinator === undefined ? 'coord-a' : o.coordinator, o.lastJudgedAt === undefined ? NOW - MIN : o.lastJudgedAt, NOW);
const ends = (s: readonly EpisodeStep[]): string[] => s.flatMap((x) => (x.kind === 'end' ? [x.endedBy] : []));
const keeps = (s: readonly EpisodeStep[]) => s.flatMap((x) => (x.kind === 'keep' ? [x] : []));
const opens = (s: readonly EpisodeStep[]) => s.flatMap((x) => (x.kind === 'open' ? [x] : []));

describe('episodeSteps: opening, suspending, keeping', () => {
  it('opens an episode for a ready step with none open, carrying the ticket\'s own source, the coordinator, the time and the parked runs', () => {
    const s = steps([], readOf({ parkedRuns: 2 }));
    expect(s).toEqual([{
      kind: 'open', program: 'prog-a', ticketId: 1, ticketKey: 't1', source: 'plan', coordinator: 'coord-a', startedAt: NOW, parkedRuns: 2,
      stepWord: null,
    }]);
  });
  it('opens none for a ticket that already has an open episode, and keeps that one with no suspension', () => {
    const s = steps([row()], readOf());
    expect(opens(s)).toEqual([]);
    expect(keeps(s)).toEqual([{
      kind: 'keep', key: KEY, stepWord: null, suspensions: { step: null, coord: null }, suspendedAddMs: 0, blockSuspendedAddMs: 0, lastBlockedAt: null,
    }]);
  });
  it('opens none while a run moves, and suspends the open one: its startedAt kept, suspended time added, block time never', () => {
    const r = readOf({ moving: true, suspensions: ['moving'] });
    const s = steps([row(), ], { ...r, ready: [step('t1'), step('t2')] }, { lastJudgedAt: NOW - 2 * MIN });
    expect(opens(s)).toEqual([]);
    expect(ends(s)).toEqual([]);
    expect(keeps(s)).toEqual([{
      kind: 'keep', key: KEY, stepWord: 'moving', suspensions: { step: 'moving', coord: null }, suspendedAddMs: 2 * MIN, blockSuspendedAddMs: 0,
      lastBlockedAt: null,
    }]);
  });
  it('opens none with no coordinator bound', () => {
    expect(steps([], readOf(), { coordinator: null })).toEqual([]);
  });
  it('opens an episode under cap-full, born with that step word', () => {
    expect(opens(steps([], readOf({ suspensions: ['cap-full'] })))[0]!.stepWord).toBe('cap-full');
  });
  it('a block suspends and adds to both the suspended and the block-suspended time; a blocking word stamps lastBlockedAt', () => {
    const k = keeps(steps([row()], readOf({ suspensions: ['block'] }), { lastJudgedAt: NOW - 3 * MIN }));
    expect(k[0]).toMatchObject({ stepWord: 'block', suspendedAddMs: 3 * MIN, blockSuspendedAddMs: 3 * MIN, lastBlockedAt: NOW });
  });
  it('every blocking word stamps lastBlockedAt, and a deferring one does not', () => {
    for (const w of ['cap-full', 'block', 'limit', 'renewing'] as const) {
      expect([w, keeps(steps([row()], readOf({ suspensions: [w] })))[0]!.lastBlockedAt]).toEqual([w, NOW]);
    }
    for (const w of ['moving', 'busy', 'dialog', 'queued-mail', 'coordinator-unmeasured'] as const) {
      expect([w, keeps(steps([row()], readOf({ suspensions: [w] })))[0]!.lastBlockedAt]).toEqual([w, null]);
    }
  });
  it('a coordinator-side word adds suspended time and is the step\'s word nowhere: stepWord stays null', () => {
    const k = keeps(steps([row()], readOf({ suspensions: ['busy'] }), { lastJudgedAt: NOW - MIN }))[0]!;
    expect([k.stepWord, k.suspensions, k.suspendedAddMs]).toEqual([null, { step: null, coord: 'busy' }, MIN]);
  });
  it('the 24-hour block ceiling: past it the block no longer suspends that episode, adds no time and stamps nothing', () => {
    const past = row({ blockSuspendedMs: 24 * H });
    const k = keeps(steps([past], readOf({ suspensions: ['block'] })))[0]!;
    expect([k.stepWord, k.suspensions, k.suspendedAddMs, k.blockSuspendedAddMs, k.lastBlockedAt]).toEqual([null, { step: null, coord: null }, 0, 0, null]);
    const under = keeps(steps([row({ blockSuspendedMs: 24 * H - 1 })], readOf({ suspensions: ['block'] })))[0]!;
    expect(under.stepWord).toBe('block');
  });
  it('the ceiling is per episode: a sibling of an episode past it stays suspended', () => {
    const a = row({ blockSuspendedMs: 25 * H });
    const b = row({ ticketId: 2, ticketKey: 't2', blockSuspendedMs: 0 });
    const k = keeps(steps([a, b], { ...readOf({ suspensions: ['block'] }), ready: [step('t1'), step('t2')] }));
    expect(k.map((x) => x.stepWord)).toEqual([null, 'block']);
  });
  it('the ceiling does not lift cap-full, which still suspends and stamps an episode past it', () => {
    const k = keeps(steps([row({ blockSuspendedMs: 25 * H })], readOf({ suspensions: ['block', 'cap-full'] })))[0]!;
    expect([k.stepWord, k.lastBlockedAt, k.blockSuspendedAddMs]).toEqual(['cap-full', NOW, 0]);
  });
  it('the first pass of a programme (no stamp) adds no suspended time', () => {
    const k = keeps(steps([row()], readOf({ suspensions: ['moving'] }), { lastJudgedAt: null }))[0]!;
    expect(k.suspendedAddMs).toBe(0);
  });
});

describe('episodeSteps: the ends', () => {
  it('a moving run never ends an episode, and never as held:moving', () => {
    const s = steps([row()], readOf({ moving: true, suspensions: ['moving'] }));
    expect(ends(s)).toEqual([]);
  });
  it.each([
    ['paused', 'held:paused'], ['programme-paused', 'held:programme-paused'], ['programme-done', 'held:programme-done'],
    ['programme-abandoned', 'held:programme-abandoned'], ['plan-ended', 'held:plan-ended'],
  ] as const)('a programme-wide hold (%s) ends every open episode %s', (hold, word) => {
    expect(ends(steps([row(), row({ ticketId: 2, ticketKey: 't2' })], { kind: 'held', hold }))).toEqual([word, word]);
  });
  it('the state is read before the coordinator: a held programme with no coordinator ends held, not coordinator-changed', () => {
    expect(ends(steps([row()], { kind: 'held', hold: 'programme-paused' }, { coordinator: null }))).toEqual(['held:programme-paused']);
  });
  it('a changed coordinator, a new session id or none, ends the episode and opens a fresh one for the new coordinator', () => {
    const none = steps([row()], readOf(), { coordinator: null });
    expect(ends(none)).toEqual(['coordinator-changed']);
    expect(opens(none)).toEqual([]);
    const changed = steps([row()], readOf(), { coordinator: 'coord-b' });
    expect(ends(changed)).toEqual(['coordinator-changed']);
    expect(opens(changed).map((o) => [o.ticketKey, o.coordinator, o.startedAt])).toEqual([['t1', 'coord-b', NOW]]);
  });
  it.each([
    ['sequenced'], ['unsequenced'], ['failed-retry'], ['deferred'], ['not-candidate'],
  ] as const)('on a read reading, an episode whose ticket is not ready ends not-ready:%s', (cls) => {
    const s = steps([row()], readOf({ ready: [], notReady: new Map([['t1', cls]]) }));
    expect(ends(s)).toEqual([`not-ready:${cls}`]);
    expect(keeps(s)).toEqual([]);
  });
  it('a live block that names t1 ends the open episode on t1 exactly not-ready:deferred and touches no other ticket (U4-1, Table 5)', () => {
    const epics = [ep('e1', [tk('t1'), tk('t2')])];
    const phases = [ph('p1', [tref('t1'), tref('t2')])];
    const r = readinessOf(ufacts({ epics, phases, blocked: ['t1'] }), NOW);
    if (r.kind !== 'read') throw new Error('expected a read reading');
    expect([r.ready.map((s) => s.ticketKey), r.notReady.get('t1')]).toEqual([['t2'], 'deferred']);
    const s = steps([row(), row({ ticketId: 2, ticketKey: 't2' })], r);
    const endRows = s.flatMap((x) => (x.kind === 'end' ? [{ ticketId: x.key.ticketId, endedBy: x.endedBy }] : []));
    expect(endRows).toEqual([{ ticketId: 1, endedBy: 'not-ready:deferred' }]);
    expect(keeps(s).map((k) => k.key.ticketId)).toEqual([2]);
    expect(opens(s)).toEqual([]);
    const lapsed = readinessOf(ufacts({ epics, phases }), NOW);
    if (lapsed.kind !== 'read') throw new Error('expected a read reading');
    expect(opens(steps([], lapsed)).map((o) => o.ticketKey)).toEqual(['t1', 't2']);
  });
  it('a ticket the plan no longer lists ends not-ready:not-candidate', () => {
    expect(ends(steps([row()], readOf({ ready: [] })))).toEqual(['not-ready:not-candidate']);
  });
  it.each(['run-opened', 'ticket-dropped', 'ticket-done', 'carried-out', 'epic-dropped'] as const)('progress:%s ends the episode as progress', (what) => {
    const s = steps([row()], readOf({ ready: [], notReady: new Map([['t1', 'not-candidate']]), progress: new Map([['t1', what]]) }));
    expect(ends(s)).toEqual([`progress:${what}`]);
  });
  it('an unmeasured reading ends nothing and opens nothing', () => {
    expect(steps([row()], { kind: 'unmeasured', why: 'plan unread' })).toEqual([]);
    expect(steps([], { kind: 'unmeasured', why: 'plan unread' })).toEqual([]);
  });
  it('not-ready is applied only on a read reading: a held reading ends held, an unmeasured one nothing', () => {
    expect(ends(steps([row()], { kind: 'held', hold: 'paused' }))).toEqual(['held:paused']);
  });
  it('a gap past 24 hours ends every open episode, before judging; one still ready opens afresh', () => {
    const s = steps([row()], readOf(), { lastJudgedAt: NOW - 24 * H - 1 });
    expect(ends(s)).toEqual(['gap']);
    expect(opens(s).map((o) => [o.ticketKey, o.startedAt])).toEqual([['t1', NOW]]);
    expect(keeps(s)).toEqual([]);
  });
  it('a gap of exactly 24 hours keeps the episode; it only delays rungs', () => {
    expect(ends(steps([row()], readOf(), { lastJudgedAt: NOW - 24 * H }))).toEqual([]);
  });
  it('a gap ends the episodes even when the programme now reads unmeasured, and opens nothing', () => {
    const s = steps([row()], { kind: 'unmeasured', why: 'plan unread' }, { lastJudgedAt: NOW - 25 * H });
    expect([ends(s), opens(s)]).toEqual([['gap'], []]);
  });
});

// ── the rungs ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const facts = (o: Partial<RungFacts> = {}): RungFacts => ({
  coordinator: coordOf(), suspensions: { step: null, coord: null }, lastBlockedAt: null, watchNoticeAt: null, gapPass: false,
  operatorOwes: false, escalate: true, mailDisabled: false, live: false, ...o,
});
const r1Due = (o: Partial<EpisodeRow> = {}): EpisodeRow => row({ startedAt: NOW - 30 * MIN, ...o });
const notified = (v: ReturnType<typeof unattendedRung>): boolean => v.act === 'notify';

describe('unattendedRung: Table 8\'s thresholds', () => {
  it('r1 is due when the episode has been open 30 minutes: 29:59 gives none, 30:00 gives r1 to the coordinator', () => {
    expect(unattendedRung(row({ startedAt: NOW - 30 * MIN + 1000 }), facts(), NOW)).toEqual({ act: 'none' });
    expect(unattendedRung(r1Due(), facts(), NOW)).toEqual({ act: 'notify', rung: 1, to: 'coordinator', viaCeiling: false });
  });
  it('r2 falls due 60 minutes after r1, r3 four hours after r2, and nothing after r3', () => {
    const r1 = row({ startedAt: NOW - 3 * H, r1At: NOW - 60 * MIN });
    expect(unattendedRung(row({ startedAt: NOW - 3 * H, r1At: NOW - 60 * MIN + 1000 }), facts(), NOW)).toEqual({ act: 'none' });
    expect(unattendedRung(r1, facts(), NOW)).toEqual({ act: 'notify', rung: 2, to: 'coordinator', viaCeiling: false });
    const r2 = row({ startedAt: NOW - 9 * H, r1At: NOW - 5 * H, r2At: NOW - 4 * H });
    expect(unattendedRung(r2, facts(), NOW)).toEqual({ act: 'notify', rung: 3, to: 'operator', viaCeiling: false, push: true });
    expect(unattendedRung(row({ startedAt: NOW - 9 * H, r1At: NOW - 5 * H, r2At: NOW - 4 * H + 1000 }), facts(), NOW)).toEqual({ act: 'none' });
    expect(unattendedRung(row({ startedAt: NOW - 20 * H, r1At: NOW - 9 * H, r2At: NOW - 8 * H, r3At: NOW - 4 * H }), facts(), NOW)).toEqual({ act: 'none' });
  });
  it('r3 carries the escalation gate as its push flag', () => {
    const r2 = row({ startedAt: NOW - 9 * H, r1At: NOW - 5 * H, r2At: NOW - 4 * H });
    expect(unattendedRung(r2, facts({ escalate: false }), NOW)).toMatchObject({ act: 'notify', rung: 3, push: false });
  });
  it('a first judged pass after a gap does no rung, though the rung is due', () => {
    expect(notified(unattendedRung(r1Due(), facts({ gapPass: true }), NOW))).toBe(false);
    expect(notified(unattendedRung(r1Due(), facts({ gapPass: false }), NOW))).toBe(true);
  });
});

describe('unattendedRung: Table 5a\'s nine suspensions', () => {
  it.each<[string, RungFacts['suspensions']]>([
    ['moving', { step: 'moving', coord: null }],
    ['busy', { step: null, coord: 'busy' }],
    ['dialog', { step: null, coord: 'dialog' }],
    ['queued-mail', { step: null, coord: 'queued-mail' }],
    ['coordinator-unmeasured', { step: null, coord: 'coordinator-unmeasured' }],
  ])('the deferring %s holds the rung, and acts at once when cleared even with a stale blocking stamp', (_w, suspensions) => {
    expect(unattendedRung(r1Due(), facts({ suspensions }), NOW).act).toBe('hold');
    expect(notified(unattendedRung(r1Due(), facts({ lastBlockedAt: null }), NOW))).toBe(true);
    expect(notified(unattendedRung(r1Due(), facts({ lastBlockedAt: NOW - 11 * MIN }), NOW))).toBe(true);
  });
  it.each<[string, RungFacts['suspensions']]>([
    ['cap-full', { step: 'cap-full', coord: null }],
    ['block', { step: 'block', coord: null }],
    ['limit', { step: null, coord: 'limit' }],
    ['renewing', { step: null, coord: 'renewing' }],
  ])('the blocking %s holds the rung and, cleared, waits 10 minutes from lastBlockedAt', (_w, suspensions) => {
    expect(unattendedRung(r1Due(), facts({ suspensions, lastBlockedAt: NOW }), NOW).act).toBe('hold');
    expect(unattendedRung(r1Due(), facts({ lastBlockedAt: NOW - 10 * MIN + 1000 }), NOW).act).toBe('hold');
    expect(notified(unattendedRung(r1Due(), facts({ lastBlockedAt: NOW - 10 * MIN }), NOW))).toBe(true);
    expect(notified(unattendedRung(r1Due(), facts({ lastBlockedAt: null }), NOW))).toBe(true);
  });
  it('the grace counts from the stamp: 9:59 after it gives none, 10:00 gives the rung, a null stamp gives no grace', () => {
    expect(unattendedRung(r1Due(), facts({ lastBlockedAt: NOW - (10 * MIN - 1000) }), NOW).act).toBe('hold');
    expect(notified(unattendedRung(r1Due(), facts({ lastBlockedAt: NOW - 10 * MIN }), NOW))).toBe(true);
    expect(notified(unattendedRung(r1Due(), facts({ lastBlockedAt: null }), NOW))).toBe(true);
  });
  it('a held rung is not due to the grace before it is due at all: an episode not yet 30 minutes old is none', () => {
    expect(unattendedRung(row({ startedAt: NOW - 5 * MIN }), facts({ suspensions: { step: 'moving', coord: null } }), NOW)).toEqual({ act: 'none' });
  });
  it('r3 is held by every suspension too: any one stops the lane acting', () => {
    const r2 = row({ startedAt: NOW - 9 * H, r1At: NOW - 5 * H, r2At: NOW - 4 * H });
    expect(unattendedRung(r2, facts({ suspensions: { step: 'cap-full', coord: null } }), NOW).act).toBe('hold');
    expect(unattendedRung(r2, facts({ suspensions: { step: null, coord: 'busy' } }), NOW).act).toBe('hold');
  });
});

describe('unattendedRung: the coordinator\'s own holds, read as coordBall reads them', () => {
  it('no coordinator input holds, and so does a busy, shell or waiting word: only idle is at rest', () => {
    expect(unattendedRung(r1Due(), facts({ coordinator: null }), NOW).act).toBe('hold');
    for (const word of ['busy', 'shell', 'waiting']) {
      expect([word, unattendedRung(r1Due(), facts({ coordinator: coordOf({ word }) }), NOW).act]).toEqual([word, 'hold']);
    }
  });
  it('a pending dialog, an account limit and an unmeasured live read hold', () => {
    expect(unattendedRung(r1Due(), facts({ coordinator: coordOf({ worker: liveWorker('idle', { dialogPending: true }) }) }), NOW).act).toBe('hold');
    expect(unattendedRung(r1Due(), facts({ coordinator: coordOf({ worker: liveWorker('idle', { limits: { five: 100, seven: 1 } }) }) }), NOW).act).toBe('hold');
    expect(unattendedRung(r1Due(), facts({ coordinator: coordOf({ worker: liveWorker('idle', { live: { ok: false, reason: 'unmeasured' } }) }) }), NOW).act).toBe('hold');
  });
  it('mail queued to the coordinator holds', () => {
    expect(unattendedRung(r1Due(), facts({ coordinator: coordOf({ deliveries: [queued()] }) }), NOW).act).toBe('hold');
  });
});

describe('unattendedRung: the watch-notice clearance and what the operator owes', () => {
  it('no r1 or r2 within 30 minutes of any watch notice to the coordinator: 29:59 holds, 30:00 gives the rung', () => {
    expect(unattendedRung(r1Due(), facts({ watchNoticeAt: NOW - 30 * MIN + 1000 }), NOW).act).toBe('hold');
    expect(notified(unattendedRung(r1Due(), facts({ watchNoticeAt: NOW - 30 * MIN }), NOW))).toBe(true);
    const r2 = row({ startedAt: NOW - 3 * H, r1At: NOW - 60 * MIN });
    expect(unattendedRung(r2, facts({ watchNoticeAt: NOW - MIN }), NOW).act).toBe('hold');
  });
  it('the clearance does not hold r3, which goes to the operator', () => {
    const r2 = row({ startedAt: NOW - 9 * H, r1At: NOW - 5 * H, r2At: NOW - 4 * H });
    expect(notified(unattendedRung(r2, facts({ watchNoticeAt: NOW - MIN }), NOW))).toBe(true);
  });
  it('r3 holds while the operator owes the programme an answer, and r1 does not', () => {
    const r2 = row({ startedAt: NOW - 9 * H, r1At: NOW - 5 * H, r2At: NOW - 4 * H });
    expect(unattendedRung(r2, facts({ operatorOwes: true }), NOW).act).toBe('hold');
    expect(notified(unattendedRung(r1Due(), facts({ operatorOwes: true }), NOW))).toBe(true);
  });
});

describe('unattendedRung: viaCeiling, and the mail hold', () => {
  it('an episode through its block ceiling has a verdict with viaCeiling, and its sibling\'s has none', () => {
    expect(unattendedRung(r1Due({ blockSuspendedMs: 24 * H }), facts(), NOW)).toMatchObject({ act: 'notify', viaCeiling: true });
    expect(unattendedRung(r1Due({ blockSuspendedMs: 24 * H - 1 }), facts(), NOW)).toMatchObject({ act: 'notify', viaCeiling: false });
    expect(unattendedRung(r1Due({ ticketId: 2, ticketKey: 't2' }), facts(), NOW)).toMatchObject({ act: 'notify', viaCeiling: false });
  });
  it('unattendedMailHold holds r1 and r2 while mail-disabled stands and the row is Live; shadow and r3 pass', () => {
    const r1 = { act: 'notify', rung: 1, to: 'coordinator', viaCeiling: false } as const;
    const r2 = { act: 'notify', rung: 2, to: 'coordinator', viaCeiling: false } as const;
    const r3 = { act: 'notify', rung: 3, to: 'operator', viaCeiling: false, push: true } as const;
    expect(unattendedMailHold(r1, true, true)).toEqual({ act: 'hold', why: MAIL_DISABLED_MARKER });
    expect(unattendedMailHold(r2, true, true)).toEqual({ act: 'hold', why: MAIL_DISABLED_MARKER });
    expect(unattendedMailHold(r1, true, false)).toEqual(r1);
    expect(unattendedMailHold(r1, false, true)).toEqual(r1);
    expect(unattendedMailHold(r3, true, true)).toEqual(r3);
    expect(unattendedMailHold({ act: 'none' }, true, true)).toEqual({ act: 'none' });
  });
  it('the rung wraps its answer in the mail hold: held only while mail is disabled and the row is Live', () => {
    expect(unattendedRung(r1Due(), facts({ mailDisabled: true, live: true }), NOW)).toEqual({ act: 'hold', why: MAIL_DISABLED_MARKER });
    expect(notified(unattendedRung(r1Due(), facts({ mailDisabled: true, live: false }), NOW))).toBe(true);
    const r2 = row({ startedAt: NOW - 9 * H, r1At: NOW - 5 * H, r2At: NOW - 4 * H });
    expect(notified(unattendedRung(r2, facts({ mailDisabled: true, live: true }), NOW))).toBe(true);
  });
});

// ── the digest ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const due = (o: Partial<DueRung> & { key: DueRung['key'] }): DueRung => ({
  coordinator: 'coord-a', rung: 1, viaCeiling: false, longTurn: false, contextAtR1: null, ...o,
});

describe('unattendedDigest', () => {
  const a1 = due({
    key: { program: 'prog-a', ticketId: 1, startedAt: NOW - 50 * MIN }, viaCeiling: true, longTurn: true,
    contextAtR1: { runsInReviewOrMerging: 1, openItems: 2, asks: 0 },
  });
  const b1 = due({ key: { program: 'prog-b', ticketId: 11, startedAt: NOW - 40 * MIN }, contextAtR1: { runsInReviewOrMerging: 0, openItems: 0, asks: 3 } });
  it('two programmes of one coordinator answer one digest whose keys keep each due rung whole', () => {
    const out = unattendedDigest([b1, a1]);
    expect(out).toHaveLength(1);
    const d = out[0]!;
    expect(d.coordinator).toBe('coord-a');
    expect(d.due).toEqual([a1, b1]);
    expect(d.due[0]).toBe(a1);
    expect(d.due[0]!.viaCeiling).toBe(true);
    expect(d.due[1]!.viaCeiling).toBe(false);
    expect(d.due[0]!.contextAtR1).toEqual({ runsInReviewOrMerging: 1, openItems: 2, asks: 0 });
    expect(d.due[1]!.contextAtR1).toEqual({ runsInReviewOrMerging: 0, openItems: 0, asks: 3 });
  });
  it('the digest\'s key is the oldest named episode\'s: unattended:<program>:<ticketId>:<startedAt>:r<n>, the ticket\'s numeric id', () => {
    const d = unattendedDigest([b1, a1])[0]!;
    expect(d.key).toBe(`${UNATTENDED_MAIL_PREFIX}prog-a:1:${NOW - 50 * MIN}:r1`);
    const r2 = unattendedDigest([{ ...a1, rung: 2 }])[0]!;
    expect(r2.key).toBe(`${UNATTENDED_MAIL_PREFIX}prog-a:1:${NOW - 50 * MIN}:r2`);
  });
  it('programmes are ordered by their oldest episode, each programme\'s oldest named with the count of the others', () => {
    const a2 = due({ key: { program: 'prog-a', ticketId: 2, startedAt: NOW - 45 * MIN } });
    const a3 = due({ key: { program: 'prog-a', ticketId: 3, startedAt: NOW - 35 * MIN } });
    const d = unattendedDigest([b1, a3, a2, a1])[0]!;
    expect(d.programmes.map((p) => [p.program, p.named.key.ticketId, p.others])).toEqual([['prog-a', 1, 2], ['prog-b', 11, 0]]);
    expect(d.due.map((x) => x.key.ticketId)).toEqual([1, 2, 3, 11]);
    const flipped = unattendedDigest([
      due({ key: { program: 'prog-a', ticketId: 1, startedAt: NOW - 31 * MIN } }),
      due({ key: { program: 'prog-b', ticketId: 11, startedAt: NOW - 90 * MIN } }),
    ])[0]!;
    expect(flipped.programmes.map((p) => p.program)).toEqual(['prog-b', 'prog-a']);
  });
  it('one digest per coordinator, and a rung to the operator is no part of a digest', () => {
    const c = due({ coordinator: 'coord-b', key: { program: 'prog-c', ticketId: 21, startedAt: NOW - 33 * MIN } });
    const r3 = due({ rung: 3, key: { program: 'prog-a', ticketId: 9, startedAt: NOW - 9 * H } });
    const out = unattendedDigest([a1, c, r3]);
    expect(out.map((d) => d.coordinator)).toEqual(['coord-a', 'coord-b']);
    expect(out[0]!.due).toEqual([a1]);
    expect(unattendedDigest([])).toEqual([]);
    expect(unattendedDigest([r3])).toEqual([]);
  });
});

// ── source pins: what the plan's Step 3 says the decider reads ─────────────────────────────────────────────────────

const SRC = 'server/src/coord/unattended.ts';
describe('the decider\'s source, pinned by symbol', () => {
  it('unattendedRung calls stallSessionHolds and the keystroke reading, and wraps in unattendedMailHold, never stallMailDisabledHold', () => {
    const body = sourceOfSymbol(SRC, 'unattendedRung');
    expect(body).toContain('stallSessionHolds');
    expect(body).toContain('keystroke');
    expect(body).toContain('unattendedMailHold');
    expect(body).not.toContain('stallMailDisabledHold');
  });
  it('movingOf reads only Table 2\'s facts and the merging and closing states', () => {
    const body = sourceOfSymbol(SRC, 'movingOf');
    for (const bad of ['producedStart', 'stallReactivatedAt', 'producedLastCheckAt', 'working']) expect([bad, body.includes(bad)]).toEqual([bad, false]);
    expect(body).toContain('merging');
    expect(body).toContain('closing');
  });
  it('the mail-disabled word is the switch\'s constant, imported, never a quoted literal here', () => {
    const text = readFileSync(path.join(REPO_ROOT, SRC), 'utf8');
    expect(text).toContain('MAIL_DISABLED_MARKER');
    expect(text).not.toContain("'mail-disabled'");
    expect(text).not.toContain('"mail-disabled"');
  });
});
