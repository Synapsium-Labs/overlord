// The created body's card read waits for its generation (Overlord wave 392, Part A). Measured on a fleet box: about 3 s after its
// spawn, an automatic start's body read its card and was refused `stale-designation` at step 5 ("no live generation for this
// identity", `overlordGate.ts#fenceVerdict`), stopped, and the start counted failed. The door typed the first prompt itself, right
// after the create, while the generations lane mints the body's generation only on a later pass, from the start the hook reports.
//
// The order this file pins: a first prompt reaches a body a start created only once that start's generation is live, so the card
// read it sends passes step 5. The host here asks step 5's own verdict (`fenceVerdict('term', …)` over the gate runner's own
// generation read, `callerGenerationOf`) at the moment each first prompt is typed. Over a real `CoordStore` on a fixture coord db
// (`overlordStartPassRig.ts`): the start lane's pass creates the body, the hook's start report is a stored start, the loads
// report's settle is `goLive`, and the generations lane's pass and its acts run as the watcher takes them. Never the live HOME.
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { startPassOf } from '../src/coord/overlordStartPass.js';
import { PENDING_DEADLINE_MS, recordFirstPrompts } from '../src/coord/overlordStartSteps.js';
import { callerGenerationOf } from '../src/coord/overlordGateRun.js';
import { fenceVerdict, type FenceFacts } from '../src/coord/overlordGate.js';
import { generationsPass, type GenerationsResult } from '../src/continuity/generationsLane.js';
import { runRenewalActs, type RenewalActsDeps } from '../src/continuity/renewalActs.js';
import type { SessionHost } from '../src/continuity/sessionHost.js';
import type { CoordStore } from '../src/coord/store.js';
import { GEN, OPERATOR } from './overlordConsentRig.js';
import { NEW_ID, OLD_ID, T0, bindOld, closeRigs, desRow, passRig, type PassRig } from './overlordStartPassRig.js';
import { fakeTime } from './fakeTime.js';
import { removeTmpFixtures } from './tmpHelpers.js';

afterEach(async () => { await closeRigs(); });
afterAll(() => removeTmpFixtures());

/** The conversation the created body's start reports. */
const UUID = '22222222-2222-4222-8222-222222222222';
const PROMPT = 'overlord-first-prompt';

/** Step 5 of the card door's order for `id`, as the gate runner reads it now: the identity's live generation and the designation's
 *  term (`callerGenerationOf`), judged by `fenceVerdict('term', …)`. `pass`, or the refusal's word and detail. */
function step5Of(coord: CoordStore, id: string): string {
  const { gens, fact, live } = callerGenerationOf({ generations: () => coord.liveGenerations(), continuityLive: () => true }, id, coord.designationRead());
  const term = fact === 'unmeasured' || fact.kind === 'none' ? null : fact.term;
  const facts: FenceFacts = !gens.ok ? { kind: 'unmeasured', why: gens.detail }
    : { kind: 'read', live: live === null ? null : { id: live.id, n: live.n, term: live.term, key: 'match', counter: 0 } };
  const v = fenceVerdict('term', { generation: null, counter: null, key: false }, term, facts);
  return v.kind === 'pass' ? 'pass' : `${v.word}: ${v.detail}`;
}

interface Typed { readonly id: string; readonly prompt: string; readonly step5: string }

/** The start lane's pass over a host that records each prompt with step 5's verdict at the moment it is typed, wrapped by the
 *  doors' record of their own first prompts as the composition root wraps it (`server.ts`, `recordFirstPrompts`). */
async function created(): Promise<{ g: PassRig; typed: Typed[]; host: Pick<SessionHost, 'deliver'>; prompted: RenewalActsDeps['designationPrompted'] }> {
  const g = await passRig({ act: true });
  const typed: Typed[] = [];
  const host: Pick<SessionHost, 'deliver'> = {
    deliver: async (id, prompt) => { typed.push({ id, prompt, step5: step5Of(g.r.coord, id) }); return { kind: 'sent' }; },
  };
  const rec = recordFirstPrompts(host, () => g.clock.t);
  expect(await startPassOf({ ...g.deps, host: rec.host as StartPassHost })()).toMatchObject({ acted: { act: 'start', ok: true } });
  expect(desRow(g.r)).toMatchObject({ pendingId: NEW_ID, pendingKind: 'designate', pendingGeneration: GEN });
  return { g, typed, host, prompted: rec.prompted };
}
type StartPassHost = Parameters<typeof startPassOf>[0]['host'];

/** The hook's start report of the created body: one `startup` start on the row incarnation the create answered. */
function reportStart(g: PassRig, at: number): void {
  const r = g.r.coord.insertStart({ sessionId: NEW_ID, reportId: `r-${at}`, uuid: UUID, source: 'startup', model: 'claude-opus-5-5',
    rowIncarnation: GEN, reportedAt: at, receivedAt: at });
  expect(r).toMatchObject({ ok: true, fresh: true });
}

/** The loads report's settle, its sandbox check held: the pending attempt becomes the binding (`goLive`, as `settleOnce` calls it). */
function settle(g: PassRig, at: number): void {
  expect(g.r.coord.goLive(g.r.journal, NEW_ID, GEN, at)).toMatchObject({ ok: true, changed: true });
}

/** One generations lane pass at `at` with the body's registry row, then its planned acts through the same host, as the watcher
 *  takes them while `continuity` is live (`watch.ts#sweepGenerations`). */
async function lanePass(g: PassRig, host: Pick<SessionHost, 'deliver'>, prompted: RenewalActsDeps['designationPrompted'], at: number,
  attempt?: Parameters<typeof generationsPass>[1]['attempt']): Promise<GenerationsResult> {
  g.clock.t = at;
  const t = fakeTime({ wallMs: at, monoMs: at - T0 + 1_000 });
  const pass = generationsPass({ coord: g.r.coord, clock: t.ports.clock, entropy: t.ports.entropy, proc: 'p1', log: () => undefined,
    retried: new Set(), emptyTries: new Map() }, {
    registry: [{ id: NEW_ID, uuid: UUID, lane: 'lane-a', child: { kind: 'none' } }], readings: new Map(), listedAt: at + 1, canRenew: true,
    ...(attempt === undefined ? {} : { attempt }),
  });
  expect(pass.live).toBe(true);
  await runRenewalActs({ coord: g.r.coord, host: host as SessionHost, now: () => at, log: () => undefined, memo: new Set(), mail: () => true,
    ...(prompted === undefined ? {} : { designationPrompted: prompted }) }, pass.planned);
  return pass;
}

describe('a created Overlord body reads its card only once its generation is live (wave 392, Part A)', () => {
  it('reproduction: the settle goes live at once and the lane mints a pass later; the one first prompt comes after the mint', async () => {
    const { g, typed, host, prompted } = await created();
    // Nothing is typed while the body has no generation: its card read would be refused stale-designation at step 5.
    expect(typed).toEqual([]);
    expect(step5Of(g.r.coord, NEW_ID)).toBe('stale-designation: no live generation for this identity');
    reportStart(g, T0 + 1_000);
    settle(g, T0 + 1_100);
    expect(typed).toEqual([]);
    const pass = await lanePass(g, host, prompted, T0 + 30_000);
    expect(pass.minted).toBe(1);
    expect(typed).toEqual([{ id: NEW_ID, prompt: PROMPT, step5: 'pass' }]);
  });

  it('the lane mints before the settle goes live: the first prompt still comes after the mint, and step 5 passes', async () => {
    const { g, typed, host, prompted } = await created();
    reportStart(g, T0 + 1_000);
    const pass = await lanePass(g, host, prompted, T0 + 30_000);
    expect(pass.minted).toBe(1);
    expect(typed).toEqual([{ id: NEW_ID, prompt: PROMPT, step5: 'pass' }]);
    // The settle then binds it; the go-live re-stamps the generation with the new term, so a later card read still passes.
    settle(g, T0 + 31_000);
    expect(step5Of(g.r.coord, NEW_ID)).toBe('pass');
  });

  it('a start whose generation never goes live is typed nothing and still ends at the pending deadline', async () => {
    const { g, typed, host, prompted } = await created();
    const deadlineAt = Number(desRow(g.r)!['pendingDeadlineAt']);
    expect(deadlineAt).toBe(T0 + PENDING_DEADLINE_MS);
    // No start is reported: the lane mints nothing, so nothing is typed, and before the deadline it decides nothing.
    const before = await lanePass(g, host, prompted, deadlineAt - 1, { read: g.r.coord.designationRead(), settle: { kind: 'no-report' } });
    expect(before.attempt).toBeNull();
    const at = await lanePass(g, host, prompted, deadlineAt, { read: g.r.coord.designationRead(), settle: { kind: 'no-report' } });
    expect(at.attempt).toEqual({ kind: 'expire', sessionId: NEW_ID, outcome: 'deadline-passed' });
    expect(typed).toEqual([]);
  });
});

// Overlord wave 397 (review 6204 F9): since wave 392 the Rebind door no longer types its new body's first prompt (its answer
// carries no `prompted`), so that body's one first prompt is the generations lane's, planned at the mint of the start the hook
// reports, as for a created body. Pinned here so a lane that stopped planning it for a rebind body (whose identity is its own
// id while it waits, `roleOf.ts#identityOf`), or planned it twice, is a red case. This case pins the LANE half only: the
// attempt below is written through the store's writers, not through the Rebind door, so nothing here can say what the door
// types. The door half (it types nothing, `r.host.delivered` stays empty) is pinned in `overlord-rebind-route.test.ts`, the case
// "answers pending beside the unchanged binding, in the create's order, with the row's class and set and no authority record".
describe('a Rebind\'s new body gets its one first prompt from the lane\'s mint (wave 397)', () => {
  const GEN_NEW = 'generation-rebind-new';
  /** The sessions a pass planned a first prompt for. */
  const firstPrompts = (p: GenerationsResult): string[] => p.planned.filter((a) => a.act.kind === 'first-prompt').map((a) => a.target.sessionId);

  it('the lane mints and plans exactly one first prompt for the rebind body; a later pass plans none', async () => {
    const g = await passRig({ act: true });
    bindOld(g.r);
    expect(g.r.coord.rebindPending({ sessionId: NEW_ID, deadlineAt: T0 + PENDING_DEADLINE_MS, actor: OPERATOR, at: T0 }))
      .toMatchObject({ ok: true, changed: true });
    expect(g.r.coord.bindPendingGeneration(NEW_ID, GEN_NEW, T0 + 10)).toMatchObject({ ok: true, changed: true });
    expect(desRow(g.r)).toMatchObject({ sessionId: OLD_ID, pendingId: NEW_ID, pendingKind: 'rebind', pendingGeneration: GEN_NEW });
    const typed: { id: string; prompt: string }[] = [];
    const host: Pick<SessionHost, 'deliver'> = { deliver: async (id, prompt) => { typed.push({ id, prompt }); return { kind: 'sent' }; } };
    const rec = recordFirstPrompts(host, () => g.clock.t);
    expect(g.r.coord.insertStart({ sessionId: NEW_ID, reportId: 'r-rebind', uuid: UUID, source: 'startup', model: 'claude-opus-5-5',
      rowIncarnation: GEN_NEW, reportedAt: T0 + 1_000, receivedAt: T0 + 1_000 })).toMatchObject({ ok: true, fresh: true });
    const pass = await lanePass(g, rec.host, rec.prompted, T0 + 30_000);
    expect(pass.minted).toBe(1);
    expect(firstPrompts(pass)).toEqual([NEW_ID]);
    expect(typed).toEqual([{ id: NEW_ID, prompt: PROMPT }]);
    // A later pass mints nothing and plans no second first prompt. (Its card re-nudge, `renudge-card`, is another act: this
    // body never read its card here.)
    const again = await lanePass(g, rec.host, rec.prompted, T0 + 60_000);
    expect(again.minted).toBe(0);
    expect(firstPrompts(again)).toEqual([]);
  });
});
