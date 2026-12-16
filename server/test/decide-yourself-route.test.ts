// "Decide this yourself" (programme console C2, spec 2026-12-15 §5.4 item 1): `POST /api/items/:id/decide-yourself`, the
// operator's door. Real server over a fixture HOME (`buildServer`, a real `CoordStore`, a counting bus), neutral names
// (prog-a, lane-a). The door takes the session gate only: no box token, so these requests carry none.
//
// One transaction: the item's withdraw by the operator, the system mail to the coordinator, and the ruling's call (`routine`,
// made by `operator`). Every refusal writes none of the three, and a throw in the last write rolls the first two back.
import { describe, it, expect, afterEach, vi } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { DECIDE_YOURSELF_BY, DECIDE_YOURSELF_CHOSEN, DECIDE_YOURSELF_NOTE, decideYourselfMail } from '../src/coord/decideYourself.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { LEDGER_ROUTE_REFUSALS, REFUSAL_STATUS } from '../../shared/refusal.js';
import { MAIL_BODY_MAX_BYTES, MAIL_SUBJECT_MAX_BYTES, shapeProgramSlug } from '../../shared/api.js';
import type { ItemView } from '../../shared/ledgers.js';

let app: FastifyInstance | null = null;
afterEach(async () => {
  vi.restoreAllMocks();
  await app?.close();
  app = null;
  removeTmpFixtures();
});

interface Rig { app: FastifyInstance; coord: CoordStore; waiting: () => number; runA: number }

/** prog-a is claimed by lane-a with one open run. */
async function rig(): Promise<Rig> {
  const home = mkTmp('ccrc-decide-yourself-');
  seedRow(home, 'lane-a');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const bus = new Bus();
  let waiting = 0;
  bus.on('waiting', () => { waiting += 1; });
  app = await buildServer({ ...testDeps(home, recorder().run), mailToken: ID_GATE_TOKEN, coord }, bus);
  const runA = (coord.openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a' }) as { id: number }).id;
  return { app, coord, waiting: () => waiting, runA };
}

const NOW0 = Date.UTC(2026, 11, 15, 9, 0, 0);
const raise = (r: Rig, over: Partial<Parameters<CoordStore['raiseItem']>[0]> = {}): number =>
  r.coord.raiseItem({
    program: 'prog-a', runId: r.runA, raisedBy: 'lane-a', kind: 'decide', title: 'Pick the table layout',
    why: 'The wave can go either way; the spec does not say.', how: [], options: ['rows', 'columns'], neededBy: 'soon',
    soonLabel: null, secretSlot: null, operatorClass: 'O3', recommended: 0, recommendedWhy: 'Rows read better on a phone.', ...over,
  }, NOW0);
const send = (r: Rig, id: number | string) => r.app.inject({ method: 'POST', url: `/api/items/${id}/decide-yourself` });
const mailRows = (r: Rig): { fromId: string; toId: string; runId: number | null; kind: string; subject: string; body: string }[] =>
  r.coord.db.prepare(
    "SELECT m.fromId, d.toId, m.runId, m.kind, m.subject, m.body FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE m.fromId = 'operator' ORDER BY m.id",
  ).all() as never;
const callRows = (r: Rig): { program: string; runId: number | null; madeBy: string; class: string; question: string | null; chosen: string; why: string }[] =>
  r.coord.db.prepare('SELECT program, runId, madeBy, class, question, chosen, why FROM coordinator_calls ORDER BY id').all() as never;
/** Nothing written: the item as raised, no mail, no call, no frame. */
const nothingWritten = (r: Rig, id: number): void => {
  expect(r.coord.itemById(id)?.state).toBe('open');
  expect(mailRows(r)).toEqual([]);
  expect(callRows(r)).toEqual([]);
  expect(r.waiting()).toBe(0);
};

describe('POST /api/items/:id/decide-yourself (programme console C2)', () => {
  it('withdraws the item with the note, mails its coordinator and records the ruling as a call, with no box token', async () => {
    const r = await rig();
    const id = raise(r);
    const res = await send(r, id);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { ok: true; item: ItemView; callId: number };
    expect(body.item).toMatchObject({ id, state: 'withdrawn' });
    expect(r.coord.itemById(id)?.state).toBe('withdrawn');
    // The item's history: one withdraw, by the operator, with the note.
    expect(r.coord.itemHistory(id).at(-1)).toMatchObject({ act: 'withdraw', actor: 'operator', note: DECIDE_YOURSELF_NOTE });
    const mail = mailRows(r);
    expect(mail).toHaveLength(1);
    const item = r.coord.itemById(id)!;
    expect(mail[0]).toMatchObject({ fromId: 'operator', toId: 'lane-a', runId: null, kind: 'answer', ...decideYourselfMail(item) });
    expect(mail[0]!.subject).toBe(`decide yourself: item ${id}: Pick the table layout`);
    expect(mail[0]!.body).toContain('this was yours to decide; record the call and continue');
    expect(mail[0]!.body).toContain('Pick the table layout');
    expect(mail[0]!.body).toContain('The wave can go either way; the spec does not say.');
    expect(callRows(r)).toEqual([{
      program: 'prog-a', runId: r.runA, madeBy: DECIDE_YOURSELF_BY, class: 'routine', question: 'Pick the table layout',
      chosen: DECIDE_YOURSELF_CHOSEN, why: 'The wave can go either way; the spec does not say.',
    }]);
    expect(r.coord.callById(body.callId)?.madeBy).toBe('operator');
    expect(r.waiting()).toBe(1);
  });

  it('takes an unclassed item and one of class none, O5 to O8 (the operator reads it before the tap)', async () => {
    const r = await rig();
    for (const operatorClass of ['none', 'O5', 'O6', 'O7', 'O8', null] as const) {
      // A stated none goes with the effect `pick-option` (delegated rulings §2.2).
      const id = raise(r, { operatorClass, title: `Item ${String(operatorClass)}`, ...(operatorClass === 'none' ? { effect: 'pick-option' } : {}) } as never);
      expect((await send(r, id)).statusCode, String(operatorClass)).toBe(200);
    }
  });

  it('refuses an O1, O2 or O4 item and a secret `yours-to-decide`, writing nothing', async () => {
    for (const over of [{ operatorClass: 'O1' }, { operatorClass: 'O2' }, { operatorClass: 'O4' }, { kind: 'secret', secretSlot: 'api-key', options: null, operatorClass: 'O4', recommended: null, recommendedWhy: null }] as const) {
      const r = await rig();
      const id = raise(r, over);
      const res = await send(r, id);
      expect(res.statusCode, JSON.stringify(over)).toBe(REFUSAL_STATUS[LEDGER_ROUTE_REFUSALS.yoursToDecide]);
      expect(res.json(), JSON.stringify(over)).toMatchObject({ error: 'yours-to-decide' });
      nothingWritten(r, id);
      await app?.close();
      app = null;
    }
  });

  it('refuses a ticked item and one already sent back `not-open`', async () => {
    const r = await rig();
    const id = raise(r);
    expect((await r.app.inject({ method: 'POST', url: `/api/items/${id}/tick`, payload: { answer: 'rows' } })).statusCode).toBe(200);
    expect((await send(r, id)).json()).toMatchObject({ error: 'not-open' });
    const again = raise(r, { title: 'Another' });
    expect((await send(r, again)).statusCode).toBe(200);
    expect((await send(r, again)).json()).toMatchObject({ error: 'not-open' });
  });

  it('refuses an item carrying an action `not-open`: its own controls answer it', async () => {
    const r = await rig();
    const id = r.coord.raiseItem({
      program: 'prog-a', runId: null, raisedBy: 'ccrc', kind: 'do', title: 'Temp cleanup stopped', why: 'The rule fell back.', how: [],
      options: null, neededBy: 'soon', soonLabel: null, secretSlot: null, action: { verb: 'temp-cleanup-stop' }, operatorClass: 'O5',
    } as never, NOW0);
    const res = await send(r, id);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'not-open' });
    nothingWritten(r, id);
  });

  it('refuses a programme with no coordinator `no-coordinator` and an ended one `programme-ended`, writing nothing', async () => {
    const r = await rig();
    const id = raise(r);
    r.coord.db.prepare("UPDATE programs SET coordinator = NULL WHERE slug = 'prog-a'").run();
    expect((await send(r, id)).json()).toMatchObject({ error: 'no-coordinator' });
    nothingWritten(r, id);
    r.coord.decideProgramme({ slug: 'prog-a', to: 'done', edge: 'ended', actor: { kind: 'operator', id: 'unmeasured' }, why: 'test end' }, Date.now());
    expect((await send(r, id)).json()).toMatchObject({ error: 'programme-ended' });
    nothingWritten(r, id);
  });

  it('a throw in the ruling\'s record rolls the withdraw and the mail back: one transaction', async () => {
    const r = await rig();
    const id = raise(r);
    vi.spyOn(r.coord, 'insertCall').mockImplementation(() => { throw new Error('disk full'); });
    const res = await send(r, id);
    expect(res.statusCode).toBeGreaterThanOrEqual(500);
    nothingWritten(r, id);
  });

  it('an unknown item is 404 `unknown-item`, and a malformed id 400', async () => {
    const r = await rig();
    expect((await send(r, 999)).json()).toMatchObject({ error: 'unknown-item' });
    expect((await send(r, 'abc')).statusCode).toBe(400);
  });
});

describe('the mail and the slug (programme console C2)', () => {
  it('the mail stays inside the subject and body caps, cutting the why, never refusing', () => {
    const long = { id: 7, program: 'prog-a', kind: 'decide' as const, title: 'T'.repeat(140), why: 'é'.repeat(2000) };
    const m = decideYourselfMail(long);
    expect(Buffer.byteLength(m.subject)).toBeLessThanOrEqual(MAIL_SUBJECT_MAX_BYTES);
    expect(Buffer.byteLength(m.body)).toBeLessThanOrEqual(MAIL_BODY_MAX_BYTES);
    expect(m.body).toContain('record the call and continue');
  });

  it('`all` is never a programme slug: it names the All programmes scope (spec §5.6)', () => {
    for (const slug of ['all', ' all ']) expect(shapeProgramSlug(slug).ok, slug).toBe(false);
    expect(shapeProgramSlug('all-a')).toEqual({ ok: true, slug: 'all-a' });
  });
});
