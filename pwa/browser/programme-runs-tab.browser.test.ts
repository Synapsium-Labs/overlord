// The programme screen's Runs & claims tab (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §6 and §7), in a real
// Chrome over the production build. jsdom lays nothing out, so what the tab FITS is measured here, at 390, 768 and 1280 wide, in
// both skins and both palettes: no sideways scroll on the page or in a panel, every row inside its box, a long path wrapping,
// every control at the tap floor on both axes, and the header row only where the panel is wide enough for the table. A second
// case times the tab with 200 runs (12 live, 4 of them reviews, and 188 closed over four `find` pages): the mount, opening
// Finished and each Show more, with a long-task observer. A third presses Show more with the keyboard past every page boundary and
// follows the focus (review 5045 F5). A fourth lays the panel out at a window wide enough for its wide branch, which none of the
// three widths reaches (desktop polish completion plan task 6b). Names are neutral.
//
//   CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/programme-runs-tab.browser.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@overlord/ui';
import { resolveChrome } from './harness';
import { openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { expectStampedTheme } from './stampedTheme';
import { longTasksFrom, observeLongTasks } from './longTasks';
import { RUN_COLUMNS } from '../src/ledgers/runsClaimsWords';

const NOW = Date.now();
const MIN = 60_000;
const H = 60 * MIN;
const WIDTHS = [390, 768, 1280] as const;
const SKINS = [REFINED, INSTRUMENT] as const;
const THEMES = ['light', PHOSPHOR] as const;

const run = (id: number, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: id % 40, waveOf: null,
  project: 'project-a', homeProject: 'project-a', sessionId: `project-a-w${id}`, workspace: `ws-${id}`, branch: `ws/${id}`,
  state: 'working', kind: 'work', reviews: null, claimedBy: 'project-a-coord', resumed: false, clearedAt: null,
  openedAt: NOW - 3 * H, dispatchStartedAt: null, dispatchedAt: NOW - 2 * H, closedAt: null, handoffCommit: null,
  items: { done: 1, total: 4 }, unreadMail: 0, lastMoveAt: NOW - 4 * MIN,
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0, lastRejectCode: null, briefQueued: false,
    clearError: null, coordKickoffPendingSince: null },
  childReclaim: null, reviewCap: { rounds: 1, cap: 3, askedAt: null, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null },
  hadChild: false, ...over,
});

/** Twelve live runs: eight work runs, four reviews of them, one stuck, one with a hand-off commit and a branch long enough to wrap. */
const LIVE = [
  ...Array.from({ length: 8 }, (_, i) => run(1900 + i, i === 0
    ? { handoffCommit: '0123456789abcdef0123456789abcdef01234567', branch: `ws/${'a-long-branch-name-'.repeat(6)}end` }
    : i === 1 ? { state: 'planned', sessionId: null, workspace: null, dispatchedAt: null,
      stuck: { reason: 'overtaken', cause: null, since: NOW - 3 * 24 * H, closes: null } } : {})),
  ...Array.from({ length: 4 }, (_, i) => run(1910 + i, { kind: 'review', reviews: 1900 + i })),
];
/** 188 closed runs, newest close first, served 50 at a time behind the `beforeAt`/`beforeId` cursor. */
const CLOSED: Record<string, unknown>[] = Array.from({ length: 188 }, (_, i) => {
  const id = 1899 - i;
  return { ...run(id, { state: i % 7 === 0 ? 'failed' : 'done', closedAt: NOW - (i + 1) * H, closedBy: 'coordinator', closeDetail: null,
    sessionId: null, workspace: null }), runTitle: null };
});
const PAGE = 50;

const LONG_PATH = `pwa/src/${'a-directory-with-a-long-name/'.repeat(5)}file.ts`;
const claim = (id: number, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id, project: 'project-a', paths: ['pwa/src/a.ts'], heldBy: 'project-a-w1900', heldByUuid: null, intent: 'wave 12',
  runId: 1900, state: 'live', createdAt: NOW - H, renewedAt: NOW - MIN, expiresAt: NOW + 12 * MIN, hardExpiresAt: NOW + 7 * H,
  endedAt: null, endedBy: null, chainedFrom: null, ...over,
});
const CLAIMS = { ok: true, claims: [claim(87, { paths: [LONG_PATH, 'pwa/src/b.ts'] })],
  recentlyLapsed: [claim(80, { state: 'lapsed', runId: 1901, expiresAt: NOW - 5 * MIN, endedAt: NOW - 5 * MIN, endedBy: 'expired' })] };

const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': { accounts: [], projected: null, roster: [] },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': { runs: LIVE, nextBefore: null },
    '/api/programmes': {
      ok: true, closedToday: { operator: 0, sweep: 0, coordinator: 0 },
      programmes: [{
        slug: 'prog-a', title: 'Programme A', currentWave: 12, waveOf: null, claimedBy: 'project-a-coord',
        waves: { working: 11, waiting: 0, queued: 1, done: 161, failed: 27 }, lastMoveAt: NOW - H, ending: null, stuck: 1,
      }],
    },
    '/api/programmes/prog-a/goals': { ok: true, goals: { program: 'prog-a', specPath: null, inShort: null, inShortAt: null, modifications: [] } },
    '/api/programmes/prog-a/plan': { ok: true, plan: { program: 'prog-a', planned: false, initiatives: [], epics: [], doneWhen: [] } },
    '/api/programmes/prog-a/secrets': { ok: true, program: 'prog-a', slots: [] },
    '/api/coord/caps': { ok: true, caps: { maxConcurrentWorkers: 12 }, usage: { running: 11 }, updatedAt: null },
  },
  fleetFrames: [
    { type: 'fleet', sessions: [] }, { type: 'runs', runs: LIVE, stallQuietMs: 2 * H },
    { type: 'pools', pools: { listed: false, enforcement: 'unknown', accountPools: 'unavailable' } },
  ],
};

/** The closed runs' pages by cursor, the claims of one project, and every run's suite. Routed after `openApp`'s own `/api`
 *  route, so these win (Playwright tries the newest route first). */
async function routeTab(ctx: BrowserContext, opts: { held?: (() => void)[]; closed?: () => Record<string, unknown>[] } = {}): Promise<void> {
  await ctx.route('**/api/runs/find**', async (route) => {
    const q = new URL(route.request().url()).searchParams;
    const beforeId = q.get('beforeId');
    // `closed` decides, at each read, the list the closed runs are served from (the whole of `CLOSED` when it is not given). It is
    // read when the request arrives, before any hold: a held page serves the list as it stood then, not when it is let go.
    const closedRuns = opts.closed === undefined ? CLOSED : opts.closed();
    // A later page may be held until the case lets it go, so a press that waits on it is seen waiting whatever the runner's load
    // (review 5053 A8).
    if (beforeId !== null && opts.held !== undefined) await new Promise<void>((r) => { opts.held!.push(r); });
    const start = beforeId === null ? 0 : closedRuns.findIndex((r) => (r['id'] as number) < Number(beforeId));
    const runs = start < 0 ? [] : closedRuns.slice(start, start + PAGE);
    const last = runs.at(-1);
    const next = start >= 0 && start + PAGE < closedRuns.length && last !== undefined ? { beforeAt: last['closedAt'], beforeId: last['id'] } : null;
    await route.fulfill({ json: { ok: true, exact: null, runs, reviewsOf: [], next } });
  });
  await ctx.route('**/api/claims**', async (route) => {
    const project = new URL(route.request().url()).searchParams.get('project');
    await route.fulfill({ json: project === null ? { ok: true, claims: [] } : CLAIMS });
  });
  await ctx.route(/\/api\/runs\/\d+\/signals$/, async (route) => {
    await route.fulfill({ json: { ok: true, signals: { signals: { suite: { ok: true, value: 'green' } } } } });
  });
}

let dist = '';
let server: DistServer | undefined;
let browser: Browser | undefined;

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath, headless: true });
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

for (const width of WIDTHS) {
  for (const skin of SKINS) {
    for (const theme of THEMES) {
      describe(`the Runs & claims tab, ${skin} ${theme} at ${width}px`, () => {
        it('fits every row and panel, wraps a long path, keeps every control at the tap floor, and draws the header row only when wide', async () => {
          const { ctx, page, errors } = await openApp(browser!, { skin, theme, width }, FIXTURE);
          try {
            await routeTab(ctx);
            await page.clock.setFixedTime(NOW);
            await page.goto(`${server!.origin}/programmes/prog-a`);
            await expectStampedTheme(page, theme);
            await page.getByRole('tab', { name: /^Runs & claims/ }).click();
            await page.locator('[data-testid="programme-runs"] li.prc-row').first().waitFor({ timeout: 30_000 });
            await page.locator('[data-testid="programme-claims"] li.prc-claim').first().waitFor({ timeout: 30_000 });
            await page.locator('[data-testid="programme-runs"] .prc-fold').click();
            await page.locator('.prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
            const m = await page.evaluate(() => {
              const probe = document.createElement('div');
              probe.style.cssText = 'position:absolute;visibility:hidden;min-height:var(--tap-min);width:1px';
              document.body.appendChild(probe);
              const tap = probe.getBoundingClientRect().height;
              probe.remove();
              const fits = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].map((el) => {
                const r = el.getBoundingClientRect();
                return { sel, overflow: el.scrollWidth - el.clientWidth, left: r.left, right: r.right };
              });
              const controls = [...document.querySelectorAll<HTMLElement>(
                '.prc-tab .prc-link, .prc-tab .prc-copy, .prc-tab .prc-break, .prc-tab .prc-abandon, .prc-tab .prc-fold, .prc-tab .prc-more',
              )].map((el) => ({ cls: el.className, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }));
              const runs = document.querySelector<HTMLElement>('[data-testid="programme-runs"]')!;
              const header = runs.querySelector<HTMLElement>('.prc-header')!;
              const path = document.querySelector<HTMLElement>('.prc-claims .prc-path')!;
              const row = path.closest('li')!;
              const claim = row.getBoundingClientRect();
              const rowStyle = getComputedStyle(row);
              // The width the claim row leaves its content: its own box less its padding, never the path's box, whose width
              // equals the one-line width for a path that overflows unwrapped.
              const room = row.clientWidth - parseFloat(rowStyle.paddingLeft) - parseFloat(rowStyle.paddingRight);
              // The width the same path takes on one line: a clone beside it, set not to wrap and to take its content's width.
              const clone = path.cloneNode(true) as HTMLElement;
              clone.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;width:max-content;max-width:none;display:block;overflow:visible';
              path.after(clone);
              const oneLine = clone.getBoundingClientRect().width;
              clone.remove();
              // The path is a block laid out as a flex item, so getClientRects() answers one rect at every width: lines are
              // counted by height over line height.
              const lineHeight = parseFloat(getComputedStyle(path).lineHeight);
              const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
              return {
                tap, vw: innerWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                boxes: [...fits('.prc-tab'), ...fits('[data-testid="programme-runs"]'), ...fits('[data-testid="programme-claims"]'), ...fits('li.prc-row'), ...fits('li.prc-claim')],
                controls, headerShown: getComputedStyle(header).display !== 'none', panelWide: runs.clientWidth - parseFloat(getComputedStyle(runs).paddingLeft) - parseFloat(getComputedStyle(runs).paddingRight) >= 64 * remPx,
                path: { inside: path.getBoundingClientRect().right <= claim.right + 1, lines: Math.round(path.getBoundingClientRect().height / lineHeight), lineHeight, oneLine, room },
              };
            });
            expect(m.page, 'no sideways page scroll').toBeLessThanOrEqual(0);
            for (const b of m.boxes) {
              expect(b.overflow, `${b.sel} fits its box`).toBeLessThanOrEqual(1);
              expect(b.right, `${b.sel} ends inside the window`).toBeLessThanOrEqual(m.vw + 1);
              expect(b.left, `${b.sel} starts inside the window`).toBeGreaterThanOrEqual(-1);
            }
            expect(m.controls.length, 'the tab draws its controls').toBeGreaterThan(20);
            for (const c of m.controls) {
              expect(c.h, `${c.cls} tall enough`).toBeGreaterThanOrEqual(m.tap - 1);
              expect(c.w, `${c.cls} wide enough`).toBeGreaterThanOrEqual(m.tap - 1);
            }
            expect(Number.isFinite(m.path.lineHeight), 'the path has a numeric line height').toBe(true);
            // A phone and a tablet are too narrow for the fixture path on one line; a fixture that shrank fails here as too short,
            // never as a false "does not wrap".
            if (width <= 768) expect(m.path.oneLine, 'the fixture path is wider than its row').toBeGreaterThan(m.path.room + 1);
            if (m.path.oneLine > m.path.room + 1) expect(m.path.lines, 'the long path wraps onto more than one line').toBeGreaterThanOrEqual(2);
            expect(m.path.inside, 'the long path wraps inside its row').toBe(true);
            expect(m.headerShown, 'the header row is drawn exactly when the panel is wide enough for the table').toBe(m.panelWide);
            expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
          } finally {
            await ctx.close();
          }
        });
      });
    }
  }
}

for (const width of [1280, 390] as const) {
  describe(`the Runs & claims tab with 200 runs at ${width}px`, () => {
    it('mounts, opens Finished and draws each Show more inside its budget, with no long task', async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: 'light', width }, FIXTURE);
      try {
        await routeTab(ctx);
        // The page's long tasks with their starts (`browser/longTasks.ts`): the boot's are heard too, and set aside by the mark below.
        await ctx.addInitScript(observeLongTasks);
        await page.goto(`${server!.origin}/programmes/prog-a`);
        await page.locator('[role="tab"][data-tab="runs"]').waitFor({ timeout: 30_000 });
        // Let the screen's reads land (the closed runs' first page is the screen's, read on arrival) before the clock starts.
        await page.waitForLoadState('networkidle');
        const t = await page.evaluate(async () => {
          const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
          const quiet = async (): Promise<void> => { for (let i = 0; i < 6; i++) await frame(); };
          /** Clicks `el` and answers the time from the click to the first frame after `ok()` holds: a MutationObserver sees
           *  the commit, and one animation frame later the browser paints it. Nothing waits on a polling loop, so the
           *  number has no floor of its own. */
          const timed = (el: HTMLElement, ok: () => boolean): Promise<number> => new Promise((resolve, reject) => {
            const t0 = performance.now();
            const done = (): void => { obs.disconnect(); clearTimeout(cap); requestAnimationFrame(() => resolve(performance.now() - t0)); };
            const obs = new MutationObserver(() => { if (ok()) done(); });
            const cap = setTimeout(() => { obs.disconnect(); reject(new Error('the rows never came')); }, 20_000);
            obs.observe(document.body, { childList: true, subtree: true });
            el.click();
            if (ok()) done();
          });
          const w = window as unknown as { __longTasks: { start: number; duration: number }[] };
          // The mark, then a yield, so the tab's work runs in a task that starts after it: the boot's long tasks, whose reports can
          // land after this line, start before it and are not this case's.
          const mark = performance.now();
          await new Promise((r) => setTimeout(r, 0));
          const rows = (): number => document.querySelectorAll('.prc-fold-body li.prc-row').length;
          const mount = await timed(document.querySelector<HTMLElement>('[role="tab"][data-tab="runs"]')!,
            () => document.querySelectorAll('[data-testid="programme-runs"] > .prc-rows > li.prc-row').length >= 8
              && document.querySelector('[data-testid="programme-runs"] .prc-fold') !== null);
          await quiet();
          const open = await timed(document.querySelector<HTMLElement>('[data-testid="programme-runs"] .prc-fold')!, () => rows() >= 20);
          await quiet();
          const more: number[] = [];
          const viewed: boolean[] = [];
          for (let step = 0; step < 12; step++) {
            const button = document.querySelector<HTMLButtonElement>('.prc-fold-body .prc-more');
            if (button === null) break;
            for (let i = 0; i < 600 && button.getAttribute('aria-busy') === 'true'; i++) await frame();
            // A person presses a control they can see; a script's click leaves the page where it stood. Without this, the press that
            // takes the button away and moves the focus to the first new row would carry the page tens of thousands of pixels in one
            // jump, and every window scroll listener on the screen would run inside the timed draw. So the button is brought into
            // view here, before the clock starts, and the page is let settle. The geometry is read while it is still.
            button.scrollIntoView({ block: 'center' });
            await quiet();
            const at = button.getBoundingClientRect();
            viewed.push(at.top >= 0 && at.bottom <= window.innerHeight);
            const before = rows();
            more.push(await timed(button, () => rows() > before));
            await quiet();
          }
          return { mount, open, more, viewed, drawn: rows(), mark, tasks: [...w.__longTasks] };
        });
        const longTasks = longTasksFrom(t.tasks, t.mark);
        // The measured numbers go in the note and the wave-done; the targets are 200 ms, 50 ms and 50 ms, asserted generously.
        const { tasks, mark, ...shown } = t;
        console.log(`runs-claims timing at ${width}px: ${JSON.stringify({ ...shown, longTasks: longTasks.map(Math.round),
          beforeTheMark: tasks.filter((x) => x.start < mark).map((x) => Math.round(x.duration)) })}`);
        expect(t.drawn, 'every closed run drawn by Show more, over four find pages').toBe(188);
        // The stimulus, not the clock: the last press is made with Show more inside the viewport, as a person's press has it.
        expect(t.viewed.at(-1), 'Show more is inside the viewport when the last press is made').toBe(true);
        expect(t.mount, 'the tab mounts to settled').toBeLessThan(1000);
        expect(t.open, 'Finished opens').toBeLessThan(250);
        for (const ms of t.more) expect(ms, 'a Show more draws').toBeLessThan(250);
        for (const ms of longTasks) expect(ms, 'no long task over 200 ms').toBeLessThanOrEqual(200);
        expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  });
}

// THE WIDE BRANCH (desktop polish completion plan task 6b). The header row and the grid of columns are drawn only once the Runs
// panel is at least 64rem wide (a container query on the panel, not the window), and the window widths above never give the panel
// that much room beside the console's own rail, so the wide branch was never laid out in a case. This window is chosen to cross the
// threshold, and the case first proves that it does, so it can never pass on the stacked branch. It then measures what the branch
// is for: the header row drawn with its nine column names, one track per column in every row's cells, each row's cells starting
// where the header's columns start, no stacked label shown, and nothing scrolling sideways. A nested review is checked only for
// its indent (greater than zero), not for the alignment of its columns. `CCRC_SHOTS=<a directory>` keeps one picture per skin and palette of the panel with Finished open.
const WIDE = 1600;
for (const skin of SKINS) {
  for (const theme of THEMES) {
    describe(`the Runs panel's wide layout, ${skin} ${theme} at ${WIDE}px`, () => {
      it('crosses the panel threshold and lines every row\'s cells up under the header row\'s nine columns', async () => {
        const { ctx, page, errors } = await openApp(browser!, { skin, theme, width: WIDE }, FIXTURE);
        try {
          await routeTab(ctx);
          await page.clock.setFixedTime(NOW);
          await page.goto(`${server!.origin}/programmes/prog-a`);
          await expectStampedTheme(page, theme);
          await page.getByRole('tab', { name: /^Runs & claims/ }).click();
          await page.locator('[data-testid="programme-runs"] li.prc-row').first().waitFor({ timeout: 30_000 });
          await page.locator('[data-testid="programme-runs"] .prc-fold').click();
          await page.locator('.prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
          const m = await page.evaluate(() => {
            const runs = document.querySelector<HTMLElement>('[data-testid="programme-runs"]')!;
            const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
            const lefts = (el: Element): number[] => [...el.children].map((c) => Math.round(c.getBoundingClientRect().left));
            const headers = [...runs.querySelectorAll<HTMLElement>('.prc-header')];
            const rows = [...runs.querySelectorAll<HTMLElement>('li.prc-row')].map((li) => {
              const cells = li.querySelector<HTMLElement>('.prc-cells')!;
              const box = li.getBoundingClientRect();
              return {
                run: li.dataset['run'], nested: li.dataset['nested'] === 'true',
                indent: Math.round(box.left - li.parentElement!.getBoundingClientRect().left),
                tracks: getComputedStyle(cells).gridTemplateColumns.split(' ').length,
                lefts: lefts(cells), cols: [...cells.children].map((c) => (c as HTMLElement).dataset['col']),
                overflow: li.scrollWidth - li.clientWidth, right: box.right,
                labels: [...li.querySelectorAll<HTMLElement>('.prc-label')].filter((l) => getComputedStyle(l).display !== 'none').length,
              };
            });
            return {
              vw: innerWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              panel: runs.getBoundingClientRect().width, threshold: 64 * remPx,
              headers: headers.map((h) => ({
                shown: getComputedStyle(h).display !== 'none', tracks: getComputedStyle(h).gridTemplateColumns.split(' ').length,
                lefts: lefts(h), words: [...h.children].map((c) => c.textContent), cols: [...h.children].map((c) => (c as HTMLElement).dataset['col']),
              })),
              rows,
            };
          });
          const shots = process.env['CCRC_SHOTS'];
          if (shots) {
            // After the measurement: a window tall enough for the whole panel, so the console's sticky bar never lies across it.
            await page.setViewportSize({ width: WIDE, height: 3_200 });
            await page.locator('[data-testid="programme-runs"]').screenshot({ path: path.join(shots, `runs-wide-${skin}-${theme}-${WIDE}.png`) });
          }
          expect(m.panel, 'the Runs panel crosses its own 64rem threshold at this window').toBeGreaterThanOrEqual(m.threshold);
          expect(m.page, 'no sideways page scroll').toBeLessThanOrEqual(0);
          expect(m.headers.length, 'a header row over the live rows and one over Finished').toBe(2);
          const columns = Object.values(RUN_COLUMNS);
          for (const h of m.headers) {
            expect(h.shown, 'the header row is drawn').toBe(true);
            expect(h.tracks, 'the header row lays its names out on nine tracks').toBe(columns.length);
            expect(h.words, 'the header names every column, in order').toEqual(columns);
          }
          const header = m.headers[0]!;
          // The header carries no border and the rows a 1px one, so a cell may start a pixel or two past its column's name.
          const nearly = (a: number, b: number): boolean => Math.abs(a - b) <= 2;
          expect(m.rows.length, 'live rows and the first Finished rows are drawn').toBeGreaterThan(20);
          expect(m.rows.some((r) => r.nested), 'a review nested under its work run is among them').toBe(true);
          for (const r of m.rows) {
            expect(r.tracks, `run ${r.run}: nine tracks`).toBe(columns.length);
            expect(r.cols, `run ${r.run}: the cells in the header's order`).toEqual(header.cols);
            expect(r.labels, `run ${r.run}: no stacked label shown`).toBe(0);
            expect(r.overflow, `run ${r.run}: fits its box`).toBeLessThanOrEqual(1);
            expect(r.right, `run ${r.run}: ends inside the window`).toBeLessThanOrEqual(m.vw + 1);
            if (r.nested) {
              expect(r.indent, `run ${r.run}: a nested review is indented`).toBeGreaterThan(0);
              continue;
            }
            r.lefts.forEach((left, i) => {
              expect(nearly(left, header.lefts[i]!), `run ${r.run}: the ${r.cols[i]} cell starts under its column (${left} against ${header.lefts[i]})`).toBe(true);
            });
          }
          expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
        } finally {
          await ctx.close();
        }
      });
    });
  }
}

// Show more with the keyboard (review 5045 F5): Enter on the focused button draws the next rows; across each `find` page boundary
// the button stays enabled and focused while the page reads (a disabled control drops the focus to the page in Chrome), its
// status says what each press added, and the press that draws the last rows moves the focus to the first new row. Every later
// page is held until the case lets it go (review 5053 A8), and every press puts a new node in the status, the same count as the
// last press's included (review 5053 F1).
describe('Show more with the keyboard, past the page boundaries', () => {
  it('keeps the focus on Show more while a page reads, says what each press added, and ends on the first new row', async () => {
    const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: 'light', width: 1280 }, FIXTURE);
    try {
      const held: (() => void)[] = [];
      /** Lets every held page go, once at least one has been asked for. */
      const release = async (): Promise<void> => {
        for (let i = 0; i < 400 && held.length === 0; i++) await new Promise((r) => setTimeout(r, 25));
        expect(held.length, 'a page was asked for').toBeGreaterThan(0);
        for (const go of held.splice(0)) go();
      };
      await routeTab(ctx, { held });
      await page.goto(`${server!.origin}/programmes/prog-a`);
      await page.getByRole('tab', { name: /^Runs & claims/ }).click();
      await page.locator('[data-testid="programme-runs"] .prc-fold').click();
      await page.locator('.prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
      const more = page.locator('.prc-fold-body .prc-more');
      const rows = (): Promise<number> => page.locator('.prc-fold-body li.prc-row').count();
      const focus = (): Promise<{ onMore: boolean; run: string | null }> => page.evaluate(() => {
        const a = document.activeElement;
        return { onMore: a?.classList.contains('prc-more') === true, run: a?.closest('li.prc-row')?.getAttribute('data-run') ?? null };
      });
      await more.focus();
      // What the status said before a press is marked, so a press is proved to have said something new, not found the old words.
      await page.evaluate(() => { (window as unknown as { saidBefore: WeakSet<Node> }).saidBefore = new WeakSet(); });
      const markSaid = (): Promise<void> => page.evaluate(() => {
        const node = document.querySelector('.prc-more-said')?.firstChild;
        if (node) (window as unknown as { saidBefore: WeakSet<Node> }).saidBefore.add(node);
      });
      const saidAfresh = (words: string): Promise<unknown> => page.waitForFunction((w) => {
        const node = document.querySelector('.prc-more-said')?.firstChild;
        return node !== null && node !== undefined && node.textContent === w
          && !(window as unknown as { saidBefore: WeakSet<Node> }).saidBefore.has(node);
      }, words);
      let busySeen = 0;
      const counts: number[] = [];
      for (let press = 0; press < 20 && (await more.count()) > 0; press++) {
        const before = await rows();
        await markSaid();
        await page.keyboard.press('Enter');
        if ((await more.count()) > 0 && (await more.getAttribute('aria-busy')) === 'true') {
          busySeen += 1;
          expect(await focus(), 'the focus stays on Show more while the page reads').toEqual({ onMore: true, run: null });
          await saidAfresh('Reading more finished runs…');
          await markSaid();
          await release();
        }
        await page.waitForFunction((b) => document.querySelector('.prc-fold-body .prc-more')?.getAttribute('aria-busy') !== 'true'
          && document.querySelectorAll('.prc-fold-body li.prc-row').length > b, before, { timeout: 20_000 });
        const after = await rows();
        counts.push(after - before);
        const said = `${after - before} more finished ${after - before === 1 ? 'run' : 'runs'} shown`;
        await saidAfresh(said);
        if ((await more.count()) > 0) {
          expect(await focus(), `the focus stays on Show more after press ${press + 1}`).toEqual({ onMore: true, run: null });
        } else {
          expect((await focus()).run, 'the last press puts the focus on the first new row').toBe(String(CLOSED[before]!['id']));
        }
      }
      expect(await rows(), 'every closed run drawn').toBe(188);
      // Pages of 50 and presses of 20, every later page held until let go: the presses to 60, 120 and 160 each wait on a page (the
      // page read ahead at 100 is still held at 120), and every press but the last adds 20, each said again.
      expect(busySeen, 'presses waited on a page at the boundaries').toBe(3);
      expect(counts).toEqual([20, 20, 20, 20, 20, 20, 20, 20, 8]);
      expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});

// A SCRIPTED PRESS BETWEEN A PAGE ANSWER'S DRAW AND ITS EFFECTS (desktop polish task 6f, `runs-claims-show-more-ordering-carry`).
// This is scripted timing, not ordinary input; ordinary keyboard input is the case above. The second page is held while a press
// waits on it. Once it is let go, a MutationObserver on the Finished list clicks Show more in the microtask after the page's rows
// are committed, before that draw's effects run (React runs them in a later task). The case proves the click landed in that window
// (the status still said the page was reading, and the page's rows were already drawn), then that each press's rows were said, each
// in a fresh node.
describe('a scripted press between a page answer\'s draw and its effects', () => {
  it('says the rows the waiting press drew and then the rows the scripted press drew, each afresh', async () => {
    const { ctx, page, errors } = await openApp(browser!, { skin: REFINED, theme: 'light', width: 1280 }, FIXTURE);
    try {
      const held: (() => void)[] = [];
      await routeTab(ctx, { held });
      await page.goto(`${server!.origin}/programmes/prog-a`);
      await page.getByRole('tab', { name: /^Runs & claims/ }).click();
      await page.locator('[data-testid="programme-runs"] .prc-fold').click();
      await page.locator('.prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
      const more = page.locator('.prc-fold-body .prc-more');
      await more.focus();
      // 20 to 40 from the first page of 50; then 40 to 60, which draws the 10 held rows and waits on the second page.
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelectorAll('.prc-fold-body li.prc-row').length === 40);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('.prc-fold-body .prc-more')?.getAttribute('aria-busy') === 'true'
        && document.querySelector('.prc-more-said')?.textContent === 'Reading more finished runs…');
      for (let i = 0; i < 400 && held.length === 0; i++) await new Promise((r) => setTimeout(r, 25));
      expect(held.length, 'the second page was asked for').toBeGreaterThan(0);
      await page.evaluate(() => {
        const rec = { atPress: null as string | null, drawnAtPress: -1, said: [] as string[] };
        (window as unknown as { press6f: typeof rec }).press6f = rec;
        const list = document.querySelector('.prc-fold-body ul.prc-rows')!;
        const status = document.querySelector('.prc-more-said')!;
        new MutationObserver((records) => { for (const r of records) for (const n of r.addedNodes) rec.said.push(n.textContent ?? ''); })
          .observe(status, { childList: true });
        const watch = new MutationObserver(() => {
          watch.disconnect();
          rec.atPress = status.textContent;
          rec.drawnAtPress = list.querySelectorAll(':scope > li.prc-row').length;
          document.querySelector<HTMLButtonElement>('.prc-fold-body .prc-more')!.click();
        });
        watch.observe(list, { childList: true });
      });
      for (const go of held.splice(0)) go();
      type Press = { atPress: string | null; drawnAtPress: number; said: string[] };
      const record = (): Promise<Press> => page.evaluate(() => (window as unknown as { press6f: Press }).press6f);
      await page.waitForFunction(() => document.querySelectorAll('.prc-fold-body li.prc-row').length === 80, undefined, { timeout: 20_000 });
      const at = await record();
      expect(at.atPress, 'the click landed before the page\'s effects ran').toBe('Reading more finished runs…');
      expect(at.drawnAtPress, 'the click landed after the page\'s rows were drawn').toBe(60);
      await expect.poll(async () => (await record()).said, { timeout: 10_000 })
        .toEqual(['20 more finished runs shown', '20 more finished runs shown']);
      expect(await page.locator('.prc-fold-body li.prc-row').count()).toBe(80);
      expect(await more.getAttribute('aria-busy')).toBe('false');
      expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});

// A PASSIVE REREAD OF THE FINISHED FOLD (desktop polish task 6e). No press is made: a runs frame on the fleet socket in which one
// live run has left moves the programme's open-run key, so the fold re-reads the first closed page on its own. Two edges, both
// pinned in jsdom by `test/finished-reread.test.tsx`. (1) With three pages' worth of presses drawn (60 rows), the reread's first
// page must not take the rows past row 50 away until the next page lands (the panel's own auto-load reads it, 60 drawn being
// past the 50 measured), and the status says nothing. (2) A reread that proves the list shrank, so that the focused Show more
// goes, must leave the focus on the run link of the last drawn row, never the page. Every page behind a cursor is held until
// the case lets it go, so the state between the first page and the next is seen at any runner load.
describe('a passive reread of the Finished fold', () => {
  const open = async (opts: { held?: (() => void)[]; closed?: () => Record<string, unknown>[] }) => {
    const app = await openApp(browser!, { skin: REFINED, theme: 'light', width: 1280 }, FIXTURE);
    await routeTab(app.ctx, opts);
    await app.page.goto(`${server!.origin}/programmes/prog-a`);
    await app.page.getByRole('tab', { name: /^Runs & claims/ }).click();
    await app.page.locator('[data-testid="programme-runs"] .prc-fold').click();
    await app.page.locator('.prc-fold-body li.prc-row').first().waitFor({ timeout: 30_000 });
    return app;
  };

  it('keeps the rows already drawn until the next page lands, and says nothing', async () => {
    const held: (() => void)[] = [];
    const { ctx, page, errors, send } = await open({ held });
    try {
      const more = page.locator('.prc-fold-body .prc-more');
      const rows = (): Promise<number> => page.locator('.prc-fold-body li.prc-row').count();
      const askedAndLetGo = async (): Promise<void> => {
        for (let i = 0; i < 400 && held.length === 0; i++) await new Promise((r) => setTimeout(r, 25));
        expect(held.length, 'a page was asked for').toBeGreaterThan(0);
        for (const go of held.splice(0)) go();
      };
      await more.focus();
      // 20 to 40, 40 to 60 (the press that reads the second page: it waits, then is let go), until 60 rows are drawn.
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelectorAll('.prc-fold-body li.prc-row').length === 40);
      // What the status said before the second press is marked, so the press's own words are told from the first press's.
      await page.evaluate(() => {
        const w = window as unknown as { saidBefore: WeakSet<Node> };
        w.saidBefore = new WeakSet();
        const node = document.querySelector('.prc-more-said')?.firstChild;
        if (node) w.saidBefore.add(node);
      });
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelectorAll('.prc-fold-body li.prc-row').length === 60
        || document.querySelector('.prc-fold-body .prc-more')?.getAttribute('aria-busy') === 'true');
      if ((await rows()) !== 60) await askedAndLetGo();
      await page.waitForFunction(() => document.querySelectorAll('.prc-fold-body li.prc-row').length === 60
        && document.querySelector('.prc-fold-body .prc-more')?.getAttribute('aria-busy') !== 'true');
      expect(await rows(), 'sixty rows drawn before the reread').toBe(60);
      // The press's own words are in the status before the observer is installed, so a late settle of this press is never
      // mistaken for something the reread said.
      await page.waitForFunction(() => {
        const node = document.querySelector('.prc-more-said')?.firstChild;
        return node !== null && node !== undefined && node.textContent === '20 more finished runs shown'
          && !(window as unknown as { saidBefore: WeakSet<Node> }).saidBefore.has(node);
      }, undefined, { timeout: 20_000 });
      // Whatever the read-ahead asked for is let go, so only the reread's own pages are held from here.
      for (const go of held.splice(0)) go();
      const drawn = await page.evaluate(() => [...document.querySelectorAll('.prc-fold-body ul.prc-rows > li.prc-row')]
        .map((li) => li.getAttribute('data-run')));
      expect(drawn.length).toBe(60);
      // From here no new node may appear in the status, and the list's lowest row count and every id that went are recorded.
      await page.evaluate(() => {
        const rec = { min: Infinity, gone: [] as string[], said: [] as string[] };
        (window as unknown as { reread: typeof rec }).reread = rec;
        const body = document.querySelector('.prc-fold-body')!;
        const ids = (): string[] => [...body.querySelectorAll('ul.prc-rows > li.prc-row')].map((li) => li.getAttribute('data-run') ?? '');
        const seen = new Set(ids());
        rec.min = seen.size;
        const status = document.querySelector('.prc-more-said')!;
        new MutationObserver((records) => { for (const r of records) for (const n of r.addedNodes) rec.said.push(n.textContent ?? ''); })
          .observe(status, { childList: true });
        new MutationObserver(() => {
          const now = ids();
          rec.min = Math.min(rec.min, now.length);
          const here = new Set(now);
          for (const id of seen) if (!here.has(id) && !rec.gone.includes(id)) rec.gone.push(id);
        }).observe(body, { childList: true, subtree: true });
      });
      type Rec = { min: number; gone: string[]; said: string[] };
      const record = (): Promise<Rec> => page.evaluate(() => (window as unknown as { reread: Rec }).reread);
      // Every next-page request from here is counted: the panel's auto-load makes exactly one (60 drawn >= the 50 measured), and
      // the reread itself makes none of its own (review 5886 F1).
      const nextPageAsked: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes('/api/runs/find') && r.url().includes('beforeId=')) nextPageAsked.push(new URL(r.url()).searchParams.get('beforeId') ?? '');
      });
      // The next page is the one read behind a cursor from here; its answer is awaited, so the end state is taken after it landed.
      const nextPageAnswered = page.waitForResponse((r) => r.url().includes('/api/runs/find') && r.url().includes('beforeId='), { timeout: 30_000 });
      nextPageAnswered.catch(() => undefined); // a case that fails earlier never awaits it: no unhandled rejection from its timeout
      // One live run leaves: the programme's open-run key moves, and the fold re-reads the first closed page, then the next one.
      send('/ws/fleet', { type: 'runs', runs: LIVE.slice(1), stallQuietMs: 2 * H });
      for (let i = 0; i < 400 && held.length === 0; i++) await new Promise((r) => setTimeout(r, 25));
      expect(held.length, 'the next page was asked for, and is held').toBeGreaterThan(0);
      // The first page has landed; the next page has not. Give the draw a few frames, then look.
      await page.evaluate(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(() => r(null))); });
      const between = await record();
      expect(await rows(), 'the rows drawn stay drawn until the next page lands').toBeGreaterThanOrEqual(60);
      expect(between.gone, 'none of the drawn rows went while the next page is held').toEqual([]);
      for (const go of held.splice(0)) go();
      await nextPageAnswered;
      // The answer is in; give its draw and its effects a few frames, then look.
      await page.evaluate(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(() => r(null))); });
      await page.waitForFunction(() => document.querySelector('.prc-fold-body .prc-more')?.getAttribute('aria-busy') !== 'true'
        && document.querySelectorAll('.prc-fold-body li.prc-row').length >= 60, undefined, { timeout: 20_000 });
      // Give any further read a moment to be asked for, then count: one next-page request, from the 50th run, and none after it.
      await new Promise((r) => setTimeout(r, 300));
      expect(nextPageAsked, 'one next-page request after the reread, from the 50th run, and no further one').toEqual([String(CLOSED[49]!['id'])]);
      const after = await record();
      const finalIds = await page.evaluate(() => [...document.querySelectorAll('.prc-fold-body ul.prc-rows > li.prc-row')]
        .map((li) => li.getAttribute('data-run')));
      // What the new read serves: the same closed list, so the first 60 of it, in order.
      expect(finalIds, 'the rows are what the new read measured').toEqual(CLOSED.slice(0, 60).map((r) => String(r['id'])));
      expect(after.min, 'the list never fell below the 60 drawn').toBeGreaterThanOrEqual(60);
      expect(after.gone, 'no drawn row ever disappeared').toEqual([]);
      expect(after.said, 'no new node in the status').toEqual([]);
      expect(await more.getAttribute('aria-busy'), 'Show more is not busy').not.toBe('true');
      expect(await page.evaluate(() => document.activeElement?.classList.contains('prc-more') === true), 'the focus is still on Show more').toBe(true);
      expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
    } finally {
      await ctx.close();
    }
  });

  it('leaves the focus on the last drawn row when a shrink takes the focused Show more away', async () => {
    let served = CLOSED.slice(0, 25);
    const { ctx, page, errors, send } = await open({ closed: () => served });
    try {
      expect(await page.locator('.prc-fold-body li.prc-row').count(), 'twenty rows drawn of the 25 read').toBe(20);
      const more = page.locator('.prc-fold-body .prc-more');
      await more.focus();
      expect(await page.evaluate(() => document.activeElement?.classList.contains('prc-more') === true), 'the focus starts on Show more').toBe(true);
      // The next read proves the list is the 20 already drawn: a shrink, so Show more goes.
      served = CLOSED.slice(0, 20);
      send('/ws/fleet', { type: 'runs', runs: LIVE.slice(1), stallQuietMs: 2 * H });
      await page.waitForFunction(() => document.querySelector('.prc-fold-body .prc-more') === null, undefined, { timeout: 20_000 });
      // The focus may be put back by an effect a frame after the button went, so it is waited for, and a short bound keeps the
      // case quick where it never comes (the base leaves it on the page).
      await page.waitForFunction(() => document.activeElement?.classList.contains('prc-run-link') === true, undefined, { timeout: 5_000 })
        .catch(() => undefined);
      const at = await page.evaluate(() => {
        const a = document.activeElement;
        return { body: a === document.body, link: a?.classList.contains('prc-run-link') === true, run: a?.closest('li.prc-row')?.getAttribute('data-run') ?? null };
      });
      expect(at.body, 'the focus fell to the page: Show more went and nothing took it').toBe(false);
      expect(at.link, 'the focus is on a run link').toBe(true);
      expect(at.run, 'the focus is on the last drawn row\'s run link').toBe(String(CLOSED[19]!['id']));
      expect(await page.locator('.prc-fold-body li.prc-row').count()).toBe(20);
      expect(errors.filter((e) => !e.includes('Transition was skipped'))).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});
