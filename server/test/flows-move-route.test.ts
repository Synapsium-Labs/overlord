// Kit wave 17, task 4 (plan 2026-12-15-kit-flows-move-vn, Decisions 3 to 6): the operator's Move to vN door,
// `POST /api/flows/:id/programmes/:slug/move`. The real door (`flows/routes.ts`), the real account gate and a real coord.db
// in a fixture home; the gate's two outside reads are doubles as in `flows-doors-account-gate.test.ts`. Neutral names:
// prog-a, lane-a the coordinator, lane-w its worker. Each case names the guard it holds.
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createAccountGate } from '../src/accounts/gate.js';
import { parseCookies, SESSION_COOKIE } from '../src/auth/cookie.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { registerFlowsRoutes } from '../src/flows/routes.js';
import { registerFlowOutcomeRoute } from '../src/flows/outcomeRoute.js';
import { approvalItemOf, gateTickKey } from '../src/flows/gatePass.js';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { moveHeldDetail } from '../src/flows/move.js';
import { refuseRoute } from '../src/refuse.js';
import { FLOW_MOVE_SUBJECT, FLOW_SCHEMA, flowMoveSeenOf, type FlowDoc, type FlowMovePreview, type FlowProgrammeRow } from '../../shared/flows.js';
import type { FlowNeedsView, KitPackage, KitSource } from '../../shared/kit.js';
import type { KitStoreSeedView } from '../src/kit/decideKit.js';
import { flowNeedsOf } from '../src/kit/flowLayerRead.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const CONSOLE = 'https://console.example.test';
const COOKIE = `${SESSION_COOKIE}=session-a`;
const AS = { byId: 'lane-a', byUuid: 'u-lane-a' };

const block = (id: string, over: Partial<FlowDoc['blocks'][number]>): FlowDoc['blocks'][number] =>
  ({ id, kind: 'instruction', title: id, role: 'coordinator', outcomes: ['done'], at: { x: 0, y: 0 }, ...over });
/** Version 1: a coordinator step that leads to a worker step, a plan step, a PR-state gate and an approval gate. */
const V1: FlowDoc = {
  schema: FLOW_SCHEMA, title: 'move chain', start: 'report',
  blocks: [
    block('report', { prompt: 'Report on {{programme.slug}}.', outcomes: ['work', 'plan', 'pr', 'appr'] }),
    block('next-work', { role: 'worker', prompt: 'Build run {{run.id}} of {{programme.slug}}.' }),
    block('next-plan', { role: 'worker', prompt: 'Follow {{plan.path}}.' }),
    block('gate-a', { kind: 'gate', role: 'coordinator', gate: { kind: 'pr-state', prState: 'merged' }, outcomes: ['approved'] }),
    block('gate-b', { kind: 'gate', role: 'operator', gate: { kind: 'approval' }, outcomes: ['approved'] }),
    block('next-coord', { prompt: 'Plan the next wave of {{programme.slug}}.' }),
    block('dispatch', { kind: 'protocol', step: 'dispatch', outcomes: ['dispatched'] }),
    block('review', { kind: 'protocol', step: 'review', role: 'reviewer', outcomes: ['clean'] }),
    block('end', { kind: 'protocol', step: 'end', outcomes: [] }),
  ],
  edges: [
    { from: 'report', outcome: 'work', to: 'next-work' },
    { from: 'report', outcome: 'plan', to: 'next-plan' },
    { from: 'report', outcome: 'pr', to: 'gate-a' },
    { from: 'report', outcome: 'appr', to: 'gate-b' },
    { from: 'dispatch', outcome: 'dispatched', to: 'next-work' },
    { from: 'review', outcome: 'clean', to: 'next-coord' },
    { from: 'gate-a', outcome: 'approved', to: 'next-coord' },
    { from: 'gate-b', outcome: 'approved', to: 'next-coord' },
    ...['next-work', 'next-plan', 'next-coord'].map((from) => ({ from, outcome: 'done', to: 'end' })),
  ],
};
/** Version 2: the same steps, the report step's words changed. */
const V2: FlowDoc = { ...structuredClone(V1), blocks: V1.blocks.map((b) => (b.id === 'report' ? { ...b, prompt: 'Report now on {{programme.slug}}.' } : b)) };
/** Version 3: the plan step is gone. */
const V3: FlowDoc = {
  ...structuredClone(V2),
  blocks: V2.blocks.filter((b) => b.id !== 'next-plan').map((b) => (b.id === 'report' ? { ...b, outcomes: ['work', 'pr', 'appr'] } : b)),
  edges: V2.edges.filter((e) => e.from !== 'next-plan' && e.to !== 'next-plan'),
};

let apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps) await a.close();
  apps = [];
  removeTmpFixtures();
});

interface Rig { app: FastifyInstance; coord: CoordStore; steppedUp: Set<string>; flowId: number; outcome: FastifyInstance }

/** prog-a pins version 1 of the flow, is led by lane-a, and has a working work run in lane-w; versions 2 and 3 are published
 *  after the pin, so the move has somewhere to go. `prOf` is the outcome door's PR read. */
function rig(o: { enabled?: boolean; prOf?: (c: CoordStore) => void; needsOf?: (doc: FlowDoc) => FlowNeedsView } = {}): Rig {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-flows-move-'), '.ccrc', 'coord.db')));
  const steppedUp = new Set<string>();
  const gate = createAccountGate({
    enabled: o.enabled ?? true, origin: CONSOLE,
    sessionAuth: (req) => (parseCookies(req.headers.cookie).get(SESSION_COOKIE) !== undefined
      ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
      : { allow: false, verdict: 'no-session', reason: 'refused', device: null }),
    fleetState: () => ({ ccdVerbs: [] }),
    stepUp: {
      requireRecentAssertion: () => (req, reply) => {
        const t = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
        if (t !== undefined && steppedUp.has(t)) return false;
        void refuseRoute(reply, 'step-up-required');
        return true;
      },
    },
  });
  const app = Fastify({ logger: false });
  registerFlowsRoutes(app, { coord, gate, now: () => 5_000, ...(o.needsOf === undefined ? {} : { needsOf: o.needsOf }) });
  const outcome = Fastify({ logger: false });
  registerFlowOutcomeRoute(outcome, { coord, requireMailToken: () => true, requireAttribution: async () => true, now: () => 6_000,
    prefixFor: () => 'P',
    prOf: async () => {
      await new Promise((res) => setTimeout(res, 20));
      o.prOf?.(coord);
      return { kind: 'measured' as const, phase: 'merged' as const, number: 7 };
    } });
  apps.push(app, outcome);
  const flowId = coord.createFlow(V1, null, 1);
  coord.saveFlowDraft(flowId, V1, 2);
  expect(coord.publishFlow(flowId, V1, 2)).toEqual({ ok: true, version: 1 });
  coord.setDefaultFlow(flowId);
  const opened = coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
  coord.setDefaultFlow(null);
  coord.db.prepare("UPDATE runs SET state = 'working', sessionId = 'lane-w' WHERE id = ?").run((opened as { id: number }).id);
  // `publishFlow` publishes the stored draft, so each version is saved as the draft first.
  coord.saveFlowDraft(flowId, V2, 3);
  expect(coord.publishFlow(flowId, V2, 3)).toEqual({ ok: true, version: 2 });
  coord.saveFlowDraft(flowId, V3, 4);
  expect(coord.publishFlow(flowId, V3, 4)).toEqual({ ok: true, version: 3 });
  return { app, coord, steppedUp, flowId, outcome };
}

const move = (r: Rig, body: object, o: { cookie?: string | null; slug?: string; id?: number; headers?: Record<string, string> } = {}) =>
  r.app.inject({
    method: 'POST', url: `/api/flows/${o.id ?? r.flowId}/programmes/${o.slug ?? 'prog-a'}/move`, payload: body as never,
    headers: { ...(o.cookie === null ? {} : { cookie: o.cookie ?? COOKIE }), ...(o.headers ?? {}) },
  });
const preview = (r: Rig, to: number, from = 1) => move(r, { from, to });
/** The seen facts an apply carries, derived from a preview (`flowMoveSeenOf`), never hand-written. */
const seenOf = async (r: Rig, to: number, from = 1) => flowMoveSeenOf(((await preview(r, to, from)).json() as { preview: FlowMovePreview }).preview);
/** An apply that confirms a fresh preview taken just before it; where no preview can be taken (a refusal the preview shares),
 *  the facts of the usual `maps` landing stand in, since the refusal comes before the comparison. */
const apply = async (r: Rig, to: number, over: object = {}, from = 1) => {
  const p = await preview(r, to, from);
  const seen = p.statusCode === 200 ? flowMoveSeenOf((p.json() as { preview: FlowMovePreview }).preview)
    : { current: 'next-work', source: 'report', mapping: 'maps', target: 'next-work' };
  return move(r, { from, to, apply: true, ...seen, ...over });
};
const stepUp = (r: Rig) => r.steppedUp.add('session-a');

/** A coordinator's report, written as the outcome door writes it, so the programme "is at" `nextBlock`. */
function report(r: Rig, nextBlock: string, at: number, version = 1): void {
  r.coord.db.prepare(`INSERT INTO flow_outcomes (program, flowId, version, blockId, outcome, nextBlock, wouldSend, byId, at, entry)
    VALUES ('prog-a', ?, ?, 'report', 'x', ?, 'shadow', 'lane-a', ?, 'shadow')`).run(r.flowId, version, nextBlock, at);
}
const n = (c: CoordStore, table: string): number => (c.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const moveMail = (c: CoordStore) =>
  c.db.prepare('SELECT m.id, m.subject, m.body, d.toId FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE m.subject = ?').all(FLOW_MOVE_SUBJECT) as
    { id: number; subject: string; body: string; toId: string }[];
const programmes = async (r: Rig) =>
  ((await r.app.inject({ method: 'GET', url: `/api/flows/${r.flowId}/programmes` })).json() as { programmes: FlowProgrammeRow[] }).programmes;
const outcomeDoor = (r: Rig, payload: object) =>
  r.outcome.inject({ method: 'POST', url: '/api/coord/programmes/prog-a/flow-outcome', payload: { ...AS, ...payload } as never });

describe('the preview answers each mapping kind and writes nothing', () => {
  // Red when the preview writes, or when the gate asks the step-up of a preview.
  it('maps: the reported step exists in the newer version', async () => {
    const r = rig();
    report(r, 'next-work', 10);
    const res = await preview(r, 2);
    expect(res.statusCode, res.body).toBe(200);
    const p = (res.json() as { ok: true; preview: FlowMovePreview }).preview;
    expect(p).toMatchObject({ from: 1, to: 2, current: { blockId: 'next-work', source: 'report' }, mapping: { kind: 'maps', blockId: 'next-work' } });
    expect(p.changedPrompts.map((c) => c.blockId)).toEqual(['report']);
    expect(p.removedBlocks).toEqual([]);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    expect(n(r.coord, 'mail')).toBe(0);
  });

  it('pick: the newer version lacks the reported step, and lists its steps', async () => {
    const r = rig();
    report(r, 'next-plan', 10);
    const res = await preview(r, 3);
    expect(res.statusCode, res.body).toBe(200);
    const p = (res.json() as { preview: FlowMovePreview }).preview;
    expect(p.mapping.kind).toBe('pick');
    expect(p.mapping.kind === 'pick' && p.mapping.options.map((o) => o.blockId)).toContain('next-work');
    expect(p.removedBlocks.map((b) => b.blockId)).toEqual(['next-plan']);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
  });

  it('run: no report is current, so the position is read from the runs', async () => {
    const r = rig();
    const res = await preview(r, 2);
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as { preview: FlowMovePreview }).preview.mapping).toMatchObject({ kind: 'run', position: { why: expect.stringContaining('working') } });
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
  });
});

describe('applying the move', () => {
  // Red when the write, the read's `moves` or the notice is missing.
  it('moves the pin: the programmes read shows the version and the move, the coordinator is told, and a report on a step of the new version is accepted', async () => {
    const r = rig();
    report(r, 'next-work', 10);
    stepUp(r);
    const res = await apply(r, 2);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { ok: true; id: number; version: number; mapping: { kind: string }; toBlock: string; picked: boolean; notice: { mailId: number } };
    expect(body).toMatchObject({ ok: true, version: 2, mapping: { kind: 'maps' }, toBlock: 'next-work', picked: false });
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 2 });
    const [row] = await programmes(r);
    expect(row).toMatchObject({ slug: 'prog-a', version: 2, moves: [{ from: 1, to: 2, fromBlock: 'next-work', toBlock: 'next-work', picked: false, at: 5_000 }] });
    // The notice: one flow-move mail to the bound coordinator, with no step's prompt in it.
    const mail = moveMail(r.coord);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ subject: FLOW_MOVE_SUBJECT, toId: 'lane-a', id: body.notice.mailId });
    for (const b of V2.blocks) if (b.prompt !== undefined) expect(mail[0].body).not.toContain(b.prompt);
    expect(mail[0].body).toContain('version 2');
    // A report on a step of version 2 is accepted (it reads the CURRENT pin's document).
    const ok = await outcomeDoor(r, { block: 'report', outcome: 'work', key: 'k-after' });
    expect(ok.statusCode, ok.body).toBe(200);
  });

  // Red when the outcome door still reads the first pin: a report on a step version 3 removed would be accepted.
  it('after a pick, a report on a block the new version removed is refused', async () => {
    const r = rig();
    report(r, 'next-plan', 10);
    stepUp(r);
    const res = await apply(r, 3, { current: 'next-plan', block: 'next-work' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, version: 3, toBlock: 'next-work', picked: true });
    expect((await programmes(r))[0].moves).toMatchObject([{ from: 1, to: 3, fromBlock: 'next-plan', toBlock: 'next-work', picked: true }]);
    const gone = await outcomeDoor(r, { block: 'next-plan', outcome: 'done' });
    expect(gone.statusCode).toBeGreaterThanOrEqual(400);
    expect(gone.json()).toMatchObject({ ok: false });
    expect((await outcomeDoor(r, { block: 'report', outcome: 'work', key: 'k-v3' })).statusCode).toBe(200);
  });

  // Red when a mapping the runs decided records the block the runs placed it at: the next move would read that non-protocol
  // block back as the coordinator's report ("report" source) while the run has gone on to its review.
  it('a run mapping records no block, so the next preview reads the runs again', async () => {
    const r = rig();
    stepUp(r);
    const first = await apply(r, 2);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ ok: true, mapping: { kind: 'run' }, toBlock: null, picked: false });
    expect((await programmes(r))[0].moves).toMatchObject([{ from: 1, to: 2, toBlock: null }]);
    r.coord.db.prepare("UPDATE runs SET state = 'awaiting-review' WHERE sessionId = 'lane-w'").run();
    const second = await preview(r, 3, 2);
    expect(second.statusCode, second.body).toBe(200);
    expect((second.json() as { preview: FlowMovePreview }).preview.current).toMatchObject({ blockId: 'review', source: 'run' });
  });

  // Red when a picked protocol step is led as the coordinator's report: a protocol block is the run machine's word.
  it.each(['review', 'end'])('a pick of the protocol step %s is recorded, and the next preview reads the runs', async (picked) => {
    const r = rig();
    report(r, 'next-plan', 10);
    stepUp(r);
    const res = await apply(r, 3, { current: 'next-plan', block: picked });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, toBlock: picked, picked: true });
    expect((await programmes(r))[0].moves).toMatchObject([{ from: 1, to: 3, fromBlock: 'next-plan', toBlock: picked, picked: true }]);
    r.coord.saveFlowDraft(r.flowId, V3, 5);
    expect(r.coord.publishFlow(r.flowId, V3, 5)).toEqual({ ok: true, version: 4 });
    const next = await preview(r, 4, 3);
    expect(next.statusCode, next.body).toBe(200);
    expect((next.json() as { preview: FlowMovePreview }).preview.current).toMatchObject({ source: 'run' });
  });

  it('with no bound coordinator the answer carries notice null and no mail is queued', async () => {
    const r = rig();
    r.coord.db.prepare("UPDATE programs SET coordinator = NULL, coordinatorUuid = NULL WHERE slug = 'prog-a'").run();
    report(r, 'next-work', 10);
    stepUp(r);
    const res = await apply(r, 2);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, notice: null });
    expect(moveMail(r.coord)).toEqual([]);
    expect(n(r.coord, 'flow_pin_moves')).toBe(1);
  });
});

describe('each refusal of the move arrives through the door with its word', () => {
  const refused = async (res: Awaited<ReturnType<typeof move>>, status: number, error: string, detail?: string | RegExp) => {
    expect(res.statusCode, res.body).toBe(status);
    expect(res.json()).toMatchObject({ ok: false, error, ...(typeof detail === 'string' ? { detail } : {}) });
    if (detail instanceof RegExp) expect((res.json() as { detail: string }).detail).toMatch(detail);
  };

  // Red when any decider answer is dropped on the way out: each is checked with its word and nothing is written.
  it('no pin, not newer, not published, pin moved, and the pick rules', async () => {
    const r = rig();
    report(r, 'next-plan', 10);
    stepUp(r);
    await refused(await preview(r, 1), 409, 'conflict', 'version 1 is not newer than version 1');
    await refused(await preview(r, 9), 404, 'not-found', 'version 9 is not published');
    await refused(await preview(r, 3, 2), 409, 'superseded', 'the programme now pins version 1');
    await refused(await apply(r, 3, { current: 'next-plan' }), 400, 'bad-request', /pick one of its steps/);
    await refused(await apply(r, 3, { current: 'next-plan', block: 'nowhere' }), 400, 'bad-request', /has no step nowhere/);
    await refused(await apply(r, 2, { current: 'next-plan', block: 'next-work' }), 400, 'bad-request', /only when version 2 lacks the current step/);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    expect(moveMail(r.coord)).toEqual([]);
  });

  it('a programme with no flow, an ended programme, an unknown flow and a programme of another flow', async () => {
    const r = rig();
    await refused(await move(r, { from: 1, to: 2 }, { id: r.flowId + 7 }), 404, 'not-found', `no flow ${r.flowId + 7}`);
    await refused(await move(r, { from: 1, to: 2 }, { slug: 'prog-z' }), 404, 'not-found', 'no programme prog-z');
    const other = r.coord.createFlow(V1, null, 1);
    r.coord.publishFlow(other, V1, 2);
    await refused(await move(r, { from: 1, to: 2 }, { id: other }), 404, 'not-found', `programme prog-a pins flow ${r.flowId}, not flow ${other}`);
    r.coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES ('prog-n', 'N', 1, 'active')").run();
    await refused(await move(r, { from: 1, to: 2 }, { slug: 'prog-n' }), 409, 'conflict', 'the programme follows no flow');
    r.coord.db.prepare("UPDATE programs SET state = 'done' WHERE slug = 'prog-a'").run();
    const ended = await preview(r, 2);
    expect(ended.statusCode, ended.body).toBe(409);
    expect(ended.json()).toMatchObject({ ok: false, error: 'programme-ended' });
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
  });

  it('a body that is not a move is a bad request', async () => {
    const r = rig();
    await refused(await move(r, { from: 'one', to: 2 }), 400, 'bad-request');
    await refused(await move(r, { from: 1, to: 2, apply: false }), 400, 'bad-request');
    await refused(await move(r, { from: 1, to: 2, apply: true }), 400, 'bad-request');
  });

  // Review Focus 1: a report lands between the preview and the confirm; the confirm names the step the operator saw.
  it('superseded when a report lands between the preview and the confirm', async () => {
    const r = rig();
    report(r, 'next-work', 10);
    const seen = await seenOf(r, 2);
    report(r, 'next-plan', 20);
    stepUp(r);
    await refused(await move(r, { from: 1, to: 2, apply: true, ...seen }), 409, 'superseded', /moved on since the preview: it is now at next-plan/);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    expect(moveMail(r.coord)).toEqual([]);
  });

  // Review 6058 F1: the programme is on a non-protocol step read from its runs; a coordinator report naming that same step
  // lands between the preview and the confirm. The step id is unchanged, the word that placed it is not.
  describe('a report that names the step the runs placed it at lands between the preview and the confirm', () => {
    // The rig's work run is working, so version 1's position is the step the dispatch block leads to, `next-work`: a
    // non-protocol block read from the runs. Version 4 lacks `next-work` (the dispatch edge leads to `next-plan`).
    const V4: FlowDoc = {
      ...structuredClone(V2),
      blocks: V2.blocks.filter((b) => b.id !== 'next-work').map((b) => (b.id === 'report' ? { ...b, outcomes: ['plan', 'pr', 'appr'] } : b)),
      edges: V2.edges.filter((e) => e.from !== 'next-work' && !(e.to === 'next-work' && e.from === 'report'))
        .map((e) => (e.to === 'next-work' ? { ...e, to: 'next-plan' } : e)),
    };
    it.each([
      ['(a) the newer version keeps the step: no move under a notice the operator never saw', 2],
      ['(b) the newer version lacks the step: superseded, not a pick the preview never offered', 4],
    ] as const)('%s', async (_name, to) => {
      const r = rig();
      r.coord.saveFlowDraft(r.flowId, V4, 5);
      expect(r.coord.publishFlow(r.flowId, V4, 5)).toEqual({ ok: true, version: 4 });
      const first = (await preview(r, to)).json() as { preview: FlowMovePreview };
      const seen = flowMoveSeenOf(first.preview);
      // `target` is written out, never computed: the step the newer version's dispatch edge leads to (review 6069 F1).
      expect(seen).toMatchObject({ current: 'next-work', source: 'run', mapping: 'run', target: to === 2 ? 'next-work' : 'next-plan' });
      // The coordinator's report naming that same step lands: same id, now the coordinator's word.
      report(r, 'next-work', 20);
      stepUp(r);
      const res = await move(r, { from: 1, to, apply: true, ...seen });
      await refused(res, 409, 'superseded', /moved on since the preview/);
      expect(n(r.coord, 'flow_pin_moves')).toBe(0);
      expect(moveMail(r.coord)).toEqual([]);
      // The fresh preview is what the refusal says it now is: (a) maps the step, (b) asks for a pick.
      const fresh = (await preview(r, to)).json() as { preview: FlowMovePreview };
      expect(fresh.preview.mapping.kind).toBe(to === 2 ? 'maps' : 'pick');
    });
  });

  // Review 6069 F1: only the newer version's runs position moves between the preview and the apply; the pinned version
  // places the programme nowhere either time, so `current` and `source` cannot tell the two previews apart, `target` can.
  it('superseded when only where the runs place the programme on the newer version moves', async () => {
    const r = rig();
    const V5: FlowDoc = {
      ...structuredClone(V2),
      blocks: [...V2.blocks,
        block('open', { kind: 'protocol', step: 'open-wave', outcomes: ['opened'] }),
        block('close', { kind: 'protocol', step: 'close-wave', outcomes: ['next-wave', 'last'] })],
      edges: [...V2.edges,
        { from: 'open', outcome: 'opened', to: 'dispatch' },
        { from: 'close', outcome: 'next-wave', to: 'open' },
        { from: 'close', outcome: 'last', to: 'end' }],
    };
    r.coord.saveFlowDraft(r.flowId, V5, 5);
    expect(r.coord.publishFlow(r.flowId, V5, 5)).toEqual({ ok: true, version: 4 });
    // A planned wave 2 opened ahead is never reached, so the move is made on the one run: `planned` (the opening step) then
    // `merging` (the closing step). Version 1 has neither protocol step, so it places the programme nowhere both times.
    r.coord.db.prepare("UPDATE runs SET state = 'planned' WHERE program = 'prog-a'").run();
    const first = (await preview(r, 4)).json() as { preview: FlowMovePreview };
    const seen = flowMoveSeenOf(first.preview);
    expect(seen).toMatchObject({ current: null, source: null, mapping: 'run', target: 'open' });
    r.coord.db.prepare("UPDATE runs SET state = 'merging' WHERE program = 'prog-a'").run();
    stepUp(r);
    await refused(await move(r, { from: 1, to: 4, apply: true, ...seen }), 409, 'superseded', /moved on since the preview/);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    expect(moveMail(r.coord)).toEqual([]);
    const fresh = (await preview(r, 4)).json() as { preview: FlowMovePreview };
    expect(fresh.preview.current).toBeNull();
    expect(fresh.preview.mapping).toEqual({ kind: 'run', position: expect.objectContaining({ blockId: 'close' }) });
  });

  // Review Focus 2: an open approval gate item refuses the move with its id.
  it('an open gate item refuses with its id, and the item still settles after', async () => {
    const r = rig();
    const gate = V1.blocks.find((b) => b.id === 'gate-b')!;
    const w = r.coord.recordFlowEntry({ program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: 'appr', nextBlock: 'gate-b',
      wouldSend: 'raise', byId: 'lane-a', at: 10, evidence: null, clientKey: 'k-gate' },
    { kind: 'raise', item: approvalItemOf({ doc: V1, block: gate, flowId: r.flowId, version: 1, slug: 'prog-a', runId: null }) });
    expect(w.kind).toBe('written');
    const itemId = (r.coord.db.prepare('SELECT gateItemId AS g FROM flow_outcomes WHERE clientKey = ?').get('k-gate') as { g: number }).g;
    stepUp(r);
    const want = moveHeldDetail({ itemId, blockId: 'gate-b', version: 1 });
    await refused(await preview(r, 2), 409, 'conflict', want);
    await refused(await apply(r, 2, { current: 'gate-b' }), 409, 'conflict', want);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    // The item is untouched by the refusal: it is still open, and answering it is the operator's own act.
    expect(r.coord.itemById(itemId)?.state).toBe('open');

    // The tick through the real operator door still passes the gate on the item's OWN version (1), moves no pin, and
    // frees the move: the same preview and apply that were refused now answer ok.
    const home = mkTmp('ccrc-flows-move-tick-');
    seedRow(home, 'lane-a');
    const server = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord: r.coord }, new Bus());
    apps.push(server);
    const ticked = await server.inject({ method: 'POST', url: `/api/items/${itemId}/tick`, payload: { answer: 'approved' } as never });
    expect(ticked.statusCode, ticked.body).toBe(200);
    expect(ticked.json()).toMatchObject({ ok: true, item: { id: itemId, state: 'done' } });
    expect(r.coord.db.prepare('SELECT version, blockId, outcome, byId FROM flow_outcomes WHERE clientKey = ?').get(gateTickKey(itemId)))
      .toEqual({ version: 1, blockId: 'gate-b', outcome: 'approved', byId: 'operator' });
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 1 });
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    const freed = await preview(r, 2);
    expect(freed.statusCode, freed.body).toBe(200);
    const seen = (freed.json() as { preview: FlowMovePreview }).preview;
    const moved = await apply(r, 2, { current: seen.current === null ? null : seen.current.blockId });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 2 });
  });
});

describe('the account gate', () => {
  // Red when the door loses its gate call: a dark door would preview and move.
  it('while sign-in is dark, the preview and the apply are both auth-off', async () => {
    const r = rig({ enabled: false });
    report(r, 'next-work', 10);
    for (const res of [await preview(r, 2), await apply(r, 2)]) {
      expect(res.statusCode, res.body).toBe(501);
      expect(res.json()).toMatchObject({ ok: false, error: 'auth-off' });
    }
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
  });

  it('with sign-in armed and no session, both are unauthenticated', async () => {
    const r = rig();
    report(r, 'next-work', 10);
    for (const res of [await move(r, { from: 1, to: 2 }, { cookie: null }), await move(r, { from: 1, to: 2, apply: true, current: 'next-work' }, { cookie: null })]) {
      expect(res.statusCode, res.body).toBe(401);
      expect(res.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
    }
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
  });

  // Red when the apply's step-up is dropped (a move would land without one) or the preview gains one.
  it('the preview takes no step-up; applying without one is refused and moves nothing; with one it moves', async () => {
    const r = rig();
    report(r, 'next-work', 10);
    expect((await preview(r, 2)).statusCode).toBe(200);
    const refused = await apply(r, 2);
    expect(refused.statusCode, refused.body).toBe(403);
    expect(refused.json()).toMatchObject({ ok: false, error: 'step-up-required' });
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    expect(moveMail(r.coord)).toEqual([]);
    stepUp(r);
    expect((await apply(r, 2)).statusCode).toBe(200);
    expect(n(r.coord, 'flow_pin_moves')).toBe(1);
  });

  // Red when the door accepts the box token: a session never moves a programme.
  it('a box token alone never moves a programme', async () => {
    const r = rig();
    report(r, 'next-work', 10);
    const res = await move(r, { from: 1, to: 2, apply: true, current: 'next-work' }, { cookie: null, headers: { 'x-ccrc-mail-token': 'box-token-a' } });
    expect(res.statusCode, res.body).toBe(401);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
  });

  it('without a coordination store the door answers unavailable', async () => {
    const app = Fastify({ logger: false });
    apps.push(app);
    const gate = createAccountGate({ enabled: true, origin: CONSOLE, sessionAuth: () => ({ allow: true, verdict: 'ok', reason: 'session', device: null }),
      fleetState: () => ({ ccdVerbs: [] }), stepUp: { requireRecentAssertion: () => () => false } });
    registerFlowsRoutes(app, { coord: undefined, gate });
    // Sign-in armed and a session present, the gate passes and the door reaches its `coord === undefined` branch.
    const res = await app.inject({ method: 'POST', url: '/api/flows/1/programmes/prog-a/move', payload: { from: 1, to: 2 }, headers: { cookie: COOKIE } });
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable' });
  });
});

// Kit wave 19, Task 4: a move to a version whose packages the kit store cannot serve is refused through `needsRefusalOf`, the rule
// Publish and the default ask too. Versions 4 and 5 are published after the rig's three: 4 carries a skill of `package-z`, 5 none.
describe('a move to a version with needs (Kit wave 19)', () => {
  const pkg = (name: string, source: string): KitPackage => ({
    name, version: '1.0.0', source, kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] },
  });
  const SOURCE_A: KitSource = { name: 'source-a', kind: 'github', location: 'org/source-a', trusted: true };
  /** A seeded store (a seed recorded at 1) holding each named package from the trusted `source-a`. */
  const storeOf = (...names: string[]): KitStoreSeedView => ({
    packages: new Map(names.map((p) => [`${p}@source-a`, pkg(`${p}@source-a`, 'source-a')])),
    sources: new Map([['source-a', SOURCE_A]]),
    seededAt: 1,
  });
  const V4: FlowDoc = {
    ...structuredClone(V2), title: 'needs z',
    blocks: [...V2.blocks, block('skill-1', { kind: 'skill', role: 'worker', skill: 'package-z:x' })],
    edges: [...V2.edges.filter((e) => !(e.from === 'next-work' && e.outcome === 'done')),
      { from: 'next-work', outcome: 'done', to: 'skill-1' }, { from: 'skill-1', outcome: 'done', to: 'end' }],
  };
  const V5: FlowDoc = { ...structuredClone(V2), title: 'met' };
  const needsRig = (store: KitStoreSeedView | null): { r: Rig; held: { store: KitStoreSeedView | null } } => {
    const held = { store };
    const r = rig({ needsOf: (doc) => flowNeedsOf(doc, () => held.store ?? { unreadable: 'the kit store could not be read' }) });
    r.coord.saveFlowDraft(r.flowId, V4, 5);
    expect(r.coord.publishFlow(r.flowId, V4, 5)).toEqual({ ok: true, version: 4 });
    r.coord.saveFlowDraft(r.flowId, V5, 6);
    expect(r.coord.publishFlow(r.flowId, V5, 6)).toEqual({ ok: true, version: 5 });
    return { r, held };
  };

  // Red when the move door loses its needs check: the preview shows, and the apply moves the pin onto a version the kit cannot serve.
  it('the preview and the apply refuse needs-packages, move nothing, and the needs check comes before the step-up', async () => {
    const { r } = needsRig(storeOf('package-a'));
    report(r, 'next-work', 10);
    const pre = await preview(r, 4);
    expect(pre.statusCode, pre.body).toBe(409);
    expect(pre.json()).toMatchObject({ ok: false, error: 'needs-packages', detail: 'needs 1 plugin', needs: [{ package: 'package-z', why: 'absent' }] });
    const refused = await apply(r, 4);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json()).toMatchObject({ ok: false, error: 'needs-packages' });
    stepUp(r);
    const stepped = await apply(r, 4);
    expect(stepped.json()).toMatchObject({ ok: false, error: 'needs-packages' });
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    expect(moveMail(r.coord)).toEqual([]);
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 1 });
  });

  it('with the store unreadable, a move to a version naming a package is store-unreadable and one naming none moves', async () => {
    const { r } = needsRig(null);
    report(r, 'next-work', 10);
    stepUp(r);
    const refused = await apply(r, 4);
    expect(refused.statusCode, refused.body).toBe(503);
    expect(refused.json()).toMatchObject({ ok: false, error: 'store-unreadable' });
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    const moved = await apply(r, 5);
    expect(moved.statusCode, moved.body).toBe(200);
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 5 });
  });

  // Review Focus 2: only the TARGET's needs refuse. A programme already pinned to a version with needs (the store has since lost
  // the package) still moves to a met version.
  it('a programme pinned to a version with needs moves to a met version', async () => {
    const { r, held } = needsRig(storeOf('package-z'));
    report(r, 'next-work', 10);
    stepUp(r);
    const first = await apply(r, 4);
    expect(first.statusCode, first.body).toBe(200);
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 4 });
    held.store = storeOf('package-a');
    const second = await apply(r, 5, {}, 4);
    expect(second.statusCode, second.body).toBe(200);
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 5 });
    expect(n(r.coord, 'flow_pin_moves')).toBe(2);
  });

  // Kit W24, kit-flow-budget-1. Red when the move door loses the budget arm of the needs rule: the preview shows, and the apply moves the
  // pin onto a version whose packages alone overflow the kit route (twelve 80-byte names: 1248 bytes; eight: 864).
  it('the preview and the apply refuse a target whose packages alone overflow the kit route, flow-too-large, and move nothing', async () => {
    const big = Array.from({ length: 12 }, (_, i) => `big-${String(i).padStart(2, '0')}`.padEnd(80, 'x'));
    const requiring = (title: string, names: string[]): FlowDoc => ({ ...structuredClone(V2), title, requires: names.map((p) => ({ package: p, source: 'source-a' })) });
    const { r } = needsRig(storeOf(...big));
    r.coord.saveFlowDraft(r.flowId, requiring('too large', big), 7);
    expect(r.coord.publishFlow(r.flowId, requiring('too large', big), 7)).toEqual({ ok: true, version: 6 });
    r.coord.saveFlowDraft(r.flowId, requiring('fits', big.slice(0, 8)), 8);
    expect(r.coord.publishFlow(r.flowId, requiring('fits', big.slice(0, 8)), 8)).toEqual({ ok: true, version: 7 });
    report(r, 'next-work', 10);
    const tooLarge = { ok: false, error: 'flow-too-large', detail: "this version's packages alone make a kit of 1248 bytes, over the launch limit of 1024" };
    const pre = await preview(r, 6);
    expect(pre.statusCode, pre.body).toBe(409);
    expect(pre.json()).toEqual(tooLarge);
    stepUp(r);
    const applied = await apply(r, 6);
    expect(applied.statusCode, applied.body).toBe(409);
    expect(applied.json()).toEqual(tooLarge);
    expect(n(r.coord, 'flow_pin_moves')).toBe(0);
    expect(r.coord.readProgrammeFlowPin('prog-a')).toEqual({ flowId: r.flowId, version: 1 });
    expect((await preview(r, 7)).statusCode).toBe(200);
  });

  it('with no needsOf port the move to a version with needs goes ahead, as before', async () => {
    const r = rig();
    r.coord.saveFlowDraft(r.flowId, V4, 5);
    expect(r.coord.publishFlow(r.flowId, V4, 5)).toEqual({ ok: true, version: 4 });
    report(r, 'next-work', 10);
    expect((await preview(r, 4)).statusCode).toBe(200);
  });
});

describe('the outcome door and the move meet (Review Focus 3)', () => {
  // Red when the outcome door does not re-check the pin after its PR read: the report would land on a document it did not read.
  it('a PR-state report whose PR read awaits while the operator moves the programme answers conflict', async () => {
    const r = rig({
      prOf: (c) => {
        const w = c.recordFlowMove({ program: 'prog-a', flowId: r0.flowId, fromVersion: 1, toVersion: 2, fromBlock: null, toBlock: null,
          picked: false, byId: 'operator', at: 7_000 }, null);
        expect(w.kind).toBe('written');
      },
    });
    const r0 = r;
    const res = await outcomeDoor(r, { block: 'gate-a', outcome: 'approved', key: 'k-pr' });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, error: 'conflict' });
    expect((res.json() as { detail: string }).detail).toContain('changed while its PR was read');
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
  });
});
