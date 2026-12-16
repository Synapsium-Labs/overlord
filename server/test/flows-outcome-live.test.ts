// Kit wave 15 PR B, task B3 (plan 2026-12-03-kit-flows-engine-live.md, Decisions 1 to 3): the outcome door enters the next
// step when the `flows-engine` row is Live. A real server over a fixture HOME and the outcome route's rig (neutral names:
// prog-a, lane-a the coordinator, lane-w the worker, lane-r and lane-q reviewers). Each case names the guard it holds.
import { describe, it, expect, afterEach, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerFlowOutcomeRoute } from '../src/flows/outcomeRoute.js';
import { findTemplate as findIn, templateCatalogueOf } from '../src/flows/templates.js';

const findTemplate = (id: string, version?: number) => findIn(templateCatalogueOf([]), id, version);
import { FLOW_SCHEMA, FLOW_STEP_SUBJECT, type FlowDoc } from '../../shared/flows.js';
import { FLOWS_ENGINE_LANE } from '../../shared/lane-arm.js';
import { buildServer } from '../src/server.js';
import type { Runner } from '../src/exec.js';
import { FleetWatcher } from '../src/watch.js';
import { quietWatcher } from './laneQuiet.js';
import type { PrState } from '../../shared/api.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { REVIEWER_KICKOFF_PREFIX, WORKER_KICKOFF_PREFIX } from '../src/coord/dispatch.js';
import * as flowsStore from '../src/flows/flowsStore.js';
import { decideOutcome } from '../src/flows/outcome.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const HEADERS = { 'x-ccrc-mail-token': ID_GATE_TOKEN };
const AS = { byId: 'lane-a', byUuid: 'u-lane-a' };
const URL_A = '/api/coord/programmes/prog-a/flow-outcome';

/** One coordinator step (`report`) whose outcomes lead to a step of each role, a step naming a value the door lacks, a
 *  protocol step and a gate. Every target answers `done` into the protocol `end`. */
const block = (id: string, over: Partial<FlowDoc['blocks'][number]>): FlowDoc['blocks'][number] =>
  ({ id, kind: 'instruction', title: id, role: 'coordinator', outcomes: ['done'], at: { x: 0, y: 0 }, ...over });
const DOC: FlowDoc = {
  schema: FLOW_SCHEMA, title: 'live chain', start: 'report',
  blocks: [
    block('report', { prompt: 'Report on {{programme.slug}}.', outcomes: ['coord', 'work', 'review', 'plan', 'step', 'gate'] }),
    block('next-coord', { prompt: 'Plan the next wave of {{programme.slug}}.' }),
    block('next-work', { role: 'worker', prompt: 'Build run {{run.id}} of {{programme.slug}}.' }),
    block('next-review', { kind: 'skill', role: 'reviewer', skill: 'lens-check', prompt: 'Read run {{run.id}}.' }),
    block('next-plan', { role: 'worker', prompt: 'Follow {{plan.path}}.' }),
    block('verify', { kind: 'protocol', step: 'verify', outcomes: ['verified'] }),
    // A PR-state gate: an approval gate as `next` is raised while Live since Kit wave 16 (its cases are Task 3's).
    block('gate-a', { kind: 'gate', role: 'coordinator', gate: { kind: 'pr-state', prState: 'merged' }, outcomes: ['approved'] }),
    block('end', { kind: 'protocol', step: 'end', outcomes: [] }),
  ],
  edges: [
    { from: 'report', outcome: 'coord', to: 'next-coord' },
    { from: 'report', outcome: 'work', to: 'next-work' },
    { from: 'report', outcome: 'review', to: 'next-review' },
    { from: 'report', outcome: 'plan', to: 'next-plan' },
    { from: 'report', outcome: 'step', to: 'verify' },
    { from: 'report', outcome: 'gate', to: 'gate-a' },
    ...['next-coord', 'next-work', 'next-review', 'next-plan'].map((from) => ({ from, outcome: 'done', to: 'end' })),
    // The PR-state gate leads to a coordinator step, so a Live pass sends one mail (the cases through the real server below).
    { from: 'gate-a', outcome: 'approved', to: 'next-coord' },
  ],
};

let app: FastifyInstance | null = null;
let store: CoordStore | null = null;
let watcher: FleetWatcher | null = null;
afterEach(async () => {
  await app?.close(); app = null;
  if (watcher !== null) await quietWatcher(watcher, { lanes: false });
  watcher = null;
  try { if (store?.db.isOpen) store.db.close(); } catch { /* closed already */ }
  store = null;
  removeTmpFixtures();
});

interface Rig { app: FastifyInstance; coord: CoordStore; dbPath: string; home: string; work: number; flowId: number }

/** `prStates` builds a real, never-ticked watcher whose `currentPrStates()` answers that map (the one member the wiring asks). */
async function serve(home: string, dbPath: string, run: Runner = recorder().run, prStates?: ReadonlyMap<string, PrState>): Promise<{ app: FastifyInstance; coord: CoordStore }> {
  const coord = new CoordStore(openCoordDb(dbPath));
  store = coord;
  const deps = { ...testDeps(home, run), mailToken: ID_GATE_TOKEN, coord };
  const bus = new Bus();
  if (prStates !== undefined) {
    watcher = new FleetWatcher(deps, bus, 10_000);
    vi.spyOn(watcher, 'currentPrStates').mockReturnValue(prStates as Map<string, PrState>);
  }
  app = await buildServer(deps, bus, watcher ?? undefined);
  return { app, coord };
}

/** prog-a pins DOC and is claimed by lane-a; its wave-1 work run is `working` in lane-w unless `work` says otherwise. */
async function rig(opts: { live?: boolean; work?: { state: string; sessionId: string | null }; run?: Runner; prStates?: ReadonlyMap<string, PrState> } = {}): Promise<Rig> {
  const home = mkTmp('ccrc-flow-live-');
  for (const id of ['lane-a', 'lane-w', 'lane-r', 'lane-q']) seedRow(home, id);
  const dbPath = path.join(home, '.ccrc', 'coord.db');
  const { app: a, coord } = await serve(home, dbPath, opts.run, opts.prStates);
  const flowId = coord.createFlow(DOC, null, 1);
  coord.publishFlow(flowId, DOC, 2);
  coord.setDefaultFlow(flowId);
  const opened = coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
  const work = (opened as { id: number }).id;
  const w = opts.work ?? { state: 'working', sessionId: 'lane-w' };
  coord.db.prepare('UPDATE runs SET state = ?, sessionId = ? WHERE id = ?').run(w.state, w.sessionId, work);
  coord.setDefaultFlow(null);
  if (opts.live === true) coord.setLaneArm(FLOWS_ENGINE_LANE, 'live', 3);
  return { app: a, coord, dbPath, home, work, flowId };
}

/** A review run of prog-a's work run, in `state`, in `sessionId`. */
function review(r: Rig, sessionId: string | null, state = 'working'): number {
  return Number(r.coord.db.prepare(`INSERT INTO runs (program, wave, waveOf, project, sessionId, state, claimedBy, openedAt, kind)
    VALUES ('prog-a', 1, 2, 'project-a', ?, ?, 'lane-a', 1, 'review')`).run(sessionId, state).lastInsertRowid);
}

const post = (a: FastifyInstance, payload: Record<string, unknown>) =>
  a.inject({ method: 'POST', url: URL_A, headers: HEADERS, payload: { ...AS, block: 'report', ...payload } as never });
const n = (c: CoordStore, table: string): number => (c.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const outcomes = (c: CoordStore) => c.db.prepare('SELECT id, blockId, outcome, nextBlock, entry, clientKey FROM flow_outcomes ORDER BY id').all();
const flowMail = (c: CoordStore) =>
  c.db.prepare('SELECT id, fromId, toId, runId, kind, subject, body FROM mail WHERE subject = ? ORDER BY id').all(FLOW_STEP_SUBJECT) as
    { id: number; fromId: string; toId: string; runId: number | null; kind: string; subject: string; body: string }[];
const deliveriesOf = (c: CoordStore, mailId: number) =>
  c.db.prepare('SELECT toId, state FROM mail_deliveries WHERE mailId = ?').all(mailId) as { toId: string; state: string }[];

describe('decideOutcome: the report key (Decision 3)', () => {
  const doc = { ok: true as const, doc: DOC };
  it('absent is null; a key in the grammar is kept; anything else is a bad request naming the grammar', () => {
    expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord' }, {})).toMatchObject({ ok: true, key: null });
    expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord', key: 'w1:report.coord_A-9' }, {}))
      .toMatchObject({ ok: true, key: 'w1:report.coord_A-9' });
    expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord', key: 'k'.repeat(80) }, {})).toMatchObject({ ok: true });
    for (const key of ['', 'k'.repeat(81), 'has space', 'slash/no', 'café', null, 7, ['k']]) {
      expect(decideOutcome(doc, true, { block: 'report', outcome: 'coord', key }, {}), String(key))
        .toEqual({ ok: false, refusal: 'bad-request', detail: 'key is 1 to 80 characters of A-Z a-z 0-9 . _ : -' });
    }
  });
});

describe('POST flow-outcome with the flows engine (Kit wave 15, B3)', () => {
  // Guard: the door reads the row's state. Red when the door treats every row as Live.
  it('Shadow: a report into an instruction step records `shadow` and sends nothing', async () => {
    const r = await rig();
    const res = await post(r.app, { outcome: 'work', key: 'k-shadow' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, next: 'next-work', entered: 'shadow' });
    // The verdict's vars are the door's (`programme.slug` only), so it names `run.id` as missing; the entry fills it.
    expect(res.json().wouldSend).toMatch(/^send worker next-work bytes=\d+ missing=run\.id$/);
    expect(outcomes(r.coord)).toEqual([expect.objectContaining({ nextBlock: 'next-work', entry: 'shadow', clientKey: 'k-shadow' })]);
    expect(n(r.coord, 'mail')).toBe(0);
    expect(n(r.coord, 'mail_deliveries')).toBe(0);
  });

  // Review 4899 F5: doubt never arms the lane AT THE DOOR. Each rig starts Live, then the row is taken away, set to a word
  // that is not a state, or made unreadable; a report into a worker step then records `shadow` and the mail table stays empty.
  it('an absent, an unknown-word or an unreadable flows-engine row reads Shadow at the door: no mail is sent', async () => {
    const cases: [string, (c: CoordStore) => void, (c: CoordStore) => void][] = [
      ['absent', (c) => { c.db.prepare('DELETE FROM lane_arm_settings WHERE lane = ?').run(FLOWS_ENGINE_LANE); }, () => {}],
      ['unknown word', (c) => { c.db.prepare("UPDATE lane_arm_settings SET choice = 'livee' WHERE lane = ?").run(FLOWS_ENGINE_LANE); }, () => {}],
      ['unreadable', (c) => { c.db.exec('ALTER TABLE lane_arm_settings RENAME TO lane_arm_settings_gone'); },
        (c) => { c.db.exec('ALTER TABLE lane_arm_settings_gone RENAME TO lane_arm_settings'); }],
    ];
    for (const [name, spoil, mend] of cases) {
      const r = await rig({ live: true });
      spoil(r.coord);
      const res = await post(r.app, { outcome: 'work', key: `k-${name.replace(' ', '-')}` });
      mend(r.coord);
      expect(res.statusCode, `${name}: ${res.body}`).toBe(200);
      expect(res.json(), name).toMatchObject({ ok: true, next: 'next-work', entered: 'shadow' });
      expect(n(r.coord, 'mail'), name).toBe(0);
      expect(n(r.coord, 'mail_deliveries'), name).toBe(0);
      await r.app.close(); app = null; r.coord.db.close();
    }
  });

  // Guard: a live entry sends exactly one mail, prefix first, to the worker of the current work run, and the row names it.
  it('Live: a keyed report into a worker step writes one row naming one flow-step mail, delivered to the run\'s session', async () => {
    const r = await rig({ live: true });
    const res = await post(r.app, { outcome: 'work', key: 'k-work' });
    expect(res.statusCode, res.body).toBe(200);
    const mails = flowMail(r.coord);
    expect(mails).toHaveLength(1);
    const m = mails[0]!;
    expect(m).toMatchObject({ fromId: 'coordinator', toId: 'lane-w', runId: r.work, kind: 'status', subject: 'flow-step' });
    expect(m.body.startsWith(WORKER_KICKOFF_PREFIX)).toBe(true);
    expect(m.body).toContain(`Build run ${r.work} of prog-a.`);
    expect(m.body).toContain(`(flow ${r.flowId} version 1, step next-work)`);
    expect(deliveriesOf(r.coord, m.id)).toEqual([{ toId: 'lane-w', state: 'queued' }]);
    expect(n(r.coord, 'mail')).toBe(1);
    const entered = `sent worker lane-w mail ${m.id}`;
    expect(res.json()).toMatchObject({ ok: true, next: 'next-work', entered });
    expect(res.json().repeat).toBeUndefined();
    expect(outcomes(r.coord)).toEqual([expect.objectContaining({ id: res.json().id, entry: entered, clientKey: 'k-work' })]);
  });

  // Guard: the coordinator role targets the reporter, with no kickoff prefix.
  it('Live: a coordinator step is mailed to the reporting session, with no prefix', async () => {
    const r = await rig({ live: true });
    const res = await post(r.app, { outcome: 'coord', key: 'k-coord' });
    expect(res.statusCode, res.body).toBe(200);
    const [m] = flowMail(r.coord);
    expect(m).toMatchObject({ toId: 'lane-a', runId: r.work });
    expect(m!.body.startsWith('Plan the next wave of prog-a.')).toBe(true);
    expect(res.json().entered).toBe(`sent coordinator lane-a mail ${m!.id}`);
  });

  // Guard: the reviewer role targets the ONE open review run; two are ambiguous; none (or only closed ones) hold.
  it('Live: a reviewer step goes to the one open review run, and holds on two or on none', async () => {
    const r = await rig({ live: true });
    review(r, 'lane-q', 'done');   // a closed review run is no target
    const none = await post(r.app, { outcome: 'review', key: 'k-rev-0' });
    expect(none.json()).toMatchObject({ ok: true, entered: 'held no-session reviewer' });
    const rid = review(r, 'lane-r');
    const one = await post(r.app, { outcome: 'review', key: 'k-rev-1' });
    expect(one.statusCode, one.body).toBe(200);
    const mails = flowMail(r.coord);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ toId: 'lane-r', runId: rid });
    expect(mails[0]!.body.startsWith(`${REVIEWER_KICKOFF_PREFIX}Run the lens-check skill.`)).toBe(true);
    expect(mails[0]!.body).toContain(`Read run ${rid}.`);
    expect(one.json().entered).toBe(`sent reviewer lane-r mail ${mails[0]!.id}`);
    review(r, 'lane-q');
    const two = await post(r.app, { outcome: 'review', key: 'k-rev-2' });
    expect(two.json()).toMatchObject({ ok: true, entered: 'held ambiguous reviewer' });
    expect(flowMail(r.coord)).toHaveLength(1);
  });

  // Guard: the key's row is looked up first, inside the transaction. Red when the key check is removed.
  it('Repeat: the same keyed report answers the first row with repeat: true and sends nothing again', async () => {
    const r = await rig({ live: true });
    const first = await post(r.app, { outcome: 'work', key: 'k-rep' });
    expect(first.statusCode, first.body).toBe(200);
    const again = await post(r.app, { outcome: 'work', key: 'k-rep' });
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json()).toEqual({ ok: true, id: first.json().id, next: first.json().next, wouldSend: first.json().wouldSend,
      entered: first.json().entered, repeat: true });
    expect(flowMail(r.coord)).toHaveLength(1);
    expect(n(r.coord, 'mail_deliveries')).toBe(1);
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
  });

  it('Repeat: the same key on another block or outcome is refused 409 and writes nothing', async () => {
    const r = await rig({ live: true });
    expect((await post(r.app, { outcome: 'work', key: 'k-same' })).statusCode).toBe(200);
    const other = await post(r.app, { outcome: 'coord', key: 'k-same' });
    expect(other.statusCode, other.body).toBe(409);
    expect(other.json()).toMatchObject({ ok: false, error: 'conflict', detail: 'the key names another report' });
    const otherBlock = await post(r.app, { block: 'next-work', outcome: 'done', key: 'k-same' });
    expect(otherBlock.statusCode, otherBlock.body).toBe(409);
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
    expect(flowMail(r.coord)).toHaveLength(1);
  });

  // Guard: the key's identity is durable (the row and its key in coord.db), so a restart has nothing to resend.
  it('Restart: the store closed and opened again on the same file still answers the repeat, with one mail and one row', async () => {
    const r = await rig({ live: true });
    const first = await post(r.app, { outcome: 'work', key: 'k-restart' });
    expect(first.statusCode, first.body).toBe(200);
    await r.app.close(); app = null;
    r.coord.db.close();
    const again = await serve(r.home, r.dbPath);
    const res = await post(again.app, { outcome: 'work', key: 'k-restart' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ id: first.json().id, entered: first.json().entered, repeat: true });
    expect(flowMail(again.coord)).toHaveLength(1);
    expect(n(again.coord, 'flow_outcomes')).toBe(1);
  });

  // Review 4899, lens 2: the two terms of the key lookup no other case reaches. Each is red when its term is deleted.
  it('Repeat: the same key with other evidence is a conflict, not a repeat (the evidence comparison)', async () => {
    const r = await rig();
    const row: flowsStore.FlowEntryRow = { program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'gate-a', outcome: 'approved',
      nextBlock: 'end', wouldSend: 'observe end', byId: 'lane-a', at: 5, evidence: 'seen by lane-a', clientKey: 'k-ev' };
    const rec: flowsStore.FlowEntryWriteInput = { kind: 'record', entered: 'observe end' };
    expect(flowsStore.recordFlowEntry(r.coord.db, r.coord, row, rec)).toMatchObject({ kind: 'written' });
    expect(flowsStore.recordFlowEntry(r.coord.db, r.coord, row, rec)).toMatchObject({ kind: 'repeat' });
    expect(flowsStore.recordFlowEntry(r.coord.db, r.coord, { ...row, evidence: 'seen by someone else' }, rec))
      .toEqual({ kind: 'conflict', detail: 'the key names another report' });
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
  });

  it('a key is the programme\'s own: prog-a\'s key never answers for prog-b (the lookup\'s programme scope)', async () => {
    const r = await rig();
    const row: flowsStore.FlowEntryRow = { program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: 'coord',
      nextBlock: 'next-coord', wouldSend: 'send coordinator next-coord bytes=1 missing=none', byId: 'lane-a', at: 5, evidence: null,
      clientKey: 'k-shared' };
    const rec: flowsStore.FlowEntryWriteInput = { kind: 'record', entered: 'shadow' };
    const a = flowsStore.recordFlowEntry(r.coord.db, r.coord, row, rec);
    expect(a).toMatchObject({ kind: 'written' });
    const b = flowsStore.recordFlowEntry(r.coord.db, r.coord, { ...row, program: 'prog-b' }, rec);
    expect(b).toMatchObject({ kind: 'written' });
    expect((b as { id: number }).id).not.toBe((a as { id: number }).id);
    expect(flowsStore.flowOutcomeByKey(r.coord.db, 'prog-b', 'k-shared')).toMatchObject({ program: 'prog-b' });
    expect(n(r.coord, 'flow_outcomes')).toBe(2);
  });

  // Guard: one transaction around the mail and the row. Red when `recordFlowEntry` loses its `tx`.
  it('Atomicity: a delivery insert that throws leaves neither the row nor the mail', async () => {
    const r = await rig({ live: true });
    const port = {
      insertMail: (m: Parameters<CoordStore['insertMail']>[0]) => r.coord.insertMail(m),
      queueDelivery: () => { throw new Error('the delivery insert failed'); },
      setDeliveryEnvelope: (id: number, env: string) => r.coord.setDeliveryEnvelope(id, env),
    } as unknown as flowsStore.FlowEntryMailPort;
    const row: flowsStore.FlowEntryRow = { program: 'prog-a', flowId: r.flowId, version: 1, blockId: 'report', outcome: 'work',
      nextBlock: 'next-work', wouldSend: 'send worker next-work bytes=1 missing=none', byId: 'lane-a', at: 5, evidence: null,
      clientKey: 'k-atomic' };
    const send: flowsStore.FlowEntryWriteInput = { kind: 'send', role: 'worker', toId: 'lane-w', runId: r.work,
      run: { program: 'prog-a', wave: 1, waveOf: 2 }, subject: FLOW_STEP_SUBJECT, body: 'b' };
    expect(() => flowsStore.recordFlowEntry(r.coord.db, port, row, send)).toThrow('the delivery insert failed');
    expect(n(r.coord, 'mail')).toBe(0);
    expect(n(r.coord, 'mail_deliveries')).toBe(0);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
    // The other order of failure: the mail is written, then the row's insert throws; the mail goes with it.
    r.coord.db.exec('ALTER TABLE flow_outcomes RENAME TO flow_outcomes_gone');
    expect(() => flowsStore.recordFlowEntry(r.coord.db, r.coord, { ...row, clientKey: null }, send)).toThrow();
    r.coord.db.exec('ALTER TABLE flow_outcomes_gone RENAME TO flow_outcomes');
    expect(n(r.coord, 'mail')).toBe(0);
    expect(n(r.coord, 'mail_deliveries')).toBe(0);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
  });

  // Guard: a live send requires the key (D-9304). Red when the door passes `hasKey: true` or ignores the refusal.
  it('Key required: Live, a would-send report with no key is refused 400 and writes nothing', async () => {
    const r = await rig({ live: true });
    const res = await post(r.app, { outcome: 'work' });
    expect(res.statusCode, res.body).toBe(400);
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-request', detail: expect.stringContaining('needs a key') });
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
    expect(n(r.coord, 'mail')).toBe(0);
  });

  it('Key required only for a send: a held, an observed or a shadow report with no key is accepted', async () => {
    const held = await rig({ live: true, work: { state: 'planned', sessionId: null } });
    expect((await post(held.app, { outcome: 'work' })).json()).toMatchObject({ ok: true, entered: 'held no-session worker' });
    expect((await post(held.app, { outcome: 'step' })).json()).toMatchObject({ ok: true, entered: 'observe verify' });
    await held.app.close(); app = null; held.coord.db.close();
    const shadow = await rig();
    expect((await post(shadow.app, { outcome: 'work' })).json()).toMatchObject({ ok: true, entered: 'shadow' });
    expect(n(shadow.coord, 'mail')).toBe(0);
  });

  // Guard: a worker step needs an ACTIVE work run with a session; a prompt naming a value the door lacks is never sent.
  it('Held: no active work run holds `no-session worker`; a prompt naming {{plan.path}} holds `missing plan.path`', async () => {
    const r = await rig({ live: true, work: { state: 'awaiting-review', sessionId: 'lane-w' } });
    const res = await post(r.app, { outcome: 'work', key: 'k-held' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, entered: 'held no-session worker' });
    r.coord.db.prepare("UPDATE runs SET state = 'working' WHERE id = ?").run(r.work);
    const plan = await post(r.app, { outcome: 'plan', key: 'k-plan' });
    expect(plan.json()).toMatchObject({ ok: true, next: 'next-plan', entered: 'held missing plan.path' });
    expect(outcomes(r.coord)).toEqual([
      expect.objectContaining({ entry: 'held no-session worker', clientKey: 'k-held' }),
      expect.objectContaining({ entry: 'held missing plan.path', clientKey: 'k-plan' }),
    ]);
    expect(n(r.coord, 'mail')).toBe(0);
  });

  // Guard: a protocol step or a gate stays an observation even while Live (Decision 2), and no run is touched.
  it('Protocol and gate next: `observe <step>` and `measure <kind>` while Live, no mail and no run change', async () => {
    const r = await rig({ live: true });
    const runs = r.coord.db.prepare('SELECT * FROM runs ORDER BY id').all();
    const step = await post(r.app, { outcome: 'step', key: 'k-step' });
    expect(step.json()).toMatchObject({ ok: true, next: 'verify', wouldSend: 'observe verify', entered: 'observe verify' });
    const gate = await post(r.app, { outcome: 'gate', key: 'k-gate' });
    expect(gate.json()).toMatchObject({ ok: true, next: 'gate-a', wouldSend: 'measure pr-state', entered: 'measure pr-state' });
    expect(outcomes(r.coord).map((o) => (o as { entry: string }).entry)).toEqual(['observe verify', 'measure pr-state']);
    expect(n(r.coord, 'mail')).toBe(0);
    expect(r.coord.db.prepare('SELECT * FROM runs ORDER BY id').all()).toEqual(runs);
  });

  // Guard: the floor's read counts the shadow rows whose verdict would send, and nothing else.
  it('countShadowSends counts the shadow rows that would send, not live, observed or held ones', async () => {
    const r = await rig();
    await post(r.app, { outcome: 'work', key: 's1' });
    await post(r.app, { outcome: 'coord', key: 's2' });
    await post(r.app, { outcome: 'step', key: 's3' });
    expect(r.coord.flowShadowSends()).toEqual({ ok: true, value: 2 });
    r.coord.setLaneArm(FLOWS_ENGINE_LANE, 'live', 4);
    await post(r.app, { outcome: 'work', key: 's4' });
    expect(r.coord.flowShadowSends()).toEqual({ ok: true, value: 2 });
    r.coord.db.exec('ALTER TABLE flow_outcomes RENAME TO flow_outcomes_gone');
    expect(r.coord.flowShadowSends()).toMatchObject({ ok: false });
  });
});

// Kit wave 16, Task 3 (Decision 2): a report into an approval gate raises the operator's item, once. A bare door over a real
// store, so the push outbox's bound write is a counting stub (`itemBound`); the gate is the ccrc template's `spec-approved`.
describe('POST flow-outcome into an approval gate (Kit wave 16, Decision 2)', () => {
  const tpl = findTemplate('ccrc')!.doc;
  const SRC = 'brainstorm';
  async function bare(live: boolean, withBound = true, slowPr = false, duringPr?: (c: CoordStore) => void): Promise<{ app: FastifyInstance; coord: CoordStore; bound: number[] }> {
    const home = mkTmp('ccrc-flow-raise-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const doc = structuredClone(tpl);
    // slowPr: the PR-state gate leads into the approval gate, and its PR read yields to the event loop before it answers.
    if (slowPr) doc.edges.find((e) => e.from === 'merged' && e.outcome === 'merged')!.to = 'spec-approved';
    const flowId = coord.createFlow(doc, { template: 'ccrc', version: 1 }, 1);
    coord.publishFlow(flowId, doc, 2);
    coord.setDefaultFlow(flowId);
    const opened = coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
    coord.setDefaultFlow(null);
    coord.db.prepare("UPDATE runs SET state = 'working', sessionId = 'lane-w' WHERE id = ?").run((opened as { id: number }).id);
    if (live) coord.setLaneArm(FLOWS_ENGINE_LANE, 'live', 3);
    const bound: number[] = [];
    const a = Fastify();
    registerFlowOutcomeRoute(a, { coord, requireMailToken: () => true, requireAttribution: async () => true, now: () => 5, prefixFor: () => 'P',
      prOf: async () => {
        if (slowPr) await new Promise((res) => setTimeout(res, 50));
        duringPr?.(coord);
        return { kind: 'measured' as const, phase: 'merged' as const, number: 7 };
      },
      // A silent bound row (the same shape the ask tests use): the write is real, only the push service is absent.
      ...(withBound ? { itemBound: () => (id: number) => {
        bound.push(id);
        return { prepared: { payload: { title: 'Item', body: 'b', sessionId: 'lane-a', tag: `item-${id}` }, pushId: String(id).padStart(32, '1'), service: true },
          due: { due: 'silent' as const, why: 'viewing' as const }, viewing: true } as never;
      } } : {}) });
    await a.ready();
    app = a; store = coord;
    return { app: a, coord, bound };
  }
  const say = (a: FastifyInstance, payload: Record<string, unknown>) =>
    a.inject({ method: 'POST', url: URL_A, headers: HEADERS, payload: { ...AS, block: SRC, outcome: 'done', ...payload } as never });
  const items = (c: CoordStore) => c.db.prepare('SELECT id, kind, operatorClass FROM operator_items').all() as { id: number; kind: string; operatorClass: string }[];

  it('Live with a key: raises one item, the row links it, and `entered` names it', async () => {
    const r = await bare(true);
    const res = await say(r.app, { key: 'k1' });
    expect(res.statusCode, res.body).toBe(200);
    const [item] = items(r.coord);
    expect(items(r.coord)).toHaveLength(1);
    expect(item).toMatchObject({ kind: 'decide', operatorClass: 'O8' });
    expect(res.json()).toMatchObject({ ok: true, next: 'spec-approved', entered: `raised approval item ${item!.id}` });
    expect(r.coord.db.prepare('SELECT gateItemId, entry FROM flow_outcomes').all()).toEqual([{ gateItemId: item!.id, entry: `raised approval item ${item!.id}` }]);
  });

  it('the same keyed report again answers repeat and raises nothing more; the push outbox is reached once', async () => {
    const r = await bare(true);
    const first = await say(r.app, { key: 'k1' });
    const again = await say(r.app, { key: 'k1' });
    expect(again.json()).toMatchObject({ ok: true, repeat: true, id: first.json().id, entered: first.json().entered });
    expect(items(r.coord)).toHaveLength(1);
    expect(r.bound).toEqual([items(r.coord)[0]!.id]);
  });

  it('without an outbox bound the item is raised and nothing is reached', async () => {
    const r = await bare(true, false);
    expect((await say(r.app, { key: 'k1' })).statusCode).toBe(200);
    expect(items(r.coord)).toHaveLength(1);
    expect(r.bound).toEqual([]);
  });

  it('a second report with another key into the same gate is held `open-item <id>`, and raises nothing', async () => {
    const r = await bare(true);
    await say(r.app, { key: 'k1' });
    const [item] = items(r.coord);
    const second = await say(r.app, { key: 'k2' });
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json()).toMatchObject({ ok: true, entered: `held open-item ${item!.id}` });
    expect(items(r.coord)).toHaveLength(1);
  });

  it('a keyed report held `open-item <id>`, sent again with the same key, answers repeat with the same held words and one row', async () => {
    const r = await bare(true);
    await say(r.app, { key: 'k1' });
    const [item] = items(r.coord);
    const held = await say(r.app, { key: 'k2' });
    expect(held.json()).toMatchObject({ ok: true, entered: `held open-item ${item!.id}` });
    const again = await say(r.app, { key: 'k2' });
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json()).toMatchObject({ ok: true, repeat: true, id: held.json().id, entered: `held open-item ${item!.id}` });
    expect(r.coord.db.prepare("SELECT COUNT(*) AS n FROM flow_outcomes WHERE clientKey = 'k2'").get()).toEqual({ n: 1 });
    expect(items(r.coord)).toHaveLength(1);
  });

  it('a Live report with no key is a 400 and writes nothing', async () => {
    const r = await bare(true);
    const res = await say(r.app, {});
    expect(res.statusCode, res.body).toBe(400);
    expect(items(r.coord)).toHaveLength(0);
  });

  it('Shadow raises nothing and records `shadow`', async () => {
    const r = await bare(false);
    const res = await say(r.app, { key: 'k1' });
    expect(res.json()).toMatchObject({ ok: true, entered: 'shadow' });
    expect(items(r.coord)).toHaveLength(0);
    expect(r.bound).toEqual([]);
    // Decision 4: the shadow floor counts sends only, and a raise verdict is no send.
    expect(r.coord.flowShadowSends()).toEqual({ ok: true, value: 0 });
  });

  // Final review I3: the PR read is the door's one await; ownership and the pin are re-checked after it, with the facts.
  it('ownership lost during the PR read: the door refuses not-your-programme and writes nothing', async () => {
    const r = await bare(true, true, true, (c) => { c.db.prepare("UPDATE programs SET coordinator = 'lane-z' WHERE slug = 'prog-a'").run(); });
    const res = await say(r.app, { block: 'merged', outcome: 'merged', key: 'k1' });
    expect(res.statusCode, res.body).toBe(403);
    expect(res.json()).toMatchObject({ error: 'not-your-programme' });
    expect(items(r.coord)).toHaveLength(0);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
  });

  it('the pin moved during the PR read: the door refuses 409 conflict and writes nothing', async () => {
    const r = await bare(true, true, true, (c) => { c.db.prepare('UPDATE programs SET flowVersion = flowVersion + 1 WHERE slug = ?').run('prog-a'); });
    const res = await say(r.app, { block: 'merged', outcome: 'merged', key: 'k1' });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ error: 'conflict', detail: expect.stringContaining('pin') });
    expect(items(r.coord)).toHaveLength(0);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
  });

  it('two reports with different keys interleaved across a slow PR read raise ONE item; the second is held open-item', async () => {
    const r = await bare(true, true, true);
    const [a, b] = await Promise.all([say(r.app, { block: 'merged', outcome: 'merged', key: 'ka' }), say(r.app, { block: 'merged', outcome: 'merged', key: 'kb' })]);
    expect([a.statusCode, b.statusCode], `${a.body} ${b.body}`).toEqual([200, 200]);
    expect(items(r.coord)).toHaveLength(1);
    const id = items(r.coord)[0]!.id;
    const entered = [a.json().entered, b.json().entered].sort();
    expect(entered).toEqual([`held open-item ${id}`, `raised approval item ${id}`].sort());
    expect(r.bound).toEqual([id]);
  });

  it('a throw in the item insert answers 503 and leaves no row and no item', async () => {
    const r = await bare(true);
    r.coord.db.exec("CREATE TRIGGER refuse_item BEFORE INSERT ON operator_items BEGIN SELECT RAISE(ABORT, 'refused'); END");
    const res = await say(r.app, { key: 'k1' });
    expect(res.statusCode, res.body).toBe(503);
    expect(items(r.coord)).toHaveLength(0);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
  });
});

// Kit wave 16, review 6019 F2 (plan Task 3 Step 1): the PR-state gate's read goes through the REAL wiring (`routes.ts`: the
// registry row through `readSessionRecord`, then `sessionPrOf`, then `prGateReadOf`), in a real `buildServer`, and the
// `recorder()` rig sees every argv the server would have run on the fleet box. The PR read is one existing reader, never
// measured a second time: the recorder holds no ccd or tmux argv, and a `gh` call never reaches it, because the test runner's
// guard (`helpers.ts#guardRunner`) throws first, so a stray `gh` would show only in the answer's status.
describe('POST flow-outcome into a PR-state gate through the real server (review 6019 F2, A11)', () => {
  /** The wiring's reading of lane-w: `prphase` and `prnumber` are the registry's persisted PR phase (`fleet.ts#persistedPr`). */
  const prRow = (r: Rig, phase: string, num: string) => seedRow(r.home, 'lane-w', { prphase: phase, prnumber: num });

  it('passes on the registry\'s merged phase and records `pr #40 merged`, with no ccd or tmux argv recorded', async () => {
    const rec = recorder();
    const r = await rig({ run: rec.run });
    prRow(r, 'merged', '40');
    const before = rec.calls.length;
    const res = await post(r.app, { block: 'gate-a', outcome: 'approved' });
    expect(res.statusCode, res.body).toBe(200);
    expect(r.coord.db.prepare('SELECT blockId, evidence FROM flow_outcomes').all()).toEqual([{ blockId: 'gate-a', evidence: 'pr #40 merged' }]);
    // Nothing was run on this report's behalf: the wiring read a registry file and the watcher's map only. The recorder holds
    // no ccd or tmux argv; a `gh` call would have been thrown by the runner's guard before it, and shown in the status above.
    expect(rec.calls.slice(before)).toEqual([]);
  });

  // Review 6027 M3: the wiring hands `watcher?.currentPrStates()` to `sessionPrOf`, so the watcher's sweep wins over the
  // registry's persisted phase. Here the registry says `open` and the watcher's map says `merged`: only the watcher's phase
  // passes the gate. Red when `coord/routes.ts` stops passing the watcher's map.
  it('the watcher\'s PR sweep wins over the registry\'s persisted phase: the gate passes on the watcher\'s merged phase', async () => {
    const prStates = new Map<string, PrState>([['lane-w', { phase: 'merged', number: 41, url: null, title: null, checks: 'pass',
      checkNames: null, ahead: 0, reason: null, checkedAt: 1, mergedAt: 1, retryAt: null }]]);
    const r = await rig({ prStates });
    prRow(r, 'open', '40');
    const res = await post(r.app, { block: 'gate-a', outcome: 'approved' });
    expect(res.statusCode, res.body).toBe(200);
    expect(r.coord.db.prepare('SELECT blockId, evidence FROM flow_outcomes').all()).toEqual([{ blockId: 'gate-a', evidence: 'pr #41 merged' }]);
  });

  // Review 6027 M7: a keyed report whose PR reading has not moved is a repeat: the first row answers, nothing is written twice.
  it('a keyed PR-state report sent twice with the same reading answers repeat: true and writes nothing', async () => {
    const r = await rig({ live: true });
    prRow(r, 'merged', '40');
    const first = await post(r.app, { block: 'gate-a', outcome: 'approved', key: 'k-same' });
    expect(first.statusCode, first.body).toBe(200);
    const again = await post(r.app, { block: 'gate-a', outcome: 'approved', key: 'k-same' });
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json()).toMatchObject({ ok: true, repeat: true, id: first.json().id, entered: first.json().entered });
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
    expect(flowMail(r.coord)).toHaveLength(1);
  });

  it('a PR that is not merged is refused 409 naming the run, and the recorder still holds no argv from the report', async () => {
    const rec = recorder();
    const r = await rig({ run: rec.run });
    prRow(r, 'open', '40');
    const before = rec.calls.length;
    const res = await post(r.app, { block: 'gate-a', outcome: 'approved' });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().detail).toBe(`the PR of run ${r.work} is open (#40); the gate wants merged`);
    expect(n(r.coord, 'flow_outcomes')).toBe(0);
    expect(rec.calls.slice(before)).toEqual([]);
  });

  // A11: the evidence is the server's reading, so a keyed retry after the reading moved is not answered `repeat: true`. It is
  // refused 409 (the phase no longer matches, or the key names a report with other evidence), and nothing is sent twice.
  it('a keyed retry after the PR changed phase is 409, not a repeat, and sends nothing a second time', async () => {
    const rec = recorder();
    const r = await rig({ live: true, run: rec.run });
    prRow(r, 'merged', '40');
    const first = await post(r.app, { block: 'gate-a', outcome: 'approved', key: 'k-pr' });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().entered).toMatch(/^sent coordinator lane-a mail \d+$/);
    expect(flowMail(r.coord)).toHaveLength(1);
    // The phase moved: the gate no longer matches.
    prRow(r, 'open', '40');
    const phase = await post(r.app, { block: 'gate-a', outcome: 'approved', key: 'k-pr' });
    expect(phase.statusCode, phase.body).toBe(409);
    expect(phase.json()).toMatchObject({ error: 'conflict' });
    expect(phase.json()).not.toHaveProperty('repeat');
    // The reading still passes but names another PR: the key's stored evidence differs.
    prRow(r, 'merged', '41');
    const other = await post(r.app, { block: 'gate-a', outcome: 'approved', key: 'k-pr' });
    expect(other.statusCode, other.body).toBe(409);
    expect(other.json()).toMatchObject({ error: 'conflict', detail: 'the key names another report' });
    expect(n(r.coord, 'flow_outcomes')).toBe(1);
    expect(flowMail(r.coord)).toHaveLength(1);
  });
});
