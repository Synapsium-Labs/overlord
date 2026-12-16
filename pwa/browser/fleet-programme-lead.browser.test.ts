// The fleet list led by programmes (left-panel-programme-first; plan 2026-12-15, Task 7), measured in a real Chrome over the
// production build. The jsdom suite (test/fleet-programme-lead.test.tsx) pins the order, the folds and the one programmes read;
// this file holds what it cannot: the layout at a phone's width (390) and a desk's (1280) in both skins, the bar drawn at its
// share, no sideways scroll, each kicker inside its box, the group heads at the 44 px tap floor under a coarse pointer, and the
// quiet group "Not in a programme" closed by default and opening today's cards.
//
// The fixture is four programmes, a plain session and two coordinators:
//   billing       coordinator `coord-a` on project-a, a worker on project-a and a worker on project-b that asks the operator;
//                 the board's row reads 3 of 8 waves done (the bar at 38%)
//   search-index  no coordinator row in the fleet, the server's verdict on its newest open run says `coordinatorGone`, and its
//                 last move is three hours old, past the quiet time: a stalled orphan (its worker `si-1` has no box to sit in,
//                 so it is a row in no programme, in Refined's quiet group and Instrument's Working group)
//   port-api      coordinator `coord-p` on project-b and a worker; 6 of 8 waves done (the bar at 75%)
//   docs-sweep    `coord-p`'s second programme, a worker on project-b; 2 waves done, no declared total (no bar)
//   plain-c       a plain session on project-c, in no programme
// `/api/programmes` answers those rows. Refined draws Needs you, Programmes, then the quiet group; Instrument keeps its Status
// view (its default mode) with the same programmes in its Needs you and Programmes groups, and its project mode, which stays by
// repository with each box inside its project card.
//
//   CCRC_CHROME=$HOME/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/fleet-programme-lead.browser.test.ts
//
// `CCRC_SHOTS=<a directory outside the work tree>` also writes one screenshot per skin and width there.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { GROUP_MODE_KEY } from '../src/skins/instrument/FleetTable';
import { withRunBinding } from '../test/runBindingFixture';

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;
const QUIET = 2 * HOUR;

const session = (id: string, project: string, bucket: string, status: string, extra: object = {}): object => ({
  id, wrapper: 'lane-a', home: 'lane-a', project, workdir: `/w/${project}/${id}`,
  workspace: id, name: id, status, statusUpdatedAt: NOW - MIN, limits: null, dialogPending: false, version: null,
  model: null, effort: null, ultracode: false, branch: `ws/${id}`, ctxPct: 40, paneCols: null, tasks: null, pr: null,
  archivedAt: null, archivedBytes: null, held: null, hookState: null, askSummary: null, subagents: null, background: null,
  withCoordinator: null, lastEnd: null, hibernatedAt: null, bucket, bucketSince: NOW - MIN, unmeasured: [],
  started: true, child: { kind: 'none' }, ...extra,
});
const asking = { dialogPending: true, hookState: 'waiting', askSummary: 'Which branch should the fix land on?', ask: { state: 'held', parentId: 'coord-a', answeredBy: null } };

let runId = 100;
const run = (program: string, project: string, claimedBy: string, sessionId: string, wave: number, waveOf: number | null, over: object = {}): object => ({
  id: runId++, program, programTitle: program, wave, waveOf, project, homeProject: project, sessionId, workspace: sessionId,
  branch: `ws/${sessionId}`, state: 'working', kind: 'work', reviews: null, claimedBy, resumed: false, clearedAt: null,
  openedAt: NOW - HOUR, dispatchStartedAt: null, dispatchedAt: NOW - HOUR + MIN, closedAt: null, handoffCommit: null,
  items: { done: 0, total: 0 }, unreadMail: 0, lastMoveAt: NOW - MIN,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: null, hadChild: false, ...over,
});

const SESSIONS = [
  session('coord-a', 'project-a', 'working', 'busy', { role: 'coordinator' }),
  session('bill-1', 'project-a', 'working', 'busy', { role: 'child' }),
  session('bill-2', 'project-b', 'attention', 'idle', { role: 'child', ...asking }),
  session('si-1', 'project-a', 'working', 'busy', { role: 'child' }),
  session('coord-p', 'project-b', 'working', 'busy', { role: 'coordinator' }),
  session('port-1', 'project-b', 'working', 'busy', { role: 'child' }),
  session('port-2', 'project-b', 'working', 'busy', { role: 'child' }),
  session('sweep-1', 'project-b', 'working', 'busy', { role: 'child' }),
  session('plain-c', 'project-c', 'working', 'busy'),
];
const RUNS = [
  run('billing', 'project-a', 'coord-a', 'bill-1', 3, 8),
  run('billing', 'project-b', 'coord-a', 'bill-2', 2, 8),
  run('search-index', 'project-a', 'coord-s', 'si-1', 4, null, { lastMoveAt: NOW - 3 * HOUR, coordinatorGone: true }),
  // `port-api` has two workers, so it is `coord-p`'s lead programme (the one with more work runs); `docs-sweep`, with one, is
  // its second.
  run('port-api', 'project-b', 'coord-p', 'port-1', 7, 8),
  run('port-api', 'project-b', 'coord-p', 'port-2', 6, 8),
  run('docs-sweep', 'project-b', 'coord-p', 'sweep-1', 3, null),
];
const waves = (done: number) => ({ working: 1, waiting: 0, queued: 0, done, failed: 0 });
const programmeRow = (slug: string, currentWave: number, waveOf: number | null, done: number, lastMoveAt: number, over: object = {}): object => ({
  slug, title: slug, currentWave, waveOf, claimedBy: null, waves: waves(done), lastMoveAt, ending: null, ...over,
});
const PROGRAMMES = {
  ok: true,
  programmes: [
    programmeRow('billing', 3, 8, 3, NOW - MIN),
    programmeRow('search-index', 4, null, 0, NOW - 3 * HOUR, { coordinatorGone: true }),
    programmeRow('port-api', 7, 8, 6, NOW - MIN),
    programmeRow('docs-sweep', 3, null, 2, NOW - MIN),
  ],
  closedToday: { operator: 0, sweep: 0, coordinator: 0 },
};
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', homeAble: true, hidden: false }] },
    '/api/runs': RUNS, '/api/claims': [],
    '/api/programmes': PROGRAMMES,
    '/api/waiting': { ok: true, waiting: { items: [], cleared: [], goals: [] } },
  },
  fleetFrames: [
    { type: 'fleet', sessions: withRunBinding(SESSIONS as never[], RUNS as never[]) },
    { type: 'runs', runs: RUNS, stallQuietMs: QUIET },
    { type: 'waiting', waiting: { items: [], cleared: [], goals: [] } },
  ],
};

const SKINS = [REFINED, INSTRUMENT] as const;
const WIDTHS = [390, 1280] as const;

let server: DistServer | undefined;
let browser: Browser | undefined;

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  server = await serveDist(sharedDist());
  browser = await chromium.launch({ executablePath, headless: true });
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function open(skin: string, width: number, opts: { touch?: boolean; mode?: 'project' } = {}) {
  const opened = await openApp(browser!, { skin, theme: PHOSPHOR, width, touch: opts.touch === true }, FIXTURE);
  if (opts.mode !== undefined) {
    await opened.ctx.addInitScript(([key, value]) => {
      try { localStorage.setItem(key, value); } catch { /* the default mode is then measured, and the case says so */ }
    }, [GROUP_MODE_KEY, opts.mode] as const);
  }
  await opened.page.goto(server!.origin + '/fleet');
  await opened.page.waitForSelector('section.pg-box', { timeout: 20_000 });
  await opened.page.evaluate(async () => { await document.fonts.ready; });
  await opened.page.waitForTimeout(400); // the first paint's transitions settle
  return opened;
}

interface BoxFacts {
  readonly title: string;
  readonly kind: string | null;
  readonly state: string | null;
  /** The bar's fill as drawn, a share of its track; null when the box draws no bar. */
  readonly drawnShare: number | null;
  /** The fill's declared width (`style.width`), null when no bar. */
  readonly declared: string | null;
  readonly count: string | null;
  readonly repos: string | null;
  /** The project the Status view's box names beside its title (`.pg-project`); null where the box names none. */
  readonly project: string | null;
  readonly coordWords: string | null;
  /** The coordinator's words are drawn whole: no part of them is clipped (an ellipsis or a hidden overflow). */
  readonly coordWhole: boolean;
  /** The kicker lies inside its box, the box inside the page, and neither overflows sideways. */
  readonly inside: boolean;
}

/** Every `section.pg-box` under `root`, in document order. */
const measureBoxes = (root: string): BoxFacts[] => {
  const within = (inner: DOMRect, outer: DOMRect): boolean => inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
  return [...document.querySelectorAll<HTMLElement>(`${root} section.pg-box`)].map((box) => {
    const kicker = box.querySelector<HTMLElement>('.pg-kicker')!;
    const bar = kicker.querySelector<HTMLElement>('.pg-bar');
    const fill = bar?.querySelector<HTMLElement>('i') ?? null;
    const view = document.documentElement.getBoundingClientRect();
    return {
      title: kicker.querySelector('.pg-title')?.textContent ?? '',
      kind: box.getAttribute('data-kind'),
      state: box.getAttribute('data-state'),
      drawnShare: bar === null || fill === null ? null : fill.getBoundingClientRect().width / bar.getBoundingClientRect().width,
      declared: fill?.style.width ?? null,
      count: kicker.querySelector('.pg-count')?.textContent ?? null,
      repos: kicker.querySelector('.pg-repos')?.textContent ?? null,
      project: kicker.querySelector('.pg-project')?.textContent ?? null,
      coordWords: kicker.querySelector('.pg-coordwords')?.textContent ?? null,
      coordWhole: ((w) => w === null || w.scrollWidth <= w.clientWidth + 1)(kicker.querySelector<HTMLElement>('.pg-coordwords')),
      inside: within(kicker.getBoundingClientRect(), box.getBoundingClientRect())
        && within(box.getBoundingClientRect(), view)
        && kicker.scrollWidth <= kicker.clientWidth + 1 && box.scrollWidth <= box.clientWidth + 1,
    };
  });
};

const sideScroll = (): number => document.documentElement.scrollWidth - document.documentElement.clientWidth;

/** What the programme-led list says each programme reads, over the fixture above. */
interface Want {
  readonly title: string; readonly share: number; readonly declared: string; readonly count: string;
  /** The repositories line, by skin: Refined's panel names every repository the programme works in, the box's own first;
   *  Instrument's Status box names its coordinator's project beside the title and leaves it out of the line. */
  readonly repos: Readonly<Record<'refined' | 'instrument', string | null>>;
  readonly project: Readonly<Record<'refined' | 'instrument', string | null>>;
}
const BILLING: Want = {
  title: 'billing', share: 3 / 8, declared: '38%', count: '3 of 8 waves done',
  repos: { refined: 'project-a · project-b', instrument: 'project-b' }, project: { refined: null, instrument: 'project-a' },
};
const PORT: Want = {
  title: 'port-api', share: 6 / 8, declared: '75%', count: '6 of 8 waves done',
  repos: { refined: 'project-b', instrument: null }, project: { refined: null, instrument: 'project-b' },
};

function expectProgramme(b: BoxFacts | undefined, want: Want, skin: 'refined' | 'instrument', where: string): void {
  expect(b, `${where}: the box`).toBeDefined();
  expect(b!.title).toBe(want.title);
  expect(b!.declared, `${where} ${want.title}: the bar's declared width`).toBe(want.declared);
  expect(b!.drawnShare, `${where} ${want.title}: the bar is drawn at its share`).toBeCloseTo(want.share, 1);
  expect(b!.count, `${where} ${want.title}: the count`).toBe(want.count);
  expect(b!.repos, `${where} ${want.title}: the repositories`).toBe(want.repos[skin]);
  expect(b!.project, `${where} ${want.title}: the project beside the title`).toBe(want.project[skin]);
  expect(b!.inside, `${where} ${want.title}: the kicker sits inside its box`).toBe(true);
}

/** The stalled, orphaned `search-index` and the second programme `docs-sweep`: no bar, a bar-less count where one is known. */
function expectOthers(boxes: readonly BoxFacts[], where: string): void {
  const search = boxes.find((b) => b.title === 'search-index');
  expect(search, `${where}: search-index has a row`).toBeDefined();
  expect(search!.kind, `${where}: search-index is an orphan`).toBe('orphan');
  expect(search!.state, `${where}: search-index is stalled`).toBe('stalled');
  expect(search!.coordWords, `${where}: the server's verdict reads gone`).toBe('coordinator gone');
  expect(search!.inside, `${where}: search-index inside its box`).toBe(true);
  const sweep = boxes.find((b) => b.title === 'docs-sweep');
  expect(sweep, `${where}: docs-sweep has a row`).toBeDefined();
  expect(sweep!.kind, `${where}: docs-sweep is a second programme`).toBe('second');
  expect(sweep!.drawnShare, `${where}: no declared total, no bar`).toBeNull();
  expect(sweep!.count, `${where}: docs-sweep's count`).toBe('2 waves done');
  expect(sweep!.coordWords).toBe('coordinated by coord-p, under port-api');
  expect(sweep!.coordWhole, `${where}: docs-sweep's coordinator words are drawn whole`).toBe(true);
  expect(sweep!.inside, `${where}: docs-sweep inside its box`).toBe(true);
}

describe('Refined: the list leads with programmes', () => {
  for (const width of WIDTHS) {
    it(`at ${width}: Needs you, Programmes, then the quiet group; the bar at its share; no sideways scroll`, async () => {
      const { ctx, page, errors } = await open(REFINED, width);
      try {
        const shots = process.env['CCRC_SHOTS'];
        if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/lead-${REFINED}-${width}.png`, fullPage: true });
        expect(await page.evaluate(sideScroll), 'sideways scroll').toBe(0);
        const heads = await page.evaluate(() => [...document.querySelectorAll('.fleet-lead-head')].map((h) =>
          `${h.querySelector('.fleet-lead-word')?.textContent ?? ''}${h.querySelector('.fleet-lead-count')?.textContent ?? ''}`));
        expect(heads, 'the groups, in order').toEqual(['Needs you · 1', 'Programmes · 3', 'Not in a programme · 2']);
        expect(await page.evaluate(() => [...document.querySelectorAll('.fleet-list > section.fleet-lead')].map((s) => s.getAttribute('data-lead'))))
          .toEqual(['attention', 'programmes', 'no-programme']);
        const needs = await page.evaluate(measureBoxes, 'section.fleet-lead[data-lead="attention"]');
        expect(needs.map((b) => b.title), 'the asking worker puts its programme in Needs you').toEqual(['billing']);
        expectProgramme(needs[0], BILLING, 'refined', `${width} Needs you`);
        const programmes = await page.evaluate(measureBoxes, 'section.fleet-lead[data-lead="programmes"]');
        // A stalled programme ranks first, then the one that moved longest ago.
        expect(programmes.map((b) => b.title)).toEqual(['search-index', 'port-api', 'docs-sweep']);
        expectProgramme(programmes.find((b) => b.title === 'port-api'), PORT, 'refined', `${width} Programmes`);
        expectOthers(programmes, `${width} Programmes`);
        // The programmes' coordinator rows and the asking worker are drawn once, in the programmes' sections.
        const rows = await page.evaluate(() => [...document.querySelectorAll('.sess-line .sess-label')].map((e) => e.textContent ?? ''));
        // The coordinators and the asking worker are drawn, each once; the other workers sit behind their tray's footer toggle,
        // and no row is drawn twice.
        for (const id of ['coord-a', 'bill-2', 'coord-p']) {
          expect(rows.filter((r) => r === id), `${width}: ${id} is drawn once`).toHaveLength(1);
        }
        expect(rows.filter((r, i) => rows.indexOf(r) !== i), `${width}: a row drawn twice`).toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`at ${width}: the quiet group starts closed, and its head opens today's cards for the rows in no programme`, async () => {
      const { ctx, page, errors } = await open(REFINED, width);
      try {
        const head = page.locator('section.fleet-lead[data-lead="no-programme"] .fleet-lead-head');
        expect(await head.getAttribute('aria-expanded')).toBe('false');
        expect(await page.locator('section.fleet-lead[data-lead="no-programme"] section.proj-card').count(), 'closed: no card').toBe(0);
        await head.click();
        await page.waitForSelector('section.fleet-lead[data-lead="no-programme"] section.proj-card', { timeout: 10_000 });
        expect(await head.getAttribute('aria-expanded')).toBe('true');
        const opened = await page.evaluate(() => ({
          cards: [...document.querySelectorAll('section.fleet-lead[data-lead="no-programme"] .proj-card-name')].map((e) => e.textContent),
          labels: [...document.querySelectorAll('section.fleet-lead[data-lead="no-programme"] .sess-line .sess-label')].map((e) => e.textContent),
          side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }));
        // Today's cards over what no programme draws: project-c's plain session, and the stalled orphan's worker, which has no
        // box to sit in (its coordinator is not in the fleet). Every row a box draws is absent here.
        expect(opened.cards).toEqual(['project-a', 'project-c']);
        expect([...opened.labels].sort()).toEqual(['plain-c', 'si-1']);
        expect(opened.side, 'sideways scroll with the group open').toBe(0);
        await head.click();
        expect(await head.getAttribute('aria-expanded')).toBe('false');
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`at ${width}: the group heads sit at the 44 px tap floor under a coarse pointer`, async () => {
      const { ctx, page, errors } = await open(REFINED, width, { touch: true });
      try {
        expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'a coarse pointer').toBe(true);
        const heads = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.fleet-lead-head')].map((h) => {
          const r = h.getBoundingClientRect();
          return { word: h.querySelector('.fleet-lead-word')?.textContent ?? '', h: Math.round(r.height), w: Math.round(r.width) };
        }));
        expect(heads.map((h) => h.word)).toEqual(['Needs you', 'Programmes', 'Not in a programme']);
        for (const h of heads) {
          expect(h.h, `${width}: ${h.word}, tall`).toBeGreaterThanOrEqual(44);
          expect(h.w, `${width}: ${h.word}, wide`).toBeGreaterThanOrEqual(44);
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe('Instrument: the Status view draws every open programme', () => {
  for (const width of WIDTHS) {
    it(`at ${width}: Needs you and Programmes hold the four programmes, the bar at its share, no sideways scroll`, async () => {
      const { ctx, page, errors } = await open(INSTRUMENT, width);
      try {
        const shots = process.env['CCRC_SHOTS'];
        if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/lead-${INSTRUMENT}-${width}.png`, fullPage: true });
        expect(await page.evaluate(sideScroll), 'sideways scroll').toBe(0);
        const groups = await page.evaluate(() => [...document.querySelectorAll('section[data-status-group]')].map((g) => g.getAttribute('data-status-group')));
        expect(groups.slice(0, 2), 'the programme groups lead').toEqual(['attention', 'programmes']);
        const needs = await page.evaluate(measureBoxes, 'section[data-status-group="attention"]');
        expect(needs.map((b) => b.title)).toEqual(['billing']);
        expectProgramme(needs[0], BILLING, 'instrument', `${width} Needs you`);
        const programmes = await page.evaluate(measureBoxes, 'section[data-status-group="programmes"]');
        expect(programmes.map((b) => b.title)).toEqual(['search-index', 'port-api', 'docs-sweep']);
        expectProgramme(programmes.find((b) => b.title === 'port-api'), PORT, 'instrument', `${width} Programmes`);
        expectOthers(programmes, `${width} Programmes`);
        // The kicker of an orphaned or second programme stays inside its own group. (The table itself is not asked: the phone's
        // tab row scrolls sideways inside itself, by design, and overhangs it by a few px.)
        const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('section[data-status-group]')]
          .filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.getAttribute('data-status-group')));
        expect(wide, 'a group wider than its frame').toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    it(`at ${width}: the group heads sit at the 44 px tap floor under a coarse pointer`, async () => {
      const { ctx, page, errors } = await open(INSTRUMENT, width, { touch: true });
      try {
        expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'a coarse pointer').toBe(true);
        const heads = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ins-group-head')].map((h) => {
          const r = h.getBoundingClientRect();
          return { word: h.querySelector('.ins-group-word')?.textContent ?? '', h: Math.round(r.height), w: Math.round(r.width) };
        }));
        expect(heads.slice(0, 2).map((h) => h.word), 'the programme groups are drawn').toEqual(['Needs you', 'Programmes']);
        for (const h of heads) {
          expect(h.h, `${width}: ${h.word}, tall`).toBeGreaterThanOrEqual(44);
          expect(h.w, `${width}: ${h.word}, wide`).toBeGreaterThanOrEqual(44);
        }
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }

  it('its project mode stays by repository: no programme-led group, each box inside its project card', async () => {
    const { ctx, page, errors } = await open(INSTRUMENT, 1280, { mode: 'project' });
    try {
      expect(await page.evaluate(sideScroll), 'sideways scroll').toBe(0);
      const m = await page.evaluate(() => ({
        lead: document.querySelectorAll('.fleet-lead').length,
        mode: document.querySelector('.ins-table')?.getAttribute('data-mode') ?? null,
        cards: [...document.querySelectorAll('.ins-table section.proj-card .proj-card-name')].map((e) => e.textContent),
        boxesInCards: document.querySelectorAll('.ins-table section.proj-card section.pg-box').length,
        boxes: document.querySelectorAll('section.pg-box').length,
      }));
      expect(m.mode).toBe('project');
      expect(m.lead, 'no programme-led group in project mode').toBe(0);
      expect(m.cards).toEqual(expect.arrayContaining(['project-a', 'project-b', 'project-c']));
      expect(m.boxesInCards, 'every box is inside a project card').toBe(m.boxes);
      expect(m.boxes).toBeGreaterThanOrEqual(2);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});
