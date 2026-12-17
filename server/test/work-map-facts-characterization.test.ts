// Coordinator unattended work, wave U0 (plan 2026-12-12, Task U0-1): the plan read's `plan` view and `work` answer, pinned
// through the real route before the plan view and the work map's gathered facts leave `coord/planRoutes.ts` for
// `coord/workMapFacts.ts` (Task U0-2). Each case builds one world through the real server over a fresh coord.db (fixture HOME
// only), reads `GET /api/programmes/:slug/plan`, and compares the whole answer, and every `ccrc-server:` warning the read
// printed, with `fixtures/work-map-facts/characterization.json`, which this file's builders produced on `main` before the
// move. Clock values (a run's last move, a done time stored at the run's close, a carry's time, a phase's finish) are read as
// `<time>`, since each world is built at its own moment. Neutral names.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { LandingOutcome } from '../src/coord/landingEntry.js';
import type { CoordStore } from '../src/coord/store.js';
import { charWorld, CHAR_COORD, CHAR_TOKEN, openRun, planVerb, type CharWorld } from './helpers/planPhasesFixture.js';

const FIXTURE = new URL('./fixtures/work-map-facts/characterization.json', import.meta.url);

let w: CharWorld | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  if (w) await w.app.close();
  w = undefined;
});

const ph = (key: string, refs: { kind: 'epic' | 'ticket'; key: string }[] = []) => ({ key, title: `Phase ${key}`, summary: `the ${key} phase`, refs });
const t = (key: string) => ({ kind: 'ticket' as const, key });
const e = (key: string) => ({ kind: 'epic' as const, key });
const cp = (key: string) => ({ key: `${key}-done`, title: `${key} accepted`, kind: 'acceptance' });
const tickets = (epic: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ key: `${epic}-t${i + 1}`, kind: 'work', title: `${epic} ticket ${i + 1}` }));

/** Three epics, one wave each: e1's four tickets, e2's two, e3's one. */
const THREE = {
  home: 'project-a',
  epics: [['e1', 4], ['e2', 2], ['e3', 1]].map(([k, n], i) => ({
    key: k as string, title: `E${i + 1} stage`, summary: `stage ${i + 1}`, waves: [i + 1], checkpoints: [cp(k as string)], tickets: tickets(k as string, n as number),
  })),
};
/** The same plan, phased: p1 takes e1 whole, p2 e2's two tickets, p3 nothing, p4 e3's ticket. */
const PHASED = { ...THREE, phases: [ph('p1', [e('e1')]), ph('p2', [t('e2-t1'), t('e2-t2')]), ph('p3'), ph('p4', [t('e3-t1')])] };
/** One epic of two tickets, unphased. */
const SMALL = { home: 'project-a', epics: [{ key: 'e1', title: 'E1 stage', summary: 'stage 1', waves: [1], checkpoints: [cp('e1')], tickets: tickets('e1', 2) }] };

const BASE = { title: 'a wave', project: 'project-a', waveOf: 3, homeProject: 'project-a', program: 'prog-a' };
const ok = (r: { statusCode: number; body: string }, what: string): void => {
  if (r.statusCode !== 200) throw new Error(`${what}: ${r.statusCode} ${r.body}`);
};
const idOf = (r: { json: () => unknown }): number => (r.json() as { id: number }).id;
const step = (c: CoordStore, id: number, ...to: Parameters<CoordStore['advance']>[1][]): void => {
  for (const s of to) if (!c.advance(id, s, 'test').ok) throw new Error(`fixture advance to ${s} refused`);
};
const ticketId = (x: CharWorld, key: string): number => x.plan.planOf('prog-a').epics.flatMap((ep) => ep.tickets).find((tk) => tk.key === key)!.id;
/** A run of prog-a in `wave` on `ticket` (or on no ticket, its auto ticket), opened through the route, moved through `to`. */
const runOn = async (x: CharWorld, wave: number, ticket: string | null, ...to: Parameters<CoordStore['advance']>[1][]): Promise<number> => {
  const r = await openRun(x, { ...BASE, wave, ...(ticket === null ? {} : { ticket }) });
  ok(r, `open on ${ticket ?? 'no ticket'}`);
  step(x.coord, idOf(r), ...to);
  return idOf(r);
};

const HEAD = 'a'.repeat(40);
const MERGED: LandingOutcome = { word: 'merged', head: HEAD, base: 'd'.repeat(40), mergedAt: '2026-11-11T10:00:00Z', mergeCommit: 'e'.repeat(40), train: null };
/** A run of prog-a on no ticket that carried pull request `pr`: pinned at merging, landed on project-a's line, closed done. */
const landedRun = async (x: CharWorld, pr: number): Promise<number> => {
  const id = await runOn(x, 1, null);
  x.coord.setSession(id, `project-a-ws${pr}`);
  step(x.coord, id, 'dispatched', 'working', 'awaiting-review');
  if (!x.coord.advanceLanding({ runId: id, to: 'merging', causedBy: 'coordinator', landing: { kind: 'pin', head: HEAD, pr, mode: 'off', handoffCommit: 'c'.repeat(40) } }).ok) {
    throw new Error('fixture pin refused');
  }
  if (!x.coord.advanceLanding({ kind: 'land', project: 'project-a', pr, by: 'reader', at: 5000, outcome: MERGED, expect: null }).ok) throw new Error('fixture land refused');
  step(x.coord, id, 'closing', 'done');
  return id;
};

/** Each case: how its world is built, and which reads fail while the plan is read. */
interface Case { landing?: boolean; build: (x: CharWorld) => Promise<void>; fail?: (x: CharWorld) => void }
const CASES: Record<string, Case> = {
  // A phased plan: e1-t1 done by its run, e1-t2 held by a working run, e1-t3 not started, e1-t4 back at not-started after its
  // run failed. Both of p2's tickets are carried to p4, so p2's every ticket was carried out, and p3 is empty.
  'a phased plan with done, working, not-started and failed-run tickets, carried tickets, an empty phase and a phase carried out': {
    build: async (x) => {
      ok(await planVerb(x, 'prog-a', '', PHASED), 'put');
      await runOn(x, 1, 'e1-t1', 'dispatched', 'closing', 'done');
      await runOn(x, 1, 'e1-t2', 'dispatched', 'working');
      await runOn(x, 1, 'e1-t4', 'dispatched', 'failed');
      ok(await planVerb(x, 'prog-a', '/phases/refs', { op: 'carry', from: 'p2', to: 'p4', ticket: 'e2-t1' }), 'carry e2-t1');
      ok(await planVerb(x, 'prog-a', '/phases/refs', { op: 'carry', from: 'p2', to: 'p4', ticket: 'e2-t2' }), 'carry e2-t2');
    },
  },
  // A ticket held by a working run whose last-moves read fails: the item carries no `lastMoveAt`, and one warning names it.
  'a ticket held by a run whose last-moves read fails': {
    build: async (x) => {
      ok(await planVerb(x, 'prog-a', '', SMALL), 'put');
      await runOn(x, 1, 'e1-t1', 'dispatched', 'working');
    },
    fail: (x) => { vi.spyOn(x.coord, 'runLastMoves').mockReturnValue({ ok: false, detail: 'detail-last-moves' }); },
  },
  // The programme's work runs cannot be read: `work` answers the read's word, and `plan` is still served.
  'a ticket held by a run when the work runs read fails': {
    build: async (x) => {
      ok(await planVerb(x, 'prog-a', '', SMALL), 'put');
      await runOn(x, 1, 'e1-t1', 'dispatched', 'working');
    },
    fail: (x) => { vi.spyOn(x.coord, 'programmeWorkRuns').mockReturnValue({ ok: false, kind: 'run-unreadable', detail: 'detail-work-runs' }); },
  },
  // A read behind `work` throws: `work` answers `read-failed`.
  'a read behind the work map throws': {
    build: async (x) => { ok(await planVerb(x, 'prog-a', '', SMALL), 'put'); },
    fail: (x) => { vi.spyOn(x.coord, 'itemsFor').mockImplementation(() => { throw new Error('detail-items-threw'); }); },
  },
  // A ticket's evidence names a run that cannot be read: `work` answers `run-unreadable`.
  'an evidence run that cannot be read': {
    build: async (x) => {
      ok(await planVerb(x, 'prog-a', '', SMALL), 'put');
      await runOn(x, 1, 'e1-t1', 'dispatched', 'closing', 'done');
    },
    fail: (x) => { vi.spyOn(x.coord, 'runsById').mockImplementation((ids) => new Map(ids.map((id) => [id, { ok: false, kind: 'run-unreadable', detail: 'detail-evidence-run' } as const]))); },
  },
  // `{ pr }` evidence read through the landing line: pull request 12 landed (its carrier's auto ticket folds into e1-t2), and
  // pull request 13 is on no line.
  'pr evidence read through a landing line': {
    landing: true,
    build: async (x) => {
      ok(await planVerb(x, 'prog-a', '', SMALL), 'put');
      await landedRun(x, 12);
      x.plan.markTicketDone(ticketId(x, 'e1-t2'), { pr: 12 }, CHAR_COORD, 900);
      x.plan.markTicketDone(ticketId(x, 'e1-t1'), { pr: 13 }, CHAR_COORD, 901);
    },
  },
  // The same evidence when the landing line cannot be read.
  'pr evidence when the landing line cannot be read': {
    landing: true,
    build: async (x) => {
      ok(await planVerb(x, 'prog-a', '', SMALL), 'put');
      await landedRun(x, 12);
      x.plan.markTicketDone(ticketId(x, 'e1-t2'), { pr: 12 }, CHAR_COORD, 900);
    },
    fail: (x) => { vi.spyOn(x.coord, 'readLanding').mockReturnValue({ ok: false, error: 'detail-landing' } as never); },
  },
};

/** The keys whose numbers are clock values. */
const CLOCK = new Set(['lastMoveAt', 'doneAt', 'carriedAt', 'metAt', 'at']);
const normal = (v: unknown, key = ''): unknown => {
  if (Array.isArray(v)) return v.map((x) => normal(x));
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normal(x, k)]));
  return typeof v === 'number' && CLOCK.has(key) && v !== 900 && v !== 901 ? '<time>' : v;
};

/** One case's answer: the read's status, its whole body with clock values normalised, and its `ccrc-server:` warnings. */
async function answerOf(name: string): Promise<{ status: number; body: unknown; warnings: string[] }> {
  const c = CASES[name]!;
  const x = (w = await charWorld([], { landing: c.landing === true }));
  await c.build(x);
  c.fail?.(x);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const res = await x.app.inject({ method: 'GET', url: '/api/programmes/prog-a/plan', headers: { 'x-ccrc-mail-token': CHAR_TOKEN } });
  const warnings = warn.mock.calls.map((call) => String(call[0])).filter((m) => m.startsWith('ccrc-server:'));
  warn.mockRestore();
  return { status: res.statusCode, body: normal(res.json()), warnings };
}

describe('the plan read\'s plan and work, pinned before the move (coordinator unattended work U0-1)', () => {
  const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, unknown>;

  it('the fixture holds exactly the cases this file builds', () => {
    expect(Object.keys(recorded).sort()).toEqual(Object.keys(CASES).sort());
  });

  it.each(Object.keys(CASES))('%s', async (name) => {
    expect(await answerOf(name)).toEqual(recorded[name]);
  });
});

// D-9758: the plan read reads each project's landing line once, however many done tickets carry `{ pr }` evidence. Before it,
// each such ticket read the line twice (its landed fact and its evidence links), so this world read it four times.
describe('the work map reads a landing line once per project (D-9758)', () => {
  it('two `{ pr }` done tickets on one project read its landing line once, and the answer is the pinned one', async () => {
    const x = (w = await charWorld([], { landing: true }));
    ok(await planVerb(x, 'prog-a', '', SMALL), 'put');
    await landedRun(x, 12);
    x.plan.markTicketDone(ticketId(x, 'e1-t2'), { pr: 12 }, CHAR_COORD, 900);
    x.plan.markTicketDone(ticketId(x, 'e1-t1'), { pr: 13 }, CHAR_COORD, 901);
    const reads = vi.spyOn(x.coord, 'readLanding');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const res = await x.app.inject({ method: 'GET', url: '/api/programmes/prog-a/plan', headers: { 'x-ccrc-mail-token': CHAR_TOKEN } });
    warn.mockRestore();
    expect(res.statusCode).toBe(200);
    expect(reads.mock.calls.map((c) => c[0])).toEqual(['project-a']);
    const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, { body: unknown }>;
    expect(normal(res.json())).toEqual(recorded['pr evidence read through a landing line']!.body);
  });
});
