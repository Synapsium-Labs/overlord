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
 *  that read; the pane records none for a body the designation still waits on. That is the door's own answer for a `designate` body,
 *  whose reads are refused `renewing` at step 9. A rebind's pending body has its reads served, so a case that wants one adds it to
 *  `reads` itself. */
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
    r.g.r.db.prepare("UPDATE continuity_generations SET promptWrite = 'sent' WHERE sessionId = ?").run(COORD); // its first prompt was sent (#5670)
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

/** A body the bound Overlord's rebind waits on, its attempt bound to the body's generation as the rebind door's create does; the card
 *  it will be served is the session's newest snapshot. */
async function rebound(): Promise<Rig> {
  const r = await rig();
  bindOld(r.g.r);
  expect(r.g.r.coord.rebindPending({ sessionId: NEW_ID, deadlineAt: T0 + 300_000, actor: OPERATOR, at: T0 })).toEqual({ ok: true, changed: true });
  expect(r.g.r.coord.bindPendingGeneration(NEW_ID, GEN, T0)).toMatchObject({ ok: true });
  expect(r.g.r.coord.designationRead()).toMatchObject({ kind: 'designated', sessionId: OLD_ID, row: { pending: { kind: 'rebind', sessionId: NEW_ID } } });
  expect(r.g.r.coord.insertSnapshot({ id: 'snap-1', sessionId: NEW_ID, at: T0, facts: '{}', hash: HASH }).ok).toBe(true);
  return r;
}

describe('the wave 405 review\'s rulings (Overlord wave 406)', () => {
  it('F1: a rebind\'s pending body is held too: no re-nudge and no deadline until its go-live, which restarts the clock and types the line', async () => {
    const r = await rebound();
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

  it('F1: a rebind\'s pending body whose card read the lane applied before go-live is held no longer: the go-live keeps its clock and types no line', async () => {
    const r = await rebound();
    const startAt = T0 + 1_000;
    const start = reportStart(r.g, startAt);
    expect((await lanePass(r, T0 + 30_000)).minted).toBe(1);
    endTurn(r);
    // The first prompt's turn reads the card (a rebind's reads are served), and the next pass applies the read, the attempt still pending.
    r.pane.reads.push({ at: T0 + 40_000, id: NEW_ID });
    await lanePass(r, T0 + 50_000);
    expect(r.g.r.coord.designationRead()).toMatchObject({ sessionId: OLD_ID, row: { pending: { kind: 'rebind', sessionId: NEW_ID } } });
    const before = genOf(r.g);
    expect(before).toMatchObject({ state: 'probing', enteredAt: T0 + 50_000, deadlineAt: T0 + 50_000 + STATE_DEADLINE_S.probing * 1000 });
    const base = portOf(r);
    const answers: unknown[] = [];
    const port: SandboxSettlePort = { ...base, goLive: (id, gen, at) => { const x = base.goLive(id, gen, at); answers.push(x); return x; } };
    reportLoads(r.g, startAt, T0 + 55_000);
    expect(await settleAt(r, start, T0 + 55_000, port)).toBe('go-live');
    expect(boundTo(r.g.r.coord, NEW_ID)).toBe(true);
    expect(answers).toEqual([expect.objectContaining({ ok: true, recarded: null })]);
    expect(genOf(r.g)).toEqual(before);
    expect(r.pane.typed.map((t) => t.standing)).toEqual(['pending']);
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

// Explain a failed Overlord start, slice `hold-reason` (issue #5570): a start that never goes live, what its hold keeps and what the
// stop item says of it. It uses this file's rig: the lane's pass creates the body, the hook's reports are stored rows, and the real
// settle fails the attempt and places the hold. `checks` is each failed launch check, `{ check, reason }` and no more, read as a set.
// A reason is one of four fixed words: `not-in-profile` (something extra), `not-loaded` (something missing), `differs-from-profile`
// (present, but not as the profile sets it) and `outside-workspace` (the workspace check's one word).
// @promise OVD-S105
it('a first start that fails its check holds its account with the checks it failed', async () => {
  // The holds read with each hold's checks in one order, so an answer and what is expected of it compare as sets.
  const asSet = (read: unknown): unknown => {
    const holds = (read as { holds: { checks?: { check: string }[] }[] }).holds;
    return { ...read as object, holds: holds.map((h) => ({ ...h, checks: h.checks?.slice().sort((a, b) => (a.check < b.check ? -1 : 1)) })) };
  };
  const r = await created();
  const held = heldReport(e).loaded;
  const startId = reportStart(r.g, T0 + 100);
  // An extra tool and tool server, and the profile's own skill missing: a loaded extra and something not loaded read apart.
  reportLoads(r.g, T0 + 100, T0 + 200, { loaded: { ...held, skills: ['dataviz'],
    tools: [...held.tools, 'mcp__notes__search'] as string[], toolServers: ['door', 'notes'] } });
  expect(await settleAt(r, startId, T0 + 300, { ...portOf(r), laneOf: async () => 'lane-a' })).toBe('fail-pending');
  const recorded = { ok: true, holds: [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId, heldAt: T0 + 300, checks: [
    { check: 'tools', reason: 'not-in-profile' }, { check: 'tool-servers', reason: 'not-in-profile' }, { check: 'skills', reason: 'not-loaded' },
  ] }] };
  expect(asSet(r.g.r.coord.standingHolds())).toEqual(asSet(recorded));
  // The hold itself keeps them: with that start's report gone, they still read the same.
  expect(r.g.r.db.prepare('DELETE FROM continuity_start_loads WHERE startId = ?').run(startId).changes).toBe(1);
  expect(asSet(r.g.r.coord.standingHolds())).toEqual(asSet(recorded));
  // Every check that can stand in a hold has its word: here one extra hook holds the account, and each other check fails too.
  const all = await created();
  const allId = reportStart(all.g, T0 + 100);
  reportLoads(all.g, T0 + 100, T0 + 200, { launchRc: 'on', permissionMode: 'default', cwdInWorkspace: false, loaded: { ...held, skills: [], agents: ['Explore'],
    tools: ['Agent', 'Skill'], toolServers: [], hooks: [e.hookSha256, 'e5f6a7b8'.repeat(8)],
    instructions: [{ type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: 'c9d0e1f2'.repeat(8) }] } });
  expect(await settleAt(all, allId, T0 + 300, { ...portOf(all), laneOf: async () => 'lane-a' })).toBe('fail-pending');
  expect(asSet(all.g.r.coord.standingHolds())).toEqual(asSet({ ok: true, holds: [{ lane: 'lane-a', cause: 'launch-profile-unmet', startId: allId, heldAt: T0 + 300, checks: [
    { check: 'tools', reason: 'not-loaded' }, { check: 'tool-servers', reason: 'not-loaded' }, { check: 'instructions', reason: 'differs-from-profile' },
    { check: 'skills', reason: 'not-loaded' }, { check: 'agents', reason: 'not-loaded' }, { check: 'hooks', reason: 'not-in-profile' },
    { check: 'remote-control', reason: 'differs-from-profile' }, { check: 'permission-mode', reason: 'differs-from-profile' },
    { check: 'workspace', reason: 'outside-workspace' },
  ] }] }));
});

// @promise OVD-S106
it('a stop on a build with no measured built-in lists names the build, the missing check and the test-box step, and is no account fault', async () => {
  const build = '9.9.9';
  const held = heldReport(e).loaded;
  // The launch digest and recipe version the server asks its measured lists for, as the first stop asked them.
  const asked: { digest: string; version: string }[] = [];
  const own = FIXTURE_OWN_LISTS[BUILD]!;
  const clean = ['home-empty', 'config-only', 'work-folder', 'parents', 'managed-settings', 'process-env', 'process-argv', 'config-after-exit'] as const;
  // What a stop leaves: every word its item shows, its title and why, its `how` lines, the item's own buttons, each line logged, the
  // lanes held and the hold rows.
  type Stop = { said: string; why: string; how: string[]; buttons: { action: unknown; options: unknown }; log: string; lanes: unknown; before: unknown[]; rows: unknown[] };
  const stop = async (entry: 'none' | 'queued' | 'failed' | 'trusted' | 'given-up' | 'measured', loaded: StartLoadsReport['loaded'],
    over: Partial<StartLoadsReport> = {}, port: Partial<SandboxSettlePort> = {}, seedHold = '', afterReport = ''): Promise<Stop> => {
    const r = await created();
    const c = r.g.r.coord;
    const read = c.claudeBuildOwnLists.bind(c);
    c.claudeBuildOwnLists = (digest, version) => { asked.push({ digest, version }); return read(digest, version); };
    if (entry !== 'none') c.noteClaudeBuildsSeen([build], T0);
    if (entry === 'failed') c.recordClaudeBuildVerdict({ build, pass: false, cwd: false, output: 'the replay failed' }, T0);
    if (entry === 'trusted' || entry === 'given-up' || entry === 'measured') c.recordClaudeBuildVerdict({ build, pass: true, cwd: false, output: '' }, T0);
    // The box gave no answer to three tries for this trusted build's own lists, so the server stopped asking.
    if (entry === 'given-up') for (const n of [1, 2, 3]) c.markOwnListsAttempt(build, asked[0]!.digest, 'overlord', T0 + n, 'sent', asked[0]!.version, 'fault');
    if (entry === 'measured') {
      expect(c.recordOwnLists({ build, digest: asked[0]!.digest, role: 'overlord', version: asked[0]!.version, word: 'listed', skills: own.skills,
        agents: own.agents, builtInTypes: [], evidence: clean.map((check) => ({ check, clean: true, detail: null })) }, T0)).toBe(true);
    }
    const lists = JSON.stringify([c.claudeBuilds(), c.claudeBuildOwnListRows()]);
    if (seedHold !== '') r.g.r.db.exec(seedHold);
    const holdRows = (): unknown[] => r.g.r.db.prepare('SELECT * FROM overlord_account_holds').all();
    const before = holdRows();
    // Two failed starts already stand in the lane's window, so this one stops the lane and raises its item.
    r.g.r.db.prepare('UPDATE overlord_autostart SET failedStarts = ?').run(JSON.stringify([T0 - 3000, T0 - 2000]));
    const startId = reportStart(r.g, T0 + 100);
    reportLoads(r.g, T0 + 100, T0 + 200, { claudeVersion: build, ...over, loaded });
    if (afterReport !== '') r.g.r.db.exec(afterReport);
    // The settle's own profile lists the build only where the store does.
    const listed = entry === 'measured' ? expectedSurfaceOf('overlord', { [build]: own })! : e;
    // Every line the settle and the lane's pass log, on any of the console's channels.
    const real = { log: console.log, info: console.info, warn: console.warn, error: console.error };
    const lines: string[] = [];
    const keep = (...said: unknown[]): void => { lines.push(said.map(String).join(' ')); };
    Object.assign(console, { log: keep, info: keep, warn: keep, error: keep });
    try {
      expect(await settleAt(r, startId, T0 + 300, { ...portOf(r), expected: () => listed, laneOf: async () => 'lane-a', ...port })).toBe('fail-pending');
      r.g.clock.t = T0 + 1000;
      await startPassOf(r.g.deps)();
    } finally { Object.assign(console, real); }
    // Naming the gap widens nothing: the stop neither queues, trusts nor lists the build.
    expect(JSON.stringify([c.claudeBuilds(), c.claudeBuildOwnListRows()])).toBe(lists);
    const items = r.g.r.db.prepare("SELECT title, why, how, action, options FROM operator_items WHERE program = 'overlord'").all() as
      { title: string; why: string; how: string; action: string | null; options: string | null }[];
    expect(items).toHaveLength(1);
    const { title, why, action, options } = items[0]!;
    const how = JSON.parse(items[0]!.how) as string[];
    return { said: [title, why, ...how].join('\n'), why: `${title}\n${why}`, how, buttons: { action: action === null ? null : JSON.parse(action) as unknown, options },
      log: lines.join('\n'), lanes: c.accountHolds(), before, rows: holdRows() };
  };
  const none = await stop('none', held);
  const queued = await stop('queued', held);
  const failed = await stop('failed', held);
  const trusted = await stop('trusted', held);
  const givenUp = await stop('given-up', held);
  // Told apart from an account fault, in any words that deny one ("not an account fault", "not a fault of any account", "nothing is
  // wrong with the account", "no account is at fault"), and never in words that say one.
  const no = "(?:no|not|nothing|never|neither|nor|isn't|wasn't)";
  const noAccountFault = new RegExp(`\\b${no}\\b(?:(?!\\bbut\\b)[^.,:;\\n])*\\b(?:fault|problem|cause|wrong) (?:of|with|in|on) (?:an?y? |the |this |your )?accounts?\\b`
    + `|\\b${no} (?:an? |the )?accounts?(?:'s)? (?:fault|problem|cause)\\b|\\baccounts?\\b[^.\\n]*\\b(?:not|never|isn't|wasn't) (?:at fault|the cause|to blame)\\b`
    + '|\\bno accounts? (?:is|was) (?:at fault|the cause|to blame)\\b', 'i');
  const accountFault = new RegExp("\\b(?:is|was|it's) (?:an? |the )?accounts?(?:'s)? (?:fault|problem|cause)\\b|(?<!\\bno )\\baccounts? (?:is|was) (?:at fault|the cause|to blame)\\b"
    + "|\\baccounts? (?:failed|did not pass|didn't pass)\\b", 'i');
  for (const { said, lanes, rows } of [none, queued, failed, trusted, givenUp]) {
    expect(lanes).toEqual({ ok: true, lanes: [] });
    expect(rows).toEqual([]);
    for (const words of [/built-in lists/i, noAccountFault]) expect(said).toMatch(words);
    expect(said).not.toMatch(accountFault);
  }
  // Its `how` is the test box's guidance alone, one line (the operator's ruling of 2026-12-22): the item's standing lines (Try again,
  // starting it yourself, switching the automatic start off) are other steps. No supported step starts a capture for a build with no
  // entry, so it must first be listed. Capture again acts only on a failed build and on one whose own-lists capture was given up
  // (`shared/ownListsLane.ts#captureAgainPlan`), so the words offer it only there.
  const mustBeListed = /\bfirst (appear|be (listed|seen|recorded)|show)/i;
  const testBox = /\bTest box builds\b/i;
  for (const { how } of [none, queued, failed, trusted, givenUp]) expect(how).toEqual([expect.stringMatching(testBox)]);
  expect(none.how[0]).toMatch(mustBeListed);
  for (const { said } of [queued, failed, trusted, givenUp]) expect(said).not.toMatch(mustBeListed);
  for (const { how } of [failed, givenUp]) expect(how[0]).toMatch(/Capture again/);
  for (const { said } of [none, queued, trusted]) expect(said).not.toMatch(/Capture again/i);
  // Nor does that line carry another act a reader could take for a remedy, each named here as a step ("trust", "clear") and not as a
  // state ("trusted", "clears"). The title and the why may use these words ("changes no capture or trust"), but no sentence of
  // theirs may begin as such a step ("Or renew the Overlord."). An unmeasured stop leaves no hold, so nothing is there to re-check.
  const acts = '(?:re-?check|check (?:it|this|the \\w+) again|try again|start the Overlord|switch|retire|approve|pin|add|renew|trust|clear|retry|update|upgrade|downgrade|install|reinstall)\\b';
  const otherStep = new RegExp(`\\b${acts}`, 'i');
  const beginsStep = new RegExp(`(?:^|[.;:!?]\\s+)(?:(?:then|or|and|also|now|next|please|press|you (?:can|may|must|should)),? )*${acts}`, 'im');
  const offersNothingElse = (s: Stop): void => {
    expect(s.buttons.options).toBeNull();
    for (const line of s.how) expect(line).not.toMatch(otherStep);
    expect(s.why).not.toMatch(beginsStep);
  };
  for (const s of [none, queued, failed, trusted, givenUp]) offersNothingElse(s);
  // The item's buttons: none, but where Capture again acts, when that build's own may stand.
  for (const { buttons } of [none, queued, trusted]) expect(buttons.action).toBeNull();
  for (const { buttons } of [failed, givenUp]) expect([null, { verb: 'untrusted-build', build }]).toContainEqual(buttons.action);
  // An unmeasured stop moves no hold that stands or was cleared: its row stays byte for byte, though this start is newer.
  for (const cleared of ['NULL, NULL', `${T0 - 500}, 'device-1'`]) {
    const seeded = await stop('none', held, {}, {}, 'INSERT INTO overlord_account_holds (lane, cause, startId, heldAt, clearedAt, clearedBy) '
      + `VALUES ('lane-a', 'launch-profile-unmet', 0, ${T0 - 1000}, ${cleared})`);
    expect(seeded.before).toHaveLength(1);
    expect(seeded.rows).toEqual(seeded.before);
  }
  // The words are the unmeasured stop's alone: an account's extras on the same build are held, never excused and never sent to the
  // test box, and that stop keeps the item's standing steps.
  const extras = await stop('none', { ...held, tools: [...held.tools, 'mcp__notes__search'] as string[], toolServers: ['door', 'notes'] });
  expect(extras.lanes).toEqual({ ok: true, lanes: ['lane-a'] });
  const excused = /\b(?:not|no|nor) (?:an? |the )?accounts?(?:'s)? (?:fault|problem|cause|is held|was held)/i;
  for (const words of [excused, noAccountFault, /built-in lists/i, testBox, mustBeListed, /Capture again/i]) expect(extras.said).not.toMatch(words);
  for (const words of [/press Try again/i, /automatic start off/i]) expect(extras.how.join('\n')).toMatch(words);
  // Nor are they said of a build whose lists are measured, when a start on it holds no account for another cause: it ran another
  // launch profile, or its skills were not read.
  const otherProfile = await stop('measured', held, { profileDigest: 'f1e2d3c4'.repeat(8) });
  const unread = await stop('measured', { ...held, skills: 'unmeasured' });
  for (const { said, lanes, rows } of [otherProfile, unread]) {
    expect(lanes).toEqual({ ok: true, lanes: [] });
    expect(rows).toEqual([]);
    expect(said).not.toMatch(/built-in lists/i);
    expect(said).not.toMatch(mustBeListed);
    expect(said).not.toMatch(/Capture again/i);
  }
  for (const words of [excused, noAccountFault]) expect(otherProfile.said).not.toMatch(words);
  // A check that could not be measured is said as its name and one fixed word, in the item and in the log, with the build, and
  // nothing of why it could not be measured is. These starts left every check they could unmeasured, each its own way: `bare` named
  // no profile and read neither its files, its hooks nor its folder, and `twice` reported twice, not the same.
  const bare = await stop('none', { ...held, instructions: 'unmeasured', hooks: 'unmeasured', agents: 'unmeasured' }, { profileRole: null, profileDigest: null, cwdInWorkspace: null });
  const twice = await stop('none', held, {}, {}, '', 'UPDATE continuity_start_loads SET conflicted = 1');
  const wide = await stop('none', { ...held, tools: 'unmeasured', toolServers: 'unmeasured' }, { launchRc: null, permissionMode: null, carriedFrom: 'r-private-plan-0001' },
    { workspaceOf: async () => ({ kind: 'unmeasured', reason: "EACCES: permission denied, open '/srv/example/private-notes'" }) });
  for (const s of [bare, twice, wide]) {
    expect(s.rows).toEqual([]);
    expect(s.how).toEqual([expect.stringMatching(testBox)]);
    expect(s.how[0]).toMatch(mustBeListed);
    expect(s.said).not.toMatch(/Capture again/i);
  }
  // The measured build is listed and has no step waiting there: one line may point to its row, and no other line stands.
  expect([[], [expect.stringMatching(testBox)]]).toContainEqual(unread.how);
  for (const s of [unread, bare, twice, wide]) {
    offersNothingElse(s);
    expect(s.buttons.action).toBeNull();
    expect(s.said).not.toMatch(accountFault);
  }
  const checks = ['tools', 'tool-servers', 'instructions', 'skills', 'agents', 'hooks', 'remote-control', 'permission-mode', 'workspace'];
  // One check's part of a text: from its name, over no other check's name and no `;`, to the word.
  const name = (check: string): string => `(?<![\\w-])${check}(?![\\w-])`;
  const any = name(`(?:${checks.join('|')}|profile)`);
  const unmeasured = "(?:un-?measured|(?:not|n't)[- ](?:be[- ])?measured)";
  // And none is called failed, before its word or in its place: "skills failed", "the failed checks: skills".
  const calledFailed = new RegExp(`${any}(?:(?!${any}|${unmeasured}|\\bstarts?\\b)(?:[^.;\\n]|\\.(?=\\d)))*\\bfail(?:ed|s|ure)?\\b|\\bfailed checks?\\b[^.;\\n]*${any}`, 'i');
  const alike = [none, queued, failed, trusted, givenUp].map((s) => [s, ['skills', 'agents']] as const);
  for (const [s, named] of [...alike, [unread, ['skills']] as const, [wide, checks] as const, [twice, [...checks, 'profile']] as const,
    [bare, ['profile', 'instructions', 'skills', 'agents', 'hooks', 'workspace']] as const]) {
    for (const text of [s.said, s.log]) {
      expect(text).toContain(build);
      for (const check of named) expect(text).toMatch(new RegExp(`${name(check)}(?:(?!${any})[^;\\n])*${unmeasured}`, 'i'));
    }
    expect(s.said).not.toMatch(calledFailed);
  }
  // The check's own sentences as they stand today, a report's id, a read error and a path.
  const raw = ['no measured own lists', 'the offered tools were not read', 'the tool servers were not read', 'the skills were not read', 'the agent types were not read',
    'the instruction files were not read', 'the SessionStart hooks were not read', 'the cwd was not measured', 'not read by the start lane', 'the report names no profile',
    'two different loads reports', 'no start of this session carries', 'the carried start', 'the launch record names no remote control', 'the payload named no permission mode',
    'r-private-plan-0001', `r-${NEW_ID}`, 'EACCES', 'permission denied', '/srv/example', 'private-notes'];
  for (const { said, log } of [none, queued, failed, trusted, givenUp, unread, bare, twice, wide]) {
    for (const text of [said, log]) expect(raw.filter((x) => text.toLowerCase().includes(x.toLowerCase()))).toEqual([]);
  }
});

// @promise OVD-S108
it('a hold keeps, and the stop item and the server log say, only check names and fixed reason words, whatever the start reported', async () => {
  // Names the loads door admits (printable, no space) that must never be kept, shown or logged. Credential shapes are assembled
  // here, so this file holds none.
  const key = ['sk', 'ant', 'api03', 'Zx9'.repeat(16)].join('-');
  const token = ['ghp', 'Qw7'.repeat(12)].join('_');
  const bad = ['/srv/example/.config/skills/private-notes', '../private/plan.md', 'private/plan.md', '~/.config/private', 'a1b2c3d4'.repeat(8), 'd4c3b2a1'.repeat(5),
    key, token, '#Private-notes:"never-tell-anyone-what-this-file-says"'];
  // Nor the plain names of what the start loaded beyond the profile: a skill, an agent, a tool or a tool server.
  const extras = ['plugin-a:review', 'stray-skill', 'stray-agent', 'mcp__stray-server__search', 'stray-server'];
  const held = heldReport(e).loaded;
  const loaded: StartLoadsReport['loaded'] = { ...held,
    instructions: [{ type: 'User', name: 'PRIVATE-PLAN.md', inWorkspace: false, sha256: 'c9d0e1f2'.repeat(8) }],
    hooks: [e.hookSha256, 'e5f6a7b8'.repeat(8)], skills: [...held.skills, 'plugin-a:review', 'stray-skill', ...bad],
    agents: ['Explore', 'overlord-reader', 'stray-agent', ...bad], toolServers: ['door', 'stray-server', ...bad],
    tools: ['Agent', 'Skill', 'mcp__door__act', 'mcp__stray-server__search', `mcp__stray-server__${token}`, ...bad] };
  // Nor what remote control or the permission mode read: a permission mode is any printable word of up to 32 characters.
  const permissionMode = '/srv/example/private-mode';
  const stop = async (profileDigest: string): Promise<{ said: string; log: string; holds: string; store: string; checks: { check: string; reason: string }[] }> => {
    const r = await created();
    r.g.r.db.prepare('UPDATE overlord_autostart SET failedStarts = ?').run(JSON.stringify([T0 - 3000, T0 - 2000]));
    const startId = reportStart(r.g, T0 + 100);
    reportLoads(r.g, T0 + 100, T0 + 200, { profileDigest, launchRc: 'on', permissionMode, loaded });
    // Every line the settle and the lane's pass log, on any of the console's channels.
    const real = { log: console.log, info: console.info, warn: console.warn, error: console.error };
    const lines: string[] = [];
    const keep = (...said: unknown[]): void => { lines.push(said.map(String).join(' ')); };
    Object.assign(console, { log: keep, info: keep, warn: keep, error: keep });
    try {
      expect(await settleAt(r, startId, T0 + 300, { ...portOf(r), laneOf: async () => 'lane-a' })).toBe('fail-pending');
      r.g.clock.t = T0 + 1000;
      await startPassOf(r.g.deps)();
    } finally { Object.assign(console, real); }
    const items = r.g.r.db.prepare("SELECT title, why, how FROM operator_items WHERE program = 'overlord'").all() as { title: string; why: string; how: string }[];
    expect(items).toHaveLength(1);
    const read = r.g.r.coord.standingHolds();
    const holds = (read.ok ? read.holds : []) as readonly { checks?: { check: string; reason: string }[] }[];
    // The start's own report keeps what it loaded, as it does today; no other table of the store may.
    const tables = r.g.r.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'continuity_start_loads'").all() as { name: string }[];
    return { said: [items[0]!.title, items[0]!.why, ...JSON.parse(items[0]!.how) as string[]].join('\n'), log: lines.join('\n'), checks: holds[0]?.checks ?? [],
      holds: JSON.stringify([read, r.g.r.db.prepare('SELECT * FROM overlord_account_holds').all()]),
      store: JSON.stringify(tables.map((t) => r.g.r.db.prepare(`SELECT * FROM "${t.name}"`).all())) };
  };
  const same = await stop(e.digest);
  // Each reason is one fixed word for what went wrong, so it can carry nothing of what was found.
  const extra = 'not-in-profile';
  // Compared as a set: both lists stand by the check's name.
  expect(same.checks.slice().sort((a, b) => (a.check < b.check ? -1 : 1))).toEqual([
    { check: 'agents', reason: extra }, { check: 'hooks', reason: extra }, { check: 'instructions', reason: extra },
    { check: 'permission-mode', reason: 'differs-from-profile' }, { check: 'remote-control', reason: 'differs-from-profile' }, { check: 'skills', reason: extra },
    { check: 'tool-servers', reason: extra }, { check: 'tools', reason: extra }, { check: 'workspace', reason: 'outside-workspace' },
  ]);
  // The log still says which check failed and why, in the record's own two words: each check's own word stands in that check's
  // part of the line, from its name, over no other check's name and no `;`, to the word.
  const names = [...same.checks.map((c) => c.check), 'profile'].join('|');
  const saysOwn = (c: { check: string; reason: string }): RegExp =>
    new RegExp(`(?<![\\w-])${c.check}(?![\\w-])(?:(?!(?<![\\w-])(?:${names})(?![\\w-]))[^;\\n])*(?<![\\w-])${c.reason}(?![\\w-])`);
  for (const c of same.checks) expect(same.log).toMatch(saysOwn(c));
  expect(same.said).toMatch(/tools failed/i);
  // This start ran another launch profile, which holds no account: the check is named, and no part of either digest is.
  const other = await stop('f1e2d3c4'.repeat(8));
  expect(other.said).toMatch(/profile failed/i);
  expect(other.log).toMatch(saysOwn({ check: 'profile', reason: 'differs-from-profile' }));
  // Read by their letters and digits alone, so a name lower-cased or joined with other marks is still found.
  const flat = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const text of [same.holds, same.store, same.said, same.log, other.store, other.said, other.log]) {
    for (const b of [...bad, ...extras, permissionMode, 'PRIVATE-PLAN.md', 'never-tell-anyone']) expect(flat(text)).not.toContain(flat(b));
  }
  // Remote control's raw value is the word `on`, so it is looked for as a value: alone at the end of what is said of that check.
  for (const text of [same.said, same.log, other.said, other.log]) expect(text).not.toMatch(/remote.control[^;.\n]*[\s:=("'`]on["'`)]?\s*(?:[;.,)]|$)/im);
  // Nor any run of eight characters of a digest this start reported or was read against; another id in hex digits is no digest.
  const digests = [e.digest, e.constitutionSha256, e.constitutionPredecessorSha256 ?? '', e.hookSha256,...['f1e2d3c4', 'c9d0e1f2', 'e5f6a7b8', 'a1b2c3d4', 'd4c3b2a1'].map((d) => d.repeat(8))];
  const parts = digests.flatMap((d) => Array.from({ length: d.length - 7 }, (_, i) => d.slice(i, i + 8)));
  for (const text of [same.holds, same.said, same.log, other.said, other.log]) expect(parts.filter((p) => text.toLowerCase().includes(p))).toEqual([]);
});
