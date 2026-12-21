// Flows wave 3b (plan 2026-11-20-flows-w3b): a coordinator reports a flow outcome, recorded in shadow. A real server over a
// fixture HOME and the call record route's harness (neutral names: prog-a, prog-b, lane-a, lane-b, lane-w).
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { PROGRAM_SLUG_MAX_CHARS, SECRET_MASK } from '../../shared/api.js';
import { gatePrPasses, type FlowDoc, type PrGateRead } from '../../shared/flows.js';
import { registerFlowOutcomeRoute } from '../src/flows/outcomeRoute.js';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { EXEMPT } from '../src/auth/gate.js';
import { findTemplate as findIn, templateCatalogueOf } from '../src/flows/templates.js';
import { decideOutcome, refusedBeforePrRead, wouldSendOf } from '../src/flows/outcome.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const HEADERS = { 'x-ccrc-mail-token': ID_GATE_TOKEN };
const as = (who = 'lane-a') => ({ byId: who, byUuid: `u-${who}` });
const URL_A = '/api/coord/programmes/prog-a/flow-outcome';
const ccrc = () => structuredClone(findIn(templateCatalogueOf([]), 'ccrc')!.doc);

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

/** The ccrc template with its `merged` gate made `attested` (wave 4a), and that gate's first outcome. */
const attestedMerged = (d: FlowDoc): FlowDoc => {
  d.blocks.find((b) => b.id === 'merged')!.gate = { kind: 'attested' };
  return d;
};
const MERGED_OUT = ccrc().blocks.find((b) => b.id === 'merged')!.outcomes[0]!;

/** prog-a pins the ccrc template's copy (or `shape` of it) and is claimed by lane-a; prog-b pins nothing, claimed by lane-b.
 *  Each of `more` pins the same flow and is claimed by its own lane, `lane-s<i>` (a coordinator owns one live programme). */
async function rig(shape: (d: FlowDoc) => FlowDoc = (d) => d, more: string[] = []): Promise<{ app: FastifyInstance; coord: CoordStore }> {
  const home = mkTmp('ccrc-flow-outcome-');
  for (const id of ['lane-a', 'lane-b', 'lane-w', ...more.map((_, i) => `lane-s${i}`)]) seedRow(home, id);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, new Bus());
  const flowId = coord.createFlow(shape(ccrc()), { template: 'ccrc', version: 1 }, 1);
  coord.publishFlow(flowId, shape(ccrc()), 2);
  coord.setDefaultFlow(flowId);
  coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
  more.forEach((program, i) => coord.openRun({ program, title: program, project: 'project-a', wave: 1, waveOf: 2,
    claimedBy: `lane-s${i}`, claimedByUuid: `u-lane-s${i}` }));
  coord.setDefaultFlow(null);
  coord.openRun({ program: 'prog-b', title: 'B', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-b', claimedByUuid: 'u-lane-b' });
  return { app, coord };
}
const post = (a: FastifyInstance, url: string, payload: unknown, headers: Record<string, string> = HEADERS) =>
  a.inject({ method: 'POST', url, headers, payload: payload as never });
const count = (c: CoordStore): number => (c.db.prepare('SELECT COUNT(*) AS n FROM flow_outcomes').get() as { n: number }).n;

describe('decideOutcome (L1)', () => {
  const doc = { ok: true as const, doc: ccrc() };
  it('a skill block\'s outcome leads to its edge, and says what entering it would do', () => {
    expect(decideOutcome(doc, true, { block: 'brainstorm', outcome: 'done' }, {})).toMatchObject({ ok: true, next: 'spec-approved', wouldSend: 'raise approval spec-approved options=approved,changes' });
    expect(wouldSendOf(doc.doc, 'verify', {})).toBe('observe verify');
    expect(wouldSendOf(doc.doc, 'build', {})).toMatch(/^send worker build bytes=\d+ missing=plan\.path$/);
  });
  it('counts the rendered UTF-8 prompt, including skill text but not a kickoff prefix', () => {
    const flow = ccrc();
    const build = flow.blocks.find((block) => block.id === 'build')!;
    build.skill = 'sample';
    build.prompt = 'café 🧭';
    // "Run the sample skill.\n\n" is 23 bytes; the prompt adds 10.
    expect(wouldSendOf(flow, 'build', {})).toBe('send worker build bytes=33 missing=none');
  });
  it('an attested gate takes an outcome with its evidence, and refuses one without (wave 4a)', () => {
    const d = ccrc();
    const g = d.blocks.find((b) => b.id === 'merged')!;
    g.gate = { kind: 'attested' };
    const att = { ok: true as const, doc: d };
    const report = (evidence?: unknown) =>
      decideOutcome(att, true, { block: 'merged', outcome: g.outcomes[0], ...(evidence === undefined ? {} : { evidence }) }, {});
    const refused = { ok: false, refusal: 'bad-request', detail: 'an attested gate takes evidence: one to 2000 characters' };
    expect(report('suite: 412 passed, 0 failed')).toMatchObject({ ok: true, evidence: 'suite: 412 passed, 0 failed' });
    expect(report()).toEqual(refused);
    expect(report('')).toEqual(refused);
    expect(report(' \n\t ')).toEqual(refused);
    expect(report(412)).toEqual(refused);
    expect(report('x'.repeat(2001))).toEqual(refused);
    expect(report('x'.repeat(2000))).toMatchObject({ ok: true, evidence: 'x'.repeat(2000) });
    // Characters, not UTF-16 halves: 2000 characters outside the basic plane are 4000 code units and still within the cap.
    expect(report('🧭'.repeat(2000))).toMatchObject({ ok: true });
    expect(report('🧭'.repeat(2001))).toEqual(refused);
    // The refusal never echoes the evidence.
    expect(JSON.stringify(report('y'.repeat(2001)))).not.toContain('yyy');
    // An instruction or skill block records no evidence, whatever the body says.
    expect(decideOutcome(doc, true, { block: 'build', outcome: 'done', evidence: 'x' }, {})).toMatchObject({ ok: true, evidence: null });
    expect(decideOutcome(doc, true, { block: 'build', outcome: 'done' }, {})).toMatchObject({ ok: true, evidence: null });
  });
  it('an approval gate reported by the coordinator is refused: the operator answers it (Kit wave 16)', () => {
    const d = ccrc();
    const g = d.blocks.find((b) => b.gate?.kind === 'approval')!;
    const pr = { kind: 'measured' as const, phase: 'merged' as const, number: 40 };
    for (const evidence of [undefined, 'suite: green']) {
      const v = decideOutcome({ ok: true, doc: d }, true, { block: g.id, outcome: g.outcomes[0], ...(evidence === undefined ? {} : { evidence }) }, {}, pr);
      expect(v).toMatchObject({ ok: false, refusal: 'conflict' });
      expect((v as { detail: string }).detail).toContain('the operator answers it');
    }
  });
  it('a PR-state gate with no PR read is refused as before: the server measures it', () => {
    const d = ccrc();
    const g = d.blocks.find((b) => b.gate?.kind === 'pr-state')!;
    expect(decideOutcome({ ok: true, doc: d }, true, { block: g.id, outcome: g.outcomes[0], evidence: 'suite: green' }, {}))
      .toEqual({ ok: false, refusal: 'conflict', detail: `${g.id} is a gate: the server measures it` });
  });
  describe('a PR-state gate with the server\'s PR read (Decision 1)', () => {
    const d = ccrc();
    const g = d.blocks.find((b) => b.gate?.kind === 'pr-state')!;
    const report = (pr: Parameters<typeof decideOutcome>[4], vars = {}, runId?: number) =>
      decideOutcome({ ok: true, doc: d }, true, { block: g.id, outcome: g.outcomes[0] }, vars, pr, runId);
    it('merged passes on a measured merged, with the measurement as evidence', () => {
      expect(g.gate?.prState).toBe('merged');
      expect(report({ kind: 'measured', phase: 'merged', number: 40 })).toMatchObject({ ok: true, blockId: g.id, evidence: 'pr #40 merged' });
    });
    it('merged is refused for open, draft, unchecked, unknown with the run, the phase and the PR in the detail', () => {
      for (const phase of ['open', 'draft', 'unchecked', 'unknown', 'closed', 'none'] as const) {
        expect(report({ kind: 'measured', phase, number: 40 }, {}, 12), phase)
          .toEqual({ ok: false, refusal: 'conflict', detail: `the PR of run 12 is ${phase} (#40); the gate wants merged` });
      }
      expect(report({ kind: 'measured', phase: 'open', number: null }, {}, 12))
        .toEqual({ ok: false, refusal: 'conflict', detail: 'the PR of run 12 is open; the gate wants merged' });
    });
    it('no current work run with a session is a conflict naming the programme', () => {
      const v = report({ kind: 'no-run' }, { 'programme.slug': 'prog-a' });
      expect(v).toMatchObject({ ok: false, refusal: 'conflict' });
      expect((v as { detail: string }).detail).toContain('no current work run');
      expect((v as { detail: string }).detail).toContain('prog-a');
    });
    it('an unreadable registry is `unavailable`, never folded into a conflict', () => {
      expect(report({ kind: 'unreadable', detail: 'registry row unreadable' })).toEqual({ ok: false, refusal: 'unavailable', detail: 'registry row unreadable' });
    });
    it('an open gate passes on open and on draft, and refuses merged-or-other phases', () => {
      const o = ccrc();
      const og = o.blocks.find((b) => b.gate?.kind === 'pr-state')!;
      og.gate = { kind: 'pr-state', prState: 'open' };
      const at = (phase: 'open' | 'draft' | 'merged' | 'unchecked') =>
        decideOutcome({ ok: true, doc: o }, true, { block: og.id, outcome: og.outcomes[0] }, {}, { kind: 'measured', phase, number: 41 });
      expect(at('open')).toMatchObject({ ok: true, evidence: 'pr #41 open' });
      expect(at('draft')).toMatchObject({ ok: true, evidence: 'pr #41 draft' });
      expect(at('merged')).toMatchObject({ ok: false, refusal: 'conflict' });
      expect(at('unchecked')).toMatchObject({ ok: false, refusal: 'conflict' });
    });
    it('gatePrPasses is the match', () => {
      expect(gatePrPasses('merged', 'merged')).toBe(true);
      expect(gatePrPasses('merged', 'open')).toBe(false);
      expect(gatePrPasses('open', 'draft')).toBe(true);
      expect(gatePrPasses('open', 'closed')).toBe(false);
    });
    // Review 6019 A1: the read here would FAIL the gate (open, for a merged gate), so a verdict that matched the PR before it
    // checked the outcome would answer the PR's mismatch. The outcome's own refusal is what proves the order.
    it('an unknown outcome is refused as an unknown outcome, never as a PR mismatch', () => {
      const v = decideOutcome({ ok: true, doc: d }, true, { block: g.id, outcome: 'maybe' }, {}, { kind: 'measured', phase: 'open', number: 1 }, 12);
      expect(v).toEqual({ ok: false, refusal: 'conflict', detail: `${g.id} answers ${g.outcomes.join(' or ')}, not maybe` });
    });
    describe('refusedBeforePrRead: what the door asks before it reads the PR', () => {
      const early = (body: unknown, pinned = true) => refusedBeforePrRead({ ok: true, doc: d }, pinned, body);
      it('is null for a report that passes every check short of the match', () => {
        expect(early({ block: g.id, outcome: g.outcomes[0] })).toBeNull();
        expect(early({ block: g.id, outcome: g.outcomes[0], key: 'k-1' })).toBeNull();
      });
      it('is the verdict\'s own refusal for a bad outcome, a bad key, a body without them and an unpinned programme', () => {
        for (const body of [{ block: g.id, outcome: 'maybe' }, { block: g.id, outcome: g.outcomes[0], key: 'has space' }, { block: g.id }, { outcome: 'x' }] as const) {
          const refused = early(body);
          expect(refused, JSON.stringify(body)).not.toBeNull();
          expect(refused).toEqual(decideOutcome({ ok: true, doc: d }, true, body, {}, { kind: 'measured', phase: 'merged', number: 1 }));
        }
        expect(early({ block: g.id, outcome: g.outcomes[0] }, false)).toEqual({ ok: false, refusal: 'conflict', detail: 'the programme follows no flow' });
      });
      it('an outcome that leads nowhere is refused before the read', () => {
        const noEdge: FlowDoc = { ...d, edges: d.edges.filter((e) => e.from !== g.id) };
        expect(refusedBeforePrRead({ ok: true, doc: noEdge }, true, { block: g.id, outcome: g.outcomes[0] }))
          .toEqual({ ok: false, refusal: 'conflict', detail: `${g.id}'s ${g.outcomes[0]} leads nowhere in the pinned flow` });
      });
    });
  });
  it('refuses a protocol step, a gate, an unknown block or outcome, and a programme with no flow', () => {
    expect(decideOutcome(doc, true, { block: 'verify', outcome: 'verified' }, {})).toMatchObject({ ok: false, refusal: 'conflict' });
    expect(decideOutcome(doc, true, { block: 'spec-approved', outcome: 'approved' }, {})).toMatchObject({ ok: false, refusal: 'conflict' });
    expect(decideOutcome(doc, true, { block: 'nope', outcome: 'done' }, {})).toMatchObject({ ok: false, refusal: 'conflict' });
    expect(decideOutcome(doc, true, { block: 'build', outcome: 'maybe' }, {})).toMatchObject({ ok: false, refusal: 'conflict' });
    expect(decideOutcome(null, false, { block: 'build', outcome: 'done' }, {})).toEqual({ ok: false, refusal: 'conflict', detail: 'the programme follows no flow' });
    expect(decideOutcome(doc, true, { block: 'build' }, {})).toMatchObject({ ok: false, refusal: 'bad-request' });
  });
});

describe('POST /api/coord/programmes/:slug/flow-outcome', () => {
  it('is in the EXEMPT table as a box-token machine lane', () => {
    expect(EXEMPT.get('POST /api/coord/programmes/:slug/flow-outcome')).toMatch(/^box-token machine lane/);
  });

  it('refuses 401 with no token or a wrong one, and writes nothing', async () => {
    const r = await rig();
    expect((await r.app.inject({ method: 'POST', url: URL_A, payload: { nonsense: true } as never })).statusCode).toBe(401);
    expect((await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' }, { 'x-ccrc-mail-token': 'e'.repeat(64) })).statusCode).toBe(401);
    expect(count(r.coord)).toBe(0);
  });

  it('records the holder\'s outcome in shadow and answers where the flow goes next', async () => {
    const r = await rig();
    const res = await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, next: 'verify', wouldSend: 'observe verify' });
    const pin = r.coord.readProgrammeFlowPin('prog-a')!;
    expect(r.coord.lastFlowOutcome('prog-a', pin.flowId)).toEqual({ ok: true,
      value: expect.objectContaining({ blockId: 'build', outcome: 'done', nextBlock: 'verify', byId: 'lane-a', evidence: null }) });
  });

  it('refuses a current pane when the programme is bound to an older incarnation of the same coordinator', async () => {
    const r = await rig();
    r.coord.db.prepare('UPDATE programs SET coordinatorUuid = ? WHERE slug = ?').run('u-older', 'prog-a');
    const res = await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' });
    expect(res.statusCode, res.body).toBe(403);
    expect(res.json()).toMatchObject({ ok: false, error: 'not-your-programme' });
    expect(count(r.coord)).toBe(0);
  });

  // SHADOW ONLY (brief item 5, plan Global Constraints): no new mail, feed, events or rejections, and no run change.
  it('records an outcome without changing runs or adding mail, deliveries, feed, events or rejections', async () => {
    const r = await rig();
    const snapshot = () => ({
      appended: ['mail', 'mail_deliveries', 'feed_events', 'run_events', 'programme_events', 'mail_rejections']
        .map((table) => r.coord.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()),
      runs: r.coord.db.prepare('SELECT * FROM runs ORDER BY id').all(),
    });
    const before = snapshot();
    expect((await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' })).statusCode).toBe(200);
    expect(snapshot()).toEqual(before);
    expect(count(r.coord)).toBe(1);
  });

  // A store that cannot be read is 503 `unavailable`, never folded into the 409 "cannot be read" of the pinned version.
  it('answers 503 when the store cannot be read, and 409 when the pinned version is missing', async () => {
    const r = await rig();
    r.coord.db.exec('ALTER TABLE flow_versions RENAME TO flow_versions_gone');
    const down = await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' });
    expect(down.statusCode, down.body).toBe(503);
    expect(down.json()).toMatchObject({ ok: false, error: 'unavailable' });
    r.coord.db.exec('ALTER TABLE flow_versions_gone RENAME TO flow_versions');
    r.coord.db.prepare('DELETE FROM flow_versions').run();
    const gone = await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' });
    expect(gone.statusCode, gone.body).toBe(409);
    expect(gone.json()).toMatchObject({ ok: false, error: 'conflict', detail: 'the pinned version cannot be read' });
    expect(count(r.coord)).toBe(0);
  });

  it('answers 503 when reading the pin fails after ownership was checked', async () => {
    const r = await rig();
    r.coord.db.exec('ALTER TABLE programs DROP COLUMN flowVersion');
    const res = await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' });
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable' });
    expect(count(r.coord)).toBe(0);
  });

  it('answers 503 when the outcome cannot be inserted', async () => {
    const r = await rig();
    r.coord.db.exec('ALTER TABLE flow_outcomes RENAME TO flow_outcomes_gone');
    const res = await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' });
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable' });
    r.coord.db.exec('ALTER TABLE flow_outcomes_gone RENAME TO flow_outcomes');
    expect(count(r.coord)).toBe(0);
  });

  it('answers 409 when the pinned version exists but its document cannot be parsed', async () => {
    const r = await rig();
    r.coord.db.prepare('UPDATE flow_versions SET doc = ?').run('not JSON');
    const res = await post(r.app, URL_A, { ...as(), block: 'build', outcome: 'done' });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, error: 'conflict', detail: 'the pinned version cannot be read: the stored document is not JSON' });
    expect(count(r.coord)).toBe(0);
  });

  it('masks an assembled credential in a refusal and records nothing', async () => {
    const r = await rig();
    const secretShape = ['sk', 'or', 'v1', 'a1'.repeat(32)].join('-');
    const res = await post(r.app, URL_A, { ...as(), block: 'build', outcome: secretShape });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, error: 'conflict', detail: expect.stringContaining(SECRET_MASK) });
    expect(res.body.includes(secretShape)).toBe(false);
    expect(count(r.coord)).toBe(0);
  });

  // Wave 4a: an attested gate, reported with its evidence. The ccrc template's `merged` gate is made attested for the rig.
  it('records an attested gate\'s outcome with its evidence and who attested it, and never echoes the evidence', async () => {
    const r = await rig(attestedMerged);
    const res = await post(r.app, URL_A, { ...as(), block: 'merged', outcome: MERGED_OUT, evidence: 'suite: 412 passed, 0 failed' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).not.toContain('412 passed');
    const pin = r.coord.readProgrammeFlowPin('prog-a')!;
    expect(r.coord.lastFlowOutcome('prog-a', pin.flowId)).toEqual({ ok: true,
      value: expect.objectContaining({ blockId: 'merged', outcome: MERGED_OUT, byId: 'lane-a', evidence: 'suite: 412 passed, 0 failed' }) });
  });

  it('refuses an attested gate\'s outcome without evidence or over the cap, 400, records nothing and masks a credential', async () => {
    const r = await rig(attestedMerged);
    for (const evidence of [undefined, '', '   ', 'x'.repeat(2001)]) {
      const res = await post(r.app, URL_A, { ...as(), block: 'merged', outcome: MERGED_OUT, ...(evidence === undefined ? {} : { evidence }) });
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({ ok: false, error: 'bad-request', detail: 'an attested gate takes evidence: one to 2000 characters' });
    }
    const secretShape = ['sk', 'or', 'v1', 'a1'.repeat(32)].join('-');
    const over = await post(r.app, URL_A, { ...as(), block: 'merged', outcome: MERGED_OUT, evidence: `${secretShape} ${'x'.repeat(2000)}` });
    expect(over.statusCode).toBe(400);
    expect(over.body.includes(secretShape)).toBe(false);
    expect(count(r.coord)).toBe(0);
  });

  it('takes the programme slug grammar: an underscore, an upper-case letter, 41 up to the cap; refuses past it, a slash and spaces', async () => {
    expect(PROGRAM_SLUG_MAX_CHARS).toBeGreaterThan(41);
    const ok = ['prog_a', 'Prog-A', 'p'.repeat(41), 'q'.repeat(PROGRAM_SLUG_MAX_CHARS)];
    const r = await rig(undefined, ok);
    for (const [i, slug] of ok.entries()) {
      const res = await post(r.app, `/api/coord/programmes/${slug}/flow-outcome`, { ...as(`lane-s${i}`), block: 'build', outcome: 'done' });
      expect([slug, res.statusCode]).toEqual([slug, 200]);
      const pin = r.coord.readProgrammeFlowPin(slug)!;
      expect(r.coord.lastFlowOutcome(slug, pin.flowId)).toEqual({ ok: true,
        value: expect.objectContaining({ program: slug, blockId: 'build', byId: `lane-s${i}` }) });
    }
    for (const raw of ['r'.repeat(PROGRAM_SLUG_MAX_CHARS + 1), 'prog%2Fa', '%20prog-a', 'prog-a%20', 'prog.a']) {
      const res = await post(r.app, `/api/coord/programmes/${raw}/flow-outcome`, { ...as(), block: 'build', outcome: 'done' });
      expect([raw, res.statusCode]).toEqual([raw, 400]);
    }
    expect(count(r.coord)).toBe(ok.length);
  });

  it('refuses a worker, another programme\'s coordinator, a programme with no flow, and a protocol step', async () => {
    const r = await rig();
    expect((await post(r.app, URL_A, { ...as('lane-w'), block: 'build', outcome: 'done' })).statusCode).toBe(403);
    expect((await post(r.app, URL_A, { ...as('lane-b'), block: 'build', outcome: 'done' })).statusCode).toBe(403);
    expect((await post(r.app, '/api/coord/programmes/prog-b/flow-outcome', { ...as('lane-b'), block: 'build', outcome: 'done' })).statusCode).toBe(409);
    expect((await post(r.app, URL_A, { ...as(), block: 'verify', outcome: 'verified' })).statusCode).toBe(409);
    expect((await post(r.app, URL_A, { block: 'build', outcome: 'done' })).statusCode).toBe(400);
    expect(count(r.coord)).toBe(0);
  });
});

// Kit wave 16, Task 3 (plan 2026-12-14-kit-flows-w4b-gates.md, Decision 1): the door measures a PR-state gate. A bare Fastify over
// the door and a real CoordStore, with `prOf` a counting stub: the stub's call count says what the door asked of the PR port, and
// when. That the real wiring runs no ccd, tmux or gh is pinned apart, through the real `buildServer` and its `recorder()` rig, in
// flows-outcome-live.test.ts (review 6019 F2).
describe('POST flow-outcome: a PR-state gate is measured by the server (Kit wave 16, Decision 1)', () => {
  const gateBlock = ccrc().blocks.find((b) => b.gate?.kind === 'pr-state')!;
  const OUT = gateBlock.outcomes[0]!;
  interface Bare { app: FastifyInstance; coord: CoordStore; calls: string[]; runId: number }
  /** `session`/`state`: the current work run's session and state (`'none'`: no work run at all). `older`: an earlier work run of
   *  the same wave, terminal, whose session is `older`: the stub answers every session it is asked about, so a door that read
   *  the wrong run's session would pass the gate (review 6019 A9, Review Focus 3). */
  async function bare(opts: { session: string | null | 'none'; state?: string; older?: string; pr: PrGateRead | 'throw'; gate?: 'merged' | 'open' }): Promise<Bare> {
    const home = mkTmp('ccrc-flow-pr-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const doc = ccrc();
    if (opts.gate !== undefined) doc.blocks.find((b) => b.id === gateBlock.id)!.gate = { kind: 'pr-state', prState: opts.gate };
    const flowId = coord.createFlow(doc, { template: 'ccrc', version: 1 }, 1);
    coord.publishFlow(flowId, doc, 2);
    coord.setDefaultFlow(flowId);
    const open = () => coord.openRun({ program: 'prog-a', title: 'A', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'lane-a', claimedByUuid: 'u-lane-a' });
    let opened = open();
    if (opts.older !== undefined) {
      coord.db.prepare("UPDATE runs SET state = 'done', sessionId = ? WHERE id = ?").run(opts.older, (opened as { id: number }).id);
      opened = open();
    }
    coord.setDefaultFlow(null);
    const runId = (opened as { id: number }).id;
    if (opts.session !== 'none') {
      coord.db.prepare('UPDATE runs SET state = ?, sessionId = ? WHERE id = ?').run(opts.state ?? 'working', opts.session, runId);
    } else coord.db.prepare('DELETE FROM runs').run();
    const calls: string[] = [];
    const a = Fastify();
    registerFlowOutcomeRoute(a, { coord, requireMailToken: () => true, requireAttribution: async () => true, now: () => 5, prefixFor: () => 'P',
      prOf: async (id) => { calls.push(id); if (opts.pr === 'throw') throw new Error('boom'); return opts.pr; } });
    await a.ready();
    app = a;
    return { app: a, coord, calls, runId };
  }
  const report = (b: Bare, payload: Record<string, unknown> = {}) =>
    b.app.inject({ method: 'POST', url: URL_A, payload: { ...as(), block: gateBlock.id, outcome: OUT, ...payload } as never });
  const rows = (b: Bare) => b.coord.db.prepare('SELECT blockId, evidence, entry FROM flow_outcomes').all();

  it('a merged PR passes: one prOf call for the work run\'s session, and the row records `pr #40 merged`', async () => {
    const b = await bare({ session: 'lane-w', pr: { kind: 'measured', phase: 'merged', number: 40 } });
    const res = await report(b);
    expect(res.statusCode, res.body).toBe(200);
    expect(b.calls).toEqual(['lane-w']);
    expect(rows(b)).toEqual([expect.objectContaining({ blockId: gateBlock.id, evidence: 'pr #40 merged' })]);
  });

  it('an open PR for a merged gate is a 409 naming the run, the measured phase and the PR (the plan\'s words), and writes nothing', async () => {
    const b = await bare({ session: 'lane-w', pr: { kind: 'measured', phase: 'open', number: 40 } });
    const res = await report(b);
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, error: 'conflict', detail: `the PR of run ${b.runId} is open (#40); the gate wants merged` });
    expect(b.calls).toHaveLength(1);
    expect(rows(b)).toEqual([]);
  });

  it('a PR with no number is named without one: `the PR of run <id> is open; the gate wants merged`', async () => {
    const b = await bare({ session: 'lane-w', pr: { kind: 'measured', phase: 'open', number: null } });
    const res = await report(b);
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().detail).toBe(`the PR of run ${b.runId} is open; the gate wants merged`);
  });

  // Review 6019 A1: a report the verdict refuses anyway reads no PR.
  it('an unknown outcome and a bad key into a PR-state gate are refused before the PR is read (prOf is never called)', async () => {
    const b = await bare({ session: 'lane-w', pr: { kind: 'measured', phase: 'merged', number: 40 } });
    const outcome = await report(b, { outcome: 'maybe' });
    expect(outcome.statusCode, outcome.body).toBe(409);
    expect(outcome.json().detail).toBe(`${gateBlock.id} answers ${gateBlock.outcomes.join(' or ')}, not maybe`);
    const key = await report(b, { key: 'has space' });
    expect(key.statusCode, key.body).toBe(400);
    expect(key.json().detail).toBe('key is 1 to 80 characters of A-Z a-z 0-9 . _ : -');
    expect(b.calls).toEqual([]);
    expect(rows(b)).toEqual([]);
  });

  it('an open gate passes on a measured draft', async () => {
    const b = await bare({ session: 'lane-w', gate: 'open', pr: { kind: 'measured', phase: 'draft', number: 41 } });
    const res = await report(b);
    expect(res.statusCode, res.body).toBe(200);
    expect(rows(b)).toEqual([expect.objectContaining({ evidence: 'pr #41 draft' })]);
  });

  it('a planned run with no session, a working run with no session yet, and no run at all are 409 `no current work run` and prOf is never called', async () => {
    for (const [session, state] of [[null, 'planned'], [null, 'working'], ['none', 'planned']] as const) {
      const b = await bare({ session, state, pr: { kind: 'measured', phase: 'merged', number: 1 } });
      const res = await report(b);
      expect([session, state, res.statusCode]).toEqual([session, state, 409]);
      expect(res.json().detail).toContain('no current work run');
      expect(b.calls).toEqual([]);
      expect(rows(b)).toEqual([]);
      await app?.close(); app = null;
    }
  });

  // Review Focus 3, review 6019 A9: "never `merged` read off another run". An earlier run of the same wave is done, its PR merged,
  // and the current run is planned with no session: the gate must not pass off the earlier run's session.
  it('an older run whose PR merged beside a current planned run with no session does not pass the gate (409, prOf never called)', async () => {
    const b = await bare({ session: null, state: 'planned', older: 'lane-old', pr: { kind: 'measured', phase: 'merged', number: 40 } });
    const res = await report(b);
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().detail).toContain('no current work run');
    expect(b.calls).toEqual([]);
    expect(rows(b)).toEqual([]);
  });

  it('an unreadable registry is 503 and writes nothing', async () => {
    const b = await bare({ session: 'lane-w', pr: { kind: 'unreadable', detail: 'the registry row of lane-w could not be read (absent)' } });
    const res = await report(b);
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable' });
    expect(rows(b)).toEqual([]);
  });

  it('a prOf that throws is a 503 unavailable carrying its message, never a 500, and writes nothing', async () => {
    const b = await bare({ session: 'lane-w', pr: 'throw' });
    const res = await report(b);
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable', detail: 'boom' });
    expect(rows(b)).toEqual([]);
  });

  it('a report that is not into a PR-state gate never calls prOf', async () => {
    const b = await bare({ session: 'lane-w', pr: { kind: 'measured', phase: 'merged', number: 40 } });
    const res = await report(b, { block: 'build', outcome: 'done' });
    expect(res.statusCode, res.body).toBe(200);
    expect(b.calls).toEqual([]);
  });
});
