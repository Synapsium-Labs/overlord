// Programme console C4 (design 2026-12-15 §5.3, §6 call 10; plan 2026-12-16-programme-console-c4.md): the paged form of
// `GET /api/programmes/:slug/history`. One fixture programme over a real coord.db holds one of every event kind at fixed
// instants; the suite reads it through the store and through the door (`programmeDoors().history`). Fixture HOME only.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { programmeDoors } from '../src/coord/programmeLifecycleRoutes.js';
import { parseCursor, parseHistoryQuery, type HistoryPageQuery } from '../src/coord/programmeHistoryPolicy.js';
import { PROGRAMME_HISTORY_KINDS, PROGRAMME_HISTORY_PAGE_MAX, type ProgrammeHistoryEvent } from '../../shared/programmeLifecycle.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

const T = 1_800_000_000_000;

/** prog-a with one run, and every kind at a fixed instant; prog-b holds one of each too, which prog-a never shows. At `T + 5`
 *  four sources meet, so the tie order is measured. */
function fixture(): { coord: CoordStore; runA: number } {
  const home = mkTmp('ccrc-history-page-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const open = (program: string, by: string) => (coord.openRun({ program, title: program, project: 'project-a', wave: 1, waveOf: null,
    claimedBy: by, claimedByUuid: `u-${by}` }) as { id: number }).id;
  const runA = open('prog-a', 'lane-a');
  const runB = open('prog-b', 'lane-b');
  const db = coord.db;
  db.exec('DELETE FROM programme_events; DELETE FROM run_events;');
  const ev = db.prepare("INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why) VALUES (?, ?, ?, 'active', 'active', 'operator', 'device:a', 'because')");
  const run = db.prepare("INSERT INTO run_events (runId, at, fromState, toState, causedBy) VALUES (?, ?, 'planned', ?, 'coordinator')");
  const epic = db.prepare("INSERT INTO plan_epics (program, project, waves, key, ordinal, title, summary, state) VALUES (?, 'project-a', '1', ?, 1, 'Epic', 's', 'open')");
  const cp = db.prepare("INSERT INTO plan_checkpoints (epicId, key, ordinal, title, kind, proves, state, metAt) VALUES (?, ?, 1, ?, 'demo', 'p', ?, ?)");
  const item = db.prepare("INSERT INTO operator_items (program, raisedBy, kind, title, why, how, neededBy, state, raisedAt, closedAt, operatorClass) " +
    "VALUES (?, 'lane-a', 'decide', ?, 'w', '[]', 'later', ?, ?, ?, ?)");
  const call = db.prepare("INSERT INTO coordinator_calls (program, runId, madeBy, class, chosen, why, reversible, at) VALUES (?, ?, 'lane-a', ?, ?, 'w', 1, ?)");
  ev.run('prog-a', T + 1, 'started');
  run.run(runA, T + 2, 'dispatched');
  const e1 = Number(epic.run('prog-a', 'E1').lastInsertRowid);
  cp.run(e1, 'C1', 'First checkpoint', 'met', T + 3);
  cp.run(e1, 'C2', 'Not met yet', 'open', null);
  item.run('prog-a', 'Pick a name', 'done', T + 4, T + 6, 'O2');
  item.run('prog-a', 'Still open', 'open', T + 5, null, null);
  // A second raise at the same instant: one source's tie, ordered by id.
  item.run('prog-a', 'Also open', 'open', T + 5, null, null);
  call.run('prog-a', runA, 'big', 'option two', T + 5);
  ev.run('prog-a', T + 5, 'paused');
  run.run(runA, T + 5, 'working');
  // prog-b's, never in prog-a's pages.
  ev.run('prog-b', T + 3, 'started');
  run.run(runB, T + 3, 'dispatched');
  const e2 = Number(epic.run('prog-b', 'E1').lastInsertRowid);
  cp.run(e2, 'C1', 'Other', 'met', T + 3);
  item.run('prog-b', 'Other item', 'done', T + 3, T + 3, null);
  call.run('prog-b', runB, 'routine', 'other', T + 3);
  return { coord, runA };
}

const ALL: HistoryPageQuery = { limit: 50, before: null, kinds: new Set(PROGRAMME_HISTORY_KINDS) };
const label = (e: ProgrammeHistoryEvent): string => {
  switch (e.kind) {
    case 'lifecycle': return `lifecycle:${e.line.edge}`;
    case 'run': return `run:${e.line.toState}`;
    case 'checkpoint': return `checkpoint:${e.checkpoint.key}`;
    case 'item': return `item:${e.item.step}:${e.item.title}`;
    case 'call': return `call:${e.call.chosen}`;
    default: { const _exhaustive: never = e; return _exhaustive; }
  }
};
const NEWEST_FIRST = ['item:settled:Pick a name', 'call:option two', 'item:raised:Also open', 'item:raised:Still open', 'run:working', 'lifecycle:paused',
  'item:raised:Pick a name', 'checkpoint:C1', 'run:dispatched', 'lifecycle:started'];

describe('the paged history read (store)', () => {
  it('answers every kind of the programme, newest first, ties ordered call, item, checkpoint, run, lifecycle', () => {
    const { coord } = fixture();
    const page = coord.programmeHistoryPage('prog-a', ALL)!;
    expect(page.events.map(label)).toEqual(NEWEST_FIRST);
    expect(page.next).toBeNull();
    for (let i = 1; i < page.events.length; i++) expect(page.events[i]!.at).toBeLessThanOrEqual(page.events[i - 1]!.at);
    expect(coord.programmeHistoryPage('nope', ALL)).toBeNull();
  });

  it('carries each kind\'s facts: an item\'s class and outcome, a call\'s class and run, a checkpoint\'s epic', () => {
    const { coord, runA } = fixture();
    const events = coord.programmeHistoryPage('prog-a', ALL)!.events;
    expect(events.find((e) => e.kind === 'item' && e.item.step === 'settled')).toMatchObject(
      { at: T + 6, item: { title: 'Pick a name', itemKind: 'decide', class: 'O2', outcome: 'done' } });
    expect(events.find((e) => e.kind === 'item' && e.item.title === 'Still open')).toMatchObject({ item: { step: 'raised', class: null, outcome: null } });
    expect(events.find((e) => e.kind === 'call')).toMatchObject({ call: { class: 'big', chosen: 'option two', runId: runA } });
    expect(events.find((e) => e.kind === 'checkpoint')).toMatchObject({ at: T + 3, checkpoint: { key: 'C1', title: 'First checkpoint', epicKey: 'E1' } });
    expect(events.find((e) => e.kind === 'run')).toMatchObject({ line: { source: 'run', runId: runA, toState: 'working' } });
  });

  it('walks the whole history page by page: no event twice, none missed, whatever the page size', () => {
    const { coord } = fixture();
    for (const limit of [1, 2, 3, 4, 5]) {
      const seen: string[] = [];
      let before: HistoryPageQuery['before'] = null;
      for (let guard = 0; guard < 20; guard++) {
        const page = coord.programmeHistoryPage('prog-a', { ...ALL, limit, before })!;
        expect(page.events.length).toBeLessThanOrEqual(limit);
        seen.push(...page.events.map(label));
        if (page.next === null) break;
        before = parseCursor(page.next);
      }
      expect(seen, `limit ${limit}`).toEqual(NEWEST_FIRST);
    }
  });

  it('filters by kind on the server, so a filtered page is full', () => {
    const { coord } = fixture();
    const only = (...k: ProgrammeHistoryEvent['kind'][]) => coord.programmeHistoryPage('prog-a', { ...ALL, kinds: new Set(k) })!.events.map(label);
    expect(only('item')).toEqual(['item:settled:Pick a name', 'item:raised:Also open', 'item:raised:Still open', 'item:raised:Pick a name']);
    expect(only('call', 'checkpoint')).toEqual(['call:option two', 'checkpoint:C1']);
    expect(coord.programmeHistoryPage('prog-a', { ...ALL, limit: 2, kinds: new Set(['item']) })!.events.map(label))
      .toEqual(['item:settled:Pick a name', 'item:raised:Also open']);
    // One source that fills its page alone still says more may remain, so the next page is asked.
    const one = coord.programmeHistoryPage('prog-a', { ...ALL, limit: 1, kinds: new Set(['run']) })!;
    expect([one.events.map(label), one.next === null]).toEqual([['run:working'], false]);
    expect(coord.programmeHistoryPage('prog-a', { ...ALL, limit: 1, kinds: new Set(['run']), before: parseCursor(one.next!) })!.events.map(label))
      .toEqual(['run:dispatched']);
  });

  it('the whole story is unchanged: oldest first, programme events and runs only', () => {
    const { coord } = fixture();
    expect(coord.programmeHistory('prog-a')!.map((e) => (e.source === 'programme' ? e.edge : `run:${e.toState}`)))
      .toEqual(['started', 'run:dispatched', 'paused', 'run:working']);
  });
});

describe('the query (parseHistoryQuery)', () => {
  it('no paging word is the whole story; a malformed one is refused, never defaulted', () => {
    expect(parseHistoryQuery({})).toEqual({ paged: false });
    expect(parseHistoryQuery({ byId: 'lane-a' })).toEqual({ paged: false });
    for (const q of [{ limit: '0' }, { limit: String(PROGRAMME_HISTORY_PAGE_MAX + 1) }, { limit: '1.5' }, { limit: '01' }, { limit: ['1', '2'] },
      { before: 'x' }, { before: '1.2' }, { before: '1.2.x' }, { kinds: '' }, { kinds: 'item,mail' }]) {
      expect(parseHistoryQuery(q), JSON.stringify(q)).toMatchObject({ paged: true, ok: false });
    }
    expect(parseHistoryQuery({ limit: '3', before: '10.2.7', kinds: 'item,call' })).toMatchObject({ paged: true, ok: true,
      query: { limit: 3, before: { at: 10, rank: 2, id: 7 } } });
  });
});

describe('GET /api/programmes/:slug/history, the paged form', () => {
  function door(coord: CoordStore, attribute = async () => ({ ok: true }) as never) {
    const doors = programmeDoors({ coord, now: () => Date.now(), authEnabled: false, gate: (() => ({ pass: false })) as never,
      identity: { operator: () => ({ subject: 'x' }) as never }, sessionAuth: (() => ({ reason: 'session' })) as never,
      withAbandon: (() => undefined) as never, sendClose: ((r: never) => r) as never, changed: () => undefined,
      ports: { attribute } as never });
    app = Fastify({ logger: false });
    const viaToken = (req: { query: unknown }) => (req.query as { via?: string }).via === 'token';
    app.get('/api/programmes/:slug/history', (req, reply) => doors.history(req, reply, viaToken(req)));
    return app;
  }

  it('answers one page with next, and the next page from it; the plain query still answers the whole story', async () => {
    const { coord } = fixture();
    const a = door(coord);
    const first = (await a.inject({ method: 'GET', url: '/api/programmes/prog-a/history?limit=4' })).json();
    expect(first).toMatchObject({ ok: true, slug: 'prog-a' });
    expect(first.history).toBeUndefined();
    expect((first.events as ProgrammeHistoryEvent[]).map(label)).toEqual(NEWEST_FIRST.slice(0, 4));
    const second = (await a.inject({ method: 'GET', url: `/api/programmes/prog-a/history?limit=4&before=${first.next}` })).json();
    expect((second.events as ProgrammeHistoryEvent[]).map(label)).toEqual(NEWEST_FIRST.slice(4, 8));
    const whole = (await a.inject({ method: 'GET', url: '/api/programmes/prog-a/history' })).json();
    expect(whole.events).toBeUndefined();
    expect(whole.history).toHaveLength(4);
    expect((await a.inject({ method: 'GET', url: '/api/programmes/prog-a/history?kinds=call' })).json().events.map(label)).toEqual(['call:option two']);
  });

  it('refuses a malformed query (400 bad-request) and an unknown programme (404)', async () => {
    const { coord } = fixture();
    const a = door(coord);
    const bad = await a.inject({ method: 'GET', url: '/api/programmes/prog-a/history?limit=0' });
    expect([bad.statusCode, bad.json().error]).toEqual([400, 'bad-request']);
    expect((await a.inject({ method: 'GET', url: '/api/programmes/prog-a/history?kinds=mail' })).statusCode).toBe(400);
    expect((await a.inject({ method: 'GET', url: '/api/programmes/nope/history?limit=5' })).statusCode).toBe(404);
  });

  it('with the box token, a page is the bound coordinator\'s alone', async () => {
    const { coord } = fixture();
    const a = door(coord);
    expect((await a.inject({ method: 'GET', url: '/api/programmes/prog-a/history?via=token&byId=lane-a&byUuid=u-lane-a&limit=2' })).statusCode).toBe(200);
    const other = await a.inject({ method: 'GET', url: '/api/programmes/prog-a/history?via=token&byId=lane-b&byUuid=u-lane-b&limit=2' });
    expect([other.statusCode, other.json().error]).toEqual([403, 'not-your-programme']);
  });
});
