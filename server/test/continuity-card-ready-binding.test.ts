// The card's ready-list binding in `server.ts` (`continuityCardRegistry.readyLists`), read through the real route with a READABLE
// registry listing (review 6057 F1). `continuity-card-ready-list.test.ts` builds the reader by hand and `continuity-card-route.test.ts`
// stubs the listing unreadable, so nothing else reaches the binding's own two reads: the fleet pause, which it takes from the
// registry listing (`COORDINATOR_PAUSE_MARKER`), and the watcher's run verdicts.
//
// The server is the real composition (`buildServer`) over the unattended gate's `World` (a real `coord.db`, plan store and registry in
// a fixture HOME), asked for the coordinator's card and its anchor through `GET /api/sessions/:id/card`, with the box token and the
// attribution pair. Neutral names only (this repository is public).
//
// THE VERDICTS. The binding hands `verdictsReadOf(watcher?.runVerdicts.all())` to `readyListFor`, but `readyStepsOf` reads no run
// verdict: a verdict moves a ticket that holds a run from `working` to `stuck` and a planned run's ticket to `blocked`, and every such
// ticket is already outside the ready candidates (the work map's row 14, `not-started`, is the only candidate status), so no verdict
// changes a ready list or a progress word. That read is therefore not observable through the card, and no case here pretends it is.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildServer } from '../src/server.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { COORDINATOR_PAUSE_MARKER } from '../../shared/switches.js';
import { testDeps } from './helpers.js';
import { fakeTime } from './fakeTime.js';
import { COORD, COORD_UUID, T0, World, min, type PlanSpec } from './helpers/unattendedGateFixture.js';

const TOKEN = 'f'.repeat(64);
/** `ta` is held by the standard run; `tb`, `tc` and `td` stand ready in phase 1. */
const FOUR: PlanSpec = { tickets: ['ta', 'tb', 'tc', 'td'], phases: [{ key: 'p1', refs: ['ta', 'tb', 'tc', 'td'] }] };

const apps: FastifyInstance[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The real server over the World's own home, store and watcher; its clock is the fixture's. */
const serve = async (world: World, nowMs: number): Promise<FastifyInstance> => {
  const app = await buildServer({ ...testDeps(world.home), mailToken: TOKEN, coord: world.coord, plan: world.plan, time: fakeTime({ wallMs: nowMs }).ports }, undefined, world.w);
  apps.push(app);
  return app;
};
const NOW = (): number => min(3) + 5_000;
const read = async (app: FastifyInstance, q: Record<string, string>): Promise<Record<string, unknown>> => {
  const query = new URLSearchParams({ byId: COORD, byUuid: COORD_UUID, ...q });
  const res = await app.inject({ method: 'GET', url: `/api/sessions/${COORD}/card?${query}`, headers: { [MAIL_TOKEN_HEADER]: TOKEN } });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as Record<string, unknown>;
};
/** The coordinator's card text (one page; the plan is small) and its prompt-form anchor text. */
const cardText = async (app: FastifyInstance): Promise<string> => {
  const b = await read(app, {});
  expect(b.pages).toBe(1);
  return String(b.text);
};
const anchorText = async (app: FastifyInstance): Promise<string> => String((await read(app, { part: 'anchor', page: '0', form: 'prompt' })).text);
const readyLine = (text: string): string | undefined => text.split('\n').find((l) => l.startsWith('ready '));
const pause = (world: World): void => { writeFileSync(path.join(world.home, '.cc-sessions', COORDINATOR_PAUSE_MARKER), ''); };

describe('the card\'s ready list through server.ts, over a readable registry listing (review 6057 F1)', () => {
  const live = (world: World): void => { expect(world.coord.setLaneArm('anchor-slot', 'live', 1)).toMatchObject({ kind: 'row', choice: 'live' }); };
  const HELD_LINE = 'prog-a: held (paused): the server offers no step while the programme is held';
  const STEP_LINES = ['tb', 'tc', 'td'].map((k) => `prog-a: ticket ${k} (${k}), phase 1 (p1), epic e1: open its run and dispatch it`);

  it('control: no pause marker in the registry: the Next steps list the ready steps and the anchor reads `ready 3`', async () => {
    const world = await World.standard({ plan: FOUR });
    live(world);
    const app = await serve(world, NOW());
    const text = await cardText(app);
    for (const l of STEP_LINES) expect(text).toContain(l);
    expect(text).not.toContain('held (');
    expect(readyLine(await anchorText(app))).toBe('ready 3');
  });

  it('the coordinator-pause marker in the registry directory holds the programme: no step is listed ready and the anchor reads `ready 0 · 1 held`', async () => {
    const world = await World.standard({ plan: FOUR });
    live(world);
    pause(world);
    const app = await serve(world, NOW());
    const text = await cardText(app);
    expect(text).toContain(HELD_LINE);
    for (const l of STEP_LINES) expect(text).not.toContain(l);
    expect(readyLine(await anchorText(app))).toBe('ready 0 · 1 held');
  });

  it('the pause is read afresh on every request: the same server lists the steps again once the marker is gone', async () => {
    const world = await World.standard({ plan: FOUR });
    live(world);
    const app = await serve(world, NOW());
    expect(readyLine(await anchorText(app))).toBe('ready 3');
    pause(world);
    expect(readyLine(await anchorText(app))).toBe('ready 0 · 1 held');
    unlinkSync(path.join(world.home, '.cc-sessions', COORDINATOR_PAUSE_MARKER));
    expect(readyLine(await anchorText(app))).toBe('ready 3');
  });

  it('a registry marker that is not the coordinator pause holds nothing', async () => {
    const world = await World.standard({ plan: FOUR });
    live(world);
    writeFileSync(path.join(world.home, '.cc-sessions', 'mail-disabled'), '');
    const app = await serve(world, NOW());
    const text = await cardText(app);
    for (const l of STEP_LINES) expect(text).toContain(l);
    expect(readyLine(await anchorText(app))).toBe('ready 3');
  });

  // The verdicts' half of the binding is not observable (see the header): this case is the tripwire for the day `readyStepsOf`
  // starts reading a run verdict. It seeds a stuck verdict for the standard run through the watcher the server was built over and
  // asks that the list the card shows is the one it showed with the reader empty; a red here means a verdict now moves the list,
  // and the binding's `verdictsReadOf(watcher?.runVerdicts.all())` needs a case that shows the difference.
  it('a stuck verdict the watcher holds for the held ticket\'s run leaves the card\'s ready list as the empty reader left it', async () => {
    const world = await World.standard({ plan: FOUR });
    live(world);
    const app = await serve(world, NOW());
    const before = { card: await cardText(app), anchor: readyLine(await anchorText(app)) };
    const stuck = { reason: 'silent', cause: null, since: T0, closes: null };
    world.w.runVerdicts.replace(new Map([[1, { stuck, blockedBy: null, coordinatorGone: false } as never]]), new Map());
    expect(world.w.runVerdicts.all().size).toBe(1);
    const after = { card: await cardText(app), anchor: readyLine(await anchorText(app)) };
    expect(after.anchor).toBe('ready 3');
    for (const l of STEP_LINES) expect(after.card).toContain(l);
    expect(after.card.split('\n').filter((l) => l.startsWith('prog-a:'))).toEqual(before.card.split('\n').filter((l) => l.startsWith('prog-a:')));
    expect(after.anchor).toBe(before.anchor);
  });
});
