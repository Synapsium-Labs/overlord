// The card's ready-list binding in `server.ts` (`continuityCardRegistry.readyLists`), read through the real route with a READABLE
// registry listing (review 6057 F1). `continuity-card-ready-list.test.ts` builds the reader by hand and `continuity-card-route.test.ts`
// stubs the listing unreadable, so nothing else reaches the binding's own two reads: the fleet pause, which it takes from the
// registry listing (`COORDINATOR_PAUSE_MARKER`), and the watcher's run verdicts.
//
// The server is the real composition (`buildServer`) over the unattended gate's `World` (a real `coord.db`, plan store and registry in
// a fixture HOME), asked for the coordinator's card and its anchor through `GET /api/sessions/:id/card`, with the box token and the
// attribution pair. Neutral names only (this repository is public).
//
// THE VERDICTS. The binding hands `verdictsReadOf(watcher?.runVerdicts.all())` to `readyListFor`, and a verdict does change what the
// card shows, by the work map's `runStatus`: a ticket whose run is in state `unknown` reads `state-unknown` with no verdict, and
// `readyStepsOf` then answers the WHOLE list `unmeasured` (`ticket-state-unknown`); with a stuck verdict for that run, row 7 answers
// `stuck` first, so the list reads. The case below seeds that verdict through the watcher the server is built over. (A verdict leaves
// a ticket that holds a working run where it was: that ticket is outside the ready candidates either way.)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildServer } from '../src/server.js';
import type { FleetIO } from '../src/io.js';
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

  // The binding's `!listed.ok` arm answers the word `unread`, and `readyStepsOf` itself turns it into `unmeasured: pause-unread`
  // (R1's `card-pause-unread-word`, T3): the registry listing is made to fail, the rest of the server is the real composition.
  it('a registry listing that cannot be read leaves the ready list unmeasured (pause-unread): no step listed, no held word, and the anchor reads `ready unmeasured`', async () => {
    const world = await World.standard({ plan: FOUR });
    live(world);
    const deps = testDeps(world.home);
    const registryDir = deps.cfg.registryDir;
    // The attribution check and the child mark read the same directory through `readdir` (which takes `readdirMeasured`), and
    // a card that cannot name its session is a 502 before any list: so only the binding's own listing, the one asked
    // from `readyLists`, is made to fail (found by its caller's name in the stack, the rig's one way to tell the three apart).
    const io: FleetIO = { ...deps.io, readdirMeasured: async (p, t, s) =>
      p === registryDir && new Error().stack?.includes('readyLists') === true ? { ok: false, reason: 'unreadable' } : deps.io.readdirMeasured(p, t, s) };
    const app = await buildServer({ ...deps, io, mailToken: TOKEN, coord: world.coord, plan: world.plan, time: fakeTime({ wallMs: NOW() }).ports }, undefined, world.w);
    apps.push(app);
    const text = await cardText(app);
    expect(text).toContain('prog-a: the ready list is unmeasured (pause-unread), so it is not an empty one');
    for (const l of STEP_LINES) expect(text).not.toContain(l);
    expect(text).not.toContain('held (');
    expect(readyLine(await anchorText(app))).toBe('ready unmeasured');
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

  // The watcher's verdicts reach the card through the binding (see the header). The standard run holds `ta` and is put in state
  // `unknown`; the stuck verdict for it is seeded through the watcher the server was built over, the reader the binding reads.
  it('the watcher\'s verdicts reach the card: a ticket whose run is `unknown` leaves the whole list unmeasured until a stuck verdict for that run is held', async () => {
    const world = await World.standard({ plan: FOUR });
    live(world);
    // RAW SQL: no store verb moves a run to `unknown` (the state is the we-do-not-know member a store read folds an unrecognised
    // stored state into), so the fixture sets the column the way other store suites do.
    world.coord.db.prepare("UPDATE runs SET state = 'unknown' WHERE id = 1").run();
    const app = await serve(world, NOW());
    const UNMEASURED = 'prog-a: the ready list is unmeasured (ticket-state-unknown), so it is not an empty one';

    // No verdict for the run (the reader is empty): the ticket reads `state-unknown`, so the list is unmeasured, never empty.
    expect(world.w.runVerdicts.all().size).toBe(0);
    const without = await cardText(app);
    expect(without).toContain(UNMEASURED);
    for (const l of STEP_LINES) expect(without).not.toContain(l);
    expect(readyLine(await anchorText(app))).toBe('ready unmeasured');

    // A stuck verdict for that run: row 7 answers `stuck` first, so the list reads and the ready steps are listed.
    const stuck = { reason: 'silent', cause: null, since: T0, closes: null };
    world.w.runVerdicts.replace(new Map([[1, { stuck, blockedBy: null, coordinatorGone: false } as never]]), new Map());
    expect(world.w.runVerdicts.of(1)?.stuck).not.toBeNull();
    const withVerdict = await cardText(app);
    expect(withVerdict).not.toContain('is unmeasured');
    for (const l of STEP_LINES) expect(withVerdict).toContain(l);
    expect(readyLine(await anchorText(app))).toBe('ready 3');

    // The reader emptied again (a restart): back to unmeasured.
    world.w.runVerdicts.replace(new Map(), new Map());
    expect(readyLine(await anchorText(app))).toBe('ready unmeasured');
  });
});
