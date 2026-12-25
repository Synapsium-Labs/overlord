// D-8071 (spec 2026-11-04 §11.4, A30, A31): `GET /api/runs/find`, the lookup and the close-order list in one slim read.
// Rows are seeded straight into the coord db (the read is a query over stored columns, so the seed names those columns).
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { FleetWatcher } from '../src/watch.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { RunFindAnswer } from '../../shared/api.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

let app: FastifyInstance | null = null;
let coord: CoordStore;
afterEach(async () => { await app?.close(); app = null; });

const T0 = 1_758_500_000_000;

interface Seed {
  program?: string; runTitle?: string | null; wave?: number; state?: string; kind?: string; reviews?: number | null;
  workspace?: string | null; branch?: string | null; project?: string; claimedBy?: string | null;
  openedAt?: number; closedAt?: number | null; closedBy?: string | null; closeDetail?: string | null;
}
const programs = new Set<string>();
/** One run row with exactly the stored columns `find` reads. Ids ascend in call order. */
const seed = (o: Seed = {}): number => {
  const program = o.program ?? 'programme-a';
  if (!programs.has(program)) {
    coord.db.prepare("INSERT OR IGNORE INTO programs (slug, title, createdAt, state) VALUES (?, ?, ?, 'active')")
      .run(program, `Title of ${program}`, T0);
    programs.add(program);
  }
  const state = o.state ?? 'done';
  const closed = state === 'done' || state === 'failed';
  const res = coord.db.prepare(
    'INSERT INTO runs (program, wave, project, workspace, branch, state, kind, reviews, claimedBy, openedAt, closedAt, ' +
    'title, closedBy, closeDetail) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).run(
    program, o.wave ?? 1, o.project ?? 'project-a', o.workspace ?? null, o.branch ?? null, state, o.kind ?? 'work',
    o.reviews ?? null, o.claimedBy ?? 'lane-a', o.openedAt ?? T0,
    o.closedAt === undefined ? (closed ? T0 + 1000 : null) : o.closedAt,
    o.runTitle ?? null, o.closedBy ?? null, o.closeDetail ?? null,
  );
  return Number(res.lastInsertRowid);
};

beforeEach(async () => {
  programs.clear();
  const home = mkTmp('ccrc-run-find-');
  coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const deps = { ...testDeps(home), coord };
  const bus = new Bus();
  app = await buildServer(deps, bus, new FleetWatcher(deps, bus));
});

const find = async (qs: string): Promise<{ status: number; body: RunFindAnswer & { error?: string } }> => {
  const res = await app!.inject({ method: 'GET', url: `/api/runs/find${qs}` });
  return { status: res.statusCode, body: res.json() };
};
const ids = (a: { runs: { id: number }[] }): number[] => a.runs.map((r) => r.id);

describe('GET /api/runs/find (spec §11.4)', () => {
  it('closed runs order by closedAt, not id', async () => {
    const a = seed({ closedAt: T0 + 300 });
    const b = seed({ closedAt: T0 + 100 });
    const c = seed({ closedAt: T0 + 200 });
    const { status, body } = await find('?scope=closed');
    expect(status).toBe(200);
    expect(ids(body)).toEqual([a, c, b]);
  });

  it('a closed run below any read floor comes back', async () => {
    const old = seed({ closedAt: T0 + 5 });
    for (let i = 0; i < 600; i += 1) seed({ closedAt: T0 + 1000 + i });
    const { body } = await find(`?q=${old}`);
    expect(body.exact?.id).toBe(old);
    const all = await find('?scope=closed&limit=100&closedSince=0');
    expect(all.body.runs).toHaveLength(100);
    let at = all.body.next; let seen = 100; let last = all.body;
    while (at !== null) {
      last = (await find(`?scope=closed&limit=100&beforeAt=${at.beforeAt}&beforeId=${at.beforeId}`)).body;
      seen += last.runs.length; at = last.next;
    }
    expect(seen).toBe(601);
    expect(last.runs.at(-1)?.id).toBe(old);
  });

  it('a number that also matches a reviews target or a title resolves to that id, the others under their own headings', async () => {
    const target = seed({ closedAt: T0 + 10 });
    const reviewer = seed({ kind: 'review', reviews: target, closedAt: T0 + 20 });
    const titled = seed({ runTitle: `Fix item ${target} now`, closedAt: T0 + 30 });
    const { body } = await find(`?q=${target}`);
    expect(body.exact?.id).toBe(target);
    expect(body.reviewsOf.map((r) => r.id)).toEqual([reviewer]);
    expect(ids(body)).toEqual([titled]);
  });

  it('open runs come on the first page only, outside limit', async () => {
    const o1 = seed({ state: 'running' });
    const o2 = seed({ state: 'planned' });
    for (let i = 0; i < 5; i += 1) seed({ closedAt: T0 + i });
    const first = await find('?limit=2');
    expect(ids(first.body).slice(0, 2)).toEqual([o2, o1]);
    expect(first.body.runs).toHaveLength(4);
    expect(first.body.next).not.toBeNull();
    const n = first.body.next!;
    const second = await find(`?limit=2&beforeAt=${n.beforeAt}&beforeId=${n.beforeId}`);
    expect(second.body.runs.every((r) => r.closedAt !== null)).toBe(true);
  });

  it('scope=open has no next', async () => {
    for (let i = 0; i < 4; i += 1) seed({ state: 'running' });
    const { body } = await find('?scope=open&limit=1');
    expect(body.runs).toHaveLength(4);
    expect(body.next).toBeNull();
  });

  it('the cursor walks closed runs alone', async () => {
    seed({ state: 'running' });
    const c1 = seed({ closedAt: T0 + 3 }); const c2 = seed({ closedAt: T0 + 2 }); const c3 = seed({ closedAt: T0 + 1 });
    const p1 = await find('?limit=2');
    expect(p1.body.runs.map((r) => r.closedAt === null)).toEqual([true, false, false]);
    const p2 = await find(`?limit=2&beforeAt=${p1.body.next!.beforeAt}&beforeId=${p1.body.next!.beforeId}`);
    expect(ids(p2.body)).toEqual([c3]);
    expect(p2.body.next).toBeNull();
    expect([c1, c2]).toEqual(ids(p1.body).slice(1));
  });

  it('% and _ in q are escaped', async () => {
    const pct = seed({ runTitle: '100% done' });
    seed({ runTitle: '100 percent done' });
    const us = seed({ branch: 'ws/a_b' });
    seed({ branch: 'ws/aXb' });
    expect(ids((await find('?q=' + encodeURIComponent('100%'))).body)).toEqual([pct]);
    expect(ids((await find('?q=' + encodeURIComponent('a_b'))).body)).toEqual([us]);
  });

  it('closedBy filters on the stored column', async () => {
    const op = seed({ closedBy: 'operator' });
    seed({ closedBy: 'coordinator' });
    seed({ closedBy: null });
    expect(ids((await find('?closedBy=operator')).body)).toEqual([op]);
  });

  it('closedSince keeps closes at or after it', async () => {
    seed({ closedAt: T0 + 99 });
    const keep = seed({ closedAt: T0 + 100 });
    const keep2 = seed({ closedAt: T0 + 101 });
    expect(ids((await find(`?closedSince=${T0 + 100}`)).body).sort()).toEqual([keep, keep2]);
  });

  it('program keeps one slug\'s runs', async () => {
    seed({ program: 'programme-a' });
    const b = seed({ program: 'programme-b' });
    expect(ids((await find('?program=programme-b')).body)).toEqual([b]);
  });

  it('a hit carries claimedBy', async () => {
    const id = seed({ claimedBy: 'lane-a', closedBy: 'sweep', closeDetail: 'swept' });
    const { body } = await find('');
    expect(body.runs[0]).toMatchObject({ id, claimedBy: 'lane-a', closedBy: 'sweep', closeDetail: 'swept', programTitle: 'Title of programme-a' });
  });

  it('a bad closedSince or program is 400', async () => {
    for (const qs of ['?closedSince=abc', '?closedSince=-1', '?closedSince=1.5', '?program=' + encodeURIComponent('a b'), '?program=',
      '?limit=0', '?limit=101', '?scope=bogus', '?beforeAt=5', '?beforeId=5', '?closedBy=']) {
      const r = await find(qs);
      expect(r.status, qs).toBe(400);
      expect(r.body.error, qs).toBe('bad-request');
    }
  });

  it('closedBy with closedSince equals the Closed today count for that closer', async () => {
    const dayStart = T0 + 1_000_000;
    for (let i = 0; i < 3; i += 1) seed({ closedBy: 'operator', closedAt: dayStart + i });
    seed({ closedBy: 'operator', closedAt: dayStart - 1 });
    seed({ closedBy: 'coordinator', closedAt: dayStart + 5 });
    const { body } = await find(`?closedBy=operator&closedSince=${dayStart}&scope=closed`);
    expect(body.runs).toHaveLength(3);
  });

  it('session only', async () => {
    await app!.close();
    const home = mkTmp('ccrc-run-find-auth-');
    const base = testDeps(home);
    const c = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    // A REAL box token, so the 401 is the session-only gate refusing it, not a wrong value.
    const deps = { ...base, coord: c, mailToken: 'tok', cfg: { ...base.cfg, authEnabled: true, cookieSecure: false, rpId: 'localhost', origin: 'http://localhost:7788' } };
    const bus = new Bus();
    app = await buildServer(deps, bus, new FleetWatcher(deps, bus));
    const res = await app.inject({ method: 'GET', url: '/api/runs/find', headers: { 'x-ccrc-mail-token': 'tok' } });
    expect(res.statusCode).toBe(401);
  });

  it('120 a minute', async () => {
    let last = 0;
    for (let i = 0; i < 121; i += 1) last = (await find('?limit=1')).status;
    expect(last).toBe(429);
  });

  it('a page under 20 ms at 10,000 seeded rows', async () => {
    const ins = coord.db.prepare(
      'INSERT INTO runs (program, wave, project, state, kind, openedAt, closedAt, title) VALUES (?,?,?,?,?,?,?,?)');
    coord.db.prepare("INSERT INTO programs (slug, title, createdAt, state) VALUES ('bulk', 'Bulk', ?, 'active')").run(T0);
    coord.db.exec('BEGIN');
    for (let i = 0; i < 10_000; i += 1) ins.run('bulk', 1, 'project-a', 'done', 'work', T0, T0 + i, `Run ${i}`);
    coord.db.exec('COMMIT');
    const url = '/api/runs/find?scope=closed&limit=30';
    await app!.inject({ method: 'GET', url });
    const t = performance.now();
    const res = await app!.inject({ method: 'GET', url });
    const ms = performance.now() - t;
    expect((res.json() as RunFindAnswer).runs).toHaveLength(30);
    expect(ms).toBeLessThan(20);
  });
});

describe('finished runs are read in closing order', () => {
  // @promise OVD-S198
  it.fails('a page with no filter, with scope=closed or with closedSince uses the closing-order index, starts at its cursor and sorts nothing', async () => {
    for (let i = 0; i < 40; i += 1) seed({ closedAt: T0 + i });
    const prepare = coord.db.prepare.bind(coord.db);
    const sqlite = `SQLite ${JSON.stringify(prepare('SELECT sqlite_version() AS version').all())}`;
    const plans: string[] = [];
    for (const filter of ['scope=all', 'scope=closed', `closedSince=${T0 + 5}`]) for (const cursor of ['', `&beforeAt=${T0 + 20}&beforeId=21`]) {
      // The statement the read itself sends, and SQLite's plan for it.
      const sent: string[] = [];
      coord.db.prepare = ((s: string) => { sent.push(s); return prepare(s); }) as typeof coord.db.prepare;
      const page = await find(`?${filter}${cursor}`).finally(() => { coord.db.prepare = prepare; });
      expect(page.body.runs.length, `${filter}${cursor}`).toBeGreaterThan(0);
      const pages = sent.filter((s) => s.includes('ORDER BY r.closedAt DESC'));
      expect(pages, 'one statement reads the finished runs').toHaveLength(1);
      const values = pages.join('').split('?').slice(1).map(() => 1);
      const steps = prepare(`EXPLAIN QUERY PLAN ${pages.join('')}`).all(...values) as { detail: string }[];
      plans.push(`${filter}${cursor}: ${steps.map((s) => s.detail).join(' | ')}`);
    }
    expect(plans).toHaveLength(6);
    // With a cursor, the read starts there: `closedAt<?` bounds it. Without that bound it would walk down from the newest run.
    const wrong = plans.filter((p) => !p.includes('USING INDEX runs_by_closed_at') || p.includes('TEMP B-TREE') || (p.includes('beforeAt') && !p.includes('closedAt<?')));
    expect(wrong, `${sqlite}, ${wrong.join('\n')}`).toEqual([]);
  });

  // @promise OVD-S199
  it.fails('every page holds the runs, the order and the next cursor of a plain filter and sort, also between equal closing times', () => {
    // 210 finished runs, closed out of id order, seven at a time.
    const rows = Array.from({ length: 210 }, (_, i) => {
      const row = {
        closedAt: T0 + 1000 + Math.floor(((i * 37) % 210) / 7), closedBy: i % 5 === 0 ? 'operator' : i % 7 === 1 ? 'sweep' : 'coordinator',
        program: i % 105 === 3 ? 'programme-c' : i % 4 === 0 ? 'programme-b' : 'programme-a',
        // Run 2 also holds the text `2` and closed early, so a later page asked by that number has to leave it out.
        runTitle: i === 1 ? 'Build 2' : i % 3 === 0 ? `Fix ${i}` : `Build ${i}`,
      };
      return { ...row, id: seed({ ...row, state: i % 9 === 0 ? 'failed' : 'done' }) };
    });
    // Neither is a finished run with a closing time, so no page may hold them, a page that is not full included.
    seed({ program: 'programme-c', state: 'working', closedAt: T0 + 1015 });
    seed({ program: 'programme-c', state: 'done', closedAt: null });

    const all = { q: null, scope: 'closed' as const, closedBy: null, closedSince: null, program: null };
    // Every combination of a text or a run number, a closer, a closing time and a programme.
    // A number is a run's id, which comes back apart, and a text for the other runs.
    const asks = [null, 'fix', '2'].flatMap((q) => [null, 'operator', 'coordinator', 'sweep'].flatMap((closedBy) =>
      [null, T0 + 1012].flatMap((closedSince) => [null, 'programme-b', 'programme-c'].map((program) => ({
        ask: { ...all, q, closedBy, closedSince, program },
        keep: rows.filter((r) => (q === null || (q === 'fix' ? r.runTitle.startsWith('Fix') : r.runTitle.includes(q) && r.id !== Number(q)))
          && (closedBy === null || r.closedBy === closedBy) && (closedSince === null || r.closedAt >= closedSince)
          && (program === null || r.program === program)),
      })))));
    const prepare = coord.db.prepare.bind(coord.db);
    const sqlite = `SQLite ${JSON.stringify(prepare('SELECT sqlite_version() AS version').all())}`;
    const unfiltered: string[] = [];
    let ties = 0;
    for (const { ask, keep } of asks) for (const limit of [3, 30]) {
      const want = [...keep].sort((a, b) => b.closedAt - a.closedAt || b.id - a.id);
      let cursor: RunFindAnswer['next'] = null;
      // The seeded rows say how many pages there are, so a broken cursor cannot loop.
      for (let from = 0; from === 0 || from < want.length; from += limit) {
        const sent: string[] = [];
        coord.db.prepare = ((s: string) => { sent.push(s); return prepare(s); }) as typeof coord.db.prepare;
        let got: RunFindAnswer;
        try {
          got = coord.findRuns({ ...ask, limit, cursor });
        } finally {
          coord.db.prepare = prepare;
        }
        const pages = sent.filter((s) => s.includes('ORDER BY r.closedAt DESC'));
        expect(pages, 'one statement reads the finished runs').toHaveLength(1);
        if (ask.q === null && ask.closedBy === null && ask.closedSince === null && ask.program === null) unfiltered.push(...pages);
        const page = want.slice(from, from + limit);
        const [last, after] = [page.at(-1), want.at(from + limit)];
        const next = last === undefined || after === undefined ? null : { beforeAt: last.closedAt, beforeId: last.id };
        expect({ ids: ids(got), next: got.next }, `${JSON.stringify(ask)}, ${limit} a page, from ${from}`).toEqual({ ids: page.map((r) => r.id), next });
        if (after !== undefined && after.closedAt === last?.closedAt) ties += 1;
        cursor = got.next;
      }
    }
    expect(ties, 'pages that end between two runs with the same closing time').toBeGreaterThan(20);
    const plans = [...new Set(unfiltered)].map((s) => JSON.stringify(prepare(`EXPLAIN QUERY PLAN ${s}`).all(...s.split('?').slice(1).map(() => 1))));
    expect(plans, 'a first page and a next page').toHaveLength(2);
    expect(plans.filter((p) => p.includes('TEMP B-TREE')), `the pages with no filter need no sort: ${sqlite}, ${plans.join('\n')}`).toEqual([]);
  });

  // @promise OVD-S200
  it.fails('a page with a text, a run number, a closer or a programme keeps its index, and a page with none uses the closing order', () => {
    for (let i = 0; i < 40; i += 1) {
      seed({ closedAt: T0 + i, closedBy: i % 5 === 0 ? 'operator' : 'coordinator', program: i % 4 === 0 ? 'programme-b' : 'programme-a', runTitle: `Fix ${i}` });
    }
    const prepare = coord.db.prepare.bind(coord.db);
    const sqlite = `SQLite ${JSON.stringify(prepare('SELECT sqlite_version() AS version').all())}`;
    // The index SQLite reads the runs by, for the statement the read itself sends, and the whole plan for a failure message.
    const indexOf = (ask: Parameters<CoordStore['findRuns']>[0]): { index: string; plan: string } => {
      const sent: string[] = [];
      coord.db.prepare = ((s: string) => { sent.push(s); return prepare(s); }) as typeof coord.db.prepare;
      try {
        coord.findRuns(ask);
      } finally {
        coord.db.prepare = prepare;
      }
      const pages = sent.filter((s) => s.includes('ORDER BY r.closedAt DESC'));
      expect(pages, 'one statement reads the finished runs').toHaveLength(1);
      const steps = prepare(`EXPLAIN QUERY PLAN ${pages.join('')}`).all(...pages.join('').split('?').slice(1).map(() => 1)) as { detail: string }[];
      const plan = steps.map((s) => s.detail).join(' | ');
      return { index: steps.map((s) => s.detail).filter((d) => /^(SEARCH|SCAN) r\b/.test(d)).join(' | ').replace(/^.* INDEX (\w+).*$/, '$1'), plan };
    };
    const cursors = [null, { beforeAt: T0 + 30, beforeId: 31 }];
    // Every combination the read can be asked for. The ones with no text, closer or programme come last.
    const wrong: string[] = [];
    for (const q of [null, 'fix', '12']) for (const closedBy of [null, 'operator', 'coordinator', 'sweep']) for (const program of [null, 'programme-b'])
      for (const scope of ['all', 'closed'] as const) for (const closedSince of [null, T0 + 5]) for (const cursor of cursors) {
        if (q === null && closedBy === null && program === null) continue;
        const ask = { q, scope, closedBy, closedSince, program, limit: 30, cursor };
        const got = indexOf(ask);
        if (got.index !== (program === null ? 'runs_by_state' : 'runs_by_program')) wrong.push(`${JSON.stringify(ask)}: ${got.plan}`);
      }
    expect(wrong, `${sqlite}, ${wrong.join('\n')}`).toEqual([]);
    const none = (['all', 'closed'] as const).flatMap((scope) => [null, T0 + 5].flatMap((closedSince) =>
      cursors.map((cursor) => indexOf({ q: null, scope, closedBy: null, closedSince, program: null, limit: 30, cursor }))));
    expect(none.map((n) => n.index), `with no filter: ${none.map((n) => n.plan).join(' / ')}, ${sqlite}`).toEqual(none.map(() => 'runs_by_closed_at'));
  });
});
