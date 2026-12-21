// Run notice provenance remaining, Task 8: the three asks that mail from inside an item's own transaction: the end request
// ask (`endRequestRun`), the review kept ask (`routeReviewReleases`) and the close refused ask (`routeRefusals`). Each is driven
// through its own entry over a real store in a fixture HOME. Two are `send-unbound`: a changed recipient keeps the item and
// the mail, writes no evidence and logs once. The review kept ask is `hold`: a held answer throws `RunNoticeHeld` inside the
// raise callback, so the item rolls back with it and the lane's next pass raises it once. Neutral names (coord-a, worker-a).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { endRequestRun, type EndRequestDeps } from '../src/coord/endRequest.js';
import { routeReviewReleases, type ReviewReleaseSighting } from '../src/coord/reviewRelease.js';
import { routeRefusals, type RefusedClose } from '../src/coord/runCloseRefusals.js';
import { createRunCloseMemory, runClosePass, type RunCloseLaneDeps } from '../src/coord/runCloseLane.js';
import { createRunVerdicts } from '../src/coord/runVerdicts.js';
import { abandonRefusal } from '../src/coord/close.js';
import { RUNS_EXPIRE_NEVER_STARTED_MARKER } from '../../shared/switches.js';
import type { CoordStore } from '../src/coord/store.js';
import type { ChildReclaimSweepVerdict } from '../src/childReclaimSweep.js';
import { ASK_GRACE_MS } from '../src/askwindow.js';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { COORD, WORKER, countsOf, evidenceRows, newStore, plannedRun, readerSnapshot, wrapAnchor, wrapStore, workingRun, type AnchorRead } from './runNoticeFixture.js';

let warn: { mock: { calls: unknown[][] } };
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

const T = 1_790_000_000_000;
const lines = (): string[] => warn.mock.calls.map((c) => String(c[0]));
const unboundLines = (notice: string): string[] => lines().filter((l) => l.includes(`${notice} of run #`) && l.includes('sent unbound'));
const otherClaimant = (r: AnchorRead | null): AnchorRead | null => (r === null ? null : { ...r, claimedBy: 'coord-b' });
const items = (s: CoordStore): number => (s.db.prepare('SELECT count(*) AS c FROM operator_items').get() as { c: number }).c;
const mailOf = (s: CoordStore): { id: number; toId: string; runId: number | null; subject: string }[] =>
  s.db.prepare('SELECT id, toId, runId, subject FROM mail ORDER BY id').all() as unknown as { id: number; toId: string; runId: number | null; subject: string }[];
const newestMove = (s: CoordStore, runId: number): number => (s.db.prepare(
  'SELECT MAX(id) AS id FROM run_events WHERE runId = ? AND fromState <> toState').get(runId) as { id: number }).id;

/** Inspect the real transaction of `member` after its mail callback (the argument at `queueAt`), and optionally fail it before
 *  commit. The anchor read answers `rewrite`'s answer, so the notice goes out unbound. */
function inspectedQueue(real: CoordStore, notice: string, fail: boolean, member: 'raiseItemWithMail' | 'moveItemWithMail',
  queueAt: number, rewrite: (r: AnchorRead | null) => AnchorRead | null) {
  let callbackRan = false;
  let warningsBeforeCommit = -1;
  let committed = false;
  const coord = wrapStore(real, {
    runNoticeAnchor: (call, args) => rewrite(call(...args) as AnchorRead | null),
    [member]: (call, args) => {
      const queue = args[queueAt] as (...a: unknown[]) => unknown;
      args[queueAt] = (...a: unknown[]) => {
        const result = queue(...a);
        callbackRan = true;
        warningsBeforeCommit = unboundLines(notice).length;
        if (fail) throw new Error('injected failure after mail');
        return result;
      };
      const result = call(...args);
      committed = true;
      return result;
    },
  });
  return { coord, observed: () => ({ callbackRan, warningsBeforeCommit, committed }) };
}
const inspectedRaise = (real: CoordStore, notice: string, fail: boolean) =>
  inspectedQueue(real, notice, fail, 'raiseItemWithMail', 3, otherClaimant);
/** The same for an item's move with its mail (`moveItemWithMail`'s queue is its seventh argument), the answer unbound by another programme. */
const inspectedMove = (real: CoordStore, notice: string, fail: boolean) =>
  inspectedQueue(real, notice, fail, 'moveItemWithMail', 6, otherProgramme);

// ---- the end request ask ----------------------------------------------------------------------------------------------

const endDeps = (coord: CoordStore): EndRequestDeps => ({ coord, now: () => T, verdictOf: () => null });
const ask = (coord: CoordStore, runId: number, by = WORKER): ReturnType<typeof endRequestRun> => endRequestRun(endDeps(coord), runId, by, 'It can never finish.');

describe('the end request ask', () => {
  it('bound: the item, the mail (runId null) and one evidence row commit together', () => {
    const s = newStore();
    const run = workingRun(s);
    const before = readerSnapshot(s, run);
    const out = ask(s, run);
    expect(readerSnapshot(s, run)).toStrictEqual(before);
    expect(out.ok).toBe(true);
    expect(items(s)).toBe(1);
    const mails = mailOf(s);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ toId: COORD, runId: null });
    expect(evidenceRows(s)).toEqual([{ mailId: mails[0]!.id, runId: run, program: 'prog-a', eventId: newestMove(s, run), notice: 'end-request-ask' }]);
    expect(unboundLines('end-request-ask')).toEqual([]);
  });

  it('no-witness: a planned run sends the mail unbound, with no evidence and one warn', () => {
    const s = newStore();
    const run = plannedRun(s);
    expect(ask(s, run).ok).toBe(true);
    expect(items(s)).toBe(1);
    expect(mailOf(s)).toHaveLength(1);
    expect(countsOf(s).evidence).toBe(0);
    expect(unboundLines('end-request-ask')).toHaveLength(1);
  });

  it('a changed recipient (the case that kills a flip to hold: held, the item would roll back): item and mail kept, no evidence, one warn', () => {
    const real = newStore();
    const run = workingRun(real);
    expect(ask(wrapAnchor(real, otherClaimant), run).ok).toBe(true);
    expect(items(real)).toBe(1);
    expect(mailOf(real)).toHaveLength(1);
    expect(countsOf(real).evidence).toBe(0);
    expect(unboundLines('end-request-ask')).toHaveLength(1);
  });

  it.each([false, true])('warns only after the item transaction commits (failure=%s)', (fail) => {
    const real = newStore();
    const run = workingRun(real);
    const inspected = inspectedRaise(real, 'end-request-ask', fail);
    if (fail) expect(() => ask(inspected.coord, run)).toThrow('injected failure after mail');
    else expect(ask(inspected.coord, run).ok).toBe(true);
    expect(inspected.observed()).toEqual({ callbackRan: true, warningsBeforeCommit: 0, committed: !fail });
    expect(items(real)).toBe(fail ? 0 : 1);
    expect(countsOf(real)).toMatchObject({ mails: fail ? 0 : 1, deliveries: fail ? 0 : 1, evidence: 0 });
    expect(unboundLines('end-request-ask')).toHaveLength(fail ? 0 : 1);
  });

  it('mails only when held and with a claimant: the coordinator\'s own ask, and a run with no claimant, give the item and no mail', () => {
    const s = newStore();
    const own = workingRun(s);
    expect(ask(s, own, COORD).ok).toBe(true);
    const ownerless = workingRun(s);
    s.db.prepare('UPDATE runs SET claimedBy = NULL WHERE id = ?').run(ownerless);
    expect(ask(s, ownerless).ok).toBe(true);
    expect(items(s)).toBe(2);
    expect(countsOf(s)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
    expect(unboundLines('end-request-ask')).toEqual([]);
  });
});

// ---- the review kept ask ----------------------------------------------------------------------------------------------

function reviewFixture(s: CoordStore, o: { claimedBy?: string | null; witnessed?: boolean } = {}): { work: number; review: number; sighting: ReviewReleaseSighting; judged: Map<string, ChildReclaimSweepVerdict> } {
  const open = (kind: 'work' | 'review', reviews: number | null): number => {
    const r = s.openRun({ program: 'prog-a', title: 'Prog A', project: 'project-a', wave: 1, waveOf: null, claimedBy: COORD, kind, reviews });
    if (!('id' in r)) throw new Error('fixture: openRun refused');
    return r.id;
  };
  const work = open('work', null);
  const review = open('review', work);
  if (o.witnessed !== false) {
    s.markDispatched(work, 'worker-w', 'worker-w', 'ws/worker-w', false);
    for (const to of ['dispatched', 'working'] as const) expect(s.advance(work, to, 'test').ok, to).toBe(true);
  }
  s.markDispatched(review, 'demo-rv', 'demo-rv', 'ws/demo-rv', false);
  for (const to of ['dispatched', 'working', 'done'] as const) expect(s.advance(review, to, 'test').ok, to).toBe(true);
  if (o.claimedBy === null) s.db.prepare('UPDATE runs SET claimedBy = NULL WHERE id = ?').run(work);
  const stale: ChildReclaimSweepVerdict = { eligible: false, why: 'review-report-stale', runId: review };
  return { work, review, sighting: { sessionId: 'demo-rv', reviewRunId: review, reviewedRunId: work }, judged: new Map([['demo-rv', stale]]) };
}

describe('the review kept ask', () => {
  it('bound: the item, the mail (runId null) and one evidence row commit together', () => {
    const s = newStore();
    const f = reviewFixture(s);
    const before = readerSnapshot(s, f.work);
    const out = routeReviewReleases({ coord: s }, [f.sighting], f.judged, T);
    expect(readerSnapshot(s, f.work)).toStrictEqual(before);
    expect(out.raised).toHaveLength(1);
    const mails = mailOf(s);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ toId: COORD, runId: null });
    expect(evidenceRows(s)).toEqual([{ mailId: mails[0]!.id, runId: f.work, program: 'prog-a', eventId: newestMove(s, f.work), notice: 'review-kept-ask' }]);
  });

  it('no-witness: a reviewed run with no transition sends the mail unbound in hold mode, with no evidence', () => {
    const s = newStore();
    const f = reviewFixture(s, { witnessed: false });
    const out = routeReviewReleases({ coord: s }, [f.sighting], f.judged, T);
    expect(out.raised).toHaveLength(1);
    expect(mailOf(s)).toHaveLength(1);
    expect(countsOf(s).evidence).toBe(0);
  });

  it('a changed recipient holds: no item, no mail, no evidence, a warn that it is raised again next pass; the next pass raises once', () => {
    const real = newStore();
    const f = reviewFixture(real);
    const out = routeReviewReleases({ coord: wrapAnchor(real, otherClaimant) }, [f.sighting], f.judged, T);
    expect(out.raised).toEqual([]);
    expect(items(real)).toBe(0);
    expect(countsOf(real)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
    expect(lines().filter((l) => l.includes('raised again next pass'))).toHaveLength(1);
    const next = routeReviewReleases({ coord: real }, [f.sighting], f.judged, T + 1);
    expect(next.raised).toHaveLength(1);
    expect(items(real)).toBe(1);
    expect(mailOf(real)).toHaveLength(1);
    expect(evidenceRows(real)).toHaveLength(1);
  });

  it('a run that has gone from the anchor holds too', () => {
    const real = newStore();
    const f = reviewFixture(real);
    const out = routeReviewReleases({ coord: wrapAnchor(real, () => null) }, [f.sighting], f.judged, T);
    expect(out.raised).toEqual([]);
    expect(items(real)).toBe(0);
    expect(countsOf(real).mails).toBe(0);
  });

  it('with no coordinator the item is raised and nobody is mailed, with no evidence', () => {
    const s = newStore();
    const f = reviewFixture(s, { claimedBy: null });
    const out = routeReviewReleases({ coord: s }, [f.sighting], f.judged, T);
    expect(out.raised).toHaveLength(1);
    expect(countsOf(s)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
  });
});

// ---- the close refused ask --------------------------------------------------------------------------------------------

const laneRun = (s: CoordStore, id: number) => s.runCloseRuns().find((x) => x.id === id)!;
const refused = (s: CoordStore, id: number, over: Partial<RefusedClose> = {}): RefusedClose =>
  ({ run: laneRun(s, id), row: 'never-started', reason: 'child-marker-unreadable', claimant: COORD, lives: true, held: true, ...over });
const route = (s: CoordStore, rs: RefusedClose[], now = T): ReturnType<typeof routeRefusals> => routeRefusals({ coord: s, abandonRefusal: () => null }, rs, now);

describe('the close refused ask', () => {
  it('bound: the held item, the mail (runId null) and one evidence row commit together', () => {
    const s = newStore();
    const run = workingRun(s);
    const before = readerSnapshot(s, run);
    const out = route(s, [refused(s, run)]);
    expect(readerSnapshot(s, run)).toStrictEqual(before);
    expect(out.raised).toHaveLength(1);
    expect(out.told).toEqual([run]);
    const mails = mailOf(s);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ toId: COORD, runId: null });
    expect(evidenceRows(s)).toEqual([{ mailId: mails[0]!.id, runId: run, program: 'prog-a', eventId: newestMove(s, run), notice: 'close-refused-ask' }]);
    expect(unboundLines('close-refused-ask')).toEqual([]);
  });

  it('no-witness through the close lane: a planned bound run with an unreadable child marker and living coordinator', async () => {
    const s = newStore();
    const opened = s.openRun({ program: 'prog-a', title: 'planned', project: 'project-a', wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in opened)) throw new Error('fixture: openRun refused');
    const run = opened.id;
    const H = 3_600_000;
    let now = T;
    s.db.prepare('UPDATE runs SET openedAt = ? WHERE id = ?').run(T - 100 * H, run);
    // The first pass establishes the lane's own warning before the session is bound.
    s.setRunCloseAnchor('never-started', 'prog-a', { firstAt: T - 49 * H, lastAt: T - 60_000 });
    const deps: RunCloseLaneDeps = {
      coord: s, verdicts: createRunVerdicts(), memory: createRunCloseMemory(), now: () => now,
      registryNames: async () => [RUNS_EXPIRE_NEVER_STARTED_MARKER],
      measure: async (id) => id === COORD ? { state: 'alive', why: 'live' } : { state: 'dead', cause: 'orphan', why: 'gone' },
      claimantBusyAt: () => null,
      branchFacts: async () => ({ readAt: now, openPr: false, unpushed: false }),
      childMark: async () => ({ kind: 'unreadable' }),
      abandonRefusal: (id) => abandonRefusal(s, id),
      serial: async (_coord, fn) => fn(async () => { throw new Error('unexpected close'); }),
    };
    const first = await runClosePass(deps);
    expect(first.warned).toContain('prog-a');
    s.markDelivered(s.runCloseWarning('prog-a')!.deliveryId, now);
    now = T + 30 * H;
    s.setRunCloseAnchor('never-started', 'prog-a', { firstAt: T - 49 * H, lastAt: now - 60_000 });
    s.setSession(run, WORKER);
    expect(s.runNoticeAnchor(run)).toMatchObject({ state: 'planned', sessionId: WORKER, claimedBy: COORD, transitionId: null });
    const out = await runClosePass(deps);
    expect(out.held).toBeNull();
    const open = s.openCloseRefusedItems();
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ runId: run, heldUntil: now + ASK_GRACE_MS });
    const mailed = mailOf(s).filter((m) => m.subject.startsWith('close refused:'));
    expect(mailed).toHaveLength(1);
    expect(mailed[0]).toMatchObject({ toId: COORD, runId: null });
    expect(countsOf(s).evidence).toBe(0);
    expect(unboundLines('close-refused-ask')).toHaveLength(1);
    expect(unboundLines('close-refused-ask')[0]).toContain('no-witness');
  });

  it('a changed recipient (the case that kills a flip to hold): item and mail kept, no evidence, one warn', () => {
    const real = newStore();
    const run = workingRun(real);
    const out = route(wrapAnchor(real, otherClaimant), [refused(real, run)]);
    expect(out.raised).toHaveLength(1);
    expect(items(real)).toBe(1);
    expect(mailOf(real)).toHaveLength(1);
    expect(countsOf(real).evidence).toBe(0);
    expect(unboundLines('close-refused-ask')).toHaveLength(1);
  });

  it.each([false, true])('warns only after the item transaction commits (failure=%s)', (fail) => {
    const real = newStore();
    const run = workingRun(real);
    const inspected = inspectedRaise(real, 'close-refused-ask', fail);
    const out = route(inspected.coord, [refused(real, run)]);
    expect(out.raised).toHaveLength(fail ? 0 : 1);
    expect(inspected.observed()).toEqual({ callbackRan: true, warningsBeforeCommit: 0, committed: !fail });
    expect(items(real)).toBe(fail ? 0 : 1);
    expect(countsOf(real)).toMatchObject({ mails: fail ? 0 : 1, deliveries: fail ? 0 : 1, evidence: 0 });
    expect(unboundLines('close-refused-ask')).toHaveLength(fail ? 0 : 1);
  });

  it('a redraw: an open item whose doors changed is settled, and the new one is raised and mailed once', () => {
    const s = newStore();
    const run = workingRun(s);
    const first = route(s, [refused(s, run, { reason: 'absent-claimant', lives: false, held: false, claimant: null })], T - 2 * ASK_GRACE_MS);
    expect(first.raised).toHaveLength(1);
    expect(countsOf(s).mails).toBe(0);
    const second = route(s, [refused(s, run)], T);
    expect(second.settled).toEqual(first.raised);
    expect(second.raised).toHaveLength(1);
    expect(mailOf(s)).toHaveLength(1);
    expect(evidenceRows(s)).toHaveLength(1);
  });

  it('a refusal routed to an item with no claimant to tell gives the item and no mail', () => {
    const s = newStore();
    const run = workingRun(s);
    const out = route(s, [refused(s, run, { reason: 'absent-claimant', lives: false, held: false, claimant: null })]);
    expect(out.raised).toHaveLength(1);
    expect(countsOf(s)).toMatchObject({ mails: 0, deliveries: 0, evidence: 0 });
  });
});

// ---- the end request's two answers: the coordinator's withdraw and the operator's decline (PR B, Task 9) ---------------------
// Both mail the asker inside the item's own move (`moveItemWithMail`), `send-unbound`, bound to the run's newest transition and
// its programme. They are driven through their production doors over a fixture HOME. The mails keep their run-less shape
// (`runId` null, as today); the evidence names the run. No door answers a new word: each body is today's.
let routeApp: FastifyInstance | null = null;
afterEach(async () => { await routeApp?.close(); routeApp = null; });

const as = (who: string): { byId: string; byUuid: string } => ({ byId: who, byUuid: `u-${who}` });
const otherProgramme = (r: AnchorRead | null): AnchorRead | null => (r === null ? null : { ...r, program: 'prog-b' });

/** `wrap` puts a store wrapper under the routes (the real store stays the rig's `coord`, for reading back). */
async function answerRig(wrap: (real: CoordStore) => CoordStore = (real) => real) {
  const home = mkTmp('ccrc-notice-answers-');
  for (const id of [COORD, WORKER]) seedRow(home, id, { project: 'project-a' });
  const coord = newStore('ccrc-notice-answers-store-');
  routeApp = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord: wrap(coord) }, new Bus());
  const raise = async (run: number, by: string): Promise<number> => {
    const res = await routeApp!.inject({ method: 'POST', url: `/api/runs/${run}/end-request`,
      headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN }, payload: { ...as(by), why: 'It can never finish.' } });
    expect(res.statusCode, res.body).toBe(200);
    return (res.json() as { id: number }).id;
  };
  return { coord, raise,
    withdraw: (id: number) => routeApp!.inject({ method: 'POST', url: `/api/items/${id}/withdraw`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN }, payload: as(COORD) }),
    decline: (id: number) => routeApp!.inject({ method: 'POST', url: `/api/items/${id}/decline` }) };
}
/** The mails that tell an asker its request ended, with their senders. */
const endedMail = (s: CoordStore, toId: string): { id: number; fromId: string; toId: string; runId: number | null; subject: string }[] =>
  s.db.prepare("SELECT id, fromId, toId, runId, subject FROM mail WHERE subject LIKE 'end request: item %' AND toId = ? ORDER BY id").all(toId) as never;
/** The evidence rows of one notice word. */
const evidenceFor = (s: CoordStore, notice: string) => evidenceRows(s).filter((r) => r.notice === notice);

/** A run of another programme, opened first and left planned, so the next run's id (2) is not the id its first item gets (1). */
const earlierRun = (s: CoordStore): void => {
  expect(s.openRun({ program: 'prog-early', title: 'earlier', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'coord-early' })).toHaveProperty('id', 1);
};

const ANSWERS = [
  { notice: 'end-request-withdrawn', verb: 'withdrawn', asker: WORKER, from: 'coordinator',
    answer: (r: Awaited<ReturnType<typeof answerRig>>, id: number) => r.withdraw(id), body: { ok: true } },
  { notice: 'end-request-declined', verb: 'declined', asker: COORD, from: 'operator',
    answer: (r: Awaited<ReturnType<typeof answerRig>>, id: number) => r.decline(id), body: { ok: true, item: { state: 'dismissed' } } },
] as const;

describe.each(ANSWERS)('the end request $verb answer ($notice, send-unbound)', (a) => {
  it('bound at working: the mail is run-less from the right sender, and one evidence row names the run and its newest transition', async () => {
    const r = await answerRig();
    const run = workingRun(r.coord);
    const id = await r.raise(run, a.asker);
    const before = readerSnapshot(r.coord, run);
    const res = await a.answer(r, id);
    expect(readerSnapshot(r.coord, run)).toStrictEqual(before);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject(a.body);
    const told = endedMail(r.coord, a.asker);
    expect(told).toEqual([expect.objectContaining({ fromId: a.from, toId: a.asker, runId: null, subject: `end request: item ${id}: run ${run} ${a.verb}` })]);
    expect(evidenceFor(r.coord, a.notice)).toEqual([{ mailId: told[0]!.id, runId: run, program: 'prog-a', eventId: newestMove(r.coord, run), notice: a.notice }]);
    expect(unboundLines(a.notice)).toEqual([]);
  });

  it('no witness: a run opened at planned with its session bound mails the asker with no evidence and one warn line', async () => {
    const r = await answerRig();
    const run = plannedRun(r.coord);
    const id = await r.raise(run, a.asker);
    expect((await a.answer(r, id)).statusCode).toBe(200);
    expect(endedMail(r.coord, a.asker)).toHaveLength(1);
    expect(evidenceFor(r.coord, a.notice)).toEqual([]);
    expect(unboundLines(a.notice)).toEqual([`ccrc-server: ${a.notice} of run #${run} sent unbound (no-witness)`]);
  });

  it('programme compare (the killer of a flip to hold and of a dropped programme): another programme read -> the move and the mail are kept, no evidence, run-gone, the same body', async () => {
    const r = await answerRig();
    const run = workingRun(r.coord);
    const id = await r.raise(run, a.asker);
    const real = r.coord.runNoticeAnchor.bind(r.coord);
    vi.spyOn(r.coord, 'runNoticeAnchor').mockImplementation((runId) => otherProgramme(real(runId)));
    const res = await a.answer(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject(a.body);
    expect(r.coord.itemById(id)!.state).not.toBe('open');
    expect(endedMail(r.coord, a.asker)).toHaveLength(1);
    expect(evidenceFor(r.coord, a.notice)).toEqual([]);
    expect(unboundLines(a.notice)).toEqual([`ccrc-server: ${a.notice} of run #${run} sent unbound (run-gone)`]);
  });

  it('the recipient is not compared (its want is the programme alone): another claimant read still binds', async () => {
    const r = await answerRig();
    const run = workingRun(r.coord);
    const id = await r.raise(run, a.asker);
    const real = r.coord.runNoticeAnchor.bind(r.coord);
    vi.spyOn(r.coord, 'runNoticeAnchor').mockImplementation((runId) => otherClaimant(real(runId)));
    expect((await a.answer(r, id)).statusCode).toBe(200);
    expect(evidenceFor(r.coord, a.notice)).toHaveLength(1);
    expect(unboundLines(a.notice)).toEqual([]);
  });

  // The run's id and its item's id differ here (an earlier run takes run 1, so run 2 carries item 1): a slip that binds or warns
  // by the ITEM's id where the RUN's belongs passes every case above, where both ids are 1.
  it('the run id is not the item id, bound: the evidence row names the run', async () => {
    const r = await answerRig();
    earlierRun(r.coord);
    const run = workingRun(r.coord);
    const id = await r.raise(run, a.asker);
    expect(id).not.toBe(run);
    expect((await a.answer(r, id)).statusCode).toBe(200);
    expect(evidenceFor(r.coord, a.notice)).toEqual([expect.objectContaining({ runId: run, eventId: newestMove(r.coord, run) })]);
    expect(unboundLines(a.notice)).toEqual([]);
    expect(endedMail(r.coord, a.asker)).toEqual([expect.objectContaining({ subject: `end request: item ${id}: run ${run} ${a.verb}` })]);
  });

  it('the run id is not the item id, unbound: the warn line names the run', async () => {
    const r = await answerRig();
    earlierRun(r.coord);
    const run = workingRun(r.coord);
    const id = await r.raise(run, a.asker);
    expect(id).not.toBe(run);
    const real = r.coord.runNoticeAnchor.bind(r.coord);
    vi.spyOn(r.coord, 'runNoticeAnchor').mockImplementation((runId) => otherProgramme(real(runId)));
    expect((await a.answer(r, id)).statusCode).toBe(200);
    expect(evidenceFor(r.coord, a.notice)).toEqual([]);
    expect(unboundLines(a.notice)).toEqual([`ccrc-server: ${a.notice} of run #${run} sent unbound (run-gone)`]);
    expect(endedMail(r.coord, a.asker)).toEqual([expect.objectContaining({ subject: `end request: item ${id}: run ${run} ${a.verb}` })]);
  });

  it.each([false, true])('warns only after the item transaction commits (failure=%s)', async (fail) => {
    let inspected: ReturnType<typeof inspectedMove> | null = null;
    const r = await answerRig((real) => (inspected = inspectedMove(real, a.notice, fail)).coord);
    const run = workingRun(r.coord);
    const id = await r.raise(run, a.asker);
    const state = r.coord.itemById(id)!.state;
    const res = await a.answer(r, id);
    expect(inspected!.observed()).toEqual({ callbackRan: true, warningsBeforeCommit: 0, committed: !fail });
    if (fail) {
      expect(res.statusCode).toBe(500);
      expect(r.coord.itemById(id)!.state).toBe(state);
      expect(endedMail(r.coord, a.asker)).toEqual([]);
      expect(evidenceFor(r.coord, a.notice)).toEqual([]);
      expect(unboundLines(a.notice)).toEqual([]);
    } else {
      expect(res.statusCode, res.body).toBe(200);
      expect(r.coord.itemById(id)!.state).not.toBe(state);
      expect(endedMail(r.coord, a.asker)).toHaveLength(1);
      expect(evidenceFor(r.coord, a.notice)).toEqual([]);
      expect(unboundLines(a.notice)).toEqual([`ccrc-server: ${a.notice} of run #${run} sent unbound (run-gone)`]);
    }
  });
});
