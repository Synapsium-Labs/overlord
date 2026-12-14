// Coordinator unattended work, U0's review follow-ups (wave U1's step 0, plan 2026-12-12): what the characterization of
// `work-map-facts-characterization.test.ts` does not reach.
// - F1: a throw in the work map's decider, after the facts are gathered, answers `work: { unreadable: 'read-failed' }`
//   with the plan still served and the old warning line, never the route's 500 (the plan read's try holds the decider again).
// - F2: the route's clock reaches `itemsFor`: an open item held until a future time is not waiting on the operator yet, and
//   one whose hold has passed is, so neither a constant `now` of 0 nor one far ahead passes.
// - F3: a done-when line proved by a met checkpoint reads `proved` through `readPlanView`, so the goals' `doneWhen` reaches
//   the view.
// Fixture HOME only (`charWorld`), neutral names.
import { describe, it, expect, afterEach, vi } from 'vitest';
import type { WorkAnswer, PlanView } from '../../shared/plan.js';
import { readPlanView } from '../src/coord/workMapFacts.js';
import { charWorld, CHAR_COORD, CHAR_TOKEN, openRun, planVerb, type CharWorld } from './helpers/planPhasesFixture.js';

const decider = vi.hoisted(() => ({ throwNext: false }));
vi.mock('../src/coord/workMap.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/coord/workMap.js')>();
  return {
    ...real,
    workMapOf: (...args: Parameters<typeof real.workMapOf>) => {
      if (decider.throwNext) throw new Error('detail-decider-threw');
      return real.workMapOf(...args);
    },
  };
});

let w: CharWorld | undefined;
afterEach(async () => {
  decider.throwNext = false;
  vi.restoreAllMocks();
  if (w) await w.app.close();
  w = undefined;
});

const headers = { 'x-ccrc-mail-token': CHAR_TOKEN };
const ok = (r: { statusCode: number; body: string }, what: string): void => {
  if (r.statusCode !== 200) throw new Error(`${what}: ${r.statusCode} ${r.body}`);
};
const smallPlan = (proves: number[] | null) => ({
  home: 'project-a',
  epics: [{ key: 'e1', title: 'E1 stage', summary: 'stage 1', waves: [1],
    checkpoints: [{ key: 'e1-done', title: 'e1 accepted', kind: 'acceptance', ...(proves === null ? {} : { proves }) }],
    tickets: [{ key: 'e1-t1', kind: 'work', title: 'e1 ticket 1' }, { key: 'e1-t2', kind: 'work', title: 'e1 ticket 2' }] }],
});
const SMALL = smallPlan(null);
const BASE = { title: 'a wave', project: 'project-a', wave: 1, waveOf: 1, homeProject: 'project-a', program: 'prog-a' };
const readPlan = async (x: CharWorld) => x.app.inject({ method: 'GET', url: '/api/programmes/prog-a/plan', headers });
/** The programme row is minted by the first plan put; the pin then writes its definition of done onto it. */
const pinned = async (x: CharWorld): Promise<void> => {
  ok(await planVerb(x, 'prog-a', '', SMALL), 'the first put');
  x.coord.setSpecPin('prog-a', 'docs/spec.md', 'Ship the lane.', Date.now() - 1_000, ['the lane records'], { kind: 'coordinator' });
};

describe('U0 review F1: the decider\'s throw answers read-failed with the plan served', () => {
  it('a workMapOf that throws answers work read-failed, the plan, and the old warning line', async () => {
    w = await charWorld();
    ok(await planVerb(w, 'prog-a', '', SMALL), 'put');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    decider.throwNext = true;
    const res = await readPlan(w);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { ok: boolean; plan: PlanView; work: WorkAnswer };
    expect(body.ok).toBe(true);
    expect(body.work).toEqual({ unreadable: 'read-failed' });
    expect(body.plan.epics.map((e) => e.key)).toEqual(['e1']);
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('ccrc-server:')))
      .toEqual(['ccrc-server: the work map of prog-a could not be read (detail-decider-threw)']);
  });
});
