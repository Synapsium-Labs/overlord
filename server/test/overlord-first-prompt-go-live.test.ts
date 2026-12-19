// A fresh Overlord body is never left idle past its `carded` deadline because its card door could not answer yet (Overlord
// wave 405). Measured at the first Overlord start after wave 404: the lane minted the body's generation at `carded` and typed its
// first prompt while the designation still waited on the body, so both of its card reads were refused `renewing` at step 9 of
// the card door (`overlordGate.ts`); the one re-nudge fell on the tail of that first turn; the go-live came from the turn's own
// Stop hook (the loads report is built from the first turn's window and sent only at its Stop), with the body already idle; and
// nothing asked the card again before the deadline degraded the generation.
//
// What this file pins: while the designation waits on the body, its `carded` clock does not run (no deadline, no re-nudge;
// `renewalFeed.ts#renewalFeed`'s `pending`); the go-live restarts it in its own transaction
// (`continuityStore.ts#restampOverlordGeneration`); and the settle then types the first prompt itself, trying again while the pane
// still shows the turn (`routes.ts#settleLoads`). Over a real `CoordStore` on a fixture coord db (`overlordStartPassRig.ts`):
// the start lane's pass creates the body, the hook's start and loads reports are stored rows, the settle is `settleLoads` over a
// port wired as the composition root wires it, and the generations lane's pass and its acts run as the watcher takes them.
// Never the live HOME.
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { startPassOf } from '../src/coord/overlordStartPass.js';
import { recordFirstPrompts, restartBody, type StartStepsDeps } from '../src/coord/overlordStartSteps.js';
import { generationsPass, type GenerationsResult } from '../src/continuity/generationsLane.js';
import { runRenewalActs, type RenewalActsDeps } from '../src/continuity/renewalActs.js';
import type { DeliverResult, SessionHost } from '../src/continuity/sessionHost.js';
import { settleLoads, type SandboxSettlePort } from '../src/continuity/routes.js';
import { expectedSurfaceOf } from '../src/continuity/sandboxCheck.js';
import type { StartLoadsReport } from '../src/continuity/startLoads.js';
import { GO_LIVE_PROMPT_TRIES, goLivePromptAgain, goLivePromptOwed, renewalFeed } from '../src/continuity/renewalFeed.js';
import type { CoordStore } from '../src/coord/store.js';
import type { GenRow } from '../src/continuity/continuityStore.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { STATE_DEADLINE_S } from '../../shared/continuity.js';
import { GEN, OPERATOR } from './overlordConsentRig.js';
import { NEW_ID, OLD_ID, T0, bindOld, closeRigs, passRig, send, type PassRig } from './overlordStartPassRig.js';
import { BUILD, FIXTURE_OWN_LISTS, heldReport } from './sim/sandboxSets.js';
import { fakeTime } from './fakeTime.js';
import { removeTmpFixtures } from './tmpHelpers.js';

afterEach(async () => { await closeRigs(); });
afterAll(() => removeTmpFixtures());

const UUID = '22222222-2222-4222-8222-222222222222';
const PROMPT = 'overlord-first-prompt';
const HASH = 'c'.repeat(64);
const CARDED_MS = STATE_DEADLINE_S.carded * 1000;
/** How long after a line lands in a bound body its card read is recorded (the measured start: about 12 s, then the last page). */
const READ_AFTER_MS = 15_000;
const e = expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;

type Standing = 'pending' | 'bound';
interface Typed { readonly at: number; readonly id: string; readonly prompt: string; readonly standing: Standing }

/** Each session's pane as these tests drive it. A line sent while that session's turn runs is refused `turn-running`, as the
 *  renewal host's sends are (`renewalWiring.ts`, `refuseIfTurnRunning`); a line that lands starts a turn, which runs until the test
 *  ends it (`endTurn`). A line typed into a body the designation binds reads its card `READ_AFTER_MS` later, and the door records
 *  that read; one typed into a body the designation still waits on is refused `renewing` at step 9 and records nothing. */
interface Pane { readonly turns: Set<string>; readonly typed: Typed[]; readonly refused: number[]; readonly reads: { at: number; id: string }[] }

interface Rig {
  readonly g: PassRig; readonly pane: Pane;
  /** The renewal host itself, as the lane's acts and the settle's first prompt take it. */
  readonly host: Pick<SessionHost, 'deliver'>;
  /** The doors' record of their own first prompts, wrapping `host` (`server.ts`, `recordFirstPrompts`). */
  readonly rec: ReturnType<typeof recordFirstPrompts>;
}

const boundTo = (coord: CoordStore, id: string): boolean => { const d = coord.designationRead(); return d.kind === 'designated' && d.sessionId === id; };

async function rig(): Promise<Rig> {
  const g = await passRig({ act: true });
  const pane: Pane = { turns: new Set(), typed: [], refused: [], reads: [] };
  const host: Pick<SessionHost, 'deliver'> = {
    deliver: async (id, prompt): Promise<DeliverResult> => {
      if (pane.turns.has(id)) { pane.refused.push(g.clock.t); return { kind: 'refused', reason: 'turn-running' }; }
      const standing: Standing = boundTo(g.r.coord, id) ? 'bound' : 'pending';
      pane.typed.push({ at: g.clock.t, id, prompt, standing });
      pane.turns.add(id);
      if (standing === 'bound') pane.reads.push({ at: g.clock.t + READ_AFTER_MS, id });
      return { kind: 'sent' };
    },
  };
  return { g, pane, host, rec: recordFirstPrompts(host, () => g.clock.t) };
}

/** The session's turn ends (its Stop hook has finished): its pane takes a line again. */
const endTurn = (r: Rig, id = NEW_ID): void => { r.pane.turns.delete(id); };

/** The start lane's pass creates the body; the card it will be served is the session's newest snapshot. */
async function created(): Promise<Rig> {
  const r = await rig();
  expect(await startPassOf({ ...r.g.deps, host: r.rec.host as Parameters<typeof startPassOf>[0]['host'] })())
    .toMatchObject({ acted: { act: 'start', ok: true } });
  expect(r.g.r.coord.insertSnapshot({ id: 'snap-1', sessionId: NEW_ID, at: T0, facts: '{}', hash: HASH }).ok).toBe(true);
  return r;
}

/** The hook's start report: one `startup` start of `id` on `incarnation`. Answers its id. */
function reportStart(g: PassRig, at: number, id = NEW_ID, incarnation = GEN): number {
  const s = g.r.coord.insertStart({ sessionId: id, reportId: `r-${id}-${at}`, uuid: UUID, source: 'startup', model: 'claude-opus-5-5',
    rowIncarnation: incarnation, reportedAt: at, receivedAt: at });
  expect(s).toMatchObject({ ok: true, fresh: true });
  return (s as { id: number }).id;
}

/** The hook's loads report for that start, sent at the first turn's Stop: one every property of which holds, or `over`. */
function reportLoads(g: PassRig, startAt: number, at: number, over: Partial<StartLoadsReport> = {}): void {
  const report = {
    fromId: NEW_ID, fromUuid: UUID, reportId: `r-${NEW_ID}-${startAt}`, profileRole: 'overlord', profileDigest: e.digest, launchRc: 'off',
    claudeVersion: BUILD, permissionMode: 'bypassPermissions', cwdInWorkspace: true, carriedFrom: null, bodySha256: 'b'.repeat(64),
    reportedAt: at, loaded: heldReport(e).loaded, ...over,
  } as StartLoadsReport;
  expect(g.r.coord.insertStartLoads(NEW_ID, report, at)).toMatchObject({ ok: true });
}

/** The settle port as `server.ts` wires it, over the rig's store, journal and pane: `firstPrompt` is the renewal host itself and
 *  `pause` stands for the wait between two tries, during which the body's Stop hook may finish (`stopAfterPauses`). */
function portOf(r: Rig, stopAfterPauses = 1): SandboxSettlePort & { pauses: number[] } {
  const pauses: number[] = [];
  const { g } = r;
  return {
    pauses,
    serial: g.serial, expected: () => e, read: () => g.r.coord.designationRead(),
    goLive: (id, gen, at) => {
      const x = g.r.coord.goLive(g.r.journal, id, gen, at);
      if (!x.ok) return { ok: false, detail: x.detail };
      return 'failed' in x ? { ok: true, failed: x.failed } : { ok: true, previous: x.changed ? x.previous : null, recarded: x.changed ? x.recarded : null };
    },
    failPending: (id, at, hold) => g.r.coord.failPending(id, 'overlord-sandbox-unmet', at, true, hold),
    drain: async () => undefined,
    workspaceOf: async () => ({ kind: 'measured', project: OVERLORD_PROJECT }),
    firstPrompt: (id) => r.host.deliver(id, PROMPT),
    pause: async (ms) => { pauses.push(ms); g.clock.t += ms; if (pauses.length >= stopAfterPauses) endTurn(r); },
  };
}

/** The settle port as `server.ts` wires it until its wave 405 hunk lands (held behind another run's claim; the task note's
 *  "held: server.ts wiring"): its go-live answers no `recarded`, and it has no `firstPrompt`, so the settle types nothing. */
function heldPortOf(r: Rig): SandboxSettlePort {
  const p = portOf(r);
  return {
    serial: p.serial, expected: p.expected, read: p.read, failPending: p.failPending, drain: p.drain, workspaceOf: p.workspaceOf,
    goLive: (id, gen, at) => { const x = p.goLive(id, gen, at); return { ok: x.ok, detail: x.detail, previous: x.previous, failed: x.failed }; },
  };
}

/** The loads report's settle, at `at`, while the Stop hook that sent it still runs (the pane shows the turn). */
async function settleAt(r: Rig, startId: number, at: number, port: SandboxSettlePort = portOf(r)): Promise<string> {
  r.g.clock.t = at;
  return (await settleLoads(port, r.g.r.coord, NEW_ID, startId, () => r.g.clock.t)).act;
}

/** One generations lane pass at `at`, then its planned acts through the renewal host, as the watcher takes them while `continuity`
 *  is live (`watch.ts#sweepGenerations`). The body's card reads recorded by then are written first. */
async function lanePass(r: Rig, at: number, opts: { ids?: readonly string[]; coord?: CoordStore } = {}): Promise<GenerationsResult> {
  const { g, pane } = r;
  g.clock.t = at;
  const due = pane.reads.filter((x) => x.at <= at);
  pane.reads.splice(0, pane.reads.length, ...pane.reads.filter((x) => x.at > at));
  for (const read of due) {
    expect(g.r.coord.insertCardRead({ sessionId: read.id, uuid: UUID, snapshotId: 'snap-1', hash: HASH, pages: 1, at: read.at }).ok).toBe(true);
  }
  const t = fakeTime({ wallMs: at, monoMs: at - T0 + 1_000 });
  const ids = opts.ids ?? [NEW_ID];
  const pass = generationsPass({ coord: opts.coord ?? g.r.coord, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: () => undefined,
    retried: new Set(), emptyTries: new Map() }, {
    registry: ids.map((id) => ({ id, uuid: UUID, lane: 'lane-a', child: { kind: 'none' as const } })), readings: new Map(), listedAt: at + 1, canRenew: true,
  });
  expect(pass.live).toBe(true);
  await runRenewalActs({ coord: g.r.coord, host: r.host as SessionHost, now: () => at, log: () => undefined, memo: new Set(), mail: () => true,
    designationPrompted: r.rec.prompted as RenewalActsDeps['designationPrompted'] }, pass.planned);
  return pass;
}

/** The session's newest generation, ended or not. */
function genOf(g: PassRig, id = NEW_ID): Pick<GenRow, 'state' | 'deadlineAt' | 'enteredAt' | 'renudged'> & { outcome: string | null } {
  return g.r.db.prepare('SELECT state, deadlineAt, enteredAt, renudged, outcome FROM continuity_generations WHERE sessionId = ? ORDER BY id DESC LIMIT 1')
    .get(id) as never;
}
const boundLines = (p: Pane): Typed[] => p.typed.filter((t) => t.standing === 'bound');

describe('a fresh Overlord body reads its card before its carded deadline (wave 405)', () => {
  it('reproduction: the first prompt lands while pending, the lane\'s next pass meets the turn\'s tail, and go-live comes from the Stop hook', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    // The pass that mints the generation types its first prompt, into a body the designation still waits on.
    expect((await lanePass(r, T0 + 30_000)).minted).toBe(1);
    expect(r.pane.typed).toEqual([{ at: T0 + 30_000, id: NEW_ID, prompt: PROMPT, standing: 'pending' }]);
    // The first turn runs on (its card reads refused `renewing`); the lane's next pass falls on its tail.
    await lanePass(r, T0 + 60_000);
    // The Stop hook sends the loads report, and the settle goes live while that hook still runs.
    reportLoads(r.g, startAt, T0 + 60_500);
    expect(await settleAt(r, start, T0 + 60_500)).toBe('go-live');
    endTurn(r);
    await lanePass(r, T0 + 90_000);
    expect(genOf(r.g)).toMatchObject({ state: 'probing' });
    expect(boundLines(r.pane)).toHaveLength(1);
  });

  it('a first turn that outlasts the carded window: the clock waits for go-live, and counts from it', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    await lanePass(r, T0 + 60_000);
    // Past the mint's 45 s, still pending: nothing degrades and nothing is typed.
    await lanePass(r, T0 + 90_000);
    expect(genOf(r.g)).toMatchObject({ state: 'carded', renudged: 0 });
    expect(r.pane.typed).toHaveLength(1);
    reportLoads(r.g, startAt, T0 + 95_000);
    expect(await settleAt(r, start, T0 + 95_000)).toBe('go-live');
    expect(genOf(r.g)).toMatchObject({ state: 'carded', enteredAt: T0 + 95_000, deadlineAt: T0 + 95_000 + CARDED_MS, renudged: 0 });
    await lanePass(r, T0 + 120_000);
    expect(genOf(r.g)).toMatchObject({ state: 'probing' });
  });

  it('the go-live line refused on every try: the re-nudge, moved with the clock, asks the card', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    reportLoads(r.g, startAt, T0 + 60_500);
    const port = portOf(r, Number.POSITIVE_INFINITY);
    expect(await settleAt(r, start, T0 + 60_500, port)).toBe('go-live');
    // Tried GO_LIVE_PROMPT_TRIES times while the pane showed the turn, then left to the clock.
    expect(port.pauses).toHaveLength(GO_LIVE_PROMPT_TRIES - 1);
    expect(boundLines(r.pane)).toEqual([]);
    const liveAt = T0 + 60_500;
    expect(genOf(r.g)).toMatchObject({ state: 'carded', enteredAt: liveAt, deadlineAt: liveAt + CARDED_MS, renudged: 0 });
    endTurn(r);
    // The pass at or after the new nudge point (the deadline less a lane period) types the re-nudge into the bound body.
    await lanePass(r, liveAt + CARDED_MS - 30_000 + 5_000);
    expect(boundLines(r.pane)).toHaveLength(1);
    endTurn(r);
    await lanePass(r, liveAt + CARDED_MS + 10_000);
    expect(genOf(r.g)).toMatchObject({ state: 'probing' });
  });

  it('a re-nudge spent before go-live (a pass that could not read the designation) is given back at go-live', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    endTurn(r);
    // This pass cannot read the designation, so it holds nothing: the nudge is fed, typed into the pending body, and spent.
    const blind = new Proxy(r.g.r.coord, {
      get: (target, key) => key === 'designationRead' ? () => { throw new Error('the designation could not be read'); }
        : (typeof Reflect.get(target, key) === 'function' ? (Reflect.get(target, key) as (...a: unknown[]) => unknown).bind(target) : Reflect.get(target, key)),
    });
    await lanePass(r, T0 + 60_000, { coord: blind });
    expect(genOf(r.g)).toMatchObject({ state: 'carded', renudged: 1 });
    expect(r.pane.typed.map((t) => t.standing)).toEqual(['pending', 'pending']);
    reportLoads(r.g, startAt, T0 + 60_500);
    // The go-live line is refused throughout, so only the re-nudge can ask the card.
    expect(await settleAt(r, start, T0 + 60_500, portOf(r, Number.POSITIVE_INFINITY))).toBe('go-live');
    expect(genOf(r.g)).toMatchObject({ state: 'carded', renudged: 0 });
    endTurn(r);
    await lanePass(r, T0 + 60_500 + CARDED_MS - 30_000 + 5_000);
    expect(boundLines(r.pane)).toHaveLength(1);
  });

  it('a port with no pause tries the go-live line once: refused while the turn runs, it leaves the card to the re-nudge', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    reportLoads(r.g, startAt, T0 + 60_500);
    const { pause: _gap, ...once } = portOf(r);
    expect(_gap).toBeTypeOf('function');
    expect(await settleAt(r, start, T0 + 60_500, once)).toBe('go-live');
    expect(r.pane.refused).toEqual([T0 + 60_500]);
    expect(boundLines(r.pane)).toEqual([]);
    expect(genOf(r.g)).toMatchObject({ state: 'carded', enteredAt: T0 + 60_500, renudged: 0 });
  });

  it('with no go-live line wired: a pending body raises no degrade, its deadline runs from go-live, and the re-nudge asks the card', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    await lanePass(r, T0 + 60_000);
    // Past the mint's deadline, still pending: no degrade, and nothing more typed.
    await lanePass(r, T0 + 90_000);
    expect(genOf(r.g)).toMatchObject({ state: 'carded', renudged: 0 });
    reportLoads(r.g, startAt, T0 + 95_000);
    expect(await settleAt(r, start, T0 + 95_000, heldPortOf(r))).toBe('go-live');
    const liveAt = T0 + 95_000;
    expect(genOf(r.g)).toMatchObject({ state: 'carded', enteredAt: liveAt, deadlineAt: liveAt + CARDED_MS, renudged: 0 });
    expect(r.pane.typed).toHaveLength(1);
    endTurn(r);
    // The first pass past the new nudge point types the re-nudge into the bound body, which reads its card before the new deadline.
    await lanePass(r, T0 + 120_000);
    expect(boundLines(r.pane)).toEqual([{ at: T0 + 120_000, id: NEW_ID, prompt: expect.any(String), standing: 'bound' }]);
    endTurn(r);
    await lanePass(r, T0 + 150_000);
    expect(genOf(r.g)).toMatchObject({ state: 'probing' });
  });
});

describe('what the go-live leaves as it was (wave 405)', () => {
  it('a go-live before the mint: no line at go-live; the mint types the one first prompt and its clock counts from the mint', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    reportLoads(r.g, startAt, T0 + 2_000);
    expect(await settleAt(r, start, T0 + 2_000)).toBe('go-live');
    expect(r.pane.typed).toEqual([]);
    await lanePass(r, T0 + 30_000);
    expect(r.pane.typed).toEqual([{ at: T0 + 30_000, id: NEW_ID, prompt: PROMPT, standing: 'bound' }]);
    expect(genOf(r.g)).toMatchObject({ state: 'carded', enteredAt: T0 + 30_000, deadlineAt: T0 + 30_000 + CARDED_MS });
  });

  it('a go-live whose generation already took its card: no line, and its state and deadline stay', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    endTurn(r);
    r.pane.reads.push({ at: T0 + 40_000, id: NEW_ID });
    await lanePass(r, T0 + 50_000);
    const before = genOf(r.g);
    expect(before).toMatchObject({ state: 'probing' });
    reportLoads(r.g, startAt, T0 + 55_000);
    expect(await settleAt(r, start, T0 + 55_000)).toBe('go-live');
    expect(genOf(r.g)).toEqual(before);
    expect(boundLines(r.pane)).toEqual([]);
  });

  it('a failed check: no line and no clock; the body\'s generation ends with the attempt', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    reportLoads(r.g, startAt, T0 + 60_500, { profileDigest: 'f'.repeat(64) });
    expect(await settleAt(r, start, T0 + 60_500)).toBe('fail-pending');
    expect(genOf(r.g)).toMatchObject({ state: 'ended', outcome: 'retired', deadlineAt: null });
    expect(r.pane.typed).toHaveLength(1);
    expect(r.pane.refused).toEqual([]);
  });

  it('a go-live the start consent turned off: no line and no clock', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    expect((await send(r.g.r, { state: 'off' })).statusCode).toBe(200);
    reportLoads(r.g, startAt, T0 + 60_500);
    expect(await settleAt(r, start, T0 + 60_500)).toBe('consent-off');
    expect(genOf(r.g)).toMatchObject({ state: 'ended', deadlineAt: null });
    expect(r.pane.refused).toEqual([]);
  });

  it('a go-live the authority journal refused: no line, and the mint\'s clock stays (still held, the attempt still pending)', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    const before = genOf(r.g);
    r.g.r.journal.refuse = 'authority-rolled-back';
    reportLoads(r.g, startAt, T0 + 60_500);
    expect(await settleAt(r, start, T0 + 60_500)).toBe('refused');
    expect(genOf(r.g)).toEqual(before);
    expect(r.pane.refused).toEqual([]);
  });

  it('a coordinator\'s carded generation: its clock runs while the Overlord waits, and the go-live leaves it as it was', async () => {
    const r = await created();
    const COORD = 'lane-a-coord';
    const cs = reportStart(r.g, T0 + 1_000, COORD, 'coord-incarnation');
    expect(r.g.r.coord.mintGeneration({ identity: COORD, sessionId: COORD, role: 'coordinator', term: 1, rowIncarnation: 'coord-incarnation', startId: cs,
      startReportedAt: T0 + 1_000, resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'renewed', mono: 1, proc: 'p1', now: T0 + 1_000 },
    null, true)).toMatchObject({ ok: true });
    const startAt = T0 + 2_000;
    const start = reportStart(r.g, startAt);
    // The pass past the coordinator's nudge point re-nudges it, though the Overlord's attempt is pending.
    await lanePass(r, T0 + 30_000, { ids: [NEW_ID, COORD] });
    expect(r.pane.typed.filter((t) => t.id === COORD)).toHaveLength(1);
    expect(genOf(r.g, COORD)).toMatchObject({ state: 'carded', renudged: 1 });
    const before = genOf(r.g, COORD);
    endTurn(r);
    reportLoads(r.g, startAt, T0 + 40_000);
    expect(await settleAt(r, start, T0 + 40_000)).toBe('go-live');
    expect(genOf(r.g, COORD)).toEqual(before);
  });

  it('a Restart of the bound body types its first prompt at once, and the start it makes runs its clock from the mint', async () => {
    const r = await rig();
    bindOld(r.g.r);
    const steps = { coord: r.g.r.coord, body: r.g.body, clock: r.g.deps.clock, host: r.rec.host, facts: r.g.deps.facts } as unknown as StartStepsDeps;
    expect(await restartBody(steps, { id: OLD_ID, endAttempt: null, now: T0, by: 'operator' })).toMatchObject({ ok: true, prompted: true });
    expect(r.pane.typed).toEqual([{ at: T0, id: OLD_ID, prompt: PROMPT, standing: 'bound' }]);
    // The card read that line asks is not what this case pins: it is dropped, so the mint's clock is read as the lane set it.
    r.pane.reads.length = 0;
    endTurn(r, OLD_ID);
    reportStart(r.g, T0 + 1_000, OLD_ID);
    await lanePass(r, T0 + 30_000, { ids: [OLD_ID] });
    expect(genOf(r.g, OLD_ID)).toMatchObject({ state: 'carded', enteredAt: T0 + 30_000, deadlineAt: T0 + 30_000 + CARDED_MS });
    // The door's line covers the generation its start minted: the lane types no second one.
    expect(r.pane.typed).toHaveLength(1);
    // Nothing waits on a bound body: with no card read, its deadline degrades it, as before.
    await lanePass(r, T0 + 30_000 + CARDED_MS + 1_000, { ids: [OLD_ID] });
    expect(genOf(r.g, OLD_ID)).toMatchObject({ state: 'degraded' });
  });
});

/** The session's newest generation, both walks' columns. */
function walksOf(g: PassRig, id = NEW_ID): { state: string; shadowState: string | null; walk: string | null; enteredAt: number;
  deadlineAt: number | null; shadowDeadlineAt: number | null; renudged: number } {
  return g.r.db.prepare('SELECT state, shadowState, walk, enteredAt, deadlineAt, shadowDeadlineAt, renudged FROM continuity_generations '
    + 'WHERE sessionId = ? ORDER BY id DESC LIMIT 1').get(id) as never;
}

describe('the wave 405 review\'s rulings (Overlord wave 406)', () => {
  it('F1: a rebind\'s pending body is held too: no re-nudge and no deadline until its go-live, which restarts the clock and types the line', async () => {
    const r = await rig();
    bindOld(r.g.r);
    expect(r.g.r.coord.rebindPending({ sessionId: NEW_ID, deadlineAt: T0 + 300_000, actor: OPERATOR, at: T0 })).toEqual({ ok: true, changed: true });
    // The rebind door's create binds the attempt to the body's generation, as the start pass does for a designate.
    expect(r.g.r.coord.bindPendingGeneration(NEW_ID, GEN, T0)).toMatchObject({ ok: true });
    expect(r.g.r.coord.designationRead()).toMatchObject({ kind: 'designated', sessionId: OLD_ID, row: { pending: { kind: 'rebind', sessionId: NEW_ID } } });
    expect(r.g.r.coord.insertSnapshot({ id: 'snap-1', sessionId: NEW_ID, at: T0, facts: '{}', hash: HASH }).ok).toBe(true);
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    expect((await lanePass(r, T0 + 30_000)).minted).toBe(1);
    expect(r.pane.typed).toEqual([{ at: T0 + 30_000, id: NEW_ID, prompt: PROMPT, standing: 'pending' }]);
    endTurn(r);
    // Past the nudge point and past the mint's 45 s, the attempt still pending: nothing fed, nothing typed, nothing degraded.
    await lanePass(r, T0 + 60_000);
    await lanePass(r, T0 + 90_000);
    expect(genOf(r.g)).toMatchObject({ state: 'carded', renudged: 0 });
    expect(r.pane.typed).toHaveLength(1);
    reportLoads(r.g, startAt, T0 + 95_000);
    expect(await settleAt(r, start, T0 + 95_000)).toBe('go-live');
    expect(boundTo(r.g.r.coord, NEW_ID)).toBe(true);
    const liveAt = T0 + 95_000;
    expect(genOf(r.g)).toMatchObject({ state: 'carded', enteredAt: liveAt, deadlineAt: liveAt + CARDED_MS, renudged: 0 });
    expect(boundLines(r.pane)).toEqual([{ at: liveAt, id: NEW_ID, prompt: PROMPT, standing: 'bound' }]);
  });

  it('F2: a pass that cannot read the designation at or after the carded deadline feeds it: the pending body degrades (fail-open, by ruling), and the go-live leaves it so', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    await lanePass(r, T0 + 30_000);
    endTurn(r);
    const blind = new Proxy(r.g.r.coord, {
      get: (target, key) => key === 'designationRead' ? () => { throw new Error('the designation could not be read'); }
        : (typeof Reflect.get(target, key) === 'function' ? (Reflect.get(target, key) as (...a: unknown[]) => unknown).bind(target) : Reflect.get(target, key)),
    });
    // The mint's deadline is T0 + 30 s + 45 s; this pass is past it and holds nothing.
    await lanePass(r, T0 + 30_000 + CARDED_MS, { coord: blind });
    expect(genOf(r.g)).toMatchObject({ state: 'degraded' });
    reportLoads(r.g, startAt, T0 + 80_000);
    expect(await settleAt(r, start, T0 + 80_000)).toBe('go-live');
    expect(genOf(r.g)).toMatchObject({ state: 'degraded' });
    expect(boundLines(r.pane)).toEqual([]);
  });

  it('F4: on a shadow walk the go-live restarts the shadow column\'s carded clock and types nothing', async () => {
    const r = await created();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    const mintAt = T0 + 30_000;
    expect(r.g.r.coord.mintGeneration({ identity: NEW_ID, sessionId: NEW_ID, role: 'overlord', term: 1, rowIncarnation: GEN, startId: start,
      startReportedAt: startAt, resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'renewed', mono: 1, proc: 'p1', now: mintAt },
    null, false)).toMatchObject({ ok: true });
    expect(walksOf(r.g)).toMatchObject({ state: 'active', shadowState: 'carded', walk: 'shadow', deadlineAt: null, shadowDeadlineAt: mintAt + CARDED_MS });
    const base = portOf(r);
    const answers: unknown[] = [];
    const port: SandboxSettlePort = { ...base, goLive: (id, gen, at) => { const x = base.goLive(id, gen, at); answers.push(x); return x; } };
    reportLoads(r.g, startAt, T0 + 60_500);
    expect(await settleAt(r, start, T0 + 60_500, port)).toBe('go-live');
    expect(answers).toEqual([expect.objectContaining({ ok: true, recarded: 'shadow' })]);
    const liveAt = T0 + 60_500;
    expect(walksOf(r.g)).toEqual({ state: 'active', shadowState: 'carded', walk: 'shadow', enteredAt: liveAt, deadlineAt: null,
      shadowDeadlineAt: liveAt + CARDED_MS, renudged: 0 });
    expect(r.pane.typed).toEqual([]);
    expect(r.pane.refused).toEqual([]);
  });
});

describe('the deciders (wave 405)', () => {
  const carded = { state: 'carded' as const, deadlineAt: T0 + CARDED_MS, due: null, drained: false, handoverAt: null, unansweredClaimAt: null, disarmed: false };
  it('the feed holds a pending body\'s carded clock: no re-nudge and no deadline', () => {
    expect(renewalFeed({ ...carded, now: T0 + 20_000, renudged: false, pending: true })).toEqual([]);
    expect(renewalFeed({ ...carded, now: T0 + CARDED_MS, renudged: false, pending: true })).toEqual([]);
    expect(renewalFeed({ ...carded, now: T0 + 20_000, renudged: false, pending: false })).toEqual([{ kind: 'nudge-due' }]);
    expect(renewalFeed({ ...carded, now: T0 + CARDED_MS, renudged: false, pending: false })).toEqual([{ kind: 'deadline' }]);
  });

  it('the feed holds only `carded`: another state\'s deadline still runs for a pending body', () => {
    expect(renewalFeed({ ...carded, state: 'probing', now: T0 + CARDED_MS, renudged: false, pending: true })).toEqual([{ kind: 'deadline' }]);
  });

  it('a first prompt is owed at go-live only for a live walk the go-live re-carded', () => {
    expect([goLivePromptOwed('live'), goLivePromptOwed('shadow'), goLivePromptOwed(null), goLivePromptOwed(undefined)]).toEqual([true, false, false, false]);
  });

  it('only `turn-running` is tried again, and only below the bound', () => {
    const running: DeliverResult = { kind: 'refused', reason: 'turn-running' };
    expect(goLivePromptAgain(running, 1)).toBe(true);
    expect(goLivePromptAgain(running, GO_LIVE_PROMPT_TRIES - 1)).toBe(true);
    expect(goLivePromptAgain(running, GO_LIVE_PROMPT_TRIES)).toBe(false);
    expect(goLivePromptAgain({ kind: 'refused', reason: 'menu' }, 1)).toBe(false);
    expect(goLivePromptAgain({ kind: 'unreachable', detail: 'gone' }, 1)).toBe(false);
    expect(goLivePromptAgain({ kind: 'sent' }, 1)).toBe(false);
  });
});
