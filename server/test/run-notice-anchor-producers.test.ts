// Run notice provenance remaining, Task 5: the one-shot `queueSystemMail` producers, all `send-unbound`: the wave brief
// (`dispatchRun`), the work close's and the review close's refusal mails (`closeRun`), the dead-dispatch abandon
// (`abandonDeadDispatches`) and the stale child's coordinator mail (`childReclaimStaleTold`). Each is driven through its own
// entry over a real store in a fixture HOME. Per producer: bound, every state section 6 lists, sends nothing, moved after the
// decision, changed recipient (the case that kills a flip of the mode to `hold`: held, it sends nothing) and dedupe.
//
// Nothing is stubbed in the close: the real `verifyDone` and `verifyReviewDone` run over a fixture registry and git refs. A
// branch tip other than the claim's refuses `stale-tip` / `stale-review`; the opted-in project's marker with no lineage file
// answers `lineage-unmeasured`. "Moved after the decision" moves the run inside the first fleet call (the `pr-state` ask) or,
// for the review close, the first io read after the tip check.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { mergingAtDetail } from '../../shared/landing.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { closeRun, type CloseRunDeps } from '../src/coord/close.js';
import { dispatchRun, type DispatchRunDeps } from '../src/coord/dispatch.js';
import { abandonDeadDispatches } from '../src/coord/abandonDeadDispatch.js';
import { childReclaimStaleTold } from '../src/coord/childReclaimStale.js';
import type { ChildReclaimRequest } from '../src/coord/childReclaim.js';
import { clearSender } from '../src/inject/send.js';
import { configDirFor } from '../src/config.js';
import { Tmux, type Runner } from '../src/exec.js';
import { DISPATCH_ABANDON_SUBJECT } from '../../shared/dispatch-abandon.js';
import { WAVE_BRIEF_SUBJECT } from '../src/coord/briefwatch.js';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { COORD, WORKER, evidenceRows, newStore, plannedRun, readerOpenRun, readerSnapshot, inspectNoticeReaders, wrapAnchor, wrapStore, once, countsOf, workingRun, type AnchorRead, type EvidenceRow } from './runNoticeFixture.js';
import { ID_GATE_TOKEN, seedRow } from './idGateFixture.js';
import { seedRoster, testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

let warn: { mock: { calls: unknown[][] } };
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

/** The `sent unbound` log lines of the notice, counted. */
const unboundLines = (notice: string): string[] => warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes(`${notice} of run #`) && l.includes('sent unbound'));

const TIP = 'a'.repeat(40);
const REPORT = '/abs/report.md';
type MailRow = { id: number; fromId: string; toId: string; runId: number | null; subject: string };
const mails = (s: CoordStore): MailRow[] => s.db.prepare('SELECT id, fromId, toId, runId, subject FROM mail ORDER BY id').all() as unknown as MailRow[];
const deliveries = (s: CoordStore): { id: number; mailId: number; toId: string; state: string }[] =>
  s.db.prepare('SELECT id, mailId, toId, state FROM mail_deliveries ORDER BY id').all() as unknown as { id: number; mailId: number; toId: string; state: string }[];
/** The newest move of the run INTO `to`, read from the journal on its own (a transition row has distinct from and to states). */
const moveInto = (s: CoordStore, runId: number, to: string): number => (s.db.prepare(
  'SELECT MAX(id) AS id FROM run_events WHERE runId = ? AND toState = ? AND fromState <> toState').get(runId, to) as { id: number }).id;
const ack = (s: CoordStore, mailId: number): void => {
  for (const d of deliveries(s).filter((x) => x.mailId === mailId)) expect(s.markAcked(d.id, Date.now()).ok).toBe(true);
};
/** Another claimant and another worker, as `wrapAnchor` reports them. */
const otherClaimant = (r: AnchorRead | null): AnchorRead | null => (r === null ? null : { ...r, claimedBy: 'coord-b' });
const otherWorker = (r: AnchorRead | null): AnchorRead | null => (r === null ? null : { ...r, sessionId: 'worker-b' });

/** `evidenceRows` pinned to one expected row. */
const expectOneEvidence = (s: CoordStore, want: Omit<EvidenceRow, 'mailId'>, mailId: number): void => {
  expect(evidenceRows(s)).toEqual([{ mailId, ...want }]);
};

// ---- the work close and the review close ----------------------------------------------------------------------------

const STATES = ['dispatched', 'working', 'awaiting-review', 'merging'] as const;
type WorkState = (typeof STATES)[number];

const closeBuild = () => {
  const home = mkTmp('ccrc-notice-close-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const projects = mkTmp('ccrc-notice-close-git-');
  const coord = newStore('ccrc-notice-close-store-');
  /** What the next fleet call does first (the `pr-state` ask of `verifyDone`). */
  const hooks: { onFleet: (() => void) | null; onRead: (() => void) | null } = { onFleet: null, onRead: null };
  const runner: Runner = async () => { const h = hooks.onFleet; hooks.onFleet = null; h?.(); return { ran: true, code: 0, stdout: '', stderr: '' }; };
  const base = testDeps(home, runner);
  const cfg = { ...base.cfg, projectsRoot: projects };
  /** The io the close reads through; `onRead` runs once, before the first report stat (the review's first read past the tip). */
  const io = { ...base.io, statMeasured: (async (...a: Parameters<typeof base.io.statMeasured>) => {
    const h = hooks.onRead; hooks.onRead = null; h?.();
    return base.io.statMeasured(...a);
  }) as typeof base.io.statMeasured };
  const depsOf = (c: CoordStore): CloseRunDeps => ({ coord: c, io, cfg, runCcd: base.runCcd });
  const refFor = (session: string, tip: string): void => {
    const refs = path.join(projects, 'project-a', '.git', 'refs', 'heads', 'ws');
    mkdirSync(refs, { recursive: true });
    writeFileSync(path.join(refs, session), `${tip}\n`);
  };
  const seed = (session: string): void => {
    const fields: Record<string, string> = { wrapper: 'claude', project: 'project-a', workdir: `/w/${session}`, uuid: `u-${session}`,
      started: '1', workspace: session, branch: `ws/${session}`, base: 'origin/main' };
    for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${session}.${k}`), v);
    refFor(session, OTHER_TIP);   // by default the live branch is NOT the claim: the close refuses stale
  };
  /** The live branch is the claim: the tip check passes and a close reaches its next measurement. */
  const tipIsClaim = (session = WORKER): void => refFor(session, TIP);
  /** The project opts in to the radar's lineage and no lineage file exists: a stale claim answers `lineage-unmeasured`. */
  const optIn = (): void => {
    const dir = path.join(reg, 'landing', 'project-a');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'enabled'), JSON.stringify({ v: 1, project: 'project-a', at: new Date(Date.now() - 5000).toISOString() }));
  };
  /** A work run claimed by COORD and dispatched to `session`, moved on to `state`. */
  const workRun = (state: WorkState, session = WORKER, wave = 1): number => {
    const r = coord.openRun({ program: 'prog-a', title: 't', project: 'project-a', wave, waveOf: 3, claimedBy: COORD });
    if (!('id' in r)) throw new Error('openRun refused');
    seed(session);
    coord.markDispatched(r.id, session, session, `ws/${session}`, false);
    for (const to of STATES.slice(0, STATES.indexOf(state) + 1)) {
      const ok = to === 'merging' ? coord.advance(r.id, to, 'coordinator', mergingAtDetail(TIP, 42, 'live')).ok : coord.advance(r.id, to, 'test').ok;
      if (!ok) throw new Error(`fixture advance to ${to} refused`);
    }
    return r.id;
  };
  /** A review run of `work`, dispatched to its own session and `working`. */
  const reviewRun = (work: number): number => {
    const r = coord.openRun({ program: 'prog-a', title: 'review', project: 'project-a', wave: 1, waveOf: 3, claimedBy: COORD, kind: 'review', reviews: work });
    if (!('id' in r)) throw new Error(`openRun refused: ${JSON.stringify(r)}`);
    coord.markDispatched(r.id, 'reviewer-a', 'reviewer-a', 'ws/reviewer-a', false);
    for (const to of ['dispatched', 'working'] as const) if (!coord.advance(r.id, to, 'test').ok) throw new Error(`fixture advance to ${to} refused`);
    return r.id;
  };
  return { coord, depsOf, workRun, reviewRun, hooks, tipIsClaim, optIn };
};
const OTHER_TIP = 'b'.repeat(40);
const WORK_CLAIM = { fingerprint: { branchTip: TIP, prNumber: 7, prPhase: 'open', handoffCommit: TIP }, final: true };
const REVIEW_CLAIM = { fingerprint: { reviewedTip: TIP, report: REPORT } };

describe('the work close refusal mail (work-close-refused, send-unbound)', () => {
  for (const state of STATES) {
    it(`bound at ${state}: one evidence row naming the run and its newest transition`, async () => {
      const b = closeBuild();
      const id = b.workRun(state);
      const before = readerSnapshot(b.coord, id);
      const out = await closeRun(b.depsOf(b.coord), id, WORK_CLAIM, 'coordinator');
      expect(readerSnapshot(b.coord, id)).toStrictEqual(before);
      expect(out).toMatchObject({ ok: false });
      expect(mails(b.coord)).toEqual([expect.objectContaining({ fromId: 'coordinator', toId: WORKER, runId: id, subject: 'wave-done-rejected' })]);
      expect(deliveries(b.coord)).toHaveLength(1);
      expectOneEvidence(b.coord, { runId: id, program: 'prog-a', eventId: moveInto(b.coord, id, state), notice: 'work-close-refused' }, mails(b.coord)[0]!.id);
      expect(unboundLines('work-close-refused')).toEqual([]);
    });
  }

  it('the radar-timing answer is bound the same way, under its own subject', async () => {
    const b = closeBuild();
    const id = b.workRun('working');
    b.optIn();
    await closeRun(b.depsOf(b.coord), id, WORK_CLAIM, 'coordinator');
    expect(mails(b.coord).map((m) => m.subject)).toEqual(['wave-done-unmeasured']);
    expectOneEvidence(b.coord, { runId: id, program: 'prog-a', eventId: moveInto(b.coord, id, 'working'), notice: 'work-close-refused' }, mails(b.coord)[0]!.id);
  });

  it('moved after the decision: the tip check passes, so the first fleet call (the pr-state ask) moves the run dispatched -> working, then answers no line; the evidence names the move into working', async () => {
    const b = closeBuild();
    const id = b.workRun('dispatched');
    b.tipIsClaim();
    const before = moveInto(b.coord, id, 'dispatched');
    b.hooks.onFleet = () => { expect(b.coord.advance(id, 'working', 'test').ok).toBe(true); };
    const out = await closeRun(b.depsOf(b.coord), id, WORK_CLAIM, 'coordinator');
    expect(out).toMatchObject({ ok: false, code: 'pr-unmeasurable' });
    expect(b.hooks.onFleet).toBeNull();
    const move = moveInto(b.coord, id, 'working');
    expect(move).toBeGreaterThan(before);
    expect(mails(b.coord).map((m) => m.subject)).toEqual(['wave-done-rejected']);
    expectOneEvidence(b.coord, { runId: id, program: 'prog-a', eventId: move, notice: 'work-close-refused' }, mails(b.coord)[0]!.id);
  });

  it('changed recipient (the killer of a flip to hold): another worker bound -> the mail and its delivery go, no evidence, one warn line', async () => {
    const b = closeBuild();
    const id = b.workRun('working');
    await closeRun(b.depsOf(wrapAnchor(b.coord, otherWorker)), id, WORK_CLAIM, 'coordinator');
    expect(mails(b.coord)).toHaveLength(1);
    expect(deliveries(b.coord)).toHaveLength(1);
    expect(evidenceRows(b.coord)).toEqual([]);
    expect(unboundLines('work-close-refused')).toEqual([`ccrc-server: work-close-refused of run #${id} sent unbound (recipient-changed)`]);
  });

  it('dedupe: an identical outstanding mail sends nothing and writes no evidence; after an ack a new mail has its own; a refusal and an unmeasured answer are both outstanding', async () => {
    const b = closeBuild();
    const id = b.workRun('working');
    await closeRun(b.depsOf(b.coord), id, WORK_CLAIM, 'coordinator');
    const first = mails(b.coord)[0]!.id;
    const counts = countsOf(b.coord);
    await closeRun(b.depsOf(b.coord), id, WORK_CLAIM, 'coordinator');
    expect(countsOf(b.coord)).toEqual(counts);
    expect(unboundLines('work-close-refused')).toEqual([]);   // a duplicate logs nothing
    ack(b.coord, first);
    await closeRun(b.depsOf(b.coord), id, WORK_CLAIM, 'coordinator');
    expect(evidenceRows(b.coord).map((r) => r.mailId)).toEqual([first, mails(b.coord)[1]!.id]);
    b.optIn();
    await closeRun(b.depsOf(b.coord), id, WORK_CLAIM, 'coordinator');
    expect(mails(b.coord).map((m) => m.subject)).toEqual(['wave-done-rejected', 'wave-done-rejected', 'wave-done-unmeasured']);
    expect(evidenceRows(b.coord)).toHaveLength(3);
  });
});

describe('the review close refusal mail (review-close-refused, send-unbound)', () => {
  it('bound at working: the evidence names the REVIEW run and its own newest transition, never the reviewed run\'s', async () => {
    const b = closeBuild();
    const work = b.workRun('working');
    const review = b.reviewRun(work);
    const before = readerSnapshot(b.coord, review);
    const out = await closeRun(b.depsOf(b.coord), review, REVIEW_CLAIM, 'coordinator');
    expect(readerSnapshot(b.coord, review)).toStrictEqual(before);
    expect(out).toMatchObject({ ok: false });
    expect(mails(b.coord)).toEqual([expect.objectContaining({ toId: 'reviewer-a', runId: review, subject: 'review-done-rejected' })]);
    const want = moveInto(b.coord, review, 'working');
    expect(want).not.toBe(moveInto(b.coord, work, 'working'));
    expectOneEvidence(b.coord, { runId: review, program: 'prog-a', eventId: want, notice: 'review-close-refused' }, mails(b.coord)[0]!.id);
  });

  it('the unmeasured answer goes under review-done-unmeasured, bound the same way', async () => {
    const b = closeBuild();
    const review = b.reviewRun(b.workRun('working'));
    b.optIn();
    await closeRun(b.depsOf(b.coord), review, REVIEW_CLAIM, 'coordinator');
    expect(mails(b.coord).map((m) => m.subject)).toEqual(['review-done-unmeasured']);
    expect(evidenceRows(b.coord)).toHaveLength(1);
  });

  // A review run has no working -> working edge, so its move is working -> failed (the reviewer dies mid-measurement).
  it('moved after the decision: the tip check passes, the first read past it moves the review run working -> failed, then finds no report; the evidence names that move', async () => {
    const b = closeBuild();
    const review = b.reviewRun(b.workRun('working'));
    b.tipIsClaim();
    b.hooks.onRead = () => { expect(b.coord.advance(review, 'failed', 'test').ok).toBe(true); };
    const out = await closeRun(b.depsOf(b.coord), review, REVIEW_CLAIM, 'coordinator');
    expect(out).toMatchObject({ ok: false, code: 'report-unreadable' });
    expect(b.hooks.onRead).toBeNull();
    expectOneEvidence(b.coord, { runId: review, program: 'prog-a', eventId: moveInto(b.coord, review, 'failed'), notice: 'review-close-refused' }, mails(b.coord)[0]!.id);
  });

  it('changed recipient (the killer of a flip to hold): the mail and its delivery go, no evidence, one warn line', async () => {
    const b = closeBuild();
    const review = b.reviewRun(b.workRun('working'));
    await closeRun(b.depsOf(wrapAnchor(b.coord, otherWorker)), review, REVIEW_CLAIM, 'coordinator');
    expect(mails(b.coord)).toHaveLength(1);
    expect(deliveries(b.coord)).toHaveLength(1);
    expect(evidenceRows(b.coord)).toEqual([]);
    expect(unboundLines('review-close-refused')).toEqual([`ccrc-server: review-close-refused of run #${review} sent unbound (recipient-changed)`]);
  });

  it('dedupe: outstanding -> nothing; after an ack a new mail with its own evidence; the refusal and the unmeasured answer are both outstanding', async () => {
    const b = closeBuild();
    const review = b.reviewRun(b.workRun('working'));
    await closeRun(b.depsOf(b.coord), review, REVIEW_CLAIM, 'coordinator');
    const first = mails(b.coord)[0]!.id;
    const counts = countsOf(b.coord);
    await closeRun(b.depsOf(b.coord), review, REVIEW_CLAIM, 'coordinator');
    expect(countsOf(b.coord)).toEqual(counts);
    ack(b.coord, first);
    await closeRun(b.depsOf(b.coord), review, REVIEW_CLAIM, 'coordinator');
    expect(evidenceRows(b.coord)).toHaveLength(2);
    b.optIn();
    await closeRun(b.depsOf(b.coord), review, REVIEW_CLAIM, 'coordinator');
    expect(mails(b.coord).map((m) => m.subject)).toEqual(['review-done-rejected', 'review-done-rejected', 'review-done-unmeasured']);
    expect(evidenceRows(b.coord)).toHaveLength(3);
  });
});

// ---- the dispatch brief -----------------------------------------------------------------------------------------------

const PROJECT = 'project-a';
const FRESH = `${PROJECT}-fresh`;
const RESUMED = `${PROJECT}-quiet-basin`;

const seedSession = (home: string, id: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = { wrapper: 'claude-a', project: PROJECT, workdir: `/w/${id}`, uuid: `u-${id}`, started: '1',
    workspace: id, branch: `ws/${id}`, base: 'origin/main' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
  // The hook's `done` from a Stop (the resume arm's turn gate reads it).
  writeFileSync(path.join(reg, `${id}.hookstate.json`), JSON.stringify({ v: 1, state: 'done', sessionId: `u-${id}`, updatedAt: Date.now() - 30_000, event: 'Stop' }));
};

const dispatchBuild = () => {
  const home = mkTmp('ccrc-notice-dispatch-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const coord = newStore('ccrc-notice-dispatch-store-');
  const runner: Runner = async (_cmd, args) => {
    const verb = args[0] ?? '';
    if (verb === 'ws-add') seedSession(home, FRESH);
    if (verb === 'ensure') return { ran: true, code: 0, stdout: `alive: ${args[1] ?? ''}\n`, stderr: '' };
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, runner);
  const verbs = ['ws-add', 'ensure', 'ws-hold', 'actor-flags-v1', 'route-argv-v1', 'route-default-v1', 'route-v1'];
  const depsOf = (c: CoordStore, clear: 'ok' | 'refused' = 'ok'): DispatchRunDeps => ({
    ...base, coord: c,
    fleetState: { connected: true, downSince: null, ccdVerbs: verbs, rosterFp: null, build: null },
    configDir: (w: string) => configDirFor(base.cfg, w), turnVerdict: async () => 'idle' as const,
    sendClear: clear === 'ok' ? (async () => ({ ok: true as const })) as unknown as ReturnType<typeof clearSender>
      : (async () => ({ ok: false as const, error: 'dialog-open' })) as unknown as ReturnType<typeof clearSender>,
  });
  const open = (wave: number, resumeSession?: string): number => {
    const r = coord.openRun({ program: 'prog-a', title: 't', project: PROJECT, wave, waveOf: 3, claimedBy: COORD });
    if (!('id' in r)) throw new Error(`fixture openRun refused: ${JSON.stringify(r)}`);
    if (resumeSession !== undefined) coord.setSession(r.id, resumeSession);
    return r.id;
  };
  return { home, coord, depsOf, open };
};

describe('the wave brief (wave-brief, send-unbound)', () => {
  it('bound: one evidence row naming the run and the move into dispatched, the brief mailed to the worker as today', async () => {
    const b = dispatchBuild();
    const id = b.open(1);
    const readers = inspectNoticeReaders(b.coord, () => id, WAVE_BRIEF_SUBJECT);
    const out = await dispatchRun(b.depsOf(wrapStore(b.coord, readers.wraps)), id, 'go', undefined);
    expect(readers.checked()).toBe(1);
    expect(readers.started()).toBe(1);
    readers.finish();
    readers.assertUnchanged();
    expect(readers.differences()).toEqual([]);
    expect(out).toMatchObject({ ok: true, briefQueued: true });
    expect(mails(b.coord)).toEqual([expect.objectContaining({ fromId: 'coordinator', toId: FRESH, runId: id, subject: WAVE_BRIEF_SUBJECT })]);
    expectOneEvidence(b.coord, { runId: id, program: 'prog-a', eventId: moveInto(b.coord, id, 'dispatched'), notice: WAVE_BRIEF_SUBJECT }, mails(b.coord)[0]!.id);
    expect(unboundLines(WAVE_BRIEF_SUBJECT)).toEqual([]);
  });

  it.each(['dedupe', 'anchor', 'after-evidence'] as const)('CONTROL: reader probe during %s is detected', async (point) => {
    const b = dispatchBuild();
    const id = b.open(1);
    const readers = inspectNoticeReaders(b.coord, () => id, WAVE_BRIEF_SUBJECT, point);
    await dispatchRun(b.depsOf(wrapStore(b.coord, readers.wraps)), id, 'go', undefined);
    expect(readers.checked()).toBe(1);
    expect(readers.started()).toBe(1);
    readers.finish();
    expect(readers.differences()).toEqual([point]);
    expect(() => readers.assertUnchanged()).toThrow();
  });

  it('sends nothing: briefQueued false (a refused /clear on a resume) gives no mail and no evidence (F-17)', async () => {
    const b = dispatchBuild();
    seedSession(b.home, RESUMED);
    const id = b.open(2, RESUMED);
    const out = await dispatchRun(b.depsOf(b.coord, 'refused'), id, 'go', undefined);
    expect(out).toMatchObject({ ok: true, resumed: true, briefQueued: false });
    expect(mails(b.coord)).toEqual([]);
    expect(evidenceRows(b.coord)).toEqual([]);
  });

  it('moved after the decision: the run moves dispatched -> working right after the dispatch commit; the evidence names the move into working', async () => {
    const b = dispatchBuild();
    const id = b.open(1);
    const moving = wrapStore(b.coord, { dispatchRun: (call, args, self) => {
      const answer = call(...args);
      expect(self.advance(id, 'working', 'test').ok).toBe(true);
      return answer;
    } });
    expect(await dispatchRun(b.depsOf(moving), id, 'go', undefined)).toMatchObject({ ok: true, briefQueued: true });
    expect(moveInto(b.coord, id, 'working')).toBeGreaterThan(moveInto(b.coord, id, 'dispatched'));
    expectOneEvidence(b.coord, { runId: id, program: 'prog-a', eventId: moveInto(b.coord, id, 'working'), notice: WAVE_BRIEF_SUBJECT }, mails(b.coord)[0]!.id);
  });

  it('changed recipient (the killer of a flip to hold): another worker bound -> the brief and its delivery go, no evidence, one warn line', async () => {
    const b = dispatchBuild();
    const id = b.open(1);
    await dispatchRun(b.depsOf(wrapAnchor(b.coord, otherWorker)), id, 'go', undefined);
    expect(mails(b.coord)).toHaveLength(1);
    expect(deliveries(b.coord)).toHaveLength(1);
    expect(evidenceRows(b.coord)).toEqual([]);
    expect(unboundLines(WAVE_BRIEF_SUBJECT)).toEqual([`ccrc-server: ${WAVE_BRIEF_SUBJECT} of run #${id} sent unbound (recipient-changed)`]);
  });

  it('CONTROL (F-10): wave N+1 dispatched into the resumed session of wave N, whose brief is still outstanding, gets its own bound brief', async () => {
    const b = dispatchBuild();
    const first = b.open(1);
    expect(await dispatchRun(b.depsOf(b.coord), first, 'go', undefined)).toMatchObject({ ok: true });
    const second = b.open(2, FRESH);
    expect(await dispatchRun(b.depsOf(b.coord), second, 'go', undefined)).toMatchObject({ ok: true, resumed: true, briefQueued: true });
    expect(mails(b.coord).map((m) => [m.runId, m.toId])).toEqual([[first, FRESH], [second, FRESH]]);
    expect(evidenceRows(b.coord).map((r) => [r.runId, r.eventId, r.notice])).toEqual([
      [first, moveInto(b.coord, first, 'dispatched'), WAVE_BRIEF_SUBJECT],
      [second, moveInto(b.coord, second, 'dispatched'), WAVE_BRIEF_SUBJECT],
    ]);
  });
});

// ---- the dead-dispatch abandon ---------------------------------------------------------------------------------------

const T0 = 1_790_000_000_000;
const abandonBuild = () => {
  const home = mkTmp('ccrc-notice-abandon-');
  seedRoster(home);
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const run: Runner = async (cmd, args) => {
    if (path.basename(cmd) === 'tmux') {
      const id = (args[2] ?? '').replace(/^=cc-/, '').replace(/:$/, '');
      return id === COORD ? { ran: true, code: 0, stdout: '', stderr: '' } : { ran: true, code: 1, stdout: '', stderr: `can't find session: cc-${id}` };
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, run);
  // The claimant: live in tmux and supervised now, so only the stalled dispatch is the reason.
  for (const [f, v] of Object.entries({ uuid: `u-${COORD}`, wrapper: 'claude', project: PROJECT, workdir: `/w/${COORD}`, started: '1', supervised: String(Math.floor(T0 / 1000)) })) {
    writeFileSync(path.join(reg, `${COORD}.${f}`), v);
  }
  const coord = newStore('ccrc-notice-abandon-store-');
  const stalled = (): number => {
    const r = coord.openRun({ program: 'prog-a', title: 't', project: PROJECT, wave: 1, waveOf: 1, claimedBy: COORD });
    if (!('id' in r)) throw new Error('openRun refused');
    coord.markDispatchStarted(r.id, T0 - base.cfg.dispatchAbandonMs - 1000);
    return r.id;
  };
  const pass = (c: CoordStore) => abandonDeadDispatches({
    coord: c, io: base.io, cfg: base.cfg, tmux: new Tmux(run), runCcd: base.runCcd, now: () => T0,
    serial: (cc, fn) => fn((runId, claimedBy, stillStuck, extra) =>
      closeRun({ coord: cc, io: base.io, cfg: base.cfg, runCcd: base.runCcd }, runId, { intent: 'abandon' }, 'sweep', { claimedBy, stillStuck, ...extra })),
  });
  return { coord, stalled, pass };
};
const abandonMail = (s: CoordStore, id: number): { mailId: number; deliveryId: number } => {
  const m = s.insertMail({ fromId: 'operator', fromUuid: 'operator', toId: COORD, runId: id, kind: 'status', subject: DISPATCH_ABANDON_SUBJECT, body: 'x', artifacts: [] });
  return { mailId: m.id, deliveryId: s.queueDelivery(m.id, COORD, '', null, null).id };
};

describe('the dead-dispatch abandon mail (dispatch-abandoned, send-unbound)', () => {
  it('bound on a failed run: the evidence anchors on the move into failed, not on the journal row written after it', async () => {
    const b = abandonBuild();
    const id = b.stalled();
    readerOpenRun(b.coord);
    const readers = inspectNoticeReaders(b.coord, () => id, DISPATCH_ABANDON_SUBJECT);
    const out = await b.pass(wrapStore(b.coord, readers.wraps));
    expect(readers.checked()).toBe(1);
    expect(readers.started()).toBe(1);
    readers.finish();
    readers.assertUnchanged();
    expect(readers.differences()).toEqual([]);
    expect(out.abandoned).toEqual([{ runId: id, claimedBy: COORD, mailed: true }]);
    expect(mails(b.coord)).toEqual([expect.objectContaining({ fromId: 'operator', toId: COORD, runId: id, subject: DISPATCH_ABANDON_SUBJECT })]);
    const move = moveInto(b.coord, id, 'failed');
    const journal = (b.coord.db.prepare("SELECT MAX(id) AS id FROM run_events WHERE runId = ? AND detail LIKE 'dispatch-abandon%'").get(id) as { id: number }).id;
    expect(journal).toBeGreaterThan(move);
    expectOneEvidence(b.coord, { runId: id, program: 'prog-a', eventId: move, notice: DISPATCH_ABANDON_SUBJECT }, mails(b.coord)[0]!.id);
  });

  it.each(['dedupe', 'anchor', 'after-evidence'] as const)('CONTROL: reader probe during %s is detected', async (point) => {
    const b = abandonBuild();
    const id = b.stalled();
    readerOpenRun(b.coord);
    const readers = inspectNoticeReaders(b.coord, () => id, DISPATCH_ABANDON_SUBJECT, point);
    await b.pass(wrapStore(b.coord, readers.wraps));
    expect(readers.checked()).toBe(1);
    expect(readers.started()).toBe(1);
    readers.finish();
    expect(readers.differences()).toEqual([point]);
    expect(() => readers.assertUnchanged()).toThrow();
  });

  it('changed recipient (the killer of a flip to hold): another claimant -> the mail and its delivery go, no evidence, one warn line', async () => {
    const b = abandonBuild();
    const id = b.stalled();
    const out = await b.pass(wrapAnchor(b.coord, otherClaimant));
    expect(out.abandoned).toHaveLength(1);
    expect(mails(b.coord)).toHaveLength(1);
    expect(deliveries(b.coord)).toHaveLength(1);
    expect(evidenceRows(b.coord)).toEqual([]);
    expect(unboundLines(DISPATCH_ABANDON_SUBJECT)).toEqual([`ccrc-server: ${DISPATCH_ABANDON_SUBJECT} of run #${id} sent unbound (recipient-changed)`]);
  });

  it('dedupe: an identical mail still outstanding -> no mail and no evidence; after its ack -> a new mail with its own evidence', async () => {
    // The abandon's own close cancels the run's outstanding mail, so an identical one is planted at the journal write, which
    // sits between the commit and the mail.
    const planted = (b: ReturnType<typeof abandonBuild>, then: (s: CoordStore, mail: { mailId: number; deliveryId: number }) => void): CoordStore =>
      wrapStore(b.coord, { recordRunEvent: (call, args, self) => { then(self, abandonMail(self, args[0] as number)); return call(...args); } });

    const outstanding = abandonBuild();
    const idA = outstanding.stalled();
    const out = await outstanding.pass(planted(outstanding, () => {}));
    expect(out.abandoned).toEqual([{ runId: idA, claimedBy: COORD, mailed: true }]);   // the abandon happened, its mail was the duplicate
    expect(outstanding.coord.run(idA)).toMatchObject({ ok: true, run: { state: 'failed' } });
    expect(mails(outstanding.coord)).toHaveLength(1);
    expect(evidenceRows(outstanding.coord)).toEqual([]);
    expect(unboundLines(DISPATCH_ABANDON_SUBJECT)).toEqual([]);

    const acked = abandonBuild();
    const idB = acked.stalled();
    await acked.pass(planted(acked, (s, m) => expect(s.markAcked(m.deliveryId, Date.now()).ok).toBe(true)));
    expect(mails(acked.coord)).toHaveLength(2);
    expectOneEvidence(acked.coord, { runId: idB, program: 'prog-a', eventId: moveInto(acked.coord, idB, 'failed'), notice: DISPATCH_ABANDON_SUBJECT }, mails(acked.coord)[1]!.id);
  });
});

// ---- the stale child's coordinator mail -------------------------------------------------------------------------------

const staleReq = (runId: number, word: 'terminal' | 'run-absent' = 'terminal'): ChildReclaimRequest =>
  ({ sessionId: 'worker-a', runId, stale: { word, holdDigest: null, holdText: null } }) as unknown as ChildReclaimRequest;
const staleDeps = (coord: CoordStore) => ({ coord, runCcd: async () => ({ ran: true, ok: true, code: 0, stdout: '', stderr: '' }) }) as never;
/** A run claimed by COORD, dispatched and moved on through `path`. */
const runThrough = (s: CoordStore, path: readonly ('dispatched' | 'working' | 'closing' | 'done' | 'failed')[]): number => {
  const id = plannedRun(s);
  for (const to of path) if (!s.advance(id, to, 'test').ok) throw new Error(`fixture advance to ${to} refused`);
  return id;
};

describe('the stale child mail to its coordinator (child-stale-reclaimed, send-unbound)', () => {
  const states: readonly (readonly [string, readonly ('dispatched' | 'working' | 'closing' | 'done' | 'failed')[], string | null])[] = [
    ['done', ['dispatched', 'working', 'closing', 'done'], 'done'],
    ['failed', ['dispatched', 'working', 'failed'], 'failed'],
  ];
  for (const [name, route, into] of states) {
    it(`bound on a ${name} run: the mail is run-less and the evidence names the run and its newest move`, async () => {
      const s = newStore();
      const id = runThrough(s, route);
      readerOpenRun(s);
      const before = readerSnapshot(s, id);
      expect(before.nudgeAt).toEqual(expect.any(Number));
      await childReclaimStaleTold(staleDeps(s), staleReq(id));
      expect(readerSnapshot(s, id)).toStrictEqual(before);
      expect(mails(s)).toEqual([expect.objectContaining({ fromId: 'operator', toId: COORD, runId: null })]);
      expectOneEvidence(s, { runId: id, program: 'prog-a', eventId: moveInto(s, id, into!), notice: 'child-stale-reclaimed' }, mails(s)[0]!.id);
    });
  }

  it('moved after the decision: the run fails between the coordinator read and the send; the evidence names that move', async () => {
    const s = newStore();
    const id = runThrough(s, ['dispatched', 'working']);
    const moving = wrapStore(s, { run: once((call, args, self) => {
      const read = call(...args);
      expect(self.advance(id, 'failed', 'test').ok).toBe(true);
      return read;
    }) });
    await childReclaimStaleTold(staleDeps(moving), staleReq(id));
    expect(mails(s)).toHaveLength(1);
    expectOneEvidence(s, { runId: id, program: 'prog-a', eventId: moveInto(s, id, 'failed'), notice: 'child-stale-reclaimed' }, mails(s)[0]!.id);
  });

  it('a planned run has no transition: the mail goes unbound as no-witness, with one warn line and no evidence', async () => {
    const s = newStore();
    const id = plannedRun(s);
    await childReclaimStaleTold(staleDeps(s), staleReq(id));
    expect(mails(s)).toHaveLength(1);
    expect(deliveries(s)).toHaveLength(1);
    expect(evidenceRows(s)).toEqual([]);
    expect(unboundLines('child-stale-reclaimed')).toEqual([`ccrc-server: child-stale-reclaimed of run #${id} sent unbound (no-witness)`]);
  });

  it('sends nothing: run-absent has nobody to tell, and a coordinator read that fails is recorded, not mailed', async () => {
    const s = newStore();
    const id = runThrough(s, ['dispatched', 'working', 'failed']);
    await childReclaimStaleTold(staleDeps(s), staleReq(id, 'run-absent'));
    const broken = wrapAnchor(s, (r) => r);
    const failing = new Proxy(broken, { get: (t, p) => (p === 'run' ? () => ({ ok: false, detail: 'unreadable' }) : Reflect.get(t, p, t) as unknown) });
    await childReclaimStaleTold(staleDeps(failing), staleReq(id));
    expect(mails(s)).toEqual([]);
    expect(evidenceRows(s)).toEqual([]);
  });

  it('changed recipient (the killer of a flip to hold): another claimant -> the mail and its delivery go, no evidence, one warn line', async () => {
    const s = newStore();
    const id = runThrough(s, ['dispatched', 'working', 'failed']);
    await childReclaimStaleTold(staleDeps(wrapAnchor(s, otherClaimant)), staleReq(id));
    expect(mails(s)).toHaveLength(1);
    expect(deliveries(s)).toHaveLength(1);
    expect(evidenceRows(s)).toEqual([]);
    expect(unboundLines('child-stale-reclaimed')).toEqual([`ccrc-server: child-stale-reclaimed of run #${id} sent unbound (recipient-changed)`]);
  });
});

// ---- the advance refusal (advance-refused, send-unbound), through its route ---------------------------------------------
// `POST /api/runs/:id/advance` toward `awaiting-review` or `merging` re-measures the claim; a refusal is recorded, mailed to the
// run's worker and answered 409 (Task 9, PR B). The route is the producer's entry (`advanceAct` is private to it), so each case
// is driven over the production routes on a fixture HOME. The branch is somewhere other than the claim, so the answer is
// `stale-tip`; an opted-in project with no lineage file answers `lineage-unmeasured` under its own subject.
let routeApp: FastifyInstance | null = null;
afterEach(async () => { await routeApp?.close(); routeApp = null; });

const advanceBuild = async (state: 'working' | 'awaiting-review') => {
  const home = mkTmp('ccrc-notice-advance-');
  seedRow(home, WORKER, { project: 'project-a' });
  const projects = mkTmp('ccrc-notice-advance-git-');
  const refs = path.join(projects, 'project-a', '.git', 'refs', 'heads', 'ws');
  mkdirSync(refs, { recursive: true });
  writeFileSync(path.join(refs, WORKER), `${OTHER_TIP}\n`);
  const coord = newStore('ccrc-notice-advance-store-');
  const base = testDeps(home, async () => ({ ran: true, code: 0, stdout: '', stderr: '' }));
  routeApp = await buildServer({ ...base, cfg: { ...base.cfg, projectsRoot: projects }, mailToken: ID_GATE_TOKEN, coord });
  const id = workingRun(coord);
  if (state === 'awaiting-review') expect(coord.advance(id, 'awaiting-review', 'test').ok).toBe(true);
  const to = state === 'working' ? 'awaiting-review' : 'merging';
  const optIn = (): void => {
    const dir = path.join(home, '.cc-sessions', 'landing', 'project-a');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'enabled'), JSON.stringify({ v: 1, project: 'project-a', at: new Date(Date.now() - 5000).toISOString() }));
  };
  return { coord, id, optIn,
    advance: () => routeApp!.inject({ method: 'POST', url: `/api/runs/${id}/advance`, headers: { 'x-ccrc-mail-token': ID_GATE_TOKEN },
      payload: { to, fingerprint: WORK_CLAIM.fingerprint } }) };
};
/** What the route answered today: a 409 whose reject is the refusal's code and detail, and nothing else. */
const REFUSED = { ok: false, reject: { code: 'stale-tip', detail: expect.any(String) } };

describe('the advance refusal mail (advance-refused, send-unbound)', () => {
  for (const state of ['working', 'awaiting-review'] as const) {
    it(`bound at ${state}: one evidence row naming the run and its newest transition; the route answers 409 as today`, async () => {
      const b = await advanceBuild(state);
      const before = readerSnapshot(b.coord, b.id);
      const res = await b.advance();
      expect(readerSnapshot(b.coord, b.id)).toStrictEqual(before);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual(REFUSED);
      expect(mails(b.coord)).toEqual([expect.objectContaining({ fromId: 'coordinator', toId: WORKER, runId: b.id, subject: 'wave-advance-rejected' })]);
      expect(deliveries(b.coord)).toHaveLength(1);
      expectOneEvidence(b.coord, { runId: b.id, program: 'prog-a', eventId: moveInto(b.coord, b.id, state), notice: 'advance-refused' }, mails(b.coord)[0]!.id);
      expect(b.coord.rejections().map((r) => r.code)).toEqual(['stale-tip']);
      expect(unboundLines('advance-refused')).toEqual([]);
    });
  }

  it('the radar-timing answer is bound the same way, under its own subject', async () => {
    const b = await advanceBuild('working');
    b.optIn();
    const res = await b.advance();
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, reject: { code: 'lineage-unmeasured' } });
    expect(mails(b.coord).map((m) => m.subject)).toEqual(['wave-advance-unmeasured']);
    expectOneEvidence(b.coord, { runId: b.id, program: 'prog-a', eventId: moveInto(b.coord, b.id, 'working'), notice: 'advance-refused' }, mails(b.coord)[0]!.id);
  });

  it('changed recipient (S7, the killer of a recipient mutant and of a flip to hold): another worker bound -> the refusal is mailed, no evidence, one warn line, the same 409', async () => {
    const b = await advanceBuild('working');
    const real = b.coord.runNoticeAnchor.bind(b.coord);
    vi.spyOn(b.coord, 'runNoticeAnchor').mockImplementation((runId) => otherWorker(real(runId)));
    const res = await b.advance();
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual(REFUSED);
    expect(mails(b.coord)).toEqual([expect.objectContaining({ toId: WORKER, subject: 'wave-advance-rejected' })]);
    expect(deliveries(b.coord)).toHaveLength(1);
    expect(evidenceRows(b.coord)).toEqual([]);
    expect(unboundLines('advance-refused')).toEqual([`ccrc-server: advance-refused of run #${b.id} sent unbound (recipient-changed)`]);
  });

  it('dedupe: an identical outstanding mail sends nothing and writes no evidence; after an ack a new mail has its own; a refusal and an unmeasured answer are both outstanding', async () => {
    const b = await advanceBuild('working');
    expect((await b.advance()).statusCode).toBe(409);
    const first = mails(b.coord)[0]!.id;
    const counts = countsOf(b.coord);
    const again = await b.advance();
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual(REFUSED);
    expect(countsOf(b.coord)).toEqual(counts);
    expect(unboundLines('advance-refused')).toEqual([]);   // a duplicate logs nothing
    ack(b.coord, first);
    await b.advance();
    expect(evidenceRows(b.coord).map((r) => r.mailId)).toEqual([first, mails(b.coord)[1]!.id]);
    b.optIn();
    await b.advance();
    expect(mails(b.coord).map((m) => m.subject)).toEqual(['wave-advance-rejected', 'wave-advance-rejected', 'wave-advance-unmeasured']);
    expect(evidenceRows(b.coord)).toHaveLength(3);
    // The unmeasured answer dedupes like its refusal: outstanding -> no mail and no evidence; after an ack -> a new mail with its own evidence.
    const unmeasured = mails(b.coord)[2]!.id;
    const outstanding = countsOf(b.coord);
    const repeat = await b.advance();
    expect(repeat.statusCode).toBe(409);
    expect(repeat.json()).toMatchObject({ ok: false, reject: { code: 'lineage-unmeasured' } });
    expect(countsOf(b.coord)).toEqual(outstanding);
    expect(unboundLines('advance-refused')).toEqual([]);
    ack(b.coord, unmeasured);
    await b.advance();
    const sent = mails(b.coord);
    expect(sent.map((m) => m.subject)).toEqual(['wave-advance-rejected', 'wave-advance-rejected', 'wave-advance-unmeasured', 'wave-advance-unmeasured']);
    expect(evidenceRows(b.coord).map((r) => r.mailId)).toEqual(sent.map((m) => m.id));
    expect(evidenceRows(b.coord).at(-1)).toMatchObject({ mailId: sent[3]!.id, runId: b.id, notice: 'advance-refused' });
  });
});
